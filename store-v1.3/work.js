
'use strict';

const workStatus={open:'待执行',pending:'待复核',done:'已关闭'};
const filters={open:'待执行',pending:'待复核',done:'已关闭',all:'全部'};
function workPage(){
  const visible=tasks().filter(x=>ui.work==='all'||x.status===ui.work);
  return heading('当班任务',store().name+' · 通过执行记录、交接和复核处理本店工作。')
    +panel('<div class="filter-bar">'+Object.entries(filters).map(([id,t])=>b(t,'work-filter',id,'compact','aria-pressed="'+(ui.work===id)+'"')).join('')+'</div>'
    +'<div class="list">'+(visible.length?visible.map(t=>item(t.title,t.owner+' · '+t.time+' · '+zones[t.zone]?.name,stamp(workStatus[t.status],t.status==='done'?'good':t.status==='pending'?'warn':'neutral')+b('打开任务','task',t.id,'compact'))).join(''):'<p class="muted">当前没有此状态的任务。</p>')+'</div>')
    +'<div class="actions">'+b('新建店务任务','draft-zone','shift','dark')+b('从经营体检找问题','go','report','compact')+'</div>';
}
function taskDetail(id){
  const x=tasks().find(t=>t.id===id);
  if(!x)return;
  const meta='<div class="line">'+stamp(workStatus[x.status],x.status==='done'?'good':'')+stamp(x.owner)+stamp(x.time)+'</div>'
    +'<p>'+escape(x.note)+'</p>'+(x.lessonId?'<div class="actions">'+b('打开指定微课','lesson',x.lessonId,'compact')+'</div>':'')+(x.metric?'<div class="actions">'+b('查看来源指标','metric',x.metric,'compact')+'</div>':'');
  const origin=x.origin?evidence('<strong>建任务时的体检快照</strong><p>'+escape([x.origin.range,x.origin.display,x.origin.score===null?'待评分':x.origin.score+' 分',x.origin.model,x.origin.version].join(' · '))+'</p>'):'';
  const linked=(x.logs||[]).map(l=>item(l.title,l.text)).join('');
  const pending=x.status==='pending';
  const actions=x.status==='done'?'':pending?
    form('task-review',area('复核意见','review')+'<div class="actions"><button class="btn dark" name="outcome" value="done">确认并关闭</button><button class="btn" name="outcome" value="open">退回补证</button></div>',id)
    :form('task-submit',area('执行与证据说明','evidence',x.evidence||'')+submit('提交复核'),id);
  show(x.title,meta+origin+(x.evidence?evidence('<strong>执行证据</strong><p>'+escape(x.evidence)+'</p>'):'')
    +(linked?'<div class="list">'+linked+'</div>':'')
    +(pending?'<p class="small muted">店长复核演示 · 正式产品按岗位权限分工。</p>':'')+actions);
}
function zoneDetail(id){
  const z=zones[id];
  if(!z)return;
  const related=Object.values(engine.specs).filter(s=>s.dimension===z.dim||metricZones[s.id]===id);
  const list=tasks().filter(x=>x.zone===id&&x.status!=='done');
  const link=id==='learn'||id==='standard'?b('查看课程与标准','go','learn','compact'):id==='compare'?b('看同组门店','go','peers','compact'):'';
  show(z.name,'<div class="line">'+pictogram(z.icon,z.tone)+stamp(dimLabel(z.dim))+stamp(z.group)+'</div><p>'+escape(z.detail)+'</p>'
    +'<h3>工作清单</h3><ul class="steps-list">'+z.checklist.map(x=>'<li>'+escape(x)+'</li>').join('')+'</ul>'
    +(related.length?'<h3>相关经营指标</h3><div class="actions">'+related.map(x=>b(x.name,'metric',x.id,'compact')).join('')+'</div>':'')
    +(list.length?'<h3>本店待处理</h3>'+list.map(x=>item(x.title,x.owner+' · '+x.time,b('打开任务','task',x.id,'compact'))).join(''):'')
    +'<div class="actions">'+b('拟为任务','draft-zone',id,'dark')+link+'</div>');
}
function taskDraft(zoneId, metricId='', aiId=''){
  const z=zones[zoneId]||zones.shift;
  const i=aiOptions[aiId];
  const m=engine.specs[metricId];
  const owner=i?.role||(z.group==='食材与供应'||z.id==='safety'?'后厨主管':'值班店长');
  const taskName=i?'跟进 · '+i.name:m?'改善 · '+m.name:z.name+'复核';
  const note=i?i.action:z.checklist.join('。')+'。';
  show('拟定门店任务','<p class="muted small">'+escape(store().name+' · '+dimLabel(m?.dimension||z.dim))+'</p>'
    +form('task-create',field('任务标题','title',taskName)+field('负责人','owner',owner)+field('截止时间','time','今日 20:00')
    +area('执行与复盘要求','note',note)+'<div class="actions">'+submit('确认加入待办')+'</div>',[z.id,metricId].join('/')));
}
function aiConversationPage(){
  const a=ui.ai;
  const question=a?.question||'';
  const press=id=>'aria-pressed="'+(a?.id===id)+'"';
  return heading('AI 门店副驾','基于本店数据、岗位标准与九宫格候选打法，先核查，再由值班负责人决定行动。')
    +'<div class="twin"><section class="panel"><div class="section-title"><h2>问本店怎么做</h2>'+stamp('规则演示')+'</div>'
      +'<div class="ai-grid">'+content.intents.map(x=>b(x.name,'ai-intent',x.id,'compact',press(x.id))).join('')+b('生成班前会','ai-intent','brief','compact',press('brief'))+'</div>'
      +form('ai',area('经营问题','question',question)+submit('生成分析','purple'))
      +(a?buildAnswer(a):'<p class="small muted">可选一个常见问题，或输入你发现的店务问题。</p>')+'</section>'
    +panel('<h2>本轮证据范围</h2>'+item('当前门店',store().name+' · '+store().region)+item('指标周期',period().range)+item('方法与出处','运营九宫格 1.3；候选确认后才可下发')+item('可用工作记录',tasks().length+' 条演示任务。外部案例需要按本店核验。'))+'</div>';
}
function buildAnswer(a){
  if(a.id==='brief'){
    const r=report('manager');
    const todo=tasks().filter(x=>x.status==='open').slice(0,3);
    const inspect=r.items.filter(x=>x.status!=='达标').slice(0,4);
    const blocks=[...todo.map(x=>'<li>'+escape(x.title+' · '+x.time)+'</li>'),...inspect.map(x=>'<li>'+escape(engine.specs[x.id].name+' '+x.display+' · '+x.status)+'</li>')];
    return '<article class="ai-answer"><h3>'+escape(store().name)+' · 班前会草稿</h3>'
      +'<p>'+escape(r.flag)+'</p>'+(blocks.length?'<ul>'+blocks.join('')+'</ul>':'<p>目前没有开放工作和预警项，可核对当班 SOP。</p>')
      +'<div class="actions">'+b('查看任务','go','work','compact')+b('预览班前交接任务','v13-chat-brief','','dark')+'</div></article>';
  }
  const option=aiOptions[a.id];
  if(!option)return '<article class="ai-answer"><h3>需要明确问题和证据</h3><p>请补充班次、渠道、指标和发生了什么，也可以先查看体检里的缺证据项目。</p>'+b('查经营体检','go','report','compact')+'</article>';
  const actual=metric(option.metric), spec=engine.specs[option.metric];
  const context=actual.value===null?'本期指标缺有效输入，暂不评分。':actual.display+'，较上期 '+actual.deltaDisplay+'，状态 '+actual.status+'。';
  return '<article class="ai-answer"><div class="section-title"><h3>'+escape(option.name)+'</h3>'+stamp(actual.status,statusTone[actual.status])+'</div>'
    +'<p><strong>本店观察</strong> '+escape(context)+'</p><p><strong>先核对</strong> '+escape(option.gap)+'</p><p><strong>可执行建议</strong> '+escape(option.action)+'</p>'
    +'<small>'+escape(spec.dimension+' · '+spec.model+' · 候选 '+spec.tactics.join(' / '))+'</small>'
    +'<div class="actions">'+b('看指标与依据','metric',option.metric,'compact')+b('拟为待办任务','draft-ai',option.id,'dark')+'</div></article>';
}
function aiIntent(id){
  ai13UI.tab='chat';
  ui.ai={id,question:id==='brief'?'请生成本店的班前会重点。':aiOptions[id]?.question||''};
  go('ai');
}
function inferQuestion(q){
  if(/班前会|交接重点|今日重点/.test(q))return 'brief';
  if(/卫生|效期|温控|食安|冷藏/.test(q))return 'food';
  if(/盘点|库存|损耗|AvT/i.test(q))return 'stock';
  if(/主成本|毛利|利润|人工成本/.test(q))return 'cost';
  if(/排班|人效|替班/.test(q))return 'crew';
  if(/慢|出餐|超时|速度|动线/.test(q))return 'peak';
  if(/投诉|客诉|差评|好评/.test(q))return 'voice';
  if(/复训|课程|培训|认证/.test(q))return 'train';
  return 'unknown';
}
