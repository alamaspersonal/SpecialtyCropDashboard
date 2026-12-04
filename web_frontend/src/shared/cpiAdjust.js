/**
 * cpiAdjust — CPI inflation-adjustment utilities
 *
 * Converts nominal prices to real prices in CPI_BASE_KEY dollars (the latest
 * published month; update_cpi.py moves it forward). Operates on BLS CPI-U All
 * Items monthly index values. (phone_frontend and web_frontend hold identical
 * copies.)
 *
 * No React dependencies — safe to use in hooks, utilities, and tests.
 */

import { CPI_U_ALL_ITEMS, CPI_BASE_KEY, CPI_BASE_VALUE } from '../constants/cpiData';

/**
 * Look up the CPI index value for a given date.
 * Accepts 'YYYY-MM-DD', 'YYYY-MM-DDT...' (ISO), or 'YYYY-MM'.
 * Returns null if no data is available for that month.
 */
export function getCpiForDate(dateStr) {
    if (!dateStr) return null;
    const key = String(dateStr).substring(0, 7); // 'YYYY-MM'
    const value = CPI_U_ALL_ITEMS[key];
    return value !== undefined ? value : null;
}

/**
 * Adjust a nominal price to CPI_BASE_KEY dollars using CPI-U All Items.
 *
 * Formula: adjustedPrice = nominalPrice × (CPI_BASE_VALUE / CPI_for_period)
 *
 * If CPI data is unavailable for the given date (out-of-range or missing month),
 * the nominal price is returned unchanged — never null or NaN.
 */
export function adjustToCurrent(nominalPrice, dateStr) {
    const cpiPeriod = getCpiForDate(dateStr);
    if (cpiPeriod == null) return nominalPrice;
    return nominalPrice * (CPI_BASE_VALUE / cpiPeriod);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The base month as text, e.g. "Oct 2026" — prices are shown in its dollars. */
export const CPI_BASE_LABEL = `${MONTHS[Number(CPI_BASE_KEY.slice(5, 7)) - 1]} ${CPI_BASE_KEY.slice(0, 4)}`;

/**
 * How much inflation adjustment raises a price from this date, in percent
 * (8.1 = +8.1%). null when there's no CPI for the month (newer than the latest
 * published CPI, or out of range): those prices are shown as reported.
 */
export function inflationPercent(dateStr) {
    const cpi = getCpiForDate(dateStr);
    return cpi == null ? null : (CPI_BASE_VALUE / cpi - 1) * 100;
}

const pct = (p) => `${p < 0 ? '−' : '+'}${Math.abs(p).toFixed(1)}%`;

/** One date's adjustment: "+8.1% for inflation", or why there is none. */
export function inflationPointNote(dateStr) {
    const p = inflationPercent(dateStr);
    if (p == null) return 'As reported (no CPI for this month yet)';
    return `${pct(p)} for inflation`;
}

/**
 * The adjustment across a date range, for a caption:
 * "In Oct 2026 dollars · +0.2% to +8.1% for inflation". Months with no CPI
 * yet count as +0%, since they're shown as reported.
 */
export function inflationRangeNote(startDate, endDate) {
    const base = `In ${CPI_BASE_LABEL} dollars`;
    if (!startDate || !endDate) return base;
    let y = Number(String(startDate).slice(0, 4));
    let m = Number(String(startDate).slice(5, 7));
    const endKey = String(endDate).slice(0, 7);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < 1200; i++) {
        const key = `${y}-${String(m).padStart(2, '0')}`;
        if (key > endKey) break;
        const p = inflationPercent(key) ?? 0;
        lo = Math.min(lo, p);
        hi = Math.max(hi, p);
        if (++m > 12) { m = 1; y++; }
    }
    if (lo === Infinity) return base;
    const range = pct(lo) === pct(hi) ? pct(hi) : `${pct(lo)} to ${pct(hi)}`;
    return `${base} · ${range} for inflation`;
}
