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

/** 'YYYY-MM…' as text, e.g. "Oct 2026". */
export const monthLabel = (key) => `${MONTHS[Number(String(key).slice(5, 7)) - 1]} ${String(key).slice(0, 4)}`;

/** The base month as text, e.g. "Oct 2026" — prices are shown in its dollars. */
export const CPI_BASE_LABEL = monthLabel(CPI_BASE_KEY);

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

/** What adjusted prices are in, e.g. "October 2026 dollars". */
export const CPI_DOLLARS_LABEL =
    `${MONTHS_LONG[Number(CPI_BASE_KEY.slice(5, 7)) - 1]} ${CPI_BASE_KEY.slice(0, 4)} dollars`;
