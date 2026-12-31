// Adds a snapshot of recent months to a report so the trend chart shows the data as it was at publication.
// createReport() stays unchanged; every place that issues a report wraps it with withHistory().
import { createReport, metrics, relatedMonth } from './diagnosis.mjs';

export const historyMonths = 6;

export function withHistory(workspace, store, report) {
  const records = workspace.records?.[store.id] || {};
  const history = Array.from({ length: historyMonths }, (_, i) => relatedMonth(report.period, i - historyMonths + 1))
    .map(period => {
      const values = metrics(records[period]);
      return { period, sales: values.sales, costs: values.costs, profit: values.profit };
    });
  // Leading months before the store's first record are dropped; gaps inside the range stay as nulls.
  const first = history.findIndex(row => Number.isFinite(row.sales) || Number.isFinite(row.costs));
  return { ...report, history: structuredClone(first < 0 ? [] : history.slice(first)) };
}

// Saved records can hold null or empty fields that the original data simply lacked; those are not changes.
function comparable(value) {
  if (Array.isArray(value)) {
    const items = value.map(comparable);
    return items.some(item => item !== null) ? items : null;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).map(([key, item]) => [key, comparable(item)]).filter(([, item]) => item !== null);
    return entries.length ? Object.fromEntries(entries.sort(([a], [b]) => a < b ? -1 : 1)) : null;
  }
  return value === undefined || value === '' ? null : value;
}
const same = (a, b) => JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));

// True when the monthly records a report was built from have been edited since.
export function isReportStale(workspace, report) {
  const records = workspace.records?.[report.store.id] || {};
  if (!Number.isFinite(records[report.period]?.sales)) return false;
  const { current, previous, lastYear } = report.inputs;
  return !same([current, previous, lastYear], [records[report.period], records[report.previousPeriod], records[report.yearPeriod]]) ||
    Boolean(report.history && !same(report.history, withHistory(workspace, report.store, report).history));
}

// Recalculates an issued report in place. Its id and issue time stay, so links and action progress keep working.
export function refreshReport(workspace, report) {
  const store = workspace.stores.find(item => item.id === report.store.id) || report.store;
  const next = withHistory(workspace, store, createReport(workspace, store, report.period));
  const earlier = [...report.matches, ...(report.alternatives || [])];
  for (const { actionId } of (workspace.actionProgress || []).filter(item => item.reportId === report.id)) {
    const before = earlier.find(item => item.action.id === actionId);
    if (!before) continue;
    const after = [...next.matches, ...next.alternatives].find(item => item.action.id === actionId);
    // Completed steps are stored by position, so a chosen action keeps the wording it was chosen with.
    if (after) after.action = before.action;
    else next.alternatives.push({ ...before, kept: true });
  }
  const updated = { ...next, id: report.id, createdAt: report.createdAt, updatedAt: next.createdAt,
    ...(report.publication ? { publication: report.publication } : {}) };
  workspace.reports = workspace.reports.map(item => item.id === report.id ? updated : item);
  return updated;
}
