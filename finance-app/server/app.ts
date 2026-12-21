import express from 'express';
import type { Express, Request, Response } from 'express';
import { createMarketService, toMetaHeaders } from './marketService.ts';
import type { MarketService } from './marketService.ts';
import { getFixtureSupportedSymbols, isSupportedRange } from './providers/fixtureProvider.ts';
import type { DateRangeKey } from '../src/types/market.ts';

export interface AppOptions {
  /** Data layer; defaults to fixture mode (the safe default). */
  marketService?: MarketService;
}

export function createApp(options: AppOptions = {}): Express {
  const marketService = options.marketService ?? createMarketService();
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/quotes', async (req: Request, res: Response) => {
    const symbolParam = req.query.symbol;

    if (symbolParam !== undefined) {
      if (typeof symbolParam !== 'string' || symbolParam.trim() === '') {
        res.status(400).json({ error: 'Invalid symbol parameter provided.' });
        return;
      }

      const supported = getFixtureSupportedSymbols();
      const requestedSymbols = symbolParam
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length > 0);

      if (requestedSymbols.length === 0) {
        res.status(400).json({ error: 'Invalid symbol parameter provided.' });
        return;
      }

      const invalidSymbols = requestedSymbols.filter((s) => !supported.includes(s));
      if (invalidSymbols.length > 0) {
        res.status(400).json({
          error: `Unsupported symbol(s): ${invalidSymbols.join(', ')}. Supported symbols are: ${supported.join(', ')}`,
        });
        return;
      }

      await sendQuotes(res, requestedSymbols);
      return;
    }

    await sendQuotes(res, getFixtureSupportedSymbols());
  });

  /** The body stays a plain `StockQuote[]`; the data source is described in `X-Data-*` headers. */
  async function sendQuotes(res: Response, symbols: readonly string[]): Promise<void> {
    try {
      const { quotes, meta } = await marketService.getQuotes(symbols);
      res.set(toMetaHeaders(meta)).json(quotes);
    } catch {
      res.status(500).json({ error: 'Unable to load market data.' });
    }
  }

  app.get('/api/history', async (req: Request, res: Response) => {
    const rangeParam = req.query.range;
    const symbolParam = req.query.symbol;

    if (!rangeParam || typeof rangeParam !== 'string' || !isSupportedRange(rangeParam)) {
      res.status(400).json({
        error:
          'Invalid or missing range parameter. Supported ranges are: current-day, last-7-days, last-quarter',
      });
      return;
    }

    const range = rangeParam as DateRangeKey;
    const supported = getFixtureSupportedSymbols();

    if (symbolParam !== undefined) {
      if (typeof symbolParam !== 'string' || symbolParam.trim() === '') {
        res.status(400).json({ error: 'Invalid symbol parameter provided.' });
        return;
      }

      const requestedSymbols = symbolParam
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length > 0);

      if (requestedSymbols.length === 0) {
        res.status(400).json({ error: 'Invalid symbol parameter provided.' });
        return;
      }

      const invalidSymbols = requestedSymbols.filter((s) => !supported.includes(s));
      if (invalidSymbols.length > 0) {
        res.status(400).json({
          error: `Unsupported symbol(s): ${invalidSymbols.join(', ')}. Supported symbols are: ${supported.join(', ')}`,
        });
        return;
      }

      await sendHistory(res, range, requestedSymbols, !symbolParam.includes(','));
      return;
    }

    await sendHistory(res, range, supported, false);
  });

  /**
   * A single-symbol request returns a bare `CompanySeries` (existing shape), so its source is
   * described in `X-Data-*` headers; every other shape also carries the metadata in the body.
   */
  async function sendHistory(
    res: Response,
    range: DateRangeKey,
    symbols: readonly string[],
    singleSeries: boolean,
  ): Promise<void> {
    try {
      const data = await marketService.getMarketData(range, symbols);
      res.set(toMetaHeaders(data));
      const [series] = data.series;
      if (singleSeries && symbols.length === 1 && series !== undefined) {
        res.json(series);
        return;
      }
      res.json(data);
    } catch {
      res.status(500).json({ error: 'Unable to load market data.' });
    }
  }

  return app;
}
