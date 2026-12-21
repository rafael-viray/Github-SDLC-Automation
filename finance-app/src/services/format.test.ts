import {
  formatCurrency,
  formatSignedCurrency,
  formatSignedPercent,
  formatVolume,
  getTrend,
} from './format.ts';

describe('format helpers', () => {
  it('formats values', () => {
    expect(formatCurrency(245.1)).toBe('$245.10');
    expect(formatSignedCurrency(1.25)).toBe('+$1.25');
    expect(formatSignedCurrency(-0.4)).toBe('-$0.40');
    expect(formatSignedPercent(1.256)).toBe('+1.26%');
    expect(formatSignedPercent(-2)).toBe('-2.00%');
    expect(formatVolume(1234567)).toBe('1,234,567');
  });

  it('renders placeholders for missing values', () => {
    expect(formatCurrency(null)).toBe('—');
    expect(formatSignedCurrency(undefined)).toBe('—');
    expect(formatSignedPercent(NaN)).toBe('—');
    expect(formatVolume(null)).toBe('—');
  });

  it('derives trend', () => {
    expect(getTrend(1)).toBe('up');
    expect(getTrend(-1)).toBe('down');
    expect(getTrend(0)).toBe('flat');
    expect(getTrend(null)).toBe('flat');
  });
});
