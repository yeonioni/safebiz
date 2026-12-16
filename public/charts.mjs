// Inline SVG charts for reports. Pure functions: each returns an SVG string and never throws on empty,
// zero or negative values. Colors come from CSS variables in styles.css (--chart-*).

const number = Number.isFinite;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const fixed = value => Number(value.toFixed(1));
const oneDecimal = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const wholeNumber = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });

// Money in units of 10,000 won: 24,800,000 → "2,480만", 22,000 → "2.2만".
export function compactWon(value) {
  if (!number(value)) return '—';
  const man = Math.abs(value) / 10000;
  if (man === 0) return '0';
  const text = (man < 10 ? oneDecimal : wholeNumber).format(man);
  return (value < 0 ? '−' : '') + (text === '0' ? oneDecimal.format(man) : text) + '만';
}

const svg = (width, height, label, body) =>
  `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${escape(label)}" ` +
  `preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

const empty = (label, width = 400, height = 60) => svg(width, height, label || '자료 없음',
  `<text x="${width / 2}" y="${height / 2 + 4}" text-anchor="middle" class="chart-muted">자료 없음</text>`);

const text = (x, y, content, attributes = '') =>
  `<text x="${fixed(x)}" y="${fixed(y)}"${attributes ? ' ' + attributes : ''}>${escape(content)}</text>`;

// Rounded only at the data end, square at the baseline.
function barPath(x, width, base, end, radius = 3) {
  const height = Math.abs(end - base);
  if (height < 0.5) return '';
  const r = Math.min(radius, width / 2, height);
  const up = end < base;
  const tip = up ? end + r : end - r;
  const sweep = up ? 1 : 0;
  return `<path d="M${fixed(x)} ${fixed(base)}V${fixed(tip)}` +
    `A${r} ${r} 0 0 ${sweep} ${fixed(x + r)} ${fixed(end)}H${fixed(x + width - r)}` +
    `A${r} ${r} 0 0 ${sweep} ${fixed(x + width)} ${fixed(tip)}V${fixed(base)}Z"`;
}

function niceStep(span, ticks = 4) {
  const raw = span / ticks;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map(step => step * power).find(step => step >= raw) || raw;
}

function scale(values) {
  let low = Math.min(0, ...values);
  let high = Math.max(0, ...values);
  if (low === high) high = low + 1;
  const step = niceStep(high - low);
  low = Math.floor(low / step) * step;
  high = Math.ceil(high / step) * step;
  return { low, high, step };
}

/**
 * Bars for one measure and a line for another, on one shared money axis.
 * series: [{ label, bar, line, current }]
 */
export function barLineChart(series = [], options = {}) {
  const rows = Array.isArray(series) ? series : [];
  const values = rows.flatMap(row => [row?.bar, row?.line]).filter(number);
  if (!rows.length || !values.length) return empty(options.label);
  const width = 400;
  const height = 220;
  const left = 46;
  const right = 10;
  const top = 18;
  const bottom = 26;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const { low, high, step } = scale(values);
  const y = value => top + (high - value) / (high - low) * plotHeight;
  const band = plotWidth / rows.length;
  const barWidth = Math.min(band * 0.56, 34);
  const center = index => left + band * index + band / 2;
  const parts = [];
  for (let tick = low; tick <= high + step / 2; tick += step) {
    const value = Math.abs(tick) < step / 1e6 ? 0 : tick;
    parts.push(`<line x1="${left}" x2="${width - right}" y1="${fixed(y(value))}" y2="${fixed(y(value))}" class="${value === 0 ? 'chart-zero' : 'chart-grid'}"/>`,
      text(left - 6, y(value) + 4, compactWon(value), 'text-anchor="end" class="chart-axis"'));
  }
  rows.forEach((row, index) => {
    const x = center(index) - barWidth / 2;
    if (number(row.bar)) {
      const fill = row.bar < 0 ? 'chart-fill-loss' : row.current ? 'chart-fill-sales-strong' : 'chart-fill-sales';
      const path = barPath(x, barWidth, y(0), y(row.bar));
      if (path) parts.push(`${path} class="${fill}"/>`);
    }
    parts.push(text(center(index), height - 8, row.label, `text-anchor="middle" class="chart-axis${row.current ? ' chart-strong' : ''}"`));
  });
  const points = rows.map((row, index) => number(row.line) ? [center(index), y(row.line), row.line] : null);
  let run = [];
  const flush = () => {
    if (run.length > 1) parts.push(`<polyline points="${run.map(([px, py]) => `${fixed(px)},${fixed(py)}`).join(' ')}" class="chart-line"/>`);
    run = [];
  };
  points.forEach(point => point ? run.push(point) : flush());
  flush();
  for (const point of points.filter(Boolean)) {
    parts.push(`<circle cx="${fixed(point[0])}" cy="${fixed(point[1])}" r="4" class="${point[2] < 0 ? 'chart-dot-loss' : 'chart-dot'}"/>`);
  }
  const lastIndex = rows.findLastIndex(row => row.current);
  const current = rows[lastIndex];
  if (current && number(current.bar)) {
    const labelY = Math.min(y(current.bar), y(0)) - 6;
    parts.push(text(center(lastIndex), Math.max(labelY, 11), compactWon(current.bar), 'text-anchor="middle" class="chart-value"'));
  }
  if (current && number(current.line)) {
    const lineY = y(current.line);
    const below = number(current.bar) && Math.abs(lineY - (Math.min(y(current.bar), y(0)) - 6)) < 14;
    parts.push(text(center(lastIndex), below ? lineY + 16 : lineY - 8, compactWon(current.line),
      `text-anchor="middle" class="chart-value ${current.line < 0 ? 'chart-loss-text' : 'chart-profit-text'}"`));
  }
  return svg(width, height, options.label || '', parts.join(''));
}

