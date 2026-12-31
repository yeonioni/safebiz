import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { menuFor, ownerMenu, ruleForms } from '../public/menu.mjs';
import { addDemoSamples, demoPeriod, demoWorkspace, initialWorkspace } from '../public/workspace.mjs';

const baseline = JSON.parse(readFileSync(new URL('../public/rules.json', import.meta.url)));

test('demo workspace issues October reports with the workbook actions and six months of history', () => {
  const workspace = demoWorkspace(baseline);
  assert.equal(workspace.demo, true);
  const expected = [['C-001', 'C-004', 'S-020'], ['S-020', 'S-005', 'S-001'], ['S-010', 'S-006', 'S-009'], ['C-001', 'S-015', 'M-007']];
  assert.equal(workspace.reports.length, 4);
  workspace.reports.forEach((report, index) => {
    assert.equal(report.store.id, workspace.stores[index].id);
    assert.equal(report.period, demoPeriod);
    assert.equal(report.publication, 'demo');
    assert.deepEqual(report.matches.map(item => item.action.id), expected[index]);
    assert.deepEqual(report.history.map(row => row.period), ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']);
    assert.ok(report.history.every(row => Number.isFinite(row.sales)));
  });
  assert.equal(workspace.reports[0].history.at(-1).profit, 378000);
  assert.equal(workspace.reports[1].history.at(-1).profit, null);
  // Recommended actions in the demo carry hand-written summaries and short steps.
  for (const item of workspace.reports.flatMap(report => report.matches)) {
    assert.ok(item.action.summary && item.action.summary.length <= 40, item.action.id);
    assert.ok(item.action.steps.length >= 2 && item.action.steps.length <= 4, item.action.id);
  }
});

test('every action has a one-line summary and two to four short steps', () => {
  for (const action of baseline.actions) {
    assert.ok(action.summary && action.summary.length <= 40, action.id);
    assert.ok(action.steps.length >= 2 && action.steps.length <= 4, action.id);
    assert.ok(action.steps.every(step => step && step.length <= 15), action.id);
  }
});

test('every demo store has sample action progress, and older saves gain it without losing entries', () => {
  const workspace = demoWorkspace(baseline);
  for (const report of workspace.reports) {
    const rows = workspace.actionProgress.filter(row => row.reportId === report.id);
    assert.deepEqual(rows.map(row => row.actionId), report.matches.map(item => item.action.id));
    const done = rows.map((row, i) => row.completed.length / report.matches[i].action.steps.length).sort();
    assert.equal(done[0], 0);
    assert.ok(done[1] > 0 && done[1] < 1);
    assert.equal(done[2], 1);
  }
  const older = structuredClone(workspace);
  const own = { reportId: older.reports[0].id, actionId: older.reports[0].matches[1].action.id, reaction: 'no', completed: [] };
  older.actionProgress = [own];
  older.stores = older.stores.map(({ id, name }) => ({ id, name: name + '!' }));
  addDemoSamples(older, workspace.stores);
  assert.deepEqual(older.actionProgress.filter(row => row.reportId === own.reportId), [own]);
  assert.equal(older.actionProgress.length, 10);
  assert.equal(older.stores[0].name, '세이프한식당!');
  assert.equal(older.stores[0].industry, '한식');
  assert.equal(addDemoSamples({ stores: [], reports: [] }, workspace.stores).actionProgress, undefined);
});

test('added demo months stay within 3~8% of September and leave September and October untouched', () => {
  const workspace = initialWorkspace(baseline);
  const september = workspace.records['safe-hansik']['2026-09'];
  assert.equal(september.sales, 1000000);
  assert.equal(workspace.records['safe-hansik']['2026-10'].food, 411000);
  assert.deepEqual(workspace.records['woodong-gukbap']['2026-09'], { sales: 1000000, transactions: 100 });
  for (const [store, months] of Object.entries(workspace.records)) {
    for (const month of ['2026-05', '2026-06', '2026-07', '2026-08']) {
      const record = months[month];
      const change = Math.abs(record.sales / months['2026-09'].sales - 1);
      assert.ok(change >= 0.03 && change <= 0.08, `${store} ${month}`);
      assert.equal(record.weekdays.length, 7);
      assert.ok(record.suppliers.length > 0 && Number.isFinite(record.transactions));
    }
  }
});

test('owners never get the rule settings or action library menus', () => {
  for (const menu of [menuFor(), menuFor({ reviewer: true })]) {
    assert.ok(!('library' in menu) && !('rules' in menu));
  }
  assert.deepEqual(Object.keys(menuFor()), Object.keys(ownerMenu));
  assert.deepEqual(Object.keys(menuFor({ reviewer: true })), ['reviews']);
  assert.deepEqual(Object.keys(menuFor({ admin: true })), ['admin', 'reviews', 'library', 'rules']);
  assert.ok('rules' in menuFor({ localAdmin: true }));
  assert.ok(['signals-form', 'rules-form', 'library-edit', 'settings-form', 'concerns-form'].every(id => ruleForms.has(id)));
});
