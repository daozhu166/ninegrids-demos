
'use strict';

globalThis.NGAIOps = (() => {
  const watchRules = {
    speed: {id:'speed',name:'晚高峰出餐提醒',metric:'O3-04',source:'pos',op:'greater',limit:9,priority:'经营预警',dimension:'O3-04',model:'MD-119',zone:'flow',owner:'值班店长'},
    prime: {id:'prime',name:'主成本超目标',metric:'O1-02',source:'sales',op:'greater',limit:62,priority:'成本预警',dimension:'O1-02',model:'MD-015',zone:'money',owner:'店长'},
    safety: {id:'safety',name:'关键食安未闭环',metric:'O7-02',source:'inspection',op:'critical',priority:'食安红线',dimension:'O7-02',model:'MD-256',zone:'safety',owner:'食安负责人'}
  };
  const sources = {
    pos: {label:'POS / KDS',fresh:'2026-12-04 09:20 PT',covers:'订单、渠道、分段时长与高峰基线'},
    sales: {label:'周经营结账',fresh:'2026-12-02 08:30 PT',covers:'净销售、全口径人工和食材成本'},
    labor: {label:'排班与工时',fresh:'2026-12-04 08:00 PT',covers:'计划工时、覆盖缺口，姓名明细隔离'},
    inspection: {label:'巡检与整改',fresh:'2026-12-04 09:10 PT',covers:'检查记录、证据、关键项与复核'},
    reviews: {label:'顾客反馈',fresh:'2026-12-04 08:40 PT',covers:'渠道、时间、去标识内容'},
    inventory: {label:'库存与采购',fresh:'2026-12-04 08:10 PT',covers:'盘点、进货与标准用量，缺字段仍标记待补'},
    standards: {label:'品牌标准',fresh:'v1.3 · 西雅图 US',covers:'中文母版、术语表、已发布的地区标准'}
  };
  const recommendations = {
    market:{orders:[132,148,143,157],menuShare:.58,stock:52,supply:5,planned:17,perHour:8.5,floor:16},
    lake:{orders:[109,119,127,115],menuShare:.51,stock:42,supply:3,planned:16,perHour:8,floor:14}
  };
  const auditRows = {
    market:[
      {id:'MS-01',name:'冷藏效期',value:'已记录',evidence:false,critical:false,at:'11/30 10:05'},
      {id:'MS-02',name:'冷藏效期',value:'已记录',evidence:true,critical:false,at:'12/01 10:02'},
      {id:'MS-03',name:'冷藏效期',value:'已记录',evidence:true,critical:false,at:'12/02 10:04'},
      {id:'MS-04',name:'高峰交付',value:'延时',evidence:true,critical:false,at:'12/03 19:26'}
    ],
    lake:[
      {id:'LS-01',name:'冷藏效期',value:'待复核',evidence:true,critical:true,at:'12/04 08:52'},
      {id:'LS-02',name:'冷藏效期',value:'待复核',evidence:true,critical:false,at:'12/03 09:42'},
      {id:'LS-03',name:'开店清洁',value:'完成',evidence:true,critical:false,at:'12/04 09:20'}
    ]
  };
  const reviewRows = {
    market:[
      {id:'MR-01',channel:'地图平台',date:'12/03',text:'The ramen was good, but I waited a long time for pickup.'},
      {id:'MR-02',channel:'外卖平台',date:'12/03',text:'餐送到时汤洒了，袋子里都是汤。'},
      {id:'MR-03',channel:'店内问卷',date:'12/02',text:'等位还好，出餐等了很久。'},
      {id:'MR-04',channel:'外卖平台',date:'12/02',text:'订单备注没有看，收到的配菜不对。'},
      {id:'MR-05',channel:'地图平台',date:'12/01',text:'Friendly service and delicious broth.'},
      {id:'MR-06',channel:'店内问卷',date:'11/30',text:'取餐时等了很久，还漏了一个配菜。'}
    ],
    lake:[
      {id:'LR-01',channel:'地图平台',date:'12/03',text:'I waited for pickup and the food was still good.'},
      {id:'LR-02',channel:'店内问卷',date:'12/02',text:'担心对配料过敏，店员还在和后厨确认。'},
      {id:'LR-03',channel:'外卖平台',date:'12/01',text:'包装很整齐，取餐很快。'}
    ]
  };
  const localSops = {
    peak:{name:'晚高峰出餐分段',dimension:'O3-04',model:'MD-119',source:'品牌标准・v1.3',revision:'1.3',cn:'高峰前确认出餐工位和交付负责人。交付时核对订单号。记录各段用时和超出本店目标的订单。',terms:{en:['order number','handoff'],es:['número de pedido','entrega']},localized:{en:'Before peak, confirm the station and name the handoff lead. Match the order number at handoff. Record stage times and any orders that miss the store target.',es:'Antes del turno de alta demanda, confirme la estación y quién supervisa la entrega. Verifique el número de pedido al entregar. Registre los tiempos de cada etapa y los pedidos que superen la meta local.'}},
    safety:{name:'卫生与效期复核',dimension:'O7-02',model:'MD-256',source:'品牌标准・v1.3',revision:'1.3',cn:'开店前核对冷藏台账与效期标签。发现异常时记录位置、时间和原始数值，交食安负责人复核。',terms:{en:['use-by label','food safety lead'],es:['etiqueta de caducidad','responsable de inocuidad']},localized:{en:'Before opening, check the refrigeration log and use-by label. Record the location, time, and observed value of any exception and send it to the food safety lead for review.',es:'Antes de abrir, revise el registro de refrigeración y la etiqueta de caducidad. Anote el lugar, la hora y el valor observado de cada incidencia y envíelos al responsable de inocuidad para revisión.'}},
    coach:{name:'交叉培训与岗位签核',dimension:'O5-05',model:'MD-210',source:'品牌标准・v1.3',revision:'1.3',cn:'安排班次跟岗。教练示范后由学员独立操作。岗位主管确认达标、记录签核和复训日期。',terms:{en:['sign-off','refresher'],es:['validación','repaso']},localized:{en:'Schedule a supervised shift. Have the coach demonstrate and then let the trainee work independently. The station lead confirms performance and records sign-off and the refresher date.',es:'Programe un turno supervisado. Tras la demostración, la persona en formación trabaja de forma independiente. La persona responsable registra la validación y la fecha de repaso.'}}
  };
  const round = (v,n=1)=>Number(v.toFixed(n));
  const midpoint = values=>{
    const a=[...values].sort((x,y)=>x-y);
    const i=Math.floor(a.length/2);
    return a.length%2?a[i]:(a[i-1]+a[i])/2;
  };
  function checkWatch(rule, result, health){
    if(health!=='ready')return {status:'停算',reason:'来源数据已标记过期。先核对连接时间及口径。'};
    if(rule.op==='critical'&&result?.status==='红线')return {status:'触发',reason:'发现未复核关键项，保持原始异常记录。'};
    if(!result||result.value===null)return {status:'待补证',reason:'当前指标缺少有效数据。'};
    const hit=rule.op==='critical'?result.status==='红线':result.value>rule.limit;
    return {status:hit?'触发':'正常',reason:rule.op==='critical'?'检查是否存在未复核关键项。':'与门店演示阈值 '+rule.limit+' 比较。'};
  }
  function forecast(store, shift, planned){
    const input=recommendations[store];
    if(!input||!Number.isFinite(shift)||shift< -50||shift>50||!Number.isFinite(planned)||planned<0)return null;
    const factor=1+shift/100;
    const demand=Math.ceil(midpoint(input.orders)*factor);
    const low=Math.floor(Math.min(...input.orders)*factor);
    const high=Math.ceil(Math.max(...input.orders)*factor);
    const grossPrep=Math.ceil(demand*input.menuShare*1.05);
    const prep=Math.max(0,grossPrep-input.stock-input.supply);
    const labor=Math.max(input.floor,Math.ceil(demand/input.perHour*2)/2);
    return {demand,low,high,grossPrep,prep,labor,variance:round(labor-planned),input,shift,planned};
  }
  function auditFindings(rows){
    const findings=[];
    const grouped=new Map();
    for(const x of rows){
      if(x.critical)findings.push({id:x.id+'/critical',risk:'关键项',title:x.name+' · 关键项待复核',reason:'记录由当班人工标记，交地区食安负责人确认义务和处置。',rows:[x.id]});
      if(!x.evidence)findings.push({id:x.id+'/evidence',risk:'缺证据',title:x.name+' · 需补现场证据',reason:'上报记录未附验证材料。保留照片或记录后再复核。',rows:[x.id]});
      const key=x.name+'|'+x.value;
      const group=grouped.get(key)||[];
      group.push(x.id);
      grouped.set(key,group);
    }
    for(const [key, ids] of grouped){
      if(ids.length>=3)findings.push({id:ids.join('.')+'/pattern',risk:'巡检模式',title:key.split('|')[0]+' · 重复结果抽查',reason:'至少 3 条记录为同一检查项及结果。请抽样核查，重复结果也可能合理。',rows:ids});
    }
    return findings;
  }
  const classifiers = [
    ['食安与过敏原',/过敏|food poisoning|allergy|allergic|uncooked|变质/i],
    ['出餐与等待',/等待|等了|等了很久|出餐等|wait(ed|ing)?/i],
    ['漏错与准确性',/漏了|不对|收到的|missing|wrong/i],
    ['包装与配送',/洒了|漏汤|packag|spill/i],
    ['服务体验',/服务|service|店员/i]
  ];
  function topics(rows){
    const results=new Map();
    for(const row of rows){
      const matches=classifiers.filter(([,rx])=>rx.test(row.text)).map(([name])=>name);
      for(const name of matches.length?matches:['其他反馈']){
        const group=results.get(name)||[];
        group.push(row.id);
        results.set(name,group);
      }
    }
    return [...results].map(([name,ids])=>({name,ids})).sort((a,b)=>b.ids.length-a.ids.length);
  }
  function languageReview(text, terms){
    const missing=terms.filter(word=>!text.toLowerCase().includes(word.toLowerCase()));
    return {missing,pass:text.trim().length>=16&&!missing.length};
  }
  return {watchRules,sources,recommendations,auditRows,reviewRows,localSops,checkWatch,forecast,auditFindings,topics,languageReview};
})();
