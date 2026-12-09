export const fields = {
  sales: '매출', transactions: '결제 건수', food: '식재료 매입', labor: '인건비',
  rent: '임차료', management: '관리비', utilities: '전기·가스·수도', advertising: '광고비',
  otherFixed: '기타 고정비', otherVariable: '기타 변동비', deposits: '카드 입금액',
};

const expenseFields = ['food', 'labor', 'rent', 'management', 'utilities', 'advertising', 'otherFixed', 'otherVariable'];
const fixedFields = ['labor', 'rent', 'management', 'utilities', 'otherFixed'];
export const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
const number = Number.isFinite;
const sumKnown = (data, keys) => keys.every(key => number(data?.[key]))
  ? keys.reduce((sum, key) => sum + data[key], 0) : null;
const ratio = (value, divisor, scale = 1) =>
  number(value) && number(divisor) && divisor > 0 ? value / divisor * scale : null;
const difference = (current, previous) => number(current) && number(previous) ? current - previous : null;
const percentChange = (current, previous) =>
  number(current) && number(previous) && previous !== 0 ? (current - previous) / Math.abs(previous) * 100 : null;
const round = value => number(value) ? Number(value.toFixed(9)) : null;

export function relatedMonth(period, months) {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 7);
}

export function metrics(record = {}) {
  const additional = record.extraExpenses || [];
  const total = sumKnown(record, expenseFields);
  const costs = total === null ? null : total + additional.reduce((sum, item) => sum + item.amount, 0);
  const profit = difference(record.sales, costs);
  const withAdditional = (base, type) => base === null ? null : base + additional
    .filter(item => item.type === type).reduce((sum, item) => sum + item.amount, 0);
  const fixed = withAdditional(sumKnown(record, fixedFields), 'fixed');
  const variable = withAdditional(sumKnown(record, ['food', 'advertising', 'otherVariable']), 'variable');
  const variableRatio = ratio(variable, record.sales);
  return {
    sales: record.sales ?? null, costs, profit, fixed, variableRatio,
    averageOrder: ratio(record.sales, record.transactions),
    foodRate: ratio(record.food, record.sales, 100),
    laborRate: ratio(record.labor, record.sales, 100),
    fixedRate: ratio(fixed, record.sales, 100),
    breakEven: variableRatio !== null && variableRatio < 1 && number(fixed)
      ? Math.round(fixed / (1 - variableRatio)) : null,
  };
}

function supplierChange(current, previous) {
  const earlier = new Map((previous?.suppliers || []).map(row => [row.name, row.amount]));
  return (current?.suppliers || [])
    .map(row => ({ name: row.name, current: row.amount, reference: earlier.get(row.name) ?? null }))
    .map(row => ({ ...row, value: percentChange(row.current, row.reference) }))
    .filter(row => number(row.value) && row.reference > 0)
    .sort((a, b) => b.value - a.value)[0] || {};
}

export function evaluateSignals(configuration, current, previous = {}, lastYear = {}) {
  const now = metrics(current);
  const before = metrics(previous);
  const supplier = supplierChange(current, previous);
  const daily = current.weekdays || [];
  const hasDaily = daily.length === 7 && daily.every(number);
  const weekdayAverage = hasDaily ? daily.reduce((sum, value) => sum + value, 0) / 7 : null;
  const lowest = hasDaily ? Math.min(...daily) : null;
  const comparisons = {
    D01: [now.foodRate, before.foodRate, difference(now.foodRate, before.foodRate), '%p', '≥', '%'],
    D02: [supplier.current, supplier.reference, supplier.value, '%', '≥', '원', supplier.name],
    D03: [now.averageOrder, before.averageOrder, percentChange(now.averageOrder, before.averageOrder), '%', '≤', '원'],
    D04: [current.transactions, previous.transactions, percentChange(current.transactions, previous.transactions), '%', '≤', '건'],
    D05: [lowest, weekdayAverage, ratio(lowest, weekdayAverage, 100), '%', '<', '원',
      hasDaily ? `${weekdays[daily.indexOf(lowest)]}요일 / 요일 평균` : '요일 매출 기준'],
    D06: [now.fixedRate, null, now.fixedRate, '%', '≥', '%', '고정비율'],
    D07: [now.profit, before.profit, percentChange(now.profit, before.profit), '%', '≤', '원'],
    D08: [now.laborRate, before.laborRate, difference(now.laborRate, before.laborRate), '%p', '≥', '%'],
    D09: [current.utilities, lastYear.utilities, percentChange(current.utilities, lastYear.utilities), '%', '≥', '원'],
    D10: [current.deposits, current.sales, difference(current.deposits, current.sales), '원', '≥', '원'],
    D11: [current.sales, lastYear.sales, percentChange(current.sales, lastYear.sales), '%', '≤', '원'],
    D12: [current.transactions, previous.transactions, percentChange(current.transactions, previous.transactions), '%', '≤', '건',
      number(current.advertising) && number(previous.advertising)
        ? `광고비 ${previous.advertising.toLocaleString('ko-KR')}원 → ${current.advertising.toLocaleString('ko-KR')}원`
        : '광고비 비교 자료 필요'],
  };
  return configuration.signals.map(signal => {
    const [currentValue, reference, raw, unit, operator, comparisonUnit, note] = comparisons[signal.code];
    const value = round(raw);
    let status = 'not-met';
    if (signal.enabled !== 'Y') status = 'disabled';
    else if (signal.code === 'D12' && number(current.advertising) &&
      number(previous.advertising) && current.advertising <= previous.advertising) status = 'not-met';
    else if (!number(value) || !number(signal.threshold) ||
      (signal.code === 'D12' && (!number(current.advertising) || !number(previous.advertising)))) status = 'unavailable';
    else if ((operator === '≥' && value >= signal.threshold) || (operator === '≤' && value <= signal.threshold) ||
      (operator === '<' && value < signal.threshold)) status = 'met';
    return {
      ...signal, status, current: round(currentValue), reference: round(reference),
      value, unit, operator, comparisonUnit, note: note || '',
    };
  });
}

