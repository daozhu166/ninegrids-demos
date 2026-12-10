import { csvExamples, feedLimit, parseFeedCsv, validateFeedRows } from './feed-schema.mjs';

const kindLabel = { pos: 'POS 日报', inspection: '门店巡检' };
const kindName = (value) => value === 'sample' ? '演练' : '正式';
const day = () => new Intl.DateTimeFormat('sv-SE').format(new Date());
const offset = (date, delta) => new Date(Date.parse(date) + delta * 86_400_000).toISOString().slice(0, 10);
const datasetLabel = (source) => `${kindLabel[source.kind]} · ${source.name} · ${kindName(source.dataset)}`;

export function createDataUI({ api, apiRoot, getDashboard, escape, notify, expired, options, onReport }) {
  let sources = [], metrics = [], selected = '', context, preview, tokenResult, active = false;
  const panel = () => document.querySelector('#data-view');
  const get = (selector) => panel()?.querySelector(selector);
  const error = '<p class="form-error" role="alert" hidden></p>';
  const source = () => sources.find(item => item.id === selected);
  const storeOption = (name, stores) => '<select name="' + name + '" required>' + options(stores) + '</select>';
  const stamp = (time) => time ? new Date(time).toLocaleString('zh-CN', { hour12: false }) : '待接收';
  const hq = () => getDashboard().actor.role === 'hq';

  function settings() {
    const stores = getDashboard().stores;
    return `
      <section class="panel"><header class="panel-head"><h2>生成门店体检</h2></header>
        <div class="panel-content stack">
          ${context ? '<p class="small muted">为本任务录入复测。数据源沿用基线，营业周期等长且不重叠。</p>' : '<p class="small muted">选择同店的数据源。POS 日报须覆盖周期内每一天，可与巡检同步生成。</p>'}
          <form data-feed-form="report" class="form-grid">
            <label>门店${storeOption('store', stores)}</label>
            <div class="health-fields">
              <label>开始日<input type="date" name="start" required></label>
              <label>结束日<input type="date" name="end" required></label>
            </div>
            <label>POS 日报<select name="pos"></select></label>
            <label>巡检记录<select name="inspection"></select></label>
            ${error}<div><button class="button primary" type="submit">${context ? '从同步数据生成复测' : '从同步数据生成体检'}</button></div>
          </form>
        </div>
      </section>
      ${hq() && !context ? `<section class="panel"><header class="panel-head"><h2>新建数据源</h2></header>
        <div class="panel-content"><form data-feed-form="create" class="form-grid">
          <label>所属门店${storeOption('store', stores)}</label>
          <label>来源名称<input name="name" required maxlength="50" placeholder="例如收银日结、总部巡检"></label>
          <div class="health-fields"><label>类型<select name="kind"><option value="pos">POS 日报</option><option value="inspection">门店巡检</option></select></label>
          <label>数据用途<select name="dataset"><option value="field">正式</option><option value="sample">演练</option></select></label></div>
          <label data-feed-currency>币种<input name="currency" maxlength="3" minlength="3" placeholder="SGD、USD、CNY" required></label>
          ${error}<div><button class="button primary" type="submit">保存数据源</button></div>
        </form></div></section>` : ''}`;
  }

  async function enter({ retest } = {}) {
    active = true;
    context = retest;
    tokenResult = preview = null;
    panel().innerHTML = '<div class="panel panel-content">正在加载数据源…</div>';
    try {
      const result = await api('/data/connections');
      if (!active) return;
      sources = result.connections;
      metrics = result.metrics;
      if (!sources.some(item => item.id === selected)) selected = sources[0]?.id || '';
      render();
    } catch (problem) { if (active && !expired(problem)) panel().textContent = problem.message; }
  }

  function leave() {
    active = false;
    tokenResult = preview = context = null;
  }

  function render() {
    panel().innerHTML = `
      <div class="health-work">
        <div class="stack">${settings()}</div>
        <section class="panel">
          <header class="panel-head"><h2>数据源台账</h2><button class="button secondary" data-feed="reload">刷新回执</button></header>
          <div class="panel-content stack">
            ${sources.length ? `<label>选择数据源<select data-feed-source>${options(sources.map(item => ({ id: item.id, name: item.store + ' · ' + datasetLabel(item) })))}</select></label>
            <div class="stack" id="feed-source-detail"></div>`
            : '<p class="muted">暂无数据源。总部可为指定门店建立正式或演练数据源。</p>'}
          </div>
        </section>
      </div>`;
    const report = get('[data-feed-form="report"]');
    const anchor = context?.diagnosis.baseline;
    const range = anchor ? Math.round((Date.parse(anchor.end_day) - Date.parse(anchor.start_day)) / 86_400_000) + 1 : 7;
    const end = anchor ? offset(anchor.end_day, range) : offset(day(), -1);
    report.elements.start.value = offset(end, 1 - range);
    report.elements.end.value = end;
    report.elements.store.value = context?.task.store_id || source()?.store_id || getDashboard().stores[0]?.id || '';
    report.elements.store.disabled = Boolean(context);
    setReportSources(report);
    if (source()) {
      get('[data-feed-source]').value = selected;
      renderSource();
    }
  }

  function setReportSources(form) {
    const feeds = context?.diagnosis.baseline.feeds;
    for (const type of ['pos', 'inspection']) {
      const choice = form.elements[type];
      choice.innerHTML = options(sources.filter(item => item.kind === type && item.store_id === form.elements.store.value)
        .map(item => ({ id: item.id, name: datasetLabel(item) + (item.currency ? ' · ' + item.currency : '') })), '暂不纳入');
      if (feeds) choice.value = feeds.find(feed => feed.kind === type)?.id || '';
      else if (source()?.kind === type && source()?.store_id === form.elements.store.value) choice.value = selected;
      choice.disabled = Boolean(feeds);
    }
  }

  async function renderSource() {
    const item = source();
    if (!item) return;
    get('#feed-source-detail').innerHTML = `
      <div class="feed-summary">
        <div><span>已接收记录</span><strong>${item.rows}</strong></div>
        <div><span>最近营业日</span><strong>${escape(item.latest_day || '待接收')}</strong></div>
        <div><span>最近接收</span><strong>${escape(stamp(item.latest_at))}</strong></div>
        <div><span>自动推送</span><strong>${item.active ? '已启用' : '未启用'}</strong></div>
      </div>
      <section class="stack">
        <div class="health-section-head"><h3>CSV 批量导入</h3><button class="text-button" data-feed="template">下载 CSV 模板</button></div>
        <label>选择 UTF-8 CSV<input type="file" data-feed-file accept=".csv,text/csv"></label>
        <p class="small muted">先校验，再分批写入。记录编号或营业日相同，只接受更新版本。最多预览 5000 行。</p>
        ${item.dataset === 'sample' ? '<div><button class="button secondary" data-feed="sample">预览七天样例</button></div>' : ''}
        <div id="feed-preview" aria-live="polite"></div>
      </section>
      ${hq() ? `<section class="stack">
        <div class="health-section-head"><h3>自动推送凭据</h3><button class="button secondary" data-feed="enable">${item.active ? '更换凭据' : '启用推送'}</button></div>
        <p class="small muted">凭据只写入当前门店的数据源。可从 POS 导出程序或巡检系统自动发送数据。</p>
        ${item.active ? '<div><button class="button quiet" data-feed="revoke">停用推送</button></div>' : ''}
        <div id="feed-token"></div>
      </section>` : ''}
      <section class="stack"><h3>最近同步回执</h3><div id="feed-batches" class="small muted">正在读取回执…</div></section>`;
    renderPreview();
    showToken();
    try {
      const { batches } = await api('/data/connections/' + item.id + '/batches');
      if (!active || selected !== item.id || !get('#feed-batches')) return;
      get('#feed-batches').innerHTML = batches.length ? `<div class="health-table-scroll"><table class="health-table">
        <thead><tr><th>接收时间</th><th>方式</th><th>收到</th><th>写入</th></tr></thead><tbody>
        ${batches.map(batch => '<tr><td>' + escape(stamp(batch.received_at)) + '</td><td>' + (batch.mode === 'push' ? '自动推送' : '批量上传') + '</td><td>' + batch.count + '</td><td>' + batch.changed + '</td></tr>').join('')}
        </tbody></table></div>` : '暂无回执';
    } catch (problem) { if (active && selected === item.id && !expired(problem)) get('#feed-batches').textContent = problem.message; }
  }

  function showToken() {
    if (!tokenResult || tokenResult.id !== selected || !get('#feed-token')) return;
    get('#feed-token').innerHTML = `
      <div class="invite-result">
        <strong>凭据仅在此次显示</strong>
        <label>推送地址<input readonly value="${escape(apiRoot + '/data/push')}"></label>
        <label>Bearer 凭据<input id="feed-secret" readonly value="${escape(tokenResult.token)}"></label>
        <a href="../pilot-server/README.md" target="_blank" rel="noopener">查看同步格式和导出端工具</a>
      </div>`;
  }

  function renderPreview() {
    if (!get('#feed-preview') || !preview) return;
    get('#feed-preview').innerHTML = `
      <div class="health-feed-preview stack">
        <strong>${escape(preview.name)} · ${preview.rows.length} 行</strong>
        ${preview.errors.length ? '<ul class="form-error">' + preview.errors.slice(0, 15).map(entry => '<li>' + escape(entry.message) + '</li>').join('') + '</ul>' :
          '<p class="small muted">校验通过。写入此数据源后，可按营业周期生成体检。</p><div><button class="button primary" data-feed="upload">确认导入</button></div>'}
      </div>`;
  }

  function validate(rows, name) {
    const item = source();
    const keys = new Set();
    const errors = [];
    const batches = [];
    for (let index = 0; index < rows.length; index += feedLimit) {
      const chunk = rows.slice(index, index + feedLimit);
      const result = validateFeedRows(item.kind, chunk, item.currency, metrics);
      errors.push(...result.errors.map(entry => ({ message: '第 ' + (entry.row + index) + ' 行：' + entry.message })));
      for (const { key } of result.valid) {
        if (keys.has(key)) errors.push({ message: '文件中记录编号或营业日重复：' + key });
        keys.add(key);
      }
      batches.push({ batch: crypto.randomUUID(), rows: chunk });
    }
    preview = { rows, name, errors, batches, connection: item.id };
    renderPreview();
  }

  function sampleRows(item) {
    const start = offset(day(), -7);
    return Array.from({ length: 7 }, (_, index) => {
      const date = offset(start, index);
      return item.kind === 'pos'
        ? { date, currency: item.currency, net_sales: 1250 + 90 * index, orders: 75 + index, error_orders: 4, food_cost: 390 + 35 * index, labor_cost: 430 + 32 * index, actual_hours: 20 }
        : { id: 'DEMO-' + date, date, metric: 'O7-02', name: '冷藏标签与效期', result: index < 2 ? 'fail' : 'pass', critical: index === 0, evidence: 'DEMO-CHECK-' + (index + 1) };
    });
  }

  async function click(button) {
    const action = button.dataset.feed;
    if (!active || !action) return;
    const item = source();
    if (action === 'reload') { await enter({ retest: context }); return; }
    if (action === 'sample') { validate(sampleRows(item), '七天样例'); return; }
    if (action === 'template') {
      const url = URL.createObjectURL(new Blob(['\uFEFF' + csvExamples[item.kind]], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'ninegrids-' + item.kind + '.csv';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    button.disabled = true;
    try {
      if (action === 'enable' || action === 'revoke') {
        const result = await api('/data/connections/' + item.id + '/' + action, { method: 'POST', data: {} });
        item.active = result.token ? 1 : 0;
        tokenResult = result.token ? { id: item.id, token: result.token } : null;
        await renderSource();
      }
      if (action === 'upload' && preview?.connection === item.id && !preview.errors.length) {
        let received = 0, changed = 0;
        for (const body of preview.batches) {
          const response = await api('/data/connections/' + item.id + '/upload', { method: 'POST', data: body });
          received += response.count;
          changed += response.changed;
        }
        notify('收到 ' + received + ' 行，写入新记录或新版本 ' + changed + ' 行');
        const result = await api('/data/connections');
        sources = result.connections;
        preview = null;
        await renderSource();
      }
    } catch (problem) {
      if (!expired(problem)) {
        const details = (problem.details || []).slice(0, 5).map(item => '第 ' + item.row + ' 行 ' + item.message);
        notify([problem.message, ...details].join('；'));
      }
    } finally { button.disabled = false; }
  }

  async function change(control) {
    if (!active || !panel().contains(control)) return;
    if ('feedSource' in control.dataset) {
      selected = control.value;
      preview = tokenResult = null;
      await renderSource();
    }
    if ('feedFile' in control.dataset && control.files[0]) {
      const file = control.files[0];
      preview = null;
      get('#feed-preview').textContent = '';
      try {
        if (file.size > 2_000_000) throw new Error('CSV 最大 2 MB，请拆分文件');
        validate(parseFeedCsv(await file.text(), source().kind), file.name);
      } catch (problem) {
        get('#feed-preview').innerHTML = '<p class="form-error" role="alert">' + escape(problem.message) + '</p>';
      }
    }
    const form = control.form;
    const kind = form?.getAttribute('data-feed-form');
    if (kind === 'report' && control.name === 'store') setReportSources(form);
    if (kind === 'create' && control.name === 'kind') {
      const isPos = control.value === 'pos';
      form.querySelector('[data-feed-currency]').hidden = !isPos;
      form.elements.currency.required = isPos;
    }
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('[type="submit"]');
    if (button.disabled) return;
    const target = form.getAttribute('data-feed-form');
    const feedback = form.querySelector('.form-error');
    feedback.hidden = true;
    button.disabled = true;
    try {
      if (target === 'create') {
        const { id } = await api('/data/connections', { method: 'POST', data: Object.fromEntries(new FormData(form)) });
        selected = id;
        await enter();
        notify('数据源已建立');
      } else {
        const data = Object.fromEntries(['store', 'start', 'end', 'pos', 'inspection'].map(key => [key, form.elements[key].value]));
        const { id } = await api('/data/report', { method: 'POST', data: { ...data, task: context?.task.id, submission: (form.id || (form.id = crypto.randomUUID())) } });
        await onReport(id);
        notify('同步数据已生成体检与来源回执');
      }
    } catch (problem) {
      if (!expired(problem)) { feedback.textContent = problem.message; feedback.hidden = false; }
    } finally { button.disabled = false; }
  }

  return { enter, leave, click, change, submit };
}
