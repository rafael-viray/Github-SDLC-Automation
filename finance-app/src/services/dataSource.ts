/**
 * Interprets the `X-Data-*` response headers sent by the Express API and turns them into the
 * text shown in the dashboard. Anything that cannot be verified is reported as "unverified":
 * a missing, malformed or contradictory header is never treated as live data.
 */

export type DataSourceName = 'yahoo' | 'fixture';

/** Raw, validated header values. `null` means the header was missing or not understood. */
export interface DataSourceInfo {
  source: DataSourceName | null;
  requestedSource: DataSourceName | null;
  fallback: boolean | null;
  /** Value of `X-Data-As-Of`, or `null` when missing or "unknown". */
  asOf: string | null;
}

export type DataSourceKind = 'yahoo' | 'fixture' | 'fallback' | 'unverified';

export interface DataSourceDescription {
  kind: DataSourceKind;
  title: string;
  detail: string;
  /** Readable timestamp line, e.g. "Data as of Dec 18, 2026, 9:00 PM UTC". */
  asOfText: string;
}

/** Info used when no response headers are available (e.g. the request failed). */
export const UNVERIFIED_DATA_SOURCE: DataSourceInfo = {
  source: null,
  requestedSource: null,
  fallback: null,
  asOf: null,
};

function parseSource(value: string | null): DataSourceName | null {
  const normalized = value?.trim().toLowerCase();
  return normalized === 'yahoo' || normalized === 'fixture' ? normalized : null;
}

function parseBoolean(value: string | null): boolean | null {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return null;
}

export function parseDataSourceHeaders(headers: Pick<Headers, 'get'>): DataSourceInfo {
  const asOf = headers.get('X-Data-As-Of')?.trim() ?? '';
  return {
    source: parseSource(headers.get('X-Data-Source')),
    requestedSource: parseSource(headers.get('X-Data-Requested-Source')),
    fallback: parseBoolean(headers.get('X-Data-Fallback')),
    asOf: asOf === '' || asOf.toLowerCase() === 'unknown' ? null : asOf,
  };
}

/** Yahoo is only reported when the server explicitly says it is not a fallback. */
export function classifyDataSource(info: DataSourceInfo): DataSourceKind {
  if (info.source === 'yahoo') {
    return info.fallback === false && info.requestedSource !== 'fixture' ? 'yahoo' : 'unverified';
  }
  if (info.source === 'fixture') {
    return info.fallback === true && info.requestedSource === 'yahoo' ? 'fallback' : 'fixture';
  }
  return 'unverified';
}

const AS_OF_FORMAT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
  timeZoneName: 'short',
});

/** Formats an ISO timestamp as e.g. "Dec 18, 2026, 9:00 PM UTC"; `null` if missing or invalid. */
export function formatDataAsOf(asOf: string | null): string | null {
  if (asOf === null) return null;
  const date = new Date(asOf);
  return Number.isNaN(date.getTime()) ? null : AS_OF_FORMAT.format(date);
}

export function describeDataSource(info: DataSourceInfo): DataSourceDescription {
  const formatted = formatDataAsOf(info.asOf);
  const asOfText = formatted === null ? 'Data timestamp unavailable' : `Data as of ${formatted}`;
  const kind = classifyDataSource(info);

  switch (kind) {
    case 'yahoo':
      return {
        kind,
        title: 'Yahoo Finance Market Data',
        detail: 'Prices may be delayed or end-of-day and are not guaranteed real-time.',
        asOfText,
      };
    case 'fixture':
      return {
        kind,
        title: 'Synthetic Demonstration Data',
        detail: 'Not real market prices.',
        asOfText,
      };
    case 'fallback':
      return {
        kind,
        title: 'Yahoo Finance Unavailable: Showing Synthetic Data',
        detail: 'These are not real market prices.',
        asOfText,
      };
    case 'unverified':
      return {
        kind,
        title: 'Data Source Unverified',
        detail: 'The data source could not be verified. Do not treat these prices as live.',
        asOfText,
      };
  }
}
