import { adjustToCurrent, inflationPercent, inflationPointNote, inflationRangeNote, CPI_BASE_LABEL } from '../cpiAdjust';
import { CPI_U_ALL_ITEMS, CPI_BASE_KEY, CPI_BASE_VALUE } from '../../constants/cpiData';

describe('inflation notes', () => {
    const early = '2018-01';
    const earlyPct = (CPI_BASE_VALUE / CPI_U_ALL_ITEMS[early] - 1) * 100;

    it('matches the factor adjustToCurrent applies', () => {
        expect(inflationPercent(`${early}-15`)).toBeCloseTo(earlyPct);
        expect(adjustToCurrent(100, `${early}-15`)).toBeCloseTo(100 + earlyPct);
        expect(inflationPercent(CPI_BASE_KEY)).toBe(0);
    });

    it('says when a month has no CPI yet', () => {
        expect(inflationPercent('2099-01-01')).toBeNull();
        expect(inflationPointNote('2099-01-01')).toMatch(/as reported/i);
        expect(inflationPointNote(early)).toBe(`+${earlyPct.toFixed(1)}% for inflation`);
    });

    it('gives the range over a span, newest months counting as +0%', () => {
        expect(inflationRangeNote(`${early}-01`, '2099-03-01'))
            .toBe(`In ${CPI_BASE_LABEL} dollars · +0.0% to +${earlyPct.toFixed(1)}% for inflation`);
        expect(inflationRangeNote(CPI_BASE_KEY, CPI_BASE_KEY)).toBe(`In ${CPI_BASE_LABEL} dollars · +0.0% for inflation`);
        expect(inflationRangeNote(null, null)).toBe(`In ${CPI_BASE_LABEL} dollars`);
    });
});
