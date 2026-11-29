import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const transformers = dirname(require.resolve('@huggingface/transformers'));
const ort = dirname(createRequire(resolve(transformers, 'transformers.node.cjs')).resolve('onnxruntime-web'));
const destination = 'public/edge/runtime-4.3.2';
await mkdir(destination, { recursive: true });
for (const [source, name] of [
  [transformers, 'transformers.min.js'], [ort, 'ort-wasm-simd-threaded.asyncify.mjs'],
  [ort, 'ort-wasm-simd-threaded.asyncify.wasm'],
]) await copyFile(resolve(source, name), resolve(destination, name));
await copyFile(resolve(transformers, '../LICENSE'), resolve(destination, 'Transformers-LICENSE.txt'));
