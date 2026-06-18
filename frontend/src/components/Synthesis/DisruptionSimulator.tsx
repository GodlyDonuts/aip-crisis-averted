"use client";

import { useEffect, useState } from "react";
import {
    getScenario,
    type ChokepointRisk,
    type ScenarioResponse,
} from "@/lib/api";
import { BAND_COLOR, BAND_TAG, fmtUsd } from "./intel-format";

const COMMODITY_COLOR: Record<string, string> = {
    containers: "#4c90f0",
    "crude oil": "#ec9358",
    LNG: "#2dd4bf",
    grain: "#72ca9b",
    "dry bulk": "#c8a45a",
};

// One-click recognizable scenarios for fast demos
const PRESETS: { label: string; ids: string[] }[] = [
    { label: "Red Sea Crisis", ids: ["bab_el_mandeb", "suez"] },
    { label: "Hormuz Closure", ids: ["hormuz"] },
    { label: "Taiwan Contingency", ids: ["taiwan"] },
    { label: "Black Sea Shutdown", ids: ["bosphorus"] },
    { label: "Two-Front Oil Shock", ids: ["hormuz", "bab_el_mandeb"] },
];

/**
 * Interactive trade-disruption synthesizer. Toggle chokepoints "closed" and
 * the engine returns the cascade: stranded vs rerouted cargo value, oil
 * removed, added transit days, commodity mix, and — when the grain corridor
 * is severed — the active crises that lose food access.
 */
