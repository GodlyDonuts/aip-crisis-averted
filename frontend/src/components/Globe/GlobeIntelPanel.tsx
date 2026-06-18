"use client";

import { useState } from "react";
import type { CountryThreat, ChokepointRisk } from "@/lib/api";
import { BAND_COLOR, BAND_TAG, ctiColor } from "@/components/Synthesis/intel-format";

/**
 * Tabbed right-rail intel panel for the globe: the top composite threats
 * (click to fly) and the live trade-artery (chokepoint) risk board.
 */
export function GlobeIntelPanel({
    threats,
    chokepoints,
    onCountry,
    onChokepoint,
}: {
    threats: CountryThreat[];
    chokepoints: ChokepointRisk[];
    onCountry: (iso3: string) => void;
    onChokepoint: (cp: ChokepointRisk) => void;
}) {
    const [tab, setTab] = useState<"threats" | "arteries">("threats");

    return (
        <div
            className="pt-panel w-[290px] backdrop-blur-md"
            style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
        >
            {/* Tabs */}
            <div className="flex border-b border-[var(--pt-border)]">
                {([["threats", "Threats"], ["arteries", "Trade Arteries"]] as const).map(([key, label]) => (
                    <button
                        key={key}
                        onClick={() => setTab(key)}
                        className={`flex-1 px-3 h-[34px] text-[10px] font-semibold tracking-[0.14em] uppercase transition-colors ${tab === key
                            ? "text-[var(--pt-text)] bg-[var(--pt-blue-ghost)] shadow-[inset_0_-2px_0_var(--pt-blue-bright)]"
                            : "text-[var(--pt-text-faint)] hover:text-[var(--pt-text-dim)]"
                            }`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {tab === "threats" ? (
                <div className="max-h-[330px] overflow-y-auto pt-scroll">
                    {threats.slice(0, 12).map((t, i) => (
                        <button
                            key={t.iso3}
                            onClick={() => onCountry(t.iso3)}
                            className="w-full flex items-center gap-2.5 px-3 py-2 border-b border-[var(--pt-border)] last:border-0 hover:bg-[var(--pt-surface-2)] transition-colors text-left"
                        >
                            <span className="pt-num text-[10px] text-[var(--pt-text-faint)] w-4">{i + 1}</span>
                            <span
                                className="pt-num text-[12px] font-semibold w-9 tabular-nums"
                                style={{ color: ctiColor(t.cti) }}
                            >
                                {t.cti.toFixed(2)}
                            </span>
                            <span className="flex-1 min-w-0">
                                <span className="text-[12px] text-[var(--pt-text)] truncate block">{t.country}</span>
                            </span>
                            <span className={`pt-tag ${BAND_TAG[t.band]} !py-0`}>{t.band}</span>
                        </button>
                    ))}
                    {threats.length === 0 && (
                        <div className="px-3 py-6 text-center text-[11px] text-[var(--pt-text-faint)]">
                            Loading threat index…
                        </div>
                    )}
                </div>
            ) : (
                <div className="max-h-[330px] overflow-y-auto pt-scroll">
                    {chokepoints.slice(0, 11).map((c) => (
                        <button
                            key={c.id}
                            onClick={() => onChokepoint(c)}
                            className="w-full block px-3.5 py-2 border-b border-[var(--pt-border)] last:border-0 hover:bg-[var(--pt-surface-2)] transition-colors text-left"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11.5px] text-[var(--pt-text)]">{c.name}</span>
                                <span className="pt-num text-[11px] font-semibold tabular-nums" style={{ color: BAND_COLOR[c.band] }}>
                                    {(c.live_risk * 100).toFixed(0)}
                                </span>
                            </div>
                            <div className="pt-bar mt-1.5">
                                <span style={{ width: `${c.live_risk * 100}%`, background: BAND_COLOR[c.band] }} />
                            </div>
                            <div className="flex justify-between mt-1 text-[9.5px] text-[var(--pt-text-faint)]">
                                <span className="pt-num">VaR ${(c.value_at_risk_usd / 1e12).toFixed(2)}T/yr</span>
                                {c.risk_delta > 0.02 && (
                                    <span className="pt-num text-[var(--pt-red-bright)]">▲{(c.risk_delta * 100).toFixed(0)}</span>
                                )}
                            </div>
                        </button>
                    ))}
                </div>
            )}

            <a
                href="/synthesis"
                className="block px-3.5 py-2 border-t border-[var(--pt-border)] pt-num text-[10px] tracking-[0.14em] uppercase text-[var(--pt-blue-bright)] hover:underline"
            >
                Open Synthesis →
            </a>
        </div>
    );
}
