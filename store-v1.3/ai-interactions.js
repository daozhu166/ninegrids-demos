
'use strict';

const workspaceActions={
  'v13-tab':ai13Navigate,
  'v13-data':ai13DataDialog,
  'v13-source-toggle':id=>{
    if(!aiEngine.sources[id])return;
    ai13Store().data[id]=ai13Health(id)==='ready'?'stale':'ready';
    update();ai13DataDialog();feedback(ai13Health(id)==='ready'?'已恢复演示来源':'已模拟来源过期');
  },
  'v13-watch-run':ai13RunWatch,
  'v13-digest':ai13Digest,
  'v13-rule':ai13RuleDialog,
  'v13-watch-draft':ai13DraftWatch,
  'v13-forecast-draft':ai13DraftForecast,
  'v13-capture':()=>ai13Capture(),
  'v13-capture-sample':()=>ai13Capture(true),
  'v13-record':ai13Record,
  'v13-audit-draft':ai13DraftAudit,
  'v13-review-topic':ai13TopicDetail,
  'v13-review-reply':ai13DraftReply,
  'v13-topic-draft':ai13DraftTopic,
  'v13-review-training':ai13DraftTraining,
  'v13-chat-brief':()=>ai13DraftConversation('brief'),
  'v13-sop-draft':ai13DraftSop,
  'v13-sop-release':ai13Release,
  'v13-receipt':ai13Receipt,
  'v13-sop-ack':id=>{
    const e=ai13State().standards.find(x=>x.id===id&&x.store===state.store);
    if(!e)return;
    if(ai13State().actor!=='manager'){feedback('请切换到值班店长进行门店回执。');return;}
    e.ack=true;
    e.ackAt=new Date().toISOString();
    update();ai13Release(id);feedback('已记录门店回执');
  }
};
const workspaceCommits={
  'v13-rule':(data,id)=>{
    const rule=ai13Rules().find(x=>x.id===id);
    const time=String(data.get('time'));
    if(!rule||!/^\d{2}:\d{2}$/.test(time))return;
    const override={enabled:data.has('enabled'),time};
    if(rule.op==='greater'){
      const limit=Number(data.get('limit'));
      if(!Number.isFinite(limit)||limit<0){feedback('请填有效阈值。');return;}
      override.limit=limit;
    }
    ai13Store().rules[id]=override;
    update('已保存演示监测配置',{close:true});
  },
  'v13-forecast':data=>{
    if(ai13Stale(['pos','labor']).length){feedback('来源过期，先恢复后重新测算。');return;}
    const shift=Number(data.get('shift')),planned=Number(data.get('planned'));
    if(!aiEngine.forecast(state.store,shift,planned)){feedback('请校验活动系数及工时。');return;}
    ai13Store().scenario={shift,planned,at:new Date().toLocaleString('zh-CN',{timeZone:'America/Los_Angeles'})+' PT'};
    update('已保存经理情景');
  },
  'v13-forecast-actual':data=>{
    const x=ai13Store().scenario;
    const actual=Number(data.get('actual'));
    if(!x||!Number.isInteger(actual)||actual<0)return;
    x.actual=actual;update('已保存事后结果');
  },
  'v13-capture':async data=>{
    const currentStore=state.store;
    const name=String(data.get('name')||'').trim(), value=String(data.get('value')||'').trim(), notes=String(data.get('notes')||'').trim();
    if(!name||!value||!notes){feedback('请完整记录项目、结果和事实说明。');return;}
    const photo=await ai13Photo(data.get('photo'));
    if(currentStore!==state.store||!sheet.open)return;
    const id='NG-'+freshId().slice(0,8);
    ai13Store().manual.push({id,name,value,notes,at:new Date().toLocaleString('zh-CN',{timeZone:'America/Los_Angeles'})+' PT',critical:data.has('critical'),evidence:data.has('evidence')||Boolean(photo),photo});
    update('已保存现场证据记录',{close:true});
  },
  'v13-request':ai13Request,
  'v13-decide':ai13Decide
};
function ai13Changed(node){
  const {id,value}=node;
  if(id==='v13-actor'){
    if(!ai13Actors[value])return true;
    ai13State().actor=value;
    update();
  }else if(id==='v13-channel'){
    ai13UI.searchReview=value;render();
  }else if(id==='v13-sop'){
    ai13UI.selectedSop=value;render();
  }else if(id==='v13-language'){
    ai13UI.lang=value;render();
  }else return false;
  document.getElementById(id)?.focus();
  return true;
}
