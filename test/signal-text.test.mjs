import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReport } from '../public/diagnosis.mjs';
import { changeText, criterionText, linkedActions, missingText, orderSignals, signalStatusLabel } from '../public/signal-text.mjs';
import { initialWorkspace } from '../public/workspace.mjs';

const baseline = JSON.parse(readFileSync(new URL('../public/rules.json', import.meta.url)));

test('demo store 2026-10 signals read as sentences', () => {
  const workspace = initialWorkspace(baseline);
  const report = createReport(workspace, workspace.stores[0], '2026-10');
  const signal = code => report.signals.find(item => item.code === code);
  const cases = [
    ['D01', '39% → 41.1% (+2.1%p)', '전월보다 1.5%p 이상 오르면', '주의'],
    ['D02', '해운식자재 390,000원 → 411,000원 (+5.4%)', '같은 거래처 매입이 전월보다 15% 이상 늘면', '정상'],
    ['D03', '10,000원 → 10,000원 (변화 없음)', '전월보다 5% 이상 떨어지면', '정상'],
    ['D05', '월요일 95,000원 · 요일 평균 104,000원의 91.3%', '가장 낮은 요일이 요일 평균의 75%보다 낮으면', '정상'],
    ['D11', '전년 같은 달 자료 없음', '전년 같은 달보다 10% 이상 줄면', '자료 부족'],
  ];
  for (const [code, change, criterion, status] of cases) {
    assert.equal(changeText(signal(code), report.inputs), change, code);
    assert.equal(criterionText(signal(code)), criterion, code);
    assert.equal(signalStatusLabel[signal(code).status], status, code);
  }
  assert.equal(changeText(signal('D04'), report.inputs), '100건 → 100건 (변화 없음)');
  assert.equal(changeText(signal('D12'), report.inputs), '광고비 10,000원 → 10,000원 · 결제 건수 100건 → 100건');

  const owner = orderSignals(report.signals);
  assert.ok(!owner.some(item => item.code === 'D06'), 'disabled D06 hidden from owner report');
  assert.deepEqual(owner.map(item => item.status).slice(0, 2), ['met', 'unavailable']);
  assert.ok(orderSignals(report.signals, true).some(item => item.code === 'D06'), 'review shows D06');
  assert.deepEqual(linkedActions(signal('D01'), report.matches), [1, 2]);
});

test('criterion fallbacks and missing-data wording', () => {
  const d06 = baseline.signals.find(item => item.code === 'D06');
  assert.equal(criterionText(d06), '기준값 준비 중');
  const legacy = { code: 'D03', threshold: -5, comparison: '전월 대비', condition: '% 이하' };
  assert.equal(criterionText(legacy), '전월보다 5% 이상 떨어지면', 'missing criterion uses built-in default');
  assert.equal(criterionText({ ...legacy, criterion: '' }), '전월 대비 5% 이상 감소', 'empty criterion uses condition sentence');
  assert.equal(criterionText({ ...legacy, criterion: '{t}% 넘게 떨어지면' }), '5% 넘게 떨어지면');

  const d04 = { code: 'D04', threshold: -10, status: 'unavailable' };
  assert.equal(missingText(d04, { current: { sales: 1 }, previous: { transactions: 90 } }), '결제 건수 입력 필요');
  assert.equal(missingText(d04, { current: { transactions: 90 } }), '전월 자료 없음');
});
