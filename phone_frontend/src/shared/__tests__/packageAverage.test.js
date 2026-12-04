import { averageNote, priceSelection, validSelection } from '../packageAverage';

const g = (basis, pkg, avg, count, extra = {}) => ({
    key: `${basis}:${pkg}`, basis, packages: [pkg], avg, count, packageAvg: null, ...extra,
});

describe('priceSelection', () => {
    const current = [
        g('lb', 'Flats 8 1-Lb', 4, 6, { packageAvg: 32 }),
        g('lb', 'Flats 4 1-Lb', 9, 2),
        g('pkg', 'Flats 12 1-Pint Baskets', 25, 3),
        g('pkg', 'Cartons', 20, 1),
        g('unit', 'Each', 1.5, 2),
        g('unit', '3 Count Bags', 0.5, 2),
    ];

    it('defaults to one package with its own price and package price', () => {
        const { lines, unselected } = priceSelection(current, [], ['lb:Flats 8 1-Lb'], 'lb:Flats 8 1-Lb');
        expect(lines).toHaveLength(1);
        expect(lines[0].avg).toBe(4);
        expect(lines[0].packages).toEqual(['Flats 8 1-Lb']);
        expect(lines[0].packageAvg).toBe(32);
        expect(unselected.map(u => u.key)).toHaveLength(5);
    });

    it('averages selected $/lb packages together, each report counting once', () => {
        const { lines } = priceSelection(current, [], ['lb:Flats 8 1-Lb', 'lb:Flats 4 1-Lb'], 'lb:Flats 8 1-Lb');
        expect(lines).toHaveLength(1);
        expect(lines[0].basis).toBe('lb');
        expect(lines[0].avg).toBeCloseTo((4 * 6 + 9 * 2) / 8);
        expect(lines[0].count).toBe(8);
        expect(lines[0].packages).toEqual(['Flats 8 1-Lb', 'Flats 4 1-Lb']);
        expect(lines[0].packageAvg).toBeNull();
    });

    it('keeps $/package packages separate and never mixes units', () => {
        const all = current.map(c => c.key);
        const { lines, unselected } = priceSelection(current, [], all, 'lb:Flats 8 1-Lb');
        expect(unselected).toHaveLength(0);
        // one $/lb average, one $/each average, and each $/package package alone
        // (most reports first after the lead)
        expect(lines.map(l => l.basis)).toEqual(['lb', 'unit', 'pkg', 'pkg']);
        expect(lines[0].count).toBe(8);
        expect(lines[1].avg).toBeCloseTo(1);
        expect(lines[2].packages).toEqual(['Flats 12 1-Pint Baskets']);
        expect(lines[3].packages).toEqual(['Cartons']);
    });

    it('puts the line holding the lead package first', () => {
        const { lines } = priceSelection(current, [], ['lb:Flats 4 1-Lb', 'pkg:Cartons'], 'pkg:Cartons');
        expect(lines[0].packages).toEqual(['Cartons']);
    });

    it('compares packages with themselves, so the package mix cannot fake a change', () => {
        const prior = [g('lb', 'Flats 8 1-Lb', 4, 1), g('lb', 'Flats 4 1-Lb', 9, 9)];
        const { lines } = priceSelection(current, prior, ['lb:Flats 8 1-Lb', 'lb:Flats 4 1-Lb'], null);
        // Same per-package prices in both periods -> no change, even though the
        // prior period was mostly the pricier 4-lb flats.
        expect(lines[0].compareAvg).toBeCloseTo(lines[0].priorAvg);
    });

    it('compares only packages reported in both periods', () => {
        const prior = [g('lb', 'Flats 8 1-Lb', 3, 4)];
        const { lines, unselected } = priceSelection(current, prior, ['lb:Flats 8 1-Lb', 'lb:Flats 4 1-Lb'], null);
        expect(lines[0].compareAvg).toBe(4);
        expect(lines[0].priorAvg).toBe(3);
        expect(unselected.find(u => u.key === 'pkg:Cartons').priorAvg).toBeNull();
    });
});

describe('validSelection', () => {
    it('drops keys that are gone and falls back to the default when none are left', () => {
        expect(validSelection(['a', 'b'], ['b', 'c'])).toEqual(['b']);
        expect(validSelection(['a'], ['b'])).toBeNull();
        expect(validSelection(null, ['b'])).toBeNull();
    });
});

describe('averageNote', () => {
    const line = (basis, n) => ({ basis, components: Array.from({ length: n }, (_, i) => ({ key: `${basis}:${i}` })) });

    it('names a partial average and an all-packages one', () => {
        expect(averageNote(line('lb', 2), [{ basis: 'lb' }])).toBe('(average of 2 per-lb packages)');
        expect(averageNote(line('lb', 3), [{ basis: 'unit' }])).toBe('(average of all per-lb packages)');
        expect(averageNote(line('unit', 2), [])).toBe('(average of all per-each packages)');
    });

    it('says nothing for a single package', () => {
        expect(averageNote(line('lb', 1), [])).toBeNull();
        expect(averageNote(null, [])).toBeNull();
    });
});
