
'use strict';

const engine = window.NGMetrics;
const content = window.NGContent;
const source = window.nineCatalog.ops;
const app = document.querySelector('#app');
const sheet = document.querySelector('#sheet');
const announcer = document.querySelector('#toast');
const storageKey = 'ninegrids-pages-store-v1.3';
const latestPeriod = engine.periods[0].id;
const zones = Object.fromEntries(content.zones.map(x=>[x.id,x]));
const lessons = Object.fromEntries(content.training.map(x=>[x.id,x]));
const aiOptions = Object.fromEntries(content.intents.map(x=>[x.id,x]));
const paths = [
  ['home','grid','工作台'],['report','activity','经营体检'],['work','checklist','任务'],
  ['ai','spark','AI 运营台'],['learn','book','学习'],['peers','trophy','门店对标'],
  ['community','message','社区'],['inbox','bell','通知']
];
const labels = Object.fromEntries(paths.map(([id,,name])=>[id,name]));
const marks = {
  grid:'▦',activity:'◉',checklist:'☑',spark:'✧',book:'▤',trophy:'◇',message:'◌',bell:'◔',
  search:'⌕',calendar:'▣',users:'♧',shield:'⬡',box:'□',timer:'◷',bowl:'≈',
  chart:'▥',tool:'⊹',truck:'▱',target:'⊙',files:'≡'
};
const base = {
  store:'market',role:'manager',period:latestPeriod,overrides:{},
  tasks:structuredClone(content.tasks),notices:{},lessons:{},
  liked:{},bookmarks:{},posts:structuredClone(content.posts)
};
const ui = {view:'home',report:'all',work:'open',feed:'全部',expanded:false,query:'',ai:null,ranking:'score'};
let state=structuredClone(base), flashTimer;
try {
  state = {...state,...JSON.parse(localStorage.getItem(storageKey)||'{}')};
} catch {}
if (!engine.stores[state.store]) state.store=base.store;
if (!engine.roles[state.role]) state.role=base.role;
if (!engine.periods.some(x=>x.id===state.period)) state.period=base.period;
const startingView=location.hash.slice(1);
if (labels[startingView]) ui.view=startingView;
const escape = value=>String(value??'').replace(/[&<>"']/g, symbol=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[symbol]));
const ico = name=>'<span class="icon" aria-hidden="true">'+(marks[name]||'·')+'</span>';
const pictogram = (icon,tone='')=>'<span class="tile-icon '+tone+'">'+ico(icon)+'</span>';
const imageClass = image=>['ramen','store','kitchen','crew'].includes(image)?image:'crew';
const stamp = (text,tone='')=>'<span class="chip '+tone+'">'+escape(text)+'</span>';
const b = (text,action,value='',tone='',attributes='')=>'<button type="button" class="btn '+tone+'" data-action="'+escape(action)+'" data-value="'+escape(value)+'" '+attributes+'>'+escape(text)+'</button>';
const area = (label,name,value='',required=true)=>'<div class="field"><label for="field-'+escape(name)+'">'+escape(label)+'</label><textarea id="field-'+escape(name)+'" name="'+escape(name)+'" maxlength="1400" '+(required?'required':'')+'>'+escape(value)+'</textarea></div>';
const field = (label,name,value='',kind='text',attributes='required')=>'<div class="field"><label for="field-'+escape(name)+'">'+escape(label)+'</label><input id="field-'+escape(name)+'" type="'+kind+'" name="'+escape(name)+'" value="'+escape(value)+'" '+attributes+'></div>';
const form = (name,body,value='')=>'<form class="form" data-form="'+escape(name)+'" data-value="'+escape(value)+'">'+body+'</form>';
const submit = (text,kind='dark')=>'<button class="btn '+kind+'">'+escape(text)+'</button>';
const heading = (title,summary)=>'<section class="page-heading"><h1>'+escape(title)+'</h1><p class="muted">'+escape(summary)+'</p></section>';
const panel = (content,cls='')=>'<section class="panel '+cls+'">'+content+'</section>';
const sectionTitle = (title,action='',sub='')=>'<div class="section-title"><div><h2>'+escape(title)+'</h2>'+(sub?'<p class="muted small">'+escape(sub)+'</p>':'')+'</div>'+action+'</div>';
const item = (title,summary='',buttons='')=>'<div class="list-row"><div class="list-left"><h3>'+escape(title)+'</h3>'+(summary?'<p class="small">'+escape(summary)+'</p>':'')+'</div>'+(buttons?'<div class="actions">'+buttons+'</div>':'')+'</div>';
const evidence = (message,tone='')=>'<div class="callout '+tone+'">'+message+'</div>';
const store = ()=>engine.stores[state.store];
const period = ()=>engine.periods.find(x=>x.id===state.period);
const role = ()=>engine.roles[state.role];
const tasks = ()=>state.tasks.filter(x=>x.shop===state.store);
const metric = (id,periodId=state.period,storeId=state.store)=>engine.getMetric(storeId,periodId,id,state.overrides);
const report = (roleId=state.role,storeId=state.store,periodId=state.period)=>engine.getReport(storeId,roleId,periodId,state.overrides);
const dimLabel = id=>id+' '+(source.dimensions[id]?.name||'');
const opt = (object,selected,label=x=>x.name)=>Object.entries(object).map(([id,x])=>'<option value="'+escape(id)+'" '+(id===selected?'selected':'')+'>'+escape(label(x))+'</option>').join('');
const signed = (v,digits=1)=>Number.isFinite(v)?(v>0?'+':'')+Number(v.toFixed(digits)):'—';
const fixed = v=>Number.isFinite(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:2}):'—';
const gauge = (value,text)=>'<div class="gauge" style="--percent:'+Math.max(0,Math.min(100,Number(value)||0))+'%" role="img" aria-label="'+escape(text+' '+(value??'无分数'))+'"><span><strong>'+escape(value??'—')+'</strong><small>'+escape(text)+'</small></span></div>';
function feedback(message){
  window.clearTimeout(flashTimer);
  const target=sheet.open?(sheet.querySelector('[data-feedback]')||announcer):announcer;
  target.textContent=message;
  flashTimer=window.setTimeout(()=>{target.textContent='';},4100);
}
function persist(){
  try {localStorage.setItem(storageKey,JSON.stringify(state));return true;}
  catch {feedback('浏览器本地存储不可用，本次修改保留在当前页面。');return false;}
}
function update(message,{close=false}={}){
  if(close&&sheet.open)sheet.close();
  const ok=persist();
  render();
  if(ok&&message)feedback(message);
}
function show(title,body){
  sheet.innerHTML='<div class="dialog-head"><h2 id="sheet-title">'+escape(title)+'</h2><button type="button" class="close" data-action="close" aria-label="关闭">×</button></div><div class="dialog-main"><div class="inline-feedback" data-feedback role="status"></div>'+body+'</div>';
  if(!sheet.open)sheet.showModal();
  sheet.querySelector('.close').focus({preventScroll:true});
}
function go(view){
  if(!labels[view])return;
  ui.view=view;
  if(sheet.open)sheet.close();
  try {history.replaceState(null,'','#'+view);}catch{}
  window.scrollTo(0,0);
  render();
  document.querySelector('#main').focus({preventScroll:true});
}
function nav(entries,short=false){
  return entries.map(([id,icon,name])=>'<button type="button" data-action="go" data-value="'+id+'" '+(id===ui.view?'aria-current="page"':'')+'>'+ico(icon)+'<span>'+escape(short?({home:'首页',report:'体检',work:'任务',ai:'AI 运营台',community:'社区'}[id]||name):name)+'</span></button>').join('');
}
const logo = '<span class="mark" aria-hidden="true">'+'<i></i>'.repeat(9)+'</span>';
function unreadCount(){return content.notices.filter(x=>!state.notices[x.id]).length;}
function render(){
  const pages = {home,report:reportPage,work:workPage,ai:aiPage,learn:learnPage,peers:peersPage,community:communityPage,inbox:inboxPage};
  const mobile=paths.filter(([id])=>['home','report','work','ai','community'].includes(id));
  const unread=unreadCount();
  const header='<header class="topbar"><div class="top-inner"><span class="context-title">门店运营 / '+labels[ui.view]+'</span><div class="top-brand">'+logo+'NineGrids</div><div class="top-controls">'
    +'<select class="store-picker" id="store-picker" aria-label="切换示例门店">'+opt(engine.stores,state.store)+'</select>'
    +'<button type="button" class="icon-button" data-action="search" aria-label="全局搜索">'+ico('search')+'</button>'
    +'<button type="button" class="icon-button" data-action="go" data-value="inbox" aria-label="通知">'+ico('bell')+(unread?'<span class="count">'+unread+'</span>':'')+'</button></div></div></header>';
  const sidebar='<aside class="side"><div class="brand">'+logo+'<div><b>NineGrids</b><small>门店运营 · V1.3</small></div></div><nav aria-label="桌面导航">'+nav(paths)+'</nav><div class="side-foot"><span class="small">互动原型 · 演示数据</span><a href="../headquarters/">打开品牌总部原型</a><a href="../store-v1.2/">回看门店端 V1.2</a></div></aside>';
  app.innerHTML='<div class="shell">'+sidebar+'<div class="surface">'+header+'<main class="main stack view-'+ui.view+'" id="main" tabindex="-1">'+pages[ui.view]()+'</main></div><nav class="nav-fixed" aria-label="移动导航">'+nav(mobile,true)+'</nav></div>';
}
