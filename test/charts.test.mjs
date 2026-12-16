import assert from 'node:assert/strict';
import test from 'node:test';
import { barLineChart, compactWon, gauge, stackedBar, thresholdBar, weekdayBars } from '../public/charts.mjs';

const isSvg = (value, label) => {
  assert.equal(typeof value, 'string', label);
  assert.match(value, /^<svg [^>]*viewBox="0 0 \d+ \d+"[^>]*width="100%"[^>]*role="img"[^>]*aria-label="/, label);
  assert.match(value, /<\/svg>$/, label);
  assert.doesNotMatch(value, /NaN|Infinity|undefined/, label);
};

test('every chart returns an SVG string for empty, zero and negative values', () => {
  const keys = [{ key: 'a', label: 'A', className: 'chart-cost-1' }, { key: 'b', label: 'B', className: 'chart-cost-2' }];
  const cases = {
    'bar-line empty': barLineChart(),
    'bar-line no values': barLineChart([{ label: '5월', bar: null, line: null }]),
    'bar-line zeros': barLineChart([{ label: '5월', bar: 0, line: 0 }, { label: '6월', bar: 0, line: 0, current: true }]),
    'bar-line negative': barLineChart([{ label: '5월', bar: 1000000, line: -200000 }, { label: '6월', bar: 900000, line: null },
      { label: '7월', bar: -5000, line: -300000, current: true }], { label: '추이' }),
    'stacked empty': stackedBar(),
    'stacked zero': stackedBar([{ label: '당월', values: { a: 0, b: 0 } }], { keys }),
    'stacked negative': stackedBar([{ label: '전월', values: { a: -10, b: 20 } }, { label: '당월', values: { a: null, b: 5 } }], { keys }),
    'gauge empty': gauge(),
    'gauge zero': gauge(0, 0),
    'gauge negative': gauge(-100, 500),
    'gauge over': gauge(2000, 500, { markLabel: '본전', valueLabel: '매출' }),
    'weekday empty': weekdayBars(),
    'weekday partial': weekdayBars([1, 2, 3]),
    'weekday zeros': weekdayBars([0, 0, 0, 0, 0, 0, 0]),
    'weekday negative': weekdayBars([-5, 10, 20, 30, 40, 50, 60]),
    'threshold empty': thresholdBar(),
    'threshold zero': thresholdBar(0, 0),
    'threshold negative': thresholdBar(-10, -10),
  };
  for (const [label, value] of Object.entries(cases)) isSvg(value, label);
});

test('negative profit is drawn below the zero line in the loss color', () => {
  const chart = barLineChart([{ label: '9월', bar: 100, line: 50 }, { label: '10월', bar: 100, line: -50, current: true }]);
  assert.match(chart, /class="chart-zero"/);
  assert.match(chart, /class="chart-dot-loss"/);
  assert.match(chart, /chart-loss-text/);
});

test('chart labels escape text and money is shortened to 만 원', () => {
  assert.match(stackedBar([{ label: '<b>', values: { a: 1 } }], { keys: [{ key: 'a', label: 'a', className: 'x' }], label: '"q"' }),
    /&lt;b&gt;[\s\S]*|aria-label="&quot;q&quot;"/);
  assert.equal(compactWon(24800000), '2,480만');
  assert.equal(compactWon(22000), '2.2만');
  assert.equal(compactWon(-378000), '−38만');
  assert.equal(compactWon(0), '0');
  assert.equal(compactWon(null), '—');
});
