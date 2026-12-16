import { createReport, relatedMonth } from '../public/diagnosis.mjs';
import { withHistory } from '../public/report-history.mjs';

const seoulDate = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Seoul' });

export async function publishMonthly(database, now = new Date()) {
  const date = seoulDate.format(now);
  const result = { published: 0, queued: 0, failed: 0 };
  if (date.slice(-2) !== '05') return result;
  const period = relatedMonth(date.slice(0, 7), -1);
  const autoPublish = await database.autoPublish();
  let cursor;
  for (;;) {
    const batch = await database.list(cursor);
    if (!batch.length) return result;
    for (const member of batch) {
      try {
        let row = member;
        for (let attempt = 0; attempt < 3 && row; attempt++) {
          const { state } = row;
          const issued = new Set(state.reports.filter(report => report.period === period).map(report => report.store.id));
          const reports = state.stores.filter(store => !issued.has(store.id) && Number.isFinite(state.records[store.id]?.[period]?.sales))
            .map(store => ({ ...withHistory(state, store, createReport(state, store, period)), createdAt: now.toISOString(), publication: 'automatic' }));
          if (!reports.length) break;
          if (!autoPublish) {
            result.queued += await database.queue(row.owner_id, reports);
            break;
          }
          const saved = await database.save(row, { ...state, reports: [...reports, ...state.reports] });
          if (saved) {
            result.published += reports.length;
            break;
          }
          if (attempt === 2) throw new Error('Workspace changed during publication.');
          row = await database.load(row.owner_id);
        }
      } catch {
        result.failed++;
      }
    }
    cursor = batch.at(-1).owner_id;
  }
}

function supabaseDatabase(base, key) {
  async function request(table, params, init) {
    const url = new URL('/rest/v1/' + table, base);
    url.search = new URLSearchParams(params);
    const response = await fetch(url, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json', Prefer: 'return=representation', ...init?.headers }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Monthly publisher database request failed.');
    return response.json();
  }
  const workspaces = (params, init) => request('safebiz_workspaces', { app_id: 'eq.safebiz', select: 'owner_id,revision,state', ...params }, init);
  return {
    autoPublish: async () => (await request('safebiz_publication_settings', { select: 'auto_publish', singleton: 'eq.true' }))[0]?.auto_publish === true,
    list: cursor => workspaces({ order: 'owner_id.asc', limit: '50', ...(cursor ? { owner_id: 'gt.' + cursor } : {}) }),
    load: async owner => (await workspaces({ owner_id: 'eq.' + owner }))[0],
    save: async (row, state) => Boolean((await workspaces({ owner_id: 'eq.' + row.owner_id, revision: 'eq.' + row.revision }, {
      method: 'PATCH', body: JSON.stringify({ state, revision: row.revision + 1 }),
    })).length),
    queue: async (owner, reports) => (await request('safebiz_report_reviews', { on_conflict: 'owner_id,store_id,period', select: 'id' }, {
      method: 'POST', headers: { Prefer: 'return=representation,resolution=ignore-duplicates' },
      body: JSON.stringify(reports.map(report => ({ owner_id: owner, store_id: report.store.id, period: report.period, report }))),
    })).length,
  };
}

export default async function handler(request, response) {
  const secret = process.env.CRON_SECRET;
  if (request.method !== 'GET') return response.status(405).end();
  if (!secret || request.headers.authorization !== `Bearer ${secret}`) return response.status(401).end();
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return response.status(503).json({ error: 'Monthly publication is not configured.' });
  try {
    const result = await publishMonthly(supabaseDatabase(base, key));
    return response.status(result.failed ? 500 : 200).json(result);
  } catch {
    return response.status(500).json({ error: 'Monthly publication failed.' });
  }
}
