/**
 * useWaterfallData — Custom Hook
 *
 * Data fetching, per-market-type cascading sub-filters, and price stats for
 * the DashboardScreen waterfall.
 *
 * Daily / 7 Days / 30 Days use the raw rows from the 90 days ending on the
 * commodity's latest report. A custom range uses raw rows too, unless it is
 * too large for them; then whole months come from the monthly rollup (no
 * origin column, so the Origin filter is unavailable) and only the partial
 * months at either end are fetched raw.
 *
 * Each card's price comes from the packages selected for it (see
 * shared/packageAverage). By default that is one standard package — the
 * most-reported one across the whole loaded window (90 days for the presets,
 * the chosen range for a custom one), so it stays put between Daily / 7 Days /
 * 30 Days. The user can select more: packages in the same comparable unit
 * ($/lb, $/each) are averaged together, $/package ones are shown separately,
 * and unselected packages are listed with their own prices. Every % change
 * compares packages with themselves in the prior period.
 *
 * Organic and conventional reports are never averaged together either:
 * organicOnly picks organic, otherwise conventional. A crop whose loaded
 * reports are all organic shows them (see hasConventionalData).
 *
 * Each instance of this hook runs independently.
 *
 * @param {Object} filters       - Top-level filters { commodity, district, ... }
 * @param {string} timeRange     - 'daily' | '7day' | '30day' | 'custom'
 * @param {Object} options       - { customStartDate, customEndDate, organicOnly, selectedVariety, cpiAdjusted }
 *                                 organicOnly: true = organic reports, false = conventional
 */

import { useState, useEffect, useMemo, useCallback } from 'react';
import { getDateRange, getPricesByDateRange, countPricesByDateRange, getMonthlyPriceRollup } from '../services/api';
import { adjustToCurrent } from '../shared/cpiAdjust';
import { addDaysToKey, keyToLocalDate, localDateToKey, toDateKey } from '../shared/dates';
import { entryFromRow, entryFromRollup, groupPrices, nextMonthStartKey, packageKey, standardPackageKey } from '../shared/priceEntries';
import { priceSelection, validSelection } from '../shared/packageAverage';

const MARKET_TYPES = ['terminal', 'shipping', 'retail'];
const EMPTY_BY_TYPE = { terminal: '', shipping: '', retail: '' };
// Package selection per market: null = the default (standard package only)
const DEFAULT_PACKAGES = { terminal: null, shipping: null, retail: null };

// Days of history fetched for the Daily / 7 Days / 30 Days presets. 30 Days
// compares against the 30 days before it, so this needs to cover at least 60.
const PRESET_WINDOW_DAYS = 90;

// A custom range with more raw rows than this is built from the monthly
// rollup instead (raw paging past ~20k rows is slow on a phone).
const RAW_ROW_LIMIT = 20000;

function getUnique(arr, field) {
    return [...new Set(arr.map(d => d[field]).filter(Boolean))].sort();
}

const rowsToEntries = (rows) => rows.map(entryFromRow).filter(Boolean);

/**
 * Price entries for [startKey, endKey]: raw rows when they fit under
 * RAW_ROW_LIMIT, otherwise the monthly rollup for every whole month in the
 * range plus raw rows for the partial months at either end (so the average
 * still covers exactly the chosen days).
 *
 * @returns {{ entries: Array, rows: Array, usesMonthly: boolean }} rows = the raw rows fetched, newest first
 */
