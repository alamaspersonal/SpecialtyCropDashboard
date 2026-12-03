'use client';

/**
 * Dashboard Page — Core analytics view.
 * Displays: price waterfall, bar charts, AI insights, time-range selector,
 * cascading sub-filters, favorites toggle, and cost calculations.
 */

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Heart, Sparkles, Clock, BarChart3, GitCompare, Filter, TrendingUp } from 'lucide-react';
import { getDateRange, getPricesByDateRange } from '../../services/supabaseApi';
import { saveFavorite, removeFavorite, checkIsFavorite } from '../../services/favorites';
import PriceWaterfall from '../../components/PriceWaterfall/PriceWaterfall';
import PriceBarChart from '../../components/PriceBarChart/PriceBarChart';
import ComparisonContainer from '../../components/ComparisonContainer/ComparisonContainer';
import PriceOverTimeChart from '../../components/PriceOverTimeChart/PriceOverTimeChart';
import DashboardFilters from '../../components/DashboardFilters/DashboardFilters';
import ExportDropdown from '../../components/ExportDropdown/ExportDropdown';
import PageTransition from '../../components/PageTransition/PageTransition';
import { SkeletonChart, SkeletonText } from '../../components/LoadingSkeleton/LoadingSkeleton';

// Package weight lookup
const PACKAGE_WEIGHTS = {
    "25 lb cartons": { weight_lbs: 25, units: null },
    "50 lb cartons": { weight_lbs: 50, units: null },
    "40 lb cartons": { weight_lbs: 40, units: null },
    "10 lb cartons": { weight_lbs: 10, units: null },
    "20 lb cartons": { weight_lbs: 20, units: null },
    "55 lb sacks": { weight_lbs: 55, units: null },
    "1 1/9 bushel cartons": { weight_lbs: null, units: null },
    "1 lb containers": { weight_lbs: 1, units: null },
    "6 oz containers": { weight_lbs: 0.375, units: null },
    "12 1-pint containers with lids": { weight_lbs: null, units: 12 },
    "1 pint containers": { weight_lbs: null, units: 1 },
    "3 count filmbag": { weight_lbs: null, units: 3 },
    "6 ct trays filmwrapped": { weight_lbs: null, units: 6 },
    "each": { weight_lbs: null, units: 1 },
    "per each": { weight_lbs: null, units: 1 },
};

const TIME_RANGES = [
    { label: 'Last Day', days: 1 },
    { label: '7 Days', days: 7 },
    { label: '30 Days', days: 30 },
    { label: 'Custom', days: 'custom' },
];

