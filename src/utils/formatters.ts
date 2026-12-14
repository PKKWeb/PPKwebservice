const THIN_SPACE = '\u2009';

/**
 * Formats a number with thin spaces as thousands separators and comma as decimal separator.
 * Example: 1810635 -> "1 810 635", 36742.5 -> "36 742,50"
 */
export function formatNumberUk(value: number, decimals = 0): string {
  const isNegative = value < 0;
  const abs = Math.abs(value);
  const fixed = abs.toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, THIN_SPACE);
  const sign = isNegative ? '−' : '';
  if (decimals > 0 && decPart !== undefined) {
    return `${sign}${groupedInt},${decPart}`;
  }
  return `${sign}${groupedInt}`;
}

export function formatCurrencyUk(value: number, decimals = 0): string {
  return `${formatNumberUk(value, decimals)} грн`;
}

export function formatQtyUk(value: number, unit: string): string {
  if (unit === '50 г') {
    const grams = Math.round(value * 50);
    return `${formatNumberUk(grams, 0)} г`;
  }
  const hasFraction = Math.abs(value - Math.round(value)) > 0.001;
  const formatted = formatNumberUk(value, hasFraction ? 1 : 0);
  return `${formatted} ${unit}`;
}
