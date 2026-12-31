import assert from 'node:assert/strict';
import test from 'node:test';
import { barLineChart, barPair, columnPair, compactWon, donut, gauge, groupedBars, thresholdBar, weekdayBars } from '../public/charts.mjs';

const isSvg = (value, label) => {
  assert.equal(typeof value, 'string', label);
  assert.match(value, /^<svg [^>]*viewBox="0 0 \d+ \d+"[^>]*width="100%"[^>]*role="img"[^>]*aria-label="/, label);
  assert.match(value, /<\/svg>$/, label);
  assert.doesNotMatch(value, /NaN|Infinity|undefined/, label);
};

test('every chart returns an SVG string for empty, zero and negative values', () => {
  const cases = {
    'bar-line empty': barLineChart(),
    'bar-line no values': barLineChart([{ label: '5월', bar: null, line: null }]),
    'bar-line zeros': barLineChart([{ label: '5월', bar: 0, line: 0 }, { label: '6월', bar: 0, line: 0, current: true }]),
    'bar-line negative': barLineChart([{ label: '5월', bar: 1000000, line: -200000 }, { label: '6월', bar: 900000, line: null },
      { label: '7월', bar: -5000, line: -300000, current: true }], { label: '추이' }),
    'columns empty': columnPair(),
    'columns zero': columnPair([{ label: '전월', value: 0 }, { label: '당월', value: 0, current: true }]),
    'columns loss': columnPair([{ label: '전월', value: 300 }, { label: '당월', value: -200, current: true }]),
    'columns all loss': columnPair([{ label: '전월', value: null }, { label: '당월', value: -200, current: true }]),
    'pair empty': barPair(),
    'pair zero': barPair([{ label: '당월', value: 0, text: '0원', current: true }]),
    'grouped empty': groupedBars(),
    'grouped partial': groupedBars([{ label: '식재료', current: 5 }, { label: '기타', previous: 0, current: 0 }]),
    'donut empty': donut(),
    'donut zero': donut([{ label: 'A', value: 0, className: 'a' }]),
    'donut one': donut([{ label: 'A', value: 5, className: 'a' }, { label: 'B', value: -1, className: 'b' }]),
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
  const chart = groupedBars([{ label: '<b>', current: 1 }], { label: '"q"' });
  assert.match(chart, /&lt;b&gt;/);
  assert.match(chart, /aria-label="&quot;q&quot;"/);
  assert.equal(compactWon(24800000), '2,480만');
  assert.equal(compactWon(22000), '2.2만');
  assert.equal(compactWon(-378000), '−38만');
  assert.equal(compactWon(0), '0');
  assert.equal(compactWon(null), '—');
});
