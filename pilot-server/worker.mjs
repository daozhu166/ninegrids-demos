import '../store-v1.3/metrics.js';
import '../store-v1.3/ai-data.js';
import '../headquarters/catalog.js';
import { createAnalysis } from './analysis.mjs';
import { createHealthRoutes } from './health.mjs';
import { createFeedRoutes } from './feeds.mjs';
import { createModelRoutes } from './model.mjs';

const origin = 'https://daozhu166.github.io';
const day = 86_400_000;
const limit = 750 * 1024;
const encoder = new TextEncoder();
const categories = ['食品安全与卫生', '产品与出品', '人员与培训', '顾客与服务', '库存与成本', '设备与环境', '其他运营'];
const random = () => crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
const id = () => crypto.randomUUID();
const hex = (bytes) => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
const digest = async (value) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
const json = (value, status = 200) => Response.json(value, { status });
const health = createHealthRoutes({ access, assert, field, id, json, list, query, readJson, requireRole, scopedTask, categories }, createAnalysis(globalThis.NGMetrics, globalThis.nineCatalog.ops, globalThis.NGAIOps.watchRules));
const feeds = createFeedRoutes({ access, assert, digest, field, id, json, list, query, random, readJson, requireRole }, health);
const model = createModelRoutes({ assert, field, id, json, list, query, readJson, throttle }, health);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function assert(condition, message, status = 400) {
  if (!condition) throw new HttpError(status, message);
}

function field(value, min, max, label) {
  assert(typeof value === 'string', '请填写' + label);
  const text = value.trim();
  assert(text.length >= min && text.length <= max, label + '需要 ' + min + '–' + max + ' 个字符');
  return text;
}

function email(value) {
  const address = field(value, 3, 180, '邮箱').toLowerCase();
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address), '请输入有效邮箱');
  return address;
}

async function passwordHash(secret, salt = id()) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bytes = await crypto.subtle.deriveBits({
    name: 'PBKDF2', salt: encoder.encode(salt), iterations: 100_000, hash: 'SHA-256'
  }, key, 256);
  return salt + ':' + hex(bytes);
}

function equal(a, b) {
  let difference = a.length ^ b.length;
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ (b.charCodeAt(index) || 0);
  return difference === 0;
}

function query(db, sql, ...values) {
  const prepared = db.prepare(sql);
  return values.length ? prepared.bind(...values) : prepared;
}

async function list(db, sql, ...values) {
  return (await query(db, sql, ...values).all()).results;
}

function requireRole(actor, role) {
  assert(actor.role === role, '当前角色没有此操作权限', 403);
}

function access(actor) {
  if (actor.role === 'hq') return ['t.brand_id = ?', actor.brand_id];
  if (actor.role === 'regional') return ['t.brand_id = ? AND s.region_id = ?', actor.brand_id, actor.scope];
  return ['t.brand_id = ? AND t.store_id = ?', actor.brand_id, actor.scope];
}

async function scopedTask(db, actor, taskId) {
  const [condition, ...params] = access(actor);
  const task = await query(db, 'SELECT t.*, s.name AS store, r.name AS region FROM tasks t JOIN stores s ON t.store_id = s.id JOIN regions r ON s.region_id = r.id WHERE t.id = ? AND ' + condition, taskId, ...params).first();
  assert(task, '找不到此任务', 404);
  return task;
}

async function readJson(request, cap = 12_000) {
  const input = await request.text();
  assert(input.length <= cap, '表单数据过多', 413);
  try {
    const value = JSON.parse(input);
    assert(value && typeof value === 'object' && !Array.isArray(value), '表单格式无法读取');
    return value;
  } catch {
    throw new HttpError(400, '表单格式无法读取');
  }
}

async function issueSession(db, accountId) {
  const token = random();
  const now = Date.now();
  await db.batch([
    query(db, 'DELETE FROM sessions WHERE account_id = ? AND expires <= ?', accountId, now),
    query(db, 'INSERT INTO sessions VALUES (?, ?, ?)', await digest(token), accountId, now + 12 * 3_600_000)
  ]);
  return json({ token });
}

