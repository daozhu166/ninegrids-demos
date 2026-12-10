
'use strict';
const cat=window.nineCatalog;
const root=document.querySelector('#app');
const dlg=document.querySelector('#dialog');
const toast=document.querySelector('#toast');
const key='ninegrids-demo-v2';
const shops={
  market:{name:'市中心店',net:38620,prime:62.4,p90:11.8,n:146,controlBefore:10.5,controlAfter:10.3},
  lake:{name:'湖滨店',net:29740,prime:59.8,p90:8.6,n:112,controlBefore:8.9,controlAfter:8.8}
};
const initial={
  role:'hq',shop:'market',tasks:[],log:[],review:{},
  project:{evidence:['已记录目标客群、核心单品和堂食情景。','',''],ready:[true,false,false],handoff:null},
  scenario:{fixed:18000,margin:60,cash:10000,investment:150000},
  standard:{version:1,text:'晚高峰前确认备料、出餐工位与交付岗位。每单核对订单号，记录超过本店目标的订单。',draft:'',history:[],seen:{}}
};
let data=structuredClone(initial);
try {data={...data,...JSON.parse(localStorage.getItem(key)||'{}')};}catch{}
let page='home', system='ops', mod='O3', dim='O3-04', query='', prompt='', intent='', filter='all', timer;
const hq=[['home','▦','总览'],['exp','◫','出海项目'],['grid','▥','九宫格目录'],['tasks','✓','任务与复核'],['review','◷','经营复盘'],['standards','≡','标准管理']];
const storeNav=[['home','▦','今日'],['tasks','✓','我的任务'],['grid','▥','九宫格'],['review','◷','经营复盘'],['standards','≡','岗位标准']];
const aiNav=['ai','✧','AI 副驾'];
const status={open:'待执行',pending:'待复核',returned:'待整改',closed:'已关闭'};
const stages=[
  ['确定目标客群与产品假设','01 定位 · 03 产品','记录顾客、消费场景、核心单品及价格假设，附访谈或试卖证据。'],
  ['验证单店经济与候选位置','04-03 盈利模型 · 07 位置','保留租约、产能、建店预算和不同销售情景，记录财务复核意见。'],
  ['备齐运营交接资料','04 体系 · 05 团队 · 06 供应 · 09 合规','确认菜单、培训、供应、证照责任人与开业后的观测指标。']
];
const samples=['本店晚高峰为什么出餐慢？','怎么判断本店的主成本率是否异常？','没有 POS 数据还能做诊断吗？'];
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const shop=()=>shops[data.shop];
const owned=()=>data.tasks.filter(t=>t.shop===data.shop);
const isHQ=()=>data.role==='hq';
const eligible=(d,t)=>d.recommended.includes(t)&&cat.ops.tactics[t]?.use.startsWith('推荐候选');
const chip=(x,cl='')=>'<span class="chip '+cl+'">'+escape(x)+'</span>';
const button=(name,action,value='',cls='',disabled=false)=>'<button type="button" class="btn '+cls+'" data-action="'+action+'" data-value="'+escape(value)+'"'+(disabled?' disabled':'')+'>'+escape(name)+'</button>';
const row=(title,meta,actions='')=>'<div class="list-row"><div><h3>'+escape(title)+'</h3><p>'+escape(meta)+'</p></div><div class="row">'+actions+'</div></div>';
const head=(title,desc)=>'<section class="heading"><h1>'+escape(title)+'</h1><p class="muted">'+escape(desc)+'</p></section>';
const card=(title,content)=>'<section class="card"><h2>'+escape(title)+'</h2>'+content+'</section>';
const metric=(label,num,sub)=>'<article class="metric"><span class="label">'+escape(label)+'</span><strong>'+escape(num)+'</strong><small>'+escape(sub)+'</small></article>';
const field=(label,name,value='',type='text',attrs='')=>'<label class="labelled">'+escape(label)+'<input required name="'+name+'" value="'+escape(value)+'" type="'+type+'" '+attrs+'></label>';
const area=(label,name,value='',required=true)=>'<div class="labelled"><label for="field-'+name+'">'+escape(label)+'</label><textarea id="field-'+name+'" name="'+name+'" maxlength="600" '+(required?' required':'')+'>'+escape(value)+'</textarea></div>';
const submit=(title)=>'<button class="btn dark">'+escape(title)+'</button>';
const form=(kind,body,id='')=>'<form class="fields" data-form="'+kind+'" data-id="'+escape(id)+'">'+body+'</form>';
const current=(id)=>id===page?' aria-current="page"':'';
function showToast(message){
  clearTimeout(timer);
  const target=dlg.open?dlg.querySelector('[data-feedback]')||toast:toast;
  target.textContent=message;
  timer=setTimeout(()=>target.textContent='',4400);
}
function save(){
  try {localStorage.setItem(key,JSON.stringify(data));return true;}
  catch{showToast('本地存储不可用或空间不足，本次修改保留在当前页面。');return false;}
}
function change(message){const ok=save();render();if(ok)showToast(message);}
function log(action,detail){data.log.unshift({action,detail,shop:data.shop,time:new Date().toLocaleString('zh-CN')});}
function open(title,body){
  dlg.innerHTML='<div class="dialog-body"><div class="dialog-head"><h2 id="dialog-title">'+escape(title)+'</h2><button type="button" class="close" data-action="close" aria-label="关闭">×</button></div><p class="feedback" data-feedback role="status"></p>'+body+'</div>';
  if(!dlg.open)dlg.showModal();
}
function done(message){dlg.close();change(message);}
function go(value){page=value;render();window.scrollTo(0,0);document.querySelector('#main').focus({preventScroll:true});}
function navigate(item){const [id,icon,name]=item;return '<button type="button" data-action="go" data-value="'+id+'"'+current(id)+'><span class="icon" aria-hidden="true">'+icon+'</span>'+name+'</button>';}
function grid(mode) {
  const c=cat[mode];
  const mods=mode==='exp'?['07','08','09','04','05','06','01','02','03']:Object.keys(c.modules);
  return '<div class="grid">'+mods.map(id=>{
    const n=Object.values(c.dimensions).filter(x=>x.module===id).length;
    return '<button type="button" class="grid-button" data-action="module" data-value="'+mode+'/'+id+'" aria-pressed="'+(page==='grid'&&system===mode&&mod===id)+'"><span>'+id+' '+escape(c.modules[id])+'</span><span>'+n+' 个维度</span></button>';
  }).join('')+'</div>';
}
function home(){
  const x=shop(), ts=owned();
  const pending=ts.filter(t=>t.status==='pending').length;
  const active=ts.filter(t=>t.status!=='closed').length;
  if(!isHQ())return '<section class="hero"><span class="label">西雅图 · 美国 · 演示</span><h1>'+x.name+' · 今日工作</h1><p>领取当班任务，查看本店标准，提交整改证据。</p><div class="buttons">'+button('查看我的任务','go','tasks','primary')+button('打开双语岗位标准','go','standards','subtle')+'</div></section>'
    +'<section class="metrics">'+metric('待执行 / 整改',active-pending,'本店任务')+metric('待区域复核',pending,'已提交门店证据')+metric('晚高峰出餐 P90',x.p90+' 分钟','本店样本 · n='+x.n)+metric('已关闭',ts.length-active,'可进入经营复盘')+'</section>'
    +'<div class="two">'+card('当班任务',ts.filter(t=>t.status!=='closed').slice(0,4).map(t=>row(t.title,t.owner+' · '+t.due,button('查看','task',t.id))).join('')||'<p class="muted">当前没有开放任务。品牌总部可为本店下发示例举措。</p>')+card('岗位标准','<p>晚高峰出餐、复核与交付</p><small>总部标准 v'+data.standard.version+' · 附英文操作卡</small>'+button('查看标准','go','standards'))+'</div>';
  const risk=x.p90>9;
  const ready=data.project.ready.filter(Boolean).length;
  return '<section class="hero"><span class="label">品牌总部 · 美国试点 · 演示数据</span><h1>连锁经营工作台</h1><p>从出海决策到门店改善。跟进经营异常，核查依据，下发打法并验证结果。</p><div class="buttons">'+button('启动经营诊断','ai-sample',0,'primary')+button('打开出海项目','go','exp','subtle')+'</div></section>'
    +'<section class="metrics">'+metric('本周净销售',usd.format(x.net),'模拟 POS · '+x.name)+metric('主成本率',x.prime+'%','待录入审批目标')+metric('晚高峰出餐 P90',x.p90+' 分钟','目标 9.0 分钟 · n='+x.n)+metric('待办 / 待复核',active+' / '+pending,'随原型任务更新')+'</section>'
    +'<div class="two"><section class="card"><div class="section-heading"><h2>运营九宫格</h2>'+chip('1.3 · 88 维度')+'</div>'+grid('ops')+'</section><div class="stack">'
    +'<section class="card"><div class="section-heading"><h2>当前异常</h2>'+chip(risk?'超出目标':'目标内',risk?'warn':'done')+'</div>'
    +(risk?'<div class="issue"><h3>晚高峰出餐偏慢</h3><p>堂食 17:00–20:00 · 高于门店演示目标 '+(x.p90-9).toFixed(1)+' 分钟</p></div><small>O3-04 出餐速度（分渠道）· 总体时长不足以定位根因。</small>'+button('核对证据并选择打法','ai-sample',0,'dark'):'<p>湖滨店的晚高峰出餐达到演示目标。</p>'+button('查看经营复盘','go','review'))+'</section>'
    +'<section class="card"><div class="section-heading"><h2>出海项目</h2>'+chip(data.project.handoff?'已交接':'筹备中')+'</div><p>美国 · 西雅图首店筹备</p><small>'+ready+' / 3 项交接材料就绪</small><div class="bar" aria-hidden="true"><span style="width:'+ready*100/3+'%"></span></div>'+button('审查交接材料','go','exp')+'</section></div></div>';
}
function render(){
  const views={home,exp,grid:framework,tasks,ai,review,standards};
  const mainNav=isHQ()?hq:storeNav;
  const mobile=isHQ()?[hq[0],hq[1],hq[2],hq[3],aiNav]:[storeNav[0],storeNav[1],storeNav[4],storeNav[3],aiNav];
  const caption=[...mainNav,aiNav].find(x=>x[0]===page)?.[2]||'总览';
  const selector='<select id="shop" aria-label="切换示例门店">'+Object.entries(shops).map(([id,x])=>'<option value="'+id+'" '+(id===data.shop?'selected':'')+'>'+x.name+'</option>').join('')+'</select>';
  const brand='<div class="brand"><div class="brand-mark" aria-hidden="true">'+'<i></i>'.repeat(9)+'</div><div><strong>NineGrids</strong><small>'+(isHQ()?'品牌总部':'门店工作台')+'</small></div></div>';
  root.innerHTML='<div class="shell"><aside class="nav">'+brand+'<p class="nav-label">工作区</p><nav class="nav-list" aria-label="桌面导航">'+mainNav.map(navigate).join('')+'</nav><p class="nav-label">智能工作</p><nav class="nav-list">'+navigate(aiNav)+'</nav><div class="nav-bottom">原型 · 本机演示数据</div></aside><div class="surface"><header class="top"><div class="head-title">NineGrids <span class="muted">/ '+caption+'</span></div><div class="top-actions">'+selector+button(isHQ()?'切换到门店端':'切换到品牌总部','role','','dark')+'</div></header>'
   +'<main class="main stack" id="main" tabindex="-1">'+views[page]()+'</main></div><nav class="bottom-nav" aria-label="移动导航">'+mobile.map(navigate).join('')+'</nav></div>';
}


