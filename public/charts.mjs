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

const titled = (content, title) => title ? `<g>${`<title>${escape(title)}</title>`}${content}</g>` : content;

/**
 * Bars for one measure and a line for another, on one shared money axis.
 * series: [{ label, bar, line, current }], options: { label, width, height }
 */
export function barLineChart(series = [], options = {}) {
  const rows = Array.isArray(series) ? series : [];
  const values = rows.flatMap(row => [row?.bar, row?.line]).filter(number);
  if (!rows.length || !values.length) return empty(options.label);
  const { width = 400, height = 220 } = options;
  const left = 48;
  const right = 6;
  const top = 22;
  const bottom = 28;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const { low, high, step } = scale(values);
  const y = value => top + (high - value) / (high - low) * plotHeight;
  const band = plotWidth / rows.length;
  const barWidth = Math.min(band * 0.5, 44);
  const center = index => left + band * index + band / 2;
  const parts = [];
  for (let tick = low; tick <= high + step / 2; tick += step) {
    const value = Math.abs(tick) < step / 1e6 ? 0 : tick;
    parts.push(`<line x1="${left}" x2="${width - right}" y1="${fixed(y(value))}" y2="${fixed(y(value))}" class="${value === 0 ? 'chart-zero' : 'chart-grid'}"/>`,
      text(left - 8, y(value) + 4, compactWon(value), 'text-anchor="end" class="chart-axis"'));
  }
  rows.forEach((row, index) => {
    const x = center(index) - barWidth / 2;
    if (number(row.bar)) {
      const fill = row.bar < 0 ? 'chart-fill-loss' : row.current ? 'chart-fill-now' : 'chart-fill-before';
      const path = barPath(x, barWidth, y(0), y(row.bar));
      if (path) parts.push(titled(`${path} class="${fill}"/>`, `${row.label} ${wholeNumber.format(row.bar)}원`));
    }
    parts.push(text(center(index), height - 8, row.label, `text-anchor="middle" class="chart-axis${row.current ? ' chart-strong' : ''}"`));
  });
  const points = rows.map((row, index) => number(row.line) ? [center(index), y(row.line), row] : null);
  let run = [];
  const flush = () => {
    if (run.length > 1) parts.push(`<polyline points="${run.map(([px, py]) => `${fixed(px)},${fixed(py)}`).join(' ')}" class="chart-line"/>`);
    run = [];
  };
  points.forEach(point => point ? run.push(point) : flush());
  flush();
  for (const [px, py, row] of points.filter(Boolean)) {
    parts.push(titled(`<circle cx="${fixed(px)}" cy="${fixed(py)}" r="4.5" class="${row.line < 0 ? 'chart-dot-loss' : 'chart-dot'}"/>`,
      `${row.label} ${wholeNumber.format(row.line)}원`));
  }
  const lastIndex = rows.findLastIndex(row => row.current);
  const current = rows[lastIndex];
  if (current && number(current.bar)) {
    const labelY = Math.min(y(current.bar), y(0)) - 8;
    parts.push(text(center(lastIndex), Math.max(labelY, 12), compactWon(current.bar), 'text-anchor="middle" class="chart-value"'));
  }
  if (current && number(current.line)) {
    const lineY = y(current.line);
    const below = current.line < 0 || (number(current.bar) && Math.abs(lineY - (Math.min(y(current.bar), y(0)) - 8)) < 16);
    parts.push(text(center(lastIndex), below ? lineY + 19 : lineY - 10, compactWon(current.line),
      `text-anchor="middle" class="chart-value${current.line < 0 ? ' chart-loss-text' : ''}"`));
  }
  return svg(width, height, options.label || '', parts.join(''));
}

/** Last month beside this month as columns; losses hang below the baseline. rows: [{ label, value, current }] */
export function columnPair(rows = [], options = {}) {
  const width = 240;
  const height = 158;
  const list = (Array.isArray(rows) ? rows : []).filter(row => number(row?.value));
  if (!list.length) return empty(options.label, width, height);
  const top = 24;
  const low = Math.min(0, ...list.map(row => row.value));
  const high = Math.max(0, ...list.map(row => row.value));
  const bottom = height - 26 - (low < 0 ? 20 : 0);
  const y = value => top + (high - value) / (high - low || 1) * (bottom - top);
  const base = high === low ? bottom : y(0);
  const band = (width - 24) / list.length;
  const parts = [];
  list.forEach((row, index) => {
    const center = 12 + band * index + band / 2;
    const end = high === low ? bottom : y(row.value);
    const path = barPath(center - 21, 42, base, end, 5);
    const fill = row.value < 0 ? 'chart-fill-loss' : row.current ? 'chart-fill-now' : 'chart-fill-before';
    if (path) parts.push(titled(`${path} class="${fill}"/>`, `${row.label} ${wholeNumber.format(row.value)}원`));
    parts.push(text(center, row.value < 0 ? end + 17 : end - 8, compactWon(row.value),
      `text-anchor="middle" class="chart-value large${row.value < 0 ? ' chart-loss-text' : ''}"`),
    text(center, height - 6, row.label, `text-anchor="middle" class="chart-axis${row.current ? ' chart-strong' : ''}"`));
  });
  parts.push(`<line x1="8" x2="${width - 8}" y1="${fixed(base)}" y2="${fixed(base)}" class="chart-zero"/>`);
  return svg(width, height, options.label || '', parts.join(''));
}

