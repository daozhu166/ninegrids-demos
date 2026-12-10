(() => {
  "use strict";

  const roles = {
    manager: {
      name: "店长",
      subtitle: "看经营结果，检查体验、执行与食安的变化",
      metrics: ["O3-04", "O1-03", "O1-02", "O1-01", "O3-05", "O7-01", "O8-01", "O5-02", "O6-02", "O3-01", "O6-03", "O7-02"],
    },
    store: {
      name: "门店",
      subtitle: "跟踪班次准备、巡检整改、人力和设备",
      metrics: ["O3-04", "O3-05", "O7-01", "O7-02", "O6-03", "O6-02", "O6-01", "O6-04", "O6-05", "O5-05", "O8-05", "O8-07"],
    },
    kitchen: {
      name: "后厨",
      subtitle: "跟踪出餐、配方份量、食安和食材损耗",
      metrics: ["O3-04", "O3-05", "O7-01", "O7-02", "O4-03", "O6-06", "O8-04", "O7-06", "O8-01"],
    },
    service: {
      name: "服务",
      subtitle: "跟踪点单交付、顾客反馈与前厅服务标准",
      metrics: ["O3-05", "O3-02", "O3-06", "O3-07", "O3-08", "O4-04", "O2-02", "O7-05", "O3-01"],
    },
  };

  const stores = {
    market: { name: "市中心店", region: "西雅图", cohort: "同城直营快休闲门店" },
    lake: { name: "湖滨店", region: "西雅图", cohort: "同城直营快休闲门店" },
  };

  const periods = [
    { id: "2026-11-29", label: "11月23日当周", range: "2026.11.23–11.29" },
    { id: "2026-11-22", label: "11月16日当周", range: "2026.11.16–11.22" },
    { id: "2026-11-15", label: "11月9日当周", range: "2026.11.09–11.15" },
  ];

  const group = {
    performance: "经营结果",
    experience: "顾客体验",
    operations: "班次执行",
    labor: "人力与培训",
    safety: "食安与合规",
    supply: "食材与供应",
  };

  const field = (key, label, unit) => ({ key, label, unit });
  const fieldSales = field("netSales", "净销售额", "美元");
  const fieldFood = field("foodCost", "食材、饮料及包装 COGS", "美元");
  const fieldLabor = field("laborCost", "全口径人工成本", "美元");

  const ratio = (amount, total) => total > 0 ? amount / total : null;
  const percent = (amount, total) => total > 0 ? 100 * amount / total : null;
  const share = (count, total) => count <= total ? percent(count, total) : null;
  const rate = (numeratorKey, denominatorKey) => (raw) => share(raw[numeratorKey], raw[denominatorKey]);
  const finite = Number.isFinite;
  const specs = {};
  const calculators = {};

  function register(id, definition, calculate) {
    specs[id] = { id, dimension: id, ...definition };
    calculators[id] = calculate;
  }

  const speedBands = [
    { key: "minutes0to4", label: "少于 4 分钟", from: 0, to: 4 },
    { key: "minutes4to6", label: "4 至不足 6 分钟", from: 4, to: 6 },
    { key: "minutes6to8", label: "6 至不足 8 分钟", from: 6, to: 8 },
    { key: "minutes8to10", label: "8 至不足 10 分钟", from: 8, to: 10 },
    { key: "minutes10to12", label: "10 至不足 12 分钟", from: 10, to: 12 },
    { key: "minutes12to14", label: "12 至不足 14 分钟", from: 12, to: 14 },
    { key: "minutes14to20", label: "14 至不足 20 分钟", from: 14, to: 20 },
    { key: "minutes20to30", label: "20 至不足 30 分钟", from: 20, to: 30 },
    { key: "minutes30Plus", label: "30 分钟及以上", from: 30, to: null },
  ];

  function estimateP90(raw) {
    const orderCount = speedBands.reduce((total, band) => total + raw[band.key], 0);
    if (orderCount === 0) return null;
    const p90Position = orderCount * 0.9;
    let countBeforeBand = 0;
    for (const band of speedBands) {
      const count = raw[band.key];
      if (count > 0 && countBeforeBand + count >= p90Position) {
        if (band.to === null) return null;
        const estimatedMinutes = band.from + (band.to - band.from) * (p90Position - countBeforeBand) / count;
        return round(estimatedMinutes);
      }
      countBeforeBand += count;
    }
    return null;
  }

  register("O3-04", {
    name: "堂食晚高峰出餐 P90", unit: "分钟", model: "MD-119",
    tactics: ["T31", "T86"], source: "POS 堂食晚高峰订单、KDS 接单至出餐的时长区间",
    fields: speedBands.map((band) => field(band.key, band.label, "单")),
    formula: "将堂食晚高峰有效订单按接单至出餐时长分组，定位累计订单量的第 90 百分位，在所在区间内线性插值。若落入 30 分钟及以上区间，需补逐单时间戳。",
    direction: "lower", target: 9, alert: 12, weight: 12, group: group.experience, decimals: 1,
  }, estimateP90);

  register("O1-03", {
    name: "同店净销售同比", unit: "%", model: "MD-019", tactics: ["T63", "T41"],
    source: "POS 净销售、同店去年同日历周",
    fields: [fieldSales, field("priorYearSales", "同店上年可比周净销售额", "美元")],
    formula: "（本周净销售额 − 同店上年可比周净销售额）÷ 同店上年可比周净销售额 × 100%",
    direction: "higher", target: 6, alert: 0, weight: 10, group: group.performance,
  }, (raw) => percent(raw.netSales - raw.priorYearSales, raw.priorYearSales));

  register("O1-02", {
    name: "主成本率", unit: "%", model: "MD-015", tactics: ["T61", "T62"],
    source: "财务周损益表、POS 和工资单，含本周财务入账成本",
    fields: [fieldFood, fieldLabor, fieldSales],
    formula: "（食材、饮料及包装 COGS + 全口径人工成本）÷ 净销售额 × 100%",
    direction: "lower", target: 57, alert: 63, weight: 10, group: group.performance,
  }, (raw) => percent(raw.foodCost + raw.laborCost, raw.netSales));

  register("O1-01", {
    name: "店级 EBITDA 利润率", unit: "%", model: "MD-007", tactics: ["T58", "T59"],
    source: "财务周损益表，表内 COGS 在盘点复核前可含财务暂估",
    fields: [fieldSales, fieldFood, fieldLabor, field("operatingCost", "其余店级经营开支", "美元")],
    formula: "（净销售额 − 食材、饮料及包装 COGS − 全口径人工成本 − 其余店级经营开支）÷ 净销售额 × 100%。经营开支剔除利息、所得税、折旧和摊销。",
    direction: "higher", target: 18, alert: 12, weight: 10, group: group.performance,
  }, (raw) => percent(raw.netSales - raw.foodCost - raw.laborCost - raw.operatingCost, raw.netSales));

  register("O3-05", {
    name: "错漏单率", unit: "%", model: "MD-125", tactics: ["T39"],
    source: "POS、外卖平台与错漏单原因码",
    fields: [field("errorOrders", "确认错漏订单数（去重）", "单"), field("orders", "已交付订单数", "单")],
    formula: "已确认错漏订单数 ÷ 已交付订单数 × 100%",
    direction: "lower", target: 1.2, alert: 2.2, weight: 8, group: group.experience, decimals: 2,
  }, rate("errorOrders", "orders"));

  register("O7-01", {
    name: "每日食安检查完成率", unit: "%", model: "MD-272", tactics: ["T118", "T108", "T119"],
    source: "每日食安检查表与整改台账",
    fields: [field("completedDays", "完成日检的营业日", "天"), field("openDays", "应做日检的营业日", "天"), field("openCritical", "未闭环的关键食安问题", "项")],
    formula: "已完成日检的营业日 ÷ 应做日检的营业日 × 100%。未闭环的关键问题触发食安红线。",
    direction: "higher", target: 100, alert: 95, weight: 10, group: group.safety, criticalKey: "openCritical",
  }, rate("completedDays", "openDays"));

  register("O8-01", {
    name: "食材成本差异率（AvT）", unit: "%", model: "MD-308", tactics: ["T05", "T01", "T42"],
    source: "POS、配方成本卡、验收与每周全店盘点",
    fields: [field("openingInventory", "期初库存", "美元"), field("purchases", "本周采购", "美元"), field("closingInventory", "期末库存（全盘）", "美元"), field("theoreticalCost", "理论食材成本（逐品配方成本 × 销量之和）", "美元"), fieldSales],
    formula: "（期初库存 + 本周采购 − 期末库存 − 理论食材成本）÷ 净销售额 × 100%",
    direction: "lower", target: 1.5, alert: 3, weight: 8, group: group.supply, decimals: 2,
  }, (raw) => {
    const actualCost = raw.openingInventory + raw.purchases - raw.closingInventory;
    if (actualCost < 0) return null;
    return percent(actualCost - raw.theoreticalCost, raw.netSales);
  });

  register("O5-02", {
    name: "每工时完成订单", unit: "单/工时", model: "MD-378", tactics: ["T16", "T45", "T62"],
    source: "POS 已交付订单、排班打卡实际工时",
    fields: [field("orders", "已交付订单数", "单"), field("actualHours", "实际打卡工时", "小时")],
    formula: "已交付订单数 ÷ 实际打卡工时",
    direction: "higher", target: 4.8, alert: 4, weight: 7, group: group.labor, decimals: 2,
  }, (raw) => ratio(raw.orders, raw.actualHours));

  register("O6-02", {
    name: "巡检整改按期完成率", unit: "%", model: "MD-236", tactics: ["T108", "T110", "T170"],
    source: "巡店检查表与整改台账",
    fields: [field("closedOnTime", "按期关闭的整改项", "项"), field("due", "本周到期的整改项", "项")],
    formula: "本周到期且按期关闭的整改项 ÷ 本周到期的整改项 × 100%",
    direction: "higher", target: 95, alert: 80, weight: 6, group: group.operations,
  }, rate("closedOnTime", "due"));

  register("O3-01", {
    name: "Google 新增评价平均星级", unit: "星", model: "MD-101", tactics: ["T82", "T89"],
    source: "Google 门店资料的本周新增评分",
    fields: [field("ratingSum", "新增评价总星数", "星"), field("ratings", "新增评价数", "条")],
    formula: "本周新增评价总星数 ÷ 本周新增评价数",
    direction: "higher", target: 4.6, alert: 4.2, weight: 5, group: group.experience, decimals: 2,
  }, (raw) => {
    if (raw.ratingSum < raw.ratings || raw.ratingSum > raw.ratings * 5) return null;
    return ratio(raw.ratingSum, raw.ratings);
  });

  register("O6-03", {
    name: "班前准备按时达标率", unit: "%", model: "MD-242", tactics: ["T36", "T33"],
    source: "班前准备表与值班主管签核",
    fields: [field("readyOnTime", "开班前完成并签核的班次", "班"), field("shifts", "应签核班次", "班")],
    formula: "开班前完成所有工位准备并经主管签核的班次 ÷ 应签核班次 × 100%",
    direction: "higher", target: 95, alert: 85, weight: 6, group: group.operations,
  }, rate("readyOnTime", "shifts"));

  register("O7-02", {
    name: "温控与效期抽检合格率", unit: "%", model: "MD-278", tactics: ["T02", "T10"],
    source: "冷热链温度记录、库存标签抽检与食安整改台账",
    fields: [field("passed", "温控或效期抽检合格项", "项"), field("checked", "温控与效期抽检总项", "项"), field("openCritical", "未闭环的关键温控或效期问题", "项")],
    formula: "合格的温控或效期抽检项 ÷ 全部温控与效期抽检项 × 100%。未闭环的关键问题触发食安红线。",
    direction: "higher", target: 99, alert: 96, weight: 8, group: group.safety, criticalKey: "openCritical",
  }, rate("passed", "checked"));

  register("O6-01", {
    name: "当期 SOP 抽检合规率", unit: "%", model: "MD-235", tactics: ["T108"],
    source: "门店巡检的现行 SOP 抽检记录",
    fields: [field("passed", "符合当前 SOP 的抽检项", "项"), field("checked", "SOP 抽检项总数", "项")],
    formula: "按当前版本执行且合格的抽检项 ÷ SOP 抽检项总数 × 100%",
    direction: "higher", target: 95, alert: 85, weight: 8, group: group.operations,
  }, rate("passed", "checked"));

  register("O6-04", {
    name: "晚高峰小时出品量", unit: "份/小时", model: "MD-116", tactics: ["T37", "T32"],
    source: "KDS 晚高峰出品记录与门店营业时段",
    fields: [field("servedItems", "晚高峰完成出品", "份"), field("peakHours", "晚高峰营业时间", "小时")],
    formula: "晚高峰完成出品份数 ÷ 晚高峰营业小时",
    direction: "higher", target: 70, alert: 55, weight: 8, group: group.operations,
  }, (raw) => ratio(raw.servedItems, raw.peakHours));

  register("O6-05", {
    name: "预防性维护按期完成率", unit: "%", model: "MD-252", tactics: ["T34"],
    source: "设备维护台账与完成工单",
    fields: [field("done", "本周计划中已按期完成的维护项", "项"), field("planned", "本周计划维护项", "项")],
    formula: "按期完成的本周计划维护项 ÷ 本周计划维护项 × 100%",
    direction: "higher", target: 100, alert: 80, weight: 6, group: group.operations,
  }, rate("done", "planned"));

  register("O5-05", {
    name: "人均认证工位数", unit: "个/人", model: "MD-210", tactics: ["T12", "T18"],
    source: "在岗人员名册与工位交叉培训矩阵",
    fields: [field("certifications", "有效员工工位认证总数", "个"), field("staff", "在岗员工数", "人")],
    formula: "有效的员工工位认证总数 ÷ 在岗员工数",
    direction: "higher", target: 2.5, alert: 1.7, weight: 7, group: group.labor, decimals: 2,
  }, (raw) => ratio(raw.certifications, raw.staff));

  register("O8-05", {
    name: "每周全店盘点按时率", unit: "%", model: "MD-320", tactics: ["T42", "T05"],
    source: "全盘排程与盘点提交记录",
    fields: [field("onTimeCounts", "已按时提交的全盘", "次"), field("scheduledCounts", "本周计划全盘", "次")],
    formula: "本周按时提交的全盘次数 ÷ 计划全盘次数 × 100%",
    direction: "higher", target: 100, alert: 80, weight: 8, group: group.supply,
  }, rate("onTimeCounts", "scheduledCounts"));

  register("O8-07", {
    name: "配送准时到货率", unit: "%", model: "MD-331", tactics: ["T131", "T132"],
    source: "供应商预约到货时段、门店收货记录",
    fields: [field("onTime", "在承诺时间到货的配送", "单"), field("scheduled", "本周应到货的配送", "单")],
    formula: "在承诺时间到货的配送单 ÷ 本周应到货的配送单 × 100%",
    direction: "higher", target: 95, alert: 85, weight: 7, group: group.supply,
  }, rate("onTime", "scheduled"));

  register("O4-03", {
    name: "高值单品份量合格率", unit: "%", model: "MD-157", tactics: ["T01", "T06"],
    source: "标准配方卡、后厨高值单品称重抽检",
    fields: [field("passed", "在配方允许偏差内的样本", "份"), field("sampled", "高值单品抽检样本", "份")],
    formula: "符合配方允许偏差的样本 ÷ 高值单品抽检样本 × 100%",
    direction: "higher", target: 96, alert: 88, weight: 8, group: group.operations,
  }, rate("passed", "sampled"));

  register("O6-06", {
    name: "食材记录损耗率", unit: "%", model: "MD-255", tactics: ["T09", "T10"],
    source: "后厨损耗原因码台账、本周实际使用食材成本",
    fields: [field("wasteCost", "记录损耗的食材成本", "美元"), field("usedCost", "本周出库耗用食材成本", "美元")],
    formula: "记录损耗的食材成本 ÷ 本周出库耗用食材成本 × 100%",
    direction: "lower", target: 2, alert: 3.5, weight: 8, group: group.supply, decimals: 2,
  }, rate("wasteCost", "usedCost"));

  register("O8-04", {
    name: "先进先出抽检合格率", unit: "%", model: "MD-279", tactics: ["T02"],
    source: "库存批次记录、日期标签与货架抽检",
    fields: [field("passed", "标签与摆放符合先进先出的抽检项", "项"), field("checked", "先进先出抽检项", "项")],
    formula: "日期标签、旧货在前及取用顺序均达标的项 ÷ 先进先出抽检项 × 100%",
    direction: "higher", target: 98, alert: 90, weight: 7, group: group.supply,
  }, rate("passed", "checked"));

  register("O7-06", {
    name: "进货批次追溯完整率", unit: "%", model: "MD-290", tactics: ["T124", "T125"],
    source: "收货验收表、供应商与原料批次台账",
    fields: [field("traceable", "可追查来源和去向的批次", "批"), field("received", "验收批次", "批"), field("openCritical", "未闭环的关键追溯问题", "项")],
    formula: "验收资料完整且可追查来源与去向的批次 ÷ 验收批次 × 100%。未闭环的关键问题触发食安红线。",
    direction: "higher", target: 100, alert: 94, weight: 8, group: group.safety, criticalKey: "openCritical",
  }, rate("traceable", "received"));

  register("O3-02", {
    name: "差评 24 小时回复率", unit: "%", model: "MD-106", tactics: ["T85", "T86"],
    source: "评价平台差评明细与首次回复时间戳",
    fields: [field("replied", "收到后 24 小时内回复的差评", "条"), field("reviewable", "本周收到且满 24 小时的差评", "条")],
    formula: "24 小时内首次回复的差评 ÷ 本周收到且已满 24 小时的差评 × 100%",
    direction: "higher", target: 95, alert: 75, weight: 8, group: group.experience,
  }, rate("replied", "reviewable"));

  register("O3-06", {
    name: "服务关键时刻达标率", unit: "%", model: "MD-126", tactics: ["T90", "T101", "T22"],
    source: "迎客、点单、出餐交接、道别的现场观察表",
    fields: [field("passed", "达标的关键时刻观察项", "项"), field("observed", "关键时刻观察项", "项")],
    formula: "达到服务标准的观察项 ÷ 所有关键时刻观察项 × 100%",
    direction: "higher", target: 95, alert: 84, weight: 8, group: group.experience,
  }, rate("passed", "observed"));

  register("O3-07", {
    name: "顾客满意度（CSAT）", unit: "%", model: "MD-131", tactics: ["T89", "T91"],
    source: "收据二维码问卷的本周有效反馈",
    fields: [field("positive", "给出 4 至 5 分的满意度反馈", "份"), field("responses", "五分制有效反馈", "份")],
    formula: "给出 4 至 5 分的满意度反馈 ÷ 五分制有效反馈 × 100%",
    direction: "higher", target: 92, alert: 84, weight: 8, group: group.experience,
  }, rate("positive", "responses"));

  register("O3-08", {
    name: "堂食环境抽检合格率", unit: "%", model: "MD-136", tactics: ["T93", "T112"],
    source: "前厅桌面、洗手间、照明与舒适度巡检",
    fields: [field("passed", "堂食环境合格项", "项"), field("checked", "堂食环境抽检项", "项")],
    formula: "堂食环境合格项 ÷ 堂食环境抽检项 × 100%",
    direction: "higher", target: 96, alert: 87, weight: 7, group: group.operations,
  }, rate("passed", "checked"));

  register("O4-04", {
    name: "饮料附加率", unit: "%", model: "MD-379", tactics: ["T29", "T22"],
    source: "POS 饮料 SKU 与订单组合",
    fields: [field("beverageOrders", "含饮料订单数", "单"), field("orders", "已交付订单数", "单")],
    formula: "含饮料订单数（去重）÷ 已交付订单数 × 100%",
    direction: "higher", target: 32, alert: 24, weight: 7, group: group.performance,
  }, rate("beverageOrders", "orders"));

  register("O2-02", {
    name: "会员交易渗透率", unit: "%", model: "MD-072", tactics: ["T26", "T75"],
    source: "POS 订单与会员标识",
    fields: [field("memberOrders", "已识别会员的交易笔数", "单"), field("orders", "已交付订单数", "单")],
    formula: "已识别会员身份的交易笔数 ÷ 已交付订单数 × 100%",
    direction: "higher", target: 38, alert: 28, weight: 7, group: group.performance,
  }, rate("memberOrders", "orders"));

  register("O7-05", {
    name: "过敏原交接合规率", unit: "%", model: "MD-178", tactics: ["T123", "T122"],
    source: "前厅过敏原询问、订单标注和后厨交接抽查",
    fields: [field("passed", "完成确认、标注和交接的订单", "单"), field("checked", "已抽查的过敏原订单", "单"), field("openCritical", "未闭环的关键过敏原问题", "项")],
    formula: "确认、标注与交接全部合格的订单 ÷ 抽查的过敏原订单 × 100%。未闭环的关键问题触发食安红线。",
    direction: "higher", target: 100, alert: 95, weight: 10, group: group.safety, criticalKey: "openCritical",
  }, rate("passed", "checked"));

  // 每条记录按指标字段顺序排列。三个样本周从最近一周向前排列。
  const samples = {
    market: {
      "O3-04": [[10, 30, 45, 41, 6, 6, 7, 1, 0], [9, 25, 37, 29, 17, 19, 9, 1, 0], [8, 20, 35, 30, 16, 19, 17, 1, 0]],
      "O1-03": [[58420, 55600], [55280, 54000], [53730, 53200]],
      "O1-02": [[17800, 16450, 58420], [17470, 16050, 55280], [17350, 15960, 53730]],
      "O1-01": [[58420, 17800, 16450, 14510], [55280, 17470, 16050, 14500], [53730, 17350, 15960, 14350]],
      "O3-05": [[37, 2785], [44, 2630], [49, 2570]],
      "O7-01": [[7, 7, 0], [7, 7, 0], [6, 7, 0]],
      "O8-01": [[6470, 18130, null, 16830, 58420], [6320, 17620, 6470, 16120, 55280], [6100, 17570, 6320, 15700, 53730]],
      "O5-02": [[2785, 611], [2630, 600], [2570, 602]],
      "O6-02": [[12, 14], [9, 12], [9, 13]],
      "O3-01": [[227, 50], [205, 46], [188, 43]],
      "O6-03": [[13, 14], [12, 14], [12, 14]],
      "O7-02": [[97, 98, 0], [95, 98, 0], [94, 98, 0]],
      "O6-01": [[39, 42], [36, 41], [35, 41]],
      "O6-04": [[933, 14], [861, 14], [813, 14]],
      "O6-05": [[4, 5], [5, 6], [3, 4]],
      "O5-05": [[37, 17], [35, 17], [33, 17]],
      "O8-05": [[0, 1], [1, 1], [1, 1]],
      "O8-07": [[12, 13], [12, 14], [12, 13]],
      "O4-03": [[47, 50], [43, 48], [39, 46]],
      "O6-06": [[420, 17800], [510, 17470], [560, 17350]],
      "O8-04": [[36, 38], [34, 37], [31, 36]],
      "O7-06": [[28, 29, 0], [27, 28, 0], [28, 29, 0]],
      "O3-02": [[10, 11], [11, 14], [8, 12]],
      "O3-06": [[57, 62], [49, 56], [47, 56]],
      "O3-07": [[107, 118], [94, 107], [82, 96]],
      "O3-08": [[54, 56], [50, 55], [48, 55]],
      "O4-04": [[844, 2785], [736, 2630], [691, 2570]],
      "O2-02": [[955, 2785], [861, 2630], [805, 2570]],
      "O7-05": [[13, 13, 0], [12, 13, 0], [10, 11, 0]],
    },
    lake: {
      "O3-04": [[17, 32, 43, 30, 14, 7, 2, 1, 0], [16, 33, 40, 35, 14, 7, 6, 0, 0], [15, 31, 40, 35, 15, 8, 6, 0, 0]],
      "O1-03": [[49750, 47100], [48560, 45500], [46630, 44700]],
      "O1-02": [[14550, 13800, 49750], [14320, 13750, 48560], [13950, 13510, 46630]],
      "O1-01": [[49750, 14550, 13800, 12470], [48560, 14320, 13750, 12260], [46630, 13950, 13510, 12200]],
      "O3-05": [[25, 2412], [27, 2390], [29, 2260]],
      "O7-01": [[7, 7, 0], [7, 7, 0], [7, 7, 0]],
      "O8-01": [[5570, 14730, 5750, 13800, 49750], [5410, 14480, 5570, 13400, 48560], [5210, 14150, 5410, 13000, 46630]],
      "O5-02": [[2412, 518], [2390, 525], [2260, 518]],
      "O6-02": [[13, 14], [11, 13], [10, 12]],
      "O3-01": [[172, 37], [173, 38], [163, 36]],
      "O6-03": [[14, 14], [13, 14], [13, 14]],
      "O7-02": [[97, 98, 1], [98, 98, 0], [96, 98, 0]],
      "O6-01": [[41, 43], [38, 42], [38, 43]],
      "O6-04": [[1045, 14], [964, 14], [923, 14]],
      "O6-05": [[5, 5], [5, 5], [4, 5]],
      "O5-05": [[36, 15], [37, 15], [34, 15]],
      "O8-05": [[1, 1], [1, 1], [1, 1]],
      "O8-07": [[12, 12], [11, 12], [10, 12]],
      "O4-03": [[45, 47], [43, 47], [42, 45]],
      "O6-06": [[278, 14550], [301, 14320], [317, 13950]],
      "O8-04": [[37, 38], [36, 38], [34, 37]],
      "O7-06": [[26, 26, 0], [24, 25, 0], [23, 24, 0]],
      "O3-02": [[8, 8], [8, 9], [8, 10]],
      "O3-06": [[59, 62], [56, 60], [54, 59]],
      "O3-07": [[95, 101], [90, 98], [87, 96]],
      "O3-08": [[44, 45], [43, 45], [42, 46]],
      "O4-04": [[820, 2412], [782, 2390], [699, 2260]],
      "O2-02": [[969, 2412], [915, 2390], [826, 2260]],
      "O7-05": [[15, 15, 0], [15, 15, 0], [12, 13, 0]],
    },
  };

  function round(value, decimals = 1) {
    const rounded = Number(value.toFixed(decimals));
    return rounded === 0 ? 0 : rounded;
  }

  function formatValue(value, spec, signed = false) {
    if (!finite(value)) return "—";
    const decimals = spec.decimals ?? 1;
    const prefix = signed && round(value, decimals) > 0 ? "+" : "";
    const unit = signed && spec.unit === "%" ? " 个百分点" : spec.unit === "%" ? "%" : ` ${spec.unit}`;
    return `${prefix}${round(value, decimals).toFixed(decimals)}${unit}`;
  }

  function measure(storeId, periodIndex, metricId, overrides) {
    const spec = specs[metricId];
    const sample = samples[storeId]?.[metricId]?.[periodIndex] ?? [];
    const periodId = periods[periodIndex]?.id;
    const override = overrides?.[`${storeId}/${periodId}/${metricId}`] ?? {};
    const raw = Object.fromEntries(spec.fields.map(({ key }, index) => [key, sample[index] ?? null]));
    if (override.raw === null) {
      for (const key of Object.keys(raw)) raw[key] = null;
    } else {
      for (const key of Object.keys(raw)) {
        if (Object.hasOwn(override.raw ?? {}, key)) raw[key] = override.raw[key];
      }
    }
    return measureRaw(metricId, raw, override);
  }

  function measureRaw(metricId, inputs = {}, override = {}) {
    const spec = specs[metricId];
    const raw = Object.fromEntries(spec.fields.map(({key}) => [key, inputs[key] ?? null]));
    const fieldsPresent = Object.values(raw).every((value) => finite(value) && value >= 0);
    const calculated = fieldsPresent ? calculators[metricId](raw) : null;
    const value = finite(calculated) ? calculated : null;
    const target = override.target ?? spec.target;
    const alert = override.alert ?? spec.alert;
    const direction = spec.direction === "higher" ? 1 : -1;
    const limitSpan = (target - alert) * direction;
    const criticalCount = raw[spec.criticalKey];
    const critical = finite(criticalCount) && criticalCount > 0;

    if (value === null) {
      return { value, score: null, status: critical ? "红线" : "缺证据", target, alert, raw };
    }
    if (!finite(target) || !finite(alert) || limitSpan <= 0) {
      return { value, score: null, status: critical ? "红线" : "阈值待校验", target, alert, raw };
    }

    // 达标记 100 分，到预警线记 60 分，按两线之间的距离同比扣分。
    const shortfall = (target - value) * direction;
    let score = Math.max(0, Math.min(100, 100 - 40 * shortfall / limitSpan));
    let status = shortfall <= 0 ? "达标" : shortfall < limitSpan ? "待改善" : "预警";
    if (critical) {
      score = Math.min(score, 59);
      status = "红线";
    }
    return { value, score, status, target, alert, raw };
  }

  function difference(current, previous, decimals) {
    if (current === null || previous === null) return null;
    return round(current - previous, decimals);
  }

  function getMetric(storeId, periodId, metricId, overrides = {}) {
    const spec = specs[metricId];
    const periodIndex = periods.findIndex((period) => period.id === periodId);
    if (!spec || periodIndex < 0) return null;

    const measurements = periods.slice(periodIndex).map((period, index) => (
      measure(storeId, periodIndex + index, metricId, overrides)
    ));
    const [current, previous] = measurements;
    const previousValue = previous?.value ?? null;
    const previousScore = previous?.score ?? null;
    const delta = difference(current.value, previousValue, spec.decimals);
    return {
      id: metricId,
      ...current,
      score: current.score === null ? null : round(current.score),
      display: formatValue(current.value, spec),
      delta,
      deltaDisplay: formatValue(delta, spec, true),
      deltaScore: difference(current.score, previousScore),
      trend: measurements.map((measurement) => measurement.value).reverse(),
      previousValue,
      previousDisplay: formatValue(previousValue, spec),
    };
  }

  function weightedAverage(items, readValue) {
    const weighted = items.reduce((totals, item) => {
      const weight = specs[item.id].weight;
      totals.points += readValue(item) * weight;
      totals.weight += weight;
      return totals;
    }, { points: 0, weight: 0 });
    return weighted.weight > 0 ? round(weighted.points / weighted.weight) : null;
  }

  function reportFlag(items) {
    const critical = items.filter((item) => item.status === "红线");
    const missing = items.filter((item) => item.value === null);
    const missingSafety = missing.filter((item) => specs[item.id].criticalKey);
    const safetyGap = missingSafety.length > 0 ? `关键食安证据待补 · ${missingSafety.map((item) => specs[item.id].name).join("、")}` : "";
    if (critical.length) {
      const findings = critical.map((item) => {
        const spec = specs[item.id];
        return `${spec.name}有 ${item.raw[spec.criticalKey]} 项关键问题未闭环`;
      }).join("；");
      return [`食安红线 · ${findings}`, safetyGap].filter(Boolean).join("；");
    }
    if (safetyGap) return safetyGap;
    if (missing.length) {
      return `${missing.length} 项指标缺证据 · ${missing.map((item) => specs[item.id].name).join("、")}`;
    }
    if (items.some((item) => item.status === "阈值待校验")) return "部分指标需要校验目标值和预警线";
    const alerts = items.filter((item) => item.status === "预警").length;
    if (alerts) return `${alerts} 项指标触及预警线`;
    return items.length > 0 ? "本期指标证据齐全" : "暂无本期指标";
  }

  function getReport(storeId, roleId, periodId, overrides = {}) {
    const metricIds = roles[roleId]?.metrics ?? [];
    const items = metricIds.map((metricId) => getMetric(storeId, periodId, metricId, overrides)).filter(Boolean);
    const scored = items.filter((item) => item.score !== null);
    // 环比的当周值与上周值都使用两个周期共同有分数的指标及其权重。
    const comparable = scored.filter((item) => item.deltaScore !== null);
    return {
      items,
      score: weightedAverage(scored, (item) => item.score),
      delta: weightedAverage(comparable, (item) => item.deltaScore),
      coverage: scored.length,
      total: metricIds.length,
      flag: reportFlag(items),
    };
  }

  globalThis.NGMetrics = { roles, stores, periods, specs, getMetric, getReport, measureRaw, weightedAverage };
})();
