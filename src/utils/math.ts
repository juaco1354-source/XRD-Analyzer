import { levenbergMarquardt as LM } from 'ml-levenberg-marquardt';
import { FitResult } from '../types';

const LAMBDA_CU = 1.540598;
const K_SCHERRER = 0.94;

export function pseudoVoigt([x0, fwhm, A, eta, b, c]: number[]) {
  return (x: number) => {
    const sigma = fwhm / (2 * Math.sqrt(2 * Math.log(2)));
    const gamma = fwhm / 2;
    const G = Math.exp(-Math.pow(x - x0, 2) / (2 * Math.pow(sigma, 2)));
    const L = 1 / (1 + Math.pow((x - x0) / gamma, 2));
    const pico = A * (eta * L + (1 - eta) * G);
    const fondo = b * x + c;
    return pico + fondo;
  };
}

export function fitPeak(
  data: { t: number; i: number }[],
  r1: number,
  r2: number,
  sampleName: string,
  peakName: string,
  maxI: number
): { result: FitResult; params: number[] } | null {
  const filtered = data.filter(d => d.t >= r1 && d.t <= r2);
  if (filtered.length < 5) return null;

  const x = filtered.map(d => d.t);
  const y = filtered.map(d => d.i);

  // Weights: Force edges to anchor the background
  const weights = new Array(x.length).fill(1);
  const m = Math.max(3, Math.floor(x.length * 0.1));
  for (let i = 0; i < m; i++) {
    weights[i] = 20.0;
    weights[x.length - 1 - i] = 20.0;
  }

  // 1. Auto-Detection of Initial Guesses
  const minI = Math.min(...y);
  let maxI_local = -Infinity;
  let im = 0;
  for (let i = 0; i < y.length; i++) {
    if (y[i] > maxI_local) {
      maxI_local = y[i];
      im = i;
    }
  }
  
  // Background estimation (linear) - Anchor to lowest points at edges
  let minLeftY = Infinity, minLeftX = x[0];
  for (let i = 0; i < m; i++) {
    if (y[i] < minLeftY) { minLeftY = y[i]; minLeftX = x[i]; }
  }
  let minRightY = Infinity, minRightX = x[x.length - 1];
  for (let i = y.length - m; i < y.length; i++) {
    if (y[i] < minRightY) { minRightY = y[i]; minRightX = x[i]; }
  }
  
  let bgSlope = 0;
  let bgIntercept = minI;
  if (minRightX !== minLeftX) {
    bgSlope = (minRightY - minLeftY) / (minRightX - minLeftX);
    bgIntercept = minLeftY - bgSlope * minLeftX;
  }
  
  // Peak height estimation
  let Ag = maxI_local - (bgSlope * x[im] + bgIntercept);
  if (Ag <= 0) Ag = maxI_local - minI; // Fallback if background is weird
  if (Ag <= 0) Ag = 1;

  // FWHM estimation (typical XRD is 0.1 to 0.3)
  const fwhmGuess = Math.min(0.3, (r2 - r1) / 3);

  const initialValues = [
    x[im],        // x0 (Peak center)
    fwhmGuess,    // fwhm
    Ag,           // A (Amplitude)
    0.5,          // eta (50% Gaussian, 50% Lorentzian)
    bgSlope,      // b (Linear bg slope)
    bgIntercept   // c (Linear bg intercept)
  ];

  // 2. Strict Bounds
  const minValues = [
    r1,           // x0 min
    0.01,         // fwhm min
    0,            // A min
    0,            // eta min
    -Infinity,    // b min
    -Infinity     // c min
  ];
  
  const maxValues = [
    r2,           // x0 max
    2.0,          // fwhm max
    Ag * 5,       // A max (prevent explosion)
    1,            // eta max
    Infinity,     // b max
    Infinity      // c max
  ];

  try {
    const options = {
      damping: 0.01, // Lower damping for better convergence
      initialValues,
      minValues,
      maxValues,
      gradientDifference: 10e-4,
      maxIterations: 2000,
      errorTolerance: 10e-6,
      weights
    };

    const dataForFit = { x, y };
    const fittedParams = LM(dataForFit, pseudoVoigt, options);
    const popt = fittedParams.parameterValues;

    const th = (popt[0] / 2) * (Math.PI / 180);
    const fwhmRad = popt[1] * (Math.PI / 180);
    const nm = (K_SCHERRER * LAMBDA_CU) / (fwhmRad * Math.cos(th)) / 10.0;
    const dA = LAMBDA_CU / (2 * Math.sin(th));
    
    // Calculate fit intensity at peak
    const fitI = pseudoVoigt(popt)(popt[0]);

    return {
      result: {
        sample: sampleName,
        peak: peakName,
        t: popt[0],
        fwhm: popt[1],
        sizeNm: nm,
        dSpacing: dA,
        maxI: maxI_local,
        fitI: fitI,
        eta: popt[3]
      },
      params: popt
    };
  } catch (e) {
    console.error('Fit error:', e);
    return null;
  }
}

