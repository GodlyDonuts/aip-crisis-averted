"use client";

import { useEffect, useMemo, useState } from "react";
import { CommandBar } from "@/components/console/CommandBar";
import { SignalRadar } from "@/components/Synthesis/SignalRadar";
import { CtiTrajectory } from "@/components/Synthesis/CtiTrajectory";
import { DisruptionSimulator } from "@/components/Synthesis/DisruptionSimulator";
import { IntelTicker } from "@/components/Synthesis/IntelTicker";
import { GlobalSituation } from "@/components/Synthesis/GlobalSituation";
import {
    BAND_COLOR,
    BAND_TAG,
    SIGNAL_META,
    ctiColor,
    fmtNum,
    fmtUsd,
} from "@/components/Synthesis/intel-format";
import {
    getIntelSummary,
    getThreats,
    getChokepointRisk,
    getIntelBrief,
    type IntelSummary,
    type CountryThreat,
    type ChokepointRisk,
    type IntelBrief,
} from "@/lib/api";

const YEARS = [2022, 2023, 2024, 2025, 2026];

export default function SynthesisPage() {
    const [year, setYear] = useState<number | null>(null);
    const [summary, setSummary] = useState<IntelSummary | null>(null);
    const [threats, setThreats] = useState<CountryThreat[]>([]);
    const [chokepoints, setChokepoints] = useState<ChokepointRisk[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [selected, setSelected] = useState<string | null>(null);

    // Deep-link: /synthesis?close=hormuz,suez pre-loads the disruption simulator
    const [initialClosed] = useState<string[]>(() => {
        if (typeof window === "undefined") return [];
        return (new URLSearchParams(window.location.search).get("close") || "")
            .split(",").map((s) => s.trim()).filter(Boolean);
    });
    useEffect(() => {
        if (initialClosed.length === 0 || chokepoints.length === 0) return;
        const t = setTimeout(() => {
            document.getElementById("disruption-simulator")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 400);
        return () => clearTimeout(t);
    }, [initialClosed, chokepoints.length]);

    useEffect(() => {
        let live = true;
        setLoading(true);
        setError(null);
        Promise.all([
            getIntelSummary(year ?? undefined),
            getThreats(year ?? undefined),
            getChokepointRisk(year ?? undefined),
        ])
            .then(([s, t, c]) => {
                if (!live) return;
                setSummary(s);
                setThreats(t.threats);
                setChokepoints(c.chokepoints);
                if (year == null) setYear(s.year);
            })
            .catch((e) => live && setError(String(e?.message ?? e)))
            .finally(() => live && setLoading(false));
        return () => {
            live = false;
        };
    }, [year]);

    const selectedThreat = useMemo(
        () => threats.find((t) => t.iso3 === selected) ?? null,
        [threats, selected]
    );

    return (
        <div className="pt-shell min-h-screen">
            <CommandBar active="synthesis" />

            <main className="mx-auto max-w-[1600px] px-4 lg:px-6 py-5">
                {/* Header */}
                <div className="flex items-end justify-between flex-wrap gap-4 mb-5">
                    <div>
                        <div className="pt-label mb-1">Multi-domain fusion · Composite Threat Index</div>
                        <h1 className="text-[22px] font-bold tracking-[0.02em] text-[var(--pt-text)]">
                            Synthesis Watch-Floor
                        </h1>
                        <p className="text-[12px] text-[var(--pt-text-dim)] mt-1 max-w-2xl leading-relaxed">
                            One score from five orthogonal signals — humanitarian severity,
                            funding deficit, attention deficit, conflict intensity, and
                            maritime-chokepoint exposure. The engine fuses the data; the
                            ranking is what no single feed reveals.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="pt-label">Reporting Year</span>
                        <div className="flex">
                            {YEARS.map((y) => (
                                <button
                                    key={y}
                                    onClick={() => setYear(y)}
                                    className={`pt-num px-3 py-1.5 text-[11px] border border-[var(--pt-border)] -ml-px first:ml-0 transition-colors ${y === year
                                        ? "bg-[var(--pt-blue-ghost)] text-[var(--pt-blue-bright)] border-[var(--pt-blue)] relative z-10"
                                        : "text-[var(--pt-text-faint)] hover:text-[var(--pt-text-dim)]"
                                        }`}
                                >
                                    {y}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {error && (
                    <div className="pt-panel p-4 mb-5 border-[var(--pt-red)] text-[var(--pt-red-bright)] text-[12px]">
                        {error} — is the backend running on :8000?
                    </div>
                )}

                {/* Live intel ticker */}
                <div className="mb-4">
                    <IntelTicker year={year ?? undefined} />
                </div>

                {/* Synthesized global situation top-line */}
                <div className="mb-4">
                    <GlobalSituation year={year ?? undefined} />
                </div>

                {/* KPI strip */}
                {summary && <KpiStrip summary={summary} />}

                {/* Main grid */}
                <div className="grid grid-cols-1 xl:grid-cols-[1.55fr_1fr] gap-4 mt-4">
                    {/* Threat board */}
                    <section className="pt-panel min-w-0">
                        <header className="pt-panel-header">
                            <span>Composite Threat Board · {threats.length} countries</span>
                            <span className="flex items-center gap-2">
                                <span className="pt-live-dot bg-[var(--pt-red-bright)]" />
                                <span className="pt-num text-[9px] text-[var(--pt-text-faint)]">
                                    {summary?.band_counts?.CRITICAL ?? 0} CRITICAL
                                </span>
                            </span>
                        </header>
                        <div className="pt-scroll max-h-[640px] overflow-y-auto">
                            {loading && threats.length === 0 ? (
                                <SkeletonRows />
                            ) : (
                                threats.map((t, i) => (
                                    <ThreatRow
                                        key={t.iso3}
                                        rank={i + 1}
                                        threat={t}
                                        active={t.iso3 === selected}
                                        onSelect={() => setSelected(t.iso3 === selected ? null : t.iso3)}
                                    />
                                ))
                            )}
                        </div>
                    </section>

                    {/* Right rail */}
                    <div className="flex flex-col gap-4 min-w-0">
                        {selectedThreat ? (
                            <BriefPanel
                                threat={selectedThreat}
                                year={year ?? summary?.year ?? 2024}
                                onClose={() => setSelected(null)}
                            />
                        ) : (
                            <OverlookedPanel summary={summary} onSelect={setSelected} />
                        )}
                        <ChokepointPanel chokepoints={chokepoints} />
                    </div>
                </div>

                {/* Trade disruption simulator */}
                {chokepoints.length > 0 && (
                    <div id="disruption-simulator">
                        <DisruptionSimulator
                            chokepoints={chokepoints}
                            year={year ?? summary?.year ?? 2024}
                            initialClosed={initialClosed}
                        />
                    </div>
                )}
            </main>
        </div>
    );
}

// ── KPI strip ─────────────────────────────────────────────────────────

function KpiStrip({ summary }: { summary: IntelSummary }) {
    const t = summary.totals;
    const items = [
        { label: "Countries Tracked", value: fmtNum(t.countries_tracked) },
        { label: "People Affected", value: fmtNum(t.people_affected) },
        { label: "Unmet Funding", value: fmtUsd(t.unmet_funding_usd) },
        { label: "Critical Threats", value: String(t.critical_count), accent: "var(--pt-red-bright)" },
        { label: "Active Conflicts", value: String(t.active_conflicts), accent: "var(--pt-orange-bright)" },
        { label: "Chokepoints", value: String(t.chokepoints_tracked), accent: "var(--pt-blue-bright)" },
    ];
    return (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-px bg-[var(--pt-border)] border border-[var(--pt-border)]">
            {items.map((it) => (
                <div key={it.label} className="bg-[var(--pt-surface)] px-4 py-3">
                    <div className="pt-label mb-1.5">{it.label}</div>
                    <div
                        className="pt-num text-[22px] font-semibold leading-none tabular-nums"
                        style={{ color: it.accent ?? "var(--pt-text)" }}
                    >
                        {it.value}
                    </div>
                </div>
            ))}
        </div>
    );
}

// ── Threat row ────────────────────────────────────────────────────────

function ThreatRow({
    rank,
    threat,
    active,
    onSelect,
}: {
    rank: number;
    threat: CountryThreat;
    active: boolean;
    onSelect: () => void;
}) {
    return (
        <button
            onClick={onSelect}
            className={`w-full text-left flex items-center gap-3 px-3 py-2.5 border-b border-[var(--pt-border)] transition-colors ${active ? "bg-[var(--pt-blue-ghost)]" : "hover:bg-[var(--pt-surface-2)]"
                }`}
        >
            <span className="pt-num text-[11px] text-[var(--pt-text-faint)] w-6 tabular-nums">
                {String(rank).padStart(2, "0")}
            </span>
            <span
                className="pt-num text-[13px] font-semibold w-12 tabular-nums"
                style={{ color: ctiColor(threat.cti) }}
            >
                {threat.cti.toFixed(2)}
            </span>
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <span className="text-[12.5px] font-medium text-[var(--pt-text)] truncate">
                        {threat.country}
                    </span>
                    <span className={`pt-tag ${BAND_TAG[threat.band]} !py-0`}>{threat.band}</span>
                    {threat.conflict && (
                        <span className="pt-tag !py-0 text-[var(--pt-orange-bright)] border-[var(--pt-orange)]/40">
                            {threat.conflict.kind}
                        </span>
                    )}
                </div>
                <div className="text-[10.5px] text-[var(--pt-text-faint)] truncate mt-0.5">
                    {threat.headline}
                </div>
            </div>
            <SignalBars signals={threat.signals} />
        </button>
    );
}

function SignalBars({ signals }: { signals: CountryThreat["signals"] }) {
    return (
        <div className="hidden sm:flex items-end gap-[3px] h-8 w-[78px] shrink-0">
            {SIGNAL_META.map((s) => {
                const v = signals[s.key] ?? 0;
                return (
                    <div
                        key={s.key}
                        title={`${s.label} ${(v * 100).toFixed(0)}%`}
                        className="flex-1 flex flex-col justify-end h-full"
                    >
                        <div
                            style={{
                                height: `${Math.max(v * 100, 4)}%`,
                                background: s.color,
                                opacity: 0.55 + v * 0.45,
                            }}
                            className="w-full rounded-[1px]"
                        />
                    </div>
                );
            })}
        </div>
    );
}

// ── Brief panel ───────────────────────────────────────────────────────

function BriefPanel({
    threat,
    year,
    onClose,
}: {
    threat: CountryThreat;
    year: number;
    onClose: () => void;
}) {
    const [brief, setBrief] = useState<IntelBrief | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let live = true;
        setLoading(true);
        setBrief(null);
        getIntelBrief(threat.iso3, year)
            .then((b) => live && setBrief(b))
            .catch(() => live && setBrief(null))
            .finally(() => live && setLoading(false));
        return () => {
            live = false;
        };
    }, [threat.iso3, year]);

    return (
        <section className="pt-panel">
            <header className="pt-panel-header">
                <span style={{ color: BAND_COLOR[threat.band] }}>
                    Intelligence Brief · {threat.iso3}
                </span>
                <span className="flex items-center gap-3">
                    <a
                        href={`/globe?focus=${threat.iso3}&mode=threat`}
                        className="pt-num text-[9px] tracking-[0.14em] uppercase text-[var(--pt-blue-bright)] hover:underline normal-case"
                        title="Open this country on the globe in Threat Index mode"
                    >
                        View on Globe →
                    </a>
                    <button
                        onClick={onClose}
                        className="text-[var(--pt-text-faint)] hover:text-[var(--pt-text)] text-[14px] leading-none"
                    >
                        ✕
                    </button>
                </span>
            </header>
            <div className="p-4">
                <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                        <div className="text-[16px] font-bold text-[var(--pt-text)]">
                            {threat.country}
                        </div>
                        <div className="text-[11px] text-[var(--pt-text-dim)] mt-0.5">
                            CTI{" "}
                            <span className="pt-num font-semibold" style={{ color: ctiColor(threat.cti) }}>
                                {threat.cti.toFixed(3)}
                            </span>{" "}
                            · band <span style={{ color: BAND_COLOR[threat.band] }}>{threat.band}</span>
                        </div>
                    </div>
                    <span className={`pt-tag ${BAND_TAG[threat.band]}`}>{threat.band}</span>
                </div>

                <div className="grid grid-cols-[1fr_auto] gap-3 items-center">
                    <div className="space-y-1.5">
                        {SIGNAL_META.map((s) => {
                            const v = threat.signals[s.key] ?? 0;
                            return (
                                <div key={s.key} className="flex items-center gap-2">
                                    <span className="pt-num text-[9px] text-[var(--pt-text-faint)] w-9">
                                        {s.label}
                                    </span>
                                    <div className="pt-bar flex-1">
                                        <span style={{ width: `${v * 100}%`, background: s.color }} />
                                    </div>
                                    <span className="pt-num text-[9.5px] text-[var(--pt-text-dim)] w-7 text-right">
                                        {(v * 100).toFixed(0)}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                    <div className="w-[150px]">
                        <SignalRadar signals={threat.signals} color={ctiColor(threat.cti)} height={150} />
                    </div>
                </div>

                <div className="grid grid-cols-3 gap-px bg-[var(--pt-border)] border border-[var(--pt-border)] my-3">
                    {[
                        { l: "Affected", v: fmtNum(threat.total_affected) },
                        { l: "Funding Gap", v: fmtUsd(threat.funding_gap_usd) },
                        {
                            l: "Attention",
                            v:
                                threat.attention_percentile == null
                                    ? "—"
                                    : `${(threat.attention_percentile * 100).toFixed(0)}%`,
                        },
                    ].map((m) => (
                        <div key={m.l} className="bg-[var(--pt-surface)] px-3 py-2">
                            <div className="pt-label mb-1">{m.l}</div>
                            <div className="pt-num text-[13px] text-[var(--pt-text)]">{m.v}</div>
                        </div>
                    ))}
                </div>

                {/* CTI trajectory across years */}
                <CtiTrajectory iso3={threat.iso3} />

                {/* Narrated brief */}
                <div className="mb-2 flex items-center gap-2 mt-3">
                    <span className="pt-label">Synthesized Assessment</span>
                    {brief && (
                        <span className={`pt-tag !py-0 ${brief.narrated ? "pt-tag-blue" : ""}`}>
                            {brief.narrated ? "AI-NARRATED" : "ENGINE-TEMPLATED"}
                        </span>
                    )}
                </div>
                {loading ? (
                    <div className="text-[11px] text-[var(--pt-text-faint)] animate-pulse">
                        Synthesizing brief…
                    </div>
                ) : (
                    <p className="text-[12px] leading-relaxed text-[var(--pt-text-dim)] whitespace-pre-wrap font-[var(--font-mono)]">
                        {brief?.brief ?? threat.headline}
                    </p>
                )}

                {threat.chokepoints.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-[var(--pt-border)]">
                        <div className="pt-label mb-2">Maritime Exposure</div>
                        {threat.chokepoints.map((c) => (
                            <div key={c.id} className="flex items-center justify-between text-[11px] py-0.5">
                                <span className="text-[var(--pt-text-dim)]">{c.name}</span>
                                <span className="pt-num text-[var(--pt-blue-bright)]">
                                    {(c.trade_share * 100).toFixed(0)}% of trade · {c.oil_transit_mbd} Mb/d
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}

// ── Overlooked panel (signature finding) ──────────────────────────────

function OverlookedPanel({
    summary,
    onSelect,
}: {
    summary: IntelSummary | null;
    onSelect: (iso3: string) => void;
}) {
    const list = summary?.most_overlooked ?? [];
    return (
        <section className="pt-panel">
            <header className="pt-panel-header">
                <span className="text-[var(--pt-gold-bright)]">Severe · Under-Watched</span>
                <span className="pt-num text-[9px] text-[var(--pt-text-faint)]">
                    ATTENTION DEFICIT ≥ 0.40
                </span>
            </header>
            <div className="p-3">
                <p className="text-[11px] text-[var(--pt-text-faint)] mb-3 leading-relaxed">
                    The platform&apos;s founding claim, made operational: crises high in
                    severity but low in the global attention distribution. These are the
                    ones funding misses.
                </p>
                {list.map((t) => (
                    <button
                        key={t.iso3}
                        onClick={() => onSelect(t.iso3)}
                        className="w-full flex items-center gap-3 py-2 border-b border-[var(--pt-border)] last:border-0 hover:bg-[var(--pt-surface-2)] transition-colors text-left"
                    >
                        <span
                            className="pt-num text-[13px] font-semibold w-10 tabular-nums"
                            style={{ color: "var(--pt-gold-bright)" }}
                        >
                            {(t.signals.attention_deficit * 100).toFixed(0)}
                        </span>
                        <div className="flex-1 min-w-0">
                            <div className="text-[12px] text-[var(--pt-text)] truncate">{t.country}</div>
                            <div className="text-[10px] text-[var(--pt-text-faint)]">
                                severity {t.severity.toFixed(1)}/5 ·{" "}
                                {t.attention_percentile == null
                                    ? "no attention signal"
                                    : `${(t.attention_percentile * 100).toFixed(0)}th attention pct`}
                            </div>
                        </div>
                        <span className={`pt-tag ${BAND_TAG[t.band]} !py-0`}>{t.band}</span>
                    </button>
                ))}
            </div>
        </section>
    );
}

// ── Chokepoint panel ──────────────────────────────────────────────────

function ChokepointPanel({ chokepoints }: { chokepoints: ChokepointRisk[] }) {
    return (
        <section className="pt-panel">
            <header className="pt-panel-header">
                <span className="text-[var(--pt-blue-bright)]">Maritime Chokepoint Risk</span>
                <span className="pt-num text-[9px] text-[var(--pt-text-faint)]">
                    LIVE · LITTORAL-FUSED
                </span>
            </header>
            <div className="pt-scroll max-h-[320px] overflow-y-auto">
                {chokepoints.map((c) => (
                    <div
                        key={c.id}
                        className="px-3 py-2 border-b border-[var(--pt-border)] last:border-0"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] text-[var(--pt-text)]">{c.name}</span>
                            <span className={`pt-tag ${BAND_TAG[c.band]} !py-0`}>{c.band}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-1.5">
                            <div className="pt-bar flex-1">
                                <span
                                    style={{
                                        width: `${c.live_risk * 100}%`,
                                        background: BAND_COLOR[c.band],
                                    }}
                                />
                            </div>
                            <span className="pt-num text-[10px] text-[var(--pt-text-dim)] w-8 text-right">
                                {c.live_risk.toFixed(2)}
                            </span>
                        </div>
                        <div className="flex items-center justify-between mt-1 text-[10px] text-[var(--pt-text-faint)]">
                            <span>
                                VaR <span className="pt-num text-[var(--pt-text-dim)]">{fmtUsd(c.value_at_risk_usd)}</span>/yr
                            </span>
                            {c.risk_delta > 0.02 && (
                                <span className="pt-num text-[var(--pt-red-bright)]">
                                    ▲ {(c.risk_delta * 100).toFixed(0)} vs baseline
                                </span>
                            )}
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
}

// ── Skeletons ─────────────────────────────────────────────────────────

function SkeletonRows() {
    return (
        <div className="p-3 space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-9 bg-[var(--pt-surface-2)] animate-pulse rounded-[2px]" />
            ))}
        </div>
    );
}
