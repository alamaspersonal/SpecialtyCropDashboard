import { adjustToCurrent, CPI_DOLLARS_LABEL } from '../cpiAdjust';
import { CPI_U_ALL_ITEMS, CPI_BASE_KEY, CPI_BASE_VALUE } from '../../constants/cpiData';

describe('cpiAdjust', () => {
    it('scales a price by CPI(base) ÷ CPI(its month), leaving months without CPI as reported', () => {
        expect(adjustToCurrent(100, '2018-01-15')).toBeCloseTo(100 * CPI_BASE_VALUE / CPI_U_ALL_ITEMS['2018-01']);
        expect(adjustToCurrent(100, CPI_BASE_KEY)).toBeCloseTo(100);
        expect(adjustToCurrent(100, '2099-01-01')).toBe(100);
    });

    it('names the dollars prices are in', () => {
        expect(CPI_DOLLARS_LABEL).toMatch(/^[A-Z][a-z]+ \d{4} dollars$/);
    });
});