async function throttle(db, request, action, max, address = '') {
  const now = Date.now();
  const until = now + 15 * 60_000;
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const keys = address ? [action + ':ip:' + ip, action + ':email:' + address] : [action + ':ip:' + ip];
  const rows = await db.batch(keys.map(key => query(db,
    'INSERT INTO login_limits VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET attempts = CASE WHEN expires <= ? THEN 1 ELSE attempts + 1 END, expires = CASE WHEN expires <= ? THEN excluded.expires ELSE expires END RETURNING attempts',
    key, until, now, now)));
  assert(rows.every((row, index) => row.results[0].attempts <= (index === 0 && address ? max * 3 : max)), '尝试过多，请在 15 分钟后重试', 429);
}

async function authenticate(db, request) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') || '')?.[1];
  assert(token, '请重新登录', 401);
  const tokenHash = await digest(token);
  const actor = await query(db, 'SELECT a.id, a.brand_id, a.name, a.email, a.role, a.scope, b.name AS brand FROM sessions ss JOIN accounts a ON ss.account_id = a.id JOIN brands b ON a.brand_id = b.id WHERE ss.token = ? AND ss.expires > ? AND a.active = 1', tokenHash, Date.now()).first();
  assert(actor, '登录已失效，请重新登录', 401);
  return { actor, tokenHash };
}

async function signIn(db, request) {
  const body = await readJson(request);
  const address = email(body.email);
  assert(typeof body.password === 'string' && body.password.length <= 128, '邮箱或密码有误', 401);
  await throttle(db, request, 'login', 10, address);
  const account = await query(db, 'SELECT id, password FROM accounts WHERE email = ? AND active = 1', address).first();
  const salt = account?.password.split(':')[0] || 'ninegrids-login';
  const candidate = await passwordHash(body.password, salt);
  assert(account && equal(candidate, account.password), '邮箱或密码有误', 401);
  return issueSession(db, account.id);
}

function accountFields(body) {
  assert(typeof body.password === 'string' && body.password.length >= 12 && body.password.length <= 128, '密码需要 12–128 个字符');
  return { accountId: id(), address: email(body.email), name: field(body.name, 1, 50, '姓名') };
}

async function setup(db, request, env) {
  await throttle(db, request, 'setup', 12);
  const body = await readJson(request);
  const code = field(body.code, 24, 100, '开通码');
  const codes = (env.WORKSPACE_CODES || '').split(',').filter(Boolean);
  const codeHash = await digest(code);
  const allowed = await Promise.all(codes.map(digest));
  assert(allowed.some(value => equal(value, codeHash)), '开通码无效', 403);
  const { accountId, address, name } = accountFields(body);
  const brand = field(body.brand, 1, 65, '品牌名称');
  assert(!(await query(db, 'SELECT 1 FROM accounts WHERE email = ?', address).first()), '此邮箱已有账号，请登录', 409);
  assert(!(await query(db, 'SELECT 1 FROM bootstrap_claims WHERE code = ?', codeHash).first()), '开通码已使用，请登录', 409);
  const brandId = id();
  const statements = [
    query(db, 'INSERT INTO bootstrap_claims VALUES (?)', codeHash),
    query(db, 'INSERT INTO brands VALUES (?, ?)', brandId, brand),
    query(db, "INSERT INTO accounts VALUES (?, ?, ?, ?, ?, 'hq', NULL, 1)", accountId, brandId, address, name, await passwordHash(body.password))
  ];
  if (body.sample === true) {
    const regionalScopes = [['新加坡中区', ['滨海广场店', '乌节路店']], ['新加坡西区', ['裕廊东店']]];
    for (const [region, stores] of regionalScopes) {
      const regionId = id();
      statements.push(query(db, 'INSERT INTO regions VALUES (?, ?, ?)', regionId, brandId, region));
      for (const store of stores) statements.push(query(db, 'INSERT INTO stores VALUES (?, ?, ?, ?)', id(), brandId, regionId, store));
    }
  }
  try {
    await db.batch(statements);
  } catch (error) {
    if (/UNIQUE constraint/.test(error.message)) throw new HttpError(409, '开通码或邮箱已使用，请登录');
    throw error;
  }
  return issueSession(db, accountId);
}

