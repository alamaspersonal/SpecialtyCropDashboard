import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { formatReportDate, localDateToKey } from '../shared/dates';
import { unitInfo } from '../shared/priceEntries';
import { averageNote } from '../shared/packageAverage';
import { CPI_DOLLARS_LABEL } from '../shared/cpiAdjust';
import PriceInfoModal from './PriceInfoModal';

const DropdownSelector = ({ label, options, selectedValue, onValueChange, isCardDark }) => {
    const { colors, isDark } = useTheme();
    const [modalVisible, setModalVisible] = useState(false);

    if (!options || options.length === 0) return null;

    const textColor = isCardDark ? 'black' : 'white';
    const bgColor = isCardDark ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.2)';

    // Truncate long names
    const displayValue = selectedValue?.length > 15
        ? selectedValue.substring(0, 13) + '...'
        : selectedValue || 'All';

    return (
        <>
            <TouchableOpacity
                style={[styles.selectorPill, { backgroundColor: bgColor }]}
                onPress={() => setModalVisible(true)}
            >
                <Text style={[styles.selectorText, { color: textColor }]} numberOfLines={1}>
                    {label}: {displayValue}
                </Text>
                <Text style={[styles.chevron, { color: textColor }]}>▼</Text>
            </TouchableOpacity>

            <Modal
                visible={modalVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setModalVisible(false)}
            >
                <TouchableOpacity
                    style={styles.modalOverlay}
                    // Not one accessibility element, so the options inside stay reachable
                    accessible={false}
                    activeOpacity={1}
                    onPress={() => setModalVisible(false)}
                >
                    <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
                        <Text style={[styles.modalTitle, { color: colors.text, borderBottomColor: colors.border }]}>Select {label}</Text>
                        <FlatList
                            data={['All', ...options]}
                            keyExtractor={(item) => item}
                            renderItem={({ item }) => (
                                <TouchableOpacity
                                    style={[
                                        styles.optionItem,
                                        { borderBottomColor: colors.border },
                                        (selectedValue === item || (item === 'All' && !selectedValue)) && { backgroundColor: isDark ? 'rgba(34, 197, 94, 0.2)' : '#f0fdf4' }
                                    ]}
                                    onPress={() => {
                                        onValueChange(item === 'All' ? '' : item);
                                        setModalVisible(false);
                                    }}
                                >
                                    <Text style={[
                                        styles.optionText,
                                        { color: colors.text },
                                        (selectedValue === item || (item === 'All' && !selectedValue)) && { color: colors.accent, fontWeight: '600' }
                                    ]}>
                                        {item}
                                    </Text>
                                    {(selectedValue === item || (item === 'All' && !selectedValue)) && (
                                        <Text style={[styles.checkmark, { color: colors.accent }]}>✓</Text>
                                    )}
                                </TouchableOpacity>
                            )}
                            style={styles.optionsList}
                        />
                        <TouchableOpacity
                            style={[styles.cancelButton, { borderTopColor: colors.border }]}
                            onPress={() => setModalVisible(false)}
                        >
                            <Text style={[styles.cancelText, { color: colors.textSecondary }]}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>
        </>
    );
};

const UNIT_TAG = { lb: '$/lb', unit: '$/each', pkg: '$/package' };

