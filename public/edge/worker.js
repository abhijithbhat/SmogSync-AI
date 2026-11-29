// Static public downloads are completed before the worker receives a question or plan facts.
const modelRoot = 'https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/resolve/12fd25f77366fa6b3b4b768ec3050bf629380bac/';
const manifest = {
  'config.json': [861, 'jrdA6Lvkz/lep7RYjReiQy3rFugHW8WCj/e6m+lNmCo='],
  'generation_config.json': [132, 'h7kW7aqrZrOJm50N0HUnJ9/2ZmaG2gUE2JrgpuBVoBM='],
  'tokenizer.json': [2104556, 'nKms3bZSWhlOyKx6h/JPu6cjKpoV/6GvDBIk/NiI5Hw='],
  'tokenizer_config.json': [3764, 'Tsd9RPYu/rONfgRKHbMY9qk5Q4QlMS36MzuDgtutmN8='],
  'onnx/model_q4f16.onnx': [117691126, 'k1jNTOA3wwRiH4wZSlJWB658XqcyOfyuTCG9AvLjT/c='],
  'onnx/model_int8.onnx': [137147867, 'p8M/nvhdBnNMydH5Q/fiulfHfnad9yf00+IX2fZysMw='],
};
let generator;
let runtime;
let device;

async function load(cpuOnly) {
  const gpu = cpuOnly ? null : await navigator.gpu?.requestAdapter().catch(() => null);
  device = gpu?.features.has('shader-f16') ? 'webgpu' : 'wasm';
  const dtype = device === 'webgpu' ? 'q4f16' : 'int8';
  const graph = 'onnx/model_' + dtype + '.onnx';
  const files = Object.keys(manifest).filter(name => !name.startsWith('onnx/') || name === graph);
  const total = files.reduce((sum, file) => sum + manifest[file][0], 0);
  let loaded = 0;
  let lastProgress = 0;
  postMessage({ type: 'progress', loaded, total, device });
  runtime = await import('./runtime-4.3.2/transformers.min.js');
  const { env } = runtime;
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = '/';
  env.useBrowserCache = false;
  env.useWasmCache = false;
  const wasm = env.backends.onnx.wasm;
  wasm.numThreads = 1;
  wasm.proxy = false;
  const wasmRoot = new URL('./runtime-4.3.2/ort-wasm-simd-threaded.asyncify', self.location.href).href;
  wasm.wasmPaths = { mjs: wasmRoot + '.mjs', wasm: wasmRoot + '.wasm' };
  let assetFailure;
  env.fetch = async (path) => {
    const file = files.find(name => path === '/model/' + name);
    if (!file) return new Response(null, { status: 404 });
    const [size, digest] = manifest[file];
    assetFailure = 'download';
    const response = await fetch(modelRoot + file, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'force-cache' });
    if (!response.ok || !response.body) throw Error('Asset unavailable');
    const bytes = new Uint8Array(size);
    const reader = response.body.getReader();
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes.set(value, offset);
      offset += value.length;
      loaded += value.length;
      if (performance.now() - lastProgress > 150 || loaded === total) {
        postMessage({ type: 'progress', loaded, total, device });
        lastProgress = performance.now();
      }
    }
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if (offset !== size || btoa(String.fromCharCode(...hash)) !== digest) { assetFailure = 'integrity'; throw Error('Asset verification failed'); }
    return new Response(bytes, { headers: { 'Content-Length': String(size) } });
  };
  try {
    generator = await runtime.pipeline('text-generation', 'model', { dtype, device });
  } catch {
    throw Error(loaded < total || assetFailure === 'integrity' ? assetFailure || 'download' : 'initialization');
  }
  env.fetch = () => { throw Error('Model loading has finished'); };
  postMessage({ type: 'ready', device });
}

// Greedy decoding still uses the model's logits at every step. Permit one or two
// distinct supported statements, including only the plan engine's exact numbers.
async function generate(question, facts) {
  const { tokenizer } = generator;
  const variants = facts.flatMap((sentences, fact) => sentences.map(text => ({
    fact, start: tokenizer.encode(text, { add_special_tokens: false }),
    next: tokenizer.encode(' ' + text, { add_special_tokens: false }),
  })));
  const eos = tokenizer.eos_token_id;
  // A trie per sentence position avoids constructing every possible two-sentence pair.
  function trie(field) {
    const root = { edges: new Map() };
    for (const variant of variants) {
      let node = root;
      for (const id of variant[field]) {
        if (!node.edges.has(id)) node.edges.set(id, { edges: new Map(), facts: new Set() });
        node = node.edges.get(id);
        node.facts.add(variant.fact);
      }
      node.end = variant.fact;
    }
    return root;
  }
  const first = trie('start');
  const second = trie('next');
  let node = first;
  let previousFact;
  let started = false;
  class GroundedProcessor extends runtime.LogitsProcessor {
    _call(ids, logits) {
      if (started) {
        const token = Number(ids[0].at(-1));
        if (node.end !== undefined) { previousFact = node.end; node = second; }
        node = node.edges.get(token);
      }
      started = true;
      let allowed;
      if (node.end !== undefined) {
        allowed = [eos];
        if (previousFact === undefined) {
          for (const [id, child] of second.edges) {
            if ([...child.facts].some(f => f !== node.end)) allowed.push(id);
          }
        }
      } else {
        allowed = [...node.edges].filter(([, child]) =>
          previousFact === undefined || [...child.facts].some(f => f !== previousFact)).map(([id]) => id);
      }
      const scores = logits.data;
      const selected = allowed.map(id => [id, scores[id]]);
      scores.fill(-Infinity);
      for (const [id, score] of selected) scores[id] = score;
      return logits;
    }
  }
  const processors = new runtime.LogitsProcessorList();
  processors.push(new GroundedProcessor());
  const prompt = 'Answer the question with the most relevant one or two supported statements.\nEvidence:\n' +
    facts.map(lines => lines[0]).join('\n') + '\nQuestion: ' + question;
  const result = await generator([{ role: 'user', content: prompt }], {
    max_new_tokens: 2 * Math.max(...variants.map(v => Math.max(v.start.length, v.next.length))) + 1, do_sample: false,
    logits_processor: processors, return_full_text: false,
  });
  postMessage({ type: 'result', text: result[0].generated_text.at(-1).content.trim() });
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') await load(data.cpuOnly);
    else if (data.type === 'generate' && generator) await generate(data.question, data.facts);
    else throw Error('Invalid worker state');
  } catch (error) {
    const known = ['integrity', 'download', 'initialization'];
    postMessage({ type: 'failed', reason: known.includes(error.message) ? error.message : 'runtime' });
  }
};