async function join(db, request) {
  await throttle(db, request, 'join', 20);
  const body = await readJson(request);
  const token = await digest(field(body.code, 32, 100, '邀请码'));
  const { accountId, address, name } = accountFields(body);
  const now = Date.now();
  const invite = await query(db, 'SELECT * FROM invites WHERE token = ? AND expires > ? AND used_by IS NULL', token, now).first();
  assert(invite && invite.email === address, '邀请码失效或与邮箱不匹配', 403);
  assert(!(await query(db, 'SELECT 1 FROM accounts WHERE email = ?', address).first()), '此邮箱已有账号，请登录', 409);
  const password = await passwordHash(body.password);
  let results;
  try {
    results = await db.batch([
      query(db, 'UPDATE invites SET used_by = ? WHERE token = ? AND expires > ? AND used_by IS NULL', accountId, token, now),
      query(db, 'INSERT INTO accounts SELECT ?, brand_id, email, ?, ?, role, scope, 1 FROM invites WHERE token = ? AND used_by = ?', accountId, name, password, token, accountId)
    ]);
  } catch (error) {
    if (/UNIQUE constraint/.test(error.message)) throw new HttpError(409, '此邮箱已有账号，请登录');
    throw error;
  }
  assert(results[1].meta.changes === 1, '邀请码已失效，请联系总部', 409);
  return issueSession(db, accountId);
}

async function dashboard(db, actor) {
  const [condition, ...params] = access(actor);
  const [tasks, stores, regions] = await Promise.all([
    list(db, 'SELECT t.*, s.name AS store, r.name AS region, (SELECT COUNT(*) FROM health_reports h WHERE h.task_id = t.id) AS retests FROM tasks t JOIN stores s ON t.store_id = s.id JOIN regions r ON s.region_id = r.id WHERE ' + condition + ' ORDER BY t.updated_at DESC', ...params),
    list(db, "SELECT s.id, s.name, s.region_id, r.name AS region FROM stores s JOIN regions r ON s.region_id = r.id WHERE s.brand_id = ? AND (? = 'hq' OR (? = 'regional' AND s.region_id = ?) OR (? = 'store' AND s.id = ?)) ORDER BY r.name, s.name", actor.brand_id, actor.role, actor.role, actor.scope, actor.role, actor.scope),
    actor.role === 'hq' ? list(db, 'SELECT id, name FROM regions WHERE brand_id = ? ORDER BY name', actor.brand_id) : []
  ]);
  return json({ actor, tasks, stores, regions, syncedAt: Date.now() });
}

async function organization(db, actor, path, body) {
  requireRole(actor, 'hq');
  if (path === '/api/regions') {
    const name = field(body.name, 1, 65, '区域名称');
    const result = await query(db, 'INSERT INTO regions VALUES (?, ?, ?) ON CONFLICT(brand_id, name) DO NOTHING', id(), actor.brand_id, name).run();
    assert(result.meta.changes === 1, '已存在同名区域', 409);
  } else {
    const name = field(body.name, 1, 65, '门店名称');
    const region = await query(db, 'SELECT id FROM regions WHERE id = ? AND brand_id = ?', field(body.region, 1, 60, '区域'), actor.brand_id).first();
    assert(region, '请选择本品牌的区域');
    const result = await query(db, 'INSERT INTO stores VALUES (?, ?, ?, ?) ON CONFLICT(region_id, name) DO NOTHING', id(), actor.brand_id, region.id, name).run();
    assert(result.meta.changes === 1, '该区域已有同名门店', 409);
  }
  return json({ ok: true }, 201);
}

async function invite(db, actor, body) {
  requireRole(actor, 'hq');
  const address = email(body.email);
  assert(['regional', 'store'].includes(body.role), '请选择邀请角色');
  const scope = field(body.scope, 1, 60, '管辖范围');
  const table = body.role === 'regional' ? 'regions' : 'stores';
  assert(await query(db, 'SELECT 1 FROM ' + table + ' WHERE id = ? AND brand_id = ?', scope, actor.brand_id).first(), '请选择本品牌的管辖范围');
  assert(!(await query(db, 'SELECT 1 FROM accounts WHERE email = ?', address).first()), '该邮箱已有账号', 409);
  const code = random();
  const expires = Date.now() + 3 * day;
  await db.batch([
    query(db, 'DELETE FROM invites WHERE brand_id = ? AND email = ? AND used_by IS NULL', actor.brand_id, address),
    query(db, 'INSERT INTO invites VALUES (?, ?, ?, ?, ?, ?, NULL)', await digest(code), actor.brand_id, address, body.role, scope, expires)
  ]);
  return json({ code, expires }, 201);
}

async function accounts(db, actor) {
  requireRole(actor, 'hq');
  const records = await list(db, 'SELECT a.id, a.name, a.email, a.role, a.active, coalesce(r.name,s.name) AS scope_name FROM accounts a LEFT JOIN regions r ON a.scope = r.id AND a.role = \'regional\' LEFT JOIN stores s ON a.scope = s.id AND a.role = \'store\' WHERE a.brand_id = ? ORDER BY a.role, a.name', actor.brand_id);
  return json({ records });
}

