import * as d3 from 'd3';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { ProcessedData } from '../types';

export const generateChartPNG = async (
  data: ProcessedData[],
  type: 'individual' | 'comparativo_no_normalizado' | 'comparativo_normalizado' | 'stack_apilado_normalizado',
  xRange: [number, number],
  singleData?: ProcessedData,
  customSampleNames?: { [key: string]: string }
): Promise<Blob> => {
  return new Promise((resolve) => {
    const height = 600;
    const margin = { top: 40, right: 250, bottom: 60, left: 80 }; // Right margin for legend
    const innerHeight = height - margin.top - margin.bottom;
    const innerWidth = innerHeight; // Square plot area
    const width = innerWidth + margin.left + margin.right;

    const svgNode = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const svg = d3.select(svgNode)
      .attr('width', width)
      .attr('height', height)
      .attr('xmlns', 'http://www.w3.org/2000/svg');

    // Add white background
    svg.append('rect')
      .attr('width', width)
      .attr('height', height)
      .attr('fill', 'white');

    const g = svg.append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3.scaleLinear().domain(xRange).range([0, innerWidth]);
    let y = d3.scaleLinear().range([innerHeight, 0]);

    // Bounding box
    g.append('rect')
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('fill', 'none')
      .attr('stroke', 'black')
      .attr('stroke-width', 2);

    // Clip path
    svg.append("defs").append("clipPath")
      .attr("id", "clip-export")
      .append("rect")
      .attr("width", innerWidth)
      .attr("height", innerHeight);

    const chartArea = g.append('g').attr("clip-path", "url(#clip-export)");

    const filterData = (d: any[]) => d.filter(p => p.t >= xRange[0] && p.t <= xRange[1]);

    // Legend setup
    const legendItems = type === 'individual' && singleData 
      ? [customSampleNames?.[singleData.name] || singleData.name] 
      : data.map(d => customSampleNames?.[d.name] || d.name);
    const legendWidth = Math.max(150, Math.max(...legendItems.map(n => n.length)) * 8 + 60);
    const legendHeight = 30 + legendItems.length * 20;
    const legendX = innerWidth + 20; // Place outside the chart area
    const legendY = Math.max(20, innerHeight / 2 - legendHeight / 2); // Center vertically

    const legendGroup = g.append('g').attr('transform', `translate(${legendX}, ${legendY})`);

    // Legend Box
    legendGroup.append('rect')
      .attr('width', legendWidth)
      .attr('height', legendHeight)
      .attr('fill', 'white')
      .attr('stroke', 'black')
      .attr('stroke-width', 1);

    // Legend Title
    legendGroup.append('text')
      .attr('x', legendWidth / 2)
      .attr('y', 20)
      .attr('fill', 'black')
      .style('font-family', 'Arial, sans-serif')
      .style('font-size', '11px')
      .style('font-weight', 'bold')
      .style('text-anchor', 'middle')
      .text('Samples');

    if (type === 'individual' && singleData) {
      const visible = filterData(singleData.data);
      const maxI = d3.max(visible, d => d.i) || 1;
      y.domain([-maxI * 0.05, maxI * 1.05]);
      chartArea.append('path')
        .datum(singleData.data)
        .attr('fill', 'none')
        .attr('stroke', 'black')
        .attr('stroke-width', 1.2)
        .attr('d', d3.line<any>().x(d => x(d.t)).y(d => y(d.i)));
      
      // Legend Item
      legendGroup.append('line')
        .attr('x1', 10).attr('x2', 30)
        .attr('y1', 35).attr('y2', 35)
        .attr('stroke', 'black').attr('stroke-width', 1.6);
      legendGroup.append('text')
        .attr('x', 40).attr('y', 39)
        .attr('fill', 'black')
        .style('font-family', 'Arial, sans-serif')
        .style('font-size', '11px')
        .text(customSampleNames?.[singleData.name] || singleData.name);
    } else if (type === 'comparativo_no_normalizado') {
      const maxI = d3.max(data, p => d3.max(filterData(p.data), d => d.i)) || 1;
      y.domain([-maxI * 0.05, maxI * 1.05]);
      data.forEach((p, i) => {
        const color = d3.schemeCategory10[i % 10];
        chartArea.append('path')
          .datum(p.data)
          .attr('fill', 'none')
          .attr('stroke', color)
          .attr('stroke-width', 1.2)
          .attr('d', d3.line<any>().x(d => x(d.t)).y(d => y(d.i)));
        
        const itemY = 40 + i * 20;
        legendGroup.append('line')
          .attr('x1', 10).attr('x2', 30)
          .attr('y1', itemY - 4).attr('y2', itemY - 4)
          .attr('stroke', color).attr('stroke-width', 1.6);
        legendGroup.append('text')
          .attr('x', 40).attr('y', itemY)
          .attr('fill', 'black')
          .style('font-family', 'Arial, sans-serif')
          .style('font-size', '11px')
          .text(customSampleNames?.[p.name] || p.name);
      });
    } else if (type === 'comparativo_normalizado') {
      y.domain([-0.05, 1.05]);
      data.forEach((p, i) => {
        const color = d3.schemeCategory10[i % 10];
        chartArea.append('path')
          .datum(p.data)
          .attr('fill', 'none')
          .attr('stroke', color)
          .attr('stroke-width', 1.2)
          .attr('d', d3.line<any>().x(d => x(d.t)).y(d => y(d.in)));
        
        const itemY = 40 + i * 20;
        legendGroup.append('line')
          .attr('x1', 10).attr('x2', 30)
          .attr('y1', itemY - 4).attr('y2', itemY - 4)
          .attr('stroke', color).attr('stroke-width', 1.6);
        legendGroup.append('text')
          .attr('x', 40).attr('y', itemY)
          .attr('fill', 'black')
          .style('font-family', 'Arial, sans-serif')
          .style('font-size', '11px')
          .text(customSampleNames?.[p.name] || p.name);
      });
    } else if (type === 'stack_apilado_normalizado') {
      const maxOffset = (data.length - 1) * 1.2;
      y.domain([-0.5, maxOffset + 2.0]);
      data.forEach((p, i) => {
        const offset = i * 1.2;
        const color = d3.schemeCategory10[i % 10];
        chartArea.append('path')
          .datum(p.data)
          .attr('fill', 'none')
          .attr('stroke', color)
          .attr('stroke-width', 1.2)
          .attr('d', d3.line<any>().x(d => x(d.t)).y(d => y(d.in + offset)));
        
        const itemY = 40 + i * 20;
        legendGroup.append('line')
          .attr('x1', 10).attr('x2', 30)
          .attr('y1', itemY - 4).attr('y2', itemY - 4)
          .attr('stroke', color).attr('stroke-width', 1.6);
        legendGroup.append('text')
          .attr('x', 40).attr('y', itemY)
          .attr('fill', 'black')
          .style('font-family', 'Arial, sans-serif')
          .style('font-size', '11px')
          .text(customSampleNames?.[p.name] || p.name);
      });
    }

    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(d3.axisBottom(x))
      .selectAll('text')
      .style('font-size', '15px');
      
    g.append('text')
      .attr('x', innerWidth / 2)
      .attr('y', innerHeight + 45)
      .attr('fill', 'black')
      .style('font-family', 'Arial, sans-serif')
      .style('font-size', '15px')
      .style('text-anchor', 'middle')
      .text('2θ (°)');
      
    g.append('g')
      .call(d3.axisLeft(y))
      .selectAll('text')
      .style('font-size', '15px');

    g.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -innerHeight / 2)
      .attr('y', -55)
      .attr('fill', 'black')
      .style('font-family', 'Arial, sans-serif')
      .style('font-size', '15px')
      .style('text-anchor', 'middle')
      .text('Intensity (a.u.)');

    const serializer = new XMLSerializer();
    const source = '<?xml version="1.0" standalone="no"?>\r\n' + serializer.serializeToString(svgNode);
    const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = 4;
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
        }, 'image/png');
      }
    };
    img.src = url;
  });
};

