import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { formatAmount, formatWithCaret, parseAmount, pastedAmounts, readAmount } from '../public/number-input.mjs';
import { isReportStale, refreshReport } from '../public/report-history.mjs';
import { demoWorkspace } from '../public/workspace.mjs';

const baseline = JSON.parse(readFileSync(new URL('../public/rules.json', import.meta.url)));

test('amounts get separators and read back as the same number', () => {
  for (const [text, shown] of [['11231245', '11,231,245'], ['1,2345', '12,345'], ['007', '7'], ['0', '0'], ['', ''], [null, ''],
    ['₩1,234,567원', '1,234,567'], ['1234.00', '1,234'], ['１２３４', '1,234'], [100, '100']]) assert.equal(formatAmount(text), shown);
  assert.equal(parseAmount('11,231,245'), 11231245);
  assert.equal(parseAmount('0'), 0);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount(null), null);
  assert.throws(() => parseAmount('1,000,000,000,000'), /999,999,999,999/);
  assert.throws(() => parseAmount('abc'), /숫자/);
});

test('the caret stays beside the digit being edited', () => {
  assert.deepEqual(formatWithCaret('1234', 4), { value: '1,234', caret: 5 });
  assert.deepEqual(formatWithCaret('1,9234', 3), { value: '19,234', caret: 3 });
  assert.deepEqual(formatWithCaret('234', 0), { value: '234', caret: 0 });
});

test('large amounts are spelled out and spreadsheet cells are split', () => {
  assert.equal(readAmount(11231245), '1,123만 1,245원');
  assert.equal(readAmount(100000000), '1억원');
  assert.equal(readAmount(9999), '');
  assert.deepEqual(pastedAmounts('95,000\t99000\t\t101000\r\n'), ['95,000', '99,000', '', '101,000']);
  assert.equal(pastedAmounts('95000'), null);
  assert.equal(pastedAmounts('95000\t-500'), null);
});

test('editing a month marks its report stale and refreshing recalculates it in place', () => {
  const workspace = demoWorkspace(baseline);
  const [report] = workspace.reports;
  const records = workspace.records['safe-hansik'];
  const chosen = report.matches[0].action.id;
  workspace.actionProgress = [{ reportId: report.id, actionId: chosen, reaction: 'doing', completed: [0] }];
  assert.ok(workspace.reports.every(item => !isReportStale(workspace, item)));
  // Saving the form unchanged adds only empty fields.
  records['2026-10'] = { ...records['2026-10'], deposits: null, extraExpenses: [], reviewNotes: '' };
  assert.equal(isReportStale(workspace, report), false);

  records['2026-10'] = { ...records['2026-10'], sales: 11231245 };
  assert.equal(isReportStale(workspace, report), true);
  const updated = refreshReport(workspace, report);
  assert.equal(workspace.reports[0], updated);
  assert.equal(workspace.reports.length, 4);
  assert.equal(updated.metrics.sales, 11231245);
  assert.equal(updated.history.at(-1).sales, 11231245);
  for (const key of ['id', 'createdAt', 'publication']) assert.equal(updated[key], report[key]);
  assert.ok(updated.updatedAt);
  assert.ok([...updated.matches, ...updated.alternatives].some(item => item.action.id === chosen));
  assert.equal(isReportStale(workspace, updated), false);

  records['2026-09'] = { ...records['2026-09'], sales: 900000 };
  assert.equal(isReportStale(workspace, updated), true);
  records['2026-10'] = { ...records['2026-10'], sales: null };
  assert.equal(isReportStale(workspace, updated), false);
});
