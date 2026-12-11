const severities = { critical: '关键项', warning: '预警', watch: '待改善', data: '待补证' };
const lenses = { manager: '店长', store: '门店', kitchen: '后厨', service: '服务' };
const unitValue = (value, unit) => value === null ? '—' : unit === '%' ? value + '%' : value + ' ' + unit;
const deltaValue = (value, unit) => value === null ? '—' : (value > 0 ? '+' : '') + value + (unit === '%' ? ' 个百分点' : unit ? ' ' + unit : '');
const score = (value) => value === null ? '—' : value + ' 分';
const week = (range) => range.start_day + ' 至 ' + range.end_day;
const datasetLabel = (value) => value === 'sample' ? '样例数据' : '现场数据';

const samples = {
  'O3-04': [[0, 5, 18, 20, 23, 20, 14, 0, 0], [10, 21, 45, 20, 4, 0, 0, 0, 0]],
  'O1-03': [[8000, 7900], [8600, 7900]],
  'O1-02': [[2500, 2800, 8000], [2400, 2350, 8600]],
  'O1-01': [[8000, 2500, 2800, 1800], [8600, 2400, 2350, 1800]],
  'O3-05': [[15, 600], [6, 620]],
  'O7-01': [[6, 7, 1], [7, 7, 0]],
  'O7-02': [[29, 32, 1], [32, 32, 0]],
  'O8-01': [[1200, 1800, 900, 1710, 8000], [900, 1870, 790, 1870, 8600]],
  'O5-02': [[600, 135], [620, 120]],
  'O6-02': [[7, 10], [10, 10]],
  'O6-03': [[12, 14], [14, 14]],
  'O3-01': [[74, 18], [87, 18]]
};

function dayAfter(day, change) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + change);
  return date.toISOString().slice(0, 10);
}

