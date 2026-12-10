export const feedLimit = 100;
export const buckets = ['minutes0to4', 'minutes4to6', 'minutes6to8', 'minutes8to10', 'minutes10to12', 'minutes12to14', 'minutes14to20', 'minutes20to30', 'minutes30Plus'];
export const posMappings = {
  'O1-03': { netSales: 'net_sales', priorYearSales: 'prior_year_sales' },
  'O1-02': { netSales: 'net_sales', foodCost: 'food_cost', laborCost: 'labor_cost' },
  'O1-01': { netSales: 'net_sales', foodCost: 'food_cost', laborCost: 'labor_cost', operatingCost: 'operating_cost' },
  'O3-05': { orders: 'orders', errorOrders: 'error_orders' },
  'O5-02': { orders: 'orders', actualHours: 'actual_hours' },
  'O6-03': { shifts: 'shifts', readyOnTime: 'ready_on_time' },
  'O3-04': Object.fromEntries(buckets.map(name => [name, name]))
};
const counts = ['orders', 'error_orders', 'shifts', 'ready_on_time', ...buckets];
const posNumbers = [...new Set(Object.values(posMappings).flatMap(Object.values))];
const allowedColumns = {
  pos: ['date', 'updated_at', 'currency', ...posNumbers],
  inspection: ['id', 'date', 'updated_at', 'metric', 'name', 'result', 'critical', 'evidence']
};
const requiredColumns = { pos: ['date', 'currency', 'net_sales', 'orders'], inspection: ['id', 'date', 'metric', 'name', 'result'] };
const feedCheck = (condition, message) => { if (!condition) throw new Error(message); };

export function isoDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function timestamp(value, day) {
  if (value === undefined || value === '' || value === null) return Date.parse(day);
  feedCheck(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value) && isoDay(value.slice(0, 10)), 'updated_at 需要有效 ISO 时间，含时区');
  const parsed = Date.parse(value);
  feedCheck(Number.isFinite(parsed) && parsed >= Date.parse(day) - 86_400_000 && parsed <= Date.now() + 86_400_000, 'updated_at 超出有效范围');
  return parsed;
}

function textField(value, max, label, required = false) {
  feedCheck(typeof value === 'string' || (!required && value == null), label + '需要填文字');
  const trimmed = (value || '').trim();
  feedCheck(trimmed.length <= max && (!required || trimmed.length > 0), label + '为空或过长');
  return trimmed;
}

function numberField(raw, name) {
  if (raw === undefined || raw === null || raw === '') {
    feedCheck(!requiredColumns.pos.includes(name), name + '缺少数值');
    return null;
  }
  const value = typeof raw === 'number' ? raw : (/^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN);
  const canBeNegative = ['net_sales', 'prior_year_sales'].includes(name);
  feedCheck(Number.isFinite(value) && (canBeNegative || value >= 0) && Math.abs(value) <= 1e10 && (!counts.includes(name) || Number.isInteger(value)), name + '数值无效，计数字段必须为非负整数');
  return value;
}

function normalizeRow(kind, row, currency, metrics) {
  feedCheck(row && typeof row === 'object' && !Array.isArray(row), '记录格式错误');
  for (const name of Object.keys(row)) feedCheck(allowedColumns[kind].includes(name), '不支持的列：' + name);
  const day = row.date;
  feedCheck(isoDay(day) && Date.parse(day) <= Date.now() + 86_400_000, 'date 需要有效营业日，格式 YYYY-MM-DD');
  const revision = timestamp(row.updated_at, day);
  if (kind === 'pos') {
    feedCheck(/^[A-Z]{3}$/.test(row.currency || '') && row.currency === currency, '币种与 POS 数据源不一致');
    const values = Object.fromEntries(posNumbers.map(name => [name, numberField(row[name], name)]));
    feedCheck(values.error_orders === null || values.error_orders <= values.orders, '错漏订单数不能大于订单数');
    feedCheck(values.ready_on_time === null || values.shifts === null || values.ready_on_time <= values.shifts, '按时签核班次不能大于总班次');
    return { key: day, day, revision, payload: { ...values, currency } };
  }
  const key = textField(row.id, 80, 'id', true);
  const name = textField(row.name, 70, '巡检项', true);
  const evidence = textField(row.evidence, 120, '证据编号');
  feedCheck(metrics.includes(row.metric), '无效九宫格指标：' + row.metric);
  const result = { pass: 'pass', fail: 'fail', '合格': 'pass', '未达标': 'fail' }[row.result];
  feedCheck(result === 'pass' || result === 'fail', 'result 需为 pass 或 fail');
  const criticalRaw = row.critical ?? '';
  feedCheck([false, true, 0, 1, '', '0', '1', 'true', 'false'].includes(criticalRaw), 'critical 需为 0 或 1');
  const critical = [true, 1, '1', 'true'].includes(criticalRaw);
  feedCheck(!critical || result === 'fail', '关键未闭环检查项应为 fail');
  return { key, day, revision, payload: { name, evidence, metricId: row.metric, result, critical } };
}

