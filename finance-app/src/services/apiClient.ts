import { parseDataSourceHeaders } from './dataSource.ts';
import type { DataSourceInfo } from './dataSource.ts';
import type { DateRangeKey, MarketDataResponse, StockQuote } from '../types/market.ts';

/** Thrown for any failed API call. The message is generic and safe to show to users. */
export class ApiError extends Error {
  constructor(message = 'Unable to load market data.') {
    super(message);
    this.name = 'ApiError';
  }
}

/** A parsed API payload together with the data source the server reported in its headers. */
export interface WithDataSource<T> {
  data: T;
  dataSource: DataSourceInfo;
}

/** Fetches current quotes for all supported companies from `GET /api/quotes`. */
export async function fetchQuotes(signal?: AbortSignal): Promise<StockQuote[]> {
  return (await fetchQuotesWithSource(signal)).data;
}

/** Like `fetchQuotes`, also returning the `X-Data-*` source headers. */
export async function fetchQuotesWithSource(
  signal?: AbortSignal,
): Promise<WithDataSource<StockQuote[]>> {
  let response: Response;
  try {
    response = await fetch('/api/quotes', { signal, headers: { Accept: 'application/json' } });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError();
  }

  if (!response.ok) {
    throw new ApiError();
  }

  const body: unknown = await response.json().catch(() => null);
  if (!Array.isArray(body)) {
    throw new ApiError();
  }
  return { data: body as StockQuote[], dataSource: parseDataSourceHeaders(response.headers) };
}

/** Fetches historical market data for a given range from `GET /api/history?range={range}`. */
export async function fetchHistory(
  range: DateRangeKey,
  signal?: AbortSignal,
): Promise<MarketDataResponse> {
  return (await fetchHistoryWithSource(range, signal)).data;
}

/** Like `fetchHistory`, also returning the `X-Data-*` source headers. */
export async function fetchHistoryWithSource(
  range: DateRangeKey,
  signal?: AbortSignal,
): Promise<WithDataSource<MarketDataResponse>> {
  let response: Response;
  try {
    response = await fetch(`/api/history?range=${encodeURIComponent(range)}`, {
      signal,
      headers: { Accept: 'application/json' },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError();
  }

  if (!response.ok) {
    throw new ApiError();
  }

  const body: unknown = await response.json().catch(() => null);
  if (!body || typeof body !== 'object' || !('series' in body) || !Array.isArray(body.series)) {
    throw new ApiError();
  }
  return {
    data: body as MarketDataResponse,
    dataSource: parseDataSourceHeaders(response.headers),
  };
}