// Multi-select for the packages in a card's price. Changes apply on Done.
const PackagePicker = ({ choices, selectedKeys, isDefault, onChange, isCardDark }) => {
    const { colors, isDark } = useTheme();
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState([]);

    if (!choices || choices.length === 0) return null;

    const textColor = isCardDark ? 'black' : 'white';
    const bgColor = isCardDark ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.2)';
    const summary = isDefault
        ? 'Most-reported'
        : selectedKeys.length === 1
            ? (choices.find(c => c.key === selectedKeys[0])?.name || 'Not listed')
            : `${selectedKeys.length} selected`;
    const display = summary.length > 18 ? summary.substring(0, 16) + '...' : summary;

    const openPicker = () => { setDraft(selectedKeys); setOpen(true); };
    const toggle = (key) => setDraft(d => (d.includes(key) ? d.filter(k => k !== key) : [...d, key]));
    const highlight = isDark ? 'rgba(34, 197, 94, 0.2)' : '#f0fdf4';

    return (
        <>
            <TouchableOpacity style={[styles.selectorPill, { backgroundColor: bgColor }]} onPress={openPicker}>
                <Text style={[styles.selectorText, { color: textColor }]} numberOfLines={1}>
                    Packages: {display}
                </Text>
                <Text style={[styles.chevron, { color: textColor }]}>▼</Text>
            </TouchableOpacity>

            <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
                <TouchableOpacity style={styles.modalOverlay} accessible={false} activeOpacity={1} onPress={() => setOpen(false)}>
                    {/* A View (not a touchable, which would merge its contents into one
                        accessibility element) that keeps taps from closing the modal */}
                    <View onStartShouldSetResponder={() => true} style={[styles.modalContent, { backgroundColor: colors.surface }]}>
                        <Text style={[styles.modalTitle, { color: colors.text, borderBottomColor: colors.border }]}>
                            Packages in the price
                        </Text>
                        <Text style={[styles.pickerHint, { color: colors.textSecondary }]}>
                            Packages priced per lb are averaged together, and so are packages priced
                            each. Packages priced per package can't be averaged, so each one is shown
                            separately.
                        </Text>
                        <FlatList
                            data={choices}
                            keyExtractor={(item) => item.key}
                            style={styles.optionsList}
                            renderItem={({ item }) => {
                                const on = draft.includes(item.key);
                                return (
                                    <TouchableOpacity
                                        style={[styles.optionItem, { borderBottomColor: colors.border }, on && { backgroundColor: highlight }]}
                                        onPress={() => toggle(item.key)}
                                    >
                                        <View style={[styles.checkbox, { borderColor: on ? colors.accent : colors.border }, on && { backgroundColor: colors.accent }]}>
                                            {on && <Text style={styles.checkboxMark}>✓</Text>}
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.optionText, { color: colors.text }, on && { fontWeight: '600' }]}>
                                                {item.name || 'Package not listed'}
                                            </Text>
                                            <Text style={[styles.optionSub, { color: colors.textMuted }]}>
                                                {UNIT_TAG[item.basis]} · {item.count
                                                    ? `${item.count} report${item.count !== 1 ? 's' : ''} this period`
                                                    : 'no reports this period'}
                                            </Text>
                                        </View>
                                    </TouchableOpacity>
                                );
                            }}
                        />
                        <View style={[styles.pickerActions, { borderTopColor: colors.border }]}>
                            <TouchableOpacity onPress={() => { onChange(null); setOpen(false); }}>
                                <Text style={[styles.pickerAction, { color: colors.textSecondary }]}>Most-reported only</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => setDraft(choices.map(c => c.key))}>
                                <Text style={[styles.pickerAction, { color: colors.textSecondary }]}>Select all</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                disabled={!draft.length}
                                onPress={() => { onChange(draft); setOpen(false); }}
                            >
                                <Text style={[styles.pickerAction, { color: draft.length ? colors.accent : colors.textMuted, fontWeight: '700' }]}>
                                    Done
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </TouchableOpacity>
            </Modal>
        </>
    );
};

// What a price line covers: its one package, or how many it averages.
const lineName = (line) => (line.packages.length === 1
    ? (line.packages[0] || 'Package not listed')
    : `Average of ${line.packages.length} packages`);

