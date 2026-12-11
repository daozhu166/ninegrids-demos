import { generateAdvice } from './model-prompt.mjs';
import { loadQwenWeights } from './model-weights.mjs';

const artifact = 'onnx-community/Qwen2.5-0.5B-Instruct';
const runtime = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
const weight = 'https://huggingface.co/' + artifact + '/resolve/516c8d0/onnx/model_quantized.onnx';
const relay = 'https://ninegrids-collaboration-pilot.elvenacorn69.chatgpt.site/api/model/local-weight';
let generator;

const progress = (text) => self.postMessage({ type: 'progress', text });

async function load() {
  progress('正在加载本机推理运行时…');
  const { env, pipeline } = await import(runtime);
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  return pipeline('text-generation', artifact, {
    dtype: 'q8', device: 'wasm', revision: '516c8d0',
    progress_callback(event) {
      if (event.status === 'progress' && event.file?.endsWith('.onnx')) {
        progress('正在下载模型权重 ' + Math.min(100, Math.round(event.progress || 0)) + '%');
      }
    }
  });
}

self.addEventListener('message', async ({ data: { basis, session } }) => {
  const upstreamFetch = self.fetch.bind(self);
  self.fetch = async (input, options) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(weight) || (url !== weight && !url.startsWith(weight + '?'))) return upstreamFetch(input, options);
    try {
      progress('正在准备可续传的模型权重…');
      return await loadQwenWeights(upstreamFetch, relay, session, progress);
    } catch (error) {
      if (error.name === 'AbortError') throw error;
    }
    return upstreamFetch(input, options);
  };
  try {
    generator ||= await load();
    const result = await generateAdvice(generator, basis, progress);
    self.postMessage({ type: 'result', result });
  } catch (error) {
    self.postMessage({ type: 'error', text: error.message?.split('\n')[0]?.slice(0, 180) || '模型在此设备上无法启动' });
  } finally {
    self.fetch = upstreamFetch;
  }
});
