import React, { useState } from 'react';
import FileProcessor from './components/FileProcessor';
import FittingEngine from './components/FittingEngine';
import PhaseIdentifier from './components/PhaseIdentifier';
import { ProcessedData, FitResult } from './types';

export default function App() {
  const [phase, setPhase] = useState<1 | 2 | 3>(1);
  const [processedFiles, setProcessedFiles] = useState<ProcessedData[]>([]);
  const [stackedData, setStackedData] = useState<{ [key: string]: any }[]>([]);
  const [fitResults, setFitResults] = useState<FitResult[]>([]);
  const [xRangeStr, setXRangeStr] = useState<[string, string]>(['0', '90']);
  
  const minVal = Number(xRangeStr[0]);
  const maxVal = Number(xRangeStr[1]);
  const xRange: [number, number] = [
    isNaN(minVal) ? 0 : minVal, 
    isNaN(maxVal) ? 90 : maxVal
  ];

  return (
    <div className="h-screen w-screen bg-slate-50 text-slate-900 font-sans flex flex-col overflow-hidden">
      <header className="bg-indigo-900 text-white p-4 shadow-md flex items-center justify-between z-10 shrink-0">
        <div className="flex flex-col">
          <h1 className="text-xl font-bold tracking-tight">XRD ANALYZER</h1>
          <div className="text-xs text-indigo-300 mt-0.5">
            Developer: Juan José Patiño López | Email: juan.patino11@udea.edu.co
          </div>
        </div>
        
        <div className="flex items-center gap-2 bg-indigo-800 p-2 rounded-lg border border-indigo-700">
          <span className="text-xs font-bold text-indigo-200">2θ RANGE:</span>
          <input 
            type="text" 
            value={xRangeStr[0]} 
            onChange={e => setXRangeStr([e.target.value, xRangeStr[1]])} 
            className="w-16 text-black px-1 py-0.5 rounded text-sm font-mono text-center" 
          />
          <span className="text-xs font-bold text-indigo-200">-</span>
          <input 
            type="text" 
            value={xRangeStr[1]} 
            onChange={e => setXRangeStr([xRangeStr[0], e.target.value])} 
            className="w-16 text-black px-1 py-0.5 rounded text-sm font-mono text-center" 
          />
        </div>

        <nav className="flex space-x-2">
          <button
            onClick={() => setPhase(1)}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              phase === 1 ? 'bg-indigo-600' : 'bg-indigo-800 hover:bg-indigo-700'
            }`}
          >
            1. Data Loading
          </button>
          <button
            onClick={() => setPhase(2)}
            disabled={processedFiles.length === 0}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              phase === 2 ? 'bg-indigo-600' : 'bg-indigo-800 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed'
            }`}
          >
            2. Quantitative Fitting
          </button>
          <button
            onClick={() => setPhase(3)}
            disabled={stackedData.length === 0}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              phase === 3 ? 'bg-indigo-600' : 'bg-indigo-800 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed'
            }`}
          >
            3. Phase Identification
          </button>
        </nav>
      </header>

      <main className="flex-1 flex flex-col overflow-hidden relative">
        {phase === 1 && (
          <FileProcessor
            onProcessed={(files, stacked) => {
              setProcessedFiles(files);
              setStackedData(stacked);
              setPhase(2);
            }}
          />
        )}
        {phase === 2 && (
          <FittingEngine
            files={processedFiles}
            results={fitResults}
            xRange={xRange}
            onResultsUpdate={setFitResults}
            onComplete={() => setPhase(3)}
          />
        )}
        {phase === 3 && (
          <PhaseIdentifier 
            processedFiles={processedFiles}
            stackedData={stackedData} 
            columns={processedFiles.map(f => f.name)} 
            fitResults={fitResults}
            xRange={xRange}
          />
        )}
      </main>
    </div>
  );
}

