import React from 'react';
import { View, Text, StyleSheet, Modal, ScrollView, TouchableOpacity, Pressable } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { unitInfo } from '../shared/priceEntries';
import { CPI_BASE_LABEL } from '../shared/cpiAdjust';
import { REPORT_PRICE_TEXT, averageSteps, basisText, cpiSteps, money, separateText } from '../shared/priceExplanation';

/**
 * "How this price is calculated" for one waterfall card: which reports went
 * in, what each report's price is, how they were averaged (package by
 * package, with the sum), the CPI multipliers when inflation-adjusted, and
 * what the % change compares.
 */
export default function PriceInfoModal({
    visible, onClose, label, market, timeRange, cpiAdjusted, filters, dateLabel, priorLabel,
}) {
    const { colors } = useTheme();
    const lines = market?.lines || [];
    const [headline, ...separate] = lines;
    const explain = market?.explain || {};
    const steps = averageSteps(headline);
    const cpi = cpiAdjusted && headline && explain.cpi
        ? cpiSteps(explain.cpi.months, explain.cpi.nominalAvg, headline.avg, headline.basis)
        : null;
    const pricedCount = market?.pricedCount || 0;
    const unpriced = Math.max(0, (market?.reportCount || 0) - pricedCount);
    const showChange = timeRange !== 'custom' && headline?.priorAvg != null;

    const Section = ({ title, children }) => (
        <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{title}</Text>
            {children}
        </View>
    );
    const Body = ({ children, muted }) => (
        <Text style={[styles.body, { color: muted ? colors.textSecondary : colors.text }]}>{children}</Text>
    );

    const filterText = [
        filters?.organic ? 'Organic' : 'Conventional',
        filters?.variety ? `Variety: ${filters.variety}` : 'All varieties',
        filters?.origin ? `Origin: ${filters.origin}` : null,
        filters?.district ? `District: ${filters.district}` : null,
    ].filter(Boolean).join(' · ');

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={styles.overlay}>
                {/* Backdrop as a sibling, not a wrapper, so it can't take the
                    panel's scroll touches */}
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
                <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
                    <View style={[styles.header, { borderBottomColor: colors.border }]}>
                        <Text style={[styles.title, { color: colors.text }]}>How this price is calculated</Text>
                        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                            {label}{headline ? ` · ${money(headline.avg, headline.basis)}` : ''}
                        </Text>
                    </View>

                    <ScrollView style={styles.scroll} contentContainerStyle={{ padding: 16, paddingBottom: 8 }}>
                        {!headline ? (
                            <Body muted>No priced reports for this selection.</Body>
                        ) : (
                            <>
                                <Section title="The data">
                                    <Body>
                                        {`${pricedCount} priced USDA report${pricedCount === 1 ? '' : 's'}`}
                                        {dateLabel ? `, ${dateLabel}` : ''}
                                        {explain.priceDays > 1 ? `, on ${explain.priceDays} report days` : ''}.
                                        {unpriced ? ` ${unpriced} more had no price and are left out.` : ''}
                                    </Body>
                                    <Body>
                                        {headline.count === pricedCount
                                            ? 'All of them are in this price.'
                                            : `${headline.count} of them are for the package${headline.components.length > 1 ? 's' : ''} in this price.`}
                                    </Body>
                                    <Body muted>{filterText}</Body>
                                    {explain.usesMonthlyTotals && (
                                        <Body muted>
                                            This range is long, so whole months come from monthly totals of the same reports.
                                        </Body>
                                    )}
                                </Section>

                                <Section title="Each report's price">
                                    <Body>{REPORT_PRICE_TEXT}</Body>
                                    <Body>{basisText(headline.basis)}</Body>
                                </Section>

                                <Section title="Averaging">
                                    <View style={[styles.table, { borderColor: colors.border }]}>
                                        <View style={[styles.tr, { borderBottomColor: colors.border }]}>
                                            <Text style={[styles.th, styles.colName, { color: colors.textMuted }]}>Package</Text>
                                            <Text style={[styles.th, styles.colNum, { color: colors.textMuted }]}>Reports</Text>
                                            <Text style={[styles.th, styles.colNum, { color: colors.textMuted }]}>Avg</Text>
                                            <Text style={[styles.th, styles.colShare, { color: colors.textMuted }]}>Share</Text>
                                        </View>
                                        {steps.rows.map(r => (
                                            <View key={r.key} style={[styles.tr, { borderBottomColor: colors.border }]}>
                                                <Text style={[styles.td, styles.colName, { color: colors.text }]} numberOfLines={2}>{r.name}</Text>
                                                <Text style={[styles.td, styles.colNum, { color: colors.text }]}>{r.count}</Text>
                                                <Text style={[styles.td, styles.colNum, { color: colors.text }]}>{money(r.avg)}</Text>
                                                <Text style={[styles.td, styles.colShare, { color: colors.textSecondary }]}>
                                                    {`${Math.round(r.share * 100)}%`}
                                                </Text>
                                            </View>
                                        ))}
                                    </View>
                                    <Text style={[styles.formula, { color: colors.text, backgroundColor: colors.background }]}>
                                        {steps.formula}
                                    </Text>
                                    <Body muted>
                                        {steps.rows.length > 1
                                            ? `Every report counts once, so a package reported more often counts more. All are ${unitInfo(headline.basis).label}, so they can be averaged together.`
                                            : 'Every report counts once.'}
                                    </Body>
                                    {separate.length > 0 && (
                                        <Body muted>
                                            {`Also selected, but shown on their own because they can't be averaged with ${unitInfo(headline.basis).label} prices: ${separateText(separate)}.`}
                                        </Body>
                                    )}
                                </Section>

                                <Section title="Inflation (CPI)">
                                    {cpi ? (
                                        <>
                                            <Body>
                                                {`Each report's price is multiplied by CPI-U for ${cpi.baseLabel} (${cpi.baseCpi}) ÷ CPI-U for the month of the report, to put it in ${cpi.baseLabel} dollars.`}
                                            </Body>
                                            <View style={[styles.table, { borderColor: colors.border }]}>
                                                <View style={[styles.tr, { borderBottomColor: colors.border }]}>
                                                    <Text style={[styles.th, styles.colName, { color: colors.textMuted }]}>Month</Text>
                                                    <Text style={[styles.th, styles.colNum, { color: colors.textMuted }]}>CPI-U</Text>
                                                    <Text style={[styles.th, styles.colNum, { color: colors.textMuted }]}>Multiplier</Text>
                                                    <Text style={[styles.th, styles.colShare, { color: colors.textMuted }]}>Reports</Text>
                                                </View>
                                                {cpi.rows.map(r => (
                                                    <View key={r.month} style={[styles.tr, { borderBottomColor: colors.border }]}>
                                                        <Text style={[styles.td, styles.colName, { color: colors.text }]}>{r.label}</Text>
                                                        <Text style={[styles.td, styles.colNum, { color: colors.text }]}>{r.cpi ?? 'not yet'}</Text>
                                                        <Text style={[styles.td, styles.colNum, { color: colors.text }]}>{`×${r.factor.toFixed(3)}`}</Text>
                                                        <Text style={[styles.td, styles.colShare, { color: colors.textSecondary }]}>{r.count}</Text>
                                                    </View>
                                                ))}
                                            </View>
                                            <Text style={[styles.formula, { color: colors.text, backgroundColor: colors.background }]}>
                                                {`As reported ${cpi.nominal} → ${cpi.adjusted} in ${cpi.baseLabel} dollars${cpi.overall ? ` (×${cpi.overall.toFixed(3)} overall)` : ''}`}
                                            </Text>
                                            {cpi.rows.some(r => r.cpi == null) && (
                                                <Body muted>Months with no CPI published yet are left as reported (×1.000).</Body>
                                            )}
                                        </>
                                    ) : (
                                        <Body>
                                            {`Not adjusted: Daily, 7 Days and 30 Days show prices as reported. Custom ranges are adjusted to ${CPI_BASE_LABEL} dollars with CPI-U.`}
                                        </Body>
                                    )}
                                </Section>

                                {showChange && (
                                    <Section title="The % change">
                                        <Body>
                                            {`Compares ${money(headline.compareAvg, headline.basis)} now with ${money(headline.priorAvg, headline.basis)}${priorLabel ? ` on ${priorLabel}` : ''}.`}
                                        </Body>
                                        <Body muted>
                                            Only packages reported in both periods count, each weighted by its reports in this
                                            period, so a change in which packages were reported can't create a change in price.
                                        </Body>
                                    </Section>
                                )}

                                <Text style={[styles.source, { color: colors.textMuted }]}>
                                    Source: USDA AMS Market News reports. CPI: BLS CPI-U, all items.
                                </Text>
                            </>
                        )}
                    </ScrollView>

                    <TouchableOpacity style={[styles.close, { borderTopColor: colors.border }]} onPress={onClose}>
                        <Text style={[styles.closeText, { color: colors.accent }]}>Done</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    sheet: {
        width: '100%',
        maxHeight: '82%',
        borderRadius: 16,
        overflow: 'hidden',
    },
    header: {
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        alignItems: 'center',
    },
    title: { fontSize: 17, fontWeight: '700' },
    subtitle: { fontSize: 13, marginTop: 2 },
    scroll: { flexGrow: 0, flexShrink: 1 },
    section: { marginBottom: 16 },
    sectionTitle: {
        fontSize: 11,
        fontWeight: '700',
        textTransform: 'uppercase',
        letterSpacing: 0.6,
        marginBottom: 6,
    },
    body: { fontSize: 13, lineHeight: 19, marginBottom: 6 },
    table: { borderWidth: 1, borderRadius: 8, marginBottom: 8, overflow: 'hidden' },
    tr: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 6, paddingHorizontal: 8 },
    th: { fontSize: 11, fontWeight: '700' },
    td: { fontSize: 12 },
    colName: { flex: 1, paddingRight: 6 },
    colNum: { width: 64, textAlign: 'right' },
    colShare: { width: 52, textAlign: 'right' },
    formula: {
        fontSize: 12,
        fontVariant: ['tabular-nums'],
        padding: 8,
        borderRadius: 6,
        marginBottom: 6,
        overflow: 'hidden',
    },
    source: { fontSize: 10, marginTop: 4, marginBottom: 4 },
    close: { borderTopWidth: 1, paddingVertical: 14, alignItems: 'center' },
    closeText: { fontSize: 16, fontWeight: '700' },
});
