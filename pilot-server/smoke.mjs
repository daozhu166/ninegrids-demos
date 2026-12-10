import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.mjs';

const hosted = process.argv[2];
const localCode = 'test-local-ninegrids-long-bootstrap-code';
const otherLocalCode = 'test-second-brand-long-bootstrap-code';
const model = new DatabaseSync(':memory:');
for (const migration of ['0000_pilot.sql', '0001_health.sql']) {
  model.exec(await readFile(new URL('./drizzle/' + migration, import.meta.url), 'utf8'));
}
const backing = {
  prepare(text) {
    const stmt = model.prepare(text);
    function bind(...input) {
      const params = input.map(value => value instanceof ArrayBuffer ? new Uint8Array(value) : value);
      const execute = () => {
        const results = stmt.columns().length ? stmt.all(...params) : [];
        const mutation = /^\s*(INSERT|UPDATE|DELETE)\b/i.test(text);
        const changes = results.length || (mutation ? (stmt.columns().length ? 0 : Number(stmt.run(...params).changes)) : 0);
        return { results, meta: { changes } };
      };
      return { first: () => stmt.get(...params) || null, all: execute, run: execute };
    }
    return { ...bind(), bind };
  },
  async batch(statements) {
    model.exec('BEGIN');
    try {
      const results = statements.map(stmt => stmt.run());
      model.exec('COMMIT');
      return results;
    } catch (error) {
      model.exec('ROLLBACK');
      throw error;
    }
  }
};
const env = { DB: backing, WORKSPACE_CODES: [localCode, otherLocalCode].join(',') };
const siteOrigin = 'https://daozhu166.github.io';
const password = 'Qa-' + crypto.randomUUID();
const run = crypto.randomUUID().slice(0, 8);
const address = (alias) => alias + '+' + run + '@example.invalid';
const photo = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jMioAAAAASUVORK5CYII=', 'base64'));
let setupCode = localCode;
if (hosted && !process.argv.includes('--verify')) {
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.setEncoding('utf8');
    console.log('Ready for isolated QA workspace input (input is hidden).');
    setupCode = await new Promise(resolve => {
      let input = '';
      const read = (chunk) => {
        input += chunk;
        if (!/[\r\n]/.test(chunk)) return;
        process.stdin.off('data', read);
        process.stdin.setRawMode(false);
        process.stdin.pause();
        resolve(input.trim());
      };
      process.stdin.on('data', read);
    });
  } else {
    const chunks = [];
    for await (const buffer of process.stdin) chunks.push(buffer);
    setupCode = Buffer.concat(chunks).toString('utf8').trim();
  }
  assert(setupCode, 'Pass isolated QA workspace code on stdin');
}

async function call(path, { token, method = 'GET', data, form, expected = 200, bytes = false, origin = siteOrigin } = {}) {
  const headers = { Origin: origin };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (data) headers['Content-Type'] = 'application/json';
  if (method === 'OPTIONS') {
    headers['Access-Control-Request-Method'] = 'POST';
    headers['Access-Control-Request-Headers'] = 'authorization,content-type';
  }
  const url = (hosted || 'https://worker.test') + '/api' + path;
  const args = { method, headers, body: form || (data ? JSON.stringify(data) : undefined) };
  const response = hosted ? await fetch(url, { ...args, redirect: 'manual' }) : await worker.fetch(new Request(url, args), env);
  assert.equal(response.status, expected, method + ' ' + path + ' ' + (response.status === expected ? '' : (await response.text()).slice(0, 160)));
  if (origin === siteOrigin) assert.equal(response.headers.get('access-control-allow-origin'), origin);
  if (bytes) {
    assert.equal(response.headers.get('content-type'), 'image/png');
    return new Uint8Array(await response.arrayBuffer());
  }
  return response.status === 204 ? undefined : response.json();
}

const post = (path, data, token, expected) => call(path, { method: 'POST', data, token, expected });
const login = async (email) => (await post('/login', { email, password })).token;
async function join(hq, alias, role, scope) {
  const email = address(alias);
  const { code } = await post('/invites', { email, role, scope }, hq, 201);
  await post('/join', { code, email: address('wrong-invite-email'), password, name: '其他邮箱' }, undefined, 403);
  const details = { code, email, password, name: alias };
  const { token } = await post('/join', details);
  await post('/join', details, undefined, 403);
  return token;
}
function upload(revision, note, bytes = photo) {
  const form = new FormData();
  form.set('revision', String(revision));
  form.set('note', note);
  form.set('photo', new File([bytes], 'evidence.png', { type: 'image/png' }));
  return form;
}