export function matchActions(configuration, signals, concerns) {
  const { actions, rules, settings } = configuration;
  const actionById = new Map(actions.map(action => [action.id, action]));
  const common = concerns.includes('G6') || (!signals.length && !concerns.length);
  const codes = new Set(common ? ['D00'] : [...signals, ...concerns]);
  const candidates = new Map();
  for (const rule of rules) {
    const action = actionById.get(rule.actionId);
    if (rule.enabled !== 'Y' || !codes.has(rule.code) || action?.enabled !== 'Y' || action.archived ||
      (settings.excludeDeferred && action.review === '보류') ||
      (settings.excludeMerged && action.review === '통합 후보')) continue;
    const candidate = candidates.get(action.id) || { action, matches: {}, rank: rule.rank, common };
    candidate.matches[rule.code] = Math.min(candidate.matches[rule.code] ?? Infinity, rule.rank);
    candidate.rank = Math.min(candidate.rank, rule.rank);
    candidates.set(action.id, candidate);
  }
  const direct = action => /카드|홈택스/.test(action.sources || '');
  const ranked = [...candidates.values()].map(candidate => {
    const sources = Object.keys(candidate.matches);
    const signalPoints = sources.some(code => code.startsWith('D') && code !== 'D00') ? settings.signalPoints : 0;
    const concernPoints = sources.some(code => code.startsWith('G')) ? settings.concernPoints : 0;
    return { ...candidate, score: signalPoints + concernPoints };
  }).sort((a, b) => b.score - a.score || a.rank - b.rank ||
    Number(direct(b.action)) - Number(direct(a.action)) || a.action.id.localeCompare(b.action.id));
  const selected = ranked.slice(0, settings.limit);
  if (common) return selected;

  // Preserve previously covered concerns where possible. Use code order when capacity is limited.
  for (const concern of [...concerns].sort()) {
    if (selected.some(candidate => concern in candidate.matches)) continue;
    const replacement = ranked.filter(candidate => concern in candidate.matches)
      .sort((a, b) => a.matches[concern] - b.matches[concern])[0];
    if (!replacement) continue;
    if (selected.length < settings.limit) {
      selected.push({ ...replacement, adjustment: concern });
      continue;
    }
    for (let index = selected.length - 1; index >= 0; index--) {
      const covered = concerns.every(code => !(code in selected[index].matches) ||
        code in replacement.matches || selected.some((other, i) => i !== index && code in other.matches));
      if (!covered) continue;
      selected[index] = { ...replacement, adjustment: concern, replaced: selected[index].action.id };
      break;
    }
  }
  return selected;
}

export function createReport(workspace, store, period) {
  const records = workspace.records[store.id] || {};
  const current = records[period];
  if (!current || !number(current.sales)) throw new Error('월별 자료에 매출을 입력해 주세요.');
  const previousPeriod = relatedMonth(period, -1);
  const yearPeriod = relatedMonth(period, -12);
  const { configuration } = workspace;
  const concerns = (current.concerns || []).filter(code =>
    configuration.concerns.some(concern => concern.code === code && concern.enabled === 'Y'));
  const previous = records[previousPeriod];
  const lastYear = records[yearPeriod];
  const signals = evaluateSignals(configuration, current, previous, lastYear);
  const activeSignals = signals.filter(signal => signal.status === 'met').map(signal => signal.code);
  const matches = matchActions(configuration, activeSignals, concerns);
  const shortlist = new Set(matches.map(item => item.action.id));
  const alternatives = matchActions({ ...configuration, settings: { ...configuration.settings, limit: configuration.actions.length } },
    activeSignals, concerns).filter(item => !shortlist.has(item.action.id));
  return structuredClone({
    id: crypto.randomUUID(), createdAt: new Date().toISOString(), store: { id: store.id, name: store.name }, period, previousPeriod, yearPeriod,
    version: configuration.version, revision: workspace.changes.length,
    insightVersion: 1,
    inputs: { current, previous, lastYear }, metrics: metrics(current), previousMetrics: metrics(previous),
    concerns: configuration.concerns.filter(concern => concerns.includes(concern.code)), signals, matches, alternatives,
  });
}
