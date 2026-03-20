import React, { useState, useCallback } from 'react';
import { Upload, FileText, Download, BarChart2, Layers } from 'lucide-react';
import { ProcessedData } from '../types';
import * as d3 from 'd3';

interface FileProcessorProps {
  onProcessed: (files: ProcessedData[], stacked: { [key: string]: any }[]) => void;
}

export default function FileProcessor({ onProcessed }: FileProcessorProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stackedData, setStackedData] = useState<{ [key: string]: any }[]>([]);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const droppedFiles = (Array.from(e.dataTransfer.files) as File[]).filter(f => f.name.match(/\.(ras|csv|txt|xy|xls)$/i));
    setFiles(prev => [...prev, ...droppedFiles]);
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selectedFiles = (Array.from(e.target.files) as File[]).filter(f => f.name.match(/\.(ras|csv|txt|xy|xls)$/i));
      setFiles(prev => [...prev, ...selectedFiles]);
    }
  };

  const processFiles = async () => {
    setIsProcessing(true);
    setProgress(0);
    const processed: ProcessedData[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const text = await readFileAsText(file, 'latin1');
      const lines = text.split('\n');
      const data: { t: number; i: number; in: number }[] = [];
      let maxI = 0;

      if (text.includes('*RAS_INT_START')) {
        let inData = false;
        for (const line of lines) {
          if (line.includes('*RAS_INT_START')) {
            inData = true;
            continue;
          }
          if (line.includes('*RAS_INT_END')) break;
          if (inData) {
            const parts = line.trim().split(/\s+/);
            if (parts.length >= 2) {
              const t = parseFloat(parts[0]);
              const intensity = parseFloat(parts[1]);
              if (!isNaN(t) && !isNaN(intensity)) {
                data.push({ t, i: intensity, in: 0 });
                if (intensity > maxI) maxI = intensity;
              }
            }
          }
        }
      } else {
        for (const line of lines) {
          // Reemplazamos delimitadores comunes por espacios para un split limpio
          // Nota: Reemplazamos ';' y ',' pero cuidamos no romper decimales si el archivo usa coma decimal
          // Si detectamos un punto en la línea, asumimos que la coma es separador de columna
          let cleanLine = line.replace(/;/g, ' ');
          if (cleanLine.includes('.')) {
            cleanLine = cleanLine.replace(/,/g, ' ');
          } else {
            // Si no hay puntos, la coma podría ser el decimal (Formato Europeo)
            cleanLine = cleanLine.replace(/,/g, '.');
          }
          
          const parts = cleanLine.trim().split(/\s+/);

          // Solo procesamos si hay al menos dos columnas
          if (parts.length >= 2) {
            const t = Number(parts[0]);
            const intensity = Number(parts[1]);
            
            // EL FILTRO: Si esto falla (NaN), es una línea de texto (Header) y la ignoramos
            if (!isNaN(t) && !isNaN(intensity)) {
              data.push({ t, i: intensity, in: 0 });
              if (intensity > maxI) maxI = intensity;
            }
          }
        }
      }

      if (data.length === 0) continue;

      // Normalize
      data.forEach(d => {
        d.in = maxI > 0 ? d.i / maxI : d.i;
      });

      processed.push({
        name: file.name.replace(/\.(ras|csv|txt|xy|xls)$/i, ''),
        data,
        maxI
      });
      setProgress(((i + 1) / files.length) * 100);
    }

    // Create stacked data (outer merge by 2theta)
    const allThetas = new Set<number>();
    processed.forEach(p => p.data.forEach(d => allThetas.add(d.t)));
    const sortedThetas = Array.from(allThetas).sort((a, b) => a - b);

    const stackedDataResult: { [key: string]: any }[] = sortedThetas.map(t => {
      const row: { [key: string]: any } = { t };
      processed.forEach(p => {
        const point = p.data.find(d => Math.abs(d.t - t) < 0.0001);
        row[p.name] = point ? point.in : 0;
      });
      return row;
    });

    setStackedData(stackedDataResult);
    setIsProcessing(false);
    onProcessed(processed, stackedDataResult);
  };

  const readFileAsText = (file: File, encoding: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = e => resolve(e.target?.result as string);
      reader.onerror = e => reject(e);
      reader.readAsText(file, encoding);
    });
  };

  const handleDownloadStacked = () => {
    if (stackedData.length === 0) return;
    
    // Create header
    const columns = ['2theta', ...files.map(f => f.name)];
    let content = columns.join('\t') + '\n';
    
    // Add rows
    stackedData.forEach(row => {
      const rowData = columns.map(col => {
        if (col === '2theta') return row.t.toFixed(4);
        return (row[col] || 0).toFixed(4);
      });
      content += rowData.join('\t') + '\n';
    });

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stacked_comparative_data.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-8 max-w-4xl mx-auto w-full flex-1 flex flex-col">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-slate-800 mb-2">1. Mass Processing and Automation</h2>
        <p className="text-slate-600">
          Upload your .ras, .csv, .txt, .xy, or .xls files. The system will extract raw data, normalize it, and generate the data matrix for analysis.
        </p>
      </div>

      <div
        onDrop={handleDrop}
        onDragOver={e => e.preventDefault()}
        className="border-2 border-dashed border-indigo-300 rounded-xl p-12 text-center bg-white hover:bg-indigo-50 transition-colors cursor-pointer flex flex-col items-center justify-center"
      >
        <Upload className="w-12 h-12 text-indigo-400 mb-4" />
        <p className="text-lg font-medium text-slate-700 mb-2">Drag and drop .ras, .csv, .txt, .xy, .xls files here</p>
        <p className="text-sm text-slate-500 mb-4">or</p>
        <label className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-md font-medium cursor-pointer transition-colors">
          Select Files
          <input type="file" multiple accept=".ras,.csv,.txt,.xy,.xls" className="hidden" onChange={handleFileSelect} />
        </label>
      </div>

      {files.length > 0 && (
        <div className="mt-8 bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-semibold text-slate-800">Loaded Files ({files.length})</h3>
            <div className="flex gap-2">
              {stackedData.length > 0 && (
                <button
                  onClick={handleDownloadStacked}
                  className="bg-indigo-100 hover:bg-indigo-200 text-indigo-700 px-4 py-2 rounded-md font-medium transition-colors flex items-center"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download TXT
                </button>
              )}
              <button
                onClick={processFiles}
                disabled={isProcessing}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2 rounded-md font-medium transition-colors disabled:opacity-50 flex items-center"
              >
                {isProcessing ? 'Processing...' : 'Process Data'}
              </button>
            </div>
          </div>

          {isProcessing && (
            <div className="w-full bg-slate-200 rounded-full h-2.5 mb-4">
              <div className="bg-emerald-600 h-2.5 rounded-full transition-all duration-300" style={{ width: `${progress}%` }}></div>
            </div>
          )}

          <div className="max-h-60 overflow-y-auto border border-slate-100 rounded-md mb-4">
            <ul className="divide-y divide-slate-100">
              {files.map((f, i) => (
                <li key={i} className="py-2 px-4 flex items-center text-sm text-slate-600">
                  <FileText className="w-4 h-4 mr-2 text-slate-400" />
                  {f.name}
                </li>
              ))}
            </ul>
          </div>
          
          {stackedData.length > 0 && (
            <div className="mt-6 p-4 bg-slate-50 rounded-lg border border-slate-200">
              <h4 className="font-medium text-slate-800 mb-2 flex items-center">
                <BarChart2 className="w-5 h-5 mr-2 text-indigo-500" />
                Data Processed Successfully
              </h4>
              <p className="text-sm text-slate-600">
                Normalized data and comparative stack have been generated. You can download the master file or proceed to the quantitative fitting phase.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
