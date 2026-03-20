import React, { useState, useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { ProcessedData, FitResult } from '../types';
import { fitPeak, pseudoVoigt } from '../utils/math';
import * as XLSX from 'xlsx';

interface FittingEngineProps {
  files: ProcessedData[];
  results: FitResult[];
  xRange: [number, number];
  onResultsUpdate: (results: FitResult[]) => void;
  onComplete: () => void;
}

export default function FittingEngine({ files, results, xRange, onResultsUpdate, onComplete }: FittingEngineProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [peaks, setPeaks] = useState<string[]>(['13.5, 14.8']);
  const [currentFits, setCurrentFits] = useState<{ params: number[]; r1: number; r2: number }[]>([]);
  const chartRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGRectElement, unknown> | null>(null);
  const file = files[currentIndex];

  useEffect(() => {
    if (!chartRef.current || !file) return;

    const containerWidth = chartRef.current.clientWidth;
    const containerHeight = chartRef.current.clientHeight;
    const margin = { top: 20, right: 30, bottom: 40, left: 30 };
    
    // Make plot area square and fit within container
    const size = Math.min(
      containerWidth - margin.left - margin.right,
      containerHeight - margin.top - margin.bottom
    );
    const width = size;
    const totalHeight = size;
    
    const totalBlockWidth = width + margin.left + margin.right;
    const xOffset = Math.max(0, (containerWidth - totalBlockWidth) / 2);
    const yOffset = Math.max(0, (containerHeight - (totalHeight + margin.top + margin.bottom)) / 2);
    
    const heightTop = totalHeight * 0.7;
    const heightBottom = totalHeight * 0.25;
    const gap = totalHeight * 0.05;

    d3.select(chartRef.current).selectAll('*').remove();

    const svg = d3.select(chartRef.current)
      .append('svg')
      .attr('width', containerWidth)
      .attr('height', containerHeight)
      .append('g')
      .attr('transform', `translate(${margin.left + xOffset},${margin.top + yOffset})`);

    const x = d3.scaleLinear()
      .domain(xRange)
      .range([0, width]);

    const visibleData = file.data.filter(d => d.t >= xRange[0] && d.t <= xRange[1]);
    const maxY = d3.max(visibleData, d => d.i) || 1;

    const yTop = d3.scaleLinear()
      .domain([-maxY * 0.05, maxY * 1.05])
      .range([heightTop, 0]);

    // Calculate derivative
    const derivData: { t: number; d: number }[] = [];
    for (let i = 1; i < file.data.length - 1; i++) {
      if (file.data[i].t >= xRange[0] && file.data[i].t <= xRange[1]) {
        const dt = file.data[i+1].t - file.data[i-1].t;
        const di = file.data[i+1].i - file.data[i-1].i;
        derivData.push({ t: file.data[i].t, d: di / dt });
      }
    }

    const maxDeriv = d3.max(derivData, d => Math.abs(d.d)) || 1;
    const yBottom = d3.scaleLinear()
      .domain([-maxDeriv, maxDeriv])
      .range([heightBottom, 0]);

    // Add axes
    const xAxisTop = svg.append('g')
      .attr('transform', `translate(0,${heightTop})`)
      .call(d3.axisBottom(x).tickFormat(() => '')); // Hide labels on top x-axis
    xAxisTop.selectAll('text').style('font-size', '15px');
      
    const yAxisTop = svg.append('g')
      .call(d3.axisLeft(yTop).tickFormat(() => ''));
    yAxisTop.selectAll('text').style('font-size', '15px');

    const xAxisBottom = svg.append('g')
      .attr('transform', `translate(0,${heightTop + gap + heightBottom})`)
      .call(d3.axisBottom(x));
    xAxisBottom.selectAll('text').style('font-size', '15px');
      
    const yAxisBottom = svg.append('g')
      .attr('transform', `translate(0,${heightTop + gap})`)
      .call(d3.axisLeft(yBottom).ticks(5).tickFormat(() => ''));
    yAxisBottom.selectAll('text').style('font-size', '15px');

    // Add clip paths
    svg.append("defs").append("clipPath")
      .attr("id", "clip-top")
      .append("rect")
      .attr("width", width)
      .attr("height", heightTop);

    svg.append("defs").append("clipPath")
      .attr("id", "clip-bottom")
      .append("rect")
      .attr("width", width)
      .attr("height", heightBottom);

    const chartAreaTop = svg.append('g')
      .attr("clip-path", "url(#clip-top)");

    const chartAreaBottom = svg.append('g')
      .attr("transform", `translate(0,${heightTop + gap})`)
      .attr("clip-path", "url(#clip-bottom)");

    // Axes labels
    svg.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('y', -margin.left + 10)
      .attr('x', -heightTop / 2)
      .attr('fill', 'black')
      .style('font-size', '15px')
      .style('text-anchor', 'middle')
      .text('Intensity (a.u.)');

    svg.append('text')
      .attr('x', width / 2)
      .attr('y', heightTop + gap + heightBottom + margin.bottom - 5)
      .attr('fill', 'black')
      .style('font-size', '15px')
      .style('text-anchor', 'middle')
      .text('2θ (°)');

    // Bounding boxes
    svg.append('rect')
      .attr('width', width)
      .attr('height', heightTop)
      .attr('fill', 'none')
      .attr('stroke', 'black')
      .attr('stroke-width', 1.5);
      
    svg.append('rect')
      .attr('transform', `translate(0,${heightTop + gap})`)
      .attr('width', width)
      .attr('height', heightBottom)
      .attr('fill', 'none')
      .attr('stroke', 'black')
      .attr('stroke-width', 1.5);

    // Add data points (Top)
    const rawPath = chartAreaTop.append('path')
      .datum(file.data)
      .attr('fill', 'none')
      .attr('stroke', 'black')
      .attr('stroke-width', 1.2)
      .attr('d', d3.line<{ t: number; i: number }>()
        .x(d => x(d.t))
        .y(d => yTop(d.i))
      );

    // Add derivative (Bottom)
    const derivPath = chartAreaBottom.append('path')
      .datum(derivData)
      .attr('fill', 'none')
      .attr('stroke', 'steelblue')
      .attr('stroke-width', 0.8)
      .attr('d', d3.line<{ t: number; d: number }>()
        .x(d => x(d.t))
        .y(d => yBottom(d.d))
      );

    // Red line at y=0 in derivative
    const zeroLine = chartAreaBottom.append('line')
      .attr('x1', 0)
      .attr('x2', width)
      .attr('y1', yBottom(0))
      .attr('y2', yBottom(0))
      .attr('stroke', 'red')
      .attr('stroke-width', 0.8)
      .attr('stroke-dasharray', '4,4');

    // Add fits
    const fitPaths: d3.Selection<SVGPathElement, any, null, undefined>[] = [];
    currentFits.forEach(fit => {
      const fitData = [];
      for (let t = fit.r1; t <= fit.r2; t += 0.05) {
        fitData.push({ t, i: pseudoVoigt(fit.params)(t) });
      }
      fitPaths.push(chartAreaTop.append('path')
        .datum(fitData)
        .attr('fill', 'none')
        .attr('stroke', 'red')
        .attr('stroke-width', 1.6)
        .attr('d', d3.line<{ t: number; i: number }>()
          .x(d => x(d.t))
          .y(d => yTop(d.i))
        ));
      
      // Background
      const bgData = [];
      for (let t = fit.r1; t <= fit.r2; t += 0.05) {
        const bg = fit.params[4] * t + fit.params[5];
        bgData.push({ t, i: bg });
      }
      fitPaths.push(chartAreaTop.append('path')
        .datum(bgData)
        .attr('fill', 'none')
        .attr('stroke', 'green')
        .attr('stroke-dasharray', '5,5')
        .attr('stroke-width', 1.2)
        .attr('d', d3.line<{ t: number; i: number }>()
          .x(d => x(d.t))
          .y(d => yTop(d.i))
        ));

      // Floating labels for results
      const peakX = fit.params[0];
      const peakY = pseudoVoigt(fit.params)(peakX);
      const result = results.find(r => r.sample === file.name && Math.abs(r.t - peakX) < 0.1);
      
      if (result) {
        const labelGroup = chartAreaTop.append('g')
          .attr('transform', `translate(${x(peakX)}, ${yTop(peakY) - 50})`);
        
        labelGroup.append('rect')
          .attr('fill', 'white')
          .attr('fill-opacity', 0.8)
          .attr('rx', 4)
          .attr('x', -60)
          .attr('y', -55)
          .attr('width', 120)
          .attr('height', 65)
          .attr('stroke', '#ccc')
          .attr('stroke-width', 1);

        labelGroup.append('text')
          .attr('text-anchor', 'middle')
          .style('font-size', '15px')
          .attr('y', -35)
          .text(`FWHM: ${result.fwhm.toFixed(3)}°`);
        labelGroup.append('text')
          .attr('text-anchor', 'middle')
          .style('font-size', '15px')
          .attr('y', -15)
          .text(`Size: ${result.sizeNm.toFixed(1)} nm`);
        labelGroup.append('text')
          .attr('text-anchor', 'middle')
          .style('font-size', '15px')
          .attr('y', 5)
          .text(`d: ${result.dSpacing.toFixed(3)} Å`);
      }
    });

    // Cursor Label
    const cursorGroup = svg.append('g').style('display', 'none');
    const cursorLineX = cursorGroup.append('line')
      .attr('stroke', '#999')
      .attr('stroke-dasharray', '3,3')
      .attr('y1', 0)
      .attr('y2', totalHeight);
    const cursorLineY = cursorGroup.append('line')
      .attr('stroke', '#999')
      .attr('stroke-dasharray', '3,3')
      .attr('x1', 0)
      .attr('x2', width);
    const cursorText = cursorGroup.append('text')
      .attr('fill', '#333')
      .attr('font-size', '12px')
      .attr('font-family', 'monospace')
      .attr('background', 'white');

    // Zoom and Pan
    const zoom = d3.zoom<SVGRectElement, unknown>()
      .scaleExtent([1, 50])
      .on('zoom', (event) => {
        const newX = event.transform.rescaleX(x);
        const newYTop = event.transform.rescaleY(yTop);
        
        xAxisTop.call(d3.axisBottom(newX).tickFormat(() => ''));
        yAxisTop.call(d3.axisLeft(newYTop).tickFormat(() => ''));
        xAxisBottom.call(d3.axisBottom(newX));

        const lineGeneratorTop = d3.line<{ t: number; i: number }>()
          .x(d => newX(d.t))
          .y(d => newYTop(d.i));

        const lineGeneratorBottom = d3.line<{ t: number; d: number }>()
          .x(d => newX(d.t))
          .y(d => yBottom(d.d)); // Keep Y fixed for derivative or rescale? Usually keep fixed or rescale only X

        rawPath.attr('d', lineGeneratorTop as any);
        derivPath.attr('d', lineGeneratorBottom as any);
        fitPaths.forEach(p => p.attr('d', lineGeneratorTop as any));
        
        // Update cursor logic to use new scales
        svg.select('.overlay').on('mousemove', (e) => {
          const [mx, my] = d3.pointer(e);
          cursorGroup.style('display', null);
          cursorLineX.attr('x1', mx).attr('x2', mx);
          cursorLineY.attr('y1', my).attr('y2', my);
          
          const tVal = newX.invert(mx).toFixed(4);
          let iVal = '';
          if (my <= heightTop) {
            iVal = newYTop.invert(my).toFixed(4);
          } else if (my >= heightTop + gap) {
            iVal = yBottom.invert(my - heightTop - gap).toFixed(4);
          }
          
          cursorText
            .attr('x', mx + 10)
            .attr('y', my - 10)
            .text(`(${tVal}, ${iVal})`);
        });
      });

    const overlay = svg.append('rect')
      .attr('class', 'overlay')
      .attr('width', width)
      .attr('height', totalHeight)
      .style('fill', 'none')
      .style('pointer-events', 'all')
      .call(zoom as any);

    zoomRef.current = zoom;

    overlay.on('mouseout', () => cursorGroup.style('display', 'none'));
    
    // Initial mousemove setup
    overlay.on('mousemove', (e) => {
      const [mx, my] = d3.pointer(e);
      cursorGroup.style('display', null);
      cursorLineX.attr('x1', mx).attr('x2', mx);
      cursorLineY.attr('y1', my).attr('y2', my);
      
      const tVal = x.invert(mx).toFixed(4);
      let iVal = '';
      if (my <= heightTop) {
        iVal = yTop.invert(my).toFixed(4);
      } else if (my >= heightTop + gap) {
        iVal = yBottom.invert(my - heightTop - gap).toFixed(4);
      }
      
      cursorText
        .attr('x', mx + 10)
        .attr('y', my - 10)
        .text(`(${tVal}, ${iVal})`);
    });

  }, [file, currentFits]);

  const handleCalculate = () => {
    const newResults: FitResult[] = [];
    const newFits: { params: number[]; r1: number; r2: number }[] = [];

    peaks.forEach((peakStr, i) => {
      const parts = peakStr.split(',');
      if (parts.length !== 2) return;
      const r1 = parseFloat(parts[0]);
      const r2 = parseFloat(parts[1]);
      if (isNaN(r1) || isNaN(r2)) return;

      const fit = fitPeak(file.data, r1, r2, file.name, `P${i + 1}`, file.maxI);
      if (fit) {
        newResults.push(fit.result);
        newFits.push({ params: fit.params, r1, r2 });
      }
    });

    setCurrentFits(newFits);
    
    // Update global results (remove old for this file, add new)
    const filteredResults = results.filter(r => r.sample !== file.name);
    onResultsUpdate([...filteredResults, ...newResults]);
  };

  const handleNext = () => {
    if (currentIndex < files.length - 1) {
      setCurrentIndex(currentIndex + 1);
      setCurrentFits([]);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
      setCurrentFits([]);
    }
  };

  const handleScale = () => {
    if (chartRef.current && zoomRef.current) {
      d3.select(chartRef.current).select('svg').select('.overlay').transition().duration(750).call(zoomRef.current.transform as any, d3.zoomIdentity);
    }
  };

  const handleFinish = () => {
    // Format results to match required columns
    const formattedResults = results.map(r => {
      // Find P1 for this sample to calculate I_Rel_Raw
      const p1 = results.find(res => res.sample === r.sample && res.peak === 'P1');
      const iRelRaw = p1 && p1.maxI > 0 ? (r.maxI / p1.maxI) : (r.peak === 'P1' ? 1.0 : 0.0);

      return {
        'Sample': r.sample,
        'Peak ID': r.peak,
        '2theta Position': r.t.toFixed(4),
        'FWHM (°)': r.fwhm.toFixed(4),
        'Size (nm)': r.sizeNm.toFixed(2),
        'd-Spacing (Å)': r.dSpacing.toFixed(4),
        'Max Raw Intensity': r.maxI.toFixed(4),
        'Fit Intensity': r.fitI.toFixed(4),
        'I_Rel_Raw': iRelRaw.toFixed(4),
        'Centroid': r.t.toFixed(4), // Assuming centroid is the peak position
        'Shape Factor (η)': r.eta.toFixed(4)
      };
    });

    if (formattedResults.length > 0) {
      const ws = XLSX.utils.json_to_sheet(formattedResults);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Results");
      XLSX.writeFile(wb, "XRD_Quant_Results.xlsx");
    }
    
    onComplete();
  };

  const handleSave = () => {
    if (currentIndex < files.length - 1) {
      setCurrentIndex(currentIndex + 1);
      setCurrentFits([]);
    } else {
      handleFinish();
    }
  };

  if (!file) return null;

  return (
    <div className="flex flex-col h-full p-4 overflow-hidden">
      <div className="flex justify-between items-center mb-4 shrink-0">
        <h2 className="text-xl font-bold">2. Quantitative Fitting: {file.name}</h2>
        <div className="space-x-2">
          <button onClick={handlePrev} disabled={currentIndex === 0} className="px-4 py-2 bg-yellow-200 text-yellow-800 rounded hover:bg-yellow-300 disabled:opacity-50 font-bold">PREVIOUS</button>
          <button onClick={handleNext} disabled={currentIndex === files.length - 1} className="px-4 py-2 bg-yellow-400 text-yellow-900 rounded hover:bg-yellow-500 disabled:opacity-50 font-bold">SKIP</button>
          <button onClick={handleScale} className="px-4 py-2 bg-slate-200 text-slate-800 rounded hover:bg-slate-300 font-bold">RESCALE</button>
          <button onClick={handleSave} className="px-4 py-2 bg-green-300 text-green-900 rounded hover:bg-green-400 font-bold">
            {currentIndex === files.length - 1 ? 'SAVE & FINISH' : 'SAVE'}
          </button>
          <button onClick={handleFinish} className="px-4 py-2 bg-red-400 text-white rounded hover:bg-red-500 font-bold">FINISH</button>
        </div>
      </div>

      <div className="flex flex-1 gap-4 min-h-0">
        <div className="flex-1 bg-white rounded-lg shadow-inner border border-slate-200 p-4 relative min-w-0" ref={chartRef}>
          {/* D3 Chart will render here */}
        </div>

        <div className="w-80 bg-white p-4 rounded-lg border border-slate-200 flex flex-col shrink-0">
          <h3 className="text-lg font-bold mb-4 text-slate-800">Peaks to Fit</h3>
          <div className="flex flex-col gap-3 overflow-y-auto pr-2 flex-1">
            {peaks.map((p, i) => (
              <div key={i} className="flex flex-col gap-1 shrink-0 border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium w-8 text-slate-700">P{i + 1}:</span>
                  <input
                    type="text"
                    value={p}
                    onChange={(e) => {
                      const newPeaks = [...peaks];
                      newPeaks[i] = e.target.value;
                      setPeaks(newPeaks);
                    }}
                    className="border rounded px-2 py-1 flex-1 min-w-0"
                  />
                  <button
                    onClick={() => {
                      setPeaks(peaks.filter((_, idx) => idx !== i));
                      setCurrentFits(currentFits.filter((_, idx) => idx !== i));
                    }}
                    className="text-red-500 hover:text-red-700 font-bold px-2 text-lg leading-none"
                    title="Remove peak"
                  >
                    ×
                  </button>
                </div>
                {currentFits[i] && (
                  <div className="text-xs text-green-700 font-medium pl-10">
                    nm: {results.find(r => r.sample === file.name && r.peak === `P${i + 1}`)?.sizeNm.toFixed(1)} | 
                    FWHM: {results.find(r => r.sample === file.name && r.peak === `P${i + 1}`)?.fwhm.toFixed(4)}°
                  </div>
                )}
              </div>
            ))}
            <button 
              onClick={() => setPeaks([...peaks, '12, 16'])}
              className="mt-2 px-4 py-1 bg-purple-200 text-purple-800 rounded hover:bg-purple-300 text-sm self-start shrink-0 font-bold"
            >
              + PEAK
            </button>
          </div>
          
          <button 
            onClick={handleCalculate}
            className="mt-4 w-full py-3 bg-blue-200 text-blue-900 font-bold rounded hover:bg-blue-300 text-lg shrink-0 transition-colors"
          >
            CALCULATE
          </button>
        </div>
      </div>
    </div>
  );
}