export async function fetchRangeEntries(apiFilters, startKey, endKey) {
    const firstWholeMonth = startKey.endsWith('-01') ? startKey : nextMonthStartKey(startKey);
    const dayAfterEnd = addDaysToKey(endKey, 1);
    const afterWholeMonths = dayAfterEnd.endsWith('-01') ? dayAfterEnd : `${endKey.slice(0, 7)}-01`;

    const total = await countPricesByDateRange(apiFilters, startKey, endKey);
    if (total <= RAW_ROW_LIMIT || firstWholeMonth >= afterWholeMonths) {
        const rows = await getPricesByDateRange(apiFilters, startKey, endKey);
        return { rows, entries: rowsToEntries(rows), usesMonthly: false };
    }

    const [head, tail, monthly] = await Promise.all([
        firstWholeMonth > startKey
            ? getPricesByDateRange(apiFilters, startKey, addDaysToKey(firstWholeMonth, -1))
            : [],
        afterWholeMonths <= endKey
            ? getPricesByDateRange(apiFilters, afterWholeMonths, endKey)
            : [],
        getMonthlyPriceRollup(apiFilters.commodity, { district: apiFilters.district }, firstWholeMonth, afterWholeMonths),
    ]);
    const rows = [...tail, ...head];
    const monthEntries = monthly.map(r => entryFromRollup(r)).filter(Boolean);
    return { rows, entries: [...rowsToEntries(rows), ...monthEntries], usesMonthly: true };
}

// Keep a selection while it matches data; otherwise "All". Never auto-pick a
// lone option: rows with a blank value (e.g. no district) aren't listed as an
// option, so selecting the only named value silently hid them — Cucumbers'
// Terminal card showed 4 of Nov 3's 9 reports with "Baja District" auto-picked.
function validate(options, current) {
    return current && options.includes(current) ? current : '';
}

// Earliest start / latest end across entries, as 'YYYY-MM-DD'. startIsMonth /
// endIsMonth flag an edge that comes from a monthly rollup: its day is only the
// month boundary, not a real report date, so it should be shown as a month.
function spanOf(entries) {
    if (!entries.length) return null;
    let { start, end } = entries[0];
    let startIsMonth = entries[0].isMonth;
    let endIsMonth = entries[0].isMonth;
    for (const e of entries) {
        if (e.start < start) { start = e.start; startIsMonth = e.isMonth; }
        if (e.end > end) { end = e.end; endIsMonth = e.isMonth; }
    }
    return { start, end, startIsMonth, endIsMonth };
}

/**
 * Split entries into the current period and the one before it, as the cards
 * show them. All comparisons use 'YYYY-MM-DD' keys.
 */
export function partitionPeriods(data, timeRange) {
    if (!data.length) return { current: [], prior: [] };
    // The fetch already covers exactly the chosen custom range, so
    // average all of it. (There is no prior period to compare against.)
    if (timeRange === 'custom') return { current: data, prior: [] };

    const between = (from, to) => data.filter(e => e.date >= from && e.date <= to);
    // Periods are anchored on report days that have prices. A day with only
    // unpriced rows (USDA sometimes reports a market with no quotes, e.g. at
    // the end of a season) would otherwise make Daily show "No Price Data".
    const priced = data.filter(e => e.count > 0);
    const uniqueDates = [...new Set((priced.length ? priced : data).map(e => e.date))].sort().reverse();

    if (timeRange === 'daily') {
        // Most recent report day vs the report day before it
        const [currentDay, priorDay] = uniqueDates;
        return {
            current: between(currentDay, currentDay),
            prior: priorDay ? between(priorDay, priorDay) : [],
        };
    }

    // 7day/30day: the N days ending on the latest report day, vs the
    // N days ending on the last report day before that period.
    const daysOffset = (timeRange === '7day' ? 7 : 30) - 1;
    const maxKey = uniqueDates[0];
    const currentStartKey = addDaysToKey(maxKey, -daysOffset);
    const current = between(currentStartKey, maxKey);
    const priorMaxKey = uniqueDates.find(k => k < currentStartKey);
    if (!priorMaxKey) return { current, prior: [] };
    return { current, prior: between(addDaysToKey(priorMaxKey, -daysOffset), priorMaxKey) };
}