export const downloadFullReport = async (
  processedData: ProcessedData[],
  stackedData: { [key: string]: any }[],
  xRange: [number, number],
  customSampleNames?: { [key: string]: string }
) => {
  const zip = new JSZip();
  
  const datosLimpios = zip.folder("clean_data");
  const resultados = zip.folder("XRD_Results");
  
  if (!datosLimpios || !resultados) return;

  // 1. Individual TXT files
  processedData.forEach(p => {
    let content = "2theta\tIntensity\n";
    p.data.forEach(d => {
      content += `${d.t.toFixed(4)}\t${d.i.toFixed(4)}\n`;
    });
    const fileName = customSampleNames?.[p.name] || p.name;
    datosLimpios.file(`${fileName}.txt`, content);
  });

  // 2. Master stacked file
  const columns = ['2theta', ...processedData.map(f => f.name)];
  const headerColumns = ['2theta', ...processedData.map(f => customSampleNames?.[f.name] || f.name)];
  let masterContent = headerColumns.join('\t') + '\n';
  stackedData.forEach(row => {
    const rowData = columns.map(col => {
      if (col === '2theta') return row.t.toFixed(4);
      return (row[col] || 0).toFixed(4);
    });
    masterContent += rowData.join('\t') + '\n';
  });
  datosLimpios.file('stacked_comparative_data.txt', masterContent);

  // 3. PNG Graphs
  const noNormBlob = await generateChartPNG(processedData, 'comparativo_no_normalizado', xRange, undefined, customSampleNames);
  resultados.file('non_normalized_comparative.png', noNormBlob);

  const normBlob = await generateChartPNG(processedData, 'comparativo_normalizado', xRange, undefined, customSampleNames);
  resultados.file('normalized_comparative.png', normBlob);

  const stackBlob = await generateChartPNG(processedData, 'stack_apilado_normalizado', xRange, undefined, customSampleNames);
  resultados.file('normalized_stacked.png', stackBlob);

  for (const p of processedData) {
    const indBlob = await generateChartPNG(processedData, 'individual', xRange, p, customSampleNames);
    const fileName = customSampleNames?.[p.name] || p.name;
    resultados.file(`${fileName}.png`, indBlob);
  }

  // Generate ZIP
  const content = await zip.generateAsync({ type: "blob" });
  saveAs(content, "Full_XRD_Report.zip");
};