/**
 * Horizontal 100% stacked bars, one row each.
 * rows: [{ label, values: { key: amount } }], options.keys: [{ key, label, className }]
 */
export function stackedBar(rows = [], options = {}) {
  const keys = options.keys || [];
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length || !keys.length) return empty(options.label);
  const width = 400;
  const labelWidth = 40;
  const rowHeight = 24;
  const gap = 12;
  const height = list.length * rowHeight + (list.length - 1) * gap + 4;
  const plotWidth = width - labelWidth - 4;
  const parts = [];
  list.forEach((row, index) => {
    const top = 2 + index * (rowHeight + gap);
    parts.push(text(0, top + rowHeight / 2 + 4, row.label, 'class="chart-axis chart-strong"'));
    const amounts = keys.map(item => Math.max(0, number(row.values?.[item.key]) ? row.values[item.key] : 0));
    const total = amounts.reduce((sum, value) => sum + value, 0);
    if (total <= 0) {
      parts.push(text(labelWidth, top + rowHeight / 2 + 4, '자료 없음', 'class="chart-muted"'));
      return;
    }
    let x = labelWidth;
    keys.forEach((item, i) => {
      const share = amounts[i] / total * plotWidth;
      if (share <= 0) return;
      const segment = Math.max(share - 2, 0.5);
      parts.push(`<rect x="${fixed(x)}" y="${top}" width="${fixed(segment)}" height="${rowHeight}" rx="2" class="${item.className}"/>`);
      if (segment >= 30) {
        parts.push(text(x + segment / 2, top + rowHeight / 2 + 4, Math.round(amounts[i] / total * 100) + '%',
          'text-anchor="middle" class="chart-inside"'));
      }
      x += share;
    });
  });
  return svg(width, height, options.label || '', parts.join(''));
}

/**
 * Horizontal gauge: a bar for `value` with a marker line at `mark`.
 * Scale runs from 0 to max(value, mark × 1.2).
 */