const kinds={dimensions:'维度',models:'模型',tactics:'打法',supplements:'补充',cases:'教学案例'};
function framework(){
  const c=cat[system], d=c.dimensions[dim], ops=system==='ops';
  const matches=[];
  if(query)for(const kind of Object.keys(kinds)) for(const [id,x] of Object.entries(c[kind]||{})){
    if((x.id+' '+x.name).toLowerCase().includes(query.toLowerCase()))matches.push([kind,id,x]);
  }
  const refs=ops?[
    ['推荐候选',d.recommended.filter(id=>eligible(d,id))],
    ['仅参考或教学',d.reference],['中国附录 · 默认关闭',d.china]
  ].map(([name,ids])=>ids.length?'<h3>'+name+'</h3><div class="buttons">'+ids.filter(id=>c.tactics[id]).map(id=>button(id+' '+c.tactics[id].name,'record','tactics/'+id)).join('')+'</div>':'').join(''):'';
  const cases=ops?Object.values(c.cases).filter(x=>x.dimensions.includes(dim)):[];
  return head('九宫格目录','按模块、维度和模型定位问题。运营版可查看打法、补充和教学案例。')
    +'<div class="buttons">'+button('运营九宫格','system','ops',ops?'dark':'')+button('出海九宫格','system','exp',ops?'':'dark')+'</div>'
    +card('搜索目录',form('search','<label class="labelled">名称或编号<input name="query" value="'+escape(query)+'" placeholder="'+(ops?'例如 O3-04、MD-119、T86、C-01':'例如 04-03、P04-0301、盈亏')+'"></label><div class="buttons">'+submit('搜索')+button('清空','clear')+'</div>'))
    +(query?card('搜索结果 · '+matches.length,matches.slice(0,24).map(([kind,id,x])=>row(x.id+' '+x.name,kinds[kind],button('查看',kind==='dimensions'?'dim':'record',kind==='dimensions'?id:kind+'/'+id))).join('')||'<p class="muted">没有匹配的条目。</p>'):'')
    +'<div class="two">'+card(ops?'运营九宫格 · 1.3':'出海九宫格',grid(system)+'<small>'+(ops?'88 个维度 · 402 个模型 · 173 条打法':'81 个维度 · 618 条模型记录 · 2 组原始编号重复')+'</small>')+card(mod+' '+c.modules[mod],Object.values(c.dimensions).filter(x=>x.module===mod).map(x=>row(x.id+' '+x.name,ops?[x.owner,x.mvp&&x.mvp!=='否'?'经营 MVP':'扩展范围'].join(' · '):'战略诊断维度',button(x.id===dim?'当前维度':'打开','dim',x.id,x.id===dim?'dark':''))).join(''))+'</div>'
    +'<section class="card" id="dimension"><h2>'+escape(dim+' '+d.name)+'</h2>'
    +(ops?'<p>'+escape(d.metric)+'</p><div class="two even"><div class="evidence"><strong>触发条件</strong><br>'+escape(d.trigger)+'</div><div class="evidence"><strong>评分依据</strong><br>'+escape(d.scoring)+'</div></div><small>数据来源 '+escape(d.inputs)+'</small>':'<p>查看模型与来源，把品牌侧诊断带入目标市场项目。</p>')
    +'<h3>挂接模型</h3><div class="buttons">'+d.models.filter(id=>c.models[id]).map(id=>button(c.models[id].id+' '+c.models[id].name,'record','models/'+id)).join('')+'</div>'
    +refs+(cases.length?'<h3>教学案例</h3><div class="buttons">'+cases.map(x=>button(x.id+' '+x.name,'record','cases/'+x.id)).join('')+'</div>':'')+'</section>';
}
function select(mode,module,dimension){
  const c=cat[mode];
  system=mode;mod=module||(mode==='ops'?'O3':'01');dim=dimension||Object.values(c.dimensions).find(x=>x.module===mod).id;query='';
  go('grid');
  if(dimension)document.querySelector('#dimension').scrollIntoView({block:'start'});
}
function showRecord(value){
  const [kind,id]=value.split('/');
  const x=cat[system][kind]?.[id]||cat.ops[kind]?.[id];
  if(!x)return;
  const supplement=kind==='tactics'?Object.values(cat.ops.supplements).filter(y=>y.parent===id).map(y=>row(y.id+' '+y.name,y.use+' · '+y.scope,button('查看','record','supplements/'+y.id))).join(''):'';
  open(x.id+' '+x.name,chip(x.use||x.type||kinds[kind])+'<p>'+escape(x.steps||x.description||x.takeaway||'可查看来源与适用范围。')+'</p>'
    +(x.caveat?'<div class="evidence"><strong>适用条件</strong><br>'+escape([x.caveat,x.jurisdiction,x.transfer,x.trust].filter(Boolean).join(' · '))+'</div>':'')
    +'<div class="evidence"><strong>出处</strong><br>'+escape(x.source||'待补来源')+'</div>'+supplement
    +(cat.checks.expDuplicates.includes(x.id)?'<p class="muted">原始总表编号冲突，保留来源记录供复核。</p>':''));
}
function exp(){
  const p=data.project,x=data.scenario;
  return head('出海项目','示例品牌 · 美国 / 西雅图。整理市场进入判断和证据，再交接给当地门店。')
    +'<div class="two"><section class="card"><div class="section-heading"><h2>美国首店筹备</h2>'+chip(p.handoff?'已生成交接':'交接准备')+'</div><div class="flow"><span>战略假设</span><span>单店经济</span><span>开业准备</span><span>海外运营</span></div>'
    +stages.map(([title,source],i)=>row(title,source+' · '+(p.evidence[i]||'缺少证据'),chip(p.ready[i]?'已就绪':'待确认',p.ready[i]?'done':'warn')+button('核对','checkpoint',i))).join('')
    +'<div class="buttons">'+button('生成运营交接','handoff','','dark',!p.ready.every(Boolean)||!!p.handoff)+button('查看出海九宫格','system','exp')+'</div>'
    +(p.handoff?'<div class="notice"><strong>已交接给 '+escape(p.handoff.owner)+'</strong><p>'+escape(shops[p.handoff.shop].name)+' · 已固化证据和财务快照，并建立启动任务。</p>'+button('查看启动任务','handoff-task')+'</div>':'')+'</section>'
    +card('单店情景测算','<small>04-03 盈利模型 · 演示公式 · USD / 月</small>'
    +form('scenario','<div class="two">'+field('月固定成本','fixed',x.fixed,'number','min="0" step="1"')+field('贡献毛利率（%）','margin',x.margin,'number','min="0.1" max="100" step="0.1"')+field('初始投入','investment',x.investment,'number','min="0" step="1"')+field('月净经营现金流','cash',x.cash,'number','step="1"')+'</div>'+submit('更新情景'))
    +'<div class="evidence"><strong>月保本销售额</strong> '+usd.format(x.fixed/(x.margin/100))+'<br><strong>静态回本</strong> '+(x.cash>0?(x.investment/x.cash).toFixed(1)+' 个月':'未回本')+'</div><small>用于核对情景输入。运营版 O9-15 投资闸门和签约决定需另行审查。</small>')+'</div>';
}
function ai(){
  const x=shop();
  return head('经营 AI 副驾','原型使用演示数据和规则推演。建议显示依据、缺失数据和需要人确认的动作。')
    +'<div class="split">'+card('提出经营问题','<div class="buttons">'+samples.map((q,i)=>button(q,'ai-sample',i)).join('')+'</div>'
      +form('ai',area('你的问题','question',prompt||samples[0])+submit('生成分析'))+(intent?answer():'<div class="evidence">当前范围 · '+x.name+' · 运营九宫格 1.3</div>'))
    +card('本轮证据',row('POS / KDS 样本','堂食 17:00–20:00 · '+x.n+' 笔 · 演示数据',chip('已读'))
      +row('门店目标值','出餐 P90 ≤ 9.0 分钟 · 演示配置',chip('已读'))
      +row('分段时长','排队、制作、交付细分明细',chip('待补','warn'))
      +row('运营九宫格模型库','O3-04 · MD-119 · T31 · T86',chip('已读'))
      +'<small>建议仅使用当前门店可见数据。外部案例用于解释做法。</small>')+'</div>';
}
function ask(text){
  prompt=text;
  if(/没有|缺少|数据不足/.test(text))intent='missing';
  else if(/主成本|人工|食材|利润/.test(text))intent='cost';
  else if(/慢|出餐|高峰|订单|速度/.test(text))intent='speed';
  else intent='missing';
}
function answer(){
  const x=shop();
  let body;
  if(intent==='speed'&&x.p90>9){
    const d=cat.ops.dimensions['O3-04'];
    body='<div class="section-heading"><h3>晚高峰 P90 超线 '+(x.p90-9).toFixed(1)+' 分钟</h3>'+chip('需人工确认','warn')+'</div>'
      +'<p>观察值来自 '+x.n+' 笔堂食订单。以 O3-04 和 MD-119 核对出餐口径。拥堵位置仍是待验证假设。</p><p><strong>先验证</strong> 同班次抽样记录排队、制作、交付时间，并用评论文本交叉检查。</p>'
      +['T31','T86'].filter(t=>eligible(d,t)).map((t,i)=>row(t+' '+cat.ops.tactics[t].name,i?'有评论文本时核对症状':'先采样和核对工位耗时',isHQ()?button('拟定任务','draft',t,'dark'):chip('由总部确认'))).join('')
      +'<small>堂食演示未采用得来速打法 T38。复盘使用 MD-377。</small>';
  }else if(intent==='speed'){
    body='<h3>该样本在演示目标内</h3><p>P90 '+x.p90+' 分钟，目标 9.0 分钟，共 '+x.n+' 单。保留渠道和时段口径，等待下一周期复核。</p>';
  }else if(intent==='cost'){
    body='<h3>主成本率 '+x.prime+'%</h3><p>先按 O1-02 将 COGS（含饮料、包装）和全口径人工拆开，与同周期净销售对齐。当前没有审批目标，先核对 MD-015，MD-016 仅作外部参考。</p>'+button('查看 O1-02','show-ops','O1-02');
  }else {
    body='<h3>还缺少可复核数据</h3><p>请补充门店、时段、渠道、指标与基线。可以先记录异常，再导入或补采分段数据。</p>';
  }
  return '<article class="chat-answer">'+body+'</article>';
}


