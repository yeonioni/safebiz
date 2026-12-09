import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReport, evaluateSignals, matchActions } from '../public/diagnosis.mjs';
import { initialWorkspace } from '../public/workspace.mjs';

const baseline = JSON.parse(readFileSync(new URL('../public/rules.json', import.meta.url)));
const month = '2026-10';

test('all four workbook examples produce the expected actions in order', () => {
  const workspace = initialWorkspace(baseline);
  const examples = [
    [['D01'], ['C-001', 'C-004', 'S-020']],
    [['D03', 'D04'], ['S-020', 'S-005', 'S-001']],
    [[], ['S-010', 'S-006', 'S-009']],
    [[], ['C-001', 'S-015', 'M-007']],
  ];
  for (const [index, [signals, actions]] of examples.entries()) {
    const report = createReport(workspace, workspace.stores[index], month);
    assert.deepEqual(report.signals.filter(signal => signal.status === 'met').map(signal => signal.code), signals);
    assert.deepEqual(report.matches.map(item => item.action.id), actions);
    if (index === 0) {
      assert.equal(report.matches[0].score, 5);
      assert.equal(report.matches[2].replaced, 'C-005');
      assert.equal(report.signals.find(signal => signal.code === 'D07').value, -5.5);
    }
  }
});

test('inclusive thresholds, missing comparison records and zero denominators', () => {
  const current = { sales: 1000, food: 415, transactions: 90, weekdays: [75, 125, 100, 100, 100, 100, 100] };
  const prior = { sales: 1000, food: 400, transactions: 100 };
  const signals = new Map(evaluateSignals(baseline, current, prior).map(signal => [signal.code, signal]));
  assert.equal(signals.get('D01').value, 1.5);
  assert.equal(signals.get('D01').status, 'met');
  assert.equal(signals.get('D04').status, 'met');
  assert.equal(signals.get('D05').status, 'not-met');
  assert.equal(signals.get('D11').status, 'unavailable');
  assert.equal(signals.get('D06').status, 'disabled');
  const missing = evaluateSignals(baseline, { sales: 100, food: 30 }, { sales: 0, food: 0 });
  assert.equal(missing.find(signal => signal.code === 'D01').status, 'unavailable');
});

test('G6 selects common actions and snapshots survive edits to source data and rules', () => {
  const workspace = initialWorkspace(baseline);
  const first = workspace.stores[0];
  const report = createReport(workspace, first, month);
  const input = workspace.records[first.id][month];
  input.concerns = ['G6'];
  input.food = 300000;
  workspace.configuration.signals.find(signal => signal.code === 'D01').threshold = 2.2;
  assert.equal(report.inputs.current.food, 411000);
  assert.equal(report.signals.find(signal => signal.code === 'D01').threshold, 1.5);
  assert.deepEqual(createReport(workspace, first, month).matches.map(item => item.action.id), ['C-001', 'S-015', 'M-007']);
});

test('multiple signals and concerns add each score only once', () => {
  const config = structuredClone(baseline);
  config.rules.push({ code: 'D04', actionId: 'S-020', enabled: 'Y', rank: 1 });
  const result = matchActions(config, ['D03', 'D04'], ['G3']);
  assert.equal(result[0].action.id, 'S-020');
  assert.equal(result[0].score, 5);
  assert.deepEqual(Object.keys(result[0].matches), ['D03', 'G3', 'D04']);
});

test('supplier, payroll, utility, year-over-year and advertising signals use the expected comparisons', () => {
  const current = {
    sales: 900, labor: 108, transactions: 100, advertising: 120, utilities: 115,
    suppliers: [{ name: 'A', amount: 115 }, { name: 'B', amount: 1000 }],
    weekdays: [70, 130, 100, 100, 100, 100, 100],
  };
  const prior = { sales: 1000, labor: 100, transactions: 100, advertising: 100, suppliers: [{ name: 'A', amount: 100 }] };
  const signals = evaluateSignals(baseline, current, prior, { sales: 1000, utilities: 100 });
  assert.deepEqual(signals.filter(signal => signal.status === 'met').map(signal => signal.code),
    ['D02', 'D03', 'D05', 'D08', 'D09', 'D11', 'D12']);
  assert.equal(signals.find(signal => signal.code === 'D02').note, 'A');
});
