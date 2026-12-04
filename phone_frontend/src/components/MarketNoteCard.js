import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { formatReportDate } from '../shared/dates';
import { classifyMarketType } from '../shared/priceEntries';

const MARKET_LABEL = { terminal: 'Terminal market', shipping: 'Shipping point', retail: 'Retail' };

// Notes longer than this many lines start collapsed
const COLLAPSED_LINES = 5;

/**
 * The latest USDA market note (market tone comments) for the crop, in a small
 * card at the bottom of the dashboard.
 *
 * @param {{ text: string, date: string, market: string }|null} note
 */
export default function MarketNoteCard({ note }) {
    const { colors } = useTheme();
    const [expanded, setExpanded] = useState(false);
    const [overflows, setOverflows] = useState(false);

    if (!note?.text) return null;

    const market = MARKET_LABEL[classifyMarketType(note.market)];
    const meta = [market, note.date && formatReportDate(note.date, { month: 'short', day: 'numeric', year: 'numeric' })]
        .filter(Boolean)
        .join(' · ');

    return (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.accent, { backgroundColor: colors.accent }]} />
            <View style={styles.body}>
                <View style={styles.header}>
                    <Ionicons name="newspaper-outline" size={14} color={colors.accent} />
                    <Text style={[styles.label, { color: colors.textSecondary }]}>Latest market note</Text>
                </View>
                {!!meta && <Text style={[styles.meta, { color: colors.textMuted }]}>{meta}</Text>}
                <Text
                    style={[styles.text, { color: colors.text }]}
                    numberOfLines={expanded ? undefined : COLLAPSED_LINES}
                    onTextLayout={(e) => {
                        if (!expanded) setOverflows(e.nativeEvent.lines.length >= COLLAPSED_LINES);
                    }}
                >
                    {note.text}
                </Text>
                {overflows && (
                    <TouchableOpacity onPress={() => setExpanded(x => !x)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Text style={[styles.toggle, { color: colors.accent }]}>{expanded ? 'Show less' : 'Show more'}</Text>
                    </TouchableOpacity>
                )}
                <Text style={[styles.source, { color: colors.textMuted }]}>Source: USDA AMS market reports</Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        flexDirection: 'row',
        borderWidth: 1,
        borderRadius: 14,
        overflow: 'hidden',
        marginTop: 8,
        marginBottom: 16,
    },
    accent: {
        width: 4,
    },
    body: {
        flex: 1,
        paddingVertical: 12,
        paddingHorizontal: 14,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    label: {
        fontSize: 11,
        fontWeight: '700',
        textTransform: 'uppercase',
        letterSpacing: 0.6,
    },
    meta: {
        fontSize: 12,
        marginTop: 2,
        marginBottom: 8,
    },
    text: {
        fontSize: 14,
        lineHeight: 20,
    },
    toggle: {
        fontSize: 13,
        fontWeight: '600',
        marginTop: 6,
    },
    source: {
        fontSize: 10,
        marginTop: 10,
    },
});
