'use client';

import { useState, useRef, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { ChevronRight, ChevronDown, Check, Info } from 'lucide-react';
import FilterDropdown from '../FilterDropdown/FilterDropdown';
import { averageNote } from '../../shared/packageAverage';
import PriceInfoDialog from './PriceInfoDialog';

const fmtNodePrice = (price) => {
    if (!price) return '—';
    const v = Number(price.value).toFixed(2);
    return price.unit === 'pkg' ? `$${v}` : `$${v}/${price.unit === 'unit' ? 'each' : price.unit}`;
};

// One row in the Package -> Origin -> District tree. Recurses into children;
// packages start expanded (so per-origin prices are visible), deeper levels
// (districts) start collapsed.
function BreakdownNode({ node, depth }) {
    const hasChildren = node.children && node.children.length > 0;
    const [open, setOpen] = useState(depth === 0);

    return (
        <div>
            <div
                className={`flex items-center justify-between gap-2 py-1 ${hasChildren ? 'cursor-pointer' : ''}`}
                style={{ paddingLeft: depth * 14 }}
                onClick={hasChildren ? () => setOpen(o => !o) : undefined}
            >
                <span className="flex min-w-0 flex-1 items-center gap-1">
                    {hasChildren ? (
                        <ChevronRight
                            size={12}
                            className={`shrink-0 text-[var(--color-text-muted)] transition-transform duration-150 ${open ? 'rotate-90' : ''}`}
                        />
                    ) : (
                        <span className="inline-block w-3 shrink-0" />
                    )}
                    <span
                        className={`truncate ${depth === 0 ? 'text-xs font-medium text-[var(--color-text-primary)]' : 'text-xs text-[var(--color-text-secondary)]'}`}
                        title={node.name}
                    >
                        {node.name}
                    </span>
                </span>
                <span className="whitespace-nowrap text-xs font-semibold text-[var(--color-text-primary)]">
                    {fmtNodePrice(node.price)}
                </span>
                <span className="w-8 whitespace-nowrap text-right text-xs text-[var(--color-text-muted)]">
                    {node.count}
                </span>
            </div>
            {hasChildren && open && node.children.map(child => (
                <BreakdownNode key={child.name} node={child} depth={depth + 1} />
            ))}
        </div>
    );
}

function BreakdownTree({ hierarchy }) {
    if (!hierarchy || hierarchy.length === 0) return null;
    return (
        <div className="pt-2 border-t border-[var(--color-border)]">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                Package → Origin → District
            </p>
            <div>
                {hierarchy.map(node => (
                    <BreakdownNode key={node.name} node={node} depth={0} />
                ))}
            </div>
        </div>
    );
}

const UNIT_SUFFIX = { lb: '/lb', unit: '/each', pkg: '/package' };
const UNIT_TITLE = { lb: 'Price / lb', unit: 'Price / each', pkg: 'Price / package' };
const UNIT_TAG = { lb: '$/lb', unit: '$/each', pkg: '$/package' };

const money = (v) => `$${Number(v).toFixed(2)}`;
const pkgName = (name) => name || 'Package not listed';
// What a price line covers: its one package, or how many it averages.
const lineName = (line) => (line.packages.length === 1
    ? pkgName(line.packages[0])
    : `Average of ${line.packages.length} packages`);

// Checkbox list of the packages in a card's price. Changes apply as you click.
function PackagePicker({ choices, selectedKeys, isDefault, onChange, color }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, []);

    if (!choices || choices.length === 0) return null;

    const summary = isDefault
        ? 'Most-reported package'
        : selectedKeys.length === 1
            ? pkgName(choices.find(c => c.key === selectedKeys[0])?.name)
            : `${selectedKeys.length} packages selected`;
    const toggle = (key) => {
        const next = selectedKeys.includes(key) ? selectedKeys.filter(k => k !== key) : [...selectedKeys, key];
        if (next.length) onChange(next);   // at least one package stays in the price
    };

    return (
        <div ref={ref} className="relative sm:col-span-2 lg:col-span-1 xl:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                Packages in the price
            </label>
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                className={`flex w-full items-center justify-between rounded-xl border bg-[var(--color-surface)] px-4 py-3 text-left text-sm transition-all duration-200
                    ${open ? 'border-[var(--color-accent)] shadow-[var(--shadow-card-hover)]' : 'border-[var(--color-border)] hover:border-[var(--color-text-muted)] shadow-[var(--shadow-card)]'}`}
            >
                <span className="truncate font-medium text-[var(--color-text-primary)]">{summary}</span>
                <ChevronDown size={16} className={`shrink-0 text-[var(--color-text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-dropdown)]">
                    <p className="border-b border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text-muted)]">
                        Packages priced per lb are averaged together, and so are packages priced each.
                        Packages priced per package can&apos;t be averaged, so each is shown separately.
                    </p>
                    <div className="max-h-64 overflow-y-auto py-1">
                        {choices.map(c => {
                            const on = selectedKeys.includes(c.key);
                            return (
                                <button
                                    key={c.key}
                                    type="button"
                                    onClick={() => toggle(c.key)}
                                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-[var(--color-surface-elevated)]"
                                >
                                    <span
                                        className="flex h-4 w-4 shrink-0 items-center justify-center rounded border"
                                        style={{ borderColor: on ? color : 'var(--color-border)', backgroundColor: on ? color : 'transparent' }}
                                    >
                                        {on && <Check size={12} className="text-white" strokeWidth={3} />}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className={`block truncate text-sm ${on ? 'font-medium text-[var(--color-text-primary)]' : 'text-[var(--color-text-secondary)]'}`}>
                                            {pkgName(c.name)}
                                        </span>
                                        <span className="block text-xs text-[var(--color-text-muted)]">
                                            {UNIT_TAG[c.basis]} · {c.count} report{c.count !== 1 ? 's' : ''}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <div className="flex justify-between border-t border-[var(--color-border)] px-3 py-2 text-xs font-medium">
                        <button type="button" className="text-[var(--color-text-secondary)] hover:text-[var(--color-accent)]"
                            onClick={() => { onChange(null); setOpen(false); }}>
                            Most-reported only
                        </button>
                        <button type="button" className="text-[var(--color-text-secondary)] hover:text-[var(--color-accent)]"
                            onClick={() => onChange(choices.map(c => c.key))}>
                            Select all
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

// A titled list of packages (or averages) with their own prices.
function PriceList({ title, items }) {
    if (!items.length) return null;
    return (
        <div className="border-t border-[var(--color-border)] pt-2">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">{title}</p>
            {items.map(it => (
                <div key={it.key} className="flex items-center justify-between gap-2 py-0.5">
                    <span className="truncate text-xs text-[var(--color-text-secondary)]" title={it.name}>
                        {it.name}{it.count != null && <span className="text-[var(--color-text-muted)]"> ({it.count})</span>}
                    </span>
                    <span className="whitespace-nowrap text-xs font-semibold text-[var(--color-text-primary)]">
                        {money(it.avg)}{UNIT_SUFFIX[it.basis]}
                    </span>
                </div>
            ))}
        </div>
    );
}

function PriceBlock({
    label,
    card,
    bg,
    zIndex,
    varietyOptions,
    selectedVariety,
    onVarietyChange,
    onPackagesChange,
    originOptions,
    selectedOrigin,
    onOriginChange,
    districtOptions,
    selectedDistrict,
    onDistrictChange,
    dateRange,
    reportCount,
    hierarchy,
    organic,
}) {
    const [infoOpen, setInfoOpen] = useState(false);
    // Report dates are calendar days stored at midnight UTC — format in UTC, or
    // US time zones show the previous day.
    const formatDate = (dateStr) => {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        if (isNaN(d)) return dateStr;
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    };

    // lines[0] is the headline: the selected packages' price (by default the
    // most-reported package). lines[1..] are selected packages that can't be
    // averaged with it; `others` are the packages left out.
    const lines = card?.lines || [];
    const [headline, ...separate] = lines;
    const others = card?.others || [];
    const isDefault = card?.isDefault !== false;
    const isAverage = headline && headline.components.length > 1;
    const pricedCount = card?.pricedCount || 0;

    return (
        <div
            className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-card-hover)] relative"
            style={{ zIndex }}
        >
            {/* Colored Header */}
            <div className="flex items-center justify-between rounded-t-[calc(1rem-1px)] px-4 py-2.5" style={{ backgroundColor: bg }}>
                <span className="text-sm font-semibold text-white">{label}</span>
                <button
                    type="button"
                    onClick={() => setInfoOpen(true)}
                    className="rounded-full p-0.5 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
                    aria-label={`How the ${label} price is calculated`}
                    title="How this price is calculated"
                >
                    <Info size={16} />
                </button>
            </div>
            <PriceInfoDialog
                open={infoOpen}
                onClose={() => setInfoOpen(false)}
                label={label}
                card={card}
                reportCount={reportCount}
                dateLabel={dateRange ? `${formatDate(dateRange.start)} – ${formatDate(dateRange.end)}` : null}
                filters={{
                    organic,
                    variety: selectedVariety || (varietyOptions?.length === 1 ? varietyOptions[0] : null),
                    origin: selectedOrigin,
                    district: selectedDistrict,
                }}
            />

            <div className="p-4 space-y-3">
                <div>
                    {headline ? (
                        <>
                            <p className="text-xs text-[var(--color-text-muted)] mb-0.5">
                                {UNIT_TITLE[headline.basis]}
                                {isAverage && <span> {averageNote(headline, others)}</span>}
                            </p>
                            <span className="text-2xl font-bold text-[var(--color-text-primary)]">
                                {money(headline.avg)}
                                {headline.basis !== 'pkg' && (
                                    <span className="text-sm font-semibold text-[var(--color-text-muted)]">{UNIT_SUFFIX[headline.basis]}</span>
                                )}
                            </span>
                            {headline.basis === 'lb' && headline.packageAvg != null && (
                                <p className="text-xs text-[var(--color-text-muted)] mt-1">{money(headline.packageAvg)} per package</p>
                            )}
                            {/* An average says so next to its unit and lists its packages below */}
                            {!isAverage && (
                                <p className="text-xs font-medium text-[var(--color-text-secondary)] mt-1">
                                    {/* Labelled: some package names read like units ("Each", "Per Lb") */}
                                    {`Package: ${lineName(headline)}`}
                                    {isDefault && others.length > 0 && (
                                        <span className="font-normal text-[var(--color-text-muted)]"> · most-reported package</span>
                                    )}
                                </p>
                            )}
                            {card?.spread && (
                                <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                                    {card.spread.count} packages range {money(card.spread.min)}–{money(card.spread.max)}{UNIT_SUFFIX[headline.basis]}
                                </p>
                            )}
                        </>
                    ) : (
                        <p className="text-sm italic text-[var(--color-text-muted)]">No price data</p>
                    )}
                </div>

                {isAverage && (
                    <PriceList
                        title="In this average"
                        items={headline.components.map(g => ({ key: g.key, name: pkgName(g.packages[0]), avg: g.avg, basis: g.basis, count: g.count }))}
                    />
                )}
                <PriceList
                    title="Also selected · priced separately"
                    items={separate.map(l => ({ key: l.key, name: lineName(l), avg: l.avg, basis: l.basis }))}
                />
                <PriceList
                    title={isDefault ? 'Other packages' : 'Not selected'}
                    items={others.map(g => ({ key: g.key, name: pkgName(g.packages[0]), avg: g.avg, basis: g.basis }))}
                />

                {/* Date Range */}
                {dateRange && (
                    <p className="text-xs text-[var(--color-text-muted)]">
                        {formatDate(dateRange.start)} — {formatDate(dateRange.end)}
                        {reportCount > 0 && headline && (
                            <span className="ml-1 font-medium text-[var(--color-text-secondary)]">
                                · {pricedCount > headline.count
                                    ? `${headline.count} of ${pricedCount} priced reports are ${isAverage ? 'in this average' : 'this package'}`
                                    : `${headline.count} reports`}
                            </span>
                        )}
                    </p>
                )}

                {/* Sub-Filters */}
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    <PackagePicker
                        choices={card?.choices}
                        selectedKeys={card?.selectedKeys || []}
                        isDefault={isDefault}
                        onChange={onPackagesChange}
                        color={bg}
                    />
                    {/* Variety only appears when this market spans more than one. */}
                    {varietyOptions && varietyOptions.length > 1 && (
                        <FilterDropdown autoSelectSole={false} label="Variety" options={varietyOptions} value={selectedVariety} onChange={onVarietyChange} color={bg} />
                    )}
                    {originOptions && originOptions.length > 0 && (
                        <FilterDropdown autoSelectSole={false} label="Origin" options={originOptions} value={selectedOrigin} onChange={onOriginChange} color={bg} />
                    )}
                    {districtOptions && districtOptions.length > 0 && (
                        <FilterDropdown autoSelectSole={false} label="District" options={districtOptions} value={selectedDistrict} onChange={onDistrictChange} color={bg} />
                    )}
                </div>

                {/* Nested price breakdown: package -> origin -> district */}
                <BreakdownTree hierarchy={hierarchy} />
            </div>
        </div>
    );
}

export default function PriceWaterfall({
    cardData,
    actions,
    originData,
    districtData,
    varietyData,
    dateRanges,
    reportCounts,
    breakdownData,
    organic = false,
}) {
    // Order: Shipping first (left-most card / bottom bar), then Terminal, then Retail.
    const blocks = [
        { key: 'shipping', label: 'Shipping Point', bg: 'var(--color-shipping)' },
        { key: 'terminal', label: 'Terminal Market', bg: 'var(--color-terminal)' },
        { key: 'retail', label: 'National Retail', bg: 'var(--color-retail)' },
    ];

    // Each bar is its card's headline price, labelled with its unit so a $/lb
    // bar is never silently compared against a $/each or $/package one.
    const normPrimary = (key) => {
        const line = cardData?.[key]?.lines?.[0];
        return line ? { value: line.avg, unit: { lb: 'lb', unit: 'each', pkg: 'pkg' }[line.basis] } : null;
    };

    // Horizontal bars render the first row at the TOP, so reverse the block order
    // for the chart: Retail on top, Terminal in the middle, Shipping at the bottom.
    const chartData = [...blocks]
        .reverse()
        .map((b) => ({ block: b, norm: normPrimary(b.key) }))
        .filter((d) => d.norm != null)
        .map((d) => ({
            name: `${d.block.label} ($/${d.norm.unit})`,
            price: d.norm.value,
            unit: d.norm.unit,
            fill: d.block.bg,
        }));

    return (
        <div className="space-y-6">
            {/* Summary Bar Chart */}
            {chartData.length > 0 && (
                <div>
                    <h3 className="mb-3 text-sm font-semibold text-[var(--color-text-secondary)]">Price Comparison (each card&apos;s headline price)</h3>
                    <div className="rounded-xl bg-[var(--color-surface-elevated)] p-4">
                        <ResponsiveContainer width="100%" height={200}>
                            <BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 30 }}>
                                <XAxis
                                    type="number"
                                    tickFormatter={(v) => `$${v.toFixed(2)}`}
                                    tick={{ fill: 'var(--chart-axis-text)', fontSize: 12 }}
                                    axisLine={{ stroke: 'var(--chart-grid-line)' }}
                                    tickLine={{ stroke: 'var(--chart-grid-line)' }}
                                />
                                <YAxis
                                    type="category"
                                    dataKey="name"
                                    width={150}
                                    tick={{ fill: 'var(--chart-axis-text)', fontSize: 12 }}
                                    axisLine={{ stroke: 'var(--chart-grid-line)' }}
                                    tickLine={{ stroke: 'var(--chart-grid-line)' }}
                                />
                                <Tooltip
                                    formatter={(value, _n, item) => [`$${value.toFixed(2)} / ${item?.payload?.unit ?? 'pkg'}`, 'Price']}
                                    contentStyle={{
                                        background: 'var(--color-surface)',
                                        border: '1px solid var(--color-border)',
                                        borderRadius: '12px',
                                        fontSize: '13px',
                                        boxShadow: 'var(--shadow-dropdown)',
                                    }}
                                    // Bars are coloured per-Cell, so recharts has no series colour for the
                                    // item and falls back to black — unreadable on the dark-mode surface.
                                    labelStyle={{ color: 'var(--color-text-primary)', fontWeight: 600 }}
                                    itemStyle={{ color: 'var(--color-text-primary)' }}
                                />
                                <Bar dataKey="price" radius={[0, 6, 6, 0]} barSize={32}>
                                    {chartData.map((entry, index) => (
                                        <Cell key={index} fill={entry.fill} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            )}

            {/* Price Blocks */}
            <div className="grid gap-4 md:grid-cols-3">
                {blocks.map((b, idx) => (
                    <PriceBlock
                        key={b.key}
                        label={b.label}
                        card={cardData?.[b.key]}
                        bg={b.bg}
                        zIndex={20 - idx}
                        varietyOptions={varietyData?.[b.key]?.options}
                        selectedVariety={varietyData?.[b.key]?.selected}
                        onVarietyChange={(val) => actions?.setVariety?.(b.key, val)}
                        onPackagesChange={(keys) => actions?.setPackages?.(b.key, keys)}
                        originOptions={originData?.[b.key]?.options}
                        selectedOrigin={originData?.[b.key]?.selected}
                        onOriginChange={(val) => actions?.setOrigin?.(b.key, val)}
                        districtOptions={districtData?.[b.key]?.options}
                        selectedDistrict={districtData?.[b.key]?.selected}
                        onDistrictChange={(val) => actions?.setDistrict?.(b.key, val)}
                        dateRange={dateRanges?.[b.key]}
                        reportCount={reportCounts?.[b.key]}
                        hierarchy={breakdownData?.[b.key]?.hierarchy}
                        organic={organic}
                    />
                ))}
            </div>
        </div>
    );
}
