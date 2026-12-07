'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { CPI_BASE_LABEL } from '../../shared/cpiAdjust';
import { REPORT_PRICE_TEXT, averageSteps, basisText, money, separateText } from '../../shared/priceExplanation';

const UNIT_LABEL = { lb: '$/lb', unit: '$/each', pkg: '$/package' };

function Section({ title, children }) {
    return (
        <section className="mb-5">
            <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">{title}</h3>
            <div className="space-y-1.5 text-sm leading-relaxed text-[var(--color-text-primary)]">{children}</div>
        </section>
    );
}

const Muted = ({ children }) => <p className="text-[var(--color-text-secondary)]">{children}</p>;

/**
 * "How this price is calculated" for one waterfall card: which reports went
 * in, what each report's price is, and how they were averaged (package by
 * package, with the sum). The phone app's PriceInfoModal is the counterpart;
 * both build their text with shared/priceExplanation.js.
 */
export default function PriceInfoDialog({ open, onClose, label, card, dateLabel, reportCount, filters }) {
    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    const [headline, ...separate] = card?.lines || [];
    const steps = averageSteps(headline);
    const pricedCount = card?.pricedCount || 0;
    const unpriced = Math.max(0, (reportCount || 0) - pricedCount);
    const priceDays = card?.priceDays || 0;
    const filterText = [
        filters?.organic ? 'Organic' : 'Conventional',
        filters?.variety ? `Variety: ${filters.variety}` : 'All varieties',
        filters?.origin ? `Origin: ${filters.origin}` : null,
        filters?.district ? `District: ${filters.district}` : null,
    ].filter(Boolean).join(' · ');

    // Portal to <body>: the cards each set their own z-index, which would trap
    // the dialog under the cards after it.
    return createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`How the ${label} price is calculated`}>
            <div className="absolute inset-0 bg-black/50" onClick={onClose} />
            <div className="relative flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-dropdown)]">
                <div className="flex items-start justify-between border-b border-[var(--color-border)] px-5 py-4">
                    <div>
                        <h2 className="text-base font-bold text-[var(--color-text-primary)]">How this price is calculated</h2>
                        <p className="text-sm text-[var(--color-text-secondary)]">
                            {label}{headline ? ` · ${money(headline.avg, headline.basis)}` : ''}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-elevated)]">
                        <X size={18} />
                    </button>
                </div>

                <div className="overflow-y-auto px-5 py-4">
                    {!headline ? (
                        <Muted>No priced reports for this selection.</Muted>
                    ) : (
                        <>
                            <Section title="The data">
                                <p>
                                    {`${pricedCount} priced USDA report${pricedCount === 1 ? '' : 's'}`}
                                    {dateLabel ? `, ${dateLabel}` : ''}
                                    {priceDays > 1 ? `, on ${priceDays} report days` : ''}.
                                    {unpriced ? ` ${unpriced} more had no price and are left out.` : ''}
                                </p>
                                <p>
                                    {headline.count === pricedCount
                                        ? 'All of them are in this price.'
                                        : `${headline.count} of them are for the package${headline.components.length > 1 ? 's' : ''} in this price.`}
                                </p>
                                <Muted>{filterText}</Muted>
                            </Section>

                            <Section title="Each report's price">
                                <p>{REPORT_PRICE_TEXT}</p>
                                <p>{basisText(headline.basis)}</p>
                            </Section>

                            <Section title="Averaging">
                                <table className="w-full overflow-hidden rounded-lg border border-[var(--color-border)] text-xs">
                                    <thead className="text-[var(--color-text-muted)]">
                                        <tr className="border-b border-[var(--color-border)]">
                                            <th className="px-2 py-1.5 text-left font-semibold">Package</th>
                                            <th className="px-2 py-1.5 text-right font-semibold">Reports</th>
                                            <th className="px-2 py-1.5 text-right font-semibold">Avg</th>
                                            <th className="px-2 py-1.5 text-right font-semibold">Share</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {steps.rows.map(r => (
                                            <tr key={r.key} className="border-b border-[var(--color-border)] last:border-0">
                                                <td className="px-2 py-1.5">{r.name}</td>
                                                <td className="px-2 py-1.5 text-right tabular-nums">{r.count}</td>
                                                <td className="px-2 py-1.5 text-right tabular-nums">{money(r.avg)}</td>
                                                <td className="px-2 py-1.5 text-right tabular-nums text-[var(--color-text-secondary)]">{Math.round(r.share * 100)}%</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                <p className="rounded-md bg-[var(--color-surface-elevated)] px-2.5 py-2 font-mono text-xs tabular-nums">{steps.formula}</p>
                                <Muted>
                                    {steps.rows.length > 1
                                        ? `Every report counts once, so a package reported more often counts more. All are ${UNIT_LABEL[headline.basis]}, so they can be averaged together.`
                                        : 'Every report counts once.'}
                                </Muted>
                                {separate.length > 0 && (
                                    <Muted>
                                        {`Also selected, but shown on their own because they can't be averaged with ${UNIT_LABEL[headline.basis]} prices: ${separateText(separate)}.`}
                                    </Muted>
                                )}
                            </Section>

                            <Section title="Inflation (CPI)">
                                <p>
                                    {`Not adjusted: these cards show prices as reported. The Price Over Time chart can show prices in ${CPI_BASE_LABEL} dollars (CPI-U).`}
                                </p>
                            </Section>

                            <p className="text-[11px] text-[var(--color-text-muted)]">
                                Source: USDA AMS Market News reports. CPI: BLS CPI-U, all items.
                            </p>
                        </>
                    )}
                </div>
            </div>
        </div>,
        document.body,
    );
}
