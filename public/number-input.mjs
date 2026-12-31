// Amount fields are text inputs so they can show thousands separators. These helpers hold the pure
// text logic; app.mjs wires them to the DOM.
export const maxAmount = 999999999999;

const integerText = text => String(text ?? '').normalize('NFKC').split('.')[0].replace(/\D/g, '').replace(/^0+(?=\d)/, '');

export const formatAmount = value => integerText(value).replace(/\B(?=(\d{3})+$)/g, ',');

export function parseAmount(text) {
  const value = String(text ?? '').replaceAll(',', '').trim();
  if (value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error('숫자 입력을 확인해 주세요.');
  if (parsed > maxAmount) throw new Error('입력할 수 있는 금액은 999,999,999,999까지예요.');
  return parsed;
}

// Reformats text while keeping the caret after the same number of digits.
export function formatWithCaret(text, caret) {
  const value = formatAmount(text);
  const digitsAfter = text.slice(caret).split('.')[0].replace(/\D/g, '').length;
  let position = value.length;
  for (let left = digitsAfter; left > 0 && position > 0; position--) {
    if (value[position - 1] !== ',') left--;
  }
  return { value, caret: position };
}

// 11231245 → "1,123만 1,245원". Amounts under 1만 are already easy to read.
export function readAmount(value) {
  if (!Number.isFinite(value) || value < 10000) return '';
  const parts = [[Math.floor(value / 1e8), '억'], [Math.floor(value % 1e8 / 1e4), '만'], [value % 1e4, '']];
  return parts.filter(([amount]) => amount > 0).map(([amount, unit]) => formatAmount(amount) + unit).join(' ') + '원';
}

// Cells copied from a spreadsheet row or column. Returns null for a single value or when any cell is not a plain amount.
export function pastedAmounts(text) {
  const cells = text.replace(/[\r\n]+$/, '').split(/\t|\r?\n/).map(cell => cell.trim());
  if (cells.length < 2 || cells.some(cell => !/^(₩?\s*[\d,]+(\.0+)?\s*원?)?$/.test(cell))) return null;
  return cells.map(formatAmount);
}
