import runtime from './runtime-config.mjs';
import { createReport, fields, metrics, relatedMonth, weekdays } from './diagnosis.mjs';
import { demoWorkspace, initialWorkspace, localRepository, supabaseRepository } from './workspace.mjs';
import { isReportStale, refreshReport, withHistory } from './report-history.mjs';
import { sentences, stepsFor } from './action-steps.mjs';
import { formatAmount, formatWithCaret, hasSeveralCells, parseAmount, pastedAmounts, readAmount } from './number-input.mjs';
import { barLineChart, barPair, columnPair, compactWon, donut, gauge, groupedBars, thresholdBar, weekdayBars } from './charts.mjs';
import { menuFor, ruleForms, ruleMenu } from './menu.mjs';
import { landing } from './landing.mjs';
import { changeText, circled, criterionText, defaultCriteria, linkedActions, orderSignals, signalStatusLabel } from './signal-text.mjs';

const main = document.querySelector('#main');
const nav = document.querySelector('#navigation');
const account = document.querySelector('#account');
const workspaceBrand = document.querySelector('#workspace-brand');
const channels = { card: '카드 매출', cash: '현금 매출', delivery: '배달앱 정산 매출' };
const reactions = { try: '해볼게요', doing: '이미 실행 중', no: '안 맞아요' };
const amountInput = 'type="text" inputmode="numeric" autocomplete="off" data-amount';
// Costs that usually repeat every month; only these are offered for copying from the previous month.
const repeatingCosts = ['labor', 'rent', 'management', 'otherFixed'];
const won = value => quantity(Math.round(value ?? NaN), '원');
const expenseKeys = Object.keys(fields).filter(key => !['sales', 'transactions', 'deposits'].includes(key));
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const decimal = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
const quantity = (value, unit = '') => Number.isFinite(value) ? decimal.format(value) + unit : '—';
const timestamp = value => new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
const monthTitle = value => value.replace('-', '년 ') + '월';
const checked = value => value ? ' checked' : '';
const selected = value => value ? ' selected' : '';
const documentSection = (title, body) => `<section class="document-section"><h2>${title}</h2>${body}</section>`;
const head = (title, description = '', action = '') =>
  `<header class="page-head"><div><h1>${title}</h1>${description ? `<p class="muted">${description}</p>` : ''}</div>${action}</header>`;
const option = (value, label, active) =>
  `<option value="${escape(value)}"${selected(value === active)}>${escape(label)}</option>`;
const input = (name, label, value, attributes = '') =>
  `<label class="field"><span>${escape(label)}</span><input name="${name}" value="${escape(value)}" ${attributes}></label>`;