export function validateFeedRows(kind, rows, currency, metrics) {
  feedCheck(Object.hasOwn(allowedColumns, kind) && Array.isArray(rows) && rows.length > 0 && rows.length <= feedLimit, '每批需 1–' + feedLimit + ' 条记录');
  const seen = new Set();
  const valid = [];
  const errors = [];
  rows.forEach((row, index) => {
    try {
      const next = normalizeRow(kind, row, currency, metrics);
      feedCheck(!seen.has(next.key), '批内记录编号或营业日重复：' + next.key);
      seen.add(next.key);
      valid.push(next);
    } catch (error) {
      errors.push({ row: index + 2, message: error.message });
    }
  });
  return { valid, errors };
}

export function parseFeedCsv(text, kind) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let mode = 'plain';
  const push = () => { row.push(cell); cell = ''; mode = 'plain'; };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (mode === 'quoted') {
      if (char === '"' && text[index + 1] === '"') { cell += char; index++; }
      else if (char === '"') mode = 'closed';
      else cell += char;
    } else if (char === ',') push();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++;
      push();
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else if (char === '"') {
      feedCheck(cell === '' && mode !== 'closed', 'CSV 的引号格式不正确');
      mode = 'quoted';
    } else {
      feedCheck(mode !== 'closed' || char === ' ', 'CSV 引号后有多余内容');
      if (mode !== 'closed') cell += char;
    }
  }
  feedCheck(mode !== 'quoted', 'CSV 含未闭合的引号');
  push();
  if (row.some(Boolean)) rows.push(row);
  const headers = rows.shift()?.map((name, index) => (index === 0 ? name.replace(/^\uFEFF/, '') : name).trim());
  feedCheck(Object.hasOwn(allowedColumns, kind) && headers?.length, 'CSV 首行需要列名');
  feedCheck(rows.length && rows.length <= 5_000, '单次预览支持 1–5000 行');
  feedCheck(new Set(headers).size === headers.length, 'CSV 中有重复列名');
  const missing = requiredColumns[kind].filter(name => !headers.includes(name));
  const unknown = headers.filter(name => !allowedColumns[kind].includes(name));
  feedCheck(!missing.length && !unknown.length, [missing.length ? '缺列 ' + missing.join('、') : '', unknown.length ? '未知列 ' + unknown.join('、') : ''].filter(Boolean).join('，'));
  return rows.map((cells, index) => {
    feedCheck(cells.length === headers.length, '第 ' + (index + 2) + ' 行的列数与标题不一致');
    return Object.fromEntries(headers.map((header, col) => [header, cells[col].trim()]));
  });
}

export const csvExamples = {
  pos: 'date,currency,net_sales,orders,error_orders,food_cost,labor_cost,actual_hours\r\n2026-11-30,SGD,2400.00,120,3,720.00,650.00,24\r\n',
  inspection: 'id,date,metric,name,result,critical,evidence\r\nCHK-001,2026-11-30,O7-02,冷藏标签与效期,fail,1,CHECK-PHOTO-001\r\n'
};
