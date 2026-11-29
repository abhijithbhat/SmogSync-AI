import { useEffect, useRef, useState } from 'react';
import { questionFacts, validateGeneratedText, type EdgeFact } from './grounding';

type Phase = 'idle' | 'loading' | 'ready' | 'generating' | 'stopped';
interface Answer { key: string; text: string; sources: string[] }
interface Props { question: string; facts: EdgeFact[]; language: string; dataState: string; onFallback: () => void }

export function SyncMindEdge({ question, facts, language, dataState, onFallback }: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('');
  const [cpuOnly, setCpuOnly] = useState(false);
  const [progress, setProgress] = useState({ loaded: 0, total: 0 });
  const [answer, setAnswer] = useState<Answer | null>(null);
  const worker = useRef<Worker | null>(null);
  const timeout = useRef<number | undefined>(undefined);
  const submitted = useRef<{ key: string; facts: EdgeFact[] } | null>(null);
  const candidates = questionFacts(question, facts);
  const key = JSON.stringify([question, candidates, language, dataState]);
  const current = useRef({ key, onFallback });
  useEffect(() => { current.current = { key, onFallback }; }, [key, onFallback]);
  useEffect(() => () => {
    window.clearTimeout(timeout.current);
    worker.current?.terminate();
    worker.current = null;
  }, []);

  function stop(reason: string) {
    window.clearTimeout(timeout.current);
    worker.current?.terminate();
    worker.current = null;
    submitted.current = null;
    setAnswer(null);
    setPhase('stopped');
    setMessage(reason);
  }

  function fail(reason: string) {
    const explainInstead = submitted.current?.key === current.current.key;
    stop(reason + ' Explain Plan is available with local rules.');
    if (explainInstead) current.current.onFallback();
  }

  function load() {
    if (!window.isSecureContext || typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
      stop('This browser lacks secure worker or WebAssembly support. Use Explain Plan.');
      return;
    }
    if (!navigator.onLine) { stop('You’re offline. Reconnect to load the model or use Explain Plan.'); return; }
    setProgress({ loaded: 0, total: 0 });
    setAnswer(null);
    setPhase('loading');
    setMessage('Loading the runtime and verifying model files…');
    try {
      const instance = new Worker('/edge/worker.js', { type: 'module' });
      worker.current = instance;
      instance.onerror = () => { if (worker.current === instance) fail('The model worker stopped.'); };
      instance.onmessage = ({ data }) => {
        if (worker.current !== instance) return;
        switch (data?.type) {
          case 'progress':
            setProgress({ loaded: data.loaded, total: data.total });
            return;
          case 'ready':
            window.clearTimeout(timeout.current);
            setPhase('ready');
            setMessage('Model ready on ' + (data.device === 'webgpu' ? 'WebGPU.' : 'CPU (WebAssembly).'));
            return;
          case 'result': {
            const request = submitted.current;
            if (!request) return;
            window.clearTimeout(timeout.current);
            if (request.key !== current.current.key) {
              submitted.current = null;
              setPhase('ready');
              setMessage('The question or plan changed. Generate again for the current plan.');
              return;
            }
            const sources = validateGeneratedText(data.text, request.facts);
            if (!sources) { fail('The generated answer did not match the plan.'); return; }
            setAnswer({ key: request.key, text: data.text.trim(), sources: sources.map(f => f.source) });
            submitted.current = null;
            setPhase('ready');
            setMessage('On-device generation complete.');
            return;
          }
          case 'failed':
            if (data.reason === 'download') { fail('The model download failed. Reconnect and try again.'); return; }
            if (data.reason === 'integrity') { fail('A downloaded model file failed verification.'); return; }
            if (data.reason === 'initialization') { fail('This device could not initialise the model. Try CPU or free some memory.'); return; }
            fail('The model could not complete this operation. Try CPU or free some memory.');
            return;
          default:
            fail('Unexpected message from the model worker.');
        }
      };
      timeout.current = window.setTimeout(() => fail('Model loading timed out.'), 180_000);
      instance.postMessage({ type: 'load', cpuOnly });
    } catch { fail('This browser could not start the model worker.'); }
  }

  function generate() {
    if (!worker.current || phase !== 'ready') return;
    setAnswer(null);
    if (!candidates.length || language !== 'en') {
      setMessage('Use the local rule-based explanation for this question.');
      onFallback();
      return;
    }
    submitted.current = { key, facts: candidates };
    setPhase('generating');
    setMessage('Generating from the current plan on this device…');
    timeout.current = window.setTimeout(() => fail('Generation timed out.'), 45_000);
    try {
      worker.current.postMessage({ type: 'generate', question, facts: candidates.map(f => f.sentences) });
    } catch { fail('The model worker stopped.'); }
  }

  const button = 'px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg disabled:opacity-60';
  const active = phase === 'ready' || phase === 'generating';
  return <section aria-labelledby="syncmind-edge-heading" className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
    <h3 id="syncmind-edge-heading" className="font-semibold text-[#103B36]">SyncMind Edge</h3>
    <p className="text-sm">Generate a short English explanation of the question above using SmolLM2 on your device.
      Its wording is limited to facts and actions supported by your plan.</p>
    {!active && <p className="text-xs text-[#52625F]">Loading downloads public model files from Hugging Face
      (120 MB on WebGPU or 139.3 MB on CPU) plus up to 27.6 MB of runtime files from this site.
      Allow about 1 GB of free memory on a desktop. Your question and household details stay in this browser. Closing this view unloads the model.</p>}
    <div className="flex flex-wrap items-center gap-3">
      {!active && phase !== 'loading' && <>
        <button type="button" className={button} disabled={language !== 'en'} onClick={load}>Load on-device model</button>
        <label className="text-xs"><input type="checkbox" checked={cpuOnly} onChange={e => setCpuOnly(e.target.checked)} /> Use CPU</label>
      </>}
      {active && <button type="button" className={button} disabled={phase === 'generating' || question.trim().length < 3 || language !== 'en'}
        onClick={generate}>Generate on device</button>}
      {(active || phase === 'loading') && <button type="button" className={button} onClick={() => stop(
        phase === 'ready' ? 'Model unloaded.' : 'Cancelled. Explain Plan is still available.')} >
        {phase === 'ready' ? 'Unload model' : 'Cancel'}</button>}
    </div>
    {language !== 'en' && <p className="text-xs">Edge supports English. Use Explain Plan for Hindi.</p>}
    {phase === 'loading' && progress.total > 0 && <label className="text-xs block">Model files · {(progress.loaded / 1e6).toFixed(1)} / {(progress.total / 1e6).toFixed(1)} MB
      <progress className="block w-full" value={progress.loaded} max={progress.total} /></label>}
    <p role="status" className="text-xs text-[#52625F]">{message}</p>
    {answer?.key === key && <div className="space-y-1">
      <p className="text-xs font-semibold text-[#103B36]">Generated on device · SmolLM2-135M-Instruct · {dataState.replaceAll('_', ' ')}</p>
      <p className="text-sm">{answer.text}</p>
      <p className="text-xs text-[#52625F]">Plan evidence · {answer.sources.join(' · ')}</p>
    </div>}
  </section>;
}