const button = (label, attrs = '', primary = false) => `<button ${attrs}${primary ? ' class="primary"' : ''}>${label}</button>`;
const link = (label, href, primary = false) => `<a class="button${primary ? ' primary' : ''}" href="${href}">${label}</a>`;
const table = (headers, rows) => `<div class="table-wrap"><table><thead><tr>${headers.map(h =>
  `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell =>
  `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const notice = (message = '', error = false) =>
  `<div id="notice" class="notice${error ? ' error' : ''}" role="${error ? 'alert' : 'status'}">${escape(message)}</div>`;

let repository;
let workspace;
let sampleReport;
let sampleStores = [];
// Owner-facing summary and steps from the current rules.json, by action id. See actionText().
let baselineActions = new Map();
let initializationError;
let revision;
let storeId;
let period;
let busy = false;
let nextNotice = '';
let nextError = false;
let renderRoute = '';
// Set while the monthly record form holds edits that are not saved yet.
let recordDirty = false;
const route = () => (location.hash === '#plans' ? 'welcome/plans' : location.hash.slice(1) || 'welcome').split('/');
const store = () => workspace.stores.find(item => item.id === storeId) || workspace.stores[0];
const record = () => workspace.records[store().id]?.[period] || {};
// Rules and the action library are admin-only. Local demo mode has no admin login, so ?admin=1 shows them there.
// TODO: configuration을 공용 테이블로 이전 — each workspace still holds its own copy in state.configuration.
const localAdmin = () => !runtime && new URLSearchParams(location.search).get('admin') === '1';
const canManageRules = () => Boolean(repository?.isAdmin) || localAdmin();
const nowMonth = () => new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', timeZone: 'Asia/Seoul',
}).format(new Date());

function chooseStore(id) {
  storeId = id;
  period = Object.keys(id ? workspace.records[id] || {} : {}).sort().at(-1) || nowMonth();
}

function metricSummary(values) {
  return `<dl class="metrics">${[
    ['매출', values.sales], ['확인된 비용', values.costs], ['남는 돈', values.profit], ['객단가', values.averageOrder],
  ].map(([label, value]) => `<div class="metric"><dt>${label}</dt><dd>${quantity(Math.round(value ?? NaN), '원')}</dd></div>`).join('')}</dl>`;
}

function missingExpenses(record = {}) {
  const missing = expenseKeys.filter(key => !Number.isFinite(record[key])).map(key => fields[key]);
  return missing.length ? `<p class="hint missing-data">미입력 비용 · ${missing.join(', ')}</p>` : '';
}

function storePicker() {
  return `<label class="field"><span>매장</span><select aria-label="매장" data-select="store">${workspace.stores.map(item =>
    option(item.id, item.name, store().id)).join('')}</select></label>`;
}

function periodPicker() {
  return `<label class="field"><span>귀속 월</span><input aria-label="귀속 월" type="month" data-select="period" min="2000-01" max="2099-12" value="${escape(period)}"></label>`;
}

function reportList(items) {
  if (!items.length) return '<p class="empty">발행된 리포트가 없습니다.</p>';
  return `<ul class="report-list" role="list">${items.map(item => `<li>
    <a class="report-list-link" href="#reports/${escape(item.id)}">
      <span class="report-list-title">${monthTitle(item.period)} 경영 리포트</span>
      <span class="report-list-meta">
        <span>${timestamp(item.createdAt)} ${{ automatic: '자동 발행', reviewed: '검수 후 발행', demo: '시연 발행' }[item.publication] || '발행'}</span>
        <span>추천 후보 ${item.matches.length}개</span>
      </span>
      <span class="report-list-arrow" aria-hidden="true">→</span>
    </a>
  </li>`).join('')}</ul>`;
}

function overview() {
  const recent = workspace.reports.find(item => item.store.id === store().id);
  const values = metrics(record());
  return `<div class="document-column overview">
    <header class="overview-header">
      ${head('매장 홈', '우리 매장의 경영 현황을 확인하세요.')}
      <div class="document-filters">${storePicker()}${periodPicker()}</div>
    </header>
    <section class="overview-metrics">
      <h2>${monthTitle(period)} 핵심 지표</h2>
      ${metricSummary(values)}${missingExpenses(record())}
      <p class="break-even-line"><strong>본전 매출</strong> ${won(values.breakEven)}
        <span class="hint">${values.breakEven > 0 ? `달성률 ${quantity(values.sales / values.breakEven * 100, '%')}` : '매출과 전체 비용이 필요해요.'}</span>
        <a href="#data/profit">손익 보기 →</a></p>
    </section>
    <section class="document-section document-section-action">
      <div><h2>${escape(store().name)} 경영 진단</h2>
        <p class="hint">${monthTitle(period)} 자료를 확인하고 실행할 액션을 추천받으세요.</p></div>
      ${link('월별 자료 열기', '#records', true)}
    </section>
    <section class="document-section">
      <h2>최근 리포트</h2>
      ${reportList(recent ? [recent] : [])}
    </section>
    ${documentSection('이번 주 해볼 액션', trackedRows(true))}
  </div>`;
}

const supplierRow = (item = {}) => `<div class="inline-input">
  <input name="supplierName" aria-label="거래처명" placeholder="거래처명" value="${escape(item.name)}">
  <input name="supplierAmount" aria-label="거래처 매입액" placeholder="매입액(원)" ${amountInput} value="${formatAmount(item.amount)}">
  ${button('제거', 'type="button" data-action="remove-supplier"')}</div>`;

const expenseRow = (item = {}) => `<div class="inline-input expense-row">
  <input name="expenseName" aria-label="비용 항목명" placeholder="비용 항목명" maxlength="60" value="${escape(item.name)}">
  <select name="expenseType" aria-label="비용 구분">${option('variable', '변동비', item.type || 'variable')}${option('fixed', '고정비', item.type)}</select>
  <input name="expenseAmount" aria-label="추가 비용 금액" placeholder="금액(원)" ${amountInput} value="${formatAmount(item.amount)}">
  ${button('제거', 'type="button" data-action="remove-supplier"')}</div>`;

// Running totals under the form, so a mistyped amount shows before saving.
function recordSummary(values) {
  const channelAmounts = Object.values(values.channelSales || {}).filter(Number.isFinite);
  const sales = values.sales ?? (channelAmounts.length ? channelAmounts.reduce((sum, amount) => sum + amount, 0) : null);
  const extra = (values.extraExpenses || []).map(item => item.amount).filter(Number.isFinite);
  const entered = expenseKeys.map(key => values[key]).filter(Number.isFinite);
  const costs = entered.length + extra.length ? [...entered, ...extra].reduce((sum, amount) => sum + amount, 0) : null;
  const missing = expenseKeys.length - entered.length;
  return `<span>매출 <strong>${won(sales)}</strong></span><span>입력한 비용 <strong>${won(costs)}</strong></span>
    <span>남는 돈 <strong>${missing || sales === null ? '—' : won(sales - costs)}</strong>${missing ? ` <small class="hint">비용 ${missing}개 미입력</small>` : ''}</span>`;
}

function updateRecordSummary() {
  const form = document.querySelector('#record-form');
  if (!form) return;
  const amount = field => {
    try { return parseAmount(field.value); } catch { return null; }
  };
  const named = name => amount(form.elements[name]);
  document.querySelector('#record-summary').innerHTML = recordSummary({
    ...Object.fromEntries(['sales', ...expenseKeys].map(key => [key, named(key)])),
    channelSales: Object.fromEntries(Object.keys(channels).map(key => [key, named('channel-' + key)])),
    extraExpenses: [...form.querySelectorAll('[name="expenseAmount"]')].map(field => ({ amount: amount(field) })),
  });
}

const unsavedRecord = () => recordDirty && Boolean(document.querySelector('#record-form'));
function leaveRecord() {
  if (!unsavedRecord()) return true;
  if (!window.confirm('저장하지 않은 월별 자료가 있어요. 저장하지 않고 이동할까요?')) return false;
  recordDirty = false;
  return true;
}

const amountField = (name, label, value, previous, unit = '원') => `<label class="field">
  <span class="amount-label">${escape(label)} (${unit})${unit === '원' ? `<small class="amount-reading" aria-hidden="true">${readAmount(value)}</small>` : ''}</span>
  <input name="${name}" ${amountInput} value="${formatAmount(value)}">
  ${Number.isFinite(previous) ? `<small class="hint">전월 ${quantity(previous, unit)}</small>` : ''}</label>`;

function records() {
  const current = record();
  const previous = workspace.records[store().id]?.[relatedMonth(period, -1)] || {};
  const issued = workspace.reports.some(item => item.store.id === store().id && item.period === period);
  const canFill = repeatingCosts.some(key => Number.isFinite(previous[key]));
  const savedMonths = Object.keys(workspace.records[store().id] || {}).sort().reverse();
  const groups = [
    ['매출 자료', ['sales', 'transactions', 'deposits']],
    ['비용 자료', ['food', 'labor', 'rent', 'management', 'utilities', 'advertising', 'otherFixed', 'otherVariable']],
  ];
  return `<div class="document-column document-form">
    ${head('월별 자료', '비용이 없는 항목은 0을 입력하고, 확인되지 않은 항목은 비워 두세요.')}
    <div class="record-context"><div class="document-filters record-filters">${storePicker()}${periodPicker()}
      <label class="field"><span>등록된 월</span><select aria-label="등록된 월" data-select="period">
        ${option('', '귀속 월 선택', savedMonths.includes(period) ? period : '')}
        ${savedMonths.map(month => option(month, monthTitle(month), period)).join('')}</select></label>
    </div><details><summary>매장 추가</summary><form id="add-store" class="toolbar">
      ${input('name', '매장명', '', 'required maxlength="60"')}${button('추가', 'type="submit"')}
    </form></details></div>
    <form id="record-form">
    ${groups.map(([title, keys]) => documentSection(title, `${keys.includes('rent') && canFill ? `<div class="toolbar fill-previous">
      ${button('전월 고정비 채우기', 'type="button" data-action="fill-costs"')}
      <span class="hint" role="status">인건비·임차료·관리비·기타 고정비 중 빈칸만 채워요.</span></div>` : ''}<div class="form-grid">${keys.map(key =>
      amountField(key, fields[key], current[key], previous[key], key === 'transactions' ? '건' : '원')).join('')}</div>${keys.includes('sales') ? `<details${current.channelSales ? ' open' : ''}>
      <summary>채널별 매출</summary><p class="hint">매출 합계를 비우면 입력한 채널 금액의 합계로 저장돼요.</p>
      <div class="form-grid">${Object.entries(channels).map(([key, label]) =>
        amountField('channel-' + key, label, current.channelSales?.[key], previous.channelSales?.[key])).join('')}</div></details>` :
      `<details${current.extraExpenses?.length ? ' open' : ''}><summary>비용 항목 추가</summary>
      <div id="extra-expenses">${(current.extraExpenses || []).map(expenseRow).join('')}</div>
      ${button('항목 추가', 'type="button" data-action="add-expense"')}</details>`}`)).join('')}
    ${documentSection('요일별 매출 및 거래처', `<p class="hint">요일별 매출은 7개 값이 모두 있을 때 비교합니다. 거래처는 전월과 같은 이름을 사용해 주세요.
        엑셀에서 7칸을 복사해 월요일 칸에 붙여넣으면 한 번에 채워져요.</p>
      <div class="form-grid" data-paste-row>${weekdays.map((day, i) =>
        amountField('weekday' + i, day + '요일 평균 매출', current.weekdays?.[i], previous.weekdays?.[i])).join('')}</div>
      <details${current.suppliers?.length ? ' open' : ''}><summary>거래처별 매입액</summary>
      <div id="suppliers">${(current.suppliers || []).map(supplierRow).join('')}</div>
      <div class="toolbar">${button('거래처 추가', 'type="button" data-action="add-supplier"')}
      ${previous.suppliers?.length ? button('전월 거래처 이름 가져오기', 'type="button" data-action="copy-suppliers"') : ''}</div></details>`)}
    ${documentSection('점주 고민', `<div class="checkbox-list">${workspace.configuration.concerns.filter(item => item.enabled === 'Y').map(item =>
      `<label><input type="checkbox" name="concern" value="${escape(item.code)}"${checked(current.concerns?.includes(item.code))}>${escape(item.title)}</label>`).join('')}</div>`)}
    ${documentSection('손님 반응', `<label class="field"><span>직접 입력한 리뷰 · 선택 사항</span>
      <textarea name="reviewNotes" rows="4" maxlength="3000" placeholder="이 달 리포트에 포함할 리뷰를 붙여넣으세요.">${escape(current.reviewNotes)}</textarea></label>`)}
    <div class="record-bar"><p id="record-summary">${recordSummary(current)}</p>
      <div class="actions">${button('자료 저장', 'type="submit" value="save"')}${button(issued ? '저장하고 리포트 보기' : '저장하고 리포트 생성', 'type="submit" value="report"', true)}</div></div>
    </form>
  </div>`;
}

function profilePage() {
  const current = store() || {};
  const first = workspace.stores.length === 0;
  return `<div class="document-column document-form">${first ? head('첫 매장 등록', '매장명을 입력하고 월별 자료 기록을 시작하세요.') : head('매장 설정')}
    ${first ? '' : `<div class="document-filters">${storePicker()}</div>`}
    ${documentSection('매장 정보', `<form id="${first ? 'first-store' : 'store-profile'}"><div class="form-grid">
      ${input('name', '상호명', current.name, 'required maxlength="60"')}
      ${input('businessNumber', '사업자등록번호', current.businessNumber, 'inputmode="numeric" maxlength="12" placeholder="000-00-00000"')}
      ${input('industry', '업종', current.industry, 'maxlength="60"')}
      ${input('area', '매장 지역', current.area, 'maxlength="80"')}
      ${input('daysOpen', '한 달 영업일', current.daysOpen, 'type="number" min="1" max="31" step="1"')}
      ${input('staff', '직원 수 (본인 제외)', current.staff, 'type="number" min="0" max="9999" step="1"')}
      ${input('phone', '휴대폰 번호', current.phone, 'type="tel" maxlength="22"')}
    </div><div class="actions">${button(first ? '매장 등록하고 시작하기' : '매장 정보 저장', 'type="submit"', true)}</div></form>`)}
  </div>`;
}

function dataPage(tab = 'sales') {
  const views = { sales: '매출', costs: '비용', profit: '손익' };
  if (!Object.hasOwn(views, tab)) tab = 'sales';
  const current = record();
  const values = metrics(current);
  const history = workspace.records[store().id] || {};
  const months = Array.from({ length: 6 }, (_, i) => relatedMonth(period, i - 5));
  const prior = history[relatedMonth(period, -1)] || {};
  const comparison = (now, before) => Number.isFinite(now) && Number.isFinite(before) ? won(now - before) : '—';
  const monthly = (rows, lookup) => table(['항목', ...months.map(monthTitle)], rows.map(([key, title]) =>
    [title, ...months.map(month => won(lookup(key, history[month] || {})))]));
  const costs = expenseKeys.map(key => [key, fields[key]]);
  const content = {
    sales: () => documentSection('최근 6개월 매출과 객단가', monthly([['sales', '매출'], ['averageOrder', '객단가']], (key, item) => metrics(item)[key])) +
      documentSection('채널별 매출', table(['채널', '금액'], Object.entries(channels).map(([key, title]) => [title, won(current.channelSales?.[key])]))) +
      documentSection('요일별 평균 매출', table(['요일', '평균 매출'], weekdays.map((day, i) => [day + '요일', won(current.weekdays?.[i])]))),
    costs: () => documentSection('항목별 비용', table(['비용 항목', '당월', '전월', '차이'], [
      ...costs.map(([key, title]) => [title, won(current[key]), won(prior[key]), comparison(current[key], prior[key])]),
      ...(current.extraExpenses || []).map(item => {
        const previous = prior.extraExpenses?.find(row => row.name === item.name)?.amount;
        return [escape(item.name), won(item.amount), won(previous), comparison(item.amount, previous)];
      }),
    ])) + documentSection('거래처별 매입', table(['거래처', '당월', '전월', '차이'], (current.suppliers || []).map(item => {
      const previous = prior.suppliers?.find(row => row.name === item.name)?.amount;
      return [escape(item.name), won(item.amount), won(previous), comparison(item.amount, previous)];
    }))),
    profit: () => documentSection('본전 매출', `<dl class="defs">
      <dt>월 본전 매출</dt><dd>${won(values.breakEven)}</dd>
      <dt>하루 기준</dt><dd>${won(store().daysOpen && values.breakEven !== null ? values.breakEven / store().daysOpen : null)}</dd>
      <dt>고정비</dt><dd>${won(values.fixed)}</dd><dt>변동비율</dt><dd>${quantity(values.variableRatio === null ? null : values.variableRatio * 100, '%')}</dd>
      </dl>`) + documentSection('최근 6개월 손익표', monthly([
      ['sales', '매출'], ...costs, ['costs', '확인된 비용 합계'], ['profit', '확인된 비용 기준 남는 돈'],
    ], (key, item) => item[key] ?? metrics(item)[key])),
  };
  return `<div class="document-column">${head('매출·비용·손익', '', link('월별 자료 수정', '#records'))}
    <div class="document-filters">${storePicker()}${periodPicker()}</div><div class="toolbar view-tabs">
    ${Object.entries(views).map(([key, label]) => `<a href="#data/${key}"${tab === key ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</div>${content[tab]()}</div>`;
}

function reports() {
  const rows = workspace.reports.filter(item => item.store.id === store().id);
  return `<div class="document-column">
    ${head('경영 리포트', '', link('월별 자료 입력', '#records', true))}
    <div class="document-filters">${storePicker()}</div>
    <section class="document-section">
      <h2>발행 내역</h2>
      ${reportList(rows)}
    </section>
  </div>`;
}

const categoryClass = { '매출 증대': 'sales', '비용 절감': 'cost', '운영 관리': 'operations', '체크 사항': 'check' };
// Signals whose value is a change from a reference month; the others are levels (ratio, share, gap).
const changeSignals = new Set(['D01', 'D02', 'D03', 'D04', 'D07', 'D08', 'D09', 'D11', 'D12']);

// Reports snapshot each action when issued, and older reports (or workspaces whose rules were copied before
// summary/steps existed) lack them. For display only, fall back to the current rules.json wording by action id.
// The stored report is never rewritten, and matching results and original text stay as issued.
function actionText(action) {
  const baseline = baselineActions.get(action.id);
  return {
    summary: action.summary || baseline?.summary || '',
    steps: action.steps?.length ? action.steps : baseline?.steps || [],
  };
}

const actionSteps = (action, tracking) => stepsFor(action, baselineActions.get(action.id), tracking);

function actionSummary(action) {
  const written = actionText(action).summary;
  if (written) return written;
  const first = sentences(action.method)[0] || '';
  return first.length > 40 ? first.slice(0, 39) + '…' : first;
}

const chips = (value, separator) => String(value || '').split(separator).map(item => item.trim()).filter(Boolean)
  .map(item => `<li class="chip">${escape(item)}</li>`).join('');

function actionReasons(report, item) {
  return Object.keys(item.matches).flatMap(code => {
    if (code === 'D00') return [{ mark: '●', text: '이번 달 특이 신호가 없어 기본 점검 액션을 추천해요' }];
    const signal = report.signals.find(row => row.code === code);
    if (signal) {
      const mark = !changeSignals.has(code) || !signal.value ? '●' : signal.value > 0 ? '▲' : '▼';
      return [{ mark, text: `${signal.title} ${changeText(signal, report.inputs)}`, signal: true }];
    }
    const concern = report.concerns.find(row => row.code === code);
    return concern ? [{ mark: '●', text: '고민: ' + concern.title }] : [];
  });
}

// One recommended action: summary, why now, steps, check points, then the original text folded away.
function actionCard(report, item, { position = null, readOnly = false, review = false } = {}) {
  const action = item.action;
  const tracking = workspace?.actionProgress?.find(row => row.reportId === report.id && row.actionId === action.id);
  const reasons = actionReasons(report, item);
  const steps = actionSteps(action, tracking);
  const codeName = code => report.concerns.find(row => row.code === code)?.title || code;
  const detail = [['확인할 상황', action.situation], ...(actionText(action).steps.length ? [['실행 방법', action.method]] : []),
    ['대책안', action.measures], ['중단·종료', action.stop]].filter(([, value]) => value);
  const facts = [['📏', '확인 지표', chips(action.metric, '·')], ['🗂', '필요한 자료', chips(action.sources, ',')]]
    .filter(([, , value]) => value);
  return `<li class="candidate action-card">
    <div class="candidate-heading">
      <p class="action-card-top">${position ? `<span class="action-number" aria-hidden="true">${circled(position)}</span>` : ''}
        <span class="category-badge ${categoryClass[action.category] || 'check'}">${escape(action.category)}</span></p>
      <h3>${position ? `<span class="visually-hidden">추천 ${position}. </span>` : ''}${escape(action.title)}</h3>
      <p class="action-summary">${escape(actionSummary(action))}</p>
      ${review ? `<p class="hint">${escape(action.id)} · ${item.common ? '공통 후보' : escape(item.score) + '점'} · 규칙 순위 ${escape(item.rank)}</p>
        ${item.adjustment ? `<p class="hint">고민 보정 · ${escape(codeName(item.adjustment))}${item.replaced ? ' (' + escape(item.replaced) + ' 대신 선택)' : ''}</p>` : ''}` : ''}
    </div>
    ${reasons.length ? `<div class="action-why"><p class="action-label">왜 지금?</p><ul role="list">${reasons.map(reason =>
      `<li><span class="why-mark${reason.signal && reason.mark !== '●' ? ' signal' : ''}" aria-hidden="true">${reason.mark}</span>${escape(reason.text)}</li>`).join('')}</ul></div>` : ''}
    <ol class="stepper" aria-label="실행 단계">${steps.map((step, i) =>
      `<li><span class="stepper-dot" aria-hidden="true">${i + 1}</span><span class="stepper-text">${escape(step)}</span></li>`).join('')}</ol>
    ${facts.length ? `<dl class="action-facts">${facts.map(([icon, label, value]) =>
      `<div><dt><span aria-hidden="true">${icon}</span> ${label}</dt><dd><ul class="chips" role="list">${value}</ul></dd></div>`).join('')}</dl>` : ''}
    ${detail.length ? `<details><summary>자세히 보기</summary><dl class="defs">${detail.map(([name, value]) =>
      `<div><dt>${name}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl></details>` : ''}
    ${readOnly ? '' : `<form class="screen-only action-response" data-form="action-response" data-report="${escape(report.id)}" data-item="${escape(action.id)}">
      ${Object.entries(reactions).map(([key, label]) => button(label,
        `type="submit" value="${key}" aria-pressed="${tracking?.reaction === key}"`)).join('')}
      ${tracking && tracking.reaction !== 'no' ? `<a href="#actions/${escape(report.id)}/${encodeURIComponent(action.id)}">실행 단계 보기 →</a>` : ''}</form>`}
  </li>`;
}

function trackedRows(activeOnly = false) {
  const reports = new Map(workspace.reports.filter(report => report.store.id === store().id).map(report => [report.id, report]));
  const entries = (workspace.actionProgress || []).flatMap(item => {
    const report = reports.get(item.reportId);
    if (!report || item.reaction === 'no') return [];
    const candidate = [...report.matches, ...(report.alternatives || [])].find(row => row.action.id === item.actionId);
    if (!candidate) return [];
    const steps = actionSteps(candidate.action, item);
    return [{ item, report, candidate, steps }];
  }).filter(entry => !activeOnly || entry.item.completed.length < entry.steps.length);
  if (!entries.length) return '<p class="empty">선택한 액션이 없습니다.</p>';
  return `<ul class="report-list" role="list">${entries.map(({ item, report, candidate, steps }) =>
    `<li><a class="report-list-link" href="#actions/${escape(report.id)}/${encodeURIComponent(item.actionId)}">
      <span class="report-list-title">${escape(candidate.action.title)}</span><span class="report-list-meta">${monthTitle(report.period)} · ${item.completed.length}/${steps.length}단계 완료</span>
      <span aria-hidden="true">→</span></a></li>`).join('')}</ul>`;
}

function actionsPage(id, encodedAction) {
  const report = workspace.reports.find(item => item.id === id);
  const candidate = report && [...report.matches, ...(report.alternatives || [])]
    .find(item => encodeURIComponent(item.action.id) === encodedAction);
  if (!candidate) return `<div class="document-column">${head('내 액션')}
    <div class="document-filters">${storePicker()}</div>${documentSection('선택한 액션', trackedRows())}</div>`;
  const action = candidate.action;
  const tracked = workspace.actionProgress?.find(item => item.reportId === report.id && item.actionId === action.id);
  const steps = actionSteps(action, tracked);
  const month = relatedMonth(report.period, 1);
  const followup = workspace.reports.find(item => item.store.id === report.store.id && item.period === month);
  const relevant = report.signals.filter(signal => Object.hasOwn(candidate.matches, signal.code));
  const position = report.matches.findIndex(item => item.action.id === action.id) + 1 || null;
  return `<div class="document-column document-form">${head(escape(action.title), escape(report.store.name), link('내 액션', '#actions'))}
    <ul class="report-actions action-detail-card" role="list">${actionCard(report, candidate, { position, readOnly: true })}</ul>
    ${documentSection('실행 단계', `<form data-form="action-steps" data-report="${escape(id)}" data-item="${escape(action.id)}">
      <ol class="action-steps">${steps.map((step, i) => `<li><label><input type="checkbox" name="step" value="${i}"${checked(tracked?.completed.includes(i))}> ${escape(step)}</label></li>`).join('')}</ol>
      <div class="actions">${button('진행 상황 저장', 'type="submit"', true)}</div></form>`)}
    ${documentSection('확인 지표와 중단 기준', `<dl class="defs"><dt>확인 지표</dt><dd>${escape(action.metric || '—')}</dd>
      <dt>수정·중단</dt><dd>${escape(action.stop || '—')}</dd></dl>`)}
    ${documentSection('재진단', `<p class="hint">${monthTitle(month)} 자료로 다음 리포트를 발행하면 비교 결과를 볼 수 있어요.</p>
      ${relevant.length ? table(['비교 지표', monthTitle(report.period), monthTitle(month)], relevant.map(signal => [
        escape(signal.title), quantity(signal.current, signal.comparisonUnit),
        quantity(followup?.signals.find(item => item.code === signal.code)?.current, signal.comparisonUnit),
      ])) : ''}
      ${followup ? link('다음 달 리포트 보기', '#reports/' + followup.id) : ''}`)}
  </div>`;
}

// ---- Report blocks ---------------------------------------------------------------------------

const shortMonth = value => Number(value.slice(5)) + '월';
const percent = value => Number.isFinite(value) ? quantity(Math.round(value * 10) / 10, '%') : '—';
const share = (value, total) => total > 0 ? percent(value / total * 100) : '—';
const chartValues = content => `<details class="chart-values screen-only"><summary>값 보기</summary>${content}</details>`;
const reportBlock = (title, body, className = '') =>
  `<section class="document-section report-block${className ? ' ' + className : ''}"><h2>${title}</h2>${body}</section>`;
const panel = (title, body, note = '') =>
  `<div class="report-panel"><div class="report-panel-head"><h3>${title}</h3>${note ? `<span class="hint">${note}</span>` : ''}</div>${body}</div>`;
const panelEmpty = message => `<p class="panel-empty">${message}</p>`;
const legend = items => `<ul class="chart-legend" role="list">${items.map(([className, label, kind = 'box']) =>
  `<li><span class="legend-key ${kind} ${className}" aria-hidden="true"></span>${escape(label)}</li>`).join('')}</ul>`;
const pairLegend = legend([['chart-fill-before', '전월'], ['chart-fill-now', '당월']]);

function changeSentences(report) {
  return [['매출', 'sales'], ['확인된 비용', 'costs'], ['남는 돈', 'profit']].flatMap(([title, key]) => {
    const current = report.metrics[key];
    const previous = report.previousMetrics?.[key];
    if (!Number.isFinite(current) || !Number.isFinite(previous)) return [];
    const change = current - previous;
    return [change === 0 ? `${title}은 전월과 같아요.` : `${title}은 전월보다 ${won(Math.abs(change))} ${change > 0 ? '늘었어요.' : '줄었어요.'}`];
  });
}

// A folded ribbon of parallel lines behind the cover text.
const coverLines = (() => {
  const ribbon = (count, draw) => Array.from({ length: count }, (_, i) => `<path d="${draw(i * 7)}"/>`).join('');
  return `<svg class="report-cover-lines" viewBox="0 0 880 230" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
    ${ribbon(16, d => `M${590 + d} 240V${88 + d * 0.58}L${890 + d} ${-85 + d * 0.58}`)}
    ${ribbon(12, d => `M-10 ${20 + d}L${60 + d} ${-20}`)}</svg>`;
})();

function reportCover(report) {
  const dots = value => new Date(value).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
  const facts = [['데이터 기준월', monthTitle(report.period)], ['발행일', dots(report.createdAt)],
    ...(report.updatedAt ? [['수정 자료 반영', dots(report.updatedAt)]] : [])];
  return `<header class="report-cover">${coverLines}
    <p class="report-cover-top"><span><strong>SAFEBIZ</strong> REPORT</span><span>매출·비용·손익과 추천 액션 요약</span></p>
    <div class="report-cover-main"><div><p class="report-store">${escape(report.store.name)}</p>
      <h1><span class="report-period">${report.period.replace('-', '.')}</span> 경영 리포트</h1></div>
      <dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></div>
  </header>`;
}

function storeBlock(report) {
  const profile = [...(workspace?.stores || []), ...sampleStores].find(item => item.id === report.store.id) || {};
  const facts = [['업종', escape(profile.industry)], ['매장 지역', escape(profile.area)],
    ['직원 수', Number.isFinite(profile.staff) ? `${profile.staff}명 (본인 제외)` : ''],
    ['한 달 영업일', Number.isFinite(profile.daysOpen) ? profile.daysOpen + '일' : '']].filter(([, value]) => value);
  if (!facts.length) return '';
  const rows = [['매장명', escape(report.store.name)], ...facts,
    ['점주 고민', report.concerns.map(item => escape(item.title)).join(' · ') || '선택 없음']];
  return reportBlock('매장 정보', `<dl class="store-facts">${rows.map(([label, value]) =>
    `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`);
}

const costKeys = [
  { key: 'food', label: '식재료' }, { key: 'labor', label: '인건비' }, { key: 'rent', label: '임차료' }, { key: 'management', label: '관리비' },
  { key: 'utilities', label: '공과금' }, { key: 'advertising', label: '광고비' }, { key: 'other', label: '기타' },
];

function costParts(record) {
  if (!record || !Number.isFinite(metrics(record).costs)) return null;
  const extra = (record.extraExpenses || []).reduce((sum, item) => sum + item.amount, 0);
  return { food: record.food, labor: record.labor, rent: record.rent, management: record.management,
    utilities: record.utilities, advertising: record.advertising, other: record.otherFixed + record.otherVariable + extra };
}

function summaryBlock(report) {
  const { sales, breakEven, profit, costs } = report.metrics;
  const before = report.previousMetrics?.profit;
  const needCosts = '비용을 모두 입력하면<br>볼 수 있어요.';
  let breakEvenPanel = panelEmpty(Number.isFinite(costs) ? '본전 매출을 계산할 수 없는<br>비용 구조예요.' : needCosts);
  if (breakEven > 0 && Number.isFinite(sales)) {
    const gap = sales - breakEven;
    const sentence = gap >= 0 ? `본전보다 ${won(gap)} 더 팔았어요.` : `본전보다 ${won(-gap)} 덜 팔았어요.`;
    breakEvenPanel = gauge(sales, breakEven, { markLabel: '본전', caption: `본전 ${compactWon(breakEven)}원`,
      label: `매출 ${won(sales)}, 본전 매출 ${won(breakEven)}. ${sentence}` }) + `<p class="panel-note${gap < 0 ? ' warn' : ''}">${sentence}</p>`;
  }
  const profitPanel = Number.isFinite(profit)
    ? columnPair([{ label: '전월', value: before }, { label: '당월', value: profit, current: true }],
      { label: `남는 돈. 전월 ${won(before)}, 당월 ${won(profit)}.` }) +
      `<p class="panel-note${profit < 0 ? ' warn' : ''}">${profit < 0 ? '이번 달은 손해예요.' : `매출 100원에 ${Math.round(profit / sales * 100) || 0}원이 남았어요.`}</p>`
    : panelEmpty(needCosts);
  const parts = costParts(report.inputs.current);
  let costPanel = panelEmpty(needCosts);
  if (parts && costs > 0) {
    // Darker means a larger share, so four steps and a remainder are enough to read the ring.
    const ranked = costKeys.filter(item => item.key !== 'other').map(item => ({ label: item.label, value: parts[item.key] }))
      .filter(item => item.value > 0).sort((a, b) => b.value - a.value);
    const rest = ranked.slice(4).reduce((sum, item) => sum + item.value, parts.other);
    const rows = [...ranked.slice(0, 4), ...(rest ? [{ label: '그 외', value: rest }] : [])]
      .map((item, i) => ({ ...item, className: 'chart-share-' + (i + 1) }));
    costPanel = donut(rows, { caption: '총비용', center: compactWon(costs) + '원',
      label: `비용 구성. ${rows.map(item => `${item.label} ${share(item.value, costs)}`).join(', ')}.` }) +
      legend(rows.map(item => [item.className, `${item.label} ${share(item.value, costs)}`]));
  }
  return reportBlock('이번 달 한눈에', `<div class="report-panels three">${panel('본전 달성률', breakEvenPanel)}
    ${panel('남는 돈', profitPanel, '전월 비교')}${panel('비용 구성', costPanel, '당월')}</div>${missingExpenses(report.inputs.current)}`);
}

function comparisonBlock(report) {
  const current = { ...report.metrics, transactions: report.inputs.current?.transactions };
  const previous = { ...report.previousMetrics, transactions: report.inputs.previous?.transactions };
  // direction: 1 when an increase is good news, -1 when it is bad news.
  const items = [['매출', 'sales', 1, '원'], ['확인된 비용', 'costs', -1, '원'], ['객단가', 'averageOrder', 1, '원'], ['결제 건수', 'transactions', 1, '건']];
  return reportBlock('전월 대비 진단', `<div class="report-panels two">${items.map(([title, key, direction, unit]) => {
    const value = current[key];
    const prior = previous[key];
    if (!Number.isFinite(value)) return panel(title, panelEmpty(key === 'costs' ? '비용을 모두 입력하면<br>볼 수 있어요.' : '자료가 없어요.'));
    const exact = amount => quantity(Math.round(amount), unit);
    const short = amount => key === 'sales' || key === 'costs' ? compactWon(amount) + '원' : exact(amount);
    const change = Number.isFinite(prior) && prior !== 0 ? Math.round((value - prior) / Math.abs(prior) * 1000) / 10 : null;
    const tone = !change ? 'flat' : Math.sign(change) === direction ? 'good' : 'bad';
    const state = change === null ? '비교 자료 없음' : change === 0 ? '유지' : change > 0 ? '▲ 증가' : '▼ 감소';
    const rows = [{ label: '전월', value: prior, text: short(prior) }, { label: '당월', value, text: short(value), current: true }];
    return panel(title, `<div class="compare"><div><p class="compare-change">${change === null ? '—' : (change > 0 ? '+' : change < 0 ? '−' : '') + quantity(Math.abs(change), '%')}</p>
      <span class="change-pill ${tone}">${state}</span><p class="compare-value">${exact(value)}</p></div>
      ${barPair(rows, { label: `${title}. 전월 ${exact(prior ?? NaN)}, 당월 ${exact(value)}.` })}</div>`);
  }).join('')}</div>`);
}

function trendBlock(report) {
  const history = report.history || [];
  if (history.filter(row => Number.isFinite(row.sales)).length < 2) return '';
  const series = history.map(row => ({ label: shortMonth(row.period), bar: row.sales, line: row.profit, current: row.period === report.period }));
  const hasProfit = history.some(row => Number.isFinite(row.profit));
  const last = history.at(-1);
  const label = `최근 ${history.length}개월 매출${hasProfit ? '과 남는 돈' : ''}. ${monthTitle(last.period)} 매출 ${won(last.sales)}` +
    (Number.isFinite(last.profit) ? `, 남는 돈 ${won(last.profit)}.` : '.');
  // Drawn at two sizes so the type stays readable on phones; CSS shows one.
  return reportBlock(`최근 ${history.length}개월 추이`, `<div class="report-panels">${panel('매출과 남는 돈', `
    <div class="chart-wide">${barLineChart(series, { label, width: 820, height: 260 })}</div>
    <div class="chart-narrow">${barLineChart(series, { label })}</div>
    ${hasProfit ? '' : '<p class="hint">비용 자료가 없어 남는 돈은 그리지 않았어요.</p>'}
    ${chartValues(table(['월', '매출', '확인된 비용', '남는 돈'], history.map(row =>
      [monthTitle(row.period), won(row.sales), won(row.costs), won(row.profit)])))}`,
  legend([['chart-fill-now', '매출'], ...(hasProfit ? [['chart-profit-key', '남는 돈', 'line']] : [])]))}</div>`);
}

function costPanel(report) {
  const [previous, current] = [report.inputs.previous, report.inputs.current].map(costParts);
  if (!current) return '';
  const total = parts => Object.values(parts).reduce((sum, value) => sum + value, 0);
  const rows = costKeys.map(item => ({ label: item.label, previous: previous?.[item.key], current: current[item.key] }));
  const largest = [...rows].sort((a, b) => b.current - a.current).slice(0, 5);
  const moved = previous && [...rows].sort((a, b) => Math.abs(b.current - b.previous) - Math.abs(a.current - a.previous))[0];
  const change = moved ? moved.current - moved.previous : 0;
  const sentence = change ? `전월보다 가장 크게 달라진 비용은 ${moved.label}예요. ${won(Math.abs(change))} ${change > 0 ? '늘었어요.' : '줄었어요.'}`
    : `가장 큰 비용은 ${largest[0].label}예요. 전체의 ${share(largest[0].current, total(current))}예요.`;
  const cell = (value, parts) => parts ? `${won(value)} (${share(value, total(parts))})` : '—';
  return panel('비용 상위 5개', `<p class="block-lead">${sentence}</p>
    ${groupedBars(largest, { label: `비용 항목 비교. ${largest.map(item => `${item.label} ${won(item.current)}`).join(', ')}.` })}
    ${chartValues(table(['항목', '전월', '당월'], rows.map(item => [item.label, cell(item.previous, previous), cell(item.current, current)])))}`,
  previous ? pairLegend : '');
}

function weekdayPanel(report) {
  const values = report.inputs.current?.weekdays;
  if (!Array.isArray(values) || values.length !== 7 || !values.every(Number.isFinite)) return '';
  const lowest = values.indexOf(Math.min(...values));
  const average = values.reduce((sum, value) => sum + value, 0) / 7;
  const sentence = `${weekdays[lowest]}요일이 ${won(values[lowest])}으로 가장 낮아요. 요일 평균의 ${average > 0 ? percent(values[lowest] / average * 100) : '—'}예요.`;
  return panel('요일별 평균 매출', `<p class="block-lead">${escape(sentence)}</p>
    ${weekdayBars(values, { labels: weekdays, label: sentence })}
    ${chartValues(table(['요일', '평균 매출'], weekdays.map((day, i) => [day + '요일', won(values[i])])))}`,
  legend([['chart-fill-now', '최저 요일'], ['chart-average-key', `평균 ${compactWon(average)}원`, 'line']]));
}

function detailBlock(report) {
  const panels = [costPanel(report), weekdayPanel(report)].filter(Boolean);
  return panels.length ? reportBlock('비용과 요일 자세히 보기', `<div class="report-panels${panels.length > 1 ? ' two' : ' single'}">${panels.join('')}</div>`) : '';
}

function reportView(report, readOnly = false, review = false) {
  // Criterion wording follows the current configuration so admin edits show on reports already issued.
  const liveSignals = !readOnly || review ? workspace?.configuration?.signals : null;
  const criterion = item => criterionText(item, liveSignals?.find(signal => signal.code === item.code)?.criterion ?? item.criterion);
  const actionLinks = item => item.status === 'met' ? linkedActions(item, report.matches) : [];
  const actionMark = item => actionLinks(item).length ? `→ 추천 액션 ${actionLinks(item).map(circled).join('')}` : '';
  const signalRow = item => [
    `<strong>${escape(item.title)}</strong><br><small>${escape(item.code)} · ${escape(item.comparison)}</small>`,
    escape(changeText(item, report.inputs)), escape(criterion(item)),
    `<span class="pill ${item.status}">${signalStatusLabel[item.status]}</span>${actionMark(item) ? ` <span class="signal-action">${actionMark(item)}</span>` : ''}`,
  ];
  const signalHeaders = ['신호', '이번 달 변화', '알림 기준', '결과'];
  const signalTable = items => `<div class="signal-table">${table(signalHeaders, items.map(signalRow))}</div>`;
  const ordered = orderSignals(report.signals, review);
  const flagged = ordered.filter(item => item.status === 'met');
  const others = ordered.filter(item => item.status !== 'met');
  const unavailableCount = ordered.filter(item => item.status === 'unavailable').length;
  const signalSummary = flagged.length
    ? `<strong>이번 달 주의 신호 ${flagged.length}개</strong>예요. 알림 기준을 넘은 신호와 연결된 추천 액션이에요.`
    : `이번 달 주의 신호는 없어요. 확인한 신호 ${ordered.filter(item => item.status === 'not-met').length}개 모두 정상 범위예요.` +
      (unavailableCount ? ` 자료가 부족한 신호 ${unavailableCount}개는 판정하지 못했어요.` : '');
  const signalCard = item => {
    const unit = item.unit === '원' ? '원' : item.unit;
    const sentence = `이번 달 ${quantity(item.value, unit)} · 알림 기준 ${quantity(item.threshold, unit)}`;
    return `<li class="signal-card"><div class="signal-card-head"><strong>${escape(item.title)}</strong>
        <span class="pill met">${signalStatusLabel.met}</span></div>
      <p class="signal-change">${escape(changeText(item, report.inputs))}</p>
      ${thresholdBar(item.value, item.threshold, { label: `${item.title}. ${sentence}` })}
      <p class="hint">${escape(sentence)} — ${escape(criterion(item))}</p>
      ${actionMark(item) ? `<p class="signal-action">${actionMark(item)}</p>` : ''}</li>`;
  };
  const rawRows = report.signals.map(item => [
    `<strong>${escape(item.title)}</strong><br><small>${escape(item.code)} · ${escape(item.note || item.comparison)}</small>`,
    quantity(item.current, item.comparisonUnit), quantity(item.reference, item.comparisonUnit),
    quantity(item.value, item.unit), item.threshold === null ? '—' : escape(item.operator) + ' ' + quantity(item.threshold, item.unit),
    `<span class="pill ${item.status}">${signalStatusLabel[item.status]}</span>`,
  ]);
  const otherSignals = review
    ? `<h3>신호 전체</h3>${signalTable(ordered)}<details class="signal-raw"><summary>원래 수치 보기</summary>
        ${table(['신호', '당월', '비교값', '변화·비율', '기준', '판정'], rawRows)}</details>`
    : others.length ? `<details class="signal-others"><summary>정상·자료 부족 신호 ${others.length}개 보기</summary>
        ${signalTable(others)}</details>` : '';
  const inputs = table(['항목', '당월', '전월', '전년 동월'], Object.entries(fields).map(([key, label]) =>
    [label, ...['current', 'previous', 'lastYear'].map(source => quantity(report.inputs[source]?.[key], key === 'transactions' ? '건' : '원'))]));
  const changes = changeSentences(report);
  const alternatives = (report.alternatives || []).filter(item => !item.kept).slice(0, 3);
  return `<div class="document-column report-toolbar screen-only">
      <a href="${review ? '#reviews' : readOnly ? '#welcome' : '#reports'}"><span aria-hidden="true">←</span> ${review ? '검수 목록' : readOnly ? '세이프비즈 소개' : '리포트 목록'}</a>
      ${button('인쇄 · PDF 저장', 'type="button" data-action="print"')}
    </div>
    <article class="document-column report-document">
      ${reportCover(report)}
      ${!readOnly && !review && isReportStale(workspace, report) ? `<div class="stale-report screen-only"><p>이 리포트를 만든 뒤 월별 자료가 바뀌었어요.</p>
        ${button('최신 자료로 업데이트', `type="button" data-action="refresh-report" data-report="${escape(report.id)}"`, true)}</div>` : ''}
      ${changes.length ? `<p class="report-banner">${changes.join(' ')}</p>` : ''}
      ${storeBlock(report)}
      ${summaryBlock(report)}
      ${comparisonBlock(report)}
      ${trendBlock(report)}
      ${detailBlock(report)}
      ${reportBlock('주의 신호', `<p class="signal-summary">${signalSummary}</p>
        ${flagged.length ? `<ul class="signal-cards" role="list">${flagged.map(signalCard).join('')}</ul>` : ''}`)}

      ${reportBlock('추천 액션플랜', report.matches.length ? `<ol class="report-actions" role="list">${report.matches.map((item, i) =>
        actionCard(report, item, { position: i + 1, readOnly, review })).join('')}</ol>` :
        '<p class="empty">현재 조건에서 추천할 액션이 없습니다.</p>', 'action-plan')}
      ${!readOnly && alternatives.length ? `<section class="document-section screen-only"><details><summary>다른 액션 ${alternatives.length}개 더 보기</summary>
        <ol class="report-actions" role="list">${alternatives.map(item => actionCard(report, item, { review })).join('')}</ol></details></section>` : ''}
      <section class="document-section report-signals report-rest">
        <h2>나머지 신호·자료</h2>
        ${otherSignals}
        <details class="report-inputs"><summary>분석에 사용한 월별 자료</summary>
          <dl class="defs"><dt>전월 비교</dt><dd>${monthTitle(report.previousPeriod)}</dd>
            <dt>전년 동월</dt><dd>${monthTitle(report.yearPeriod)}</dd>
            ${review ? `<dt>적용 규칙</dt><dd>${escape(report.version)} · 변경 이력 ${report.revision}건</dd>` : ''}
            <dt>점주 고민</dt><dd>${report.concerns.map(item => escape(item.title)).join(' · ') || '선택 없음'}</dd></dl>
          ${inputs}
          ${report.inputs.current?.extraExpenses?.length ? `<h3>추가 비용 항목</h3>${table(['항목', '구분', '금액'],
            report.inputs.current.extraExpenses.map(item => [escape(item.name), item.type === 'fixed' ? '고정비' : '변동비', won(item.amount)]))}` : ''}
        </details>
      </section>
      ${report.inputs.current?.reviewNotes ? documentSection('손님 반응', `<p class="hint">점주가 직접 입력한 리뷰</p>
        <p class="preserve-lines">${escape(report.inputs.current.reviewNotes)}</p>`) : ''}
      ${!readOnly && repository.listInquiries ? `<div class="document-section screen-only">${link('이 리포트에 대해 문의하기', '#support/' + report.id)}</div>` : ''}
    </article>`;
}

function configOptions(config) {
  return [...config.signals, { code: 'D00', title: '공통 후보' }, ...config.concerns];
}

function configurationPage() {
  const config = workspace.configuration;
  const { settings } = config;
  const ruleRow = (rule, i) => {
    const name = configOptions(config).find(item => item.code === rule.code)?.title;
    const action = config.actions.find(item => item.id === rule.actionId);
    return [`${escape(rule.code)} · ${escape(name)}`, `${escape(rule.actionId)} · ${escape(action?.title)}`,
      `<input type="number" name="rank-${i}" aria-label="${i + 1}번 규칙 순위" value="${rule.rank}" min="1" max="9999" step="1" required>`,
      `<input type="checkbox" name="rule-${i}" aria-label="${i + 1}번 규칙 사용"${checked(rule.enabled === 'Y')}>`,
      button('제거', `type="button" data-action="delete-rule" data-index="${i}"`)];
  };
  const update = button('변경 저장', 'type="submit"', true);
  return `<div class="document-column document-form">
    ${head('매칭 설정', `경영 리포트 적용 규칙 · ${escape(config.version)}`)}
    ${documentSection('데이터 신호', `<form id="signals-form">${table(['신호', '조건', '기준값', '알림 기준 문구', '사용'], config.signals.map(item => [
      `${item.code} · ${escape(item.title)}`, escape(item.condition),
      `<input type="number" step="any" name="threshold-${item.code}" aria-label="${item.code} 기준값" value="${escape(item.threshold)}">`,
      `<input name="criterion-${item.code}" aria-label="${item.code} 알림 기준 문구" value="${escape(item.criterion ?? defaultCriteria[item.code] ?? '')}"
        maxlength="100" class="criterion-input">`,
      `<input type="checkbox" name="enabled-${item.code}" aria-label="${item.code} 사용"${checked(item.enabled === 'Y')}>`,
    ]))}<div class="actions">${update}</div></form>`)}
    ${documentSection('추천 점수와 후보 수', `<form id="settings-form"><div class="form-grid">${[
      ['signalPoints', '신호 점수', 0, 99], ['concernPoints', '고민 점수', 0, 99], ['limit', '후보 수', 1, 10],
    ].map(([key, label, min, max]) => input(key, label, settings[key], `type="number" min="${min}" max="${max}" step="1" required`)).join('')}</div>
    <div class="checkbox-list">
      <label><input type="checkbox" name="excludeDeferred"${checked(settings.excludeDeferred)}>보류 제외</label>
      <label><input type="checkbox" name="excludeMerged"${checked(settings.excludeMerged)}>통합 후보 제외</label>
    </div><div class="actions">${update}</div></form>`)}
    ${documentSection('점주 고민', `<form id="concerns-form">${table(['코드', '문구', '표시'], config.concerns.map(item => [
      escape(item.code), `<input name="title-${item.code}" aria-label="${item.code} 문구" value="${escape(item.title)}" required maxlength="100">`,
      `<input type="checkbox" name="shown-${item.code}" aria-label="${item.code} 표시"${checked(item.enabled === 'Y')}>`,
    ]))}<div class="actions">${update}</div></form>
    <details><summary>고민 추가</summary><form id="add-concern" class="toolbar">${input('title', '문구', '', 'required maxlength="100"')}${button('추가', 'type="submit"')}</form></details>`)}
    ${documentSection('매칭 규칙', `<form id="rules-form">${table(['신호·고민', '액션', '순위', '사용', '관리'], config.rules.map(ruleRow))}
    <div class="actions">${update}</div></form><details><summary>규칙 추가</summary>
    <form id="add-rule" class="toolbar"><label class="field"><span>신호·고민</span><select name="code">${configOptions(config)
      .map(item => option(item.code, item.code + ' · ' + item.title)).join('')}</select></label>
    <label class="field"><span>액션</span><select name="actionId">${config.actions.map(action =>
      action.archived ? '' : option(action.id, action.id + ' · ' + action.title)).join('')}</select></label>
    ${input('rank', '순위', 1, 'type="number" min="1" max="9999" step="1" required')}${button('추가', 'type="submit"')}</form></details>`)}
    ${documentSection('변경 이력', workspace.changes.length ? table(['일시', '변경 항목', '변경 전후'],
      [...workspace.changes].reverse().map(item => [timestamp(item.at), escape(item.label),
        `<details class="change-detail"><summary>보기</summary><pre>${escape(JSON.stringify({ '변경 전': item.before, '변경 후': item.after }, null, 2))}</pre></details>`]))
      : '<p class="empty">기록된 변경이 없습니다.</p>')}
  </div>`;
}

const actionTextFields = { summary: '한 줄 요약 (40자 이내)', situation: '확인할 상황', method: '실행 방법', metric: '확인 지표', sources: '확인 자료',
  measures: '대책안', stop: '수정·중단 기준', steps: '실행 단계 (한 줄에 하나씩)' };

function libraryPage(id) {
  const items = workspace.configuration.actions;
  const action = items.find(item => encodeURIComponent(item.id) === id);
  if (id === 'new' || action) {
    const current = action || {};
    return `<div class="document-column document-form">${head(action ? escape(action.title) : '액션 추가', '', link('라이브러리', '#library'))}
      ${documentSection('액션 정보', `<form id="library-edit" data-item="${escape(current.id)}"><div class="form-grid">
        ${input('actionId', '액션 ID', current.id, action ? 'readonly' : 'required maxlength="40" pattern="[A-Za-z0-9\\-]+"')}
        ${input('title', '제목', current.title, 'required maxlength="120"')}
        ${input('category', '분류', current.category, 'required maxlength="60"')}
        <label class="field"><span>검토 상태</span><select name="review">${[...new Set(['유지', '신설', '수정', '보류', '통합 후보', current.review].filter(Boolean))]
          .map(value => option(value, value, current.review)).join('')}</select></label>
        <label class="field"><span>추천 사용</span><select name="enabled">${option('Y', '사용', current.enabled || 'Y')}${option('N', '미사용', current.enabled)}</select></label>
      </div><div class="library-fields">${Object.entries(actionTextFields).map(([key, label]) => `<label class="field"><span>${label}</span>
        <textarea name="${key}" rows="3" maxlength="3000">${escape(key === 'steps' ? current.steps?.join('\n') : current[key])}</textarea></label>`).join('')}</div>
      <div class="actions">${action ? button(action.archived ? '복원' : '보관함으로 이동', `type="submit" value="${action.archived ? 'restore' : 'archive'}" formnovalidate`) : ''}
        ${button('액션 저장', 'type="submit" value="save"', true)}</div></form>`)}
    </div>`;
  }
  const counts = new Map();
  for (const row of workspace.actionProgress || []) {
    if (!counts.has(row.actionId)) counts.set(row.actionId, {});
    const total = counts.get(row.actionId);
    total[row.reaction] = (total[row.reaction] || 0) + 1;
  }
  return `<div class="document-column document-form">${head('액션플랜 라이브러리', '', link('액션 추가', '#library/new', true))}
    ${documentSection('등록된 액션', `<div class="document-filters"><label class="field"><span>ID 또는 제목 검색</span><input type="search" data-filter="library"></label>
      <label class="field"><span>추천 상태</span><select data-filter="library-state"><option value="">전체</option><option>추천 가능</option><option>보류</option><option>통합 후보</option><option>미사용</option><option>보관 중</option></select></label></div>
      ${table(['액션', '분류', '상태', '해볼게요 / 실행 중 / 안 맞아요'], items.map(item => {
        const total = counts.get(item.id) || {};
        const status = item.archived ? '보관 중' : item.enabled !== 'Y' ? '미사용' :
          ['보류', '통합 후보'].includes(item.review) ? item.review : '추천 가능';
        return [`<a href="#library/${encodeURIComponent(item.id)}">${escape(item.id)} · ${escape(item.title)}</a>`, escape(item.category),
          status,
          `${total.try || 0} / ${total.doing || 0} / ${total.no || 0}`];
      }))}`)}</div>`;
}

function publicPage(page, section) {
  nav.innerHTML = '';
  account.innerHTML = '';
  main.classList.toggle('document-page', page !== 'welcome');
  const start = runtime && !workspace ? '#signup' : '#overview';
  if (page === 'sample') {
    main.innerHTML = sampleReport ? `<p class="notice screen-only">예시 매장 데이터예요.</p>${reportView(sampleReport, true)}
      <div class="document-column screen-only">${link('우리 매장 시작하기', start, true)}</div>` :
      `<div class="document-column">${notice(initializationError ? '샘플 리포트를 불러오지 못했습니다.' : '샘플 리포트를 불러오는 중입니다.', Boolean(initializationError))}
      <a href="#welcome">세이프비즈 소개로 돌아가기</a></div>`;
    return;
  }
  const alreadyVisible = main.querySelector('.landing-header');
  if (!alreadyVisible || main.dataset.landingStart !== start) {
    main.dataset.landingStart = start;
    main.innerHTML = landing({ start, needsAccount: start === '#signup' });
  }
  if (!alreadyVisible || renderRoute !== location.hash) {
    const target = ['features', 'plans'].includes(section) && document.getElementById(`landing-${section}`);
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView();
    }
    else window.scrollTo(0, 0);
  }
}

const inquiryCategories = ['데이터 연결', '리포트', '계정', '요금', '기능', '액션플랜', '기타'];
const inquiryStatuses = ['접수', '검토 중', '반영 예정', '보류', '답변 완료'];

function supportPage(id) {
  const report = workspace.reports.find(item => item.id === id);
  const body = repository.listInquiries ? `<div class="document-filters">${report ? '' : storePicker()}</div>
    ${documentSection('문의·건의 남기기', `<form id="new-inquiry" data-report="${escape(report?.id)}">
      ${report ? `<p class="hint">첨부 리포트 · ${escape(report.store.name)} · ${monthTitle(report.period)} · ${escape(report.id)}</p>` : ''}
      <div class="form-grid"><label class="field"><span>유형</span><select name="kind"><option>문의</option><option>건의</option></select></label>
      <label class="field"><span>분류</span><select name="category">${inquiryCategories.map(value => option(value, value, report ? '리포트' : '기타')).join('')}</select></label>
      ${input('title', '제목', '', 'required maxlength="120"')}</div>
      <label class="field inquiry-body"><span>내용</span><textarea name="body" rows="5" required maxlength="3000"></textarea></label>
      <label class="field inquiry-body"><span>사진 최대 3장 (JPG·PNG·WebP, 각 1MB)</span>
        <input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple></label>
      <div class="actions">${button('접수', 'type="submit"', true)}</div></form>`)}
    ${documentSection('내 문의·건의', '<div data-remote="support" aria-live="polite">불러오는 중입니다.</div>')}` :
    '<p class="hint">문의 접수는 공유 작업공간에 로그인한 뒤 이용할 수 있어요.</p>';
  return `<div class="document-column document-form">${head('문의·건의')}${body}</div>`;
}

function operationsPage() {
  return `<div class="document-column document-form">${head('관리자 운영')}
    <div data-remote="admin" aria-live="polite">불러오는 중입니다.</div></div>`;
}

function reviewsPage(id) {
  return `<div class="document-column"><div data-remote="reviews" data-review="${escape(id)}" aria-live="polite">불러오는 중입니다.</div></div>`;
}

function inquiryEntries(items, admin = false) {
  return items.length ? items.map(item => `<details class="inquiry-entry"><summary>${escape(item.title)} · ${escape(item.status)}</summary>
    <p class="hint">${escape(item.store_name)} · ${escape(item.kind)} · ${escape(item.category)} · ${timestamp(item.created_at)}</p>
    ${item.report_id ? `<p class="hint">리포트 번호 · ${escape(item.report_id)}</p>` : ''}
    <p class="preserve-lines">${escape(item.body)}</p>
    ${button('첨부 사진 보기', `type="button" data-action="inquiry-photos" data-ticket="${escape(item.id)}"`)}<div class="inquiry-photos" aria-live="polite"></div>
    ${item.answer ? `<p class="preserve-lines"><strong>답변</strong> ${escape(item.answer)}</p>` : ''}
    ${admin ? `<form data-form="inquiry-answer" data-ticket="${escape(item.id)}">
      <label class="field"><span>처리 상태</span><select name="status">${inquiryStatuses.map(value => option(value, value, item.status)).join('')}</select></label>
      <label class="field inquiry-body"><span>답변</span><textarea name="answer" rows="3" maxlength="3000">${escape(item.answer)}</textarea></label>
      <div class="actions">${button('답변·상태 저장', 'type="submit"', true)}</div></form>` : ''}
  </details>`).join('') : '<p class="empty">접수된 내역이 없습니다.</p>';
}

const photoType = /^image\/(jpeg|png|webp)$/;
const photoUrl = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

async function readInquiryPhotos(data) {
  const files = data.getAll('photos').filter(file => file.size > 0);
  if (files.length > 3 || files.some(file => file.size > 1000000 || !photoType.test(file.type))) {
    throw new Error('JPG·PNG·WebP 사진을 최대 3장, 각 1MB 이하로 올려 주세요.');
  }
  return Promise.all(files.map(file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name.slice(0, 120), url: reader.result });
    reader.onerror = () => reject(new Error('첨부 사진을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  })));
}

const issuedRows = reports => table(['매장', '귀속 월', '발행 시각'], reports.map(item =>
  [escape(item.store), monthTitle(item.period), timestamp(item.createdAt)]));

async function showRemoteContent(container) {
  try {
    if (container.dataset.remote === 'support') {
      const inquiries = await repository.listInquiries();
      if (container.isConnected) container.innerHTML = inquiryEntries(inquiries.filter(item => item.owner_id === repository.user.id));
      return;
    }
    if (container.dataset.remote === 'reviews') {
      const reviews = await repository.listReviews();
      if (!container.isConnected) return;
      const draft = reviews.find(item => item.id === container.dataset.review);
      container.innerHTML = draft ? `<div class="screen-only document-section-action"><h2>${escape(draft.status)}</h2>
        ${draft.status === '검수 대기' ? `<form id="approve-review" data-review="${escape(draft.id)}">${button('검수 승인 · 발행', 'type="submit"', true)}</form>` : ''}
        </div>${reportView(draft.report, true, true)}` : head('리포트 검수') +
        (reviews.length ? table(['매장', '귀속 월', '상태'], reviews.map(item => [
          `<a href="#reviews/${escape(item.id)}">${escape(item.report.store.name)}</a>`, monthTitle(item.report.period), escape(item.status),
        ])) : '<p class="empty">검수 내역이 없습니다.</p>');
      return;
    }
    const [overview, inquiries, accesses, settings] = await Promise.all([repository.operationsOverview(), repository.listInquiries(),
      repository.accessLog(), repository.publicationSettings()]);
    if (!container.isConnected) return;
    container.innerHTML = documentSection('운영 현황', `<p>회원 작업공간 ${overview.members.length} · 발행 리포트 ${overview.reports.length} · 신규 문의·건의 ${overview.inquiryCount}</p>`) +
      documentSection('회원 작업공간', `<form id="member-lookup" class="toolbar">
        <label class="field"><span>회원</span><select name="member" required>${overview.members.map(item =>
          option(item.id, `${item.stores.join(', ')} · 리포트 ${item.reportCount}건`)).join('')}</select></label>
        ${input('reason', '열람 사유', '', 'required maxlength="300"')}${button('회원 상세 열람', 'type="submit"')}
        </form><div id="member-detail" aria-live="polite"></div>`) +
      documentSection('리포트 발행 내역', overview.reports.length ? issuedRows(overview.reports) : '<p class="empty">발행된 리포트가 없습니다.</p>') +
      documentSection('발행 설정', `<form id="publication-settings"><div class="checkbox-list"><label>
        <input type="checkbox" name="autoPublish"${checked(settings?.auto_publish)}>정기 리포트를 검수 대기 없이 자동 발행</label></div>
        <p class="hint">매월 5일 오전 6시에 전월 자료를 처리합니다.</p><div class="actions">${button('발행 설정 저장', 'type="submit"', true)}</div></form>`) +
      documentSection('문의·건의 관리', inquiryEntries(inquiries, true)) +
      documentSection('관리자 열람 기록', accesses.length ? button('CSV 내보내기', 'type="button" data-action="access-csv"') + table(['일시', '열람자 ID', '회원 ID', '사유'], accesses.map(item => [
        timestamp(item.accessed_at), escape(item.actor_id), escape(item.owner_id), escape(item.reason),
      ])) : '<p class="empty">기록된 열람 내역이 없습니다.</p>');
  } catch (error) {
    if (container.isConnected) container.textContent = error.status === 404 ? '공유 데이터베이스에 운영 기능 설정이 필요합니다.' : error.message;
  }
}

function authView(page = 'login', message = '', error = false) {
  main.classList.remove('document-page');
  nav.innerHTML = '';
  account.innerHTML = '';
  if (page === 'check-email') {
    main.innerHTML = `<div class="login">${head('이메일을 확인해 주세요', '가입 확인 링크를 이 브라우저에서 열어 주세요.')}${notice(message, error)}
      <div class="toolbar">${link('로그인', '#login', true)}<a href="#signup">다른 이메일로 가입</a></div></div>`;
    return;
  }
  const signup = page === 'signup';
  main.innerHTML = `<div class="login">${head(signup ? '이메일로 회원가입' : '세이프비즈 로그인')}${notice(message, error)}
    <form class="panel" id="${signup ? 'signup-form' : 'login-form'}">
    ${input('email', '이메일', '', 'type="email" required maxlength="254" autocomplete="username"')}
    ${input('password', '비밀번호', '', signup ? 'type="password" required minlength="8" autocomplete="new-password"' :
      'type="password" required autocomplete="current-password"')}
    ${signup ? input('confirmPassword', '비밀번호 확인', '', 'type="password" required minlength="8" autocomplete="new-password"') : ''}
    ${signup ? '<p class="hint">비밀번호는 8자 이상 입력해 주세요.</p>' : ''}
    ${button(signup ? '회원가입' : '로그인', 'type="submit"', true)}</form>
    <div class="toolbar auth-links"><a href="${signup ? '#login' : '#signup'}">${signup ? '이미 계정이 있어요 · 로그인' : '회원가입'}</a>
      <a href="#sample">가입 전 샘플 리포트 보기</a></div></div>`;
}

async function load() {
  if (repository.canReview) {
    workspace = { stores: [], records: {}, reports: [] };
    revision = 0;
    return;
  }
  const saved = await repository.load();
  workspace = saved.state;
  revision = saved.revision;
  chooseStore(workspace.stores[0]?.id);
}

function flash(message, error = false) {
  const element = document.querySelector('#notice');
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('error', error);
  element.setAttribute('role', error ? 'alert' : 'status');
  element.scrollIntoView({ block: 'nearest' });
}

function render() {
  recordDirty = false;
  const [requested, id, detail] = route();
  main.classList.toggle('landing-page', requested === 'welcome');
  workspaceBrand.href = workspace ? '#overview' : '#welcome';
  if (['welcome', 'sample'].includes(requested)) {
    publicPage(requested, id);
    if (requested !== 'welcome') window.scrollTo(0, 0);
    renderRoute = location.hash;
    return;
  }
  if (!workspace) {
    const message = nextNotice;
    nextNotice = '';
    authView(requested, message, nextError);
    nextError = false;
    window.scrollTo(0, 0);
    return;
  }
  const staff = repository.canReview;
  if (!staff && !workspace.stores.length) {
    nav.innerHTML = '';
    account.innerHTML = repository.user ? button('로그아웃', 'data-action="logout"') : '';
    main.classList.add('document-page');
    main.innerHTML = notice(nextNotice, nextError) + profilePage();
    nextNotice = '';
    nextError = false;
    return;
  }
  const menu = menuFor({ admin: staff && repository.isAdmin, reviewer: staff && !repository.isAdmin, localAdmin: !staff && localAdmin() });
  const page = Object.hasOwn(menu, requested) ? requested : Object.keys(menu)[0];
  // A page outside this role's menu (e.g. an owner opening #rules) lands on the first menu page.
  if (page !== requested) history.replaceState(null, '', location.pathname + location.search + '#' + page);
  if (staff) workspaceBrand.href = '#' + Object.keys(menu)[0];
  const report = page === 'reports' && id ? workspace.reports.find(item => item.id === id) : null;
  const pages = { overview, data: dataPage, records, reports, actions: actionsPage, library: libraryPage,
    rules: configurationPage, profile: profilePage, support: supportPage, admin: operationsPage, reviews: reviewsPage };
  nav.innerHTML = Object.entries(menu).map(([key, label]) =>
    `<a href="#${key}"${key === page ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  account.innerHTML = repository.user ? `<span>${escape(repository.user.email)}</span>${button('로그아웃', 'data-action="logout"')}` : '';
  main.classList.add('document-page');
  if (staff && Object.hasOwn(ruleMenu, page) && !workspace.configuration) {
    // Staff start with an empty stub; the admin's own workspace holds the configuration until it moves to a shared table.
    main.innerHTML = '<div class="document-column"><p>불러오는 중입니다.</p></div>';
    void perform(async () => {
      const saved = await repository.load();
      workspace = saved.state;
      revision = saved.revision;
      render();
    });
    return;
  }
  main.innerHTML = notice(nextNotice || (page === 'reports' && id && !report ? '리포트를 찾을 수 없습니다.' : ''), nextError) +
    (report ? reportView(report) : pages[page](id, detail));
  const remote = main.querySelector('[data-remote]');
  if (remote) void showRemoteContent(remote);
  nextNotice = '';
  nextError = false;
  if (renderRoute !== location.hash) {
    renderRoute = location.hash;
    window.scrollTo(0, 0);
  }
}

async function commit(state) {
  const saved = await repository.save(state, revision);
  workspace = saved.state;
  revision = saved.revision;
}

const readNumber = (data, name) => parseAmount(data.get(name));

function readStoreProfile(data) {
  const name = data.get('name').trim();
  const businessNumber = data.get('businessNumber').trim().replaceAll('-', '');
  if (!name || (businessNumber && !/^\d{10}$/.test(businessNumber))) throw new Error('매장명과 사업자등록번호를 확인해 주세요.');
  return { name, businessNumber, industry: data.get('industry').trim(), area: data.get('area').trim(),
    phone: data.get('phone').trim(), daysOpen: readNumber(data, 'daysOpen'), staff: readNumber(data, 'staff') };
}

function readRecord(data) {
  const names = data.getAll('supplierName');
  const amounts = data.getAll('supplierAmount');
  const suppliers = names.map((name, index) => ({ name: name.trim(), amount: amounts[index] })).filter(row => row.name || row.amount);
  if (suppliers.some(row => !row.name || row.amount === '')) throw new Error('거래처 이름과 매입액을 함께 입력해 주세요.');
  if (new Set(suppliers.map(row => row.name)).size !== suppliers.length) throw new Error('거래처 이름이 중복되어 있습니다.');
  const expenseTypes = data.getAll('expenseType');
  const expenseAmounts = data.getAll('expenseAmount');
  const extraExpenses = data.getAll('expenseName').map((name, i) => ({
    name: name.trim(), type: expenseTypes[i], amount: expenseAmounts[i],
  })).filter(item => item.name || item.amount !== '');
  if (extraExpenses.some(item => !item.name || item.amount === '' || !['fixed', 'variable'].includes(item.type))) {
    throw new Error('추가 비용의 항목명과 구분, 금액을 확인해 주세요.');
  }
  if (new Set(extraExpenses.map(item => item.name)).size !== extraExpenses.length) throw new Error('추가 비용 항목명이 중복되어 있습니다.');
  const values = Object.fromEntries(Object.keys(fields).map(key => [key, readNumber(data, key)]));
  const channelSales = Object.fromEntries(Object.keys(channels).map(key => [key, readNumber(data, 'channel-' + key)]));
  const channelAmounts = Object.values(channelSales).filter(Number.isFinite);
  const channelTotal = channelAmounts.reduce((sum, amount) => sum + amount, 0);
  if (values.sales === null && channelAmounts.length) values.sales = channelTotal;
  if (values.sales !== null && channelTotal > values.sales) throw new Error('채널별 매출의 합계가 매출보다 큽니다.');
  if (values.sales > 999999999999) throw new Error('매출 입력 범위를 확인해 주세요.');
  return {
    ...values,
    ...(channelAmounts.length ? { channelSales } : {}),
    extraExpenses: extraExpenses.map(item => ({ ...item, amount: parseAmount(item.amount) })),
    reviewNotes: data.get('reviewNotes')?.trim() || '',
    weekdays: weekdays.map((_, i) => readNumber(data, 'weekday' + i)),
    suppliers: suppliers.map(row => ({ name: row.name, amount: parseAmount(row.amount) })),
    concerns: data.getAll('concern'),
  };
}

function recordChange(state, label, before, after) {
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  state.changes.push({ at: new Date().toISOString(), label, before, after });
}

const sectionNames = { signals: '데이터 신호', settings: '추천 점수와 후보 수', concerns: '점주 고민', rules: '매칭 규칙', actions: '액션플랜' };

function changeConfiguration(state, section, after) {
  const before = state.configuration[section];
  if (Array.isArray(before)) {
    const key = item => section === 'rules' ? item.code + ' · ' + item.actionId : item.code ?? item.id;
    const prior = new Map(before.map(item => [key(item), item]));
    const next = new Map(after.map(item => [key(item), item]));
    for (const id of new Set([...prior.keys(), ...next.keys()])) {
      recordChange(state, sectionNames[section] + ' · ' + id, prior.get(id) ?? null, next.get(id) ?? null);
    }
  } else {
    recordChange(state, sectionNames[section], before, after);
  }
  state.configuration[section] = after;
}

function editLibrary(state, id, data, operation) {
  const items = state.configuration.actions;
  const current = items.find(item => item.id === id);
  if (operation === 'archive' || operation === 'restore') {
    if (!current) throw new Error('액션을 찾을 수 없습니다.');
    changeConfiguration(state, 'actions', items.map(item => item === current ? { ...item, archived: operation === 'archive' } : item));
    return current.id;
  }
  const actionId = current?.id || data.get('actionId').trim();
  const title = data.get('title').trim();
  const category = data.get('category').trim();
  if (!/^[A-Za-z0-9-]{1,40}$/.test(actionId) || !title || !category) throw new Error('액션 ID, 제목, 분류를 확인해 주세요.');
  if (!current && items.some(item => item.id.toLowerCase() === actionId.toLowerCase())) throw new Error('이미 사용 중인 액션 ID입니다.');
  const text = Object.fromEntries(Object.keys(actionTextFields).map(key => [key, data.get(key).trim()]));
  const updated = { ...current, ...text, id: actionId, title, category, steps: text.steps.split('\n').map(line => line.trim()).filter(Boolean),
    enabled: data.get('enabled'), review: data.get('review') };
  changeConfiguration(state, 'actions', current ? items.map(item => item === current ? updated : item) : [...items, updated]);
  return actionId;
}

function saveTracking(state, form, data, reaction) {
  const report = state.reports.find(item => item.id === form.dataset.report);
  const action = report && [...report.matches, ...(report.alternatives || [])].find(item => item.action.id === form.dataset.item)?.action;
  if (!action) throw new Error('추천 액션을 찾을 수 없습니다.');
  state.actionProgress ??= [];
  const existing = state.actionProgress.find(item => item.reportId === report.id && item.actionId === action.id);
  const tracking = existing || { reportId: report.id, actionId: action.id, reaction: 'doing', completed: [] };
  if (form.dataset.form === 'action-response') {
    if (!Object.hasOwn(reactions, reaction || '')) throw new Error('액션에 대한 반응을 선택해 주세요.');
    tracking.reaction = reaction;
  } else {
    const steps = actionSteps(action, existing);
    tracking.completed = [...new Set(data.getAll('step').map(Number))].filter(i => Number.isInteger(i) && i >= 0 && i < steps.length);
    tracking.steps = steps;
    if (tracking.reaction === 'no') tracking.reaction = 'doing';
  }
  if (!existing) state.actionProgress.push(tracking);
}

// Older workspaces have no `criterion`; leave it unset while the admin keeps the built-in wording.
function criterionField(item, text) {
  if (item.criterion === undefined && text === (defaultCriteria[item.code] ?? '')) return {};
  return { criterion: text };
}

function editConfiguration(state, formId, data) {
  const config = state.configuration;
  switch (formId) {
    case 'signals-form': {
      const signals = config.signals.map(item => ({
        ...item, threshold: readNumber(data, 'threshold-' + item.code),
        enabled: data.has('enabled-' + item.code) ? 'Y' : 'N',
        ...criterionField(item, (data.get('criterion-' + item.code) ?? '').trim()),
      }));
      if (signals.some(item => item.enabled === 'Y' && item.threshold === null)) {
        throw new Error('사용할 신호에는 기준값을 입력해 주세요.');
      }
      changeConfiguration(state, 'signals', signals);
      break;
    }
    case 'settings-form':
      changeConfiguration(state, 'settings', {
        signalPoints: readNumber(data, 'signalPoints'), concernPoints: readNumber(data, 'concernPoints'),
        limit: readNumber(data, 'limit'), excludeDeferred: data.has('excludeDeferred'), excludeMerged: data.has('excludeMerged'),
      });
      break;
    case 'concerns-form': {
      const concerns = config.concerns.map(item => ({
        ...item, title: data.get('title-' + item.code).trim(), enabled: data.has('shown-' + item.code) ? 'Y' : 'N',
      }));
      if (concerns.some(item => !item.title)) throw new Error('고민 문구를 입력해 주세요.');
      changeConfiguration(state, 'concerns', concerns);
      break;
    }
    case 'add-concern': {
      const title = data.get('title').trim();
      if (!title) throw new Error('고민 문구를 입력해 주세요.');
      const next = Math.max(7, ...config.concerns.map(item => Number(item.code.slice(1)))) + 1;
      changeConfiguration(state, 'concerns', [...config.concerns, { code: 'G' + next, title, enabled: 'Y' }]);
      break;
    }
    case 'rules-form':
      changeConfiguration(state, 'rules', config.rules.map((item, i) => ({
        ...item, rank: readNumber(data, 'rank-' + i), enabled: data.has('rule-' + i) ? 'Y' : 'N',
      })));
      break;
    case 'add-rule': {
      const code = data.get('code');
      const actionId = data.get('actionId');
      if (config.rules.some(item => item.code === code && item.actionId === actionId)) {
        throw new Error('같은 신호·고민과 액션을 연결한 규칙이 이미 있습니다.');
      }
      changeConfiguration(state, 'rules', [...config.rules, { code, actionId, rank: readNumber(data, 'rank'), enabled: 'Y' }]);
      break;
    }
    default: throw new Error('저장 대상을 확인해 주세요.');
  }
}

async function perform(work, control) {
  if (busy) return;
  busy = true;
  if (control) control.disabled = true;
  try {
    await work();
  } catch (error) {
    if (runtime && !repository.user && workspace) {
      workspace = null;
      authView('login', error.message, true);
    } else {
      flash(error.message, true);
    }
  } finally {
    busy = false;
    if (control) control.disabled = false;
  }
}

main.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'add-store' && !leaveRecord()) return;
  const data = new FormData(form);
  void perform(async () => {
    if (form.id === 'signup-form') {
      const password = data.get('password');
      if (password !== data.get('confirmPassword')) throw new Error('비밀번호와 비밀번호 확인이 일치하지 않아요.');
      const redirect = new URL(location.pathname, location.origin);
      redirect.searchParams.set('confirm', 'signup');
      const signedIn = await repository.signUp(data.get('email').trim(), password, redirect.href);
      if (signedIn) await load();
      location.hash = signedIn ? 'overview' : 'check-email';
      return;
    }
    if (form.id === 'login-form') {
      await repository.signIn(data.get('email').trim(), data.get('password'));
      await load();
      render();
      return;
    }
    if (form.id === 'new-inquiry') {
      const report = workspace.reports.find(item => item.id === form.dataset.report);
      const title = data.get('title').trim();
      const body = data.get('body').trim();
      if (!title || !body) throw new Error('제목과 내용을 입력해 주세요.');
      await repository.createInquiry({ store_name: (report?.store || store()).name, report_id: report?.id || null,
        kind: data.get('kind'), category: data.get('category'), title, body, photos: await readInquiryPhotos(data) });
      nextNotice = '문의·건의를 접수했습니다.';
      render();
      return;
    }
    if (form.dataset.form === 'inquiry-answer') {
      await repository.answerInquiry(form.dataset.ticket, data.get('status'), data.get('answer'));
      nextNotice = '답변과 처리 상태를 저장했습니다.';
      render();
      return;
    }
    if (form.id === 'member-lookup') {
      const result = document.querySelector('#member-detail');
      const reason = data.get('reason').trim();
      if (!reason) throw new Error('열람 사유를 입력해 주세요.');
      const member = await repository.viewMember(data.get('member'), reason);
      if (result?.isConnected) result.innerHTML = table(['매장', '사업자등록번호', '업종', '지역', '휴대폰', '자료가 등록된 월'],
        member.stores.map(item => [escape(item.name), escape(item.businessNumber), escape(item.industry), escape(item.area),
          escape(item.phone), (member.recordMonths[item.id] || []).map(monthTitle).join(' · ')])) + issuedRows(member.reports);
      return;
    }
    if (form.id === 'publication-settings' || form.id === 'approve-review') {
      if (form.id === 'publication-settings') {
        await repository.savePublicationSettings(data.has('autoPublish'));
        nextNotice = '발행 설정을 저장했습니다.';
      } else {
        const status = await repository.approveReview(form.dataset.review);
        nextNotice = status === '발행 완료' ? '검수 리포트를 발행했습니다.' : '같은 달에 이미 발행된 리포트가 있습니다.';
        await load();
      }
      render();
      return;
    }
    if (ruleForms.has(form.id) && !canManageRules()) return;
    const next = structuredClone(workspace);
    if (form.id === 'first-store') {
      if (next.stores.length) throw new Error('이미 등록된 매장이 있습니다.');
      const id = crypto.randomUUID();
      next.stores.push({ id, ...readStoreProfile(data) });
      await commit(next);
      chooseStore(id);
      nextNotice = '매장을 등록했습니다. 이번 달 자료를 입력해 주세요.';
      if (location.hash !== '#records') { location.hash = 'records'; return; }
    } else if (form.id === 'add-store') {
      const name = data.get('name').trim();
      if (!name) throw new Error('매장명을 입력해 주세요.');
      const id = crypto.randomUUID();
      next.stores.push({ id, name });
      await commit(next);
      chooseStore(id);
      nextNotice = '매장을 추가했습니다.';
    } else if (form.id === 'store-profile') {
      Object.assign(next.stores.find(item => item.id === store().id), readStoreProfile(data));
      await commit(next);
      nextNotice = '매장 정보를 저장했습니다.';
    } else if (form.dataset.form === 'action-response' || form.dataset.form === 'action-steps') {
      saveTracking(next, form, data, event.submitter?.value);
      await commit(next);
      nextNotice = '액션 진행을 저장했습니다.';
    } else if (form.id === 'library-edit') {
      const id = editLibrary(next, form.dataset.item, data, event.submitter?.value);
      await commit(next);
      nextNotice = '액션 변경을 저장했습니다.';
      const href = '#library/' + encodeURIComponent(id);
      if (location.hash !== href) { location.hash = href; return; }
    } else if (form.id === 'record-form') {
      next.records[store().id] ??= {};
      next.records[store().id][period] = readRecord(data);
      const publish = event.submitter?.value === 'report';
      const existing = next.reports.find(item => item.store.id === store().id && item.period === period);
      if (publish && next.records[store().id][period].sales === null) throw new Error('월별 자료에 매출을 입력해 주세요.');
      const refresh = Boolean(existing) && isReportStale(next, existing);
      let report = existing;
      if (refresh) report = refreshReport(next, existing);
      else if (publish && !existing) {
        report = withHistory(next, store(), createReport(next, store(), period));
        next.reports.unshift(report);
      }
      await commit(next);
      recordDirty = false;
      nextNotice = refresh ? '자료를 저장하고 이 달 리포트에 반영했습니다.' : publish && !existing ? '경영 리포트를 발행했습니다.' : '월별 자료를 저장했습니다.';
      if (publish) {
        location.hash = 'reports/' + report.id;
        return;
      }
    } else if (ruleForms.has(form.id)) {
      const changes = next.changes.length;
      editConfiguration(next, form.id, data);
      if (next.changes.length > changes) {
        await commit(next);
        nextNotice = '매칭 설정을 저장했습니다.';
      } else {
        nextNotice = '변경된 설정이 없습니다.';
      }
    } else {
      return;
    }
    render();
    document.querySelector('#notice')?.scrollIntoView({ block: 'nearest' });
  }, event.submitter);
});

function filterLibrary() {
  const term = main.querySelector('[data-filter="library"]').value.trim().toLocaleLowerCase('ko-KR');
  const status = main.querySelector('[data-filter="library-state"]').value;
  for (const row of main.querySelectorAll('tbody tr')) {
    row.hidden = !row.cells[0].textContent.toLocaleLowerCase('ko-KR').includes(term) || Boolean(status && row.cells[2].textContent !== status);
  }
}

main.addEventListener('input', event => {
  const field = event.target;
  if (field.dataset.filter === 'library') filterLibrary();
  if (field.dataset.amount !== undefined && !event.isComposing) {
    const { value, caret } = formatWithCaret(field.value, field.selectionStart ?? field.value.length);
    if (value !== field.value) {
      field.value = value;
      if (document.activeElement === field) field.setSelectionRange(caret, caret);
    }
    const reading = field.closest('.field')?.querySelector('.amount-reading');
    if (reading) reading.textContent = readAmount(Number(value.replaceAll(',', '')));
  }
  if (field.form?.id === 'record-form') {
    recordDirty = true;
    updateRecordSummary();
  }
});

const setAmount = (field, value) => {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};

// A Korean IME left on while typing amounts would leave letters behind.
main.addEventListener('compositionend', event => {
  if (event.target.dataset.amount !== undefined) setAmount(event.target, event.target.value);
});

main.addEventListener('paste', event => {
  if (event.target.dataset.amount === undefined) return;
  const text = event.clipboardData.getData('text');
  if (!hasSeveralCells(text)) return;
  // Left to the browser, several cells would run together into one number.
  event.preventDefault();
  const row = event.target.closest('[data-paste-row]');
  const amounts = row && pastedAmounts(text);
  if (!amounts) {
    flash(row ? '붙여넣은 칸에 금액이 아닌 값이 있어요. 0 이상의 숫자만 있는 칸을 복사해 주세요.' :
      '이 칸에는 금액을 하나만 붙여넣을 수 있어요.', true);
    return;
  }
  const inputs = [...row.querySelectorAll('[data-amount]')];
  const start = inputs.indexOf(event.target);
  const targets = inputs.slice(start, start + amounts.length);
  targets.forEach((field, i) => setAmount(field, amounts[i]));
  targets.at(-1).focus();
});

main.addEventListener('keydown', event => {
  const field = event.target;
  if (event.isComposing || field.form?.id !== 'record-form' || !field.matches('input,select')) return;
  if (event.key === 'Enter') {
    // Enter moves on to the next field instead of saving a half-filled form.
    event.preventDefault();
    const controls = [...field.form.querySelectorAll('input,select,textarea,button[type=submit]')]
      .filter(item => item.offsetParent && !item.closest('details:not([open])'));
    const next = controls[controls.indexOf(field) + 1];
    next?.focus();
    if (next?.dataset.amount !== undefined) next.select();
    return;
  }
  if (field.dataset.amount === undefined || field.selectionStart !== field.selectionEnd) return;
  // Step over a separator so Backspace and Delete always remove a digit.
  const caret = field.selectionStart;
  if (event.key === 'Backspace' && field.value[caret - 1] === ',') field.setSelectionRange(caret - 1, caret - 1);
  if (event.key === 'Delete' && field.value[caret] === ',') field.setSelectionRange(caret + 1, caret + 1);
});

main.addEventListener('change', event => {
  const control = event.target;
  if (busy) return;
  if (control.dataset.filter === 'library-state') { filterLibrary(); return; }
  if (control.dataset.select && !leaveRecord()) {
    control.value = control.dataset.select === 'store' ? store().id : period;
    return;
  }
  if (control.dataset.select === 'store') chooseStore(control.value);
  else if (control.dataset.select === 'period' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(control.value)) period = control.value;
  else return;
  render();
});

document.body.addEventListener('click', event => {
  const control = event.target.closest('button[data-action]');
  if (!control || busy) return;
  switch (control.dataset.action) {
    case 'print':
      window.print();
      break;
    case 'access-csv':
      void perform(async () => {
        if (!repository.isAdmin) return;
        const rows = await repository.accessLog();
        const csvCell = value => '"' + String(value).replace(/^[=+\-@\t\r\n]/, match => "'" + match).replaceAll('"', '""') + '"';
        const csv = [['일시', '열람자 ID', '회원 ID', '사유'], ...rows.map(row =>
          [row.accessed_at, row.actor_id, row.owner_id, row.reason])].map(row => row.map(csvCell).join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
        const download = document.createElement('a');
        download.href = url;
        download.download = 'safebiz-access-log.csv';
        download.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, control);
      break;
    case 'inquiry-photos':
      void perform(async () => {
        const photos = (await repository.inquiryPhotos(control.dataset.ticket)).filter(photo => photoUrl.test(photo?.url));
        const gallery = control.nextElementSibling;
        if (!gallery) return;
        gallery.innerHTML = photos.length ? photos.map(photo =>
          `<figure><img src="${escape(photo.url)}" alt="${escape(photo.name || '첨부 사진')}"><figcaption>${escape(photo.name)}</figcaption></figure>`).join('') :
          '<p class="hint">첨부된 사진이 없습니다.</p>';
      }, control);
      break;
    case 'add-supplier':
      document.querySelector('#suppliers').insertAdjacentHTML('beforeend', supplierRow());
      document.querySelector('#suppliers .inline-input:last-child input').focus();
      break;
    case 'add-expense':
      document.querySelector('#extra-expenses').insertAdjacentHTML('beforeend', expenseRow());
      document.querySelector('#extra-expenses .inline-input:last-child input').focus();
      break;
    case 'copy-suppliers': {
      const list = document.querySelector('#suppliers');
      const entered = new Set([...list.querySelectorAll('[name="supplierName"]')].map(field => field.value.trim()));
      const previous = workspace.records[store().id]?.[relatedMonth(period, -1)]?.suppliers || [];
      const added = previous.filter(item => !entered.has(item.name));
      if (!added.length) break;
      list.insertAdjacentHTML('beforeend', added.map(item => supplierRow({ name: item.name })).join(''));
      [...list.querySelectorAll('[name="supplierAmount"]')].at(-added.length).focus();
      recordDirty = true;
      break;
    }
    case 'fill-costs': {
      const { elements } = document.querySelector('#record-form');
      const previous = workspace.records[store().id]?.[relatedMonth(period, -1)] || {};
      const filled = repeatingCosts.filter(key => elements[key].value === '' && Number.isFinite(previous[key]));
      for (const key of filled) setAmount(elements[key], formatAmount(previous[key]));
      control.nextElementSibling.textContent = filled.length
        ? `전월 값으로 채운 항목: ${filled.map(key => fields[key]).join(', ')}. 달라진 금액은 고쳐 주세요.` : '채울 빈칸이 없어요.';
      break;
    }
    case 'refresh-report':
      void perform(async () => {
        const next = structuredClone(workspace);
        const report = next.reports.find(item => item.id === control.dataset.report);
        if (!report) throw new Error('리포트를 찾을 수 없습니다.');
        refreshReport(next, report);
        await commit(next);
        nextNotice = '최신 자료로 리포트를 업데이트했습니다.';
        render();
      }, control);
      break;
    case 'remove-supplier':
      control.closest('.inline-input').remove();
      recordDirty = true;
      updateRecordSummary();
      break;
    case 'delete-rule':
      if (!canManageRules()) return;
      if (!window.confirm('이 매칭 규칙을 제거할까요?')) return;
      void perform(async () => {
        const next = structuredClone(workspace);
        changeConfiguration(next, 'rules', next.configuration.rules.filter((_, i) => i !== Number(control.dataset.index)));
        await commit(next);
        nextNotice = '매칭 규칙을 제거했습니다.';
        render();
      }, control);
      break;
    case 'logout':
      if (!leaveRecord()) return;
      void perform(async () => {
        await repository.signOut();
        workspace = null;
        nextNotice = '로그아웃했습니다.';
        if (location.hash !== '#overview') location.hash = 'overview';
        else render();
      }, control);
      break;
  }
});

document.body.addEventListener('click', event => {
  const anchor = event.target.closest('a[href^="#"]');
  if (!anchor || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!leaveRecord()) event.preventDefault();
});
window.addEventListener('beforeunload', event => {
  if (unsavedRecord()) event.preventDefault();
});

window.addEventListener('hashchange', () => {
  // Back and Forward have already changed the address, so staying means putting it back.
  if (!leaveRecord()) {
    history.pushState(null, '', location.pathname + location.search + renderRoute);
    return;
  }
  render();
});

const openedForPrint = [];
window.addEventListener('beforeprint', () => {
  for (const detail of main.querySelectorAll(
    '.report-document :is(.candidate, .report-signals) details:not([open])')) {
    openedForPrint.push(detail);
    detail.open = true;
  }
});
window.addEventListener('afterprint', () => {
  for (const detail of openedForPrint) detail.open = false;
  openedForPrint.length = 0;
});

try {
  if (route()[0] === 'welcome' && !new URLSearchParams(location.search).has('confirm')) render();
  const response = await fetch('./rules.json');
  if (!response.ok) throw new Error('매칭 규칙을 불러오지 못했습니다.');
  const configuration = await response.json();
  baselineActions = new Map(configuration.actions.map(action => [action.id, action]));
  const initial = initialWorkspace(configuration);
  sampleStores = initial.stores;
  sampleReport = withHistory(initial, initial.stores[0], createReport(initial, initial.stores[0], '2026-10'));
  repository = runtime ? supabaseRepository(runtime, initial) : localRepository(demoWorkspace(configuration));
  const callback = new URL(location.href);
  if (runtime && callback.searchParams.get('confirm') === 'signup') {
    history.replaceState(null, '', location.pathname + '#login');
    try {
      await repository.confirmSignUp(callback.searchParams.get('code'));
      history.replaceState(null, '', location.pathname + '#overview');
    } catch (error) {
      nextNotice = error.message;
      nextError = true;
    }
  }
  if (!runtime || repository.user) await load();
  render();
} catch (error) {
  initializationError = error;
  if (['welcome', 'sample'].includes(route()[0])) render();
  else if (runtime && repository && !repository.user) authView(route()[0], error.message, true);
  else main.innerHTML = notice('작업공간 초기화 오류 · ' + error.message, true);
}
