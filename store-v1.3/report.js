
'use strict';

const statusTone = {'达标':'good','待改善':'warn','预警':'bad','红线':'bad','缺证据':'neutral','阈值待校验':'neutral'};
const metricZones = Object.fromEntries(content.zones.map(x=>[x.dim,x.id]));
Object.assign(metricZones,{'O7-02':'safety','O8-01':'inventory','O5-02':'crew','O1-02':'money','O3-01':'review','O3-05':'flow'});
function assessmentHeadline(r){
  if(r.flag.includes('红线'))return '食安红线待处理';
  if(r.flag.includes('关键食安证据'))return '先补食安证据';
  if(r.score===null)return '资料待补';
  if(r.items.some(x=>x.status==='预警'))return '有经营预警待处理';
  if(r.items.some(x=>x.status==='待改善'))return '继续跟进改进项';
  return '本期表现达标';
}
function unitValue(value,spec){
  return Number.isFinite(value)?fixed(value)+(spec.unit==='%'?'%':' '+spec.unit):'—';
}
function deltaTone(result,spec){
  if(!Number.isFinite(result.delta)||result.delta===0)return 'neutral';
  return (spec.direction==='higher'?result.delta>0:result.delta<0)?'good':'bad';
}
function metricTile(m){
  const spec=engine.specs[m.id];
  const dt=deltaTone(m,spec);
  return '<button type="button" class="metric-tile" data-action="metric" data-value="'+m.id+'"><div class="line between"><h3>'+escape(spec.name)+'</h3>'+stamp(m.status,statusTone[m.status])+'</div>'
    +'<strong class="metric-value">'+escape(m.display)+'</strong><div class="line between"><span class="metric-delta '+dt+'">较上期 '+escape(m.deltaDisplay)+'</span><span class="small muted">'+(m.score===null?'待评分':escape(m.score)+' 分')+'</span></div>'
    +'<small>'+escape(spec.group+' · 目标 '+(spec.direction==='lower'?'≤ ':'≥ ')+unitValue(m.target,spec))+'</small></button>';
}
function reportPage(){
  const r=report();
  const p=period();
  const comparand=engine.periods[engine.periods.findIndex(x=>x.id===state.period)+1];
  const house=report('store');
  const flags=[r.flag];
  if(state.role==='service'&&(house.flag.includes('红线')||house.flag.includes('关键食安证据')))flags.push('整店提醒 · '+house.flag);
  const mainFlag=flags.join('。');
  const severity=mainFlag.includes('红线')?'bad':mainFlag.includes('缺')||mainFlag.includes('预警')?'warn':'';
  const relevant=r.items.filter(x=>ui.report==='all'||x.status!=='达标');
  const roles=Object.entries(engine.roles).map(([id,x])=>b((id==='service'?'前厅':x.name)+' '+x.metrics.length+' 项','role',id,'compact','aria-pressed="'+(id===state.role)+'"')).join('');
  return heading('门店经营体检','切换角色或周期，对照本期、上期和经营目标。点击单项可核查输入、分数与打法。')
    +'<div class="filter-bar" aria-label="选择体检视角">'+roles+'</div>'
    +'<section class="report-hero"><div class="report-main"><div class="report-meta"><span class="eyebrow">'+escape(store().name+' · '+(state.role==='service'?'前厅':role().name)+'视角')+'</span><h2>'+escape(assessmentHeadline(r))+'</h2><p class="small muted">'+escape(role().subtitle)+'</p><div class="report-facts">'+stamp('较上期 '+signed(r.delta)+' 分',r.delta>=0?'good':'warn')+stamp('证据 '+r.coverage+' / '+r.total+' 项')+'</div></div>'+gauge(r.score,'经营总分')+'</div>'
    +'<div class="line between report-period"><p class="small">本期 '+escape(p.range)+' · 对照 '+escape(comparand?.range||'无更早样本')+'</p><label class="sr-only" for="period">报告周期</label><select class="control" id="period">'+engine.periods.map(x=>'<option value="'+x.id+'" '+(x.id===state.period?'selected':'')+'>'+escape(x.label)+'</option>').join('')+'</select></div></section>'
    +evidence('<strong>'+escape(mainFlag)+'</strong>',severity)
    +'<section class="section">'+sectionTitle('本期指标',b('评分规则','score-rules','','text'),r.total+' 项 · 点击指标查看来源、模型及原始输入')
    +'<div class="filter-bar">'+b('查看全部','report-filter','all','compact','aria-pressed="'+(ui.report==='all')+'"')+b('只看需关注','report-filter','focus','compact','aria-pressed="'+(ui.report==='focus')+'"')+'</div>'
    +(relevant.length?'<div class="metric-grid">'+relevant.map(metricTile).join('')+'</div>':panel('<p class="muted">当前周期没有待关注的指标。</p>'))+'</section>';
}
function trendGraph(m,spec){
  const periods=engine.periods.slice(engine.periods.findIndex(x=>x.id===state.period)).reverse();
  const scale=Math.max(1,...m.trend.filter(Number.isFinite).map(Math.abs));
  return '<div class="trend-row">'+m.trend.map((value,i)=>'<div class="compare-cell"><small>'+escape(periods[i]?.label||'')+'</small><strong>'+escape(unitValue(value,spec))+'</strong><div class="trend-track" aria-hidden="true"><i style="height:'+(Number.isFinite(value)?Math.max(3,Math.abs(value)/scale*95):0)+'%"></i></div></div>').join('')+'</div>';
}
function showMetric(id){
  const d=engine.specs[id];
  if(!d)return;
  const m=metric(id), model=source.models[d.model];
  const changed=Object.hasOwn(state.overrides,state.store+'/'+state.period+'/'+id);
  const keys=d.tactics.filter(t=>source.tactics[t]?.use.startsWith('推荐候选'));
  const related=content.intents.find(x=>x.metric===id);
  const table='<div class="table-box"><table class="mini-table"><thead><tr><th>原始字段</th><th>本期</th></tr></thead><tbody>'+d.fields.map(f=>'<tr><td>'+escape(f.label)+'</td><td>'+escape(Number.isFinite(m.raw[f.key])?fixed(m.raw[f.key])+' '+f.unit:'待补')+'</td></tr>').join('')+'</tbody></table></div>';
  show(d.name,'<div class="line">'+stamp(m.status,statusTone[m.status])+stamp(dimLabel(d.dimension))+stamp(d.group)+'</div>'
    +'<div class="compare-strip"><div class="compare-cell"><small>本期 '+escape(period().range)+'</small><strong>'+escape(m.display)+'</strong></div><div class="compare-cell"><small>上一个周期</small><strong>'+escape(m.previousDisplay)+'</strong></div></div>'
    +'<div class="line">'+stamp('指标评分 '+(m.score??'待算'))+stamp('指标变化 '+m.deltaDisplay,deltaTone(m,d))+stamp('分数变化 '+signed(m.deltaScore)+' 分')+'</div>'
    +'<h3>周期趋势</h3>'+trendGraph(m,d)
    +evidence('<strong>计算依据</strong><p>'+escape(d.formula)+'</p><p class="small">'+escape('目标 '+(d.direction==='higher'?'≥ ':'≤ ')+unitValue(m.target,d)+' · 预警线 '+unitValue(m.alert,d)+' · 权重 '+d.weight+' · '+d.source)+'</p>')
    +'<div class="section-title"><h3>本期输入</h3>'+b('修改数据和目标','metric-edit',id,'compact')+'</div>'+table
    +(changed?'<div class="actions">'+b('恢复演示数据','metric-reset',id,'compact')+'</div>':'')
    +'<h3>九宫格模型与候选打法</h3><p class="small muted">'+escape(model?.name||'')+'</p><div class="actions">'+b(d.model+' 模型详情','catalog-model',d.model,'compact')+keys.map(t=>b(t+' '+source.tactics[t].name,'catalog-tactic',t,'compact')).join('')+'</div>'
    +'<p class="small muted">打法需核对门店渠道、法域和数据条件。审批和执行由负责人确认。</p>'
    +'<div class="actions">'+(related?b('让 AI 帮我分析','ai-intent',related.id,'purple'):'')+b('拟为改善任务','draft-metric',id,'dark')+'</div>');
}
function editMetric(id){
  const d=engine.specs[id],m=metric(id);
  if(!d)return;
  const limits='min="0" step="any" required';
  show('修改数据与目标 · '+d.name,'<p class="small muted">'+escape(store().name+' · '+period().range+' · 修改仅保存到本次原型浏览器')+'</p>'
    +form('metric-edit','<div class="field-grid">'+field('目标值（'+d.unit+'）','target',m.target,'number',limits)+field('预警线（'+d.unit+'）','alert',m.alert,'number',limits)+'</div>'
      +'<h3>原始输入</h3><p class="small muted">留空记录为缺证据。原始字段的单位与时间范围请保持一致。</p><div class="field-grid">'+d.fields.map(f=>field(f.label+'（'+f.unit+'）','raw-'+f.key,m.raw[f.key]??'','number','min="0" step="any"')).join('')+'</div>'
      +'<div class="actions">'+submit('保存并重新计算')+b('返回指标','metric',id,'compact')+'</div>',id));
}
function scoreRules(){
  show('评分与环比规则',
    evidence('<strong>目标记 100 分，预警线记 60 分</strong><p>按距离线性计分，限于 0 至 100。方向根据指标定义，大值更好的指标与小值更好的指标使用相反的扣分方向。</p>')
    +'<p>角色总分 = 本期有效评分的加权平均。覆盖率 = 有效评分数 ÷ 本角色指标数。两期变化只比较两期都有有效评分的指标。修改本期目标会影响分数变化，复盘经营表现仍应同时核对实际值和使用相同阈值重算。</p>'
    +'<p>发现未闭环的食安关键项时，单项最高 59 分，并单独标红。关键食安证据缺失时提示先补证。红线或关键食安缺证据的门店当期暂停评比。</p>'
    +'<p class="small muted">阈值、权重和门店样本用于讨论。正式版需批准角色口径、阈值、评分规则并记录生效版本。</p>');
}
function catalogModel(id){
  const x=source.models[id];
  if(!x)return;
  show(id+' '+x.name,stamp(x.type)+'<p>'+escape(x.description||'原资料核心内容待补。')+'</p>'
    +evidence('<strong>出处</strong><p>'+escape(x.source||'待补来源')+'</p>')+(x.notes?'<p class="small muted">'+escape(x.notes)+'</p>':''));
}
function catalogTactic(id){
  const x=source.tactics[id];
  if(!x)return;
  show(id+' '+x.name,'<div class="line">'+stamp(x.use)+stamp(x.jurisdiction||'法域待核')+'</div><p>'+escape(x.steps)+'</p>'
    +evidence('<strong>适用条件</strong><p>'+escape(x.caveat||x.transfer||'应用前由门店负责人核验。')+'</p><p class="small">'+escape(x.trust||'')+'</p>')
    +'<p class="small muted">'+escape(x.source)+'</p>');
}