function tasks(){
  const list=owned().filter(t=>filter==='all'||t.status===filter);
  return head(isHQ()?'任务与复核':'我的任务',shop().name+' · 西雅图。查看执行记录、补证和复核结果。')
    +card('门店任务','<div class="buttons">'+[['all','全部'],...Object.entries(status)].map(([id,name])=>button(name,'filter',id,filter===id?'dark':'')).join('')+'</div>'
      +(list.map(t=>row(t.title,[t.dim,t.tactic,t.owner,t.due].filter(Boolean).join(' · '),chip(status[t.status],t.status==='closed'?'done':t.status==='returned'?'warn':'neutral')+button('打开','task',t.id))).join('')||'<p class="muted">此状态下暂时没有任务。</p>'))
    +'<div class="buttons">'+(isHQ()?button('从诊断创建任务','ai-sample',0,'primary'):button('查看岗位标准','go','standards'))+button('查看经营复盘','go','review')+'</div>';
}
function draft(id){
  if(!isHQ()||!eligible(cat.ops.dimensions['O3-04'],id))return;
  const t=cat.ops.tactics[id];
  open('拟定门店举措','<p>'+shop().name+' · O3-04 · '+escape(t.id+' '+t.name)+'</p>'
    +form('create',field('任务标题','title',id==='T31'?'晚高峰出餐分段采样与工位调整':'核对「出餐慢」反馈与服务环节')+field('负责人','owner','值班店长')+field('截止日期','due','2026-12-06','date')
      +area('执行步骤','note',id==='T31'?'抽查同一晚高峰至少 20 单，记录下单、制作完成和交付时间。复核时回填可比的 P90 和样本量。':'按等位、付款、制作、交付整理反馈，与订单采样交叉核对，提交最常见的环节与证据。')
      +submit('确认并下发'),id));
}
const photoPattern=/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i;
function task(id){
  const t=owned().find(x=>x.id===id);
  if(!t)return;
  const visible=photoPattern.test(t.photo||'')?'<img class="photo" src="'+escape(t.photo)+'" alt="门店提交的现场照片">':'';
  let actions='';
  if(!isHQ()&&['open','returned'].includes(t.status)){
    const inputs=t.dim==='O3-04'?'<div class="two">'+field('复测出餐 P90（分钟）','metric',t.metric??'','number','min="0.1" max="120" step="0.1"')+field('同口径样本量','sample',t.sample??'','number','min="1" max="100000" step="1"')+'</div>':'';
    actions=form('execute',area('执行记录或附证说明','evidence',t.evidence||'')+inputs+'<label class="labelled">现场照片（可选，≤ 500 KB）<input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label>'+submit('提交给区域复核'),id);
  }
  if(isHQ()&&t.status==='pending') actions=form('moderate',area('复核意见','comment')+'<div class="buttons"><button class="btn dark" name="outcome" value="closed">确认通过并关闭</button><button class="btn" name="outcome" value="returned">退回补证</button></div>',id);
  const evidence=t.evidence?'<div class="evidence"><strong>门店执行证据</strong><p>'+escape(t.evidence)+'</p>'+(t.metric?'<p>复测 '+t.metric+' 分钟 · '+t.sample+' 单</p>':'')+visible+'</div>':'';
  open(t.title,chip(status[t.status])+'<p>'+escape([shop().name,t.owner,t.due,t.dim,t.tactic].filter(Boolean).join(' · '))+'</p><div class="evidence">'+escape(t.note)+'</div>'
    +evidence+(t.comment?'<p><strong>最近复核意见</strong> '+escape(t.comment)+'</p>':'')+actions);
}
function review(){
  const x=shop(), t=owned().filter(a=>a.status==='closed'&&a.dim==='O3-04'&&Number.isFinite(a.metric)).at(-1);
  const did=t?(t.metric-x.p90)-(x.controlAfter-x.controlBefore):null;
  const decision=data.review[data.shop];
  return head('经营复盘','按 MD-377 对照基线、复测与可比门店，记录继续、调整、停止或固化决策。')
    +'<section class="metrics">'+metric('本店基线',x.p90+' 分钟','同渠道晚高峰 P90 · 演示')+metric('已复核的复测',t?t.metric+' 分钟':'待复测',t?t.sample+' 单 · 门店录入':'待门店提交和区域复核')
    +metric('对照店变化',(x.controlAfter-x.controlBefore).toFixed(1)+' 分钟','同周期样本 · 演示基准')+metric('净变化',did===null?'—':(did>0?'+':'')+did.toFixed(1)+' 分钟','本店变化减对照变化 · 示意')+'</section>'
    +'<div class="two">'+card('复盘决议','<p>请核对渠道、时段、基线和样本可比性。</p>'+(decision?'<div class="notice"><strong>'+escape(decision.name)+'</strong><p>'+escape(decision.note)+'</p></div>':'')
      +(isHQ()&&t?form('decision','<label class="labelled">决议<select name="name" aria-label="决议"><option>继续采样</option><option>调整打法</option><option>停止试点</option><option>申请固化到标准</option></select></label>'+area('填写结果依据与可比性说明','note')+submit('保存复盘决议')):'<small>存在同口径复测且通过复核后，由总部记录决议。</small>'))
    +card('最近操作',data.log.filter(x=>isHQ()||x.shop===data.shop).slice(0,8).map(x=>row(x.action,x.detail+' · '+x.time)).join('')||'<p class="muted">从下发一条门店任务开始。</p>')+'</div>';
}
function standards(){
  const s=data.standard;
  return head('标准管理','查看总部发布的版本和岗位双语卡。门店可确认已读。')
    +'<div class="two">'+card('晚高峰出餐与交付',chip('总部标准 v'+s.version)+'<p>'+escape(s.text)+'</p><h3 lang="en">Peak service · sample English card</h3><p lang="en">Before peak, confirm prep, station coverage and pickup ownership. Match each order number and record orders outside the store target.</p><small>英文卡是固定演示稿。正式发布前需要为中文修订制作并审查新译稿。</small><div class="buttons">'
    +(isHQ()?button('创建标准修订','edit-standard','','dark'):button(s.seen[data.shop]===s.version?'已确认本版本':'确认已读','seen','','dark',s.seen[data.shop]===s.version))+'</div>')
    +card('修订和发布记录',(s.draft&&isHQ()?'<div class="notice"><h3>待发布草案</h3><p>'+escape(s.draft)+'</p></div>'+button('预览并发布','publish','','dark'):'<p class="muted">当前暂无可见草案。</p>')+s.history.map(x=>row('v'+x.version,x.text)).join(''))+'</div>';
}


