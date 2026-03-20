export interface ProcessedData {
  name: string;
  data: { t: number; i: number; in: number }[];
  maxI: number;
}

export interface FitResult {
  sample: string;
  peak: string;
  t: number;
  fwhm: number;
  sizeNm: number;
  dSpacing: number;
  maxI: number;
  fitI: number;
  eta: number;
}