function localDay() {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function createHealthUI({ api, getDashboard, getSession, escape, notify, expired, options, categories, onTask }) {
  let catalog, selected, summaryMemo, selectedPending, detail, active = false, tab = 'report', lens = 'manager';
  let listRequest = 0;
  let detailRequest = 0;
  let updating = false;
  let stopModel;
  let modelRequest = 0;
  const panel = () => document.querySelector('#health-view');
  const get = (selector) => panel()?.querySelector(selector);
  const errorBox = '<p class="form-error" role="alert" hidden></p>';
  const badge = (value, style = '') => '<span class="health-badge ' + style + '">' + escape(value) + '</span>';

  function comparisonMarkup(comparison, finding) {
    if (!comparison) return '<p class="muted">暂无同口径的上一期或任务复测记录。</p>';
    if (!comparison.compatible) return '<p class="muted">当前周期与原基线无法直接比较。</p>';
    const matched = finding ? comparison.rows.filter(row => row.id === finding.metricId) : [];
    const remaining = finding ? comparison.rows.filter(row => row.id !== finding.metricId) : [];
    const rows = [...matched, ...(finding ? remaining : comparison.rows)];
    return `
      ${comparison.comparedCount ? `<div class="health-compare-score"><strong>${score(comparison.beforeScore)} → ${score(comparison.afterScore)}</strong><span>${deltaValue(comparison.scoreDelta, '分')} · ${comparison.comparedCount} 项共同指标</span></div>` : ''}
      ${comparison.pos ? `<div class="health-audit-delta"><strong>POS 同周期净销售</strong><span>${escape(comparison.pos.before.currency)} ${comparison.pos.before.netSales} → ${comparison.pos.after.netSales} · 订单 ${comparison.pos.before.orders} → ${comparison.pos.after.orders}</span></div>` : ''}
      ${rows.length ? `<div class="health-table-scroll"><table class="health-table">
        <thead><tr><th scope="col">指标</th><th scope="col">基线</th><th scope="col">本期</th><th scope="col">变化</th></tr></thead>
        <tbody>${rows.map(row => `<tr><th scope="row">${escape(row.name)}${matched.includes(row) ? ' · 本任务' : ''}</th>
        <td>${unitValue(row.before, row.unit)}<small>${escape(row.beforeStatus)}</small></td><td>${unitValue(row.after, row.unit)}<small>${escape(row.afterStatus)}</small></td>
        <td class="health-effect" data-direction="${row.effect}">${deltaValue(row.delta, row.unit)}<small>${row.effect > 0 ? '改善' : row.effect < 0 ? '走弱' : '持平'}</small></td></tr>`).join('')}</tbody></table></div>` : ''}
      ${(comparison.safety || []).map(row => `<div class="health-audit-delta"><strong>${escape(row.name)} · 关键未闭环记录</strong><span>${row.before} 项 → ${row.after} 项</span></div>`).join('')}
      ${comparison.inspectionComparison.map(row => `<div class="health-audit-delta"><strong>${escape(row.name)}</strong>
      <span>合格 ${row.before.passed}/${row.before.count} → ${row.after.passed}/${row.after.count} · 关键项 ${row.before.critical} → ${row.after.critical} · 有据 ${row.before.evidence}/${row.before.count} → ${row.after.evidence}/${row.after.count}</span></div>`).join('')}
      ${!rows.length && !comparison.pos && !comparison.inspectionComparison.length && !(comparison.safety || []).length ? '<p class="muted">两个周期没有共同可比较的指标。</p>' : ''}`;
  }

  function taskMarkup(task, diagnosis) {
    if (!diagnosis) return '';
    const { baseline, finding, retests } = diagnosis;
    const retest = retests[0];
    return `
      <section class="health-task-link stack">
        <div><p class="eyebrow">AI 运营台 · 门店体检</p><h3>${escape(finding.title)}</h3>
        <p class="small muted">${escape(finding.mapping.module)} · ${escape(finding.mapping.dimension.id)} · ${datasetLabel(baseline.dataset)}</p></div>
        <div class="actions"><button class="button secondary" data-health-report="${baseline.id}">查看触发基线</button>
        ${task.status === 'closed' && getDashboard().actor.role === 'store' ? '<button class="button primary" data-retest="' + task.id + '">录入整改后复测</button>' : ''}</div>
        ${retest ? `<div class="stack"><strong>最近一次复测</strong><p class="small muted">${week(retest)}</p>
        ${comparisonMarkup(retest.comparison, finding)}<div><button class="button secondary" data-health-report="${retest.id}">查看复测报告</button></div></div>`
        : '<p class="small muted">' + (task.status === 'closed' ? '等门店录入复测数据后，这里会显示整改前后的变化。' : '区域复核通过后，门店可以录入同口径的复测数据。') + '</p>'}
      </section>`;
  }

  async function enter({ reportId, retest, mode } = {}) {
    active = true;
    if (mode) tab = mode;
    if (reportId) selected = reportId;
    summaryMemo = undefined;
    panel().innerHTML = `
      <div class="health-work grid">
        <section class="panel health-side">
          <header class="panel-head"><h2>门店体检</h2><button type="button" class="button primary" data-health="new" ${catalog ? '' : 'disabled'}>录入数据</button></header>
          <div class="panel-content stack"><label>门店范围<select data-health-filter>${options(getDashboard().stores, '全部可见门店')}</select></label>
          <div id="health-list" class="health-list"><p class="muted">正在同步体检记录…</p></div></div>
        </section>
        <section class="panel">
          <div class="health-tabs" aria-label="查看类型">
            <button class="button secondary" data-health-tab="report" aria-pressed="${tab === 'report'}">体检报告</button>
            <button class="button secondary" data-health-tab="findings" aria-pressed="${tab === 'findings'}">AI 问题与草稿</button>
          </div>
          <div class="panel-content stack" id="health-detail"><p class="muted">正在同步体检报告…</p></div>
        </section>
      </div>`;
    try {
      if (!catalog) catalog = await api('/health/catalog');
      if (!active) return;
      get('[data-health="new"]').disabled = false;
      await sync(true);
      if (retest && active) openIntake(retest);
    } catch (error) {
      if (!expired(error) && active) get('#health-detail').textContent = error.message;
    }
  }

  function leave({ reset = false } = {}) {
    active = false;
    listRequest++;
    detailRequest++;
    modelRequest++;
    stopModel?.();
    if (reset) {
      selected = undefined;
      detail = undefined;
      tab = 'report';
      lens = 'manager';
    }
  }

  async function sync(initial = false) {
    if (!active || !catalog) return;
    const request = ++listRequest;
    const { reports } = await api('/health/reports');
    if (!active || request !== listRequest) return;
    const filter = get('[data-health-filter]').value;
    const scoped = filter ? reports.filter(report => report.store_id === filter) : reports;
    const linked = initial && selected && !scoped.some(report => report.id === selected);
    if (!linked && !scoped.some(report => report.id === selected)) selected = scoped[0]?.id;
    const selectedReport = reports.find(report => report.id === selected);
    const pending = selectedReport ? selectedReport.pending + ':' + selectedReport.model_at : '';
    const pendingChanged = pending !== selectedPending;
    selectedPending = pending;
    const digest = JSON.stringify({ scoped, selected });
    if (summaryMemo !== digest) {
      get('#health-list').innerHTML = scoped.length ? scoped.map(report => `
        <button class="health-report-row" data-health-select="${report.id}" aria-pressed="${report.id === selected}">
          <strong>${escape(report.store)} · ${report.task_id ? '任务复测' : '经营体检'}</strong>
          <span>${week(report)}</span>
          <span class="health-badges">${badge(datasetLabel(report.dataset))}${report.pending ? badge(report.pending + ' 项待确认', 'health-warning') : ''}${report.score === null ? '' : badge(score(report.score))}</span>
        </button>`).join('') : '<p class="muted">暂无体检。可录入真实数据，或先用样例走一遍。</p>';
      summaryMemo = digest;
    }
    if (initial || pendingChanged || detail?.report.id !== selected) await showDetail();
  }

  async function showDetail() {
    const request = ++detailRequest;
    if (!selected) {
      detail = undefined;
      get('#health-detail').innerHTML = '<h2>录入首份门店体检</h2><p class="muted">经营指标和巡检记录保存后，AI 运营台会提示异常、推荐打法，并为预警与关键项生成待总部确认的草稿。</p>';
      return;
    }
    try {
      const response = await api('/health/reports/' + selected);
      if (!active || request !== detailRequest) return;
      detail = response;
      renderDetail();
    } catch (error) {
      if (active && request === detailRequest && !expired(error)) get('#health-detail').textContent = error.message;
    }
  }

  function renderDetail() {
    if (!detail || !selected || detail.report.id !== selected) return;
    const { report, comparison, baseline, finding } = detail;
    const { snapshot } = report;
    const sourceLabel = snapshot.ingestion ? snapshot.ingestion.sources.map(feed => feed.name).join('、') : report.source;
    get('#health-detail').innerHTML = `
      <div class="health-report-heading">
        <div><p class="eyebrow">${report.task_id ? '任务复测' : '门店体检'}</p><h2>${escape(report.store)}</h2><p class="small muted">${week(report)} · ${datasetLabel(report.dataset)} · ${escape(sourceLabel)}</p></div>
        <div class="health-score"><strong>${snapshot.score ?? '—'}</strong><span>本期综合分</span></div>
      </div>
      ${snapshot.ingestion ? renderProvenance(snapshot.ingestion) : ''}
      ${tab === 'findings' ? renderFindings() : renderMetrics(snapshot, comparison)}
      ${tab === 'report' ? `<section class="stack health-compare"><h3>${report.task_id ? '整改前后对比' : '与上次同口径体检对比'}</h3>
        ${baseline ? '<div class="actions"><span class="muted small">基线 ' + week(baseline) + '</span><button class="button quiet" data-health-select="' + baseline.id + '">打开基线</button></div>' : ''}
        ${comparisonMarkup(comparison, finding)}
        ${report.task_id ? '<div><button class="button secondary" data-health-task="' + report.task_id + '">返回整改任务</button></div>' : ''}</section>
        ${renderInspections(snapshot.inspections)}` : ''}`;
  }

  function renderProvenance(ingestion) {
    const sales = ingestion.pos;
    return `<section class="health-task-link stack">
      ${sales ? `<div class="feed-summary">
        <div><span>POS 净销售</span><strong>${escape(sales.currency)} ${sales.netSales}</strong></div>
        <div><span>完成订单</span><strong>${sales.orders}</strong></div>
        <div><span>每单净销售</span><strong>${sales.average ?? '—'}</strong></div></div>` : ''}
      <details><summary>原始数据来源与批次 · ${ingestion.sources.reduce((sum, feed) => sum + feed.records.length, 0)} 条</summary>
        ${ingestion.sources.map(feed=>`<div class="health-tactic"><strong>${escape(feed.name)}</strong><ul>
          ${feed.records.map(entry=>`<li>${escape(entry.day)} · ${escape(entry.id)} · 批次 ${escape(entry.batch.slice(0, 8))}</li>`).join('')}</ul></div>`).join('')}
      </details></section>`;
  }

  function renderMetrics(snapshot, comparison) {
    const byId = new Map(snapshot.items.map(item => [item.id, item]));
    const deltas = new Map((comparison?.rows ?? []).map(row => [row.id, row]));
    const ids = lens === 'all' ? snapshot.items.map(item => item.id) : catalog.roles[lens].metrics;
    const read = ids.filter(id => byId.get(id)?.value != null).length;
    const cards = ids.map(id => {
      const item = byId.get(id);
      const spec = catalog.metrics.find(metric => metric.id === id);
      const delta = deltas.get(id);
      return `<article class="health-metric">
        <div><strong>${escape(spec.name)}</strong>
        ${badge(item?.status || '未录入', item?.status === '红线' ? 'health-critical' : ['预警', '待改善'].includes(item?.status) ? 'health-warning' : '')}</div>
        <span class="health-value">${unitValue(item?.value ?? null, spec.unit)}</span>
        <p class="small muted">${item?.score != null ? item.score + ' 分 · ' : ''}目标 ${spec.direction === 'higher' ? '≥' : '≤'} ${unitValue(spec.target, spec.unit)}</p>
        ${delta ? '<p class="small health-effect" data-direction="' + delta.effect + '">较基线 ' + deltaValue(delta.delta, spec.unit) + '</p>' : ''}
        <details><summary>口径与原始值 · ${escape(id)}</summary><p>${escape(spec.formula)}</p>
        <p>${escape(spec.source)}</p><p>${escape(spec.mapping.module)} · ${escape(spec.model)}</p>
        ${item ? '<ul>' + spec.fields.map(field => '<li>' + escape(field.label) + '：' + escape(unitValue(item.raw[field.key] ?? null, field.unit)) + '</li>').join('') + '</ul>' : ''}</details>
      </article>`;
    });
    return `
      <section class="stack"><div class="health-section-head"><div><h3>经营指标</h3><p class="small muted">本视角已计算 ${read}/${ids.length} 项</p></div>
      <label>体检视角<select data-health-lens>${Object.entries({ ...lenses, all: '全部已录入' }).map(([id, name]) => '<option value="' + id + '"' + (id === lens ? ' selected' : '') + '>' + name + '</option>').join('')}</select></label></div>
      ${cards.length ? '<div class="health-metrics">' + cards.join('') + '</div>' : '<p class="muted">本次体检只有巡检记录。</p>'}</section>`;
  }

  function renderInspections(inspections) {
    if (!inspections.length) return '';
    return `<section class="stack"><h3>巡检原始记录</h3><div class="health-table-scroll"><table class="health-table"><thead>
      <tr><th scope="col">记录</th><th scope="col">检查项</th><th scope="col">结果</th><th scope="col">证据编号</th></tr></thead><tbody>
      ${inspections.map((row, index) => `<tr><td>P${String(index + 1).padStart(2, '0')}</td><th scope="row">${escape(row.name)}</th>
      <td>${row.result === 'pass' ? '合格' : row.critical ? '未达标 · 关键项' : '未达标'}</td><td>${escape(row.evidence || '待补')}</td></tr>`).join('')}</tbody></table></div></section>`;
  }

  function renderFindings() {
    const { drafts, report, advice = [] } = detail;
    const { snapshot } = report;
    const byKey = new Map(drafts.map(draft => [draft.finding_key, draft]));
    const hq = getDashboard().actor.role === 'hq';
    return `
      <section class="stack"><div class="health-section-head"><div><h3>问题与整改草稿</h3>
      <p class="small muted">依据指标阈值、同口径历史偏差和巡检结果。预警与关键项的草稿由总部确认后才会成为任务。</p></div>${badge('规则 ' + snapshot.rulesVersion)}</div>
      ${snapshot.findings.length ? snapshot.findings.map(finding => {
        const draft = byKey.get(finding.key);
        const mapping = finding.mapping;
        const generated = advice.find(item => item.finding_key === finding.key);
        return `<article class="health-finding stack">
          <div class="health-section-head"><h3>${escape(finding.title)}</h3>${badge(severities[finding.severity], 'health-' + finding.severity)}</div>
          <p>${escape(finding.reasons.join('；'))}</p>
          ${finding.auditRefs.length ? '<p class="small muted">巡检记录 ' + escape(finding.auditRefs.join('、')) + '</p>' : ''}
          <p class="small muted">${escape(mapping.module)} · ${escape(mapping.dimension.id + ' ' + mapping.dimension.name)} · ${escape(mapping.model.id + ' ' + mapping.model.name)}</p>
          <details class="tactic-details"><summary>九宫格推荐打法 · ${mapping.tactics.length} 项</summary>
            ${mapping.tactics.map(tactic => `<div class="health-tactic"><strong>${escape(tactic.id + ' ' + tactic.name)}</strong><p>${escape(tactic.steps)}</p>
            <p class="small muted">${escape(tactic.applicability)} · ${escape(tactic.source)}</p></div>`).join('')}
          </details>
          <div class="actions"><button class="button secondary" data-run-model="${escape(finding.key)}">${generated ? '重跑大模型诊断' : '用大模型解释与拟稿'}</button></div>
          ${generated ? `<div class="health-model stack">
            <div class="health-section-head"><strong>大模型诊断</strong>${badge(generated.model_id)}</div>
            <p>${escape(generated.explanation)}</p><p class="prewrap">${escape(generated.action)}</p>
            <div class="small muted">${generated.tacticOrigin === 'rule' ? '规则候选' : '模型推荐'} ${escape(generated.matchedTactics.map(tactic => tactic.id + ' ' + tactic.name).join('、'))}</div>
            <details><summary>查看引用证据 · ${generated.facts.length} 项</summary><ul>${generated.facts.map(fact => '<li>[' + escape(fact.id) + '] ' + escape(fact.label) + ' · ' + escape(fact.detail) + '</li>').join('')}</ul></details>
          </div>` : ''}
          ${draft ? `<div class="health-draft">
            <div class="health-section-head"><strong>${escape(draft.title)}</strong>${badge(draft.task_id ? '已下发' : draft.dismissed_at ? '已搁置' : '待总部确认')}</div>
            <details><summary>查看整改要求</summary><p class="prewrap">${escape(draft.description)}</p></details>
            <div class="actions">
              ${draft.task_id ? '<button class="button secondary" data-health-task="' + draft.task_id + '">查看协同任务</button>' : ''}
              ${!draft.task_id && !draft.dismissed_at && hq ? '<button class="button primary" data-review-draft="' + draft.id + '">审核并下发</button><button class="button quiet" data-dismiss-draft="' + draft.id + '">搁置草稿</button>' : ''}
            </div>
          </div>` : ''}
        </article>`;
      }).join('') : '<p class="muted">本期已录入的指标与巡检未触发异常。</p>'}</section>`;
  }

  function metricOptions(role) {
    const list = role === 'all' ? catalog.metrics : catalog.metrics.filter(metric => catalog.roles[role].metrics.includes(metric.id));
    return options(list.map(metric => ({ id: metric.id, name: metric.id + ' ' + metric.name })), '选择要录入的指标');
  }

  function addMetric(dialog, id, values) {
    const spec = catalog.metrics.find(metric => metric.id === id);
    if (!spec) return;
    const list = dialog.querySelector('#intake-metrics');
    if (list.querySelector('[data-metric-entry="' + id + '"]')) return;
    list.insertAdjacentHTML('beforeend', `<fieldset class="health-entry" data-metric-entry="${spec.id}">
      <legend>${escape(spec.name)} · ${spec.id}</legend>
      <div class="health-fields">${spec.fields.map(({key, label, unit}, index) => `<label>${escape(label)}（${escape(unit)}）
      <input type="number" min="0" max="1000000000000" step="any" data-raw="${key}" value="${escape(values?.[index] ?? '')}"></label>`).join('')}</div>
      <button type="button" class="button quiet" data-drop="metric">移除指标</button></fieldset>`);
  }

  function addInspection(dialog, data = {}) {
    const list = dialog.querySelector('#intake-inspections');
    if (list.children.length >= 20) { notify('一次体检最多录入 20 条巡检'); return; }
    list.insertAdjacentHTML('beforeend', `<fieldset class="health-entry" data-inspection-entry>
      <legend>巡检记录</legend><div class="health-fields">
        <label>检查项<input name="item-name" required maxlength="70" value="${escape(data.name ?? '')}" placeholder="例如冷藏标签与效期"></label>
        <label>关联维度<select name="item-metric" required>${metricOptions('all')}</select></label>
        <label>检查结果<select name="item-result"><option value="pass">合格</option><option value="fail">未达标</option></select></label>
        <label>证据编号<input name="item-evidence" maxlength="120" value="${escape(data.evidence ?? '')}" placeholder="巡检台账或照片编号"></label>
      </div><div class="actions">
        <label class="check"><input name="item-critical" type="checkbox" ${data.critical ? 'checked' : ''}>关键项待复核</label>
        <button type="button" class="button quiet" data-drop="inspection">移除巡检</button>
      </div></fieldset>`);
    list.lastElementChild.querySelector('[name="item-metric"]').value = data.metricId || 'O6-01';
    list.lastElementChild.querySelector('[name="item-result"]').value = data.result || 'pass';
  }

  function openIntake(retest) {
    const dialog = get('#health-dialog');
    const stores = getDashboard().stores;
    if (!stores.length) { notify('此账号尚无可录入数据的门店'); return; }
    const range = retest?.diagnosis.baseline;
    const finding = retest?.diagnosis.finding;
    const end = range ? dayAfter(range.end_day, 1 + Math.round((Date.parse(range.end_day) - Date.parse(range.start_day)) / 86_400_000)) : localDay();
    const start = range ? dayAfter(range.end_day, 1) : dayAfter(end, -6);
    dialog.innerHTML = `
      <div class="dialog-head"><h2 id="health-dialog-title">${range ? '录入整改后复测' : '录入巡检与经营数据'}</h2><button type="button" class="button quiet" data-health="close">关闭</button></div>
      <form class="form-grid" data-health-form="intake" data-submission="${crypto.randomUUID()}" data-task-id="${retest?.task.id || ''}">
        ${range ? '<p class="muted">基线：' + week(range) + ' · 本任务：' + escape(finding.title) + '。复测用同一口径，周期等长且不重叠。</p>' : ''}
        <div class="health-fields">
          <label>门店<select required name="store" ${range ? 'disabled' : ''}>${options(stores)}</select></label>
          <label>数据类型<select name="datasetKind" ${range ? 'disabled' : ''}><option value="field">现场数据</option><option value="sample">样例数据</option></select></label>
          <label>开始日期<input name="start" type="date" required value="${start}"></label>
          <label>结束日期<input name="end" type="date" required value="${end}"></label>
          <label>数据来源与口径<input name="source" required minlength="2" maxlength="100" placeholder="例如 POS 周报与晚班巡检 / 堂食 18–21 点" value="${escape(range?.source ?? '')}" ${range ? 'readonly' : ''}></label>
        </div>
        ${!range || range.dataset === 'sample' ? '<div class="actions"><button type="button" class="button secondary" data-health="' + (range ? 'sample-after' : 'sample-before') + '">' + (range ? '填入复测样例' : '填入样例数据') + '</button></div>' : ''}
        <section class="stack">
          <h3>经营指标</h3><p class="small muted">按原始量录入，系统计算指标和分数。缺项会显示缺数据。</p>
          <div class="health-fields"><label>指标视角<select data-intake-lens>${Object.entries({ ...lenses, all: '全部指标' }).map(([id, name]) => '<option value="' + id + '">' + name + '</option>').join('')}</select></label>
          <label>选择指标<select data-intake-metric>${metricOptions('manager')}</select></label></div>
          <div class="stack" id="intake-metrics"></div>
        </section>
        <section class="stack"><div class="health-section-head"><h3>巡检记录</h3><button type="button" class="button secondary" data-health="add-inspection">添加巡检</button></div><div class="stack" id="intake-inspections"></div></section>
        ${errorBox}<div class="actions"><button type="submit" class="button primary">${range ? '保存并比较' : '保存并诊断'}</button></div>
      </form>`;
    const form = dialog.querySelector('form');
    form.elements.store.value = retest?.task.store_id || stores[0].id;
    if (range) {
      form.elements.datasetKind.value = range.dataset;
      if (finding.kind === 'inspection') addInspection(dialog, { name: finding.title, metricId: finding.metricId });
      else addMetric(dialog, finding.metricId);
    }
    dialog.showModal();
  }

  function fillSample(dialog, after) {
    const form = dialog.querySelector('form');
    const metricList = dialog.querySelector('#intake-metrics');
    const inspectionList = dialog.querySelector('#intake-inspections');
    const metricIds = after ? [...metricList.children].map(entry => entry.dataset.metricEntry) : Object.keys(samples);
    const check = after && inspectionList.firstElementChild
      ? { name: inspectionList.querySelector('[name="item-name"]').value, metricId: inspectionList.querySelector('[name="item-metric"]').value }
      : null;
    const sampleCheck = { name: '冷藏标签与效期', metricId: 'O7-02', result: 'fail', critical: true, evidence: 'DEMO-CHECK-01' };
    if (!after) {
      metricList.replaceChildren();
      form.elements.datasetKind.value = 'sample';
      form.elements.source.value = '样例 POS 周报与门店巡检';
      form.elements.end.value = dayAfter(localDay(), -7);
      form.elements.start.value = dayAfter(form.elements.end.value, -6);
    }
    for (const id of metricIds) {
      const values = samples[id]?.[after ? 1 : 0];
      if (!values) continue;
      metricList.querySelector('[data-metric-entry="' + id + '"]')?.remove();
      addMetric(dialog, id, values);
    }
    if (check || !after) {
      inspectionList.replaceChildren();
      if (check) addInspection(dialog, { ...check, result: 'pass', evidence: 'DEMO-RETEST-01' });
      else {
        addInspection(dialog, sampleCheck);
        addInspection(dialog, { name: '开店工作台卫生', metricId: 'O6-01', result: 'pass', evidence: 'DEMO-CHECK-02' });
      }
    }
  }

  function openDraft(draft) {
    const dialog = get('#health-dialog');
    const finding = detail.report.snapshot.findings.find(item => item.key === draft.finding_key);
    const generated = detail.advice?.find(item => item.finding_key === draft.finding_key);
    dialog.innerHTML = `
      <div class="dialog-head"><h2 id="health-dialog-title">总部确认整改任务</h2><button type="button" class="button quiet" data-health="close">关闭</button></div>
      <div class="stack">
        <p class="small muted">接收门店：${escape(detail.report.store)} · ${datasetLabel(detail.report.dataset)}</p>
        <p class="small muted">体检依据：${escape(finding.reasons.join('；'))}</p>
        <form data-health-form="publish" data-draft-id="${draft.id}" class="form-grid">
          <label>任务标题<input name="title" required minlength="2" maxlength="100" value="${escape(draft.title)}"></label>
          ${generated ? '<p class="small muted">已载入大模型草稿 · ' + escape(generated.model_id) + '。可修改后确认。</p>' : ''}
          <label>整改要求<textarea name="description" required minlength="4" maxlength="2000" rows="7">${escape(generated?.draftDescription || draft.description)}</textarea></label>
          <label>运营分类<select name="category" required>${options(categories.map(name => ({ id: name, name })))}</select></label>
          <label>截止日期<input type="date" name="due" required value="${dayAfter(localDay(), 3)}"></label>
          ${errorBox}<div class="actions"><button class="button primary" type="submit">确认并下发到门店</button></div>
        </form>
      </div>`;
    dialog.querySelector('select').value = draft.category;
    dialog.showModal();
  }

  async function openModel(key) {
    stopModel?.();
    const dialog = get('#health-dialog');
    const reportId = detail.report.id;
    const request = ++modelRequest;
    const path = '/model/reports/' + reportId + '/' + key;
    dialog.innerHTML = `<div class="dialog-head"><h2 id="health-dialog-title">大模型诊断与拟稿</h2><button type="button" class="button quiet" data-health="close">关闭</button></div>
      <div class="stack" id="model-body"><p class="muted">正在取得当期依据与可比历史…</p></div>`;
    dialog.showModal();
    const ready = async () => {
      const basis = await api(path);
      if (!active || request !== modelRequest || !dialog.open) return;
      const area = dialog.querySelector('#model-body');
      area.innerHTML = `
        <p>将带入 ${basis.facts.length} 条证据、${basis.historical} 期可比历史，以及 ${basis.tactics.length} 个候选打法。</p>
        <p class="small muted">本机 Qwen 首次约下载 512 MB 公共权重，支持分段续传，经营数据留在浏览器内推理。</p>
        <div class="actions"><button type="button" class="button primary" data-model-provider="local">运行本机 Qwen</button>
        ${basis.cloud ? '<button type="button" class="button secondary" data-model-provider="cloud">用云端模型</button>' : ''}</div>
        ${basis.cloud ? '<p class="small muted">云端模式会将上述指标和引用内容发给已配置的模型服务。</p>' : ''}
        <p class="small muted" id="model-progress" role="status"></p>
        <details class="health-model"><summary>导入已授权模型的分析</summary>
          <p class="small muted">取用本次的问题、证据与打法提示。仅将内容交给品牌已授权的模型，再把返回的 JSON 粘贴回来。</p>
          <div class="stack model-import">
            <label>分析提示词<textarea readonly rows="5" id="external-model-prompt"></textarea></label>
            <div><button type="button" class="button secondary" id="copy-model-prompt">复制提示词</button></div>
            <label>所用模型<input id="external-model-name" maxlength="44" value="ChatGPT"></label>
            <label>模型输出 JSON<textarea id="external-model-response" rows="5" placeholder='{"explanation":"…","action":"…","tactics":["…"],"evidence":["R0"]}'></textarea></label>
            <div><button type="button" class="button primary" id="import-model-response">核对引用并保存</button></div>
            <p id="external-model-status" class="small muted" role="status"></p>
          </div>
        </details>`;
      const prompt = area.querySelector('#external-model-prompt');
      prompt.value = basis.policy + '\n' + basis.prompt +
        '\n请仅输出一段 JSON。字段 explanation 是依据与需核实的假设，action 是整改与同口径验收动作，tactics 是从上方候选选用的打法编号数组，evidence 是实际引用的证据编号数组。';
      area.querySelector('#copy-model-prompt').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(prompt.value); notify('分析提示词已复制'); }
        catch { prompt.select(); notify('请复制已选中的提示词'); }
      });
      const importer = area.querySelector('#import-model-response');
      importer.addEventListener('click', async () => {
        const feedback = area.querySelector('#external-model-status');
        importer.disabled = true;
        try {
          const raw = area.querySelector('#external-model-response').value.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, '');
          let result;
          try { result = JSON.parse(raw); }
          catch { throw new Error('请粘贴模型返回的完整 JSON'); }
          await api(path, { method: 'POST', data: {
            ...result, provider: 'external', model: area.querySelector('#external-model-name').value
          } });
          if (!active || request !== modelRequest || !dialog.open) return;
          dialog.close();
          await sync(true);
          notify('模型引用已核对，草稿已保存');
        } catch (problem) {
          if (!expired(problem)) { feedback.className = 'form-error'; feedback.textContent = problem.message; }
        } finally { importer.disabled = false; }
      });
      for (const button of area.querySelectorAll('[data-model-provider]')) {
        button.addEventListener('click', async () => {
          const progress = area.querySelector('#model-progress');
          const buttons = area.querySelectorAll('button');
          for (const item of buttons) item.disabled = true;
          try {
            let payload;
            if (button.dataset.modelProvider === 'cloud') {
              progress.textContent = '正在调用云端模型核对历史与打法…';
              await api(path, { method: 'POST', data: { provider: 'cloud' } });
            } else {
              payload = await runLocal(basis, (message) => { progress.textContent = message; });
              if (request !== modelRequest || !dialog.open) return;
              await api(path, { method: 'POST', data: payload });
            }
            if (request !== modelRequest || !dialog.open) return;
            dialog.close();
            await sync(true);
            notify('模型诊断与证据已保存，整改草稿可供总部确认');
          } catch (problem) {
            if (!expired(problem)) {
              progress.className = 'form-error';
              progress.textContent = problem.message;
            }
          } finally { for (const item of buttons) item.disabled = false; }
        });
      }
    };
    try { await ready(); }
    catch (problem) {
      if (!expired(problem) && active && request === modelRequest && dialog.querySelector('#model-body')) dialog.querySelector('#model-body').textContent = problem.message;
    }
  }

  function runLocal(basis, progress) {
    const worker = new Worker(new URL('./model-worker.js?v=1.6.3', import.meta.url), { type: 'module' });
    return new Promise((resolve, reject) => {
      let timer;
      const finish = (callback, value) => {
        clearTimeout(timer);
        worker.terminate();
        stopModel = undefined;
        callback(value);
      };
      const watch = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          finish(reject, new Error('本机模型长时间无进度，请检查模型下载网络或设备资源'));
        }, 120_000);
      };
      stopModel = () => finish(reject, new Error('已停止本机推理'));
      worker.onmessage = ({data}) => {
        if (data.type === 'progress') {
          watch();
          progress(data.text);
        }
        if (data.type === 'result') finish(resolve, data.result);
        if (data.type === 'error') finish(reject, new Error(data.text));
      };
      worker.onerror = () => finish(reject, new Error('浏览器未能启动推理运行时，请使用新版桌面浏览器'));
      watch();
      worker.postMessage({ basis, session: getSession() });
    });
  }

  function intakePayload(form) {
    const read = (parent, name) => parent.querySelector('[name="' + name + '"]').value;
    const measurements = Object.fromEntries([...form.querySelectorAll('[data-metric-entry]')].map(entry => [
      entry.dataset.metricEntry,
      Object.fromEntries([...entry.querySelectorAll('[data-raw]')].map(input => [input.dataset.raw, input.value === '' ? null : input.valueAsNumber]))
    ]));
    const inspections = [...form.querySelectorAll('[data-inspection-entry]')].map(entry => ({
      name: read(entry, 'item-name'), metricId: read(entry, 'item-metric'), result: read(entry, 'item-result'),
      evidence: read(entry, 'item-evidence'), critical: entry.querySelector('[name="item-critical"]').checked
    }));
    return {
      store: form.elements.store.value, dataset: form.elements.datasetKind.value,
      start: form.elements.start.value, end: form.elements.end.value, source: form.elements.source.value,
      task: form.dataset.taskId || undefined, submission: form.dataset.submission, measurements, inspections
    };
  }

  async function handleSubmit(event) {
    const form = event.target;
    const kind = form.getAttribute('data-health-form');
    if (!kind) return false;
    event.preventDefault();
    if (updating) return true;
    const button = form.querySelector('button[type="submit"]');
    const error = form.querySelector('.form-error');
    updating = true;
    button.disabled = true;
    error.hidden = true;
    try {
      if (kind === 'intake') {
        const payload = intakePayload(form);
        const result = await api('/health/reports', { method: 'POST', data: payload });
        selected = result.id;
        tab = 'report';
        updateTabs();
        get('[data-health-filter]').value = '';
        get('#health-dialog').close();
        await sync(true);
        notify(payload.task ? '复测记录与对比结果已同步' : '体检已保存，AI 发现与草稿已同步');
      } else {
        const task = await api('/health/drafts/' + form.dataset.draftId + '/publish', { method: 'POST', data: Object.fromEntries(new FormData(form)) });
        get('#health-dialog').close();
        notify('总部已确认下发，门店可查看');
        await onTask(task.id);
      }
    } catch (problem) {
      if (!expired(problem)) {
        error.textContent = problem.message;
        error.hidden = false;
      }
    } finally {
      updating = false;
      button.disabled = false;
    }
    return true;
  }

  function updateTabs() {
    for (const button of panel().querySelectorAll('[data-health-tab]')) button.setAttribute('aria-pressed', String(button.dataset.healthTab === tab));
  }

  async function handleClick(control) {
    if (!active || !panel().contains(control)) return;
    const dialog = get('#health-dialog');
    if (control.dataset.healthTab) {
      tab = control.dataset.healthTab;
      updateTabs();
      renderDetail();
    }
    if (control.dataset.healthSelect) {
      selected = control.dataset.healthSelect;
      await sync(true);
    }
    if (control.dataset.healthTask) await onTask(control.dataset.healthTask);
    if (control.dataset.runModel) await openModel(control.dataset.runModel);
    if (control.dataset.reviewDraft) openDraft(detail.drafts.find(draft => draft.id === control.dataset.reviewDraft));
    if (control.dataset.dismissDraft && confirm('确认搁置这份草稿？原始体检记录会保留。')) {
      await api('/health/drafts/' + control.dataset.dismissDraft + '/dismiss', { method: 'POST', data: {} });
      await sync(true);
      notify('草稿已搁置');
    }
    if (control.dataset.drop) control.closest('fieldset').remove();
    const action = control.dataset.health;
    if (action === 'new') openIntake();
    if (action === 'close') {
      stopModel?.();
      dialog.close();
    }
    if (action === 'add-inspection') addInspection(dialog);
    if (action === 'sample-before' || action === 'sample-after') fillSample(dialog, action === 'sample-after');
  }

  async function handleChange(control) {
    if (!active || !panel().contains(control)) return;
    if ('healthFilter' in control.dataset) await sync();
    if ('healthLens' in control.dataset) { lens = control.value; renderDetail(); }
    if ('intakeLens' in control.dataset) get('[data-intake-metric]').innerHTML = metricOptions(control.value);
    if ('intakeMetric' in control.dataset && control.value) {
      addMetric(get('#health-dialog'), control.value);
      control.value = '';
    }
    if (control.name === 'item-critical' && control.checked) control.closest('fieldset').querySelector('[name="item-result"]').value = 'fail';
  }

  return {
    enter: async (args) => {
      const pending = enter(args);
      panel().insertAdjacentHTML('beforeend', '<dialog class="health-dialog" id="health-dialog" aria-labelledby="health-dialog-title"></dialog>');
      await pending;
    },
    leave, sync, handleSubmit, handleClick, handleChange, taskMarkup
  };
}
