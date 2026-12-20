import { useDataSourceContext } from '../context/dataSourceContext.ts';
import { describeDataSource } from '../services/dataSource.ts';

/** Shows where the displayed prices actually came from, based on the API's `X-Data-*` headers. */
export default function DataSourceBanner() {
  const { info } = useDataSourceContext();

  if (info === null) {
    return (
      <div className="banner banner--checking" role="note" data-source-kind="checking">
        <span className="banner__title">Checking data source…</span>
      </div>
    );
  }

  const description = describeDataSource(info);
  return (
    <div
      className={`banner banner--${description.kind}`}
      role="note"
      data-source-kind={description.kind}
    >
      <span className="banner__title">{description.title}</span>
      <span className="banner__detail">
        {description.asOfText}. {description.detail}
      </span>
    </div>
  );
}
