import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const target = process.argv[2];
assert(target, 'Pass the Sites Worker entry file as the output path');
const load = async (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [metricSource, watchSource, catalogSource, analysisSource, healthSource, feedSchema, feedSource, modelSource, workerSource] = await Promise.all([
  load('../store-v1.3/metrics.js'), load('../store-v1.3/ai-data.js'), load('../headquarters/catalog.js'), load('./analysis.mjs'), load('./health.mjs'),
  load('../pilot/feed-schema.mjs'), load('./feeds.mjs'), load('./model.mjs'), load('./worker.mjs')
]);
const catalogRuntime = {};
runInNewContext(metricSource, catalogRuntime);
runInNewContext(watchSource, catalogRuntime);
runInNewContext(catalogSource, catalogRuntime);
const { specs } = catalogRuntime.NGMetrics;
const ops = catalogRuntime.nineCatalog.ops;
const ids = Object.keys(specs);
const pick = (map, keys) => Object.fromEntries([...new Set(keys)].map(key => {
  assert(map[key], 'Missing NineGrids catalog entry: ' + key);
  return [key, map[key]];
}));
const dimensions = pick(ops.dimensions, ids);
const projection = {
  modules: pick(ops.modules, ids.map(id => dimensions[id].module)),
  dimensions: Object.fromEntries(ids.map(id => [id, { name: dimensions[id].name, module: dimensions[id].module }])),
  models: pick(ops.models, ids.map(id => specs[id].model)),
  tactics: pick(ops.tactics, ids.flatMap(id => specs[id].tactics))
};
const imports = /^import [^\r\n]+;\r?\n/gm;
const plain = (source) => source.replace(imports, '').replace(/^export (?=function|const)/gm, '');
const entry = [
  '// Built from the public NineGrids V1.3 metric definitions and V1.6 server modules.',
  metricSource,
  'globalThis.NGAIOps = { watchRules: ' + JSON.stringify(catalogRuntime.NGAIOps.watchRules) + ' };',
  'globalThis.nineCatalog = { ops: ' + JSON.stringify(projection) + ' };',
  ...[analysisSource, healthSource, feedSchema, feedSource, modelSource].map(plain),
  workerSource.replace(imports, '')
].join('\n');
await writeFile(target, entry);
