import { averageSteps, cpiSteps, money } from '../priceExplanation';
import { CPI_U_ALL_ITEMS, CPI_BASE_VALUE } from '../../constants/cpiData';

const comp = (pkg, avg, count) => ({ key: `unit:${pkg}`, basis: 'unit', packages: [pkg], avg, count });

describe('averageSteps', () => {
    it('shows each package with its share and the weighted sum', () => {
        const line = { basis: 'unit', avg: (58 * 1.29 + 6 * 0.55 + 4 * 1.53) / 68, count: 68,
            components: [comp('Each', 1.29, 58), comp('5 Count Mesh Bags', 0.55, 6), comp('4 Count Mesh Bags', 1.53, 4)] };
        const s = averageSteps(line);
        expect(s.rows.map(r => r.name)).toEqual(['Each', '5 Count Mesh Bags', '4 Count Mesh Bags']);
        expect(s.rows[0].share).toBeCloseTo(58 / 68);
        expect(s.formula).toBe(`(58 × $1.29 + 6 × $0.55 + 4 × $1.53) ÷ 68 = ${money(line.avg, 'unit')}`);
    });

    it('describes a single package as a plain average', () => {
        const s = averageSteps({ basis: 'lb', avg: 2, count: 3, components: [{ key: 'lb:A', packages: ['A'], avg: 2, count: 3 }] });
        expect(s.formula).toBe('Sum of 3 report prices ÷ 3 = $2.00/lb');
    });
});

describe('cpiSteps', () => {
    it('gives each month its multiplier, oldest first, and ×1 with no CPI yet', () => {
        const s = cpiSteps([{ month: '2099-01', count: 2 }, { month: '2018-01', count: 5 }], 10, 11, 'lb');
        expect(s.rows.map(r => r.month)).toEqual(['2018-01', '2099-01']);
        expect(s.rows[0].factor).toBeCloseTo(CPI_BASE_VALUE / CPI_U_ALL_ITEMS['2018-01']);
        expect(s.rows[1]).toMatchObject({ cpi: null, factor: 1, count: 2 });
        expect(s.overall).toBeCloseTo(1.1);
        expect(s.nominal).toBe('$10.00/lb');
    });
});
