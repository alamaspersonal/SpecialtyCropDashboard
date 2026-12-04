/**
 * packageAverage — turn a user's package selection into the prices a waterfall
 * card shows. (phone_frontend/src/shared/packageAverage.js is the original;
 * keep the two identical.)
 *
 * Which selected packages can share one price depends on their unit:
 *   $/lb, $/each  — comparable across packages, so every selected package in
 *                   the same one of these units is averaged into one price.
 *                   Each report counts once.
 *   $/package     — not comparable (a 12-pint flat and a 4-lb flat are
 *                   different amounts), so each selected package priced this
 *                   way stays its own line.
 *
 * Input groups are per-package averages: [{ key, basis, packages, avg, count,
 * packageAvg? }] with key = `${basis}:${package}` (see priceEntries.groupPrices).
 */

export const AVERAGEABLE_BASES = ['lb', 'unit'];

/**
 * @param {Array} groups        per-package groups for the current period
 * @param {Array} priorGroups   per-package groups for the prior period
 * @param {Array<string>} selectedKeys  package keys in the average
 * @param {string|null} leadKey a line containing this key goes first
 * @returns {{ lines: Array, unselected: Array }}
 *   lines: the selected packages' prices, headline first. Each line is
 *     { key, basis, packages, avg, count, packageAvg, components, compareAvg,
 *       priorAvg }. components = the per-package groups behind it.
 *     compareAvg vs priorAvg is the line's % change: only packages reported in
 *     both periods, each weighted by its current report count in both, so a
 *     change in which packages were reported can't move it.
 *   unselected: the other packages' groups, each with its own priorAvg.
 */
export function priceSelection(groups, priorGroups, selectedKeys, leadKey = null) {
    const selected = new Set(selectedKeys || []);
    const priorByKey = new Map((priorGroups || []).map(g => [g.key, g]));

    const buckets = new Map();
    const unselected = [];
    for (const g of groups) {
        if (!selected.has(g.key)) {
            unselected.push({ ...g, priorAvg: priorByKey.get(g.key)?.avg ?? null });
            continue;
        }
        const bucket = AVERAGEABLE_BASES.includes(g.basis) ? `avg:${g.basis}` : `one:${g.key}`;
        if (!buckets.has(bucket)) buckets.set(bucket, []);
        buckets.get(bucket).push(g);
    }

    const lines = [...buckets.values()].map(components => {
        const count = components.reduce((n, g) => n + g.count, 0);
        const avg = components.reduce((s, g) => s + g.avg * g.count, 0) / count;
        let curW = 0;
        let priorW = 0;
        let weight = 0;
        for (const g of components) {
            const p = priorByKey.get(g.key);
            if (!p) continue;
            curW += g.avg * g.count;
            priorW += p.avg * g.count;
            weight += g.count;
        }
        const single = components.length === 1;
        return {
            key: components.map(g => g.key).join('|'),
            basis: components[0].basis,
            packages: components.flatMap(g => g.packages.length ? g.packages : ['']),
            avg,
            count,
            packageAvg: single ? components[0].packageAvg ?? null : null,
            components,
            compareAvg: weight ? curW / weight : null,
            priorAvg: weight ? priorW / weight : null,
        };
    });

    const hasLead = (line) => line.components.some(g => g.key === leadKey);
    lines.sort((a, b) => (hasLead(b) - hasLead(a)) || (b.count - a.count));
    return { lines, unselected };
}

/** A selection reduced to the keys still in `choices`; null when none are. */
export function validSelection(selection, choiceKeys) {
    if (!selection) return null;
    const kept = selection.filter(k => choiceKeys.includes(k));
    return kept.length ? kept : null;
}

const UNIT_WORD = { lb: 'per-lb', unit: 'per-each' };

/**
 * "(average of all per-lb packages)" / "(average of 2 per-each packages)"
 * for a line that averages several packages; null for a single package.
 * `unselected` = the period's packages left out of the price.
 */
export function averageNote(line, unselected) {
    if (!line || line.components.length < 2) return null;
    const word = UNIT_WORD[line.basis] || '';
    const all = !(unselected || []).some(g => g.basis === line.basis);
    return `(average of ${all ? 'all' : line.components.length} ${word} packages)`;
}
