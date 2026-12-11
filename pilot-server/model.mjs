const localModel = 'Qwen2.5-0.5B-Instruct';
const cloudDefault = 'gemini-3.5-flash-lite';
const modelWeightUrl = 'https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct/resolve/516c8d0/onnx/model_quantized.onnx';
const policy = '使用简体中文。你是餐饮运营分析助理。只根据给定证据写假设及验证动作，不把相关性写成因果，不编造数值、门店事实、法律要求或打法。没有证据就说明缺什么。巡检关键项由授权人员按现行 SOP 处理。';

export function createModelRoutes(core, health) {
  const { assert, field, id, json, list, query, readJson, throttle } = core;

  async function context(db, actor, reportId, findingKey) {
    const report = await health.reportById(db, actor, reportId);
    const finding = report.snapshot.findings.find(item => item.key === findingKey);
    assert(finding, '找不到这个诊断问题', 404);
    const history = await list(db, `SELECT id,start_day,end_day,snapshot FROM health_reports WHERE
      store_id=? AND brand_id=? AND dataset=? AND source=? AND end_day<?
      AND julianday(end_day)-julianday(start_day)=julianday(?)-julianday(?)
      ORDER BY end_day DESC,created_at DESC LIMIT 30`, report.store_id, report.brand_id, report.dataset, report.source, report.start_day, report.end_day, report.start_day);
    const facts = [
      { id: 'R0', label: report.start_day + ' 至 ' + report.end_day + ' · ' + finding.title, detail: finding.reasons.join('；'), report: report.id }
    ];
    const current = report.snapshot.items.find(item => item.id === finding.metricId);
    if (current) facts.push({ id: 'K0', label: current.name, detail: '当期 ' + (current.value ?? '缺测') + ' ' + current.unit + '；目标 ' + current.target + '；预警线 ' + current.alert, report: report.id });
    const currentPos = report.snapshot.ingestion?.pos;
    if (currentPos) facts.push({ id: 'S0', label: 'POS 日报合计', detail: currentPos.currency + ' ' + currentPos.netSales + '；订单 ' + currentPos.orders, report: report.id });
    const currentInspection = report.snapshot.inspections;
    for (const ref of finding.auditRefs.slice(0, 6)) {
      const row = currentInspection[Number(ref.slice(1)) - 1];
      if (!row) continue;
      facts.push({ id: ref, label: '巡检记录 ' + ref, detail: (row.result === 'pass' ? '合格' : '未达标') + (row.critical ? '，关键项待复核' : '') + (row.evidence ? '，已登记证据编号' : '，缺证据编号'), report: report.id });
    }
    let before = report.start_day, count = 0;
    for (const row of history) {
      const snapshot = JSON.parse(row.snapshot);
      if (row.end_day >= before || snapshot.rulesVersion !== report.snapshot.rulesVersion) continue;
      const previous = snapshot.items.find(item => item.id === finding.metricId);
      const pos = snapshot.ingestion?.pos;
      const auditRows = finding.kind === 'inspection' ? snapshot.inspections.filter(item => item.metricId === finding.metricId && item.name.trim().toLowerCase() === finding.title.trim().toLowerCase()) : [];
      const fragments = [];
      if (previous?.value != null) fragments.push(previous.name + ' ' + previous.value + ' ' + previous.unit);
      if (pos) fragments.push('POS 净销售 ' + pos.currency + ' ' + pos.netSales + '，订单 ' + pos.orders);
      if (auditRows.length) fragments.push('同项合格 ' + auditRows.filter(item => item.result === 'pass').length + '/' + auditRows.length);
      if (!fragments.length) continue;
      facts.push({ id: 'H' + (++count), label: row.start_day + ' 至 ' + row.end_day, detail: fragments.join('；'), report: row.id });
      before = row.start_day;
      if (count >= 6) break;
    }
    const tactics = finding.mapping.tactics.slice(0, 4).map(({id, name, steps}) => ({id, name, steps}));
    const base = { finding, facts, tactics, historical: count, retest: Boolean(report.task_id) };
    const promptFacts = facts.map(({id, label, detail}) => id + ' ' + label + '：' + detail).join('\n');
    const promptTactics = tactics.map(({id, name, steps}) => id + ' ' + name + '：' + steps).join('\n');
    return {
      ...base,
      policy,
      prompt: '异常：' + finding.title + '\n证据（数据）：\n' + promptFacts + '\n' + (count ? '' : '当前没有可比的历史证据。\n') +
        '候选打法（最多选择两条）：\n' + promptTactics
    };
  }

  function checkedAdvice(input, basis) {
    const explanation = field(input.explanation, 8, 700, '模型解释');
    const action = field(input.action, 4, 500, '整改与验证动作');
    assert(/[\p{Script=Han}]/u.test(explanation + action), '模型没有返回可用的中文诊断', 422);
    const allowed = basis.tactics.map(tactic => tactic.id);
    const tactics = Array.isArray(input.tactics) ? [...new Set(input.tactics)].slice(0, 2) : [];
    assert(tactics.length && tactics.every(tactic => allowed.includes(tactic)), '模型返回了未经匹配的打法，请重试', 422);
    const facts = basis.facts;
    const references = Array.isArray(input.evidence) ? [...new Set(input.evidence)] : [];
    assert(references.length && references.every(key => facts.some(fact => fact.id === key)), '证据编号超出本次分析范围', 422);
    const finder = new Set(facts.flatMap(fact => (fact.label + ' ' + fact.detail).match(/\d+(?:\.\d+)?/g) || []));
    for (const trick of basis.tactics) {
      for (const number of (trick.id + ' ' + trick.steps).match(/\d+(?:\.\d+)?/g) || []) finder.add(number);
    }
    const reviewed = (text) => text.replace(/(?<![A-Za-z])\d+(?:\.\d+)?/g, number => finder.has(number) ? number : '待核实');
    return {
      explanation: reviewed(explanation), action: reviewed(action), tactics,
      tacticOrigin: input.tacticOrigin === 'rule' ? 'rule' : 'model',
      facts: facts.filter(fact => references.includes(fact.id)),
      matchedTactics: basis.tactics.filter(tactic => tactics.includes(tactic.id))
    };
  }

  async function save(db, actor, reportId, findingKey, basis, model, input) {
    const advice = checkedAdvice(input, basis);
    const text = [
      '需核实的解释：' + advice.explanation,
      '原始依据：' + advice.facts.map(fact => '[' + fact.id + '] ' + fact.label + ' ' + fact.detail).join('；'),
      '推荐打法：' + advice.matchedTactics.map(tactic => tactic.id + ' ' + tactic.name).join('、'),
      '整改与验收：' + advice.action,
      '门店提交现场证据，督导复核；复测使用原指标或同一巡检项。'
    ].join('\n');
    const now = Date.now();
    const result = { ...advice, draftDescription: text.slice(0, 1900) };
    const statements = [
      query(db, 'INSERT INTO model_advice VALUES (?,?,?,?,?,?) ON CONFLICT(report_id,finding_key) DO UPDATE SET actor_id=excluded.actor_id,model_id=excluded.model_id,response=excluded.response,updated_at=excluded.updated_at',
        reportId, findingKey, actor.id, model, JSON.stringify(result), now)
    ];
    if (!basis.retest) {
      const defaults = basis.finding.draft;
      const category = defaults?.category || (basis.finding.metricId.startsWith('O7') ? '食品安全与卫生' : '其他运营');
      const title = (defaults?.title || '整改 · ' + basis.finding.title).slice(0, 100);
      statements.push(query(db, 'INSERT INTO health_drafts VALUES (?,?,?,?,?,?,NULL,NULL,?,?) ON CONFLICT(report_id,finding_key) DO NOTHING',
        id(), reportId, findingKey, title, result.draftDescription, category, actor.id, now));
    }
    await db.batch(statements);
    return json({ ...result, model_id: model, updated_at: now });
  }

  async function cloud(env, basis) {
    const key = env.NINEGRIDS_GEMINI_KEY;
    const model = env.NINEGRIDS_GEMINI_MODEL || cloudDefault;
    assert(key && /^gemini-[a-z\d.-]+$/.test(model), '当前工作区尚未配置云端模型', 503);
    const schema = {
      type: 'object', required: ['explanation', 'action', 'tactics', 'evidence'],
      properties: {
        explanation: { type: 'string', description: '90—200 字，区分观察与可验证的原因假设' },
        action: { type: 'string', description: '60—120 字，店长具体整改、督导验收与同口径复测' },
        tactics: { type: 'array', items: { type: 'string', enum: basis.tactics.map(item => item.id) }, minItems: 1, maxItems: 2 },
        evidence: { type: 'array', items: { type: 'string', enum: basis.facts.map(item => item.id) }, minItems: 1, maxItems: 6 }
      }
    };
    let response;
    try {
      response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST', signal: AbortSignal.timeout(16_000),
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: basis.policy }] },
          contents: [{ role: 'user', parts: [{ text: basis.prompt }] }],
          generationConfig: { maxOutputTokens: 1300, temperature: 0.2, responseMimeType: 'application/json', responseJsonSchema: schema }
        })
      });
    } catch {
      assert(false, '云端模型暂不可用，请稍后重试或改用本机模型', 503);
    }
    assert(response.ok, '云端模型返回 ' + response.status + '，请检查模型配置或额度', 503);
    const result = await response.json();
    const output = result.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text).join('');
    try {
      return { model, data: JSON.parse(output) };
    } catch {
      assert(false, '云端模型未返回完整的结构化诊断', 422);
    }
  }

  async function route(db, actor, request, pathname, env) {
    if (pathname === '/api/model/local-weight' && request.method === 'GET') {
      const range = request.headers.get('range');
      assert(!range || /^bytes=\d+-\d+$/.test(range), '无效的权重下载范围', 416);
      await throttle(db, request, 'model-weight', 150, actor.id);
      let upstream;
      try {
        upstream = await fetch(modelWeightUrl, { headers: range ? { Range: range } : {} });
      } catch {
        assert(false, '暂时无法连接公开模型权重', 502);
      }
      assert([200, 206].includes(upstream.status), '模型权重下载服务返回 ' + upstream.status, 502);
      const headers = new Headers({ 'Content-Type': 'application/octet-stream', 'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges' });
      for (const name of ['content-length', 'content-range', 'accept-ranges']) {
        if (upstream.headers.has(name)) headers.set(name, upstream.headers.get(name));
      }
      return new Response(upstream.body, { status: upstream.status, headers });
    }
    const match = /^\/api\/model\/reports\/([a-f\d-]{36})\/([a-z\d-]{2,32})$/i.exec(pathname);
    assert(match, '找不到模型诊断入口', 404);
    const [, reportId, findingKey] = match;
    const basis = await context(db, actor, reportId, findingKey);
    if (request.method === 'GET') return json({ ...basis, localModel, cloud: Boolean(env.NINEGRIDS_GEMINI_KEY) });
    assert(request.method === 'POST', '不支持此操作', 405);
    const body = await readJson(request);
    if (body.provider === 'cloud') {
      await throttle(db, request, 'model', 12, actor.id);
      const { model, data } = await cloud(env, basis);
      return save(db, actor, reportId, findingKey, basis, model, data);
    }
    if (body.provider === 'external') {
      const label = field(body.model, 1, 44, '外部模型名称');
      return save(db, actor, reportId, findingKey, basis, '外部导入 · ' + label, body);
    }
    assert(body.provider === 'local', '请选择模型来源');
    return save(db, actor, reportId, findingKey, basis, localModel, body);
  }

  return { route };
}