export function DisruptionSimulator({
    chokepoints,
    year,
    initialClosed,
}: {
    chokepoints: ChokepointRisk[];
    year: number;
    initialClosed?: string[];
}) {
    const [closed, setClosed] = useState<Set<string>>(() => new Set(initialClosed ?? []));
    const [scenario, setScenario] = useState<ScenarioResponse | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        let live = true;
        setLoading(true);
        getScenario([...closed], year)
            .then((s) => live && setScenario(s))
            .catch(() => live && setScenario(null))
            .finally(() => live && setLoading(false));
        return () => {
            live = false;
        };
    }, [closed, year]);

    const toggle = (id: string) =>
        setClosed((prev) => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });

    const impact = scenario?.impact_score ?? 0;
    const band = scenario?.band ?? "GUARDED";
    const hasClosure = closed.size > 0;

    return (
        <section className="pt-panel mt-4">
            <header className="pt-panel-header">
                <span className="text-[var(--pt-orange-bright)]">
                    Trade Disruption Simulator · what-if
                </span>
                <span className="flex items-center gap-2">
                    {loading && (
                        <span className="pt-num text-[9px] text-[var(--pt-text-faint)] animate-pulse">
                            COMPUTING
                        </span>
                    )}
                    {hasClosure && (
                        <button
                            onClick={() => setClosed(new Set())}
                            className="pt-num text-[9px] text-[var(--pt-blue-bright)] hover:underline uppercase tracking-wider"
                        >
                            Reset
                        </button>
                    )}
                </span>
            </header>

            <div className="p-4">
                <p className="text-[11px] text-[var(--pt-text-faint)] mb-3 leading-relaxed max-w-3xl">
                    Select one or more straits to close. The synthesizer cascades the
                    closure across shipping lanes, oil throughput and the Black Sea grain
                    corridor — surfacing the cargo stranded, the reroutes forced, and the
                    active humanitarian crises that lose food access.
                </p>

                {/* Scenario presets */}
                <div className="flex flex-wrap items-center gap-2 mb-3">
                    <span className="pt-label !text-[8px] mr-1">Presets</span>
                    {PRESETS.map((p) => (
                        <button
                            key={p.label}
                            onClick={() => setClosed(new Set(p.ids))}
                            className="px-2.5 py-1 border border-[var(--pt-border)] text-[9.5px] uppercase tracking-[0.1em] text-[var(--pt-blue-bright)] hover:border-[var(--pt-blue)] hover:bg-[var(--pt-blue-ghost)] transition-colors"
                        >
                            {p.label}
                        </button>
                    ))}
                </div>

                {/* Chokepoint chips */}
                <div className="flex flex-wrap gap-2 mb-4">
                    {chokepoints.map((c) => {
                        const on = closed.has(c.id);
                        return (
                            <button
                                key={c.id}
                                onClick={() => toggle(c.id)}
                                className={`px-3 py-1.5 border text-[10.5px] tracking-wide transition-colors ${on
                                    ? "border-[var(--pt-red)] bg-[var(--pt-red-ghost)] text-[var(--pt-red-bright)]"
                                    : "border-[var(--pt-border)] text-[var(--pt-text-dim)] hover:border-[var(--pt-border-strong)]"
                                    }`}
                            >
                                {on ? "✕ " : ""}
                                {c.name}
                            </button>
                        );
                    })}
                </div>

                {!hasClosure ? (
                    <div className="text-[12px] text-[var(--pt-text-faint)] py-6 text-center border border-dashed border-[var(--pt-border)]">
                        Select a chokepoint above to run the cascade.
                    </div>
                ) : scenario ? (
                    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr_1fr] gap-4">
                        {/* Impact gauge */}
                        <div className="space-y-3">
                            <div className="border border-[var(--pt-border)] p-3.5 text-center">
                                <div className="pt-label mb-2">Global Impact</div>
                                <div
                                    className="pt-num text-[40px] font-bold leading-none tabular-nums"
                                    style={{ color: BAND_COLOR[band] }}
                                >
                                    {(impact * 100).toFixed(0)}
                                </div>
                                <span className={`pt-tag ${BAND_TAG[band]} mt-2`}>{band}</span>
                                <div className="pt-bar mt-3">
                                    <span style={{ width: `${impact * 100}%`, background: BAND_COLOR[band] }} />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-px bg-[var(--pt-border)] border border-[var(--pt-border)]">
                                <Metric label="Value at Risk" value={fmtUsd(scenario.total_value_at_risk_usd) + "/yr"} />
                                <Metric label="Oil Removed" value={`${scenario.oil_removed_mbd} Mb/d`} accent="var(--pt-orange-bright)" />
                                <Metric label="Stranded" value={fmtUsd(scenario.value_stranded_usd)} accent="var(--pt-red-bright)" />
                                <Metric label="Max Delay" value={`+${scenario.max_added_transit_days}d`} />
                            </div>
                        </div>

                        {/* Affected lanes */}
                        <div>
                            <div className="pt-label mb-2">
                                Affected Lanes · {scenario.affected_lanes.length}
                            </div>
                            <div className="space-y-1.5">
                                {scenario.affected_lanes.map((l) => (
                                    <div key={l.id} className="border border-[var(--pt-border)] px-3 py-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="flex items-center gap-2 min-w-0">
                                                <span
                                                    className="w-2 h-2 rounded-full shrink-0"
                                                    style={{ background: COMMODITY_COLOR[l.commodity] ?? "#9aa7b4" }}
                                                />
                                                <span className="text-[11.5px] text-[var(--pt-text)] truncate">{l.name}</span>
                                            </span>
                                            <span className="pt-num text-[11px] text-[var(--pt-text-dim)] shrink-0">
                                                {fmtUsd(l.annual_value_usd)}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between mt-1 text-[9.5px]">
                                            {l.reroutable ? (
                                                <span className="pt-num text-[var(--pt-gold-bright)]">
                                                    REROUTE +{l.added_days}d · {l.reroute_via}
                                                </span>
                                            ) : (
                                                <span className="pt-num text-[var(--pt-red-bright)]">
                                                    STRANDED · {l.reroute_via}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Commodity breakdown */}
                            <div className="pt-label mb-2 mt-4">Commodity Exposure</div>
                            <div className="space-y-1.5">
                                {scenario.commodity_breakdown.map((c) => {
                                    const max = scenario.commodity_breakdown[0]?.value_usd || 1;
                                    return (
                                        <div key={c.commodity} className="flex items-center gap-2">
                                            <span className="pt-num text-[9.5px] text-[var(--pt-text-dim)] w-20 capitalize">
                                                {c.commodity}
                                            </span>
                                            <div className="pt-bar flex-1">
                                                <span style={{ width: `${(c.value_usd / max) * 100}%`, background: COMMODITY_COLOR[c.commodity] ?? "#9aa7b4" }} />
                                            </div>
                                            <span className="pt-num text-[9.5px] text-[var(--pt-text-faint)] w-14 text-right">
                                                {fmtUsd(c.value_usd)}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Humanitarian linkage */}
                        <div>
                            <div className="pt-label mb-2" style={{ color: scenario.grain_corridor_hit ? "var(--pt-red-bright)" : undefined }}>
                                Humanitarian Cascade
                            </div>
                            {scenario.grain_corridor_hit ? (
                                <>
                                    <div className="border border-[var(--pt-red)]/40 bg-[var(--pt-red-ghost)] px-3 py-2 mb-3">
                                        <div className="text-[11px] text-[var(--pt-red-bright)] leading-relaxed">
                                            Black Sea grain corridor severed. Severe, food-insecure
                                            crises that lean on this route lose access:
                                        </div>
                                    </div>
                                    <div className="space-y-1">
                                        {scenario.food_security_exposed.map((f, i) => (
                                            <div key={`${f.iso3}-${i}`} className="flex items-center justify-between py-1 border-b border-[var(--pt-border)] last:border-0">
                                                <span className="text-[11px] text-[var(--pt-text-dim)] truncate">{f.country}</span>
                                                <span className="pt-num text-[10px] text-[var(--pt-orange-bright)]">
                                                    sev {(f.severity ?? 0).toFixed(1)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            ) : (
                                <div className="text-[11px] text-[var(--pt-text-faint)] leading-relaxed border border-dashed border-[var(--pt-border)] px-3 py-4">
                                    No direct humanitarian-supply linkage in this closure. Close
                                    the Bosphorus, Suez or Bab-el-Mandeb to sever the grain
                                    corridor and see the food-security cascade.
                                </div>
                            )}

                            <div className="mt-4 text-[11px] text-[var(--pt-text-dim)] leading-relaxed border-l-2 border-[var(--pt-orange)] pl-3">
                                {scenario.headline}
                            </div>
                        </div>
                    </div>
                ) : null}
            </div>
        </section>
    );
}

function Metric({ label, value, accent }: { label: string; value: string; accent?: string }) {
    return (
        <div className="bg-[var(--pt-surface)] px-3 py-2">
            <div className="pt-label mb-1">{label}</div>
            <div className="pt-num text-[13px]" style={{ color: accent ?? "var(--pt-text)" }}>
                {value}
            </div>
        </div>
    );
}