function DashboardContent() {
    const router = useRouter();
    const searchParams = useSearchParams();

    const commodity = searchParams.get('commodity') || '';
    const category = searchParams.get('category') || '';
    const variety = searchParams.get('variety') || '';
    const district = searchParams.get('district') || '';

    // State
    const [priceData, setPriceData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [timeRange, setTimeRange] = useState(30);
    const [customDateRange, setCustomDateRange] = useState({ start: '', end: '' });
    const [isFavorite, setIsFavorite] = useState(false);

    // Sub-filter state per market type
    const [terminalPkg, setTerminalPkg] = useState('');
    const [shippingPkg, setShippingPkg] = useState('');
    const [retailPkg, setRetailPkg] = useState('');
    const [terminalOrg, setTerminalOrg] = useState('');
    const [shippingOrg, setShippingOrg] = useState('');
    const [retailOrg, setRetailOrg] = useState('');
    const [terminalDist, setTerminalDist] = useState('');
    const [shippingDist, setShippingDist] = useState('');
    const [retailDist, setRetailDist] = useState('');
    const [terminalVar, setTerminalVar] = useState('');
    const [shippingVar, setShippingVar] = useState('');
    const [retailVar, setRetailVar] = useState('');

    // Conventional and organic prices are shown apart, never averaged together.
    // Starts from the URL's organic=yes (set by the filters page).
    const organicParam = searchParams.get('organic') === 'yes';
    const [organicOnly, setOrganicOnly] = useState(organicParam);
    useEffect(() => { setOrganicOnly(organicParam); }, [organicParam]);

    // UI State
    // 'overview' (waterfall) | 'compare' (price bridge) | 'timeseries' (price over time)
    const [viewMode, setViewMode] = useState('overview');
    const [showFilters, setShowFilters] = useState(false);

    // Date bounds
    const [dateBounds, setDateBounds] = useState({ minDate: null, maxDate: null });

    // Fetch data
    const fetchData = useCallback(async () => {
        if (!commodity) return;

        // If 'custom' is selected but both dates aren't filled, don't fetch yet
        if (timeRange === 'custom') {
            if (!customDateRange.start || !customDateRange.end) {
                setLoading(false);
                return;
            }
        }

        setLoading(true);
        try {
            const bounds = await getDateRange({ commodity, category, variety });
            setDateBounds(bounds);

            let fetchStart, fetchEnd;

            if (timeRange === 'custom' && customDateRange.start && customDateRange.end) {
                fetchStart = customDateRange.start;
                fetchEnd = customDateRange.end;
                
                // Fetch directly with explicit bounds
                const data = await getPricesByDateRange(
                    { commodity, category, variety },
                    fetchStart,
                    fetchEnd
                );
                setPriceData(data || []);
            } else if (bounds.maxDate) {
                const endDate = new Date(bounds.maxDate);
                const startDate = new Date(endDate);
                startDate.setUTCDate(startDate.getUTCDate() - timeRange);

                fetchStart = startDate.toISOString().split('T')[0];
                fetchEnd = endDate.toISOString().split('T')[0];

                const data = await getPricesByDateRange(
                    { commodity, category, variety },
                    fetchStart,
                    fetchEnd
                );
                setPriceData(data || []);
            }
        } catch (e) {
            console.error('Error fetching data:', e);
        }
        setLoading(false);
    }, [commodity, category, variety, timeRange, customDateRange]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // Check favorite status
    useEffect(() => {
        if (commodity) {
            setIsFavorite(checkIsFavorite(commodity));
        }
    }, [commodity]);

    // Toggle favorite
    const toggleFavorite = () => {
        if (isFavorite) {
            removeFavorite(commodity);
            setIsFavorite(false);
        } else {
            saveFavorite({ commodity, category, variety });
            setIsFavorite(true);
        }
    };

    const hasOrganicData = useMemo(() => priceData.some(d => d.organic === 'yes'), [priceData]);
    const hasConventionalData = useMemo(() => priceData.some(d => d.organic !== 'yes'), [priceData]);
    // Organic when picked — or when it's all these reports have.
    const showOrganic = organicOnly || (hasOrganicData && !hasConventionalData);

    // Pure helper functions
    const getBaseData = useCallback((type) => {
        return priceData.filter(d => {
            const mt = (d.market_type || '').toLowerCase();
            return mt.includes(type) && (d.organic === 'yes') === showOrganic;
        });
    }, [priceData, showOrganic]);

    const getUnique = (arr, field) => [...new Set(arr.map(d => d[field]).filter(Boolean))].sort();

    const calcAvgPrice = (data) => {
        const validPrices = data
            .map(d => d.price_avg ?? ((d.low_price || 0) + (d.high_price || 0)) / 2)
            .filter(p => p > 0);
        if (validPrices.length === 0) return null;
        return validPrices.reduce((a, b) => a + b, 0) / validPrices.length;
    };

    // Average a precomputed per-row column (price_per_lb / price_per_unit) across
    // rows that have it. Each row's value is normalized by its own package, so this
    // yields a comparable $/lb (or $/unit) even when packages are mixed.
    const calcAvgField = (data, field) => {
        const vals = data
            .map(d => d[field])
            .filter(v => v != null && !isNaN(v) && v > 0);
        if (vals.length === 0) return null;
        return vals.reduce((a, b) => a + b, 0) / vals.length;
    };

    // A row's price and unit — the same rule as the monthly rollup and the
    // chart: $/lb when the package weight is known, else $/each, else $/package.
    const rowPrice = (r) => {
        const ok = (v) => v != null && !isNaN(v) && Number(v) > 0;
        if (ok(r.price_per_lb)) return { basis: 'lb', price: Number(r.price_per_lb) };
        if (ok(r.price_per_unit)) return { basis: 'unit', price: Number(r.price_per_unit) };
        const pkgPrice = r.price_avg ?? ((r.low_price || 0) + (r.high_price || 0)) / 2;
        if (ok(pkgPrice)) return { basis: 'pkg', price: Number(pkgPrice) };
        return null;
    };

    // Average price per package. Packages are never averaged together: small
    // packs cost far more per pound than bulk ones, so a blend mostly measured
    // which packages happened to be reported. Most-reported first.
    const packagePrices = (rows) => {
        const groups = new Map();
        for (const r of rows) {
            const p = rowPrice(r);
            if (!p) continue;
            const key = `${p.basis}:${r.package || ''}`;
            const g = groups.get(key) || { package: r.package || '', basis: p.basis, sum: 0, count: 0 };
            g.sum += p.price;
            g.count += 1;
            groups.set(key, g);
        }
        return [...groups.values()]
            .map(g => ({ ...g, avg: g.sum / g.count }))
            .sort((a, b) => b.count - a.count || (a.basis === 'lb' ? -1 : b.basis === 'lb' ? 1 : 0)
                || a.package.localeCompare(b.package));
    };

    const getDateRangeFromData = (data) => {
        if (!data || data.length === 0) return null;
        const dates = data.map(d => d.report_date).filter(Boolean).sort();
        return { start: dates[0], end: dates[dates.length - 1] };
    };

    // Prefer the weight_lbs / weight_kgs / units columns computed by the backend
    // pipeline (present on each row). Fall back to the legacy hardcoded map only
    // when the DB has no value for that package.
    const lookupWeight = (pkg, rows = null) => {
        const empty = { weight_lbs: null, weight_kgs: null, units: null };
        if (!pkg) return empty;
        if (rows && rows.length) {
            const match = rows.find(d => d.package === pkg &&
                (d.weight_lbs != null || d.weight_kgs != null || d.units != null));
            if (match) return {
                weight_lbs: match.weight_lbs ?? null,
                weight_kgs: match.weight_kgs ?? null,
                units: match.units ?? null,
            };
        }
        const fallback = PACKAGE_WEIGHTS[pkg.toLowerCase().trim()];
        return fallback ? { ...empty, ...fallback } : empty;
    };

    const getFilterState = (type) => {
        if (type === 'terminal') return { pkg: terminalPkg, org: terminalOrg, dist: terminalDist, vty: terminalVar };
        if (type === 'shipping') return { pkg: shippingPkg, org: shippingOrg, dist: shippingDist, vty: shippingVar };
        return { pkg: retailPkg, org: retailOrg, dist: retailDist, vty: retailVar };
    };

    const setFilterState = (type, key, val) => {
        if (type === 'terminal') {
            if (key === 'pkg') setTerminalPkg(val);
            if (key === 'org') setTerminalOrg(val);
            if (key === 'dist') setTerminalDist(val);
            if (key === 'vty') setTerminalVar(val);
        } else if (type === 'shipping') {
            if (key === 'pkg') setShippingPkg(val);
            if (key === 'org') setShippingOrg(val);
            if (key === 'dist') setShippingDist(val);
            if (key === 'vty') setShippingVar(val);
        } else {
            if (key === 'pkg') setRetailPkg(val);
            if (key === 'org') setRetailOrg(val);
            if (key === 'dist') setRetailDist(val);
            if (key === 'vty') setRetailVar(val);
        }
    };

    // Average the backend-normalized price for a set of rows. Prefers $/lb, then
    // $/unit, then the raw package price — same basis as the headline. Returns the
    // value + which unit it is so each node can label itself.
    const aggNormalizedPrice = (rows) => {
        const pick = (field) => rows.map(r => r[field]).filter(v => v != null && !isNaN(v) && v > 0);
        const lb = pick('price_per_lb');
        if (lb.length) return { value: lb.reduce((a, b) => a + b, 0) / lb.length, unit: 'lb' };
        const u = pick('price_per_unit');
        if (u.length) return { value: u.reduce((a, b) => a + b, 0) / u.length, unit: 'unit' };
        const pkg = rows
            .map(r => r.price_avg ?? ((r.low_price || 0) + (r.high_price || 0)) / 2)
            .filter(v => v > 0);
        if (pkg.length) return { value: pkg.reduce((a, b) => a + b, 0) / pkg.length, unit: 'pkg' };
        return null;
    };

    // Build a nested Package -> Origin -> District tree so each leaf is the price
    // for that specific slice (e.g. a package's price for one origin), not a
    // blended per-origin average. District level only appears where rows have it.
    const BREAKDOWN_LIMIT = 8;
    const groupByField = (rows, field) => {
        const groups = {};
        rows.forEach(r => {
            const key = r[field];
            if (!key) return;
            (groups[key] = groups[key] || []).push(r);
        });
        return groups;
    };
    const toNodes = (groups, childFn) => Object.entries(groups)
        .map(([name, rows]) => ({
            name,
            price: aggNormalizedPrice(rows),
            count: rows.length,
            children: childFn ? childFn(rows) : [],
        }))
        .filter(n => n.price)
        .sort((a, b) => b.count - a.count)
        .slice(0, BREAKDOWN_LIMIT);

    const buildBreakdownHierarchy = (data) => toNodes(
        groupByField(data, 'package'),
        (pkgRows) => toNodes(
            groupByField(pkgRows, 'origin'),
            (orgRows) => {
                const withDist = orgRows.filter(r => r.district);
                return withDist.length ? toNodes(groupByField(withDist, 'district')) : [];
            },
        ),
    );

    const computeMarketData = (base, pkg, org, dist, vty) => {
        // Apply only the listed selections — used so each field's option list reflects
        // the OTHER active sub-filters (cascading), and to build the final filtered set.
        const matches = (d, sel) =>
            (!sel.pkg || d.package === sel.pkg) &&
            (!sel.org || d.origin === sel.org) &&
            (!sel.dist || d.district === sel.dist) &&
            (!sel.vty || d.variety === sel.vty);

        const pkgOptions = getUnique(base.filter(d => matches(d, { org, dist, vty })), 'package');
        const orgOptions = getUnique(base.filter(d => matches(d, { pkg, dist, vty })), 'origin');
        const distOptions = getUnique(base.filter(d => matches(d, { pkg, org, vty })), 'district');
        const vtyOptions = getUnique(base.filter(d => matches(d, { pkg, org, dist })), 'variety');

        const filtered = base.filter(d => matches(d, { pkg, org, dist, vty }));

        const hierarchy = buildBreakdownHierarchy(base);

        // The headline is one real package: the picked one, else the
        // most-reported one in this range (the standard package).
        const groups = packagePrices(filtered);
        const lead = groups[0] || null;
        const headlinePkg = pkg || (lead ? lead.package : '');
        const headlineRows = (pkg || lead) ? filtered.filter(d => (d.package || '') === headlinePkg) : [];
        const sameUnit = lead ? groups.filter(g => g.basis === lead.basis) : [];
        const headline = {
            package: headlinePkg,
            isStandard: !pkg && groups.length > 1,
            count: lead ? lead.count : 0,
            pricedCount: groups.reduce((n, g) => n + g.count, 0),
            spread: !pkg && sameUnit.length >= 2
                ? { min: Math.min(...sameUnit.map(g => g.avg)), max: Math.max(...sameUnit.map(g => g.avg)), count: sameUnit.length, basis: lead.basis }
                : null,
        };
        const perLb = calcAvgField(headlineRows, 'price_per_lb');

        return {
            headline,
            packageData: { options: pkgOptions, selected: pkg },
            originData: { options: orgOptions, selected: org },
            districtData: { options: distOptions, selected: dist },
            varietyData: { options: vtyOptions, selected: vty },
            filtered,
            stats: calcAvgPrice(headlineRows),
            normalized: {
                pricePerLb: perLb,
                pricePerUnit: perLb == null ? calcAvgField(headlineRows, 'price_per_unit') : null,
            },
            weightData: lookupWeight(headlinePkg, headlineRows),
            dateRanges: getDateRangeFromData(filtered),
            reportCounts: filtered.length,
            breakdownData: { hierarchy },
        };
    };

    const terminalBase = useMemo(() => getBaseData('terminal'), [getBaseData]);
    const shippingBase = useMemo(() => getBaseData('shipping'), [getBaseData]);
    const retailBase = useMemo(() => getBaseData('retail'), [getBaseData]);

    const terminalMemo = useMemo(() => computeMarketData(terminalBase, terminalPkg, terminalOrg, terminalDist, terminalVar),
        [terminalBase, terminalPkg, terminalOrg, terminalDist, terminalVar]);

    const shippingMemo = useMemo(() => computeMarketData(shippingBase, shippingPkg, shippingOrg, shippingDist, shippingVar),
        [shippingBase, shippingPkg, shippingOrg, shippingDist, shippingVar]);

    const retailMemo = useMemo(() => computeMarketData(retailBase, retailPkg, retailOrg, retailDist, retailVar),
        [retailBase, retailPkg, retailOrg, retailDist, retailVar]);

    const stats = { terminal: terminalMemo.stats, shipping: shippingMemo.stats, retail: retailMemo.stats };
    const normalizedData = { terminal: terminalMemo.normalized, shipping: shippingMemo.normalized, retail: retailMemo.normalized };
    const packageData = { terminal: terminalMemo.packageData, shipping: shippingMemo.packageData, retail: retailMemo.packageData };
    const originData = { terminal: terminalMemo.originData, shipping: shippingMemo.originData, retail: retailMemo.originData };
    const districtData = { terminal: terminalMemo.districtData, shipping: shippingMemo.districtData, retail: retailMemo.districtData };
    const varietyData = { terminal: terminalMemo.varietyData, shipping: shippingMemo.varietyData, retail: retailMemo.varietyData };
    const weightData = { terminal: terminalMemo.weightData, shipping: shippingMemo.weightData, retail: retailMemo.weightData };
    const dateRanges = { terminal: terminalMemo.dateRanges, shipping: shippingMemo.dateRanges, retail: retailMemo.dateRanges };
    const reportCounts = { terminal: terminalMemo.reportCounts, shipping: shippingMemo.reportCounts, retail: retailMemo.reportCounts };
    const filteredDataByType = { terminal: terminalMemo.filtered, shipping: shippingMemo.filtered, retail: retailMemo.filtered };
    const headlineData = { terminal: terminalMemo.headline, shipping: shippingMemo.headline, retail: retailMemo.headline };
    const breakdownData = { terminal: terminalMemo.breakdownData, shipping: shippingMemo.breakdownData, retail: retailMemo.breakdownData };

    const updateFilter = (type, changedKey, newVal) => {
        const base = type === 'terminal' ? terminalBase : type === 'shipping' ? shippingBase : retailBase;
        const current = getFilterState(type);
        
        // Define the proposed fully new state assuming nothing was invalidated yet
        const proposed = { ...current, [changedKey]: newVal };

        // Test if the other filters are still valid under this *new* state dynamically
        const validateField = (field, key) => {
            if (!proposed[key]) return; // It's empty anyway, so it's valid
            const testBase = base.filter(d =>
                (key === 'pkg' || !proposed.pkg || d.package === proposed.pkg) &&
                (key === 'org' || !proposed.org || d.origin === proposed.org) &&
                (key === 'dist' || !proposed.dist || d.district === proposed.dist) &&
                (key === 'vty' || !proposed.vty || d.variety === proposed.vty)
            );
            // If the filtered dataset based on proposed state has no rows containing this specific prior choice, clear it
            const hasDataWithPriorSelection = testBase.some(d => d[field] === proposed[key]);
            if (!hasDataWithPriorSelection) {
                proposed[key] = ''; // Invalid choice under new constraints, reset it
            }
        };

        if (changedKey !== 'pkg') validateField('package', 'pkg');
        if (changedKey !== 'org') validateField('origin', 'org');
        if (changedKey !== 'dist') validateField('district', 'dist');
        if (changedKey !== 'vty') validateField('variety', 'vty');

        // Apply whatever the final valid state ended up being
        setFilterState(type, 'pkg', proposed.pkg);
        setFilterState(type, 'org', proposed.org);
        setFilterState(type, 'dist', proposed.dist);
        setFilterState(type, 'vty', proposed.vty);
    };

    const actions = {
        setPackage: (type, val) => updateFilter(type, 'pkg', val),
        setOrigin: (type, val) => updateFilter(type, 'org', val),
        setDistrict: (type, val) => updateFilter(type, 'dist', val),
        setVariety: (type, val) => updateFilter(type, 'vty', val),
    };

    if (!commodity) {
        return (
            <PageTransition>
                <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4">
                    <BarChart3 size={48} className="text-[var(--color-text-muted)]" />
                    <p className="text-[var(--color-text-secondary)]">No commodity selected.</p>
                    <button
                        className="rounded-xl bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-white transition-all hover:bg-[var(--color-accent-hover)] hover:shadow-md"
                        onClick={() => router.push('/filters')}
                    >
                        Go to Filters →
                    </button>
                </div>
            </PageTransition>
        );
    }

    return (
        <PageTransition>
            <div className="pb-12 pt-6">
                <div className="mx-auto max-w-[var(--max-content)] px-4 sm:px-6 lg:px-8">
                    {/* Dashboard Header */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4 }}
                        className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                        <div>
                            <button
                                onClick={() => router.back()}
                                className="mb-2 flex items-center gap-1.5 text-sm text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text-primary)]"
                            >
                                <ArrowLeft size={16} />
                                Back
                            </button>
                            <h1 className="text-2xl font-bold text-[var(--color-text-primary)] sm:text-3xl">{commodity}</h1>
                            {variety && <p className="mt-0.5 text-sm text-[var(--color-text-secondary)]">{variety}</p>}
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setShowFilters(!showFilters)}
                                className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition-all duration-200
                                    ${showFilters
                                        ? 'bg-[var(--color-surface-elevated)] text-[var(--color-text-primary)] border border-[var(--color-text-muted)]'
                                        : 'border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]'
                                    }`}
                            >
                                <Filter size={14} />
                                Filters
                            </button>
                            <button
                                onClick={() => setViewMode(viewMode === 'timeseries' ? 'overview' : 'timeseries')}
                                className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition-all duration-200
                                    ${viewMode === 'timeseries'
                                        ? 'bg-[var(--color-accent)] text-white shadow-md'
                                        : 'border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]'
                                    }`}
                            >
                                <TrendingUp size={14} />
                                Over Time
                            </button>
                            <button
                                onClick={() => setViewMode(viewMode === 'compare' ? 'overview' : 'compare')}
                                className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition-all duration-200
                                    ${viewMode === 'compare'
                                        ? 'bg-[var(--color-accent)] text-white shadow-md'
                                        : 'border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]'
                                    }`}
                            >
                                <GitCompare size={14} />
                                Compare
                            </button>
                            <ExportDropdown
                                combinedData={[...filteredDataByType.terminal, ...filteredDataByType.shipping, ...filteredDataByType.retail]}
                                terminalData={filteredDataByType.terminal}
                                shippingData={filteredDataByType.shipping}
                                retailData={filteredDataByType.retail}
                                commodityName={commodity}
                                filters={{
                                    terminal: { pkg: terminalPkg, org: terminalOrg, dist: terminalDist },
                                    shipping: { pkg: shippingPkg, org: shippingOrg, dist: shippingDist },
                                    retail: { pkg: retailPkg, org: retailOrg, dist: retailDist }
                                }}
                            />
                            <motion.button
                                onClick={toggleFavorite}
                                whileTap={{ scale: 0.9 }}
                                className={`flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-200
                                    ${isFavorite
                                        ? 'bg-red-50 text-red-500 shadow-sm [html[data-theme="dark"]_&]:bg-red-950/30'
                                        : 'border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-muted)] hover:text-red-400'
                                    }`}
                            >
                                <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />
                            </motion.button>
                        </div>
                    </motion.div>

                    {/* Dashboard Inline Filters */}
                    <DashboardFilters 
                        currentFilters={{ commodity, category, variety, district, organic: searchParams.get('organic') || '' }} 
                        isOpen={showFilters} 
                        onClose={() => setShowFilters(false)} 
                    />

                    {/* Conventional | Organic — never averaged together */}
                    {viewMode !== 'compare' && (
                        <div className="mb-4 flex gap-1 rounded-xl bg-[var(--color-surface-elevated)] p-1 w-fit">
                            {[
                                { label: 'Conventional', organic: false, enabled: hasConventionalData || viewMode === 'timeseries' },
                                { label: hasOrganicData || viewMode === 'timeseries' || loading ? 'Organic' : 'Organic (none)', organic: true, enabled: hasOrganicData || viewMode === 'timeseries' },
                            ].map(choice => {
                                const active = (viewMode === 'timeseries' ? organicOnly : showOrganic) === choice.organic;
                                return (
                                    <button
                                        key={choice.label}
                                        disabled={!choice.enabled || active}
                                        onClick={() => setOrganicOnly(choice.organic)}
                                        className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors
                                            ${active ? 'bg-[var(--color-surface)] text-[var(--color-text-primary)] shadow-sm'
                                                : choice.enabled ? 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                                                : 'text-[var(--color-text-muted)] opacity-50 cursor-not-allowed'}`}
                                    >
                                        {choice.label}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* Time Range Selector — drives the waterfall fetch only; the
                        price-over-time chart has its own range presets. */}
                    {viewMode === 'overview' && (
                    <motion.div
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: 0.05 }}
                        className="mb-6 flex flex-wrap items-center gap-3"
                    >
                        <Clock size={14} className="text-[var(--color-text-muted)]" />
                        <div className="flex gap-1 rounded-xl bg-[var(--color-surface-elevated)] p-1">
                            {TIME_RANGES.map(t => (
                                <button
                                    key={t.days}
                                    className={`relative rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200
                                        ${timeRange === t.days
                                            ? 'text-[var(--color-text-primary)]'
                                            : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                                        }`}
                                    onClick={() => setTimeRange(t.days)}
                                >
                                    {timeRange === t.days && (
                                        <motion.div
                                            layoutId="time-indicator"
                                            className="absolute inset-0 rounded-lg bg-[var(--color-surface)] shadow-sm"
                                            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                                        />
                                    )}
                                    <span className="relative z-10">{t.label}</span>
                                </button>
                            ))}
                        </div>
                        
                        {/* Custom Date Inputs */}
                        <AnimatePresence>
                            {timeRange === 'custom' && (
                                <motion.div
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, width: 0, overflow: 'hidden' }}
                                    className="flex items-center gap-2"
                                >
                                    <div className="flex items-center gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-sm shadow-sm transition-colors focus-within:border-[var(--color-accent)]">
                                        <input 
                                            type="date" 
                                            className="bg-transparent text-[var(--color-text-primary)] outline-none [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100"
                                            value={customDateRange.start}
                                            min={dateBounds.minDate ? new Date(dateBounds.minDate).toISOString().split('T')[0] : undefined}
                                            max={customDateRange.end || (dateBounds.maxDate ? new Date(dateBounds.maxDate).toISOString().split('T')[0] : undefined)}
                                            onChange={(e) => setCustomDateRange(prev => ({ ...prev, start: e.target.value }))}
                                        />
                                        <span className="text-[var(--color-text-muted)]">to</span>
                                        <input 
                                            type="date" 
                                            className="bg-transparent text-[var(--color-text-primary)] outline-none [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100"
                                            value={customDateRange.end}
                                            min={customDateRange.start || (dateBounds.minDate ? new Date(dateBounds.minDate).toISOString().split('T')[0] : undefined)}
                                            max={dateBounds.maxDate ? new Date(dateBounds.maxDate).toISOString().split('T')[0] : undefined}
                                            onChange={(e) => setCustomDateRange(prev => ({ ...prev, end: e.target.value }))}
                                        />
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                    )}

                    {/* The waterfall fetch doesn't feed the time-series chart, so don't
                        unmount it (and force a full history refetch) while that loads. */}
                    {loading && viewMode !== 'timeseries' ? (
                        <div className="space-y-6">
                            <SkeletonChart />
                        </div>
                    ) : (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.3, delay: 0.1 }}
                        >
                            {/* Main Content */}
                            <div className="space-y-6">
                                    <AnimatePresence mode="wait">
                                        {viewMode === 'compare' ? (
                                            <motion.section
                                                key="compare"
                                                initial={{ opacity: 0, x: -20 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                exit={{ opacity: 0, x: 20 }}
                                                transition={{ duration: 0.25 }}
                                                className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-card)]"
                                            >
                                                <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                    <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--color-text-primary)]">
                                                        <GitCompare size={16} className="text-[var(--color-accent)]" />
                                                        Price Bridge Comparison
                                                    </h2>
                                                    {dateBounds.minDate && (
                                                        <p className="text-xs text-[var(--color-text-muted)] bg-[var(--color-surface-elevated)] px-3 py-1.5 rounded-lg border border-[var(--color-border)] inline-flex items-center justify-center">
                                                            Data: {new Date(dateBounds.minDate).toLocaleDateString(undefined, { timeZone: 'UTC' })} — {new Date(dateBounds.maxDate).toLocaleDateString(undefined, { timeZone: 'UTC' })}
                                                            <span className="ml-1.5 font-semibold text-[var(--color-text-secondary)]">· {priceData.length} records</span>
                                                        </p>
                                                    )}
                                                </div>
                                                <ComparisonContainer
                                                    filters={{ commodity, category, variety }}
                                                    dateBounds={dateBounds}
                                                />
                                            </motion.section>
                                        ) : viewMode === 'timeseries' ? (
                                            <motion.section
                                                key="timeseries"
                                                initial={{ opacity: 0, x: -20 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                exit={{ opacity: 0, x: 20 }}
                                                transition={{ duration: 0.25 }}
                                                className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-card)]"
                                            >
                                                <div className="mb-4 flex items-center gap-2">
                                                    <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--color-text-primary)]">
                                                        <TrendingUp size={16} className="text-[var(--color-accent)]" />
                                                        Price Over Time
                                                    </h2>
                                                </div>
                                                <PriceOverTimeChart
                                                    filters={{ commodity, category, variety, district }}
                                                    organicOnly={organicOnly}
                                                />
                                            </motion.section>
                                        ) : (
                                            <motion.section
                                                key="overview"
                                                initial={{ opacity: 0, x: 20 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                exit={{ opacity: 0, x: -20 }}
                                                transition={{ duration: 0.25 }}
                                                className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-card)]"
                                            >
                                                <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                    <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--color-text-primary)]">
                                                        <BarChart3 size={16} className="text-[var(--color-accent)]" />
                                                        Price Overview
                                                    </h2>
                                                    {dateBounds.minDate && (
                                                        <p className="text-xs text-[var(--color-text-muted)] bg-[var(--color-surface-elevated)] px-3 py-1.5 rounded-lg border border-[var(--color-border)] inline-flex items-center justify-center">
                                                            Data: {new Date(dateBounds.minDate).toLocaleDateString(undefined, { timeZone: 'UTC' })} — {new Date(dateBounds.maxDate).toLocaleDateString(undefined, { timeZone: 'UTC' })}
                                                            <span className="ml-1.5 font-semibold text-[var(--color-text-secondary)]">· {priceData.length} records</span>
                                                        </p>
                                                    )}
                                                </div>
                                                <PriceWaterfall
                                                    stats={stats}
                                                    normalizedData={normalizedData}
                                                    packageData={packageData}
                                                    actions={actions}
                                                    weightData={weightData}
                                                    originData={originData}
                                                    districtData={districtData}
                                                    varietyData={varietyData}
                                                    dateRanges={dateRanges}
                                                    reportCounts={reportCounts}
                                                    breakdownData={breakdownData}
                                                    headlineData={headlineData}
                                                />
                                            </motion.section>
                                        )}
                                    </AnimatePresence>
                            </div>
                        </motion.div>
                    )}
                </div>
            </div>
        </PageTransition>
    );
}

export default function DashboardPage() {
    return (
        <Suspense fallback={
            <div className="flex items-center justify-center py-20">
                <div className="spinner" />
            </div>
        }>
            <DashboardContent />
        </Suspense>
    );
}
