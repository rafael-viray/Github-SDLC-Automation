import type { Company, DateRange } from '../types/market.ts';

/** Single source of truth for the companies shown on the dashboard. IBM is the benchmark. */
export const COMPANIES: readonly Company[] = [
  { symbol: 'IBM', name: 'IBM', isBenchmark: true },
  { symbol: 'MSFT', name: 'Microsoft', isBenchmark: false },
  { symbol: 'ORCL', name: 'Oracle', isBenchmark: false },
  { symbol: 'SAP', name: 'SAP', isBenchmark: false },
  { symbol: 'CRM', name: 'Salesforce', isBenchmark: false },
];

/** Supported dashboard time windows, in display order. */
export const DATE_RANGES: readonly DateRange[] = [
  { key: 'current-day', label: 'Current Day' },
  { key: 'last-7-days', label: 'Last 7 Days' },
  { key: 'last-quarter', label: 'Last Quarter' },
];