async function disableAccount(db, actor, accountId) {
  requireRole(actor, 'hq');
  const result = await db.batch([
    query(db, "UPDATE accounts SET active = 0 WHERE id = ? AND brand_id = ? AND role <> 'hq'", accountId, actor.brand_id),
    query(db, "DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE id = ? AND brand_id = ? AND active = 0)", accountId, actor.brand_id)
  ]);
  assert(result[0].meta.changes === 1, '找不到可停用的账号', 404);
  return json({ ok: true });
}

async function createTask(db, actor, body) {
  requireRole(actor, 'hq');
  const storeId = field(body.store, 1, 60, '门店');
  const title = field(body.title, 2, 100, '任务标题');
  const description = field(body.description, 4, 2000, '整改要求');
  const due = field(body.due, 10, 10, '截止日期');
  const date = new Date(due + 'T00:00:00Z');
  assert(/^\d{4}-\d\d-\d\d$/.test(due) && !Number.isNaN(+date) && date.toISOString().slice(0, 10) === due, '请输入有效的截止日期');
  assert(categories.includes(body.category), '请选择运营分类');
  assert(await query(db, 'SELECT 1 FROM stores WHERE id = ? AND brand_id = ?', storeId, actor.brand_id).first(), '请选择本品牌的门店');
  const taskId = id();
  const eventId = id();
  const now = Date.now();
  await db.batch([
    query(db, "INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?, ?, 'assigned', 1, ?, ?, ?)", taskId, actor.brand_id, storeId, title, description, body.category, due, eventId, now, now),
    query(db, "INSERT INTO events VALUES (?, ?, 1, 'assigned', ?, NULL, NULL, NULL, ?)", eventId, taskId, actor.id, now)
  ]);
  return json({ id: taskId }, 201);
}

async function taskDetail(db, actor, taskId) {
  const task = await scopedTask(db, actor, taskId);
  const [events, diagnosis] = await Promise.all([
    list(db, 'SELECT e.id, e.revision, e.status, e.note, e.media_type, e.at, a.name AS actor FROM events e JOIN accounts a ON e.account_id = a.id WHERE e.task_id = ? AND e.revision <= ? ORDER BY e.revision DESC', task.id, task.revision),
    health.taskLink(db, actor, task.id)
  ]);
  return json({ task, events, diagnosis });
}

