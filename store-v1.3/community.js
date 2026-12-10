
'use strict';

function noticeLine(n){
  const read=state.notices[n.id];
  return item(n.title,n.type+' · '+n.time,(read?stamp('已读','neutral'):stamp('未读',n.tone))+b('查看','notice',n.id,'compact'));
}
function inboxPage(){
  return heading('通知与制度','总部发布、门店提醒、区域联学与当班变化。')
    +panel(sectionTitle('消息',b('全部标记已读','read-all','','text'),unreadCount()+' 条未读')+'<div class="list">'+content.notices.map(noticeLine).join('')+'</div>');
}
function readNotice(id){
  const x=content.notices.find(n=>n.id===id);
  if(!x)return;
  state.notices[id]=true;
  persist();
  render();
  show(x.title,'<div class="line">'+stamp(x.type,x.tone)+stamp(x.time)+'</div><p>'+escape(x.text)+'</p>'
    +'<div class="actions">'+b('查看对应模块','zone',x.zone,'dark')+(x.zone==='standard'?b('查看标准文件','go','learn','compact'):'')+'</div>');
}
function learnPage(){
  const completed=Object.values(state.lessons).filter(Boolean).length;
  return heading('学习与标准','按实际经营场景打开微课、操作清单和总部标准。')
    +'<section class="section">'+sectionTitle('岗位微课',stamp(completed+' / '+content.training.length+' 已完成','mint'))+'<div class="post-grid">'+content.training.map(x=>featureCard(x,'lesson')).join('')+'</div></section>'
    +panel(sectionTitle('岗位标准',b('查看通知与制度','go','inbox','text'))
      +item('地区发布与术语','查看获批的本地版本与门店回执',b('多语标准','v13-tab','sop','compact'))
      +item('晚高峰出餐与交付 · v1.3','堂食 / 西雅图示例 · O3-04、O9-04',b('阅读标准','show-sop','peak','compact'))
      +item('开店前卫生点检 · v1.3','值班主管 / 后厨主管 · O7-01',b('查看操作清单','lesson','food','compact'))
      +item('交叉培训与在岗签核','值班主管 · O5-05',b('查看带教方法','lesson','coach','compact')));
}
function lesson(id){
  const x=lessons[id];
  if(!x)return;
  show(x.title,'<div class="line">'+stamp(x.theme,x.tone)+stamp(x.duration)+stamp(dimLabel(x.dim))+'</div><p>'+escape(x.text)+'</p>'
    +'<h3>操作要点</h3><ol class="steps-list">'+x.steps.map(s=>'<li>'+escape(s)+'</li>').join('')+'</ol>'
    +'<div class="actions">'+b(state.lessons[id]?'已完成学习':'标记学习完成','lesson-done',id,'dark',state.lessons[id]?'disabled':'')+b('查看对应工作','zone',metricZones[x.dim]||'learn','compact')+'</div>');
}
function showSop(){
  show('晚高峰出餐与交付 · v1.3',
    '<div class="line">'+stamp('西雅图 · 教学样例')+stamp('O3-04 / O9-04')+'</div>'
    +'<p>班前确认备料、出餐工位和交付岗位。交付时核对订单号，记录超过本店阈值的订单和各分段时间。异常交值班主管复核。</p>'
    +'<p lang="en" class="callout">Before peak, confirm prep, station coverage and the handoff owner. Match the order number at handoff. Record delayed orders and the time spent in each stage.</p>'
    +'<div class="actions">'+b(state.sopAck?'已确认 v1.3':'确认已读 v1.3','ack-sop','','dark',state.sopAck?'disabled':'')+b('打开出餐体检','metric','O3-04','compact')+'</div>');
}
function feedControls(){
  return '<div class="filter-bar">'+['全部','门店案例','实操问答','门店荣誉','已收藏'].map(x=>b(x,'feed-filter',x,'compact','aria-pressed="'+(ui.feed===x)+'"')).join('')+'</div>';
}
function postControls(x){
  const liked=Boolean(state.liked[x.id]),saved=Boolean(state.bookmarks[x.id]);
  return '<div class="post-icons">'+b((liked?'已点赞 ':'点赞 ')+(x.likes+(liked?1:0)),'like',x.id,'compact','aria-pressed="'+liked+'"')
    +b(saved?'已收藏':'收藏','bookmark',x.id,'compact','aria-pressed="'+saved+'"')+'</div>';
}
function communityPage(){
  const list=state.posts.filter(x=>ui.feed==='全部'||ui.feed==='已收藏'&&state.bookmarks[x.id]||x.type===ui.feed);
  return heading('店长社区','在演示门店区分享经过复核的做法、提问和团队认可。')
    +'<div class="line between">'+feedControls()+b('发布交流','compose','','purple')+'</div>'
    +(list.length?'<div class="post-grid">'+list.map(x=>featureCard(x,'post')).join('')+'</div>':panel('<p class="muted">当前分类暂无内容。</p>'));
}
function postDetail(id){
  const x=state.posts.find(p=>p.id===id);
  if(!x)return;
  const replies=x.replies.map(y=>item(y.author,y.text)).join('');
  show(x.title,'<div class="line">'+stamp(x.type)+stamp(x.author)+(x.dim?stamp(dimLabel(x.dim)):'')+'</div>'
    +'<p>'+escape(x.text)+'</p>'+postControls(x)
    +(x.dim&&engine.specs[x.dim]?'<div class="actions">'+b('对照我店指标','metric',x.dim,'compact')+'</div>':'')
    +'<h3>讨论 · '+x.replies.length+'</h3>'+(replies?'<div class="list">'+replies+'</div>':'<p class="muted small">暂无回复。</p>')
    +form('reply',area('回复内容','reply')+submit('发布回复'),id));
}
function compose(){
  show('发布门店交流',form('compose',
    '<div class="field"><label for="post-type">内容类型</label><select id="post-type" name="type"><option>门店案例</option><option>实操问答</option><option>门店荣誉</option></select></div>'
    +field('标题','title','','text','required maxlength="70"')+area('经验、问题或可借鉴做法','body')+submit('发布到演示社区','purple')));
}
function peersPage(){
  const group=store().cohort;
  const entries=Object.entries(engine.stores).filter(([,x])=>x.cohort===group).map(([id,x])=>{
    const r=report('store',id);
    const blocked=r.flag.includes('红线')||r.flag.includes('关键食安证据')||r.coverage/r.total<.75||r.score===null;
    return {id,name:x.name,r,blocked};
  });
  const read=x=>ui.ranking==='delta'?x.r.delta:x.r.score;
  const allowed=entries.filter(x=>!x.blocked&&Number.isFinite(read(x))).sort((a,z)=>read(z)-read(a));
  const rest=entries.filter(x=>!allowed.includes(x));
  return heading('门店对标与评比',group+' · 同周期使用整店视角。')
    +panel(sectionTitle('同组表现',b('评比规则','ranking-rules','','text'),period().range)
    +'<div class="filter-bar">'+b('按综合评分','rank','score','compact','aria-pressed="'+(ui.ranking==='score')+'"')+b('按改善幅度','rank','delta','compact','aria-pressed="'+(ui.ranking==='delta')+'"')+'</div>'
    +allowed.map((x,i)=>leader(x,String(i+1))).join('')+rest.map(x=>leader(x,'—')).join(''))
    +'<section class="section">'+sectionTitle('同业态门店做法')+'<div class="post-grid">'+content.peers.map(x=>featureCard(x,'peer')).join('')+'</div></section>'
    +panel('<div class="card-head">'+pictogram('trophy','lemon')+'<div><h3>团队认可</h3><p class="small muted">经验贡献和经复核的改善可以单独展示，保留适用条件。</p></div></div>'+b('查看本周带教认可','post','p3','compact'));
}
function leader(x,rank){
  const r=x.r;
  return '<div class="leader-row"><span class="rank">'+rank+'</span><div><h3>'+escape(x.name)+'</h3><p class="small muted">'+escape('证据 '+r.coverage+' / '+r.total+' · '+(x.blocked?r.flag:'综合 '+(r.score??'—')+' 分 · 较上期 '+signed(r.delta)+' 分'))+'</p></div>'
    +(x.blocked?stamp('暂缓参与','warn'):stamp(rank==='—'?'缺少可比上期':'可参与','good'))+'</div>';
}
function rankingRules(){
  show('同组评比规则','<p>按同区域、同业态、直营类型的示例组与同一周期计算。本页使用整店视角。按总分或同口径改善幅度排序。</p>'
    +evidence('<strong>参加条件</strong><p>有效评分覆盖率达到 75%，并且没有食安红线或关键食安缺证据。改善排序也需要可比较的上期数据。</p>','warn')
    +'<p class="small muted">示例只展示两家模拟门店。生产中的对标应使用批准的同组与发布范围，门店问题只交授权负责人。</p>');
}
function searchDialog(){
  const query=ui.query.toLowerCase();
  const result=[];
  if(query){
    for(const x of content.zones)if((x.name+x.detail+x.dim).toLowerCase().includes(query)) result.push([x.name,'工作工具','zone',x.id]);
    for(const x of Object.values(engine.specs))if((x.name+x.id+x.model).toLowerCase().includes(query)) result.push([x.name,'经营指标 · '+x.id,'metric',x.id]);
    for(const x of content.training)if((x.title+x.text).toLowerCase().includes(query)) result.push([x.title,'岗位微课','lesson',x.id]);
    for(const x of state.posts)if((x.title+x.text).toLowerCase().includes(query)) result.push([x.title,'门店社区','post',x.id]);
  }
  show('搜索门店工作',form('search',field('名称、维度或模型','query',ui.query)+submit('搜索'))
    +(query?'<div class="list">'+(result.slice(0,30).map(([name,meta,act,id])=>item(name,meta,b('打开',act,id,'compact'))).join('')||'<p class="muted">没有匹配结果。</p>')+'</div>':'<p class="small muted">试试出餐、卫生、排班或 MD-119。</p>'));
}
