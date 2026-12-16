// Display text for data signals. Calculation stays in diagnosis.mjs; this module only phrases its results.
import { fields, weekdays } from './diagnosis.mjs';

export const signalStatusLabel = { met: '주의', 'not-met': '정상', unavailable: '자료 부족', disabled: '미사용' };

// Used when a stored configuration predates the `criterion` field.
export const defaultCriteria = {
  D01: '전월보다 {t}%p 이상 오르면',
  D02: '같은 거래처 매입이 전월보다 {t}% 이상 늘면',
  D03: '전월보다 {t}% 이상 떨어지면',
  D04: '전월보다 {t}% 이상 줄면',
  D05: '가장 낮은 요일이 요일 평균의 {t}%보다 낮으면',
  D06: '고정비가 매출의 {t}% 이상이면',
  D07: '전월보다 {t}% 이상 줄면',
  D08: '전월보다 {t}%p 이상 오르면',
  D09: '전년 같은 달보다 {t}% 이상 늘면',
  D10: '입금액과 매출이 {t}원 이상 차이 나면',
  D11: '전년 같은 달보다 {t}% 이상 줄면',
  D12: '광고비가 늘었는데 결제 건수가 늘지 않으면',
};

const number = Number.isFinite;
const minus = text => text.replace('-', '−');
const oneDecimal = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const wholeNumber = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const percent = value => number(value) ? minus(oneDecimal.format(value)) + '%' : '—';
const won = value => number(value) ? minus(wholeNumber.format(Math.round(value))) + '원' : '—';
const count = value => number(value) ? minus(wholeNumber.format(value)) + '건' : '—';
const signed = (value, unit) => {
  if (!number(value)) return '';
  const shown = Number(value.toFixed(1));
  if (shown === 0) return ' (변화 없음)';
  return ` (${shown > 0 ? '+' : '−'}${oneDecimal.format(Math.abs(shown))}${unit})`;
};

export function criterionText(signal, template = signal.criterion) {
  if (!number(signal.threshold)) return '기준값 준비 중';
  const t = oneDecimal.format(Math.abs(signal.threshold));
  const text = template ?? defaultCriteria[signal.code];
  if (text) return text.replaceAll('{t}', t);
  const condition = signal.threshold < 0 ? (signal.condition || '').replace('이하', '이상 감소') : signal.condition || '';
  return [signal.comparison, t + condition].filter(Boolean).join(' ');
}

// Data each signal needs: [record, field] pairs, record = current | previous | lastYear.
const requirements = {
  D01: [['current', 'food'], ['current', 'sales'], ['previous', 'food'], ['previous', 'sales']],
  D02: [['current', 'suppliers'], ['previous', 'suppliers']],
  D03: [['current', 'sales'], ['current', 'transactions'], ['previous', 'sales'], ['previous', 'transactions']],
  D04: [['current', 'transactions'], ['previous', 'transactions']],
  D05: [['current', 'weekdays']],
  D06: ['labor', 'rent', 'management', 'utilities', 'otherFixed', 'sales'].map(key => ['current', key]),
  D07: [...['sales', 'food', 'labor', 'rent', 'management', 'utilities', 'advertising', 'otherFixed', 'otherVariable']
    .flatMap(key => [['current', key], ['previous', key]])],
  D08: [['current', 'labor'], ['current', 'sales'], ['previous', 'labor'], ['previous', 'sales']],
  D09: [['current', 'utilities'], ['lastYear', 'utilities']],
  D10: [['current', 'deposits'], ['current', 'sales']],
  D11: [['current', 'sales'], ['lastYear', 'sales']],
  D12: [['current', 'advertising'], ['previous', 'advertising'], ['current', 'transactions'], ['previous', 'transactions']],
};
const extraNames = { suppliers: '거래처별 매입', weekdays: '요일별 매출' };
const recordNames = { previous: '전월', lastYear: '전년 같은 달' };
const present = (record, key) => {
  const value = record?.[key];
  if (key === 'suppliers') return Array.isArray(value) && value.some(row => row.name && number(row.amount));
  if (key === 'weekdays') return Array.isArray(value) && value.length === 7 && value.every(number);
  return number(value);
};

