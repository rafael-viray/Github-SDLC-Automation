import { createApp } from './app.ts';
import { createMarketService, isRecognizedDataSource, resolveDataSource } from './marketService.ts';

// Bound to loopback only; never to 0.0.0.0.
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT ?? 3001);

// DATA_SOURCE=yahoo enables live data; anything else (including unset) uses fixture data.
const dataSource = resolveDataSource(process.env.DATA_SOURCE);
if (!isRecognizedDataSource(process.env.DATA_SOURCE)) {
  console.warn(
    JSON.stringify({
      level: 'warn',
      msg: 'unrecognized DATA_SOURCE, using fixture',
      default: 'fixture',
    }),
  );
}

const app = createApp({ marketService: createMarketService({ dataSource }) });

app.listen(PORT, HOST, () => {
  console.log(
    JSON.stringify({ level: 'info', msg: 'proxy listening', host: HOST, port: PORT, dataSource }),
  );
});
