const rulesVersion = '1.5.0';
const currentRound = (value, digits = 2) => Number(value.toFixed(digits));
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
};
const days = (start, end) => Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
const groupCategories = {
  O1: '库存与成本', O2: '其他运营', O3: '顾客与服务', O4: '产品与出品', O5: '人员与培训',
  O6: '其他运营', O7: '食品安全与卫生', O8: '库存与成本', O9: '其他运营'
};
const unitText = (value, unit) => unit === '%' ? value + '%' : value + ' ' + unit;

export function createAnalysis(metrics, catalog, watchRules) {
  const { specs, roles, measureRaw, weightedAverage } = metrics;
  const watches = new Map(Object.values(watchRules).map(rule => [rule.metric, rule]));
  function mapping(metricId) {
    const spec = specs[metricId];
    const dimension = catalog.dimensions[metricId];
    return {
      module: catalog.modules[dimension.module],
      dimension: { id: metricId, name: dimension.name },
      model: { id: spec.model, name: catalog.models[spec.model]?.name || spec.model },
      tactics: spec.tactics.map(id => {
        const tactic = catalog.tactics[id];
        return { id, name: tactic.name, steps: tactic.steps, source: tactic.source, applicability: tactic.transfer || tactic.scope };
      })
    };
  }

  function measure(metricId, raw) {
    const { name, unit, direction, weight, decimals = 1 } = specs[metricId];
    const evaluated = measureRaw(metricId, raw);
    return {
      id: metricId, name, unit, direction, weight,
      ...evaluated,
      value: evaluated.value === null ? null : currentRound(evaluated.value, decimals),
      score: evaluated.score === null ? null : currentRound(evaluated.score, 1)
    };
  }

  function unusual(measurement, history) {
    if (measurement.value === null || measurement.status === '红线') return null;
    const values = history.map(report => report.items.find(item => item.id === measurement.id)?.value)
      .filter(Number.isFinite);
    if (values.length < 4) return null;
    const center = median(values);
    const mad = median(values.map(value => Math.abs(value - center)));
    const deviation = measurement.direction === 'higher' ? center - measurement.value : measurement.value - center;
    const floor = Math.abs(measurement.target - measurement.alert) / 2;
    if (deviation <= Math.max(3 * 1.4826 * mad, floor)) return null;
    return { center: currentRound(center), count: values.length };
  }

  function draft(finding) {
    const spec = specs[finding.metricId];
    const firstTactic = finding.mapping.tactics[0];
    const operationalStep = firstTactic ? '现场验证打法 ' + firstTactic.id + '「' + firstTactic.name + '」：' + firstTactic.steps : '';
    const nextStep = finding.kind === 'inspection'
      ? '复测时按原检查项和记录口径复查，记录结果和证据编号。'
      : '复测继续使用同期口径的「' + (finding.kind === 'pos' ? 'POS 日报' : spec.name) + '」，并与本次体检基线对比。';
    const steps = [
      '核对依据：' + finding.reasons.join('；') + '。',
      finding.severity === 'critical' ? '由值班负责人立即核实并按已发布的门店食安 SOP 处置，记录处置时间和负责人。' : '由店长确认影响范围和可能原因，记录负责人与完成时间。',
      operationalStep,
      '提交整改说明和现场照片。' + nextStep
    ].filter(Boolean);
    return { title: ('整改 · ' + finding.title).slice(0, 100), description: steps.map((step, index) => (index + 1) + '. ' + step).join('\n').slice(0, 1900), category: groupCategories[finding.metricId.slice(0, 2)] };
  }

  function analyze(input, history) {
    const items = Object.entries(input.measurements).map(([id, raw]) => measure(id, raw));
    const available = items.filter(item => item.score !== null);
    const findings = [];
    if (input.pos) {
      const comparable = history.map(item => item.ingestion?.pos?.netSales).filter(Number.isFinite);
      if (comparable.length >= 4) {
        const center = median(comparable);
        const mad = median(comparable.map(value => Math.abs(value - center)));
        if (center - input.pos.netSales > Math.max(Math.abs(center) * .05, 3 * 1.4826 * mad)) {
          findings.push({
            key: 'pos-net-sales', kind: 'pos', metricId: 'O1-03', title: '同店 POS 净销售低于近期基线',
            reasons: ['当期 ' + input.pos.currency + ' ' + input.pos.netSales, '最近 ' + comparable.length + ' 期同源中位数 ' + input.pos.currency + ' ' + currentRound(center)],
            mapping: mapping('O1-03'), severity: 'warning', anomaly: { center: currentRound(center), count: comparable.length }, auditRefs: []
          });
        }
      }
    }
    for (const measurement of items) {
      const invalid = measurement.status === '缺证据';
      const critical = measurement.status === '红线';
      const anomaly = unusual(measurement, history);
      const { id, name, value, unit, target } = measurement;
      const watch = watches.get(id);
      const thresholdHit = watch?.op === 'greater' && value !== null && value > watch.limit;
      if (!critical && !invalid && measurement.status !== '预警' && !anomaly && !thresholdHit && measurement.status !== '待改善') continue;
      const reasons = [];
      if (invalid) reasons.push('当前原始数据缺失，或分母、样本范围无法计算');
      if (critical) reasons.push('原始记录有 ' + measurement.raw[specs[id].criticalKey] + ' 项关键问题未闭环');
      if (value !== null && measurement.status !== '达标') {
        reasons.push('当期 ' + unitText(value, unit) + '，试用目标 ' + unitText(target, unit));
      }
      if (thresholdHit) reasons.push('触发 V1.3 监测「' + watch.name + '」，阈值 ' + unitText(watch.limit, unit));
      if (anomaly) reasons.push('比最近 ' + anomaly.count + ' 个同口径周期的中位数 ' + unitText(anomaly.center, unit) + ' 明显走弱');
      findings.push({ key: id, kind: 'metric', metricId: id, title: name, reasons, mapping: mapping(id), severity: critical ? 'critical' : invalid ? 'data' : measurement.status === '预警' || anomaly || thresholdHit ? 'warning' : 'watch', anomaly, auditRefs: [] });
    }
    const groups = new Map();
    for (const [index, row] of input.inspections.entries()) {
      const key = row.metricId + ':' + row.name.toLowerCase();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ...row, ref: 'P' + String(index + 1).padStart(2, '0') });
    }
    for (const rows of groups.values()) {
      const critical = rows.filter(row => row.critical);
      const failed = rows.filter(row => row.result === 'fail');
      const missing = rows.filter(row => !row.evidence);
      const repeated = rows.length >= 3 && rows.every(row => row.result === rows[0].result);
      if (!critical.length && !failed.length && !missing.length && !repeated) continue;
      const reasons = [];
      if (critical.length) reasons.push('巡检人工标记 ' + critical.length + ' 条关键项待复核');
      if (failed.length) reasons.push(failed.length + ' / ' + rows.length + ' 次抽检未达标');
      if (missing.length) reasons.push(missing.length + ' 条巡检缺少证据编号');
      if (repeated) reasons.push(rows.length + ' 条结果一致，建议抽查原始记录');
      const { ref, metricId, name } = rows[0];
      findings.push({ key: 'audit-' + ref, kind: 'inspection', metricId, title: name, reasons, mapping: mapping(metricId), auditRefs: rows.map(row => row.ref), severity: critical.length ? 'critical' : failed.length || missing.length ? 'warning' : 'data' });
    }
    const rank = { critical: 0, warning: 1, watch: 2, data: 3 };
    findings.sort((a, b) => rank[a.severity] - rank[b.severity]);
    return {
      rulesVersion, items, inspections: input.inspections, score: weightedAverage(available, item => item.score),
      findings: findings.map(finding => ({ ...finding, draft: ['critical', 'warning'].includes(finding.severity) ? draft(finding) : null }))
    };
  }

  function compare(before, after, finding = null) {
    if (!before) return null;
    if (before.source !== after.source || before.dataset !== after.dataset || before.store_id !== after.store_id ||
        days(before.start_day, before.end_day) !== days(after.start_day, after.end_day) || after.start_day <= before.end_day ||
        before.snapshot.rulesVersion !== after.snapshot.rulesVersion) return { compatible: false };
    const baseItems = new Map(before.snapshot.items.map(item => [item.id, item]));
    const rows = [];
    const safety = [];
    const afterScores = [];
    const beforeScores = [];
    for (const item of after.snapshot.items) {
      const prior = baseItems.get(item.id);
      const criticalKey = specs[item.id]?.criticalKey;
      if (criticalKey && Number.isFinite(prior?.raw[criticalKey]) && Number.isFinite(item.raw[criticalKey])) {
        safety.push({ id: item.id, name: item.name, before: prior.raw[criticalKey], after: item.raw[criticalKey] });
      }
      if (!prior || prior.value === null || item.value === null || prior.unit !== item.unit || prior.target !== item.target ||
          prior.alert !== item.alert || prior.direction !== item.direction) continue;
      const delta = currentRound(item.value - prior.value);
      const effect = Math.sign(delta) * (item.direction === 'higher' ? 1 : -1);
      const healthImproved = prior.status === '红线' && item.status !== '红线';
      const safetyRegressed = item.status === '红线' && prior.status !== '红线';
      rows.push({ id: item.id, name: item.name, unit: item.unit, before: prior.value, after: item.value, delta, target: item.target, direction: item.direction, beforeStatus: prior.status, afterStatus: item.status, effect: safetyRegressed ? -1 : healthImproved ? 1 : effect });
      if (prior.score !== null && item.score !== null) {
        afterScores.push(item);
        beforeScores.push(prior);
      }
    }
    const beforeScore = weightedAverage(beforeScores, item => item.score);
    const afterScore = weightedAverage(afterScores, item => item.score);
    const inspectionComparison = [];
    if (finding?.kind === 'inspection') {
      const matches = before.snapshot.inspections.filter((row, index) => finding.auditRefs.includes('P' + String(index + 1).padStart(2, '0')));
      for (const name of new Set(matches.map(row => row.name))) {
        const base = matches.filter(row => row.name === name);
        const next = after.snapshot.inspections.filter(row => row.name.toLowerCase() === name.toLowerCase() && row.metricId === finding.metricId);
        if (!next.length) continue;
        const summarize = (list) => ({
          count: list.length, passed: list.filter(row => row.result === 'pass').length,
          critical: list.filter(row => row.critical).length, evidence: list.filter(row => row.evidence).length
        });
        inspectionComparison.push({ name, before: summarize(base), after: summarize(next) });
      }
    }
    return {
      compatible: true, beforeScore, afterScore, scoreDelta: afterScore === null ? null : currentRound(afterScore - beforeScore, 1),
      comparedCount: afterScores.length, rows, safety, inspectionComparison,
      pos: before.snapshot.ingestion?.pos && after.snapshot.ingestion?.pos ? { before: before.snapshot.ingestion.pos, after: after.snapshot.ingestion.pos } : null
    };
  }

  return {
    catalog: { specs, roles, rulesVersion }, mapping, analyze, compare
  };
}
