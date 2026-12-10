import { feedLimit, isoDay, posMappings, validateFeedRows } from '../pilot/feed-schema.mjs';

export function createFeedRoutes(core, health) {
  const { access, assert, digest, field, id, json, list, query, random, readJson, requireRole } = core;
  const metrics = health.metricIds;

  async function connection(db, actor, key) {
    const [condition, ...args] = access(actor);
    const conn = await query(db, 'SELECT t.* FROM feed_connections t JOIN stores s ON s.id=t.store_id WHERE t.id=? AND ' + condition, key, ...args).first();
    assert(conn, '找不到可访问的数据源', 404);
    return conn;
  }

  async function connections(db, actor) {
    const [condition, ...args] = access(actor);
    const available = await list(db, 'SELECT t.id,t.store_id,t.name,t.dataset,t.kind,t.currency,t.created_at,t.revoked_at,s.name AS store,(t.secret_hash IS NOT NULL) AS active,(SELECT COUNT(*) FROM feed_records f WHERE f.connection_id=t.id) AS rows,(SELECT MAX(f.day) FROM feed_records f WHERE f.connection_id=t.id) AS latest_day,(SELECT MAX(b.received_at) FROM feed_batches b WHERE b.connection_id=t.id) AS latest_at FROM feed_connections t JOIN stores s ON s.id=t.store_id WHERE ' + condition + ' ORDER BY s.name,t.kind,t.name', ...args);
    return json({ connections: available, metrics, feedLimit });
  }

  async function addConnection(db, actor, body) {
    requireRole(actor, 'hq');
    const store = field(body.store, 36, 36, '门店');
    const name = field(body.name, 2, 50, '数据源名称');
    assert(['pos', 'inspection'].includes(body.kind) && ['field', 'sample'].includes(body.dataset), '请选择数据类型与来源');
    const currency = body.kind === 'pos' ? field(body.currency, 3, 3, '门店币种').toUpperCase() : null;
    assert(currency === null || /^[A-Z]{3}$/.test(currency), '请输入三个字母的币种代码');
    assert(await query(db, 'SELECT id FROM stores WHERE id=? AND brand_id=?', store, actor.brand_id).first(), '找不到可访问的门店', 404);
    const key = id();
    const result = await query(db, 'INSERT INTO feed_connections VALUES (?,?,?,?,?,?,?,NULL,NULL,?) ON CONFLICT(store_id,kind,name) DO NOTHING', key, actor.brand_id, store, name, body.kind, currency, body.dataset, Date.now()).run();
    assert(result.meta.changes === 1, '这家门店已有同名数据源', 409);
    return json({ id: key }, 201);
  }

  async function credential(db, actor, key, action) {
    requireRole(actor, 'hq');
    const conn = await connection(db, actor, key);
    const token = action === 'enable' ? random() : null;
    await query(db, 'UPDATE feed_connections SET secret_hash=?,revoked_at=? WHERE id=?', token ? await digest(token) : null, token ? null : Date.now(), conn.id).run();
    return json({ token });
  }

  async function receive(db, conn, body, mode) {
    const key = field(body.batch, 8, 120, '批次编号');
    assert(Array.isArray(body.rows) && body.rows.length >= 1 && body.rows.length <= feedLimit, '每批需 1–' + feedLimit + ' 条记录');
    const { valid, errors } = validateFeedRows(conn.kind, body.rows, conn.currency, metrics);
    if (errors.length) return json({ error: '导入整批未入库，请修正错误后重试', details: errors }, 422);
    const content = JSON.stringify(valid);
    const fingerprint = await digest(content);
    const saved = () => query(db, 'SELECT * FROM feed_batches WHERE connection_id=? AND batch_key=?', conn.id, key).first();
    const receipt = (row, replay = false) => {
      assert(row.body_hash === fingerprint, '批次编号已用于不同内容', 409);
      return json({ id: row.id, count: row.count, changed: row.changed, skipped: row.count - row.changed, receivedAt: row.received_at, replay });
    };
    const existing = await saved();
    if (existing) return receipt(existing, true);
    const receiptId = id(), now = Date.now();
    let results;
    try {
      results = await db.batch([
        query(db, `INSERT INTO feed_batches
          SELECT ?,s.id,?,?,?,?,?,
            (SELECT COUNT(*) FROM json_each(?) j LEFT JOIN feed_records x ON x.connection_id=s.id AND x.external_id=json_extract(j.value,'$.key')
             WHERE x.external_id IS NULL OR json_extract(j.value,'$.revision')>x.revision)
          FROM feed_connections s WHERE s.id=? AND (?='csv' OR s.secret_hash=?)`,
          receiptId, key, fingerprint, mode, now, valid.length, content, conn.id, mode, conn.secret_hash),
        query(db, `INSERT INTO feed_records
          SELECT b.connection_id,json_extract(j.value,'$.key'),json_extract(j.value,'$.day'),json_extract(j.value,'$.revision'),json_extract(j.value,'$.payload'),b.id
          FROM json_each(?) j JOIN feed_batches b ON b.id=?
          WHERE b.id=?
          ON CONFLICT(connection_id,external_id) DO UPDATE SET day=excluded.day,revision=excluded.revision,payload=excluded.payload,batch_id=excluded.batch_id
          WHERE excluded.revision>feed_records.revision`, content, receiptId, receiptId)
      ]);
    } catch (error) {
      const raced = await saved();
      if (raced) return receipt(raced, true);
      throw error;
    }
    assert(results[0].meta.changes, '推送凭据已被停用或更新', 401);
    return receipt(await saved());
  }

  async function push(db, request) {
    const raw = /^Bearer ([a-f\d]{64})$/.exec(request.headers.get('authorization') || '')?.[1];
    assert(raw, '需要有效的数据源推送凭据', 401);
    const conn = await query(db, 'SELECT * FROM feed_connections WHERE secret_hash=?', await digest(raw)).first();
    assert(conn, '数据源推送凭据失效', 401);
    return receive(db, conn, await readJson(request, 120_000), 'push');
  }

  async function inputReport(db, actor, body) {
    const store = field(body.store, 36, 36, '门店');
    const start = body.start, end = body.end;
    const dayCount = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
    assert(isoDay(start) && isoDay(end) && dayCount >= 1 && dayCount <= 31, '请选择有效的 1–31 天周期');
    const descriptors = [['pos', body.pos], ['inspection', body.inspection]].filter(([, key]) => key);
    assert(descriptors.length, '请选择至少一种已有数据的数据源');
    const sources = await Promise.all(descriptors.map(async ([kind, key]) => {
      const conn = await connection(db, actor, field(key, 36, 36, '数据源'));
      assert(conn.kind === kind && conn.store_id === store, '数据源和门店不匹配');
      return conn;
    }));
    const dataset = sources[0].dataset;
    assert(sources.every(source => source.dataset === dataset), '请分别生成实际数据和演练数据的体检');
    const measurements = {}, inspections = [], provenance = [];
    let posSummary = null;
    for (const source of sources) {
      const records = await list(db, 'SELECT external_id,day,revision,payload,batch_id FROM feed_records WHERE connection_id=? AND day BETWEEN ? AND ? ORDER BY day,external_id LIMIT 201', source.id, start, end);
      assert(records.length >= 1, source.name + '在所选周期内没有同步到记录', 409);
      assert(records.length <= 200, '巡检周期超过 200 条记录，请选择更短的周期');
      const rows = records.map(record => JSON.parse(record.payload));
      provenance.push({
        id: source.id, name: source.name, kind: source.kind, currency: source.currency,
        records: records.map(({ external_id, day, revision, batch_id }) => ({ id: external_id, day, revision, batch: batch_id }))
      });
      if (source.kind === 'pos') {
        assert(records.length === dayCount, 'POS 日报仅覆盖 ' + records.length + '/' + dayCount + ' 天，请补齐数据；休业日可录 0 销售和 0 订单', 409);
        const netSales = Math.round(rows.reduce((sum, row) => sum + row.net_sales, 0) * 100) / 100;
        const orders = rows.reduce((sum, row) => sum + row.orders, 0);
        posSummary = { netSales, orders, currency: source.currency, average: orders ? Math.round(netSales / orders * 100) / 100 : null };
        for (const [metric, columns] of Object.entries(posMappings)) {
          const inputs = Object.entries(columns).map(([key, column]) => [
            key, rows.every(row => Number.isFinite(row[column])) ? Math.round(rows.reduce((sum, row) => sum + row[column], 0) * 100) / 100 : null
          ]);
          if (inputs.every(([, value]) => value !== null && value >= 0)) measurements[metric] = Object.fromEntries(inputs);
        }
      } else {
        inspections.push(...rows);
        for (const metric of ['O7-02', 'O6-01']) {
          const selected = rows.filter(row => row.metricId === metric);
          if (!selected.length) continue;
          const raw = { passed: selected.filter(row => row.result === 'pass').length, checked: selected.length };
          if (metric === 'O7-02') raw.openCritical = selected.filter(row => row.critical).length;
          measurements[metric] = raw;
        }
      }
    }
    const label = '同步数据 ' + sources.map(source => source.kind + ':' + source.id).join(' / ');
    return health.createReport(db, actor, { ...body, store, dataset, start, end, source: label, measurements, inspections }, { sources: provenance, pos: posSummary });
  }

  async function route(db, actor, request, pathname) {
    const { method } = request;
    if (pathname === '/api/data/connections' && method === 'GET') return connections(db, actor);
    if (pathname === '/api/data/connections' && method === 'POST') return addConnection(db, actor, await readJson(request));
    if (pathname === '/api/data/report' && method === 'POST') return inputReport(db, actor, await readJson(request));
    const match = /^\/api\/data\/connections\/([a-f\d-]{36})\/(upload|batches|enable|revoke)$/.exec(pathname);
    if (match) {
      const [, key, action] = match;
      if (method === 'POST' && ['enable', 'revoke'].includes(action)) return credential(db, actor, key, action);
      const conn = await connection(db, actor, key);
      if (method === 'POST' && action === 'upload') return receive(db, conn, await readJson(request, 120_000), 'csv');
      if (method === 'GET' && action === 'batches') return json({ batches: await list(db, 'SELECT id,batch_key,mode,received_at,count,changed FROM feed_batches WHERE connection_id=? ORDER BY received_at DESC LIMIT 30', conn.id) });
    }
    return json({ error: '找不到数据接入操作' }, 404);
  }
  return { route, push };
}
