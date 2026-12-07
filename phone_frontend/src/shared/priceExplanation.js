/**
 * priceExplanation — the steps behind a waterfall card's price, for the card's
 * info panel: what each report's price is, how reports and packages are
 * averaged, and the CPI multipliers when prices are inflation-adjusted.
 * (web_frontend/src/shared/priceExplanation.js is a copy; keep the two identical.)
 */

import { CPI_BASE_LABEL, getCpiForDate, monthLabel } from './cpiAdjust';
import { CPI_BASE_VALUE } from '../constants/cpiData';

const SUFFIX = { lb: '/lb', unit: '/each', pkg: '/pkg' };
export const money = (v, basis = null) => (v == null ? '—' : `$${v.toFixed(2)}${basis ? SUFFIX[basis] || '' : ''}`);

export const REPORT_PRICE_TEXT =
    'Each USDA report quotes a price for the package: a low and a high, plus a "mostly" range ' +
    'or a weighted average when it gives one. A report\'s price is the mean of the prices it quotes.';

/** How a report's package price becomes the card's unit. */
export function basisText(basis) {
    if (basis === 'lb') {
        return 'To get $/lb, that price is divided by the package\'s net weight, taken from the package ' +
            'name (e.g. "25 lb cartons") or USDA\'s 2023 container weight table. Packages USDA ' +
            'prices per pound are used as reported.';
    }
    if (basis === 'unit') {
        return 'To get $/each, that price is divided by the count in the package name (e.g. "3 count ' +
            'bags"). Packages USDA prices per item are used as reported.';
    }
    return 'No weight or count is known for this package, so its price stays per package.';
}

/**
 * The average behind a card line (see packageAverage.priceSelection): each
 * package's own average, its share of the reports, and the sum that gives
 * the line's price.
 */
export function averageSteps(line) {
    if (!line) return null;
    const rows = line.components.map(g => ({
        key: g.key,
        name: g.packages[0] || 'Package not listed',
        count: g.count,
        avg: g.avg,
        share: g.count / line.count,
    }));
    const total = money(line.avg, line.basis);
    let formula;
    if (rows.length === 1) {
        formula = `Sum of ${line.count} report price${line.count === 1 ? '' : 's'} ÷ ${line.count} = ${total}`;
    } else if (rows.length <= 4) {
        formula = `(${rows.map(r => `${r.count} × ${money(r.avg)}`).join(' + ')}) ÷ ${line.count} = ${total}`;
    } else {
        formula = `Sum of (each package's price × its reports) ÷ ${line.count} reports = ${total}`;
    }
    return { rows, formula, total };
}

/** Selected lines that can't join the headline's average, as text. */
export function separateText(lines) {
    return lines
        .map(l => `${l.packages.length > 1 ? `${l.packages.length} packages` : l.packages[0] || 'Package not listed'} ` +
            `${money(l.avg, l.basis)}${l.basis === 'pkg' ? ' (per package)' : ''}, ${l.count} reports`)
        .join('; ');
}

/**
 * The CPI multipliers behind an inflation-adjusted price.
 * months: [{ month: 'YYYY-MM', count }] — reports in the price per month.
 * Each report's price is multiplied by CPI(base) ÷ CPI(its month); a month
 * with no CPI yet keeps its price (×1).
 */
export function cpiSteps(months, nominalAvg, adjustedAvg, basis) {
    const rows = [...months]
        .sort((a, b) => (a.month < b.month ? -1 : 1))
        .map(({ month, count }) => {
            const cpi = getCpiForDate(month);
            return { month, label: monthLabel(month), count, cpi, factor: cpi == null ? 1 : CPI_BASE_VALUE / cpi };
        });
    return {
        baseLabel: CPI_BASE_LABEL,
        baseCpi: CPI_BASE_VALUE,
        rows,
        nominal: money(nominalAvg, basis),
        adjusted: money(adjustedAvg, basis),
        overall: nominalAvg ? adjustedAvg / nominalAvg : null,
    };
}
