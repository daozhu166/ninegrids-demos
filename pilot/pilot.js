import { createHealthUI } from './health-ui.js?v=1.6.2';
import { createDataUI } from './data-ui.js?v=1.6';

const API = 'https://ninegrids-collaboration-pilot.elvenacorn69.chatgpt.site/api';
const SESSION_KEY = 'ninegrids-pilot-session';
const statusLabels = { assigned: '待整改', submitted: '待复核', returned: '已退回', closed: '已结案' };
const eventLabels = { assigned: '下发整改任务', submitted: '提交整改证据', returned: '复核退回', closed: '复核通过' };
const roleLabels = { hq: '品牌总部', regional: '区域督导', store: '门店店长' };
const roleCopy = {
  hq: ['运营协同总览', '为指定门店下发整改要求，并查看区域督导复核与门店整改记录。'],
  regional: ['区域督导工作台', '查看管辖区域的门店任务，依据照片和整改说明通过或退回。'],
  store: ['门店整改工作台', '查看本店任务，完成整改后提交说明和现场照片，跟进复核结果。']
};
const categories = ['食品安全与卫生', '产品与出品', '人员与培训', '顾客与服务', '库存与成本', '设备与环境', '其他运营'];
const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const invitation = new URLSearchParams(location.hash.slice(1)).get('invite');
const initialHealth = ['#health', '#ai'].includes(location.hash) ? location.hash : null;
const initialData = location.hash === '#data';
if (invitation) history.replaceState(null, '', location.pathname);
let token = sessionStorage.getItem(SESSION_KEY) || '';
let dashboard;
let view = 'tasks';
let selection = '';
let status = '';
let storeFilter = '';
let syncing;
let detailRevision;
let detailRetests;
let currentDiagnosis;
let inviteUrl = '';
let notificationTimer;
let detailRequest = 0;
let organizationRequest = 0;
const objectUrls = new Set();

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const options = (records, caption = '请选择') => '<option value="">' + escape(caption) + '</option>' + records.map(({id, name}) => '<option value="' + escape(id) + '">' + escape(name) + '</option>').join('');
const dateTime = (time) => new Date(time).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const statusTag = (value) => '<span class="status status-' + value + '">' + statusLabels[value] + '</span>';
const byId = (id) => document.getElementById(id);
const errorArea = '<p class="form-error" role="alert" hidden></p>';
const health = createHealthUI({
  api, getDashboard: () => dashboard, getSession: () => token, escape, notify, expired, options, categories,
  async onTask(id) {
    status = '';
    storeFilter = '';
    selection = id;
    switchView('tasks');
    await refreshAfterWrite();
  }
});
const dataUI = createDataUI({
  api, apiRoot: API, getDashboard: () => dashboard, escape, notify, expired, options,
  onReport(id) { switchView('health', { reportId: id, mode: 'report' }); }
});

function notify(message) {
  clearTimeout(notificationTimer);
  notice.textContent = message;
  notificationTimer = setTimeout(() => { notice.textContent = ''; }, 4700);
}

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function api(path, { method = 'GET', data, form, anonymous = false, photo = false } = {}) {
  const headers = {};
  if (!anonymous && token) headers.Authorization = 'Bearer ' + token;
  if (data) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(API + path, {
      method, headers, body: form || (data ? JSON.stringify(data) : undefined),
      cache: 'no-store', signal: AbortSignal.timeout(18_000)
    });
  } catch {
    throw new ApiError('连接暂不可用，请检查网络后重试', 0);
  }
  if (response.ok && photo) return response.blob();
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new ApiError(payload.error || '服务暂不可用，请稍后重试', response.status);
    error.details = payload.details;
    throw error;
  }
  return payload;
}

function clearPhotos() {
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls.clear();
}

