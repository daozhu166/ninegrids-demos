
'use strict';

function fromChoice(key,value,selector){
  state[key]=value;
  update();
  document.querySelector(selector)?.focus();
}
function freshId(){
  return globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2,9);
}
function toggleIn(collection,id){
  state[collection][id]=!state[collection][id];
  update();
  postDetail(id);
}
const actions={
  go,
  close:()=>sheet.close(),
  anchor:id=>document.getElementById(id)?.scrollIntoView({behavior:'auto',block:'start'}),
  expand:()=>{ui.expanded=!ui.expanded;render();document.querySelector('[data-action=expand]')?.focus();},
  'home-report':()=>{state.role='manager';state.period=latestPeriod;ui.report='all';persist();go('report');},
  role:id=>{
    if(!engine.roles[id])return;
    state.role=id;ui.report='all';update();
    document.querySelector('[data-action=role][data-value="'+id+'"]')?.focus();
  },
  'report-filter':id=>{ui.report=id;render();document.querySelector('[data-action=report-filter][data-value="'+id+'"]')?.focus();},
  'score-rules':scoreRules,
  metric:showMetric,
  'metric-edit':editMetric,
  'metric-reset':id=>{
    delete state.overrides[state.store+'/'+state.period+'/'+id];
    update();showMetric(id);feedback('已恢复演示输入及阈值');
  },
  'catalog-model':catalogModel,
  'catalog-tactic':catalogTactic,
  zone:zoneDetail,
  task:taskDetail,
  'work-filter':id=>{ui.work=id;render();},
  'draft-zone':id=>taskDraft(id),
  'draft-metric':id=>taskDraft(metricZones[id]||'shift',id),
  'draft-ai':ai13DraftConversation,
  'ai-intent':id=>{if(ui.view==='home')state.period=latestPeriod;aiIntent(id);},
  search:()=>{ui.query='';searchDialog();},
  notice:readNotice,
  'read-all':()=>{for(const item of content.notices)state.notices[item.id]=true;update('通知已标记为已读');},
  lesson,
  'lesson-done':id=>{state.lessons[id]=true;update();lesson(id);feedback('学习完成');},
  'show-sop':showSop,
  'ack-sop':()=>{state.sopAck=true;update();showSop();feedback('已确认此标准');},
  'feed-filter':id=>{ui.feed=id;render();},
  post:postDetail,
  like:id=>toggleIn('liked',id),
  bookmark:id=>toggleIn('bookmarks',id),
  compose,
  rank:id=>{ui.ranking=id;render();},
  'ranking-rules':rankingRules
};
const commits={
  'metric-edit':(data,id)=>{
    const spec=engine.specs[id];
    if(!spec)return;
    const target=Number(data.get('target')),alert=Number(data.get('alert'));
    const sensible=Number.isFinite(target)&&Number.isFinite(alert)&&(spec.direction==='lower'?target<alert:target>alert);
    if(!sensible){feedback('请校验目标和预警线的位置。');return;}
    const raw=Object.fromEntries(spec.fields.map(({key})=>{
      const text=String(data.get('raw-'+key)??'').trim();
      return [key,text===''?null:Number(text)];
    }));
    state.overrides[state.store+'/'+state.period+'/'+id]={target,alert,raw};
    update();showMetric(id);feedback('已按新输入重新计算');
  },
  'task-create':(data,value)=>{
    const [zone,metricId]=value.split('/');
    if(!zones[zone])return;
    const out=Object.fromEntries(['title','owner','time','note'].map(k=>[k,String(data.get(k)).trim()]));
    if(Object.values(out).some(x=>!x)){feedback('请填全任务、负责人、截止时间与执行要求。');return;}
    const observed=metricId?metric(metricId):null;
    const origin=observed?{range:period().range,display:observed.display,score:observed.score,model:engine.specs[metricId].model,version:'运营九宫格 1.3'}:null;
    state.tasks.unshift({id:freshId(),shop:state.store,zone,metric:metricId||'',origin,priority:'新建',status:'open',logs:[],...out});
    ui.work='open';
    const saved=persist();
    go('work');
    if(saved)feedback('已加入 '+store().name+' 待办');
  },
  'task-submit':(data,id)=>{
    const row=tasks().find(x=>x.id===id&&x.status==='open');
    const text=String(data.get('evidence')).trim();
    if(!row||!text){feedback('请填写执行与证据说明。');return;}
    row.evidence=text;
    row.status='pending';
    row.logs=[...(row.logs||[]),{title:'已提交复核',text}];
    ui.work='pending';
    update('已提交店长复核',{close:true});
  },
  'task-review':(data,id,sender)=>{
    const row=tasks().find(x=>x.id===id&&x.status==='pending');
    const text=String(data.get('review')).trim();
    if(!row||!text){feedback('请填写复核意见。');return;}
    if(row.guard==='regional'&&ai13State().actor!=='regional'){feedback('关键事项需由区域督导复核。请在审批台切换角色。');return;}
    row.status=sender?.value==='done'?'done':'open';
    row.logs=[...(row.logs||[]),{title:row.status==='done'?'复核通过':'退回补证',text}];
    ui.work=row.status;
    update(row.status==='done'?'复核通过，已关闭任务':'已退回补证',{close:true});
  },
  ai:data=>{
    const question=String(data.get('question')).trim();
    if(!question){feedback('请描述想处理的经营问题。');return;}
    ui.ai={id:inferQuestion(question),question};render();
    document.querySelector('.ai-answer')?.scrollIntoView({block:'nearest'});
  },
  search:data=>{ui.query=String(data.get('query')).trim();searchDialog();},
  reply:(data,id)=>{
    const x=state.posts.find(p=>p.id===id);
    const text=String(data.get('reply')).trim();
    if(!x||!text){feedback('请填写回复。');return;}
    x.replies.push({author:store().name+' · 店长',text});
    update();postDetail(id);feedback('回复已发布到演示讨论');
  },
  compose:data=>{
    const title=String(data.get('title')).trim(),text=String(data.get('body')).trim(),type=String(data.get('type'));
    if(!title||!text){feedback('请填写标题和内容。');return;}
    state.posts.unshift({id:freshId(),type,title,text,author:store().name+' · 店长',image:'crew',likes:0,replies:[]});
    ui.feed='全部';update('已发布到演示社区',{close:true});
  }
};
document.addEventListener('click',e=>{
  const node=e.target.closest('[data-action]');
  if(node&&!node.disabled)(actions[node.dataset.action]||workspaceActions[node.dataset.action])?.(node.dataset.value);
});
document.addEventListener('change',e=>{
  const node=e.target;
  if(ai13Changed(node))return;
  if(node.id==='store-picker')fromChoice('store',node.value,'#store-picker');
  if(node.id==='period')fromChoice('period',node.value,'#period');
});
document.addEventListener('submit',async e=>{
  if(!e.target.matches('[data-form]'))return;
  e.preventDefault();
  const submitter=e.submitter;
  if(submitter?.disabled)return;
  if(submitter)submitter.disabled=true;
  try {await (commits[e.target.dataset.form]||workspaceCommits[e.target.dataset.form])?.(new FormData(e.target),e.target.dataset.value,submitter);}
  catch(err){feedback(err.message||'暂时无法完成。可关闭此窗口后重新打开。');}
  finally{if(submitter?.isConnected)submitter.disabled=false;}
});
render();
