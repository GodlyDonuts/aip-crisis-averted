"use client";

import { useEffect, useState } from "react";
import { getEquityLineage, type EquityLineage } from "@/lib/api";

function pct(v: number): string {
    return `${(v * 100).toFixed(0)}%`;
}
function usd(v: number): string {
    const a = Math.abs(v);
    const s = v < 0 ? "−" : "+";
    if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
    if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
    if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(0)}K`;
    return `${s}$${a.toFixed(0)}`;
}

export function EquityLineageDrawer({
    year,
    onClose,
}: {
    year: number | null;
    onClose: () => void;
}) {
    const [data, setData] = useState<EquityLineage | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (year == null) return;
        setData(null);
        setLoading(true);
        getEquityLineage(year)
            .then(setData)
            .catch(() => setData(null))
            .finally(() => setLoading(false));
    }, [year]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    if (year == null) return null;

    return (
        <>
            <div className="fixed inset-0 z-40 bg-[rgba(2,6,12,0.55)] backdrop-blur-[1px]" onClick={onClose} />
            <aside className="fixed right-0 top-0 z-50 h-screen w-[min(460px,93vw)] flex flex-col border-l border-[var(--pt-border-strong)] bg-[var(--pt-bg-deep)] shadow-[-24px_0_60px_rgba(0,0,0,0.5)] pt-lineage-in">
                <div className="px-4 py-3 border-b border-[var(--pt-border)] flex items-center gap-2.5">
                    <span className="pt-num text-[8.5px] tracking-[0.22em] uppercase text-[var(--pt-green-bright)]">
                        Equity score lineage
                    </span>
                    <button
                        onClick={onClose}
                        className="ml-auto text-[var(--pt-text-faint)] hover:text-[var(--pt-text)] text-[16px] leading-none px-1"
                        aria-label="Close"
                    >
                        ✕
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto pt-scroll px-4 py-4 space-y-5">
                    {loading && (
                        <div className="text-[11px] text-[var(--pt-text-faint)]">Recomputing the score from its parts…</div>
                    )}
                    {data && (
                        <>
                            {/* headline + verification */}
                            <div>
                                <div className="flex items-baseline gap-2">
                                    <span className="pt-num text-[22px] font-semibold text-[var(--pt-green-bright)] tabular-nums">
                                        {data.equity_before.toFixed(4)} → {data.equity_after.toFixed(4)}
                                    </span>
                                    <span className="pt-num text-[11px] text-[var(--pt-text-faint)]">
                                        +{data.delta.toFixed(4)}
                                    </span>
                                </div>
                                <div className="pt-num text-[10px] text-[var(--pt-text-dim)] leading-relaxed mt-2 border-l-2 border-[var(--pt-green)] pl-2.5">
                                    {data.formula}
                                </div>
                                {data.verified && (
                                    <div className="mt-2.5 rounded-[2px] border border-[rgba(114,202,155,0.4)] bg-[var(--pt-green-ghost)] px-3 py-2">
                                        <span className="pt-num text-[9px] tracking-[0.14em] uppercase text-[var(--pt-green-bright)]">
                                            ✓ Recomputed from {data.affected_count} per-crisis terms = published score
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* per-crisis contributions */}
                            <div className="space-y-2">
                                <div className="pt-label">Per-crisis contribution</div>
                                {data.terms.map((t) => {
                                    const up = t.contribution >= 0;
                                    return (
                                        <div
                                            key={t.crisis_id}
                                            className="rounded-[2px] border border-[var(--pt-border)] bg-[var(--pt-surface)] px-3 py-2"
                                        >
                                            <div className="flex items-center gap-2">
                                                <span className="text-[11px] text-[var(--pt-text)] truncate flex-1">{t.label}</span>
                                                <span
                                                    className={`pt-num text-[11px] tabular-nums ${
                                                        up ? "text-[var(--pt-green-bright)]" : "text-[var(--pt-red-bright)]"
                                                    }`}
                                                >
                                                    {up ? "+" : ""}
                                                    {t.contribution.toFixed(4)}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-3 mt-1 pt-num text-[9.5px] text-[var(--pt-text-faint)] tabular-nums">
                                                <span>sev {t.severity}</span>
                                                <span>
                                                    cov {pct(t.coverage_before)} → {pct(t.coverage_after)}
                                                </span>
                                                <span className={up ? "text-[var(--pt-green-bright)]" : "text-[var(--pt-red-bright)]"}>
                                                    {usd(t.net_delta_usd)}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            <div className="pt-num text-[9px] text-[var(--pt-text-faint)] leading-relaxed">
                                Recipients gain coverage; donors give up a little — every transfer is
                                accepted only if the weighted √-coverage utility strictly rises, so the
                                score can only go up.
                            </div>
                        </>
                    )}
                </div>
            </aside>
        </>
    );
}