function clearSession() {
  token = '';
  sessionStorage.removeItem(SESSION_KEY);
  dashboard = undefined;
  selection = '';
  view = 'tasks';
  status = '';
  storeFilter = '';
  detailRequest++;
  organizationRequest++;
  inviteUrl = '';
  health.leave({ reset: true });
  dataUI.leave();
  clearPhotos();
}

function expired(error) {
  if (error.status !== 401 || !token) return false;
  clearSession();
  renderAuth('login');
  notify(error.message);
  return true;
}

function renderAuth(mode = invitation ? 'join' : 'login') {
  const joining = mode === 'join';
  const settingUp = mode === 'setup';
  const creating = joining || settingUp;
  const title = joining ? '接受协同邀请' : settingUp ? '开通品牌工作区' : '登录运营协同';
  const description = joining ? '使用总部指定的邮箱注册，角色与管辖范围由邀请确定。' : settingUp ? '使用试用开通码创建品牌总部账号。' : '使用同一账号在其他设备登录，继续处理相同任务。';
  app.innerHTML = `
    <main class="auth">
      <section class="auth-hero">
        <a class="brand-link" href="../"><span class="mark" aria-hidden="true">▦</span> NineGrids</a>
        <div class="auth-copy">
          <p class="edition">运营九宫格 · 协同试用 V1.6</p>
          <h1>门店体检与整改</h1>
          <p>导入或自动同步 POS 日报与门店巡检。用大模型对照历史经营数据，再由总部确认整改任务。</p>
          <div class="auth-steps"><span>数据接入</span><span>大模型诊断</span><span>总部下发</span><span>门店复测</span></div>
        </div>
        <span class="edition">NineGrids 运营体系</span>
      </section>
      <section class="auth-entry">
        <div class="auth-card">
          <h2>${title}</h2><p class="muted">${description}</p>
          <form class="form-grid" data-form="${mode}">
            ${creating ? `<label>${joining ? '邀请码' : '开通码'}<input name="code" required maxlength="100" value="${escape(joining ? invitation : '')}" autocomplete="off" spellcheck="false"></label>` : ''}
            ${settingUp ? '<label>品牌名称<input name="brand" maxlength="65" required></label>' : ''}
            ${creating ? '<label>姓名<input name="name" required maxlength="50" autocomplete="name"></label>' : ''}
            <label>邮箱<input name="email" type="email" required maxlength="180" autocomplete="username"></label>
            <label>密码<input type="password" name="password" required maxlength="128" ${creating ? 'minlength="12" autocomplete="new-password" placeholder="至少 12 个字符"' : 'autocomplete="current-password"'}></label>
            ${settingUp ? '<label class="check"><input type="checkbox" name="sample" checked>创建 2 个区域、3 家样例门店</label>' : ''}
            ${errorArea}
            <button class="button primary" type="submit">${joining ? '创建账号并加入' : settingUp ? '创建总部账号' : '登录'}</button>
          </form>
          <div class="auth-switch">
            ${mode === 'login' ? '' : '<button class="text-button" data-auth="login">已有账号，登录</button>'}
            ${settingUp ? '' : '<button class="text-button" data-auth="setup">开通总部工作区</button>'}
            ${joining ? '' : '<button class="text-button" data-auth="join">使用邀请码</button>'}
          </div>
        </div>
      </section>
    </main>`;
}