export function missingText(signal, inputs = {}) {
  if (!number(signal.threshold)) return '기준값 준비 중';
  const needed = requirements[signal.code] || [];
  const label = keys => {
    const names = keys.map(key => extraNames[key] || fields[key] || key);
    return names.length > 3 ? `${names.slice(0, 2).join('·')} 등 ${names.length}개 항목` : names.join('·');
  };
  const keysOf = source => needed.filter(([record]) => record === source).map(([, key]) => key);
  const absent = (source, keys) => keys.filter(key => !present(inputs[source], key));
  const currentMissing = absent('current', keysOf('current'));
  const missing = [];
  const shared = [];
  for (const source of ['previous', 'lastYear']) {
    const keys = keysOf(source);
    if (!keys.length) continue;
    if (!inputs[source]) {
      missing.push(recordNames[source] + ' 자료 없음');
      continue;
    }
    const gaps = absent(source, keys);
    // A field missing in both months is phrased once: "인건비 입력 필요 (이번 달·전월)".
    const both = gaps.filter(key => currentMissing.includes(key));
    if (both.length) shared.push([source, both]);
    const only = gaps.filter(key => !both.includes(key));
    if (only.length) missing.push(`${recordNames[source]} ${label(only)} 자료 없음`);
  }
  const sharedKeys = shared.flatMap(([, keys]) => keys);
  const currentOnly = currentMissing.filter(key => !sharedKeys.includes(key));
  const lines = [
    ...shared.map(([source, keys]) => `${label(keys)} 입력 필요 (이번 달·${recordNames[source]})`),
    ...(currentOnly.length ? [label(currentOnly) + ' 입력 필요'] : []),
    ...missing,
  ];
  return lines.length ? lines.join(', ') : '비교할 수 있는 자료가 부족해요';
}

export function changeText(signal, inputs = {}) {
  if (signal.status === 'unavailable') return missingText(signal, inputs);
  const { current, reference, value } = signal;
  switch (signal.code) {
    case 'D01':
    case 'D08':
      return `${percent(reference)} → ${percent(current)}${signed(value, '%p')}`;
    case 'D02':
      if (!signal.note) return '비교할 거래처 없음';
      return `${signal.note} ${won(reference)} → ${won(current)}${signed(value, '%')}`;
    case 'D03':
    case 'D07':
      return `${won(reference)} → ${won(current)}${signed(value, '%')}`;
    case 'D04':
      return `${count(reference)} → ${count(current)}${signed(value, '%')}`;
    case 'D05': {
      const daily = inputs.current?.weekdays || [];
      const day = weekdays[daily.indexOf(current)];
      return `${day ? day + '요일 ' : '가장 낮은 요일 '}${won(current)} · 요일 평균 ${won(reference)}의 ${percent(value)}`;
    }
    case 'D06':
      return `매출의 ${percent(current)}`;
    case 'D09':
    case 'D11':
      return `전년 ${won(reference)} → ${won(current)}${signed(value, '%')}`;
    case 'D10':
      return `입금 ${won(current)} · 매출 ${won(reference)} (차이 ${won(value)})`;
    case 'D12':
      return `광고비 ${won(inputs.previous?.advertising)} → ${won(inputs.current?.advertising)} · ` +
        `결제 건수 ${count(reference)} → ${count(current)}`;
    default:
      return `${won(reference)} → ${won(current)}${signed(value, signal.unit === '%p' ? '%p' : '%')}`;
  }
}

const statusOrder = { met: 0, unavailable: 1, 'not-met': 2, disabled: 3 };

// Owner and sample reports hide disabled signals; review shows every signal.
export function orderSignals(signals, review = false) {
  return signals.filter(signal => review || signal.status !== 'disabled')
    .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || a.code.localeCompare(b.code));
}

// 1-based positions in report.matches of the actions matched by this signal.
export function linkedActions(signal, matches = []) {
  return matches.flatMap((item, index) => signal.code in (item.matches || {}) ? [index + 1] : []);
}

export const circled = number => number >= 1 && number <= 20 ? String.fromCharCode(0x245f + number) : `(${number})`;
