
'use strict';

function ai13Queue(){
  const all=ai13State();
  const records=ai13ActiveQueue();
  return '<div class="twin"><section class="panel">'+sectionTitle('动作审批与回执',stamp(records.filter(x=>x.status==='pending').length+' 待审批'),'按本店查看申请、审核身份与执行结果')
    +'<label class="field"><span>演示审批角色</span><select id="v13-actor">'+opt(ai13Actors,all.actor,x=>x)+'</select></label>'
    +evidence('<strong>审批分工</strong><p>店长发起。区域督导复核店务、关键项和顾客回复。标准审核员审批地区 SOP，门店收到版本后确认。</p>')
    +records.map(x=>item(x.title,ai13ActionTypes[x.type]+' · '+ai13Actors[x.reviewer]+' · '+x.at,stamp(ai13Status[x.status],x.status==='pending'?'warn':x.status==='rejected'?'bad':'mint')+b('查看审批与回执','v13-receipt',x.id,'compact'))).join('')
    +(!records.length?'<p class="muted">当前门店暂无申请，可从监测、巡检、反馈或多语标准生成。</p>':'')
    +'</section>'+panel('<h2>动作范围</h2>'+item('内部任务','地区审批后创建到本店待办，留存来源证据与时点。')
    +item('顾客回复','审批后保留草稿与回执，示例环境不发送外部消息。')
    +item('标准发布','审批后写入原型标准库，门店可查看地区版本并确认。')
    +item('外部系统','POS、排班和评论平台连接均使用演示状态。'))+'</div>';
}
function ai13Draft(data){
  if(ai13State().actor!=='manager'){
    feedback('请在审批台切换至值班店长后发起申请。');return;
  }
  if(ai13Stale(data.sources).length){
    feedback('数据来源已过期，先核对数据再生成申请。');return;
  }
  ai13UI.pendingDraft={...data,store:state.store,reviewer:data.type==='sop'?'editor':'regional',from:'manager'};
  const target=data.type==='sop'?ai13Languages[data.lang]:data.type==='reply'?data.where:'本店待办';
  show('动作预览 · '+data.title,
    '<div class="line">'+stamp(ai13ActionTypes[data.type])+stamp('范围 '+store().name)+stamp('目的 '+target)+'</div>'
    +ai13Evidence(data.dimension,data.model)
    +evidence('<strong>输入证据</strong><p>'+escape(data.evidence)+'</p>')
    +(data.type==='sop'?'<p class="small muted">发布版本保留中文母版。必检术语 '+escape(data.terms.join(' / '))+'</p>':'')
    +form('v13-request',area(data.type==='sop'?'可编辑译稿':data.type==='reply'?'可编辑回复':'可编辑任务要求','body',data.body)
      +'<p class="small muted">提交给 '+ai13Actors[ai13UI.pendingDraft.reviewer]+'。生效动作以审批与回执为准。</p>'+submit('提交审批','purple')));
}
function ai13Request(data){
  const draft=ai13UI.pendingDraft;
  const body=String(data.get('body')).trim();
  if(!draft||draft.store!==state.store||ai13State().actor!==draft.from||!body)return;
  if(ai13Stale(draft.sources).length){feedback('来源已过期，暂停提交。');return;}
  if(draft.type==='sop'){
    const check=aiEngine.languageReview(body,draft.terms);
    if(!check.pass){feedback(check.missing.length?'需要补回术语 '+check.missing.join(' / '):'请提供完整的地区文本。');return;}
  }
  const key=draft.type==='sop'?draft.key+'/'+body:draft.key;
  const storeRecords=ai13ActiveQueue();
  if(storeRecords.some(x=>x.key===key&&x.status!=='rejected')){
    feedback('相同证据或版本已有申请，请在审批台查看。');return;
  }
  ai13State().queue.unshift({...draft,key,body,id:freshId(),status:'pending',at:new Date().toLocaleString('zh-CN',{timeZone:'America/Los_Angeles'})+' PT'});
  ai13UI.pendingDraft=null;
  ai13Navigate('queue');
  feedback(persist()?'已提交审批':'审批草稿保留在当前页面');
}
function ai13Receipt(id){
  const row=ai13ActiveQueue().find(x=>x.id===id);
  if(!row)return;
  const actor=ai13State().actor, can=actor===row.reviewer&&actor!==row.from;
  const active=row.status==='pending';
  const stale=ai13Stale(row.sources).length;
  const outcome=row.type==='task'?'批准并创建任务':row.type==='sop'?'批准并发布原型版':'审核通过并保留回复草稿';
  let next='';
  if(active&&can){
    next=form('v13-decide',area('审批意见','comment')+
      (row.type==='sop'?'<label class="check-label"><input type="checkbox" name="verified">已核对母版、地区术语和适用范围</label>':'')
      +'<div class="actions"><button class="btn dark" name="decision" value="accept" '+(stale?'disabled':'')+'>'+outcome+'</button><button class="btn" name="decision" value="reject">退回修改</button></div>',id);
  }
  if(active&&!can)next=evidence('<strong>当前是 '+ai13Actors[actor]+'</strong><p>切换到 '+ai13Actors[row.reviewer]+' 可以审批这项动作。</p>','warn');
  show(row.title,'<div class="line">'+stamp(ai13Status[row.status])+stamp(ai13ActionTypes[row.type])+stamp(store().name)+'</div>'
    +ai13Evidence(row.dimension,row.model)
    +evidence('<strong>来源证据</strong><p>'+escape(row.evidence)+'</p>')
    +'<div class="compare-cell"><small>申请内容</small><p>'+escape(row.body)+'</p></div>'
    +(row.receipt?evidence('<strong>回执 '+escape(row.receipt)+'</strong><p>'+escape(row.approvalBy+' · '+row.resolvedAt+' · '+row.comment)+'</p>','good'):'')
    +(row.taskId?b('打开已创建的任务','task',row.taskId,'compact'):'')+(row.standardId?b('打开 SOP 发布版本','v13-sop-release',row.standardId,'compact'):'')
    +(active&&stale?ai13Unavailable(row.sources):'')+next);
}
function ai13Decide(data,id,sender){
  const row=ai13ActiveQueue().find(x=>x.id===id&&x.status==='pending');
  const actor=ai13State().actor;
  if(!row||actor!==row.reviewer||actor===row.from)return;
  const comment=String(data.get('comment')).trim();
  if(!comment){feedback('请填写审批意见。');return;}
  const accept=sender?.value==='accept';
  if(accept&&ai13Stale(row.sources).length){feedback('输入来源过期，暂停执行。');return;}
  if(accept&&row.type==='sop'&&(!data.has('verified')||!aiEngine.languageReview(row.body,row.terms).pass)){
    feedback('请完成母版与地区术语复核。');return;
  }
  row.comment=comment;row.approvalBy=ai13Actors[actor];
  row.resolvedAt=new Date().toLocaleString('zh-CN',{timeZone:'America/Los_Angeles'})+' PT';
  if(!accept){
    row.status='rejected';row.receipt='已记录退回原因';
  } else if(row.type==='task'){
    const id=freshId();
    state.tasks.unshift({id,title:row.title,note:row.body,owner:row.owner||'值班店长',time:'下一班待核对',zone:row.zone,lessonId:row.lessonId||'',priority:'AI 跟进',shop:row.store,status:'open',metric:engine.specs[row.dimension]?row.dimension:'',guard:row.critical?'regional':'',origin:{range:row.range,display:row.evidence,score:null,model:row.model,version:'运营九宫格 1.3'},logs:[]});
    row.taskId=id;row.status='executed';row.receipt='本店内部任务已创建';
  } else if(row.type==='sop'){
    const existing=ai13State().standards.filter(x=>x.store===state.store&&x.sop===row.sop&&x.lang===row.lang).length;
    const id=freshId();
    ai13State().standards.unshift({id,store:state.store,sop:row.sop,lang:row.lang,name:row.title,cn:row.cn,text:row.body,version:'1.3.'+(existing+1),editor:row.approvalBy,time:row.resolvedAt,ack:false});
    row.standardId=id;row.status='published';row.receipt='地区标准已发布到演示店';
  } else {
    row.status='reviewed';row.receipt='回复草稿通过审核，等待授权外部流程';
  }
  update();
  ai13Receipt(row.id);
  feedback(accept?'审批已记录':'退回原因已记录');
}
function ai13Navigate(value){
  if(!ai13Tabs[value])return;
  ai13UI.tab=value;go('ai');
}
function ai13DraftWatch(value){
  const local=ai13Store();
  const signal=local.lastRun?.checks.find(x=>x.id===value&&x.status==='触发');
  const rule=ai13Rules().find(x=>x.id===value);
  if(!signal||!rule)return;
  if(!rule.enabled||signal.config!==rule.time||signal.limit!==rule.limit){feedback('规则有更新，先重新试运行。');return;}
  ai13Draft({type:'task',key:'watch/'+value+'/'+local.lastRun.range+'/'+(signal.limit??'critical'),title:rule.name+' · 复核',dimension:rule.dimension,model:rule.model,zone:rule.zone,owner:rule.owner,
    sources:[rule.source],evidence:local.lastRun.range+' · '+signal.display+' · '+signal.reason,range:local.lastRun.range,critical:rule.op==='critical',
    body:rule.op==='critical'?'保留原始证据，交食安负责人及区域负责人复核；验证后补充处理和再检查记录。':'核对原始指标、渠道和目标，排查可能原因并记录复测条件。'});
}
function ai13DraftForecast(){
  const v=ai13Store().scenario;
  if(!v)return;
  const f=aiEngine.forecast(state.store,v.shift,v.planned);
  if(!f)return;
  ai13Draft({type:'task',key:'forecast/'+v.at,title:'晚高峰备料与覆盖确认',dimension:'O6-06',model:'MD-254',zone:'flow',owner:'值班店长',sources:['pos','labor'],range:'晚高峰 · 4 个同曜日样本',
    evidence:'历史 '+f.input.orders.join(' / ')+' 单 · 经理情景 '+signed(v.shift)+'% · 计划 '+v.planned+' 小时',
    body:'核对存量与到货，建议补备料 '+f.prep+' 份，预计 '+f.demand+' 单。复核岗位覆盖 '+f.labor+' 小时。确认后记录实际消耗、实际订单和异常。'});
}
function ai13DraftAudit(id){
  const x=aiEngine.auditFindings(ai13AuditRows()).find(y=>y.id===id);
  if(!x)return;
  const critical=x.risk==='关键项', dim=critical?'O7-02':'O6-02';
  ai13Draft({type:'task',key:'audit/'+id,title:x.title,dimension:dim,model:critical?'MD-276':'MD-236',zone:'safety',owner:critical?'食安负责人':'值班店长',sources:['inspection'],range:'本店巡检记录',evidence:x.rows.join(' / ')+' · '+x.reason,
    body:'回看 '+x.rows.join(' / ')+' 的现场记录。'+x.reason+' 写明责任、证据与复核结果。',critical});
}
function ai13DraftReply(id){
  const x=ai13ReviewRows().find(a=>a.id===id);
  if(!x)return;
  const english=/[a-z]{3}/i.test(x.text);
  ai13Draft({type:'reply',key:'review-response/'+id,title:'顾客回复 · '+id,dimension:'O3-02',model:'MD-107',where:x.channel,sources:['reviews'],range:x.date,evidence:x.id+' · '+x.channel+' · '+x.text,
    body:english?'Thank you for letting us know. Our store team would like to confirm what happened. If you are comfortable, please use our official support channel so we can follow up.':'感谢反馈。门店团队希望核实当时的情况。若您方便，请通过门店官方渠道联系我们，以便跟进。'});
}
function ai13DraftTopic(name){
  const topic=aiEngine.topics(ai13ReviewRows()).find(x=>x.name===name);
  if(!topic)return;
  const critical=name==='食安与过敏原';
  ai13Draft({type:'task',key:'review-topic/'+topic.ids.join('/')+'/'+name,title:'顾客反馈改进 · '+name,dimension:'O3-03',model:'MD-114',zone:'review',owner:critical?'食安负责人':'前厅主管',
    sources:['reviews'],range:'11/30–12/03 · 本店',evidence:topic.ids.join(' / ')+' · '+topic.ids.length+' 条样本',
    body:critical?'保留顾客原始反馈。核对沟通记录并转食安负责人，不在公开回复给出未经核对的承诺。':'核对渠道和班次。抽样核查反馈与门店执行记录，提出一项改善动作并观察下期同主题变化。',critical});
}
function ai13DraftSop(){
  const id=ai13UI.selectedSop, lang=ai13UI.lang;
  const x=aiEngine.localSops[id];
  ai13Draft({type:'sop',key:'sop/'+id+'/'+lang+'/'+x.revision,title:x.name,dimension:'O9-04',model:'MD-352',sop:id,lang,cn:x.cn,terms:x.terms[lang],sources:['standards'],range:'西雅图 US · 地区发布',
    evidence:x.source+' · '+x.dimension+' '+x.model+' · '+x.cn,body:x.localized[lang]});
}

