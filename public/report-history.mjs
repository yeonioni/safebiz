// Adds a snapshot of recent months to a report so the trend chart shows the data as it was at publication.
// createReport() stays unchanged; every place that issues a report wraps it with withHistory().
import { metrics, relatedMonth } from './diagnosis.mjs';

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
