import {
    entryFromRow, entryFromRollup, groupPrices, monthEndKey, nextMonthStartKey, rowBasis,
    standardPackageKey, withHeadline,
} from '../priceEntries';

const row = (pkg, prices, extra = {}) => ({
    market_type: 'Terminal',
    report_date: '2026-11-03T00:00:00+00:00',
    package: pkg,
    ...prices,
    ...extra,
});

describe('priceEntries', () => {
    it('picks the price basis the same way as the monthly rollup', () => {
        expect(rowBasis({ price_per_lb: 1.5, price_per_unit: 2, price_avg: 30 })).toEqual({ basis: 'lb', price: 1.5 });
        expect(rowBasis({ price_per_unit: 2, price_avg: 8 })).toEqual({ basis: 'unit', price: 2 });
        expect(rowBasis({ price_avg: 30 })).toEqual({ basis: 'pkg', price: 30 });
        expect(rowBasis({}).basis).toBe('none');
    });

    it('prices every package on its own, most-reported first', () => {
        const entries = [
            row('Flats 8 1-Lb', { price_per_lb: 4.0, price_avg: 32 }),
            row('Flats 8 1-Lb', { price_per_lb: 4.5, price_avg: 36 }),
            row('Flats 4 1-Lb', { price_per_lb: 9.0, price_avg: 36 }),
            row('3 Count Bags', { price_per_unit: 0.5, price_avg: 1.5 }),
            row('Cartons', { price_avg: 20 }),
        ].map(entryFromRow);

        const groups = groupPrices(entries);
        expect(groups.map(g => g.key)).toEqual(['lb:Flats 8 1-Lb', 'lb:Flats 4 1-Lb', 'pkg:Cartons', 'unit:3 Count Bags']);
        expect(groups[0].avg).toBeCloseTo(4.25);
        expect(groups[0].packages).toEqual(['Flats 8 1-Lb']);
        expect(groups[1].avg).toBe(9);
    });

    it('leads with the standard package and reports the spread in its unit', () => {
        const window = [
            ...Array(5).fill(row('Flats 8 1-Lb', { price_per_lb: 4, price_avg: 32 })),
            row('Flats 4 1-Lb', { price_per_lb: 9, price_avg: 36 }),
            row('Cartons', { price_avg: 20 }),
        ].map(entryFromRow);
        const key = standardPackageKey(window);
        expect(key).toBe('lb:Flats 8 1-Lb');

        // A day with more 4-lb flats than 8-lb flats still leads with the standard
        const day = [
            row('Flats 4 1-Lb', { price_per_lb: 9, price_avg: 36 }),
            row('Flats 4 1-Lb', { price_per_lb: 9.5, price_avg: 38 }),
            row('Flats 8 1-Lb', { price_per_lb: 4, price_avg: 32 }),
            row('Cartons', { price_avg: 20 }),
        ].map(entryFromRow);
        const { groups, isStandard, spread } = withHeadline(groupPrices(day), key);
        expect(groups[0].key).toBe('lb:Flats 8 1-Lb');
        expect(isStandard).toBe(true);
        expect(spread).toEqual({ min: 4, max: 9.25, count: 2 });

        // Standard package missing this period: the most-reported one leads
        const noStd = withHeadline(groupPrices(day.slice(0, 2)), key);
        expect(noStd.groups[0].key).toBe('lb:Flats 4 1-Lb');
        expect(noStd.isStandard).toBe(false);
        expect(noStd.spread).toBeNull();
    });

    it('breaks standard-package ties toward $/lb', () => {
        const entries = [row('Each', { price_per_unit: 1 }), row('5 Lb Bag', { price_per_lb: 1, price_avg: 5 })].map(entryFromRow);
        expect(standardPackageKey(entries)).toBe('lb:5 Lb Bag');
        expect(standardPackageKey([])).toBeNull();
    });

    it('reports the package price only when every price in the group has one', () => {
        const [single] = groupPrices([row('25 Lb Cartons', { price_per_lb: 1.2, price_avg: 30 })].map(entryFromRow));
        expect(single.packageAvg).toBe(30);

        const monthly = entryFromRollup({
            month: '2026-10-01', market_type: 'Terminal', package: '25 Lb Cartons',
            price_basis: 'lb', price_sum: 12, price_count: 10, row_count: 10,
        });
        const [mixed] = groupPrices([entryFromRow(row('25 Lb Cartons', { price_per_lb: 1.2, price_avg: 30 })), monthly]);
        expect(mixed.avg).toBeCloseTo(13.2 / 11);
        expect(mixed.packageAvg).toBeNull();
    });

    it('applies a per-entry factor (CPI) to the averages', () => {
        const entries = [row('Each', { price_per_unit: 2 }), row('Each', { price_per_unit: 4 })].map(entryFromRow);
        const [g] = groupPrices(entries, () => 1.5);
        expect(g.avg).toBeCloseTo(4.5);
    });

    it('spans rollup months, clipped to the requested range', () => {
        const e = entryFromRollup({ month: '2026-02-01', market_type: 'Retail - Specialty Crops', price_basis: 'pkg', price_sum: 5, price_count: 1, row_count: 2 });
        expect(e).toMatchObject({ market: 'retail', start: '2026-02-01', end: '2026-02-28', origin: null, rows: 2 });
        expect(entryFromRollup({ month: '2026-02-01', market_type: 'Terminal', price_basis: 'lb' }, { from: '2026-02-10' }).start)
            .toBe('2026-02-10');
        expect(monthEndKey('2024-02-15')).toBe('2024-02-29');
        expect(nextMonthStartKey('2026-12-31')).toBe('2027-01-01');
    });
});