async function healthFlow({ hq, hq2, manager, manager2, supervisor, other, store }) {
  const catalog = await call('/health/catalog', { token: manager });
  assert.equal(catalog.metrics.length, 29);
  assert.equal(catalog.roles.manager.metrics.length, 12);
  const amounts = (counts) => Object.fromEntries(catalog.metrics.find(metric => metric.id === 'O3-04').fields.map(({key}, index) => [key, counts[index]]));
  const baselineMeasurements = {
    'O3-04': amounts([0, 5, 18, 20, 23, 20, 14, 0, 0]),
    'O7-02': { checked: 30, passed: 27, openCritical: 1 },
    'O1-02': { foodCost: 2400, laborCost: 2600, netSales: 8000 },
    'O5-02': { orders: 0, actualHours: 0 }
  };
  const faster = amounts([10, 21, 45, 20, 4, 0, 0, 0, 0]);
  const check = { metricId: 'O7-02', name: '冷藏标签与效期', result: 'fail', critical: true, evidence: 'QA-INSPECT-01' };
  const reportBody = {
    submission: crypto.randomUUID(), store: store.id, start: '2026-11-02', end: '2026-11-08',
    source: 'QA POS 与晚班巡检 ' + run, dataset: 'sample', measurements: baselineMeasurements, inspections: [check]
  };
  const { id: report } = await post('/health/reports', reportBody, manager, 201);
  assert.equal((await post('/health/reports', reportBody, manager, 201)).id, report);
  const reportPath = '/health/reports/' + report;
  const reports = (await call('/health/reports', { token: hq2 })).reports;
  assert.equal(reports.find(item => item.id === report).pending, 4);
  await call(reportPath, { token: other, expected: 404 });
  await post('/health/reports', { ...reportBody, submission: undefined }, other, 404);
  const { report: current, drafts } = await call(reportPath, { token: supervisor });
  assert.equal(current.snapshot.items.find(item => item.id === 'O7-02').status, '红线');
  assert.equal(current.snapshot.items.find(item => item.id === 'O5-02').value, null);
  const slowFinding = current.snapshot.findings.find(item => item.key === 'O3-04');
  assert.equal(slowFinding.mapping.model.id, 'MD-119');
  assert.equal(slowFinding.mapping.tactics[0].id, 'T31');
  assert.equal(current.snapshot.findings.find(item => item.kind === 'inspection').auditRefs[0], 'P01');
  const draft = drafts.find(item => item.finding_key === 'O3-04');
  const approval = '/health/drafts/' + draft.id + '/publish';
  const draftBody = { title: '复核晚高峰出餐 · ' + run, description: draft.description, category: draft.category, due: '2027-12-21' };
  await post(approval, draftBody, manager, 403);
  await post(approval, draftBody, supervisor, 403);
  const outcomes = await Promise.allSettled([post(approval, draftBody, hq, 201), post(approval, draftBody, hq2, 201)]);
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  assert.match(outcomes.find(result => result.status === 'rejected').reason.message, /409/);
  const { id: task } = outcomes.find(result => result.status === 'fulfilled').value;
  const path = '/tasks/' + task;
  const assigned = await call(path, { token: manager2 });
  assert.equal(assigned.task.title, draftBody.title);
  assert.equal(assigned.diagnosis.baseline.id, report);
  const next = { ...reportBody, submission: crypto.randomUUID(), start: '2026-11-09', end: '2026-11-15', task, measurements: { ...baselineMeasurements, 'O3-04': faster }, inspections: [] };
  await post('/health/reports', next, manager, 409);
  await call(path + '/submit', { token: manager, method: 'POST', form: upload(1, '区分出餐与交接计时，完成分段训练') });
  await post(path + '/approve', { revision: 2, note: '已复核现场证据' }, supervisor);
  await post('/health/reports', next, hq, 403);
  await post('/health/reports', { ...next, end: '2026-11-17' }, manager, 409);
  await post('/health/reports', { ...next, dataset: 'field' }, manager, 409);
  const retest = (await post('/health/reports', next, manager2, 201)).id;
  const result = await call('/health/reports/' + retest, { token: hq2 });
  const comparison = result.comparison.rows.find(row => row.id === 'O3-04');
  assert.ok(comparison.before > comparison.after && comparison.effect > 0);
  assert.ok(result.comparison.scoreDelta > 0);
  assert.deepEqual(result.drafts, []);
  const closed = await call(path, { token: supervisor });
  assert.equal(closed.diagnosis.retests[0].id, retest);
  assert.equal((await call('/dashboard', { token: hq })).tasks.find(item => item.id === task).retests, 1);
  await call('/health/reports/' + retest, { token: other, expected: 404 });

  if (!hosted) {
    const auditDraft = drafts.find(item => item.finding_key === 'audit-P01');
    const auditTask = (await post('/health/drafts/' + auditDraft.id + '/publish', { ...draftBody, category: auditDraft.category }, hq, 201)).id;
    await call('/tasks/' + auditTask + '/submit', { token: manager2, method: 'POST', form: upload(1, '重查标签与效期') });
    await post('/tasks/' + auditTask + '/approve', { revision: 2 }, supervisor);
    const followup = (await post('/health/reports', {
      ...next, submission: crypto.randomUUID(), task: auditTask, measurements: {}, inspections: [{ ...check, result: 'pass', critical: false }]
    }, manager2, 201)).id;
    const auditCompare = (await call('/health/reports/' + followup, { token: hq })).comparison.inspectionComparison[0];
    assert.equal(auditCompare.before.critical, 1);
    assert.equal(auditCompare.after.passed, 1);

    const historical = { ...reportBody, submission: undefined, source: 'QA 可比新增评价 ' + run, inspections: [] };
    for (const [start, end] of [['2026-10-05', '2026-10-11'], ['2026-10-12', '2026-10-18'], ['2026-10-19', '2026-10-25'], ['2026-10-26', '2026-11-01']]) {
      await post('/health/reports', { ...historical, start, end, measurements: { 'O3-01': { ratingSum: 500, ratings: 100 } } }, manager2, 201);
    }
    const anomalyReport = (await post('/health/reports', { ...historical, measurements: { 'O3-01': { ratingSum: 470, ratings: 100 } } }, manager2, 201)).id;
    const anomaly = await call('/health/reports/' + anomalyReport, { token: hq });
    assert.equal(anomaly.report.snapshot.items[0].status, '达标');
    assert.deepEqual(anomaly.report.snapshot.findings[0].anomaly, { center: 5, count: 4 });
    assert.equal(anomaly.drafts.length, 1);
  }
  return { report, retest, title: draftBody.title };
}