function renderShell() {
  const { actor } = dashboard;
  const [heading, description] = roleCopy[actor.role];
  const scope = actor.role === 'hq' ? '全部门店' : actor.role === 'regional' ? (dashboard.stores[0]?.region || '我的区域') : (dashboard.stores[0]?.name || '我的门店');
  app.innerHTML = `
    <div class="shell">
      <aside class="nav">
        <a href="../" class="brand-link"><span class="mark" aria-hidden="true">▦</span> NineGrids</a>
        <nav aria-label="工作台导航">
          <button data-view="tasks">整改任务</button>
          <button data-view="health">AI 运营台与体检</button>
          <button data-view="data">数据接入</button>
          ${actor.role === 'hq' ? '<button data-view="organization">组织与账号</button>' : ''}
        </nav>
        <div class="role-stamp"><strong>${roleLabels[actor.role]}</strong><span>${escape(scope)}</span></div>
        <a class="return" href="../">返回演示目录</a>
      </aside>
      <main class="workspace">
        <header class="top">
          <div><strong>${escape(actor.brand)}</strong><p class="small muted">${escape(actor.name)} · ${roleLabels[actor.role]}</p></div>
          <div class="top-actions">
            <span class="live" id="sync-status">正在同步</span>
            <button class="button quiet" data-action="refresh">刷新</button>
            <button class="button secondary" data-action="logout">退出</button>
          </div>
        </header>
        <p class="sync-error" id="sync-error" hidden></p>
        <section class="intro">
          <div><div class="eyebrow">运营九宫格 · V1.6</div><h1 id="view-title">${heading}</h1><p class="muted" id="view-copy">${description}</p></div>
          ${actor.role === 'hq' ? '<button class="button primary" id="new-task" data-action="new-task">＋ 下发任务</button>' : ''}
        </section>
        <section id="tasks-view" aria-label="整改任务">
          <div class="kpis" id="status-summary"></div>
          <div class="workgrid" id="workgrid" data-detail="false">
            <section class="panel task-list">
              <header class="panel-head"><h2>任务列表</h2><span class="muted small" id="list-total"></span></header>
              <div class="filters">
                <select aria-label="按任务状态筛选" id="status-filter"><option value="">全部状态</option>${Object.entries(statusLabels).map(([value, label]) => '<option value="' + value + '">' + label + '</option>').join('')}</select>
                ${actor.role === 'store' ? '' : '<select aria-label="按门店筛选" id="store-filter"></select>'}
              </div>
              <div class="list" id="task-list"></div>
            </section>
            <section class="panel selected-panel" id="task-detail" aria-label="任务详情"></section>
          </div>
        </section>
        <section id="org-view" hidden aria-label="组织与账号"></section>
        <section id="health-view" hidden aria-label="AI 运营台与门店体检"></section>
        <section id="data-view" hidden aria-label="POS 与巡检数据接入"></section>
      </main>
      <dialog id="task-dialog" aria-labelledby="task-dialog-heading"></dialog>
    </div>`;
  if (initialData) switchView('data');
  else if (initialHealth) switchView('health', { mode: initialHealth === '#ai' ? 'findings' : 'report' });
  else switchView('tasks');
}

