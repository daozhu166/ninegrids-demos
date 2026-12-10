
'use strict';

function ai13Forecast(){
  const stalled=ai13Unavailable(['pos','labor']);
  const prior=ai13Store().scenario;
  const base=aiEngine.recommendations[state.store];
  const confidence=ai13Stale(['pos','labor']).length;
  const f=!confidence&&aiEngine.forecast(state.store,prior?.shift??0,prior?.planned??base.planned);
  const actual=prior?.actual;
  return '<div class="twin"><section class="panel"><h2>备料与排班情景</h2><p class="muted">同曜日晚高峰订单分布为基准，输入预计增减与排定工时。备料扣除存量，到岗不得低于最低覆盖。</p>'
    +stalled+form('v13-forecast','<div class="field-grid">'+field('活动或客流调整（%）','shift',prior?.shift??0,'number','required min="-50" max="50" step="any"')+field('当前计划工时','planned',prior?.planned??base.planned,'number','required min="0" max="80" step="0.5"')+'</div>'
      +(confidence?'':submit('重新测算','purple')))
    +item('同曜日历史订单',base.orders.join(' / ')+' 单 · 同一门店 4 个样本')
    +item('备料系数','主推 SKU 订单占比 '+Math.round(base.menuShare*100)+'% · 演示缓冲 5% · 扣库存 '+base.stock+' 份与确认到货 '+base.supply+' 份')
    +item('工时口径',base.perHour+' 单 / 小时 · 最低覆盖 '+base.floor+' 小时 · 只给门店总工时')
    +ai13Evidence('O5-01','MD-183')+ai13Evidence('O6-06','MD-254')
    +'<div class="actions">'+b('查看护栏模型 MD-198','catalog-model','MD-198','compact')+'</div></section>'
    +panel('<h2>决策预览</h2>'+(f?'<div class="ai13-summary compact-grid"><div class="compare-cell"><small>预计订单</small><strong>'+f.demand+' 单</strong></div><div class="compare-cell"><small>补备料</small><strong>'+f.prep+' 份</strong></div><div class="compare-cell"><small>覆盖估算</small><strong>'+f.labor+' 小时</strong></div></div>'
    +evidence('<strong>情景范围 '+f.low+'–'+f.high+' 单</strong><p>按历史最小、最高样本随同一因素推算，不是统计置信区间。相对排定工时 '+signed(f.variance)+' 小时。</p>')
    +'<p class="small muted">出餐或体验正在恶化时保留人员覆盖。现场负责人复核后才可改变排班或备料。</p>'
    +(prior?item('已保存本店情景',prior.at,b('预览备料交接任务','v13-forecast-draft','','compact')):'<p class="small muted">确认输入后点「重新测算」，系统保存经理情景。</p>')
    +(prior?form('v13-forecast-actual',field('事后录入实际订单','actual',actual??'','number','required min="0" max="2000" step="1"')+submit('保存事后结果')):'')
    +(Number.isFinite(actual)?'<p class="small muted">基准绝对误差 '+Math.abs(aiEngine.forecast(state.store,0,f.planned).demand-actual)+' 单 · 经理情景绝对误差 '+Math.abs(f.demand-actual)+' 单。</p>':''):'<p class="muted">等待可用的订单与排班数据。</p>'))+'</div>';
}
function ai13AuditRows(){
  return [...(aiEngine.auditRows[state.store]||[]),...ai13Store().manual];
}
function ai13Audit(){
  const rows=ai13AuditRows();
  const stale=ai13Stale(['inspection']).length;
  const findings=stale?[]:aiEngine.auditFindings(rows);
  return '<div class="twin"><section class="panel">'+sectionTitle('本店巡检记录',b('补录现场发现','v13-capture','','purple'),'现场记录、证据与模型口径')
    +ai13Unavailable(['inspection'])
    +rows.map(x=>item(x.name,x.id+' · '+x.at+' · '+x.value,stamp(x.critical?'关键项':x.evidence?'有证据':'缺证据',x.critical?'bad':x.evidence?'mint':'warn')+b('看记录','v13-record',x.id,'compact'))).join('')
    +'</section>'+panel('<h2>需核对的发现</h2>'+(findings.length?findings.map(x=>item(x.title,x.rows.join(' / ')+' · '+x.reason,stamp(x.risk,x.risk==='关键项'?'bad':'warn')+b('预览整改','v13-audit-draft',x.id,'compact'))).join(''):'<p class="muted">'+(stale?'来源过期，暂停分析。':'本轮没有触发规则。')+'</p>')
    +ai13Evidence('O6-02','MD-236')+'<p class="small muted">规则标注需要复核的记录。重复结果不等于造假，关键项不得由 AI 自动关闭。</p>')+'</div>';
}
function ai13Record(id){
  const x=ai13AuditRows().find(i=>i.id===id);
  if(!x)return;
  const image=/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(x.photo||'')?'<img class="ai13-photo" alt="补录的现场照片" src="'+escape(x.photo)+'">':'';
  show(x.name, '<div class="line">'+stamp(x.id)+stamp(x.at)+'</div><p>'+escape(x.value)+'</p>'
    +'<p class="small muted">'+escape(x.notes||'该记录来自演示巡检批次。')+'</p>'
    +(image||evidence('<strong>证据</strong><p>'+escape(x.evidence?'现有演示记录标记为已附证据。':'当前无附件或验证说明。')+'</p>')));
}
function ai13Capture(sample=false){
  const excerpt=sample?'班前检查时，后厨二号冷藏柜有一个备用配料盒。标签缺失，请值班人员核实备料时间和原来记录。':'';
  show('补录现场发现', '<p class="small muted">可从转写样本开始填写，也可核对现场事实后手动补录。原型保留附件和说明。</p>'
    +b('使用语音转写样本','v13-capture-sample','','compact')
    +(sample?evidence('<strong>示例转写</strong><p>'+escape(excerpt)+'</p>'):'')
    +form('v13-capture',field('检查项目','name','冷藏效期')+field('现场结果','value',sample?'标签缺失':'待复核')+area('位置、时间和观察说明','notes',excerpt)
     +'<label class="field"><span>照片（可选，500 KB 内）</span><input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label>'
     +'<label class="check-label"><input type="checkbox" name="evidence">说明中含可复核的原始证据</label>'
     +'<label class="check-label"><input type="checkbox" name="critical">负责人标记为关键项，需升级复核</label>'+submit('保存现场记录')));
}
function ai13Photo(file){
  if(!file?.size)return Promise.resolve('');
  if(file.size>512000||!['image/png','image/jpeg','image/webp'].includes(file.type))return Promise.reject(new Error('请选择 500 KB 以内的 JPG、PNG 或 WebP。'));
  return new Promise((resolve,reject)=>{
    const r=new FileReader();
    r.onload=()=>resolve(String(r.result));
    r.onerror=()=>reject(new Error('无法读取照片，请重新选择。'));
    r.readAsDataURL(file);
  });
}
function ai13ReviewRows(){
  return (aiEngine.reviewRows[state.store]||[]).filter(x=>ai13UI.searchReview==='all'||x.channel===ai13UI.searchReview);
}
function ai13Reviews(){
  const stale=ai13Stale(['reviews']).length;
  const items=stale?[]:ai13ReviewRows();
  const groups=aiEngine.topics(items);
  return '<div class="twin"><section class="panel">'+sectionTitle('本店顾客原声',stamp(items.length+' 条样本'),'11/30–12/03 · 去标识演示数据')
    +'<label class="field"><span>反馈渠道</span><select id="v13-channel">'+opt({all:'全部渠道','地图平台':'地图平台','外卖平台':'外卖平台','店内问卷':'店内问卷'},ai13UI.searchReview,x=>x)+'</select></label>'
    +ai13Unavailable(['reviews'])
    +items.map(x=>item(x.text,x.id+' · '+x.channel+' · '+x.date,b('拟回复','v13-review-reply',x.id,'compact'))).join('')
    +'</section>'+panel('<h2>反馈主题</h2>'+(groups.length?groups.map(g=>item(g.name,g.ids.length+' / '+items.length+' 条反馈 · '+g.ids.join(' / '),b('看归因与动作','v13-review-topic',g.name,'compact'))).join(''):'<p class="muted">本范围暂无可分析的反馈。</p>')
    +'<p class="small muted">一条反馈可属于多个主题。词项命中用于排查，成因需现场核实。顾客回复草稿需审批。</p>'+ai13Evidence('O3-03','MD-114'))+'</div>';
}
function ai13TopicDetail(name){
  if(ai13Health('reviews')!=='ready')return;
  const rows=ai13ReviewRows();
  const group=aiEngine.topics(rows).find(x=>x.name===name);
  if(!group)return;
  const reason=name==='出餐与等待'?'将留言与堂食或取餐分段时长对齐，查看出餐与交付，而后复测。':name==='食安与过敏原'?'保留原文并升级安全负责人，确认当事人反馈。':'先按渠道、班次和设备或操作记录核对，再确定相应改进。';
  show(name,ai13Evidence('O3-03','MD-114')+evidence('<strong>下一步</strong><p>'+escape(reason)+'</p>')
    +rows.filter(x=>group.ids.includes(x.id)).map(x=>item(x.text,x.id+' · '+x.channel)).join('')
    +'<div class="actions">'+b('预览反馈改进任务','v13-topic-draft',name,'dark')+(name==='出餐与等待'?b('预览定向补训','v13-review-training',name,'compact'):'')+'</div>');
}
function ai13Sop(){
  const active=aiEngine.localSops[ai13UI.selectedSop];
  const saved=ai13State().standards.filter(x=>x.store===state.store);
  return '<div class="twin"><section class="panel">'+sectionTitle('地区语言与标准草稿',stamp('EN-US / ES-US'),'术语查验 · 标准审核 · 门店回执')
    +'<div class="field-grid"><label class="field"><span>中文标准母版</span><select id="v13-sop">'+opt(aiEngine.localSops,ai13UI.selectedSop)+'</select></label>'
    +'<label class="field"><span>目标语言</span><select id="v13-language">'+opt(ai13Languages,ai13UI.lang,x=>x)+'</select></label></div>'
    +ai13Unavailable(['standards'])+evidence('<strong>'+escape(active.name)+'</strong><p>'+escape(active.cn)+'</p>')
    +'<p class="small muted">原型使用预制译稿，支持编辑和术语验证。实际发布前基于地区政策和术语表复核。</p>'
    +ai13Evidence('O9-04','MD-352')+(ai13Health('standards')==='ready'?b('生成可编辑地区草稿','v13-sop-draft','','purple'):'')
    +'</section>'+panel('<h2>已发布到原型的版本</h2>'+(saved.length?saved.map(x=>item(x.name,x.version+' · '+ai13Languages[x.lang],stamp(x.ack?'门店已确认':'待门店回执',x.ack?'mint':'warn')+b('打开发布内容','v13-sop-release',x.id,'compact'))).join(''):'<p class="muted">当前店还没有获批的地区文本。</p>'))+'</div>';
}
function ai13Release(id){
  const e=ai13State().standards.find(x=>x.id===id&&x.store===state.store);
  if(!e)return;
  show(e.name+' · '+e.version,'<div class="line">'+stamp(ai13Languages[e.lang])+stamp(e.ack?'已确认':'待回执')+'</div>'
    +evidence('<strong>中文母版</strong><p>'+escape(e.cn)+'</p>')
    +'<p lang="'+e.lang+'">'+escape(e.text)+'</p><p class="small muted">'+escape(e.editor+' · '+e.time)+'</p>'
    +b(e.ack?'已确认此版本':'门店确认已读','v13-sop-ack',id,'dark',e.ack?'disabled':''));
}