function addTask(fields){
  const id=Date.now()+'-'+data.tasks.length;
  data.tasks.push({id,shop:data.shop,status:'open',...fields});
  return id;
}
function imageFile(file){
  return new Promise((resolve,reject)=>{
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>512000){
      reject(new Error('请选择 500 KB 以内的 JPG、PNG 或 WebP 图片。'));return;
    }
    const r=new FileReader();
    r.onerror=()=>reject(new Error('照片读取失败，请重新选取。'));
    r.onload=()=>resolve(r.result);
    r.readAsDataURL(file);
  });
}
const clicks={
  go:value=>{if(value==='tasks')filter='all';go(value);},
  role:()=>{data.role=isHQ()?'store':'hq';save();go(page==='tasks'?'tasks':'home');},
  module:value=>select(...value.split('/')),
  system:value=>select(value),
  dim:value=>{dim=value;mod=cat[system].dimensions[value].module;render();document.querySelector('#dimension').scrollIntoView({block:'start'});},
  'show-ops':value=>select('ops',value.split('-')[0],value),
  record:showRecord,
  clear:()=>{query='';render();},
  close:()=>dlg.close(),
  checkpoint:value=>{
    if(!isHQ())return;
    const i=Number(value),[title,source,description]=stages[i];
    open(title,'<p>'+description+'</p><small>'+source+'</small>'+form('checkpoint',area('证据或待补项','evidence',data.project.evidence[i],false)+'<label class="check"><input type="checkbox" name="ready" '+(data.project.ready[i]?'checked':'')+'>已审查证据，可用于交接</label>'+submit('保存'),i));
  },
  handoff:()=>{
    if(!isHQ()||data.project.handoff||!data.project.ready.every(Boolean))return;
    open('确认运营交接','<p>'+shop().name+' 将收到启动任务。交接单保存当前 3 项证据和测算快照。</p>'+form('handoff',field('接收小组','owner','西雅图首店筹备组')+submit('发布交接')));
  },
  'handoff-task':()=>{
    const x=data.project.handoff;
    if(!x)return;
    data.shop=x.shop;filter='all';save();go('tasks');task(x.task);
  },
  'ai-sample':value=>{ask(value==='0'?samples[0]:samples[Number(value)]);go('ai');},
  draft,
  filter:value=>{filter=value;render();},
  task,
  'edit-standard':()=>{if(isHQ())open('修订总部标准',form('standard',area('中文修订内容','text',data.standard.draft||data.standard.text)+submit('保存草案')));},
  publish:()=>{if(isHQ()&&data.standard.draft)open('发布标准修订','<p>当前标准将存档。原型更新中文内容和版本编号。</p><div class="evidence">'+escape(data.standard.draft)+'</div>'+form('publish',submit('确认发布中文修订')));},
  seen:()=>{data.standard.seen[data.shop]=data.standard.version;log('确认标准','v'+data.standard.version);change('已确认本版本');}
};
const forms={
  search:d=>{query=d.get('query').trim();render();},
  ai:d=>{ask(d.get('question'));render();},
  scenario:d=>{for(const name of ['fixed','margin','investment','cash'])data.scenario[name]=Number(d.get(name));change('已重新测算');},
  checkpoint:(d,id)=>{
    const text=d.get('evidence').trim();
    if(d.has('ready')&&!text){showToast('请填写证据或复核说明。');return;}
    data.project.evidence[Number(id)]=text;data.project.ready[Number(id)]=d.has('ready');
    done(data.project.handoff?'已更新工作材料。已发布交接快照保留原值。':'已保存交接材料');
  },
  handoff:d=>{
    const p=data.project,a=data.scenario;
    const owner=d.get('owner').trim();
    if(!isHQ()||p.handoff||!p.ready.every(Boolean)||!owner)return;
    const proof=p.evidence.map((x,i)=>stages[i][0]+'：'+x).join('。');
    const t=addTask({title:'确认首店开业启动交接',owner,due:'2026-12-07',note:proof+'。情景月保本 '+usd.format(a.fixed/(a.margin/100))+'。',dim:'O9-05',tactic:''});
    p.handoff={task:t,owner,shop:data.shop,evidence:[...p.evidence],scenario:{...a}};
    log('发布运营交接',shop().name+' · '+owner);
    done('已生成交接和门店启动任务');
  },
  create:(d,id)=>{
    if(!isHQ()||!eligible(cat.ops.dimensions['O3-04'],id))return;
    const fields=Object.fromEntries(['title','owner','due','note'].map(k=>[k,d.get(k).trim()]));
    if(Object.values(fields).some(x=>!x)){showToast('请填写任务标题、责任人、日期和执行步骤。');return;}
    addTask({...fields,dim:'O3-04',tactic:id});log('下发任务',fields.title);
    dlg.close();filter='all';const ok=save();go('tasks');if(ok)showToast('已下发给 '+shop().name);
  },
  execute:async(d,id)=>{
    const t=owned().find(x=>x.id===id),evidence=d.get('evidence').trim();
    if(!t||isHQ()||!['open','returned'].includes(t.status))return;
    if(!evidence){showToast('请填写执行记录。');return;}
    const file=d.get('photo');
    const photo=file?.size?await imageFile(file):t.photo;
    Object.assign(t,{evidence,photo,status:'pending'});
    if(d.has('metric'))Object.assign(t,{metric:Number(d.get('metric')),sample:Number(d.get('sample'))});
    log('提交复核',t.title);done('已提交给区域复核');
  },
  moderate:(d,id,submitter)=>{
    const t=owned().find(x=>x.id===id),comment=d.get('comment').trim();
    if(!t||!isHQ()||t.status!=='pending')return;
    if(!comment){showToast('请填写复核意见。');return;}
    t.comment=comment;t.status=submitter?.value==='returned'?'returned':'closed';
    log(status[t.status],t.title);done(status[t.status]);
  },
  decision:d=>{
    const note=d.get('note').trim();if(!note){showToast('请填写结果依据。');return;}
    const name=d.get('name');data.review[data.shop]={name,note};log('保存复盘',name);change('复盘决议已保存');
  },
  standard:d=>{
    const text=d.get('text').trim();if(!text){showToast('请填写修订内容。');return;}
    data.standard.draft=text;done('已保存修订草案');
  },
  publish:()=>{
    const s=data.standard;
    if(!isHQ()||!s.draft)return;
    s.history.unshift({version:s.version,text:s.text});s.version++;s.text=s.draft;s.draft='';
    log('发布标准修订','v'+s.version);done('已发布 v'+s.version);
  }
};
document.addEventListener('click',e=>{
  const x=e.target.closest('[data-action]');
  if(x)clicks[x.dataset.action]?.(x.dataset.value);
});
document.addEventListener('change',e=>{
  if(e.target.id!=='shop')return;
  data.shop=e.target.value;filter='all';intent='';prompt='';save();render();document.querySelector('#shop').focus();
});
document.addEventListener('submit',async e=>{
  if(!e.target.matches('[data-form]'))return;
  e.preventDefault();
  const s=e.submitter;
  if(s?.disabled)return;
  if(s)s.disabled=true;
  try{await forms[e.target.dataset.form]?.(new FormData(e.target),e.target.dataset.id,s);}
  catch(err){showToast(err.message||'操作失败，请重试。');}
  finally{if(s?.isConnected)s.disabled=false;}
});
render();