/** Last month above this month as horizontal bars. rows: [{ label, value, text, current }] */
export function barPair(rows = [], options = {}) {
  const width = 240;
  const height = 104;
  const list = (Array.isArray(rows) ? rows : []).filter(row => number(row?.value));
  if (!list.length) return empty(options.label, width, height);
  const left = 36;
  const room = 128;
  const max = Math.max(...list.map(row => row.value), 0) || 1;
  const parts = [0, 0.5, 1].map(part => `<line x1="${left + room * part}" x2="${left + room * part}" y1="2" y2="${height - 2}" class="${part ? 'chart-grid' : 'chart-zero'}"/>`);
  list.forEach((row, index) => {
    const top = height / list.length * (index + 0.5) - 11;
    const size = Math.max(0, row.value) / max * room;
    if (size > 0) {
      const r = Math.min(4, size);
      parts.push(titled(`<path d="M${left} ${top}H${fixed(left + size - r)}a${r} ${r} 0 0 1 ${r} ${r}V${top + 22 - r}a${r} ${r} 0 0 1 -${r} ${r}H${left}Z" ` +
        `class="${row.current ? 'chart-fill-now' : 'chart-fill-before'}"/>`, `${row.label} ${row.text}`));
    }
    parts.push(text(left - 8, top + 15, row.label, `text-anchor="end" class="chart-axis${row.current ? ' chart-strong' : ''}"`),
      text(left + size + 7, top + 16, row.text, 'class="chart-value"'));
  });
  return svg(width, height, options.label || '', parts.join(''));
}

/** Paired thin bars per item, largest first as given. rows: [{ label, previous, current }] */
export function groupedBars(rows = [], options = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter(row => number(row?.current) || number(row?.previous));
  if (!list.length) return empty(options.label);
  const width = 400;
  const rowHeight = 42;
  const left = 74;
  const room = 250;
  const max = Math.max(...list.flatMap(row => [row.current, row.previous]).filter(number), 0) || 1;
  const parts = [];
  list.forEach((row, index) => {
    const top = index * rowHeight + 8;
    parts.push(text(0, top + 17, row.label, 'class="chart-axis chart-strong"'));
    [[row.previous, 'chart-fill-before', 0, '전월'], [row.current, 'chart-fill-now', 13, '당월']].forEach(([value, className, offset, name]) => {
      if (!number(value)) return;
      const size = Math.max(value / max * room, 2);
      parts.push(titled(`<rect x="${left}" y="${top + offset}" width="${fixed(size)}" height="11" rx="3" class="${className}"/>`,
        `${row.label} ${name} ${wholeNumber.format(value)}원`));
    });
    const longest = Math.max(row.current || 0, row.previous || 0) / max * room;
    if (number(row.current)) parts.push(text(left + Math.max(longest, 2) + 8, top + 17, compactWon(row.current), 'class="chart-value"'));
  });
  return svg(width, list.length * rowHeight, options.label || '', parts.join(''));
}

/** Ring of shares, drawn in the order given. rows: [{ label, value, className }], options: { center, caption } */
export function donut(rows = [], options = {}) {
  const width = 240;
  const height = 158;
  const list = (Array.isArray(rows) ? rows : []).filter(row => number(row?.value) && row.value > 0);
  const total = list.reduce((sum, row) => sum + row.value, 0);
  if (!total) return empty(options.label, width, height);
  const radius = 62;
  const gap = list.length > 1 ? 0.7 : 0;
  let start = 0;
  const parts = list.map(row => {
    const part = row.value / total * 100;
    const arc = `<circle cx="120" cy="79" r="${radius}" pathLength="100" transform="rotate(-90 120 79)" class="chart-ring ${row.className}" ` +
      `stroke-dasharray="${Math.max(part - gap, 0.4).toFixed(2)} 100" stroke-dashoffset="${(-start).toFixed(2)}"/>`;
    start += part;
    return titled(arc, `${row.label} ${wholeNumber.format(row.value)}원`);
  });
  parts.push(text(120, 73, options.caption || '', 'text-anchor="middle" class="chart-axis"'),
    text(120, 95, options.center || '', 'text-anchor="middle" class="chart-value headline"'));
  return svg(width, height, options.label || '', parts.join(''));
}

