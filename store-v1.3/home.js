
'use strict';

function shortcut(x){
  return '<button class="shortcut" type="button" data-action="zone" data-value="'+x.id+'">'+pictogram(x.icon,x.tone)+'<span>'+escape(x.name)+'</span></button>';
}
function homeTaskLine(t){
  return item(t.title,t.owner+' · '+t.time,stamp(t.priority,t.priority==='优先'?'warn':'neutral')+b('处理','task',t.id,'compact'));
}
function zoneCard(id,title,description,tone=''){
  const x=zones[id];
  return panel('<div class="card-head">'+pictogram(x.icon,tone||x.tone)+'<div><h3>'+escape(title||x.name)+'</h3><p class="small muted">'+escape(description||x.detail)+'</p></div></div><div class="actions">'+b('进入'+x.name,'zone',id,'compact')+'</div>');
}
function featureCard(x,type){
  const lesson=type==='lesson', peer=type==='peer';
  const title=x.title;
  const meta=lesson?x.theme+' · '+x.duration:peer?x.subtitle:x.type+' · '+x.author;
  const body=lesson?x.text:peer?x.example:x.text;
  const action=lesson?'lesson':'post';
  const id=peer?x.post:x.id;
  return '<article class="feature"><div class="image-slot crop '+imageClass(x.image)+'" role="img" aria-label="'+escape(lesson?'餐饮岗位培训情景':peer?'示例门店外观或工作现场':'示例门店经验分享配图')+'"></div><div class="feature-copy"><p class="small muted">'+escape(meta)+'</p><h3>'+escape(title)+'</h3><p class="small muted">'+escape(lesson?body.slice(0,39)+'…':peer?body:body.slice(0,48)+'…')+'</p><div class="actions">'+b(lesson?'开始微课':peer?'查看门店做法':'查看讨论',action,id,'compact')+'</div></div></article>';
}
function home(){
  const mgr=report('manager',state.store,latestPeriod);
  const currentTasks=tasks().filter(x=>x.status==='open');
  const peak=metric('O3-04',latestPeriod);
  const alert=Number.isFinite(peak.value)&&peak.value>peak.target;
  const unread=content.notices.find(x=>!state.notices[x.id])||content.notices[0];
  const featured=content.zones.slice(0,ui.expanded?20:12);
  const caseFeed=state.posts.filter(x=>x.type==='门店案例').slice(0,2);
  return '<div class="hero-grid"><section class="hero"><div class="hero-media crop ramen" aria-hidden="true"></div>'
    +'<span class="eyebrow">'+escape(store().name)+' · 店长工作台</span><h1>今天，门店怎么跑？</h1><p>'+escape(currentTasks.length?'还有 '+currentTasks.length+' 项待办。班前先核对关键岗位、出餐和食安。':'查看班次准备、经营体检和跨店经验。')+'</p><div class="actions">'+b('查看当班重点','anchor','today','primary')+b('打开 AI 班前会','ai-intent','brief','quiet-inverse')+'</div></section>'
    +panel(sectionTitle('门店经营体检',stamp('周报 · 演示'))+'<div class="score-wrap">'+gauge(mgr.score,'店长视角')+'<div class="score-copy"><strong>'+escape(assessmentHeadline(mgr))+'</strong><p class="small muted">'+escape(engine.periods[0].range)+'</p>'+stamp('较上期 '+signed(mgr.delta)+' 分',mgr.delta>=0?'good':'warn')+'<small>数据完整 '+mgr.coverage+' / '+mgr.total+'</small></div></div><div class="actions">'+b('看完整体检','home-report','','purple')+'</div>','soft-plum')+'</div>'
    +'<section class="section">'+sectionTitle('常用工作',b(ui.expanded?'收起全部':'全部工具','expand','','text'))+'<div class="quick-grid">'+featured.map(shortcut).join('')+'</div></section>'
    +'<div class="notice-strip"><div class="line">'+stamp(unread.type,unread.tone)+'<p>'+escape(unread.title)+'</p></div>'+b(unreadCount()?'查看 '+unreadCount()+' 条未读':'查看全部通知','go','inbox','compact')+'</div>'
    +ai13Home()
    +'<section class="section" id="today">'+sectionTitle('当班重点',b('全部任务','go','work','text'),'先把今天要交接和复核的事办完。')
      +'<div class="twin">'+panel('<div class="list">'+(currentTasks.slice(0,4).map(homeTaskLine).join('')||'<p class="muted">当前没有待处理事项。</p>')+'</div>')
      +panel('<div class="card-head">'+pictogram('spark','lilac')+'<div><h3>AI 班前会</h3><p class="small muted">用本店指标和任务生成值班讨论稿</p></div></div>'
      +evidence('<strong>'+escape(alert?'堂食出餐需要关注':'核对本班经营重点')+'</strong><p>'+escape('最新样本 '+peak.display+'，目标 '+(peak.target??'—')+' 分钟。先检查记录，再决定班组动作。')+'</p>',alert?'warn':'good')
      +'<div class="actions">'+b('生成班前会','ai-intent','brief','dark')+b('问出餐异常','ai-intent','peak','compact')+'</div>','soft-plum')+'</div></section>'
    +'<section class="section">'+sectionTitle('人员与排班',b('人员排班','zone','crew','text'),'班次、岗位覆盖、换班交接和上岗认证。')+'<div class="trio">'
      +zoneCard('crew','晚高峰岗位覆盖','看计划工时、到岗、顶岗和人效。')+zoneCard('handoff','跨班次交接','让未完成事项和物料异常跟着班次走。')+zoneCard('learn','岗位认证与复训','查课程、带教、实操签核和复训。')+'</div></section>'
    +'<section class="section">'+sectionTitle('店务、卫生与设备','','开闭店、日检、整改和故障。')+'<div class="trio">'
      +zoneCard('shift','开闭店清单')+zoneCard('safety','卫生与食安')+zoneCard('equipment','设备状态与维修')+'</div></section>'
    +'<section class="section">'+sectionTitle('库存、出品与顾客','','把损耗、交付和顾客体验放在同一班次核对。')+'<div class="trio">'
      +zoneCard('inventory','库存与损耗')+zoneCard('menu','配方与出品标准')+zoneCard('review','客诉与体验')+'</div></section>'
    +'<section class="section">'+sectionTitle('用 AI 管店',b('打开 AI 运营台','v13-tab','overview','text'),'问清问题、看证据，再拟成任务。')+'<div class="quad">'
      +content.intents.slice(0,4).map(x=>panel('<div class="card-head">'+pictogram(x.icon,x.tone)+'<div><h3>'+escape(x.name)+'</h3><p class="small muted">'+escape(x.question)+'</p></div></div><div class="actions">'+b('开始诊断','ai-intent',x.id,'compact')+'</div>')).join('')+'</div></section>'
    +'<section class="section">'+sectionTitle('跟着案例学',b('全部培训与标准','go','learn','text'),'从异常和当班工作跳到对应课程。')+'<div class="post-grid">'+content.training.slice(0,2).map(x=>featureCard(x,'lesson')).join('')+'</div></section>'
    +'<section class="section">'+sectionTitle('向同组门店学',b('查看门店对标','go','peers','text'),'同区域、同业态的门店，可讨论实际操作和适用条件。')+'<div class="post-grid">'+content.peers.map(x=>featureCard(x,'peer')).join('')+'</div></section>'
    +'<section class="section">'+sectionTitle('文化、评比与认可',b('看同组评比','go','peers','text'),'对标按门店类型和数据完整度，团队贡献可以公开分享。')+'<div class="twin equal">'
      +panel('<div class="card-head">'+pictogram('trophy','lemon')+'<div><h3>本周带教团队</h3><p class="small muted">湖滨店 · 交叉培训与岗位签核案例</p></div></div>'+b('查看团队经验','post','p3','compact'))
      +panel('<div class="card-head">'+pictogram('activity','lilac')+'<div><h3>可比门店成绩</h3><p class="small muted">看评分、改善幅度和证据覆盖。</p></div></div>'+b('查看评比规则','ranking-rules','','compact'))+'</div></section>'
    +'<section class="section">'+sectionTitle('店长社区',b('进入社区','go','community','text'),'交流一线做法，复用经验证的经验。')+'<div class="post-grid">'+caseFeed.map(x=>featureCard(x,'post')).join('')+'</div></section>'
    +'<section class="section">'+sectionTitle('通知与制度',b('查看通知','go','inbox','text'))+panel('<div class="list">'+content.notices.map(noticeLine).join('')+'</div>')+'</section>';
}
