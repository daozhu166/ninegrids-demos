
'use strict';

const aiEngine=window.NGAIOps;
const ai13Tabs={
  overview:{name:'运营驾驶舱',copy:'看重点、数据和动作'},
  watch:{name:'自动监测',copy:'配置阈值、周期与试运行'},
  forecast:{name:'备料与排班',copy:'算需求，保留情景和输入'},
  audit:{name:'巡检证据',copy:'发现缺证、重复与需复核的关键项'},
  reviews:{name:'顾客反馈',copy:'识别跨渠道主题，拟订整改和回复'},
  sop:{name:'多语标准',copy:'生成本地化草稿并审核发布'},
  queue:{name:'审批与回执',copy:'看动作范围、审批和结果'},
  chat:{name:'经营问答',copy:'保留店长的经营问答'}
};
const ai13Actors={manager:'值班店长',regional:'区域督导',editor:'品牌标准审核员'};
const ai13ActionTypes={task:'NineGrids 内部任务',reply:'顾客回复草稿',sop:'门店 SOP 地区发布'};
const ai13Status={pending:'待审批',executed:'任务已创建',rejected:'已退回',reviewed:'已审阅草稿',published:'原型已发布'};
const ai13UI={tab:'overview',scenario:null,selectedSop:'peak',lang:'en',pendingDraft:null,file:null,searchReview:'all'};
const ai13Languages={en:'英语 · EN-US',es:'西班牙语 · ES-US'};
function ai13State(){
  state.ai13 ||= {actor:'manager',stores:{},queue:[],standards:[]};
  return state.ai13;
}
function ai13Store(){
  const all=ai13State();
  all.stores[state.store] ||= {data:{},rules:{},lastRun:null,manual:[],scenario:null};
  return all.stores[state.store];
}
function ai13Health(id){return ai13Store().data[id]||'ready';}
function ai13ActiveQueue(){return ai13State().queue.filter(x=>x.store===state.store);}
function ai13Model(dim, preferred){
  return preferred||engine.specs[dim]?.model||source.dimensions[dim]?.models[0]||'';
}
function ai13Evidence(dim,model){
  return '<div class="line">'+stamp(dimLabel(dim))+stamp(model+(source.models[model]?' '+source.models[model].name:''))+'</div>';
}
function ai13TabsMarkup(){
  return '<nav class="ai13-tabs" aria-label="AI 工具">'+Object.entries(ai13Tabs).map(([id,x])=>b(x.name,'v13-tab',id,'compact','aria-current="'+(id===ai13UI.tab?'page':'false')+'"')).join('')+'</nav>';
}
function ai13Current(headingText,opts){
  const rows=opts.map(id=>{const x=aiEngine.sources[id];return item(x.label,x.covers+' · '+x.fresh,stamp(ai13Health(id)==='ready'?'演示可用':'已过期',ai13Health(id)==='ready'?'mint':'warn'));}).join('');
  return panel('<h2>'+escape(headingText)+'</h2>'+rows);
}
function ai13Stale(ids){
  return ids.filter(id=>ai13Health(id)!=='ready');
}
function ai13Unavailable(ids){
  const stale=ai13Stale(ids);
  return stale.length?evidence('<strong>先核对数据来源</strong><p>'+escape(stale.map(id=>aiEngine.sources[id].label).join('、')+' 已标记过期，本轮保留旧结果，暂停生成新建议。')+'</p><div class="actions">'+b('查看数据连接','v13-data','','compact')+'</div>','warn'):'';
}
function ai13Home(){
  const waiting=ai13ActiveQueue().filter(x=>x.status==='pending').length;
  const triggered=ai13Store().lastRun?.checks.filter(x=>x.status==='触发').length||0;
  return '<section class="ai13-home"><div class="ai13-home-main"><div class="line">'+pictogram('spark','lilac')+'<h2>AI 运营台</h2>'+stamp('V1.3')+'</div><p class="muted">从门店数据里找到需跟进的事，再核对证据、审批动作、查看回执。</p><div class="actions">'+b('打开 AI 运营台','v13-tab','overview','purple')+b('查看审批 '+waiting+' 项','v13-tab','queue','compact')+'</div></div>'
    +'<div class="ai13-quick">'+b('监测异常 '+triggered,'v13-tab','watch','compact')+b('测算备料与排班','v13-tab','forecast','compact')+b('核对巡检证据','v13-tab','audit','compact')+b('看顾客反馈','v13-tab','reviews','compact')+'</div></section>';
}
function aiPage(){
  const panes={overview:ai13Overview,watch:ai13Monitor,forecast:ai13Forecast,audit:ai13Audit,reviews:ai13Reviews,sop:ai13Sop,queue:ai13Queue,chat:aiConversationPage};
  return heading('AI 运营台',store().name+' · V1.3 浏览器演示。先核对门店数据，再按权限确认操作。')
    +ai13TabsMarkup()+panes[ai13UI.tab]();
}
function ai13Overview(){
  const queue=ai13ActiveQueue();
  const count=queue.filter(x=>x.status==='pending').length;
  const last=ai13Store().lastRun;
  const sources=Object.keys(aiEngine.sources);
  const affected=ai13Stale(sources).length;
  const tools=['watch','forecast','audit','reviews','sop','queue'];
  return '<div class="ai13-summary">'
    +panel('<div class="ai13-stat"><small>规则提醒 · 最近试运行</small><strong>'+(last?last.checks.filter(x=>x.status==='触发').length:'—')+'</strong><p class="small muted">'+escape(last?.time||'首次运行后显示')+'</p></div>'+b('运行或调整规则','v13-tab','watch','compact'))
    +panel('<div class="ai13-stat"><small>本店待审批</small><strong>'+count+'</strong><p class="small muted">任务、回复草稿与 SOP</p></div>'+b('打开审批台','v13-tab','queue','compact'))
    +panel('<div class="ai13-stat"><small>数据来源</small><strong>'+(sources.length-affected)+' / '+sources.length+'</strong><p class="small muted">'+(affected?'有过期来源待核对':'当前演示来源可用')+'</p></div>'+b('来源覆盖与时间','v13-data','','compact'))
    +'</div><div class="trio">'+tools.map(id=>panel('<h3>'+ai13Tabs[id].name+'</h3><p class="small muted">'+ai13Tabs[id].copy+'</p>'+b('打开','v13-tab',id,'compact'))).join('')+'</div>';
}
function ai13DataDialog(){
  const items=Object.entries(aiEngine.sources).map(([id,x])=>{
    const stale=ai13Health(id)!=='ready';
    return item(x.label,x.covers+' · 演示更新 '+x.fresh,stamp(stale?'已过期':'演示可用',stale?'warn':'mint')+b(stale?'恢复可用':'模拟过期','v13-source-toggle',id,'compact'));
  }).join('');
  show('数据连接与停算',evidence('<strong>当前都是演示数据</strong><p>切换状态可验证在数据过期时暂停哪些新建议。正式接入由后端连接器提供状态和权限。</p>')+items);
}
function ai13Rules(){
  const extra=ai13Store().rules;
  const digest={id:'digest',name:'班前经营简报',source:'pos',op:'digest',dimension:'O1-08',model:ai13Model('O1-08')};
  return [digest,...Object.values(aiEngine.watchRules)].map(x=>({...x,enabled:true,time:x.id==='digest'?'10:30':'16:30',...extra[x.id]}));
}
function ai13Monitor(){
  const r=ai13Store().lastRun;
  return '<div class="twin"><section class="panel">'+sectionTitle('门店监测规则',b('试运行当前规则','v13-watch-run','','purple'),'门店时区 America/Los_Angeles · 保存规则后可试运行')
    +ai13Rules().map(rule=>item(rule.name,[rule.enabled?'已启用':'已停用',rule.time+' PT',rule.op==='greater'?'阈值 > '+rule.limit:rule.op==='digest'?'固定时间读摘要':'有未关闭关键项',rule.model].join(' · '),b('调整规则','v13-rule',rule.id,'compact'))).join('')
    +'<p class="small muted">计划时间用于演示配置。可手动试运行，无后台调度。</p></section>'
    +panel('<h2>运行结果</h2>'+(r?'<p class="small muted">'+escape(r.range+' · '+r.time)+'</p>'+r.checks.map(x=>item(x.title,x.display+' · '+x.reason,stamp(x.status,x.status==='触发'?'warn':x.status==='正常'?'mint':'neutral')+(x.status==='触发'?b('预览跟进动作','v13-watch-draft',x.id,'compact'):x.status==='简报'?b('读本轮简报','v13-digest','','compact'):'') )).join(''):'<p class="muted">请先试运行，查看触发、待补证和数据过期的结果。</p>'))+'</div>';
}
function ai13RuleDialog(id){
  const rule=ai13Rules().find(x=>x.id===id);
  if(!rule)return;
  show(rule.name,ai13Evidence(rule.dimension,rule.model)
    +form('v13-rule','<label class="check-label"><input type="checkbox" name="enabled" '+(rule.enabled?'checked':'')+'>启用此规则</label>'
    +field('门店当地运行时间','time',rule.time,'time')
    +(rule.op==='greater'?field('高于此值触发','limit',rule.limit,'number','required min="0" step="any"'):rule.op==='digest'?'<p>摘要覆盖本店出餐、主成本和开放任务。过期数据在摘要中单独标明。</p>':'<p>规则以记录里的未关闭食安关键项为触发条件。</p>')+submit('保存规则'),id));
}
function ai13RunWatch(){
  const chosen=ai13Rules().filter(x=>x.enabled);
  const checks=chosen.map(rule=>{
    if(rule.op==='digest'){
      const bounds=[['O3-04','pos'],['O1-02','sales'],['O7-02','inspection']];
      const summary=bounds.map(([id,src])=>({id,display:ai13Health(src)==='ready'?(metric(id,latestPeriod)?.display||'—'):'来源过期',status:ai13Health(src)==='ready'?(metric(id,latestPeriod)?.status||'待补证'):'暂停采信'}));
      return {id:rule.id,title:rule.name,display:'开放任务 '+tasks().filter(x=>x.status==='open').length+' 项',reason:'列出本店指标、数据时点与责任项。',status:'简报',summary,open:tasks().filter(x=>x.status==='open').map(t=>t.title).slice(0,5)};
    }
    const result=metric(rule.metric,latestPeriod);
    const verdict=aiEngine.checkWatch(rule,result,ai13Health(rule.source));
    return {id:rule.id,title:rule.name,display:result?.display||'—',value:result?.value??null,limit:rule.limit,config:rule.time,...verdict};
  });
  ai13Store().lastRun={time:new Date().toLocaleString('zh-CN',{timeZone:'America/Los_Angeles'})+' PT',range:engine.periods[0].range,checks};
  update(chosen.length?'试运行完成':'当前没有启用的规则');
}

function ai13Digest(){
  const run=ai13Store().lastRun;
  const x=run?.checks.find(row=>row.id==='digest');
  if(!x)return;
  show(store().name+' · 班前经营简报','<p class="small muted">'+escape(run.range+' · '+run.time)+'</p>'
    +x.summary.map(a=>item(engine.specs[a.id].name,a.display,stamp(a.status,a.status==='达标'?'mint':'warn'))).join('')
    +'<h3>当前待办快照</h3>'+(x.open.length?'<ul class="steps-list">'+x.open.map(t=>'<li>'+escape(t)+'</li>').join('')+'</ul>':'<p class="muted">暂无待办。</p>')
    +b('查看门店任务','go','work','compact'));
}