export default function useWaterfallData(filters, timeRange, options = {}) {
    const {
        customStartDate = null,
        customEndDate = null,
        organicOnly = false,
        selectedVariety = '',
        cpiAdjusted = false,
    } = options;

    // ── Data State ──
    const [entries, setEntries] = useState([]);
    const [usesMonthly, setUsesMonthly] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    // Latest market note in the loaded rows: { text, date, market } or null
    const [marketNote, setMarketNote] = useState(null);

    // Packages in each card's price: null = default, else package keys
    // (`${basis}:${package}`, see priceEntries.packageKey).
    const [packageSelections, setPackageSelections] = useState(DEFAULT_PACKAGES);
    // Sub-filter selections (per market type). '' = All.
    const [selectedOrigins, setSelectedOrigins] = useState(EMPTY_BY_TYPE);
    const [selectedDistricts, setSelectedDistricts] = useState(EMPTY_BY_TYPE);
    const [selectedVarieties, setSelectedVarieties] = useState(EMPTY_BY_TYPE);

    // Server-side date bounds. min/max are local-midnight Dates of the
    // calendar day (for the date picker); minKey/maxKey are 'YYYY-MM-DD'.
    const [serverDateBounds, setServerDateBounds] = useState({ min: null, max: null, minKey: null, maxKey: null });

    const isCustom = timeRange === 'custom';
    const customStartKey = customStartDate ? localDateToKey(customStartDate) : null;
    const customEndKey = customEndDate ? localDateToKey(customEndDate) : null;
    // Only the custom range's dates affect the query, and only in custom mode —
    // switching Daily / 7 Days / 30 Days reuses the same fetched window.
    const fetchRangeKey = isCustom ? `${customStartKey}|${customEndKey}` : 'preset';

    // ── Fetch date bounds ──
    useEffect(() => {
        // Clear stale bounds immediately so the price-fetch effect below (which
        // waits on serverDateBounds.resolved) doesn't fire a query window anchored
        // on the *previous* commodity's max date while this one is in flight.
        setServerDateBounds({ min: null, max: null, minKey: null, maxKey: null, resolved: false });
        let cancelled = false;
        const fetchDateBounds = async () => {
            try {
                const bounds = await getDateRange({ commodity: filters.commodity, district: filters.district });
                if (cancelled) return;
                const minKey = toDateKey(bounds.minDate);
                const maxKey = toDateKey(bounds.maxDate);
                setServerDateBounds({
                    min: minKey ? keyToLocalDate(minKey) : null,
                    max: maxKey ? keyToLocalDate(maxKey) : null,
                    minKey,
                    maxKey,
                    resolved: true,
                });
            } catch (err) {
                console.error('useWaterfallData: Error fetching date bounds:', err);
                if (cancelled) return;
                // Fall back to the device's current date so the price-fetch effect
                // below isn't blocked forever waiting on bounds that failed to
                // load (a transient network/timeout error here must not leave the
                // dashboard spinner stuck indefinitely with no error shown).
                const today = new Date();
                setServerDateBounds({ min: null, max: today, minKey: null, maxKey: localDateToKey(today), resolved: true });
            }
        };
        fetchDateBounds();
        return () => { cancelled = true; };
    }, [filters.commodity, filters.district]);

    // ── Fetch price data ──
    useEffect(() => {
        // For the presets, anchor the lookback on the commodity's latest report
        // rather than the device's date — many commodities report infrequently.
        // Wait for serverDateBounds to resolve (cleared above on every
        // commodity/district change) so we never query a stale prior
        // commodity's window. `resolved` (not `max`) also lets a commodity with
        // zero rows fetch and land on "No data available" instead of spinning.
        if (!isCustom && !serverDateBounds.resolved) return;
        let cancelled = false;

        const fetchPrices = async () => {
            setLoading(true);
            setError(null);
            try {
                const apiFilters = { commodity: filters.commodity, district: filters.district };
                let result;
                if (isCustom && customStartKey && customEndKey) {
                    result = await fetchRangeEntries(apiFilters, customStartKey, customEndKey);
                } else {
                    // maxKey is null when bounds resolved but found zero rows —
                    // fall back to today so the query runs (and returns empty).
                    const endKey = serverDateBounds.maxKey || localDateToKey(new Date());
                    const startKey = addDaysToKey(endKey, -PRESET_WINDOW_DAYS);
                    const rows = await getPricesByDateRange(apiFilters, startKey, endKey);
                    result = { rows, entries: rowsToEntries(rows), usesMonthly: false };
                }
                // A newer range/commodity was requested while this one was in
                // flight — don't let the slower, stale response overwrite it.
                if (cancelled) return;

                setEntries(result.entries);
                setUsesMonthly(result.usesMonthly);
                // Rows are newest first
                const latestNote = result.rows.find(d => d.market_tone_comments && d.market_tone_comments.trim());
                setMarketNote(latestNote ? {
                    text: latestNote.market_tone_comments.trim(),
                    date: toDateKey(latestNote.report_date),
                    market: latestNote.market_type || '',
                } : null);
            } catch (err) {
                if (cancelled) return;
                console.error('useWaterfallData: Error fetching prices:', err);
                setError(err);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        fetchPrices();
        return () => { cancelled = true; };
    }, [filters.commodity, filters.district, fetchRangeKey, serverDateBounds.resolved]);

    const hasOrganicData = useMemo(() => entries.some(e => e.organic === 'yes'), [entries]);
    const hasConventionalData = useMemo(() => entries.some(e => e.organic !== 'yes'), [entries]);
    // Conventional unless organic is picked — or is all there is.
    const showOrganic = organicOnly || (hasOrganicData && !hasConventionalData);

    // ── Entries per market type, then organic / top-level variety applied ──
    const baseByMarket = useMemo(() => {
        const out = { terminal: [], shipping: [], retail: [] };
        for (const e of entries) {
            if ((e.organic === 'yes') !== showOrganic) continue;
            if (selectedVariety && e.variety !== selectedVariety) continue;
            out[e.market].push(e);
        }
        return out;
    }, [entries, showOrganic, selectedVariety]);

    // Each market's entries after its origin / district / variety picks — the
    // whole loaded window, all packages.
    const filteredByMarket = useMemo(() => {
        const out = {};
        for (const m of MARKET_TYPES) {
            out[m] = baseByMarket[m].filter(d =>
                (!selectedOrigins[m] || d.origin === selectedOrigins[m]) &&
                (!selectedDistricts[m] || d.district === selectedDistricts[m]) &&
                (!selectedVarieties[m] || d.variety === selectedVarieties[m]));
        }
        return out;
    }, [baseByMarket, selectedOrigins, selectedDistricts, selectedVarieties]);

    // Priced packages per market across the window, most-reported first.
    const windowGroups = useMemo(() => {
        const out = {};
        for (const m of MARKET_TYPES) out[m] = groupPrices(filteredByMarket[m]);
        return out;
    }, [filteredByMarket]);

    // The packages in each card's price: the user's selection, or by default
    // the standard package (most-reported in the window) — or, when that wasn't
    // reported in the period on screen, the period's most-reported package.
    const pricePackages = useMemo(() => {
        const out = {};
        for (const m of MARKET_TYPES) {
            const filtered = filteredByMarket[m];
            const standardKey = standardPackageKey(filtered);
            let keys = packageSelections[m];
            if (!keys) {
                const periodGroups = groupPrices(partitionPeriods(filtered, timeRange).current);
                keys = standardKey && !periodGroups.some(g => g.key === standardKey) && periodGroups.length
                    ? [periodGroups[0].key]
                    : (standardKey ? [standardKey] : []);
            }
            out[m] = { list: keys, keys: new Set(keys), standardKey, isDefault: !packageSelections[m] };
        }
        return out;
    }, [filteredByMarket, packageSelections, timeRange]);

    // ── Cascading sub-filter options ──
    // Each dimension's options come from rows matching the *other* selections.
    // `all` covers the whole loaded window and decides whether a selection is
    // still valid; the lists shown are only what was reported in the period on
    // screen (plus the current pick, so it can be cleared), so Daily doesn't
    // offer an origin last reported a month ago. Only reports of the packages
    // in the card's price count (pricePackages), so switching packages narrows
    // these lists too; the package choices are narrowed by these picks in turn
    // (filteredByMarket).
    const subFilterOptions = useMemo(() => {
        const out = {};
        for (const m of MARKET_TYPES) {
            const base = baseByMarket[m];
            const org = selectedOrigins[m];
            const dist = selectedDistricts[m];
            const vrty = selectedVarieties[m];
            const pkgs = pricePackages[m].keys;
            const matching = (data, skip) => data.filter(d =>
                pkgs.has(packageKey(d)) &&
                (skip === 'origin' || !org || d.origin === org) &&
                (skip === 'district' || !dist || d.district === dist) &&
                (skip === 'variety' || !vrty || d.variety === vrty));
            const shown = (field, skip, pick) => {
                // The period as the card would show it with the other picks
                // applied (Daily = their latest report day)
                const values = getUnique(partitionPeriods(matching(base, skip), timeRange).current, field);
                return pick && !values.includes(pick) ? [...values, pick].sort() : values;
            };
            out[m] = {
                // The monthly rollup has no origin, so neither does a range built from it.
                origins: usesMonthly ? [] : shown('origin', 'origin', org),
                districts: shown('district', 'district', dist),
                varieties: shown('variety', 'variety', vrty),
                all: {
                    origins: usesMonthly ? [] : getUnique(matching(base, 'origin'), 'origin'),
                    districts: getUnique(matching(base, 'district'), 'district'),
                    varieties: getUnique(matching(base, 'variety'), 'variety'),
                },
            };
        }
        return out;
    }, [baseByMarket, pricePackages, timeRange, usesMonthly, selectedOrigins, selectedDistricts, selectedVarieties]);

    // Drop selected packages that are no longer in the data (back to the
    // default when none are left).
    useEffect(() => {
        setPackageSelections(prev => {
            const next = {};
            for (const m of MARKET_TYPES) next[m] = validSelection(prev[m], windowGroups[m].map(g => g.key));
            return MARKET_TYPES.every(m => next[m] === prev[m]
                || (next[m] && prev[m] && next[m].length === prev[m].length)) ? prev : next;
        });
    }, [windowGroups]);

    // Drop selections that no longer match any data.
    useEffect(() => {
        const sync = (setter, key) => setter(prev => {
            const next = {};
            for (const m of MARKET_TYPES) next[m] = validate(subFilterOptions[m].all[key], prev[m]);
            return MARKET_TYPES.every(m => next[m] === prev[m]) ? prev : next;
        });
        sync(setSelectedOrigins, 'origins');
        sync(setSelectedDistricts, 'districts');
        sync(setSelectedVarieties, 'varieties');
    }, [subFilterOptions]);

    // ── Stats ──
    const stats = useMemo(() => {
        if (!entries.length) return null;

        // CPI-adjust each price to current dollars (custom ranges only)
        const factorFor = cpiAdjusted ? (e => adjustToCurrent(1, e.date)) : null;

        const markets = {};
        const allCurrent = [];
        for (const m of MARKET_TYPES) {
            const filtered = filteredByMarket[m];
            const { current, prior } = partitionPeriods(filtered, timeRange);
            const groups = groupPrices(current, factorFor);
            const { list: selected, standardKey, isDefault } = pricePackages[m];
            const { lines, unselected } = priceSelection(
                groups, groupPrices(prior, factorFor), selected, standardKey);

            // Spread across every package in the headline's unit (default view)
            const headline = lines[0];
            const sameUnit = headline ? groups.filter(g => g.basis === headline.basis) : [];
            const currentCount = new Map(groups.map(g => [g.key, g.count]));

            // For the card's info panel: the headline before CPI adjustment,
            // and its reports per month (each month has its own multiplier).
            let cpi = null;
            if (factorFor && headline) {
                const inHeadline = new Set(headline.components.map(g => g.key));
                const nominal = priceSelection(groupPrices(current), [], selected, standardKey)
                    .lines.find(l => l.key === headline.key);
                const perMonth = new Map();
                for (const e of current) {
                    if (!e.count || !inHeadline.has(packageKey(e))) continue;
                    const month = e.date.slice(0, 7);
                    perMonth.set(month, (perMonth.get(month) || 0) + e.count);
                }
                cpi = {
                    nominalAvg: nominal ? nominal.avg : null,
                    months: [...perMonth].map(([month, count]) => ({ month, count })),
                };
            }

            markets[m] = {
                lines,          // selected packages' prices, headline first
                others: unselected,
                isDefault,
                isStandard: !!headline && headline.components.some(g => g.key === standardKey),
                spread: isDefault && sameUnit.length >= 2
                    ? { min: Math.min(...sameUnit.map(g => g.avg)), max: Math.max(...sameUnit.map(g => g.avg)), count: sameUnit.length }
                    : null,
                pricedCount: groups.reduce((n, g) => n + g.count, 0),
                // Packages reported this period, for the package picker — plus
                // any selected one that wasn't, so it can be unchecked.
                choices: windowGroups[m]
                    .filter(g => currentCount.has(g.key) || packageSelections[m]?.includes(g.key))
                    .map(g => ({
                        key: g.key,
                        basis: g.basis,
                        name: g.packages[0] || '',
                        count: currentCount.get(g.key) || 0,
                    })),
                selectedKeys: selected,
                dateRange: spanOf(current),
                priorDateRange: spanOf(prior),
                reportCount: current.reduce((s, e) => s + e.rows, 0),
                explain: {
                    cpi,
                    // Days with priced reports (raw rows only; monthly totals have no days)
                    priceDays: new Set(current.filter(e => e.count && !e.isMonth).map(e => e.date)).size,
                    usesMonthlyTotals: current.some(e => e.isMonth),
                },
            };
            allCurrent.push(...current);
        }

        return {
            timeRange,
            markets,
            usesMonthly,
            organic: showOrganic,
            overallDateRange: spanOf(allCurrent),
        };
    }, [
        entries, filteredByMarket, windowGroups, pricePackages, usesMonthly, timeRange, cpiAdjusted, packageSelections,
        showOrganic,
    ]);

    const varietyOptions = useMemo(() => getUnique(entries, 'variety'), [entries]);
    const optionsFor = (key) => ({
        terminal: subFilterOptions.terminal[key],
        shipping: subFilterOptions.shipping[key],
        retail: subFilterOptions.retail[key],
    });

    // ── Actions (stable references for prop passing) ──
    // keys: package keys for the card's price, or null for the default
    const setPackages = useCallback((type, keys) => {
        setPackageSelections(prev => ({ ...prev, [type]: keys && keys.length ? keys : null }));
    }, []);
    const setOrigin = useCallback((type, val) => {
        setSelectedOrigins(prev => ({ ...prev, [type]: val }));
    }, []);
    const setDistrict = useCallback((type, val) => {
        setSelectedDistricts(prev => ({ ...prev, [type]: val }));
    }, []);
    const setVariety = useCallback((type, val) => {
        setSelectedVarieties(prev => ({ ...prev, [type]: val }));
    }, []);

    return {
        // Data
        stats,
        loading,
        error,
        entries,
        marketNote,
        usesMonthly,

        // Sub-filter options & selections (package choices are in stats.markets)
        originOptions: optionsFor('origins'),
        selectedOrigins,
        districtOptions: optionsFor('districts'),
        selectedDistricts,
        marketVarietyOptions: optionsFor('varieties'),
        selectedVarieties,

        // Top-level filter options
        varietyOptions,
        hasOrganicData,
        hasConventionalData,
        showOrganic,       // what the cards show: organic (true) or conventional

        // Server date bounds (for custom date picker)
        serverDateBounds,

        // Actions
        actions: {
            setPackages,
            selectedOrigins,
            setOrigin,
            selectedDistricts,
            setDistrict,
            selectedVarieties,
            setVariety,
        },
    };
}