function setSync(isOffline = false, message = '') {
  const indicator = byId('sync-status');
  if (!indicator) return;
  indicator.dataset.offline = String(isOffline);
  indicator.textContent = isOffline ? '同步中断' : '已同步 ' + new Date(dashboard.syncedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const problem = byId('sync-error');
  problem.hidden = !message;
  problem.textContent = message;
}

function refresh({ announce = false } = {}) {
  if (syncing) return syncing;
  const session = token;
  syncing = (async () => {
    try {
      const updated = await api('/dashboard');
      if (token !== session) return;
      const previous = dashboard;
      dashboard = updated;
      if (!previous) renderShell();
      if (view === 'tasks') {
        renderTaskList();
        const latest = dashboard.tasks.find(task => task.id === selection);
        if (selection && (!latest || latest.revision !== detailRevision || latest.retests !== detailRetests)) await renderDetail();
      }
      if (view === 'health') await health.sync(announce);
      setSync();
      if (announce) notify('已同步最新任务');
    } catch (error) {
      if (token !== session || expired(error)) return;
      if (!dashboard) renderAuth('login');
      setSync(true, error.message);
      if (announce || !dashboard) notify(error.message);
      if (!dashboard) throw error;
    } finally {
      syncing = undefined;
    }
  })();
  return syncing;
}

async function refreshAfterWrite() {
  if (syncing) await syncing;
  if (token) await refresh();
}

function renderTaskList() {
  const { tasks, stores } = dashboard;
  const available = storeFilter ? tasks.filter(task => task.store_id === storeFilter) : tasks;
  const counts = { assigned: 0, submitted: 0, returned: 0, closed: 0 };
  for (const task of available) counts[task.status]++;
  const summary = byId('status-summary');
  if (!summary.childElementCount) {
    summary.innerHTML = Object.entries(statusLabels).map(([value, label]) => `
      <button class="kpi" data-status="${value}"><span>${label}</span><strong></strong></button>`).join('');
  }
  for (const button of summary.children) {
    const value = button.dataset.status;
    button.setAttribute('aria-pressed', String(status === value));
    button.lastElementChild.textContent = counts[value];
  }
  const storeSelect = byId('store-filter');
  if (storeSelect) {
    const markup = options(stores, '全部门店');
    if (storeSelect.dataset.options !== markup) {
      storeSelect.innerHTML = markup;
      storeSelect.dataset.options = markup;
    }
    storeSelect.value = storeFilter;
  }
  byId('status-filter').value = status;
  const filtered = status ? available.filter(task => task.status === status) : available;
  byId('list-total').textContent = filtered.length + ' 项';
  const markup = filtered.length ? filtered.map(task => `
    <button class="task-row" data-task="${task.id}" aria-pressed="${task.id === selection}">
      <strong>${escape(task.title)}</strong>
      <span class="row-meta">${statusTag(task.status)} <span>${escape(task.store)}</span><span>截止 ${escape(task.due)}</span></span>
    </button>`).join('') : '<div class="blank"><strong>暂无任务</strong><p class="small">新的整改任务会在这里显示。</p></div>';
  const list = byId('task-list');
  if (list.dataset.markup !== markup) {
    list.innerHTML = markup;
    list.dataset.markup = markup;
  }
}

function taskAction(task) {
  const role = dashboard.actor.role;
  if (role === 'store' && ['assigned', 'returned'].includes(task.status)) return `
    <section class="action-panel"><h3>${task.status === 'returned' ? '补充整改证据' : '提交整改证据'}</h3>
      <form data-form="submit" data-task="${task.id}" class="form-grid">
        <input type="hidden" name="revision" value="${task.revision}">
        <label>整改说明<textarea name="note" required rows="3" minlength="2" maxlength="1500" placeholder="说明做了哪些整改，并记录检查结果。"></textarea></label>
        <label>现场照片<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required></label>
        <p class="muted small">支持 JPG、PNG、WebP。大图会在发送前自动压缩。</p>
        ${errorArea}<div class="actions"><button class="button primary" type="submit">提交督导复核</button></div>
      </form></section>`;
  if (role === 'regional' && task.status === 'submitted') return `
    <section class="action-panel"><h3>区域督导复核</h3>
      <form data-form="review" data-task="${task.id}" class="form-grid">
        <input type="hidden" name="revision" value="${task.revision}">
        <label>复核意见<textarea name="note" rows="3" maxlength="1500" placeholder="退回时填写需要补充的内容。"></textarea></label>
        ${errorArea}<div class="actions"><button class="button primary" type="submit" value="approve">通过并结案</button>
        <button class="button warning" type="submit" value="return">退回门店</button></div>
      </form></section>`;
  return '';
}

async function renderDetail() {
  const panel = byId('task-detail');
  const taskId = selection;
  const requestId = ++detailRequest;
  if (!panel) return;
  clearPhotos();
  byId('workgrid').dataset.detail = String(Boolean(taskId));
  if (!taskId) {
    detailRevision = undefined;
    detailRetests = undefined;
    currentDiagnosis = undefined;
    panel.innerHTML = '<div class="blank"><strong>请选择一项任务</strong><p class="small">查看整改要求、证据和复核记录。</p></div>';
    return;
  }
  panel.setAttribute('aria-busy', 'true');
  if (!panel.dataset.task || panel.dataset.task !== taskId) panel.innerHTML = '<div class="blank">正在获取任务详情…</div>';
  try {
    const { task, events, diagnosis } = await api('/tasks/' + taskId);
    if (requestId !== detailRequest || taskId !== selection) return;
    const draft = panel.dataset.task === taskId ? panel.querySelector('textarea')?.value : '';
    detailRevision = task.revision;
    detailRetests = diagnosis?.retests.length ?? 0;
    currentDiagnosis = diagnosis ? { task, diagnosis } : undefined;
    panel.dataset.task = taskId;
    panel.innerHTML = `
      <header class="panel-head"><div><button class="button quiet detail-back" data-action="back">返回任务列表</button><h2>${escape(task.title)}</h2></div>${statusTag(task.status)}</header>
      <div class="panel-content stack">
        <div class="detail-meta"><span>${escape(task.region)} · ${escape(task.store)}</span><span>${escape(task.category)}</span><span>截止 ${escape(task.due)}</span></div>
        <div><h3>整改要求</h3><p class="description">${escape(task.description)}</p></div>
        ${health.taskMarkup(task, diagnosis)}
        ${taskAction(task)}
        <div class="stack"><h3>整改与复核记录</h3><ol class="history">${events.map(event => `
          <li class="event">
            <h3>${eventLabels[event.status]}</h3>
            <div class="event-top"><span>${escape(event.actor)}</span><time datetime="${new Date(event.at).toISOString()}">${dateTime(event.at)}</time></div>
            ${event.note ? '<p class="prewrap">' + escape(event.note) + '</p>' : ''}
            ${event.media_type ? '<div><button class="button secondary" data-photo="' + event.id + '" data-task-id="' + task.id + '">查看现场照片</button></div>' : ''}
          </li>`).join('')}</ol></div>
      </div>`;
    const newNote = panel.querySelector('textarea');
    if (draft && newNote) newNote.value = draft;
  } catch (error) {
    if (requestId !== detailRequest || expired(error)) return;
    if (error.status === 404) {
      selection = '';
      renderTaskList();
      await renderDetail();
    } else {
      panel.innerHTML = '<div class="blank"><p>' + escape(error.message) + '</p><button class="button secondary" data-action="reload-detail">重试</button></div>';
    }
  } finally {
    if (requestId === detailRequest) panel.removeAttribute('aria-busy');
  }
}

function switchView(next, healthArgs) {
  if (next !== 'health') health.leave();
  if (next !== 'data') dataUI.leave();
  view = next;
  for (const button of app.querySelectorAll('[data-view]')) {
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  const tasks = next === 'tasks';
  byId('tasks-view').hidden = !tasks;
  byId('org-view').hidden = next !== 'organization';
  byId('health-view').hidden = next !== 'health';
  byId('data-view').hidden = next !== 'data';
  if (byId('new-task')) byId('new-task').hidden = !tasks;
  const [title, description] = roleCopy[dashboard.actor.role];
  const descriptions = {
    tasks: [title, description],
    organization: ['组织与账号', '设置区域与门店，邀请指定邮箱加入，控制账号能查看的范围。'],
    health: ['AI 运营台与门店体检', '从巡检和经营数据发现问题，用模型核对历史证据、匹配打法并拟稿。'],
    data: ['POS 与巡检数据接入', '导入文件或接收外部推送，查看来源回执，并生成门店体检。']
  };
  byId('view-title').textContent = descriptions[next][0];
  byId('view-copy').textContent = descriptions[next][1];
  if (tasks) {
    renderTaskList();
    renderDetail();
  } else if (next === 'organization') {
    renderOrganization();
  } else if (next === 'data') {
    dataUI.enter(healthArgs);
  } else {
    health.enter(healthArgs);
  }
}

async function renderOrganization() {
  const requestId = ++organizationRequest;
  const section = byId('org-view');
  const { regions, stores } = dashboard;
  section.innerHTML = `
    <div class="org-grid">
      <section class="panel">
        <header class="panel-head"><h2>区域与门店</h2></header>
        <div class="panel-content stack">
          <div>${regions.length ? regions.map(region => `<div class="org-card"><strong>${escape(region.name)}</strong><span class="small muted">${escape(stores.filter(store => store.region_id === region.id).map(store => store.name).join('、') || '尚无门店')}</span></div>`).join('') : '<p class="muted">先建立区域，再添加门店。</p>'}</div>
          <form class="form-grid" data-form="regions"><label>新增区域<input required name="name" maxlength="65" placeholder="例如新加坡中区"></label>${errorArea}<div><button type="submit" class="button secondary">添加区域</button></div></form>
          <form class="form-grid" data-form="stores"><label>门店所在区域<select required name="region">${options(regions)}</select></label><label>新增门店<input required name="name" maxlength="65" placeholder="例如滨海广场店"></label>${errorArea}<div><button type="submit" class="button secondary" ${regions.length ? '' : 'disabled'}>添加门店</button></div></form>
        </div>
      </section>
      <div class="stack">
        <section class="panel">
          <header class="panel-head"><h2>邀请督导或店长</h2></header>
          <div class="panel-content stack">
            <form class="form-grid" data-form="invites">
              <label>收件人邮箱<input required type="email" name="email" maxlength="180"></label>
              <label>角色<select name="role"><option value="regional">区域督导</option><option value="store">门店店长</option></select></label>
              <label>管辖范围<select required name="scope">${options(regions, '请选择区域')}</select></label>
              ${errorArea}<div><button type="submit" class="button primary">生成邀请链接</button></div>
            </form>
            <div class="invite-result" id="invite-result" hidden>
              <strong>邀请已生成 · 3 天内有效</strong><p class="small muted">请仅将链接交给指定邮箱的受邀同事。链接可使用一次。</p>
              <input id="invite-link" readonly aria-label="邀请链接"><div><button data-action="copy-invite" class="button secondary">复制邀请链接</button></div>
            </div>
          </div>
        </section>
        <section class="panel"><header class="panel-head"><h2>已开通的账号</h2></header>
          <div class="panel-content" id="account-list"><p class="muted">正在获取账号…</p></div>
        </section>
      </div>
    </div>`;
  setInviteLink();
  try {
    const { records } = await api('/accounts');
    if (requestId !== organizationRequest || view !== 'organization') return;
    byId('account-list').innerHTML = records.map(account => `
      <div class="org-card"><strong>${escape(account.name)} · ${roleLabels[account.role]}</strong><span class="small muted">${escape(account.email)} · ${escape(account.scope_name || '全品牌')} · ${account.active ? '有效' : '已停用'}</span>
      ${account.active && account.role !== 'hq' ? '<div><button class="button warning" data-disable="' + account.id + '">停用账号</button></div>' : ''}</div>`).join('');
  } catch (error) {
    if (requestId === organizationRequest && !expired(error)) byId('account-list').textContent = error.message;
  }
}

function setInviteLink() {
  if (inviteUrl && byId('invite-result')) {
    byId('invite-result').hidden = false;
    byId('invite-link').value = inviteUrl;
  }
}

function newTask() {
  if (!dashboard.stores.length) {
    switchView('organization');
    notify('创建门店后即可下发任务');
    return;
  }
  const dialog = byId('task-dialog');
  dialog.innerHTML = `
    <div class="dialog-head"><h2 id="task-dialog-heading">下发整改任务</h2><button type="button" class="button quiet" data-action="close-dialog">关闭</button></div>
    <form class="form-grid" data-form="tasks">
      <label>接收门店<select name="store" required>${options(dashboard.stores.map(store => ({ id: store.id, name: store.region + ' · ' + store.name })))}</select></label>
      <label>运营分类<select name="category" required>${options(categories.map(name => ({ id: name, name })))}</select></label>
      <label>任务标题<input name="title" required minlength="2" maxlength="100" placeholder="例如补齐冷藏柜巡检照片"></label>
      <label>整改要求<textarea name="description" required rows="4" minlength="4" maxlength="2000" placeholder="说明需要完成的动作、验收标准和现场取证要求。"></textarea></label>
      <label>截止日期<input name="due" type="date" required></label>
      ${errorArea}<div class="actions"><button class="button primary" type="submit">下发到门店</button></div>
    </form>`;
  dialog.showModal();
}

async function compressPhoto(file) {
  const cap = 750 * 1024;
  if (file.size <= cap) return file;
  const canvas = document.createElement('canvas');
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('无法读取这张图片，请选择 JPG、PNG 或 WebP');
  }
  try {
    const ctx = canvas.getContext('2d', { alpha: false });
    for (const maxEdge of [1500, 1150, 850, 620]) {
      const ratio = Math.min(1, maxEdge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .8));
      if (blob && blob.size <= cap) return new File([blob], 'evidence.jpg', { type: 'image/jpeg' });
    }
  } finally {
    image.close();
  }
  throw new Error('照片无法压缩到 750 KB，请选择较小的图片');
}