/** Half-circle gauge of value against mark. The mark sits at the top; the right end is twice the mark or more. */
export function gauge(value, mark, options = {}) {
  const width = 240;
  const height = 158;
  if (!number(value) || !number(mark) || mark <= 0) return empty(options.label, width, height);
  const ratio = value / mark;
  const filled = Math.max(0, Math.min(ratio / 2, 1));
  const [cx, cy, radius] = [120, 130, 90];
  const arc = `M${cx - radius} ${cy}A${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`;
  const angle = Math.PI * (1 - filled);
  const reached = ratio >= 1;
  const parts = ['<defs><linearGradient id="gauge-fill" x1="0" x2="1" y1="0" y2="0"><stop offset="0" class="chart-stop-start"/><stop offset="1" class="chart-stop-end"/></linearGradient></defs>',
    `<path d="${arc}" class="chart-arc"/>`];
  if (filled > 0) {
    parts.push(`<path d="${arc}" pathLength="100" stroke-dasharray="${(filled * 100).toFixed(2)} 200" class="chart-arc ${reached ? 'reached' : 'short'}"/>`);
  }
  parts.push(`<line x1="${cx}" x2="${cx}" y1="${cy - radius - 11}" y2="${cy - radius + 11}" class="chart-mark"/>`,
    text(cx, cy - radius - 17, options.markLabel || '기준', 'text-anchor="middle" class="chart-axis chart-strong"'),
    `<circle cx="${fixed(cx + radius * Math.cos(angle))}" cy="${fixed(cy - radius * Math.sin(angle))}" r="9" class="chart-knob ${reached ? 'reached' : 'short'}"/>`,
    text(cx, cy - 22, wholeNumber.format(ratio * 100) + '%', 'text-anchor="middle" class="chart-value headline"'),
    text(cx, cy - 2, options.caption || '', 'text-anchor="middle" class="chart-axis"'),
    text(cx - radius, cy + 24, '0%', 'text-anchor="middle" class="chart-axis"'),
    text(cx + radius, cy + 24, '200%+', 'text-anchor="middle" class="chart-axis"'));
  return svg(width, height, options.label || '', parts.join(''));
}

/** Seven weekday bars; the lowest day is highlighted and the average is a dashed line. */
export function weekdayBars(values = [], options = {}) {
  const labels = options.labels || ['월', '화', '수', '목', '금', '토', '일'];
  const list = Array.isArray(values) ? values : [];
  if (list.length !== labels.length || !list.every(number)) return empty(options.label);
  const width = 400;
  const height = 210;
  const side = 4;
  const top = 24;
  const bottom = 28;
  const max = Math.max(...list, 0) || 1;
  const min = Math.min(...list, 0);
  const y = value => top + (max - value) / (max - min) * (height - top - bottom);
  const band = (width - side * 2) / list.length;
  const barWidth = Math.min(band * 0.56, 32);
  const lowest = list.indexOf(Math.min(...list));
  const average = list.reduce((sum, value) => sum + value, 0) / list.length;
  const parts = [];
  list.forEach((value, index) => {
    const center = side + band * index + band / 2;
    const path = barPath(center - barWidth / 2, barWidth, y(0), y(value));
    const fill = value < 0 ? 'chart-fill-loss' : index === lowest ? 'chart-fill-now' : 'chart-fill-before';
    if (path) parts.push(titled(`${path} class="${fill}"/>`, `${labels[index]}요일 ${wholeNumber.format(value)}원`));
    parts.push(text(center, height - 8, labels[index], `text-anchor="middle" class="chart-axis${index === lowest ? ' chart-strong' : ''}"`));
  });
  parts.push(`<line x1="${side}" x2="${width - side}" y1="${fixed(y(0))}" y2="${fixed(y(0))}" class="chart-zero"/>`,
    `<line x1="${side}" x2="${width - side}" y1="${fixed(y(average))}" y2="${fixed(y(average))}" class="chart-average"/>`);
  return svg(width, height, options.label || '', parts.join(''));
}

/**
 * Small bar comparing a signal's size with its alert threshold (both as magnitudes).
 * The marker shows the threshold; the bar shows this month's value.
 */
export function thresholdBar(value, threshold, options = {}) {
  const width = 240;
  const height = 42;
  if (!number(value) || !number(threshold)) return empty(options.label, width, height);
  const size = Math.abs(value);
  const limit = Math.abs(threshold);
  const max = Math.max(size, limit) * 1.25 || 1;
  const x = amount => 2 + amount / max * (width - 4);
  const parts = [`<rect x="2" y="8" width="${width - 4}" height="12" rx="6" class="chart-track"/>`];
  if (size > 0) parts.push(`<rect x="2" y="8" width="${fixed(Math.max(x(size) - 2, 1))}" height="12" rx="6" class="chart-fill-warn"/>`);
  parts.push(`<line x1="${fixed(x(limit))}" x2="${fixed(x(limit))}" y1="3" y2="25" class="chart-mark"/>`);
  const anchor = x(limit) > width - 60 ? 'end' : x(limit) < 60 ? 'start' : 'middle';
  parts.push(text(x(limit), 38, options.markLabel || '알림 기준', `text-anchor="${anchor}" class="chart-axis"`));
  return svg(width, height, options.label || '', parts.join(''));
}