function photoType(bytes) {
  const view = new Uint8Array(bytes);
  if ([255, 216, 255].every((byte, index) => view[index] === byte)) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => view[index] === byte)) return 'image/png';
  if (String.fromCharCode(...view.slice(0, 4)) === 'RIFF' && String.fromCharCode(...view.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

async function mediaResponse(db, actor, taskId, eventId) {
  await scopedTask(db, actor, taskId);
  const evidence = await query(db, 'SELECT media_type, media FROM events WHERE id = ? AND task_id = ?', eventId, taskId).first();
  assert(evidence?.media_type && evidence.media, '找不到证据照片', 404);
  return new Response(Uint8Array.from(evidence.media), { headers: { 'Content-Type': evidence.media_type } });
}

async function transition(db, request, actor, taskId, action) {
  requireRole(actor, action === 'submit' ? 'store' : 'regional');
  const task = await scopedTask(db, actor, taskId);
  let status, revision, note, mediaType = null, media = null;
  if (action === 'submit') {
    assert(['assigned', 'returned'].includes(task.status), '任务状态已更新，请刷新后重试', 409);
    const form = await request.formData();
    revision = Number(form.get('revision'));
    note = field(form.get('note'), 2, 1500, '整改说明');
    const file = form.get('photo');
    assert(file instanceof File && file.size > 0, '请上传现场照片');
    assert(file.size <= limit, '照片超过 750 KB，请压缩后重试', 413);
    media = await file.arrayBuffer();
    mediaType = photoType(media);
    assert(mediaType && mediaType === file.type, '请选择 JPG、PNG 或 WebP 照片');
    status = 'submitted';
  } else {
    assert(task.status === 'submitted', '任务状态已更新，请刷新后重试', 409);
    const body = await readJson(request);
    revision = body.revision;
    note = field(body.note || '', action === 'return' ? 2 : 0, 1500, '复核意见');
    status = action === 'approve' ? 'closed' : 'returned';
  }
  assert(Number.isSafeInteger(revision) && revision === task.revision, '任务已在其他设备更新，请刷新后重试', 409);
  const now = Date.now();
  const eventId = id();
  const results = await db.batch([
    query(db, 'UPDATE tasks SET status = ?, revision = revision + 1, last_event = ?, updated_at = ? WHERE id = ? AND revision = ? AND status = ?', status, eventId, now, task.id, revision, task.status),
    query(db, 'INSERT INTO events SELECT ?, id, revision, status, ?, ?, ?, ?, ? FROM tasks WHERE id = ? AND last_event = ?', eventId, actor.id, note, mediaType, media, now, task.id, eventId)
  ]);
  assert(results[0].meta.changes === 1, '任务已在其他设备更新，请刷新后重试', 409);
  return json({ ok: true });
}

async function dispatch(request, env) {
  const { pathname } = new URL(request.url);
  const db = env.DB;
  const method = request.method;
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (method === 'GET' && (pathname === '/' || pathname === '/api/health')) {
    await query(db, 'SELECT id FROM brands LIMIT 1').first();
    await query(db, 'SELECT id FROM health_reports LIMIT 1').first();
    await query(db, 'SELECT id FROM feed_connections LIMIT 1').first();
    return json({ service: 'NineGrids Pilot', version: '1.6' });
  }
  if (method === 'POST') {
    const size = Number(request.headers.get('content-length') || 0);
    assert(size <= limit + 24_000, '上传数据过大', 413);
    if (pathname === '/api/login') return signIn(db, request);
    if (pathname === '/api/setup') return setup(db, request, env);
    if (pathname === '/api/join') return join(db, request);
    if (pathname === '/api/data/push') return feeds.push(db, request);
  }
  const { actor, tokenHash } = await authenticate(db, request);
  if (pathname.startsWith('/api/health/')) return health.route(db, actor, request, pathname);
  if (pathname.startsWith('/api/data/')) return feeds.route(db, actor, request, pathname);
  if (pathname.startsWith('/api/model/')) return model.route(db, actor, request, pathname, env);
  if (method === 'GET' && pathname === '/api/dashboard') return dashboard(db, actor);
  if (method === 'GET' && pathname === '/api/accounts') return accounts(db, actor);
  if (method === 'POST' && pathname === '/api/logout') {
    await query(db, 'DELETE FROM sessions WHERE token = ?', tokenHash).run();
    return json({ ok: true });
  }
  if (method === 'POST' && pathname === '/api/invites') return invite(db, actor, await readJson(request));
  if (method === 'POST' && ['/api/regions', '/api/stores'].includes(pathname)) return organization(db, actor, pathname, await readJson(request));
  if (method === 'POST' && pathname === '/api/tasks') return createTask(db, actor, await readJson(request));
  const accountMatch = /^\/api\/accounts\/([a-f\d-]{36})\/disable$/.exec(pathname);
  if (method === 'POST' && accountMatch) return disableAccount(db, actor, accountMatch[1]);
  const taskMatch = /^\/api\/tasks\/([a-f\d-]{36})(?:\/(submit|return|approve|media)(?:\/([a-f\d-]{36}))?)?$/.exec(pathname);
  if (taskMatch) {
    const [, taskId, action, eventId] = taskMatch;
    if (method === 'GET' && !action) return taskDetail(db, actor, taskId);
    if (method === 'GET' && action === 'media' && eventId) return mediaResponse(db, actor, taskId, eventId);
    if (method === 'POST' && !eventId && ['submit', 'return', 'approve'].includes(action)) return transition(db, request, actor, taskId, action);
  }
  return json({ error: '找不到此页面' }, 404);
}

export default {
  async fetch(request, env) {
    const requestOrigin = request.headers.get('origin');
    const allowed = requestOrigin === origin || requestOrigin === env.LOCAL_ORIGIN;
    let response;
    try {
      if (requestOrigin && !allowed && requestOrigin !== new URL(request.url).origin) throw new HttpError(403, '此站点无权访问接口');
      response = await dispatch(request, env);
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error.name, error.message?.split('\n')[0]);
      response = json({ error: error instanceof HttpError ? error.message : '服务暂不可用，请稍后重试' }, error.status || 500);
    }
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Vary', 'Origin');
    if (allowed && requestOrigin) {
      headers.set('Access-Control-Allow-Origin', requestOrigin);
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Range');
      headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      headers.set('Access-Control-Max-Age', '300');
    }
    return new Response(response.body, { status: response.status, headers });
  }
};