app.addEventListener('submit', async event => {
  const form = event.target;
  if (form.hasAttribute('data-feed-form')) {
    await dataUI.submit(event);
    return;
  }
  if (form.hasAttribute('data-health-form')) {
    await health.handleSubmit(event);
    return;
  }
  if (!form.dataset.form) return;
  event.preventDefault();
  if (form.dataset.saving) return;
  form.dataset.saving = 'true';
  const kind = form.dataset.form;
  const fields = new FormData(form);
  const body = Object.fromEntries(fields);
  const errorBox = form.querySelector('.form-error');
  const buttons = [...form.querySelectorAll('button[type="submit"]')];
  for (const button of buttons) button.disabled = true;
  errorBox.hidden = true;
  try {
    if (['login', 'join', 'setup'].includes(kind)) {
      if (kind === 'setup') body.sample = fields.has('sample');
      const result = await api('/' + kind, { method: 'POST', data: body, anonymous: true });
      token = result.token;
      sessionStorage.setItem(SESSION_KEY, token);
      await refresh();
      return;
    }
    if (kind === 'submit') {
      const file = fields.get('photo');
      if (!file?.size) throw new Error('请选择一张现场照片');
      fields.set('photo', await compressPhoto(file));
      await api('/tasks/' + form.dataset.task + '/submit', { method: 'POST', form: fields });
      notify('整改证据已提交');
    } else if (kind === 'review') {
      const action = event.submitter.value;
      if (action === 'return' && body.note.trim().length < 2) throw new Error('请填写退回原因');
      await api('/tasks/' + form.dataset.task + '/' + action, { method: 'POST', data: { revision: Number(body.revision), note: body.note } });
      notify(action === 'return' ? '任务已退回门店' : '复核通过，任务已结案');
    } else {
      const result = await api('/' + kind, { method: 'POST', data: body });
      if (kind === 'tasks') {
        byId('task-dialog').close();
        status = '';
        storeFilter = '';
        selection = result.id;
        notify('任务已下发，门店可查看');
      } else if (kind === 'invites') {
        inviteUrl = new URL(location.pathname + '#invite=' + result.code, location.origin).href;
        setInviteLink();
        return;
      } else {
        notify(kind === 'regions' ? '区域已添加' : '门店已添加');
      }
    }
    await refreshAfterWrite();
    if (kind === 'regions' || kind === 'stores') renderOrganization();
  } catch (error) {
    if (expired(error)) return;
    if (error.status === 409 && ['submit', 'review'].includes(kind)) {
      notify(error.message);
      await refresh();
    }
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    delete form.dataset.saving;
    for (const button of buttons) button.disabled = false;
  }
});

