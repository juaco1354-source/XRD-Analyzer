import React, { useState, useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { ProcessedData, FitResult } from '../types';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';

import { generateChartPNG } from '../utils/export';

interface PhaseIdentifierProps {
  processedFiles: ProcessedData[];
  stackedData: { [key: string]: any }[];
  columns: string[];
  fitResults: FitResult[];
  xRange: [number, number];
}

const toSubscript = (str: string) => {
  const subs: { [key: string]: string } = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' };
  return str.replace(/[0-9]/g, m => subs[m]);
};

export default function PhaseIdentifier({ processedFiles, stackedData, columns, fitResults, xRange }: PhaseIdentifierProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  
  const [phases, setPhases] = useState([
    { id: 'p1', name: 'PbI₂', color: 'darkorange' },
    { id: 'p2', name: 'MAPbI3', color: 'blue' },
    { id: 'p3', name: 'ITO', color: 'purple' },
    { id: 'p4', name: 'Holder', color: 'gray' }
  ]);
  const [selectedPhaseId, setSelectedPhaseId] = useState<string>("p1");
  const [marks, setMarks] = useState<{ id: string; phaseId: string; x: number; y: number; curve: string }[]>([]);
  const [customSampleNames, setCustomSampleNames] = useState<{ [key: string]: string }>(() => {
    const init: any = {};
    columns.forEach(col => init[col] = col);
    return init;
  });

  useEffect(() => {
    if (!chartRef.current || stackedData.length === 0) return;

    const containerWidth = chartRef.current.clientWidth;
    const containerHeight = chartRef.current.clientHeight;
    const margin = { top: 40, right: 200, bottom: 50, left: 60 };
    
    // Make plot area square and fit within container
    const size = Math.min(
      containerWidth - margin.left - margin.right,
      containerHeight - margin.top - margin.bottom
    );
    const width = size;
    const height = size;
    
    const totalBlockWidth = width + margin.left + margin.right;
    const xOffset = Math.max(0, (containerWidth - totalBlockWidth) / 2);
    const yOffset = Math.max(0, (containerHeight - (height + margin.top + margin.bottom)) / 2);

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

    const maxOffset = (columns.length - 1) * 1.2;
    const y = d3.scaleLinear()
      .domain([-0.5, maxOffset + 2.0])
      .range([height, 0]);

    // Bounding box
    svg.append('rect')
      .attr('width', width)
      .attr('height', height)
      .attr('fill', 'none')
      .attr('stroke', 'black')
      .attr('stroke-width', 1.5);

    // Axes
    svg.append('g')
      .attr('transform', `translate(0,${height})`)
      .call(d3.axisBottom(x))
      .selectAll('text')
      .style('font-size', '15px');
      
    svg.append('text')
      .attr('x', width / 2)
      .attr('y', height + 40)
      .attr('fill', 'black')
      .style('font-size', '15px')
      .style('text-anchor', 'middle')
      .text('2θ (°)');

    svg.append('g')
      .call(d3.axisLeft(y).ticks(0))
      .selectAll('text')
      .style('font-size', '15px');
      
    svg.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('y', -40)
      .attr('x', -height / 2)
      .attr('fill', 'black')
      .style('font-size', '15px')
      .style('text-anchor', 'middle')
      .text('Intensity (a.u.)');

    // Clip path
    svg.append("defs").append("clipPath")
      .attr("id", "clip-phase")
      .append("rect")
      .attr("width", width)
      .attr("height", height);

    const chartArea = svg.append('g').attr("clip-path", "url(#clip-phase)");

    // Plot curves
    const line = d3.line<any>()
      .x(d => x(d.t))
      .y(d => y(d.val));

    columns.forEach((col, i) => {
      const offset = i * 1.2;
      const curveData = stackedData.map(d => ({ t: d.t, val: (d[col] || 0) + offset }));
      
      chartArea.append('path')
        .datum(curveData)
        .attr('fill', 'none')
        .attr('stroke', d3.schemeCategory10[i % 10])
        .attr('stroke-width', 1.2)
        .attr('d', line);
    });

    // Legend Box
    const legendWidth = Math.max(150, Math.max(...columns.map(n => (customSampleNames[n] || n).length)) * 8 + 60);
    const legendHeight = 30 + columns.length * 20;
    const legendY = Math.max(20, height / 2 - legendHeight / 2);
    const legendGroup = svg.append('g').attr('transform', `translate(${width + 20}, ${legendY})`);

    legendGroup.append('rect')
      .attr('width', legendWidth)
      .attr('height', legendHeight)
      .attr('fill', 'white')
      .attr('stroke', 'black')
      .attr('stroke-width', 1);

    legendGroup.append('text')
      .attr('x', legendWidth / 2)
      .attr('y', 20)
      .attr('fill', 'black')
      .style('font-family', 'Arial, sans-serif')
      .style('font-size', '11px')
      .style('font-weight', 'bold')
      .style('text-anchor', 'middle')
      .text('Samples');

    columns.forEach((col, i) => {
      const itemY = 40 + i * 20;
      legendGroup.append('line')
        .attr('x1', 10).attr('x2', 30)
        .attr('y1', itemY - 4).attr('y2', itemY - 4)
        .attr('stroke', d3.schemeCategory10[i % 10])
        .attr('stroke-width', 1.6);
      legendGroup.append('text')
        .attr('x', 40).attr('y', itemY)
        .attr('fill', 'black')
        .style('font-family', 'Arial, sans-serif')
        .style('font-size', '11px')
        .text(customSampleNames[col] || col);
    });

    // Add marks
    const marksGroup = chartArea.append('g').attr('class', 'marks');
    
    const drag = d3.drag<SVGGElement, any>()
      .on('drag', (event, d) => {
        const newX = x.invert(event.x);
        setMarks(prev => prev.map(m => m.id === d.id ? { ...m, x: newX } : m));
      });

    const markNodes = marksGroup.selectAll('g.mark')
      .data(marks, (d: any) => d.id);

    const markEnter = markNodes.enter()
      .append('g')
      .attr('class', 'mark')
      .attr('transform', (d: any) => `translate(${x(d.x)}, 0)`)
      .style('cursor', 'ew-resize')
      .call(drag as any);

    markEnter.append('line')
      .attr('y1', 20)
      .attr('y2', height)
      .attr('stroke', (d: any) => phases.find(p => p.id === d.phaseId)?.color || 'black')
      .attr('stroke-dasharray', '5,5')
      .attr('opacity', 0.7);

    // Invisible thick line for easier dragging
    markEnter.append('line')
      .attr('y1', 20)
      .attr('y2', height)
      .attr('stroke', 'transparent')
      .attr('stroke-width', 15);

    markEnter.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -20)
      .attr('y', 15)
      .attr('fill', (d: any) => phases.find(p => p.id === d.phaseId)?.color || 'black')
      .style('font-size', '14px')
      .style('font-weight', 'bold')
      .style('text-anchor', 'end')
      .text((d: any) => phases.find(p => p.id === d.phaseId)?.name || '');

    markNodes.attr('transform', (d: any) => `translate(${x(d.x)}, 0)`);
    markNodes.exit().remove();

    // Click to add mark
    svg.append('rect')
      .attr('width', width)
      .attr('height', height)
      .attr('fill', 'transparent')
      .on('click', (event) => {
        const [mx, my] = d3.pointer(event);
        const xVal = x.invert(mx);
        const yVal = y.invert(my);
        
        // Find closest curve
        let closestCol = columns[0];
        let minDiff = Infinity;
        columns.forEach((col, i) => {
          const offset = i * 1.2;
          if (Math.abs(yVal - offset) < minDiff) {
            minDiff = Math.abs(yVal - offset);
            closestCol = col;
          }
        });

        if (minDiff < 0.5) {
          setMarks([...marks, {
            id: Math.random().toString(36).substr(2, 9),
            phaseId: selectedPhaseId,
            x: xVal,
            y: yVal,
            curve: closestCol
          }]);
        }
      });

  }, [stackedData, columns, marks, selectedPhaseId, phases, customSampleNames]);

  const handleDownloadZip = async () => {
    const zip = new JSZip();
    const datosLimpios = zip.folder("clean_data");
    const resultados = zip.folder("XRD_Results");
    
    if (!datosLimpios || !resultados) return;

    // 1. Individual TXT files
    processedFiles.forEach(p => {
      let content = "2theta\tIntensity\n";
      p.data.forEach(d => {
        content += `${d.t.toFixed(4)}\t${d.i.toFixed(4)}\n`;
      });
      const fileName = customSampleNames[p.name] || p.name;
      datosLimpios.file(`${fileName}.txt`, content);
    });

    // 2. Master stacked file
    const cols = ['2theta', ...processedFiles.map(f => f.name)];
    const headerCols = ['2theta', ...processedFiles.map(f => customSampleNames[f.name] || f.name)];
    let masterContent = headerCols.join('\t') + '\n';
    stackedData.forEach(row => {
      const rowData = cols.map(col => {
        if (col === '2theta') return row.t.toFixed(4);
        return (row[col] || 0).toFixed(4);
      });
      masterContent += rowData.join('\t') + '\n';
    });
    datosLimpios.file('stacked_comparative_data.txt', masterContent);

    // 3. PNG Graphs
    const noNormBlob = await generateChartPNG(processedFiles, 'comparativo_no_normalizado', xRange, undefined, customSampleNames);
    resultados.file('non_normalized_comparative.png', noNormBlob);

    const normBlob = await generateChartPNG(processedFiles, 'comparativo_normalizado', xRange, undefined, customSampleNames);
    resultados.file('normalized_comparative.png', normBlob);

    const stackBlob = await generateChartPNG(processedFiles, 'stack_apilado_normalizado', xRange, undefined, customSampleNames);
    resultados.file('normalized_stacked.png', stackBlob);

    for (const p of processedFiles) {
      const indBlob = await generateChartPNG(processedFiles, 'individual', xRange, p, customSampleNames);
      const fileName = customSampleNames[p.name] || p.name;
      resultados.file(`${fileName}.png`, indBlob);
    }

    // 4. Excel Report
    const formattedResults = fitResults.map(r => {
      // Find P1 for this sample to calculate I_Rel_Raw
      const p1 = fitResults.find(res => res.sample === r.sample && res.peak === 'P1');
      const iRelRaw = p1 && p1.maxI > 0 ? (r.maxI / p1.maxI) : (r.peak === 'P1' ? 1.0 : 0.0);
      const sampleName = customSampleNames[r.sample] || r.sample;

      return {
        'Sample': sampleName,
        'Peak ID': r.peak,
        '2theta Position': r.t.toFixed(4),
        'FWHM (°)': r.fwhm.toFixed(4),
        'Size (nm)': r.sizeNm.toFixed(2),
        'd-Spacing (Å)': r.dSpacing.toFixed(4),
        'Max Raw Intensity': r.maxI.toFixed(4),
        'Fit Intensity': r.fitI.toFixed(4),
        'I_Rel_Raw': iRelRaw.toFixed(4),
        'Centroid': r.t.toFixed(4),
        'Shape Factor (η)': r.eta.toFixed(4)
      };
    });

    const ws = XLSX.utils.json_to_sheet(formattedResults);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Results");
    const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    resultados.file("XRD_Quant_Results.xlsx", excelBuffer);

    // 5. Final SVG & PNG
    if (chartRef.current) {
      const svgElement = chartRef.current.querySelector('svg');
      if (svgElement) {
        const serializer = new XMLSerializer();
        let source = serializer.serializeToString(svgElement);
        if (!source.match(/^<svg[^>]+xmlns="http\:\/\/www\.w3\.org\/2000\/svg"/)) {
          source = source.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
        }
        if (!source.match(/^<svg[^>]+"http\:\/\/www\.w3\.org\/1999\/xlink"/)) {
          source = source.replace(/^<svg/, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
        }
        source = '<?xml version="1.0" standalone="no"?>\r\n' + source;
        resultados.file("Final_Identified_Stack.svg", source);

        const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);
        const img = new Image();
        await new Promise<void>((resolve) => {
          img.onload = () => {
            const canvas = document.createElement('canvas');
            const scale = 4;
            canvas.width = svgElement.clientWidth * scale;
            canvas.height = svgElement.clientHeight * scale;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.fillStyle = 'white';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.scale(scale, scale);
              ctx.drawImage(img, 0, 0);
              canvas.toBlob((blob) => {
                if (blob) resultados.file('Final_Identified_Stack.png', blob);
                resolve();
              }, 'image/png');
            } else {
              resolve();
            }
          };
          img.src = url;
        });
      }
    }

    // Generate ZIP
    const content = await zip.generateAsync({ type: "blob" });
    saveAs(content, "Full_XRD_Report.zip");
  };

  const handleExport = React.useCallback(() => {
    if (!chartRef.current) return;
    const svgElement = chartRef.current.querySelector('svg');
    if (!svgElement) return;

    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgElement);
    if (!source.match(/^<svg[^>]+xmlns="http\:\/\/www\.w3\.org\/2000\/svg"/)) {
      source = source.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    if (!source.match(/^<svg[^>]+"http\:\/\/www\.w3\.org\/1999\/xlink"/)) {
      source = source.replace(/^<svg/, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
    }

    source = '<?xml version="1.0" standalone="no"?>\r\n' + source;
    const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);
    
    // Download SVG
    const a = document.createElement("a");
    a.href = url;
    a.download = "Final_Identified_Stack.svg";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // Download PNG
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      // 400 DPI roughly means 4x scale for standard 96 DPI screen
      const scale = 4;
      canvas.width = svgElement.clientWidth * scale;
      canvas.height = svgElement.clientHeight * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        const pngUrl = canvas.toDataURL('image/png');
        const aPng = document.createElement('a');
        aPng.href = pngUrl;
        aPng.download = 'Final_Identified_Stack.png';
        document.body.appendChild(aPng);
        aPng.click();
        document.body.removeChild(aPng);
      }
    };
    img.src = url;
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        handleExport();
      } else if (e.key === 'z' || (e.ctrlKey && e.key === 'z')) {
        setMarks(prev => prev.slice(0, -1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleExport]);

  return (
    <div className="flex h-full p-4 gap-4">
      <div className="w-64 bg-white p-4 rounded-lg shadow-sm border border-slate-200 flex flex-col shrink-0">
        <h3 className="text-lg font-bold mb-2">Phases</h3>
        <div className="flex flex-wrap gap-1 mb-3">
          {['α', 'β', 'γ', 'δ', 'ε', 'θ', 'λ', 'μ', 'π', 'σ', 'τ', 'φ', 'ω'].map(letter => (
            <button
              key={letter}
              onClick={() => {
                setPhases(phases.map(p => p.id === selectedPhaseId ? { ...p, name: p.name + letter } : p));
              }}
              className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-xs font-serif border border-slate-200"
              title={`Add ${letter} to selected phase`}
            >
              {letter}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3 flex-1 overflow-y-auto max-h-48">
          {phases.map(p => (
            <div key={p.id} className="flex items-center gap-2">
              <input
                type="radio"
                name="phase"
                value={p.id}
                checked={selectedPhaseId === p.id}
                onChange={() => setSelectedPhaseId(p.id)}
                className="w-4 h-4 cursor-pointer"
                style={{ accentColor: p.color }}
              />
              <div className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: p.color }}></div>
              <input
                type="text"
                value={p.name}
                onChange={(e) => {
                  const newName = toSubscript(e.target.value);
                  setPhases(phases.map(phase => phase.id === p.id ? { ...phase, name: newName } : phase));
                }}
                className="border-b border-slate-300 px-1 py-0.5 text-sm w-full focus:outline-none focus:border-indigo-500 font-bold"
                style={{ color: p.color }}
              />
            </div>
          ))}
        </div>
        
        <button
          onClick={() => {
            const newId = `p${phases.length + 1}`;
            const colors = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe', '#008080', '#e6beff', '#9a6324', '#fffac8', '#800000', '#aaffc3', '#808000', '#ffd8b1', '#000075', '#808080', '#ffffff', '#000000'];
            setPhases([...phases, { id: newId, name: `Phase ${phases.length + 1}`, color: colors[phases.length % colors.length] }]);
          }}
          className="mt-2 px-4 py-2 bg-indigo-100 text-indigo-800 rounded hover:bg-indigo-200 font-medium text-sm shrink-0"
        >
          + Add Phase
        </button>

        <h3 className="text-lg font-bold mt-4 mb-2">Samples</h3>
        <div className="flex flex-col gap-2 overflow-y-auto max-h-32 border-b border-slate-100 pb-2 mb-2">
          {columns.map(col => (
            <div key={col} className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: d3.schemeCategory10[columns.indexOf(col) % 10] }}></div>
              <input
                type="text"
                value={customSampleNames[col] || col}
                onChange={(e) => setCustomSampleNames(prev => ({ ...prev, [col]: e.target.value }))}
                className="border-b border-slate-300 px-1 py-0.5 text-xs w-full focus:outline-none focus:border-indigo-500"
              />
            </div>
          ))}
        </div>

        <button
          onClick={() => setMarks(marks.slice(0, -1))}
          className="mt-auto px-4 py-2 bg-slate-200 text-slate-800 rounded hover:bg-slate-300 font-medium shrink-0"
        >
          Undo Last
        </button>
        <button
          onClick={handleExport}
          className="mt-2 px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 font-bold"
        >
          EXPORT (ENTER)
        </button>
        <button
          onClick={handleDownloadZip}
          className="mt-2 px-4 py-2 bg-emerald-600 text-white rounded hover:bg-emerald-700 font-bold"
        >
          DOWNLOAD ALL (ZIP)
        </button>
      </div>

      <div className="flex-1 bg-white rounded-lg shadow-inner border border-slate-200 p-4 relative min-w-0 overflow-hidden" ref={chartRef}>
        {/* D3 Chart will render here */}
      </div>
    </div>
  );
}
