import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { publishMonthly } from '../api/publish-monthly.js';
import { initialWorkspace } from '../public/workspace.mjs';

const rules = JSON.parse(await readFile(new URL('../public/rules.json', import.meta.url), 'utf8'));
const scheduledTime = new Date('2026-11-04T21:00:00Z');

function publisherFixture(autoPublish = true) {
  let row = { owner_id: 'fixture', revision: 1, state: initialWorkspace(rules) };
  const drafts = new Map();
  const database = {
    autoPublish: async () => autoPublish,
    list: async cursor => cursor ? [] : [row],
    load: async () => row,
    save: async (previous, state) => {
      if (previous.revision !== row.revision) return false;
      row = { ...row, revision: row.revision + 1, state };
      return true;
    },
    queue: async (owner, reports) => {
      const before = drafts.size;
      for (const report of reports) {
        const key = `${owner}/${report.store.id}/${report.period}`;
        if (!drafts.has(key)) drafts.set(key, report);
      }
      return drafts.size - before;
    },
  };
  return { database, row: () => row, drafts };
}

test('monthly publication uses Seoul time and retains one snapshot per store and month', async () => {
  const { database, row } = publisherFixture();
  assert.equal((await publishMonthly(database, new Date('2026-11-04T14:59:59Z'))).published, 0);
  const results = await Promise.all([publishMonthly(database, scheduledTime), publishMonthly(database, scheduledTime)]);
  assert.equal(results.reduce((sum, result) => sum + result.published, 0), 4);
  assert.ok(results.every(result => result.failed === 0));
  assert.equal(row().state.reports.length, 4);
  assert.ok(row().state.reports.every(report => report.period === '2026-10' && report.publication === 'automatic'));
  assert.ok(row().state.reports.every(report => report.history.length === 6 && report.history.at(-1).period === '2026-10'));
});

test('administrator setting queues reports once and leaves issued reports alone', async () => {
  const { database, row, drafts } = publisherFixture(false);
  row().state.reports.push({ store: row().state.stores[0], period: '2026-10' });
  assert.deepEqual(await publishMonthly(database, scheduledTime), { published: 0, queued: 3, failed: 0 });
  assert.deepEqual(await publishMonthly(database, scheduledTime), { published: 0, queued: 0, failed: 0 });
  assert.equal(row().state.reports.length, 1);
  assert.equal(drafts.size, 3);
});
