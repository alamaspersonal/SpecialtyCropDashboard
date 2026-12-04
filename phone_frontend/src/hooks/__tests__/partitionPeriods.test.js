import { partitionPeriods } from '../useWaterfallData';

const e = (date, pkg = 'A', count = 1) => ({ date, package: pkg, count });

describe('partitionPeriods', () => {
    const data = [e('2026-11-03'), e('2026-11-02', 'B'), e('2026-10-30'), e('2026-10-20', 'C'), e('2026-10-01')];

    it('Daily: latest report day vs the report day before it', () => {
        const { current, prior } = partitionPeriods(data, 'daily');
        expect(current.map(x => x.date)).toEqual(['2026-11-03']);
        expect(prior.map(x => x.date)).toEqual(['2026-11-02']);
    });

    it('7 Days: the week ending on the latest report day', () => {
        const { current, prior } = partitionPeriods(data, '7day');
        expect(current.map(x => x.package)).toEqual(['A', 'B', 'A']);
        expect(prior.map(x => x.date)).toEqual(['2026-10-20']);
    });

    it('Daily skips a latest day that has no prices', () => {
        const withUnpriced = [e('2026-11-04', 'A', 0), ...data];
        const { current, prior } = partitionPeriods(withUnpriced, 'daily');
        expect(current.map(x => x.date)).toEqual(['2026-11-03']);
        expect(prior.map(x => x.date)).toEqual(['2026-11-02']);
    });

    it('Custom: everything loaded, nothing to compare', () => {
        expect(partitionPeriods(data, 'custom')).toEqual({ current: data, prior: [] });
        expect(partitionPeriods([], 'daily')).toEqual({ current: [], prior: [] });
    });
});
