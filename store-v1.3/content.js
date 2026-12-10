
'use strict';

window.NGContent = {
  zones: [
    {id:'shift', name:'开闭店', icon:'calendar', tone:'peach', group:'当班店务', dim:'O6-03', detail:'开店检查、班前准备、岗位交接、打烊检查与例外上报。', checklist:['核对开店清单和班前备料','交接未关闭事项','复核打烊责任人']},
    {id:'crew', name:'人员排班', icon:'users', tone:'lilac', group:'人员与培训', dim:'O5-01', detail:'高峰岗位覆盖、请假交接、顶岗替班、人效和管理者排班。', checklist:['核对晚高峰岗位和实际到岗','确认替班与交叉训练人员','记录缺口并交给值班经理']},
    {id:'safety', name:'卫生食安', icon:'shield', tone:'mint', group:'卫生与现场', dim:'O7-01', detail:'每日食安、清洁消毒、冷链温控、效期、过敏原、证照和应急。', checklist:['核对同班次食安检查证据','记录异常和责任人','提交区域食安负责人复核']},
    {id:'inventory', name:'库存盘点', icon:'box', tone:'lemon', group:'食材与供应', dim:'O8-05', detail:'周盘点、理论与实际成本差、前置备料、损耗和临期。', checklist:['对齐盘点时间与周销售口径','复核盘点差异和异常调拨','提交复盘附件']},
    {id:'flow', name:'出餐动线', icon:'timer', tone:'peach', group:'当班店务', dim:'O3-04', detail:'按渠道看出餐速度，拆分订单、制作、出餐与交付等环节。', checklist:['区分堂食、自提和外卖样本','记录高峰分段用时','同时核对订单准确率']},
    {id:'review', name:'客诉口碑', icon:'message', tone:'rose', group:'顾客与增长', dim:'O3-02', detail:'差评分类、客诉补救、问题升级、回访和复发验证。', checklist:['分类差评与客诉','核对回复权限和处理时限','记录结果与复发原因']},
    {id:'learn', name:'培训认证', icon:'book', tone:'lilac', group:'人员与培训', dim:'O5-05', detail:'上岗培训、岗位认证、交叉培训、复训和到期提醒。', checklist:['筛查待认证岗位','安排班次带教','核对上岗签字']},
    {id:'menu', name:'菜单品控', icon:'bowl', tone:'peach', group:'当班店务', dim:'O4-03', detail:'标准配方、份量、温度、过敏原标注和上新执行。', checklist:['抽查标准配方与份量','核对新版菜单回执','归档异常抽查']},
    {id:'money', name:'经营报表', icon:'chart', tone:'mint', group:'经营与复盘', dim:'O1-01', detail:'周度单店 P&L、净销售、渠道利润、主成本和预算偏差。', checklist:['核对同一营业周和币种','确认主成本数据覆盖','标记预估值与待补项']},
    {id:'equipment', name:'设备报修', icon:'tool', tone:'sky', group:'卫生与现场', dim:'O6-05', detail:'设备台账、预防性维护、故障与备用方案。', checklist:['标记设备是否影响营业','记录型号、位置与照片','跟踪维修并重新验收']},
    {id:'supply', name:'订货验收', icon:'truck', tone:'lemon', group:'食材与供应', dim:'O8-07', detail:'订货、配送、进货验收、缺货与备用供应。', checklist:['核对配送批次与温控记录','确认缺货对菜品的影响','记录收货验收结果']},
    {id:'audit', name:'巡店整改', icon:'checklist', tone:'sky', group:'卫生与现场', dim:'O6-02', detail:'巡店问题、责任、期限、整改证据与区域复核。', checklist:['确认问题严重级别与负责人','补录现场证据','提交复核或补证']},
    {id:'grow', name:'营销会员', icon:'target', tone:'rose', group:'顾客与增长', dim:'O2-02', detail:'会员、复购、本地活动、外卖曝光和营业时段。', checklist:['核对活动与门店负责区','标记会员数据能否对照','检查折扣与复购变化']},
    {id:'handoff', name:'值班交接', icon:'calendar', tone:'lilac', group:'当班店务', dim:'O6-03', detail:'按班次交接现场异常、待补证据、设备和物料。', checklist:['整理未关事项','指派下一班负责人','确认对方回执']},
    {id:'standard', name:'标准文件', icon:'files', tone:'mint', group:'人员与培训', dim:'O9-04', detail:'总部标准、地区译稿、门店适用版本和已读记录。', checklist:['核对标准地区与生效日','确认当前版 SOP','登记旧版疑问']},
    {id:'data', name:'数据质量', icon:'chart', tone:'sky', group:'经营与复盘', dim:'O6-08', detail:'POS、排班、库存和巡检录入的缺失、延迟与口径差异。', checklist:['标记数据缺口和时间范围','分配核对责任人','数据补齐后复算']},
    {id:'license', name:'证照应急', icon:'shield', tone:'lemon', group:'卫生与现场', dim:'O7-07', detail:'证照到期、职业安全、召回预案和紧急升级联系人。', checklist:['核对证件主体和到期时间','确认主管联系人','登记待专业人员核验的事项']},
    {id:'compare', name:'门店对标', icon:'trophy', tone:'rose', group:'经营与复盘', dim:'O9-01', detail:'按区域、业态、门店成熟度和证据覆盖对标。', checklist:['确认同组可比范围','核对缺失与关键异常','记录可借鉴的行动']},
    {id:'visit', name:'区域督导', icon:'message', tone:'sky', group:'经营与复盘', dim:'O9-02', detail:'巡店辅导、整改复核、复盘日历和升级。', checklist:['预约区域辅导','提交证据与当前问题','记录跟进时间']},
    {id:'promo', name:'新品与外卖', icon:'bowl', tone:'peach', group:'顾客与增长', dim:'O4-06', detail:'新品准备、外卖适配、打包品质、平台上架和渠道利润。', checklist:['核对包装与出餐时效','检查平台菜单版本','记录售罄和顾客反馈']}
  ],
  notices: [
    {id:'n1', type:'食安提醒', title:'冷藏效期记录需复核', text:'晚班前核对冷藏记录缺项，补录后交区域食品安全负责人复核。', time:'今天 09:20', tone:'peach', zone:'safety'},
    {id:'n2', type:'总部制度', title:'《晚高峰出餐与交付》v1.3 已发布', text:'新增出餐与交付两个节点的核对清单。请本周完成值班主管回执。', time:'今天 08:45', tone:'lilac', zone:'standard'},
    {id:'n3', type:'区域学习', title:'两店联学 · 高峰出餐分段实录', text:'湖滨店分享工位重新分配、安排交付角色及记录分段时长的经验。', time:'昨天', tone:'mint', zone:'flow'}
  ],
  tasks: [
    {id:'t1', title:'复核冷藏效期记录缺项', owner:'后厨主管', time:'今日 15:30', zone:'safety', metric:'O7-02', note:'检查当班冷藏柜台账，记录遗漏字段、处置和复核人。', priority:'优先', shop:'market', status:'open'},
    {id:'t2', title:'完成晚高峰班前排班核对', owner:'值班店长', time:'今日 16:30', zone:'crew', metric:'O5-02', note:'对照晚高峰预计订单，确认面档、配菜、传菜和替班人员。', priority:'今日', shop:'market', status:'open'},
    {id:'t3', title:'抽查堂食出餐分段用时', owner:'前厅主管', time:'今日 20:15', zone:'flow', metric:'O3-04', note:'记录同一口径下单、制作完成、交付；同时记录准确率。', priority:'今日', shop:'market', status:'open'},
    {id:'t4', title:'回填前日采购验收与盘点差异', owner:'后厨主管', time:'明日 11:00', zone:'inventory', metric:'O8-01', note:'用同一库存周期对齐采购、盘点和配方销售记录。', priority:'待补数', shop:'market', status:'open'},
    {id:'t5', title:'记录高峰窗口对照样本', owner:'值班店长', time:'今日 20:15', zone:'flow', metric:'O3-04', note:'保留分渠道时间分布以及订单准确记录。', priority:'今日', shop:'lake', status:'open'}
  ],
  training: [
    {id:'peak', title:'晚高峰出餐分段', theme:'交付动线', duration:'6 分钟', icon:'timer', tone:'lilac', dim:'O3-04', text:'统一各阶段时间戳。记录下单、制作完成和交付，按渠道对照 P50 和 P90。发现拥堵先用分段记录核查。', steps:['区分堂食、自提和外卖','检查 POS 与 KDS 时间戳对应','观察速度与准确率同时变化'], image:'kitchen'},
    {id:'food', title:'开店前卫生点检', theme:'卫生食安', duration:'8 分钟', icon:'shield', tone:'mint', dim:'O7-01', text:'用品牌当前食安 SOP 做例行检查。记录项目、时间、位置、结果和必要证据，异常交负责人处理。', steps:['确认适用版本和门店范围','按岗位分配检查责任','高优先异常保留整改与复核'], image:'crew'},
    {id:'coach', title:'新人跟班与岗位签核', theme:'岗位带教', duration:'5 分钟', icon:'users', tone:'peach', dim:'O5-05', text:'先核对员工对应岗位课程，再安排跟班和示范。跟班完成应有签核人和记录。', steps:['确定本班带教岗位','安排示范和自主操作','核对签核和下次复训日期'], image:'crew'},
    {id:'stock', title:'周盘点与 AvT 补证', theme:'成本管理', duration:'9 分钟', icon:'box', tone:'lemon', dim:'O8-01', text:'统一盘点时点、规格、单位、采购与配方销量，区分损耗、分份、录入及调拨导致的差异。', steps:['检查盘点时间和 POS 周窗口','用销售和标准配方推导理论量','核对实际并记录调查顺序'], image:'kitchen'}
  ],
  peers: [
    {id:'lake', title:'湖滨店', subtitle:'西雅图 · 快休闲同组', example:'用分段计时找出交付拥堵', image:'store', post:'p1'},
    {id:'market', title:'市中心店', subtitle:'西雅图 · 快休闲同组', example:'建立备料与证据交接例会', image:'crew', post:'p4'}
  ],
  posts: [
    {id:'p1', type:'门店案例', title:'晚高峰到底堵在哪一段？', text:'湖滨店试了 3 天分段采样。把下单、制作完成和交付分开记录，交付岗位独立后再看 P90 和订单准确率。分享给准备做同口径试验的门店。', author:'湖滨店运营组', image:'store', likes:18, dim:'O3-04', replies:[{author:'值班主管', text:'同样按渠道拆开，有助于对比。'}]},
    {id:'p2', type:'实操问答', title:'跨班次的冷链记录怎么交接？', text:'早晚班用同一张检查表如何标注责任人？欢迎交流温控补记录和复核方式。', author:'区域食品安全组', image:'kitchen', likes:9, dim:'O7-02', replies:[]},
    {id:'p3', type:'门店荣誉', title:'本周带教团队 · 湖滨店', text:'交叉培训由岗位主管现场签核，分享如何安排不影响高峰的带教班次。', author:'NineGrids 门店学习', image:'crew', likes:24, dim:'O5-05', replies:[]},
    {id:'p4', type:'门店案例', title:'备料交接，把异常写进下一个班次', text:'门店在交接表记录备料缺口、核对人、当班风险和下一班复核要求。用了两周后讨论表格是否应再精简。', author:'市中心店值班组', image:'kitchen', likes:13, dim:'O6-03', replies:[]}
  ],
  intents: [
    {id:'peak', name:'拆解出餐异常', icon:'timer', tone:'peach', role:'值班店长', metric:'O3-04', zone:'flow', question:'为什么晚高峰出餐慢？', action:'按堂食晚高峰记录下单、制作完成、交付时间，再对照订单准确率。', gap:'缺少分段时间和同周期准确率，先采样再判断瓶颈。'},
    {id:'crew', name:'核对排班人效', icon:'users', tone:'lilac', role:'值班店长', metric:'O5-02', zone:'crew', question:'晚高峰该如何核对排班和人效？', action:'按岗位核对预计订单、排定工时和实际出餐情况，先处理覆盖缺口。', gap:'缺少岗位到岗和小时分布。出餐或体验恶化时暂停减员建议，遵循 MD-198。'},
    {id:'food', name:'查卫生和效期', icon:'shield', tone:'mint', role:'后厨主管', metric:'O7-02', zone:'safety', question:'哪些食安与效期记录要补证？', action:'按当前版本 SOP 检查冷藏记录、效期标签和班次交接，异常交责任人复核。', gap:'照片仅可辅助核对。关键项处置和合规判定由食安负责人完成。'},
    {id:'stock', name:'查库存差异', icon:'box', tone:'lemon', role:'后厨主管', metric:'O8-01', zone:'inventory', question:'为什么理论与实际食材成本不一致？', action:'先核对库存、采购、调拨、损耗与标准配方，再比较同期销售推算的理论成本。', gap:'缺少同周期盘点或理论成本输入时，暂不判断成因。'},
    {id:'cost', name:'拆主成本率', icon:'chart', tone:'sky', role:'值班店长', metric:'O1-02', zone:'money', question:'本周主成本率需要注意什么？', action:'拆分食材、饮料、包装与全口径人工，核对净销售周期和审批目标。', gap:'核对数据是否包括雇主税、福利、包装和饮料。'},
    {id:'voice', name:'归纳客诉', icon:'message', tone:'rose', role:'前厅主管', metric:'O3-02', zone:'review', question:'差评补救要如何跟进？', action:'按场景汇总顾客反馈，核对已回复与待升级记录，拟定补救任务。', gap:'需要有授权和去标识的投诉原文及处理时限。'},
    {id:'train', name:'拟岗位复训', icon:'book', tone:'lilac', role:'值班店长', metric:'O5-05', zone:'learn', question:'帮我安排岗位复训。', action:'把待认证岗位分到低峰带教班次，记录主管签核及复训证据。', gap:'目前只有岗位达标汇总，需核对人员权限及实际培训时间。'}
  ]
};