function ai13DraftTraining(theme){
  if(theme!=='出餐与等待')return;
  const group=aiEngine.topics(ai13ReviewRows()).find(x=>x.name===theme);
  if(!group)return;
  ai13Draft({type:'task',key:'training/peak/'+group.ids.join('/'),title:'对出餐等待问题安排定向补训',dimension:'O5-05',model:'MD-210',zone:'learn',owner:'门店岗位主管',lessonId:'peak',
    sources:['reviews','standards'],range:'11/30–12/03 · 本店',evidence:group.ids.join(' / ')+' · '+group.ids.length+' 条等待反馈，关联《晚高峰出餐分段》',
    body:'请前厅和交付岗位完成《晚高峰出餐分段》。主管安排实操演练、记录确认人及结果。下一个同口径经营周复查出餐 P90 和等待主题比率。'});
}
function ai13DraftConversation(id){
  if(id==='brief'){
    ai13Draft({type:'task',key:'brief-task/'+state.period,title:'复核班前交接重点',dimension:'O6-03',model:ai13Model('O6-03'),zone:'handoff',owner:'值班店长',
      sources:['pos','inspection'],range:period().range,evidence:'当前门店开放任务 '+tasks().filter(x=>x.status==='open').length+' 项 · '+period().range,
      body:'按本店班前简报，确认当班岗位及异常交接，注明未完成项和下一班责任人。'});return;
  }
  const option=aiOptions[id];
  if(!option)return;
  const allSources={peak:['pos'],crew:['pos','labor'],food:['inspection'],stock:['inventory'],cost:['sales'],voice:['reviews'],train:['standards']};
  const m=metric(option.metric), d=engine.specs[option.metric];
  ai13Draft({type:'task',key:'chat/'+id+'/'+state.period,title:'跟进 · '+option.name,dimension:d.dimension,model:d.model,zone:option.zone,owner:option.role,
    sources:allSources[id]||['pos'],range:period().range,evidence:period().range+' · '+m.display+' · '+m.status+' · '+option.gap,body:option.action,critical:option.zone==='safety'&&m.status==='红线'});
}