app.addEventListener('change', async event => {
  const control = event.target;
  if (view === 'data') {
    try { await dataUI.change(control); } catch (error) { if (!expired(error)) notify(error.message); }
    return;
  }
  if (view === 'health') {
    try { await health.handleChange(control); } catch (error) { if (!expired(error)) notify(error.message); }
    return;
  }
  if (control.id === 'status-filter') {
    status = control.value;
    renderTaskList();
  }
  if (control.id === 'store-filter') {
    storeFilter = control.value;
    renderTaskList();
  }
  if (control.name === 'role' && control.form?.dataset.form === 'invites') {
    const regional = control.value === 'regional';
    control.form.elements.scope.innerHTML = options(regional ? dashboard.regions : dashboard.stores, regional ? '请选择区域' : '请选择门店');
  }
});

app.addEventListener('click', async event => {
  const control = event.target.closest('button');
  if (!control) return;
  const action = control.dataset.action;
  try {
    if (view === 'health') await health.handleClick(control);
    if (view === 'data') await dataUI.click(control);
    if (control.dataset.healthReport) switchView('health', { reportId: control.dataset.healthReport, mode: 'report' });
    if (control.dataset.retest && currentDiagnosis?.task.id === control.dataset.retest) {
      if (currentDiagnosis.diagnosis.baseline.feeds?.length) switchView('data', { retest: currentDiagnosis });
      else switchView('health', { reportId: currentDiagnosis.diagnosis.baseline.id, retest: currentDiagnosis, mode: 'report' });
    }
    if (control.dataset.auth) renderAuth(control.dataset.auth);
    if (control.dataset.view) switchView(control.dataset.view);
    if (control.dataset.status) {
      status = status === control.dataset.status ? '' : control.dataset.status;
      renderTaskList();
    }
    if (control.dataset.task && control.classList.contains('task-row')) {
      selection = control.dataset.task;
      renderTaskList();
      await renderDetail();
    }
    if (action === 'back') {
      selection = '';
      renderTaskList();
      await renderDetail();
    }
    if (action === 'refresh') {
      await refresh({ announce: true });
      if (view === 'organization') await renderOrganization();
    }
    if (action === 'reload-detail') await renderDetail();
    if (action === 'new-task') newTask();
    if (action === 'close-dialog') byId('task-dialog').close();
    if (action === 'logout') {
      try { await api('/logout', { method: 'POST' }); }
      catch (error) { if (error.status !== 401) notify('本机已退出，服务器会话将在有效期结束时失效'); }
      clearSession();
      renderAuth('login');
    }
    if (action === 'copy-invite') {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        notify('邀请链接已复制');
      } catch {
        byId('invite-link').select();
        notify('请手动复制已选中的链接');
      }
    }
    if (control.dataset.photo) {
      control.disabled = true;
      try {
        const blob = await api('/tasks/' + control.dataset.taskId + '/media/' + control.dataset.photo, { photo: true });
        if (!control.isConnected) return;
        const img = document.createElement('img');
        img.src = URL.createObjectURL(blob);
        objectUrls.add(img.src);
        img.alt = '门店上传的现场整改证据';
        control.replaceWith(img);
      } finally {
        control.disabled = false;
      }
    }
    if (control.dataset.disable && confirm('停用后，此账号将立即失去任务与照片访问权限。确定停用吗？')) {
      await api('/accounts/' + control.dataset.disable + '/disable', { method: 'POST', data: {} });
      notify('账号已停用');
      await renderOrganization();
    }
  } catch (error) {
    if (!expired(error)) notify(error.message);
  }
});

setInterval(() => {
  if (token && !document.hidden) refresh().catch(() => {});
}, 6000);
document.addEventListener('visibilitychange', () => {
  if (token && !document.hidden) refresh().catch(() => {});
});
if (token) refresh().catch(() => {});
else renderAuth();