// Change vs the prior period in the same unit, or null when there is nothing
// to compare (no prior price, or no change to the cent).
function priceChange(avg, priorAvg, isCardDark) {
    if (avg == null || priorAvg == null || !(priorAvg > 0)) return null;
    if (avg.toFixed(2) === priorAvg.toFixed(2)) return null;
    const percent = ((Math.abs(avg - priorAvg) / priorAvg) * 100).toFixed(0);
    if (percent === '0') return null;   // under half a percent: no "▲0%"
    const isUp = avg > priorAvg;
    return {
        arrow: isUp ? '▲' : '▼',
        percent,
        color: isUp ? (isCardDark ? '#065f46' : '#a7f3d0') : (isCardDark ? '#991b1b' : '#fecaca'),
    };
}

// Packages priced per each / per package listed under the headline price
// before collapsing into "+N more".
const MAX_OTHER_PRICES = 5;

// Cards whose latest report is older than this get a quiet note
const STALE_DAYS = 30;

// One package (or average) and its price in a card's lists.
const PriceRow = ({ name, avg, basis, change, count, textColor, subTextColor }) => (
    <View style={styles.otherPriceRow}>
        <Text style={[styles.otherPriceLabel, { color: subTextColor }]} numberOfLines={2}>
            {name}{count != null ? ` (${count})` : ''}
        </Text>
        <Text style={[styles.otherPriceValue, { color: textColor }]}>
            ${avg.toFixed(2)}{unitInfo(basis).suffix}
            {change && <Text style={{ color: change.color }}>{` ${change.arrow}${change.percent}%`}</Text>}
        </Text>
    </View>
);