export function gauge(value, mark, options = {}) {
  const width = 400;
  const height = 74;
  if (!number(value) || !number(mark)) return empty(options.label, width, height);
  const max = Math.max(value, mark * 1.2, 0);
  if (max <= 0) return empty(options.label, width, height);
  const left = 4;
  const right = 4;
  const plotWidth = width - left - right;
  const x = amount => left + Math.max(0, Math.min(amount, max)) / max * plotWidth;
  const barTop = 30;
  const barHeight = 20;
  const parts = [`<rect x="${left}" y="${barTop}" width="${plotWidth}" height="${barHeight}" rx="3" class="chart-track"/>`];
  const reached = value >= mark;
  if (value > 0) {
    parts.push(`<rect x="${left}" y="${barTop}" width="${fixed(Math.max(x(value) - left, 1))}" height="${barHeight}" rx="3" ` +
      `class="${reached ? 'chart-fill-sales-strong' : 'chart-fill-warn'}"/>`);
  }
  const markX = x(mark);
  parts.push(`<line x1="${fixed(markX)}" x2="${fixed(markX)}" y1="${barTop - 8}" y2="${barTop + barHeight + 4}" class="chart-mark"/>`);
  const anchor = markX > width - 70 ? 'end' : markX < 70 ? 'start' : 'middle';
  parts.push(text(markX, barTop - 12, `${options.markLabel || '기준'} ${compactWon(mark)}`, `text-anchor="${anchor}" class="chart-axis chart-strong"`));
  const valueX = x(value);
  const valueAnchor = valueX > width - 70 ? 'end' : valueX < 70 ? 'start' : 'middle';
  parts.push(text(valueX, barTop + barHeight + 18, `${options.valueLabel || '값'} ${compactWon(value)}`,
    `text-anchor="${valueAnchor}" class="chart-axis"`));
  return svg(width, height, options.label || '', parts.join(''));
}

/** Seven weekday bars; the lowest day is highlighted and the average is a dashed line. */
export function weekdayBars(values = [], options = {}) {
  const labels = options.labels || ['월', '화', '수', '목', '금', '토', '일'];
  const list = Array.isArray(values) ? values : [];
  if (list.length !== labels.length || !list.every(number)) return empty(options.label);
  const width = 400;
  const height = 160;
  const left = 8;
  const right = 8;
  const top = 8;
  const bottom = 26;
  const plotHeight = height - top - bottom;
  const max = Math.max(...list, 0) || 1;
  const min = Math.min(...list, 0);
  const span = max - min || 1;
  const y = value => top + (max - value) / span * plotHeight;
  const band = (width - left - right) / list.length;
  const barWidth = Math.min(band * 0.6, 34);
  const lowest = list.indexOf(Math.min(...list));
  const average = list.reduce((sum, value) => sum + value, 0) / list.length;
  const parts = [`<line x1="${left}" x2="${width - right}" y1="${fixed(y(0))}" y2="${fixed(y(0))}" class="chart-zero"/>`];
  list.forEach((value, index) => {
    const center = left + band * index + band / 2;
    const path = barPath(center - barWidth / 2, barWidth, y(0), y(value));
    const fill = value < 0 ? 'chart-fill-loss' : index === lowest ? 'chart-fill-warn' : 'chart-fill-sales';
    if (path) parts.push(`${path} class="${fill}"/>`);
    parts.push(text(center, height - 8, labels[index], `text-anchor="middle" class="chart-axis${index === lowest ? ' chart-strong' : ''}"`));
  });
  // Values are named in the legend and the sentence above the chart, so the plot carries no labels to collide.
  parts.push(`<line x1="${left}" x2="${width - right}" y1="${fixed(y(average))}" y2="${fixed(y(average))}" class="chart-average"/>`);
  return svg(width, height, options.label || '', parts.join(''));
}

/**
 * Small bar comparing a signal's size with its alert threshold (both as magnitudes).
 * The marker shows the threshold; the bar shows this month's value.
 */
export function thresholdBar(value, threshold, options = {}) {
  const width = 400;
  const height = 40;
  if (!number(value) || !number(threshold)) return empty(options.label, width, height);
  const size = Math.abs(value);
  const limit = Math.abs(threshold);
  const max = Math.max(size, limit) * 1.25 || 1;
  const x = amount => 2 + amount / max * (width - 4);
  const parts = [`<rect x="2" y="8" width="${width - 4}" height="14" rx="3" class="chart-track"/>`];
  if (size > 0) parts.push(`<rect x="2" y="8" width="${fixed(Math.max(x(size) - 2, 1))}" height="14" rx="3" class="chart-fill-warn"/>`);
  parts.push(`<line x1="${fixed(x(limit))}" x2="${fixed(x(limit))}" y1="2" y2="28" class="chart-mark"/>`);
  const anchor = x(limit) > width - 60 ? 'end' : x(limit) < 60 ? 'start' : 'middle';
  parts.push(text(x(limit), 38, options.markLabel || '알림 기준', `text-anchor="${anchor}" class="chart-axis"`));
  return svg(width, height, options.label || '', parts.join(''));
}
