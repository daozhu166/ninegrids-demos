export const qwenWeightSize = 512_096_557;
const chunkSize = 8 * 1024 * 1024;
const cacheName = 'ninegrids-qwen-516c8d0-q8';

export async function loadQwenWeights(fetcher, url, session, onProgress) {
  const controller = new AbortController();
  const total = Math.ceil(qwenWeightSize / chunkSize);
  const pending = new Map();
  let next = 0;
  const storage = await caches.open(cacheName).catch(() => null);

  async function readPart(index) {
    const start = index * chunkSize;
    const end = Math.min(qwenWeightSize, start + chunkSize) - 1;
    const size = end - start + 1;
    const cacheKey = new URL('./.model-cache/qwen-q8-' + index, import.meta.url);
    const cached = await storage?.match(cacheKey);
    if (cached) {
      const bytes = await cached.arrayBuffer();
      if (bytes.byteLength === size) return bytes;
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetcher(url, {
          headers: { Authorization: 'Bearer ' + session, Range: 'bytes=' + start + '-' + end },
          credentials: 'omit', redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(105_000)])
        });
        if (response.status === 401) throw new Error('登录已过期，请重新登录后继续下载');
        if (response.status !== 206 || response.headers.get('content-range') !== 'bytes ' + start + '-' + end + '/' + qwenWeightSize) {
          throw new Error('模型分段下载暂不可用');
        }
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength !== size) throw new Error('权重下载中断');
        await storage?.put(cacheKey, new Response(bytes)).catch(() => {});
        return bytes;
      } catch (error) {
        if (controller.signal.aborted || attempt === 2) throw error;
        onProgress('正在续传模型分段 ' + (index + 1) + '/' + total + '…');
      }
    }
  }

  function start(index) {
    if (index >= total || pending.has(index)) return;
    pending.set(index, readPart(index).then(bytes => ({ bytes }), error => ({ error })));
  }

  start(0);
  start(1);
  const first = await pending.get(0);
  if (first.error) {
    controller.abort();
    throw first.error;
  }
  return new Response(new ReadableStream({
    async pull(stream) {
      if (next >= total) {
        stream.close();
        return;
      }
      const part = await pending.get(next);
      if (part.error) {
        controller.abort();
        stream.error(part.error);
        return;
      }
      pending.delete(next);
      stream.enqueue(new Uint8Array(part.bytes));
      next++;
      start(next + 1);
    },
    cancel() { controller.abort(); }
  }), { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(qwenWeightSize) } });
}