const PriceBlock = ({
    label,
    bg,
    market,
    onPackagesChange,
    originOptions,
    selectedOrigin,
    onOriginChange,
    districtOptions,
    selectedDistrict,
    onDistrictChange,
    varietyOptions,
    selectedVariety,
    onVarietyChange,
    timeRange,
    cpiAdjusted,
    organic,
}) => {
    const [infoOpen, setInfoOpen] = useState(false);
    const isCardDark = bg === '#facc15' || bg === '#fdba74';
    const textColor = isCardDark ? 'black' : 'white';
    const subTextColor = isCardDark ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.8)';
    const dividerColor = isCardDark ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.2)';

    // lines[0] is the headline: the selected packages' price (by default the
    // standard, most-reported package). lines[1..] are selected packages that
    // can't be averaged with it (another unit, or priced per package).
    // `others` are the packages left out, each with its own price.
    const lines = market?.lines || [];
    const [headline, ...separate] = lines;
    const others = market?.others || [];
    const isDefault = market?.isDefault !== false;
    const spread = market?.spread;
    const pricedCount = market?.pricedCount || 0;
    const dateRange = market?.dateRange;
    const priorDateRange = market?.priorDateRange;
    const reportCount = market?.reportCount;
    const showChange = timeRange !== 'custom';
    const isAverage = headline && headline.components.length > 1;

    // Format date for display (in UTC — report dates are midnight-UTC days).
    // An edge from monthly data is only known to the month ("Oct 2026").
    const formatDate = (dateStr, isMonth = false) => (isMonth
        ? formatReportDate(dateStr, { month: 'short', year: 'numeric' })
        : formatReportDate(dateStr));

    // A market whose latest report is over 30 days old (off season, usually).
    // Not for a custom range, where old dates are the point.
    const isStale = (() => {
        if (timeRange === 'custom' || !dateRange?.end) return false;
        const ageDays = (Date.parse(localDateToKey(new Date())) - Date.parse(dateRange.end)) / 86400000;
        return ageDays > STALE_DAYS;
    })();

    const dateLabel = (() => {
        if (!dateRange) return null;
        const start = formatDate(dateRange.start, dateRange.startIsMonth);
        const end = formatDate(dateRange.end, dateRange.endIsMonth);
        return start === end ? start : `${start} – ${end}`;
    })();

    // The package(s) the headline price is for. Labelled, because some package
    // names read like units ("Each", "Per Lb").
    // An average says so next to its unit, and lists its packages below, so
    // only a single package gets a caption.
    const unitNote = averageNote(headline, others);
    const headlineCaption = headline && !isAverage
        ? `Package: ${lineName(headline)}`
        : null;
    // Why this package leads, when there are others to choose from
    const headlineNote = (() => {
        if (!headline || !isDefault || !others.length) return null;
        return market?.isStandard ? 'Most-reported package' : 'Most-reported package this period';
    })();

    const headlineChange = (() => {
        const change = showChange && headline ? priceChange(headline.compareAvg, headline.priorAvg, isCardDark) : null;
        if (!change) return null;
        const isPeriod = timeRange === '7day' || timeRange === '30day';
        const dateStr = (() => {
            if (!priorDateRange || !priorDateRange.end) return '';
            if (isPeriod && priorDateRange.start && priorDateRange.start !== priorDateRange.end) {
                return ` on ${formatDate(priorDateRange.start)} to ${formatDate(priorDateRange.end)}`;
            }
            return ` on ${formatDate(priorDateRange.end)}`;
        })();
        const observationWord = isPeriod ? 'observations' : 'observation';
        return { text: `${change.arrow} ${change.percent}% from last ${observationWord}${dateStr}`, color: change.color };
    })();

    return (
        <View style={styles.blockRow}>
            <View style={[styles.card, { backgroundColor: bg }]}>
                <Text style={[styles.blockLabel, { color: textColor }]}>
                    {label}
                </Text>
                <TouchableOpacity
                    style={styles.infoButton}
                    onPress={() => setInfoOpen(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityRole="button"
                    accessibilityLabel={`How the ${label} price is calculated`}
                >
                    <Ionicons name="information-circle-outline" size={20} color={subTextColor} />
                </TouchableOpacity>
                <PriceInfoModal
                    visible={infoOpen}
                    onClose={() => setInfoOpen(false)}
                    label={label}
                    market={market}
                    timeRange={timeRange}
                    cpiAdjusted={cpiAdjusted}
                    dateLabel={dateLabel}
                    priorLabel={priorDateRange?.end
                        ? (priorDateRange.start && priorDateRange.start !== priorDateRange.end
                            ? `${formatDate(priorDateRange.start)} – ${formatDate(priorDateRange.end)}`
                            : formatDate(priorDateRange.end))
                        : null}
                    filters={{
                        organic,
                        variety: selectedVariety || (varietyOptions?.length === 1 ? varietyOptions[0] : null),
                        origin: selectedOrigin,
                        district: selectedDistrict,
                    }}
                />
                {(selectedVariety || (!selectedVariety && varietyOptions?.length === 1)) ? (
                    <Text style={{ fontSize: 12, color: subTextColor, textAlign: 'center', marginTop: -4, marginBottom: 4 }}>
                        {selectedVariety || varietyOptions[0]}
                    </Text>
                ) : null}

                {/* Price Display */}
                <View style={styles.priceContainer}>
                    {headline ? (
                        <>
                            <Text style={[styles.priceSubLabel, { color: subTextColor }]}>
                                {unitInfo(headline.basis).title}{unitNote ? ` ${unitNote}` : ''}
                            </Text>
                            <Text style={[styles.blockPrice, { color: textColor }]}>
                                ${headline.avg.toFixed(2)}
                            </Text>
                            {cpiAdjusted && (
                                <Text style={{ fontSize: 11, color: subTextColor, textAlign: 'center', marginBottom: 2 }}>
                                    {CPI_DOLLARS_LABEL}
                                </Text>
                            )}
                            {headlineCaption && (
                                <Text style={[styles.priceCaption, { color: subTextColor }]} numberOfLines={2}>
                                    {headlineCaption}
                                </Text>
                            )}
                            {headlineNote && (
                                <Text style={{ fontSize: 10, color: subTextColor, textAlign: 'center', marginTop: 2, opacity: 0.8 }}>
                                    {headlineNote}
                                </Text>
                            )}
                        </>
                    ) : (
                        <Text style={[styles.noDataText, { color: subTextColor }]}>
                            {isDefault ? 'No Price Data' : 'No reports for these packages'}
                        </Text>
                    )}
                </View>

                {/* Timeline Differential Ticker */}
                {headlineChange && (
                    <Text style={{ fontSize: 11, fontWeight: '700', color: headlineChange.color, marginBottom: 4, textAlign: 'center' }}>
                        {headlineChange.text}
                    </Text>
                )}

                {/* Package price, for a package priced by weight */}
                {headline?.basis === 'lb' && headline.packageAvg != null && (
                    <Text style={[styles.pricePerUnit, { color: subTextColor }]}>
                        ${headline.packageAvg.toFixed(2)} per package
                    </Text>
                )}

                {/* The packages behind an average, each with its own price */}
                {isAverage && (
                    <View style={[styles.otherPrices, { borderTopColor: dividerColor }]}>
                        <Text style={[styles.otherPricesTitle, { color: subTextColor }]}>In this average</Text>
                        {headline.components.map(g => (
                            <PriceRow key={g.key} name={g.packages[0] || 'Package not listed'} avg={g.avg} basis={g.basis}
                                count={g.count} textColor={textColor} subTextColor={subTextColor} />
                        ))}
                    </View>
                )}

                {/* How far apart package prices are, in the headline's unit */}
                {spread && (
                    <Text style={[styles.pricePerUnit, { color: subTextColor }]}>
                        {spread.count} packages range ${spread.min.toFixed(2)}–${spread.max.toFixed(2)}{unitInfo(headline.basis).suffix}
                    </Text>
                )}

                {/* Selected packages that can't be averaged with the headline */}
                {separate.length > 0 && (
                    <View style={[styles.otherPrices, { borderTopColor: dividerColor }]}>
                        <Text style={[styles.otherPricesTitle, { color: subTextColor }]}>
                            Also selected · priced separately
                        </Text>
                        {separate.map(line => (
                            <PriceRow key={line.key} name={lineName(line)} avg={line.avg} basis={line.basis}
                                change={showChange ? priceChange(line.compareAvg, line.priorAvg, isCardDark) : null}
                                textColor={textColor} subTextColor={subTextColor} />
                        ))}
                    </View>
                )}

                {/* Packages left out of the price, each priced on its own */}
                {others.length > 0 && (
                    <View style={[styles.otherPrices, { borderTopColor: dividerColor }]}>
                        <Text style={[styles.otherPricesTitle, { color: subTextColor }]}>
                            {isDefault ? 'Other packages' : 'Not selected'}
                        </Text>
                        {others.slice(0, MAX_OTHER_PRICES).map(g => (
                            <PriceRow key={g.key} name={g.packages[0] || 'Package not listed'} avg={g.avg} basis={g.basis}
                                change={showChange ? priceChange(g.avg, g.priorAvg, isCardDark) : null}
                                textColor={textColor} subTextColor={subTextColor} />
                        ))}
                        {others.length > MAX_OTHER_PRICES && (
                            <Text style={[styles.otherPricesMore, { color: subTextColor }]}>
                                +{others.length - MAX_OTHER_PRICES} more · see Packages
                            </Text>
                        )}
                    </View>
                )}

                {/* Date Range & Report Count */}
                {(dateLabel || reportCount != null) && (
                    <View style={styles.metadataContainer}>
                        {dateLabel && (
                            <Text style={[styles.metadataText, { color: subTextColor }]}>
                                {dateLabel}
                            </Text>
                        )}
                        {isStale && (
                            <View style={styles.staleRow}>
                                <Ionicons name="alert-circle-outline" size={11} color={subTextColor} />
                                <Text style={[styles.staleText, { color: subTextColor }]}>
                                    Not reported in the last {STALE_DAYS} days
                                </Text>
                            </View>
                        )}
                        {headline && (
                            <Text style={[styles.metadataText, { color: subTextColor }]}>
                                {pricedCount > headline.count
                                    ? `${headline.count} of ${pricedCount} priced reports are ${isAverage ? 'in this average' : 'this package'}`
                                    : `Based on ${headline.count} report${headline.count !== 1 ? 's' : ''}`}
                            </Text>
                        )}
                    </View>
                )}

                {/* Packages in the price */}
                <PackagePicker
                    choices={market?.choices}
                    selectedKeys={market?.selectedKeys || []}
                    isDefault={isDefault}
                    onChange={onPackagesChange}
                    isCardDark={isCardDark}
                />

                {/* Origin Selector */}
                {originOptions && originOptions.length > 0 && (
                    <DropdownSelector
                        label="Origin"
                        options={originOptions}
                        selectedValue={selectedOrigin}
                        onValueChange={onOriginChange}
                        isCardDark={isCardDark}
                    />
                )}

                {/* District Selector */}
                {districtOptions && districtOptions.length > 0 && (
                    <DropdownSelector
                        label="District"
                        options={districtOptions}
                        selectedValue={selectedDistrict}
                        onValueChange={onDistrictChange}
                        isCardDark={isCardDark}
                    />
                )}

                {/* Variety Selector */}
                {varietyOptions && varietyOptions.length > 1 && (
                    <DropdownSelector
                        label="Variety"
                        options={varietyOptions}
                        selectedValue={selectedVariety}
                        onValueChange={onVarietyChange}
                        isCardDark={isCardDark}
                    />
                )}
            </View>
            <View style={styles.connector} />
        </View>
    );
};

const BLOCKS = [
    { type: 'retail', label: 'National Retail', bg: '#d946ef' },
    { type: 'terminal', label: 'Terminal Market', bg: '#0ea5e9' },
    { type: 'shipping', label: 'Shipping Point', bg: '#fdba74' },
];

export default function PriceWaterfallMobile({ stats, actions, originData, districtData, varietyData, cpiAdjusted }) {
    if (!stats) return null;

    return (
        <View style={styles.container}>
            <View style={styles.timelineLine} />

            {BLOCKS.map(({ type, label, bg }) => (
                <PriceBlock
                    key={type}
                    label={label}
                    bg={bg}
                    market={stats.markets?.[type]}
                    onPackagesChange={(keys) => actions?.setPackages(type, keys)}
                    originOptions={originData?.[type]}
                    selectedOrigin={actions?.selectedOrigins?.[type]}
                    onOriginChange={(v) => actions?.setOrigin(type, v)}
                    districtOptions={districtData?.[type]}
                    selectedDistrict={actions?.selectedDistricts?.[type]}
                    onDistrictChange={(v) => actions?.setDistrict(type, v)}
                    varietyOptions={varietyData?.[type]}
                    selectedVariety={actions?.selectedVarieties?.[type]}
                    onVarietyChange={(v) => actions?.setVariety(type, v)}
                    timeRange={stats.timeRange}
                    cpiAdjusted={cpiAdjusted}
                    organic={stats.organic}
                />
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        paddingVertical: 10,
        alignItems: 'center',
        position: 'relative'
    },
    timelineLine: {
        position: 'absolute',
        width: 4,
        height: '100%',
        backgroundColor: '#cbd5e1',
        left: '50%',
        zIndex: -1
    },
    blockRow: {
        width: '100%',
        alignItems: 'center',
        marginBottom: 12,
    },
    infoButton: {
        position: 'absolute',
        top: 10,
        right: 10,
        zIndex: 1,
    },
    card: {
        width: '75%',
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderRadius: 12,
        elevation: 4,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.15,
        shadowRadius: 6,
        alignItems: 'center'
    },
    blockLabel: {
        fontWeight: '600',
        marginBottom: 8,
        fontSize: 11,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        opacity: 0.9
    },
    priceContainer: {
        alignItems: 'center',
        marginBottom: 4,
    },
    priceSubLabel: {
        fontSize: 10,
        fontWeight: '500',
        marginBottom: 2,
    },
    blockPrice: {
        fontSize: 24,
        fontWeight: 'bold',
    },
    pricePerUnit: {
        fontSize: 12,
        fontWeight: '500',
        marginTop: 4,
        marginBottom: 4,
        textAlign: 'center',
    },
    priceCaption: {
        fontSize: 10,
        fontWeight: '500',
        marginTop: 2,
        textAlign: 'center',
    },
    otherPrices: {
        width: '100%',
        borderTopWidth: 1,
        paddingTop: 6,
        marginBottom: 6,
    },
    otherPricesTitle: {
        fontSize: 9,
        fontWeight: '600',
        textTransform: 'uppercase',
        letterSpacing: 0.4,
        textAlign: 'center',
        marginBottom: 4,
    },
    otherPriceRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 2,
    },
    otherPriceLabel: {
        flex: 1,
        fontSize: 11,
    },
    otherPriceValue: {
        fontSize: 12,
        fontWeight: '700',
    },
    otherPricesMore: {
        fontSize: 10,
        textAlign: 'center',
        marginTop: 2,
        fontStyle: 'italic',
    },
    metadataContainer: {
        alignItems: 'center',
        marginBottom: 6,
        paddingTop: 4,
        borderTopWidth: 1,
        borderTopColor: 'rgba(255,255,255,0.2)',
        width: '100%',
    },
    metadataText: {
        fontSize: 10,
        fontWeight: '400',
        textAlign: 'center',
        marginTop: 2,
    },
    staleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        marginTop: 2,
        opacity: 0.75,
    },
    staleText: {
        fontSize: 10,
        fontStyle: 'italic',
    },
    noDataText: {
        fontSize: 16,
        fontWeight: '600',
        fontStyle: 'italic',
        paddingVertical: 8,
    },
    connector: {
        width: 2,
        height: 8,
        backgroundColor: '#cbd5e1',
    },

    // Dropdown Selector Pill
    selectorPill: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 16,
        marginTop: 6,
        gap: 4,
    },
    selectorText: {
        fontSize: 11,
        fontWeight: '500',
    },
    chevron: {
        fontSize: 8,
        marginLeft: 4,
    },

    // Modal Styles
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    modalContent: {
        backgroundColor: 'white',
        borderRadius: 16,
        width: '100%',
        maxHeight: '70%',
        padding: 0,
        overflow: 'hidden',
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        textAlign: 'center',
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#e5e7eb',
        color: '#1f2937',
    },
    optionsList: {
        maxHeight: 300,
    },
    optionItem: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 14,
        paddingHorizontal: 20,
        borderBottomWidth: 1,
        borderBottomColor: '#f3f4f6',
    },
    optionItemSelected: {
        backgroundColor: '#f0fdf4',
    },
    optionText: {
        fontSize: 15,
        color: '#374151',
        flex: 1,
    },
    optionTextSelected: {
        color: '#059669',
        fontWeight: '600',
    },
    optionSub: {
        fontSize: 12,
        marginTop: 2,
    },
    checkbox: {
        width: 20,
        height: 20,
        borderRadius: 5,
        borderWidth: 2,
        marginRight: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    checkboxMark: {
        color: '#0f172a',
        fontSize: 12,
        fontWeight: '900',
    },
    pickerHint: {
        fontSize: 12,
        lineHeight: 17,
        paddingHorizontal: 20,
        paddingVertical: 10,
    },
    pickerActions: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 14,
        borderTopWidth: 1,
    },
    pickerAction: {
        fontSize: 15,
        fontWeight: '500',
    },
    checkmark: {
        fontSize: 16,
        color: '#059669',
        fontWeight: 'bold',
    },
    cancelButton: {
        paddingVertical: 16,
        borderTopWidth: 1,
        borderTopColor: '#e5e7eb',
        alignItems: 'center',
    },
    cancelText: {
        fontSize: 16,
        color: '#6b7280',
        fontWeight: '500',
    },

});