assert.equal((await call('/health')).version, '1.5');
await call('/dashboard', { method: 'OPTIONS', expected: 204 });
await call('/dashboard', { expected: 401 });
await call('/health', { origin: 'https://outside.test', expected: 403 });
if (process.argv.includes('--verify')) {
  console.log('Online health, CORS, and anonymous access checks passed.');
  process.exit(0);
}
if (process.argv.includes('--existing-qa')) {
  const { hqEmail, password: hqPassword } = JSON.parse(setupCode);
  const qaLogin = async () => (await post('/login', { email: hqEmail, password: hqPassword })).token;
  const [hq, hq2] = await Promise.all([qaLogin(), qaLogin()]);
  const { stores } = await call('/dashboard', { token: hq });
  const store = stores.find(item => item.name === '滨海广场店');
  const sibling = stores.find(item => item.name === '乌节路店');
  const manager = await join(hq, 'manager15', 'store', store.id);
  const manager2 = await login(address('manager15'));
  const supervisor = await join(hq, 'supervisor15', 'regional', store.region_id);
  const other = await join(hq, 'outside15', 'store', sibling.id);
  const result = await healthFlow({ hq, hq2, manager, manager2, supervisor, other, store });
  if (process.argv.includes('--ui-check')) console.log(JSON.stringify({ ...result, hqEmail, password: hqPassword }));
  console.log('Hosted V1.5 verified: same accounts, scope, real metric scores, inspection flags, tactic references, one HQ publication, evidence, and synced retest.');
  process.exit(0);
}
const hqEmail = address('hq');
const account = { code: setupCode, brand: 'NineGrids QA ' + run, email: hqEmail, password, name: '总部验证', sample: true };
const { token: hq } = await post('/setup', account);
await post('/setup', { ...account, email: address('duplicate') }, undefined, 409);
const hqSecondDevice = await login(hqEmail);
assert.notEqual(hqSecondDevice, hq);
const { stores, regions } = await call('/dashboard', { token: hq });
const store = stores.find(item => item.name === '滨海广场店');
const sibling = stores.find(item => item.name === '乌节路店');
const outside = stores.find(item => item.name === '裕廊东店');
assert.equal(regions.length, 2);
const manager = await join(hq, 'store', 'store', store.id);
const manager2 = await login(address('store'));
const supervisor = await join(hq, 'supervisor', 'regional', store.region_id);
const outsideManager = await join(hq, 'other-store', 'store', sibling.id);
const outsideSupervisor = await join(hq, 'other-region', 'regional', outside.region_id);
await post('/regions', { name: '测试新区域' }, hq, 201);
const allRegions = (await call('/dashboard', { token: hq })).regions;
await post('/stores', { name: '测试新门店', region: allRegions.find(item => item.name === '测试新区域').id }, hq, 201);
const task = { store: store.id, title: '清洁后厨冷藏柜', description: '记录清洁后的现场检查结果，并上传证据。', category: '食品安全与卫生', due: '2027-12-18' };
await post('/tasks', task, manager, 403);
const { id } = await post('/tasks', task, hq, 201);
const path = '/tasks/' + id;
const detail = (token) => call(path, { token });
assert.equal((await call('/dashboard', { token: manager2 })).tasks[0].id, id);
assert.equal((await call('/dashboard', { token: supervisor })).tasks[0].id, id);
assert.equal((await detail(hqSecondDevice)).task.status, 'assigned');
assert.equal((await call('/dashboard', { token: outsideManager })).tasks.length, 0);
await call(path, { token: outsideManager, expected: 404 });
await call(path, { token: outsideSupervisor, expected: 404 });
await post(path + '/approve', { revision: 1 }, manager, 403);
await call(path + '/submit', { token: supervisor, method: 'POST', form: upload(1, '伪造'), expected: 403 });
await call(path + '/submit', { token: manager, method: 'POST', form: upload(1, '无效图片', Uint8Array.of(1, 2)), expected: 400 });
await call(path + '/submit', { token: manager, method: 'POST', form: upload(1, '已完成冷藏柜清洁') });
const submitted = await detail(supervisor);
assert.equal(submitted.task.status, 'submitted');
const evidence = path + '/media/' + submitted.events[0].id;
assert.deepEqual(await call(evidence, { token: supervisor, bytes: true }), photo);
await call(evidence, { expected: 401 });
await call(evidence, { token: outsideManager, expected: 404 });
await post(path + '/return', { revision: 2, note: '' }, supervisor, 400);
await post(path + '/return', { revision: 2, note: '请补充清洁后的温度记录照片。' }, supervisor);
assert.equal((await detail(manager2)).events[0].status, 'returned');
await call(path + '/submit', { token: manager2, method: 'POST', form: upload(2, '并发旧草稿'), expected: 409 });
await call(path + '/submit', { token: manager2, method: 'POST', form: upload(3, '已补交温度记录') });
const supervisor2 = await login(address('supervisor'));
const racing = await Promise.allSettled([
  post(path + '/approve', { revision: 4, note: '通过验收' }, supervisor),
  post(path + '/approve', { revision: 4, note: '通过验收' }, supervisor2)
]);
assert.equal(racing.filter(result => result.status === 'fulfilled').length, 1);
assert.match(racing.find(result => result.status === 'rejected').reason.message, /409/);
const complete = await detail(hqSecondDevice);
assert.deepEqual(complete.events.map(event => event.status), ['closed', 'submitted', 'returned', 'submitted', 'assigned']);
assert.deepEqual(await call(evidence, { token: hq, bytes: true }), photo);
assert.equal((await detail(manager)).task.status, 'closed');
const records = (await call('/accounts', { token: hq })).records;
const deactivated = records.find(account => account.email === address('other-store'));
await post('/accounts/' + deactivated.id + '/disable', {}, hq);
await call('/dashboard', { token: outsideManager, expected: 401 });
await healthFlow({ hq, hq2: hqSecondDevice, manager, manager2, supervisor, other: outsideSupervisor, store });
await post('/logout', {}, manager);
await call('/dashboard', { token: manager, expected: 401 });
assert.equal((await detail(manager2)).task.status, 'closed');

if (!hosted) {
  const { token: unrelated } = await post('/setup', { ...account, code: otherLocalCode, email: address('another-hq') });
  assert.equal((await call('/dashboard', { token: unrelated })).tasks.length, 0);
  await call(path, { token: unrelated, expected: 404 });
  await post('/tasks', task, unrelated, 400);
}
if (process.argv.includes('--ui-check')) console.log(JSON.stringify({ hqEmail, password, title: task.title }));
console.log((hosted ? 'Hosted' : 'Local') + ' pilot verified: V1.4 scoped tasks, photos, and revocation; V1.5 scoped findings, drafts, HQ approval, audited retest and cross-device comparisons.');
