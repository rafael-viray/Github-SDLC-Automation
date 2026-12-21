import { COMPANIES } from '../config/companies.ts';
import { COMPANY_CHART_RANGES } from '../services/companySelection.ts';
import type { CompanyChartRange } from '../services/companySelection.ts';

interface CompanySelectorProps {
  selectedSymbol: string;
  onCompanyChange: (symbol: string) => void;
  range: CompanyChartRange;
  onRangeChange: (range: CompanyChartRange) => void;
}

/** Company dropdown and date-range toggle for the Company Chart view. */
export default function CompanySelector({
  selectedSymbol,
  onCompanyChange,
  range,
  onRangeChange,
}: CompanySelectorProps) {
  return (
    <div className="company-controls">
      <div className="company-controls__field">
        <label htmlFor="company-select" className="company-controls__label">
          Company
        </label>
        <select
          id="company-select"
          className="company-controls__select"
          value={selectedSymbol}
          onChange={(event) => onCompanyChange(event.target.value)}
        >
          {COMPANIES.map((company) => (
            <option key={company.symbol} value={company.symbol}>
              {company.name}
            </option>
          ))}
        </select>
      </div>
      <div className="company-controls__field">
        <span className="company-controls__label" id="company-range-label">
          Date range
        </span>
        <div
          className="company-controls__toggle"
          role="group"
          aria-labelledby="company-range-label"
        >
          {COMPANY_CHART_RANGES.map((option) => (
            <button
              key={option.key}
              type="button"
              className={`app__nav-button${range === option.key ? ' app__nav-button--active' : ''}`}
              aria-pressed={range === option.key}
              onClick={() => onRangeChange(option.key)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
