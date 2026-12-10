export function createHealthRoutes(core, analysis) {
  const { access, assert, field, id, json, list, query, readJson, requireRole, scopedTask, categories } = core;
  const { specs, roles, rulesVersion } = analysis.catalog;
  const timestamp = (value) => Date.parse(value + 'T00:00:00Z');
  const date = (value, label) => {
    const day = field(value, 10, 10, label);
    const parsed = timestamp(day);
    assert(/^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === day, '请输入有效的' + label);
    return day;
  };
  const materialize = (row) => row ? { ...row, snapshot: JSON.parse(row.snapshot) } : null;
  const metrics = Object.values(specs).map(spec => ({ ...spec, mapping: analysis.mapping(spec.id) }));

  async function reportById(db, actor, reportId) {
    const [condition, ...args] = access(actor);
    const result = await query(db, 'SELECT t.*, s.name AS store FROM health_reports t JOIN stores s ON s.id = t.store_id WHERE t.id = ? AND ' + condition, reportId, ...args).first();
    assert(result, '找不到这次门店体检', 404);
    return materialize(result);
  }

  async function draftById(db, actor, draftId) {
    const [condition, ...args] = access(actor);
    const draft = await query(db, 'SELECT d.* FROM health_drafts d JOIN health_reports t ON t.id = d.report_id JOIN stores s ON s.id = t.store_id WHERE d.id = ? AND ' + condition, draftId, ...args).first();
    assert(draft, '找不到这份整改草稿', 404);
    return draft;
  }

  async function storeById(db, actor, storeId) {
    const [condition, ...args] = access(actor);
    const store = await query(db, 'SELECT s.id, s.name FROM stores s JOIN (SELECT id AS store_id, brand_id FROM stores) t ON t.store_id = s.id WHERE s.id = ? AND ' + condition, storeId, ...args).first();
    assert(store, '找不到可访问的门店', 404);
    return store;
  }

  function readMeasurements(input) {
    assert(input && typeof input === 'object' && !Array.isArray(input), '请填写经营数据');
    const records = Object.entries(input);
    assert(records.length <= metrics.length, '经营指标数量超出范围');
    return Object.fromEntries(records.map(([metricId, raw]) => {
      assert(Object.hasOwn(specs, metricId) && raw && typeof raw === 'object' && !Array.isArray(raw), '经营指标格式不正确');
      const fields = specs[metricId].fields.map(({ key, label, unit }) => {
        const value = raw[key] ?? null;
        const count = ['单', '天', '项', '条', '班', '次', '份', '个', '人', '星'].includes(unit);
        assert(value === null || (Number.isFinite(value) && value >= 0 && value <= 1e12 && (!count || Number.isInteger(value))), label + '格式不正确');
        return [key, value];
      });
      return [metricId, Object.fromEntries(fields)];
    }));
  }

  function readInspections(input, limit = 20) {
    assert(Array.isArray(input) && input.length <= limit, '一次体检最多录入 ' + limit + ' 条巡检');
    return input.map(row => {
      assert(row && Object.hasOwn(specs, row.metricId), '请选择巡检关联指标');
      assert(['pass', 'fail'].includes(row.result), '请选择巡检结果');
      assert(!row.critical || row.result === 'fail', '关键待复核项应记录为未达标');
      return {
        metricId: row.metricId, result: row.result, name: field(row.name, 1, 70, '检查项'),
        critical: row.critical === true,
        evidence: field(row.evidence ?? '', 0, 120, '巡检记录或证据编号')
      };
    });
  }

  async function taskLink(db, actor, taskId) {
    const draft = await query(db, 'SELECT * FROM health_drafts WHERE task_id = ?', taskId).first();
    if (!draft) return null;
    const baseline = await reportById(db, actor, draft.report_id);
    const finding = baseline.snapshot.findings.find(item => item.key === draft.finding_key);
    const retests = await list(db, 'SELECT id, start_day, end_day, snapshot, store_id, source, dataset FROM health_reports WHERE task_id = ? ORDER BY end_day DESC, created_at DESC', taskId);
    return {
      baseline: { id: baseline.id, start_day: baseline.start_day, end_day: baseline.end_day, source: baseline.source, dataset: baseline.dataset, feeds: baseline.snapshot.ingestion?.sources.map(({id, kind}) => ({ id, kind })) || [] },
      finding,
      retests: retests.map(row => ({ id: row.id, start_day: row.start_day, end_day: row.end_day, comparison: analysis.compare(baseline, materialize(row), finding) }))
    };
  }

  async function createReport(db, actor, body, ingestion = null) {
    const store = await storeById(db, actor, field(body.store, 1, 60, '门店'));
    const reportId = body.submission || id();
    assert(typeof reportId === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(reportId), '提交编号无效');
    const previousSubmission = () => query(db, 'SELECT id FROM health_reports WHERE id = ? AND brand_id = ? AND store_id = ? AND created_by = ?', reportId, actor.brand_id, store.id, actor.id).first();
    if (await previousSubmission()) return json({ id: reportId }, 201);
    const start = date(body.start, '开始日期');
    const end = date(body.end, '结束日期');
    assert(start <= end && timestamp(end) - timestamp(start) <= 30 * 86_400_000, '请选择 1–31 天的体检周期');
    const source = field(body.source, 2, 100, '数据来源与口径');
    assert(['field', 'sample'].includes(body.dataset), '请选择数据类型');
    const measurements = readMeasurements(body.measurements);
    const inspections = readInspections(body.inspections, ingestion ? 200 : 20);
    assert(Object.keys(measurements).length || inspections.length || ingestion?.pos, '至少录入一个经营指标或一条巡检');
    const taskId = body.task ? field(body.task, 36, 36, '整改任务') : null;
    let linked;
    if (taskId) {
      requireRole(actor, 'store');
      const task = await scopedTask(db, actor, taskId);
      assert(task.store_id === store.id && task.status === 'closed', '请在本店任务通过复核后进行复测', 409);
      const draft = await query(db, 'SELECT * FROM health_drafts WHERE task_id = ?', taskId).first();
      assert(draft, '该任务没有可比较的体检基线', 409);
      const baseline = await reportById(db, actor, draft.report_id);
      assert(Boolean(baseline.snapshot.ingestion) === Boolean(ingestion), '复测请沿用原任务的录入方式与数据源', 409);
      const finding = baseline.snapshot.findings.find(item => item.key === draft.finding_key);
      linked = { baseline, finding };
    }
    const previous = await list(db,
      'SELECT id, store_id, source, dataset, start_day, end_day, snapshot FROM health_reports WHERE brand_id = ? AND store_id = ? AND dataset = ? AND source = ? AND end_day < ? AND julianday(end_day) - julianday(start_day) = julianday(?) - julianday(?) ORDER BY end_day DESC, created_at DESC LIMIT 30',
      actor.brand_id, store.id, body.dataset, source, start, end, start);
    const history = [];
    let boundary = start;
    for (const prior of previous) {
      if (prior.end_day >= boundary) continue;
      const report = materialize(prior);
      if (report.snapshot.rulesVersion !== rulesVersion) continue;
      history.push(report);
      boundary = report.start_day;
      if (history.length === 6) break;
    }
    const snapshot = analysis.analyze({ measurements, inspections, pos: ingestion?.pos }, history.map(report => report.snapshot));
    if (ingestion) snapshot.ingestion = ingestion;
    if (ingestion) snapshot.financialHistory = history.filter(report => report.snapshot.ingestion?.pos).map(report => ({
      start: report.start_day, end: report.end_day, ...report.snapshot.ingestion.pos
    }));
    const stored = { id: reportId, store_id: store.id, dataset: body.dataset, source, start_day: start, end_day: end, snapshot };
    if (linked) {
      const comparison = analysis.compare(linked.baseline, stored, linked.finding);
      assert(comparison.compatible, '请选择与基线等长且不重叠的后续周期，保持同一口径和数据类型', 409);
      const comparableByKind = {
        metric: [...comparison.rows, ...comparison.safety].some(row => row.id === linked.finding.metricId),
        inspection: comparison.inspectionComparison.length > 0,
        pos: Boolean(comparison.pos)
      };
      const compared = comparableByKind[linked.finding.kind];
      assert(compared, '复测必须录入与本任务匹配且可比较的指标或巡检项');
    }
    const now = Date.now();
    const statements = [
      query(db, 'INSERT INTO health_reports VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        stored.id, actor.brand_id, store.id, start, end, source, body.dataset, JSON.stringify(snapshot), taskId, actor.id, now)
    ];
    if (!taskId) {
      // Each actionable finding has one saved draft; a linked retest remains part of its original task.
      for (const finding of snapshot.findings.filter(item => item.draft).slice(0, 50)) {
        const { title, description, category } = finding.draft;
        statements.push(query(db, 'INSERT INTO health_drafts VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)', id(), stored.id, finding.key, title, description, category, actor.id, now));
      }
    }
    try {
      await db.batch(statements);
    } catch (error) {
      if (!(await previousSubmission())) throw error;
    }
    return json({ id: stored.id }, 201);
  }

  async function reports(db, actor) {
    const [condition, ...args] = access(actor);
    const scoped = await list(db, 'SELECT t.id, t.store_id, s.name AS store, t.start_day, t.end_day, t.source, t.dataset, t.task_id, t.created_at, json_extract(t.snapshot, \'$.score\') AS score, json_array_length(t.snapshot, \'$.findings\') AS findings, (SELECT MAX(a.updated_at) FROM model_advice a WHERE a.report_id=t.id) AS model_at, (SELECT COUNT(*) FROM health_drafts d WHERE d.report_id = t.id AND d.task_id IS NULL AND d.dismissed_at IS NULL) AS pending FROM health_reports t JOIN stores s ON s.id = t.store_id WHERE ' + condition + ' ORDER BY t.created_at DESC LIMIT 100', ...args);
    return json({ reports: scoped });
  }

  async function reportDetail(db, actor, reportId) {
    const report = await reportById(db, actor, reportId);
    const drafts = await list(db, 'SELECT * FROM health_drafts WHERE report_id = ?', report.id);
    const advice = (await list(db, 'SELECT finding_key, model_id, response, updated_at FROM model_advice WHERE report_id=?', report.id))
      .map(({response, ...row}) => ({ ...row, ...JSON.parse(response) }));
    if (report.task_id) {
      const link = await taskLink(db, actor, report.task_id);
      return json({ report, drafts, advice, comparison: link.retests.find(item => item.id === report.id)?.comparison || null, baseline: link.baseline, finding: link.finding });
    }
    const previous = materialize(await query(db, 'SELECT * FROM health_reports WHERE brand_id = ? AND store_id = ? AND dataset = ? AND source = ? AND end_day < ? AND julianday(end_day) - julianday(start_day) = julianday(?) - julianday(?) AND json_extract(snapshot, \'$.rulesVersion\') = ? ORDER BY end_day DESC, created_at DESC LIMIT 1',
      report.brand_id, report.store_id, report.dataset, report.source, report.start_day, report.end_day, report.start_day, report.snapshot.rulesVersion).first());
    return json({
      report, drafts, advice, comparison: analysis.compare(previous, report),
      baseline: previous ? { id: previous.id, start_day: previous.start_day, end_day: previous.end_day } : null
    });
  }

  async function changeDraft(db, actor, draftId, action, body) {
    requireRole(actor, 'hq');
    const draft = await draftById(db, actor, draftId);
    assert(!draft.task_id && !draft.dismissed_at, '草稿已在其他设备处理，请刷新', 409);
    const now = Date.now();
    if (action === 'dismiss') {
      const result = await query(db, 'UPDATE health_drafts SET dismissed_at = ? WHERE id = ? AND task_id IS NULL AND dismissed_at IS NULL', now, draft.id).run();
      assert(result.meta.changes === 1, '草稿已在其他设备处理，请刷新', 409);
      return json({ ok: true });
    }
    const title = field(body.title, 2, 100, '任务标题');
    const description = field(body.description, 4, 2000, '整改要求');
    const category = field(body.category, 2, 65, '运营分类');
    assert(categories.includes(category), '请选择运营分类');
    const due = date(body.due, '截止日期');
    const taskId = id();
    const eventId = id();
    const results = await db.batch([
      query(db, "INSERT INTO tasks SELECT ?, r.brand_id, r.store_id, ?, ?, ?, ?, 'assigned', 1, ?, ?, ? FROM health_drafts d JOIN health_reports r ON d.report_id = r.id WHERE d.id = ? AND d.task_id IS NULL AND d.dismissed_at IS NULL",
        taskId, title, description, category, due, eventId, now, now, draft.id),
      query(db, "INSERT INTO events SELECT ?, id, 1, 'assigned', ?, '总部确认 AI 诊断草稿后下发', NULL, NULL, ? FROM tasks WHERE id = ?", eventId, actor.id, now, taskId),
      query(db, 'UPDATE health_drafts SET task_id = ?, title = ?, description = ?, category = ? WHERE id = ? AND EXISTS(SELECT 1 FROM tasks WHERE id = ?)', taskId, title, description, category, draft.id, taskId)
    ]);
    assert(results[0].meta.changes === 1, '草稿已在其他设备处理，请刷新', 409);
    return json({ id: taskId }, 201);
  }

  async function route(db, actor, request, pathname) {
    const { method } = request;
    if (method === 'GET' && pathname === '/api/health/catalog') return json({ metrics, roles, rulesVersion });
    if (method === 'GET' && pathname === '/api/health/reports') return reports(db, actor);
    if (method === 'POST' && pathname === '/api/health/reports') return createReport(db, actor, await readJson(request));
    const report = /^\/api\/health\/reports\/([a-f\d-]{36})$/.exec(pathname);
    if (method === 'GET' && report) return reportDetail(db, actor, report[1]);
    const draft = /^\/api\/health\/drafts\/([a-f\d-]{36})\/(publish|dismiss)$/.exec(pathname);
    if (method === 'POST' && draft) return changeDraft(db, actor, draft[1], draft[2], await readJson(request));
    return json({ error: '找不到此页面' }, 404);
  }

  return { route, taskLink, createReport, reportById, metricIds: Object.keys(specs) };
}
