"use client";

import { useEffect, useState, useMemo } from "react";
import {
    Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
    CartesianGrid, ScatterChart, Scatter, Line, ComposedChart, BarChart,
    AreaChart, Area, Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis
} from "recharts";
import { getGlobeCrises, type GlobeCountry } from "@/lib/api";
import ActianBenchmark from "./ActianBenchmark";
import { MetricCard } from "./Dashboard/MetricCard";
import { DataRow } from "./Dashboard/DataRow";
import { ChartShell } from "./Dashboard/ChartShell";

/* PT console chart styling tokens */
const CHART = {
    tick: { fontSize: 10, fill: "#98a6b5" },
    grid: "rgba(151,166,181,0.12)",
    blue: "#4c90f0",
    green: "#72ca9b",
    orange: "#ec9358",
    red: "#e76a6e",
    gold: "#fbd065",
} as const;

function formatCompact(v: number | null): string {
    if (v === null || v === undefined) return "--";
    if (Math.abs(v) >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
    if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
    if (Math.abs(v) >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

const customTooltipStyle = {
    backgroundColor: 'var(--pt-surface-2)',
    border: `1px solid var(--pt-border)`,
    borderRadius: '2px',
    padding: '10px 12px',
    fontSize: '10px',
    fontFamily: 'var(--font-mono), monospace',
    color: 'var(--pt-text)',
};

export default function DatabricksDashboard({
    className = "",
    year = 2024,
}: { className?: string; year?: number }) {
    const [countries, setCountries] = useState<GlobeCountry[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => { loadData(); }, [year]);

    async function loadData() {
        setLoading(true);
        try {
            const res = await getGlobeCrises(year);
            setCountries(res.countries);
        } catch (err: any) { setError(err.message); }
        finally { setLoading(false); }
    }

    const metrics = useMemo(() => {
        const all = countries.flatMap(c => c.crises);
        return {
            totalCountries: countries.length,
            totalPeople: all.reduce((s, c) => s + (c.people_in_need ?? 0), 0),
            totalGap: all.reduce((s, c) => s + (c.funding_gap_usd ?? 0), 0),
            avgHri: all.length ? all.reduce((s, c) => s + (c.oversight_score ?? 0), 0) / all.length : 0,
            activeCrises: all.length
        };
    }, [countries]);

    // The Attention Gap: public attention (Wikipedia country pageviews) vs
    // severity, split by funding coverage. The thesis in one chart — severe,
    // low-attention crises cluster underfunded in the top-left.
    const attentionData = useMemo(() => {
        const seen = new Set<string>();
        const underfunded: { x: number; y: number; name: string }[] = [];
        const funded: { x: number; y: number; name: string }[] = [];
        for (const c of countries) {
            for (const cr of c.crises) {
                const key = `${c.iso3}-${cr.crisis_id}`;
                const x = cr.attention_views ?? 0;
                const y = cr.acaps_severity ?? 0;
                if (x <= 0 || y <= 0 || seen.has(key)) continue;
                seen.add(key);
                const point = { x, y, name: `${cr.crisis_name} (${c.iso3})` };
                if ((cr.funding_coverage_pct ?? 0) < 50) underfunded.push(point);
                else funded.push(point);
            }
        }
        return { underfunded, funded };
    }, [countries]);

    // Severity-weighted pressure per crisis category, classified from crisis
    // names and normalized to the heaviest category = 100.
    const radarData = useMemo(() => {
        const cats: Record<string, number> = {
            "Conflict": 0, "Displacement": 0, "Natural Hazard": 0,
            "Food & Economic": 0, "Health": 0, "Complex": 0,
        };
        for (const cr of countries.flatMap(c => c.crises)) {
            const n = (cr.crisis_name ?? "").toLowerCase();
            const sev = cr.acaps_severity ?? 0;
            let cat = "Complex";
            if (/conflict|war|violence|insurgen|armed/.test(n)) cat = "Conflict";
            else if (/displace|refugee|migration/.test(n)) cat = "Displacement";
            else if (/drought|flood|earthquake|cyclone|hurricane|storm|volcan|landslide|niño|nino|fire/.test(n)) cat = "Natural Hazard";
            else if (/food|economic|insecurity|famine/.test(n)) cat = "Food & Economic";
            else if (/epidemic|cholera|ebola|measles|covid|health|disease/.test(n)) cat = "Health";
            cats[cat] += sev;
        }
        const max = Math.max(...Object.values(cats), 1);
        return Object.entries(cats).map(([subject, v]) => ({
            subject,
            A: Math.round((v / max) * 100),
            fullMark: 100,
        }));
    }, [countries]);

    // Crisis counts per funding-coverage bucket, split by severity tier —
    // the equity story in one chart: critical crises cluster at low coverage.
    const coverageData = useMemo(() => {
        const buckets = Array.from({ length: 10 }, (_, i) => ({
            name: `${i * 10}–${(i + 1) * 10}%`,
            critical: 0,
            other: 0,
        }));
        for (const cr of countries.flatMap(c => c.crises)) {
            const pct = cr.funding_coverage_pct;
            if (pct == null) continue;
            const idx = Math.min(Math.max(Math.floor(pct / 10), 0), 9);
            if ((cr.acaps_severity ?? 0) >= 3.5) buckets[idx].critical++;
            else buckets[idx].other++;
        }
        return buckets;
    }, [countries]);

    const topCrises = useMemo(() => {
        return countries.flatMap(c => c.crises.map(cr => ({
            id: `${c.iso3}-${cr.crisis_name}`,
            label: cr.crisis_name,
            subValue: c.country_name,
            value: `$${formatCompact(cr.funding_gap_usd)}`,
            gapUsd: cr.funding_gap_usd ?? 0,
            trend: Math.round(((cr.acaps_severity ?? 0) / 5) * 100)
        }))).sort((a, b) => b.gapUsd - a.gapUsd).slice(0, 6);
    }, [countries]);

    if (loading) return (
        <div className="pt-panel min-h-[500px] flex flex-col items-center justify-center gap-3">
            <span className="pt-live-dot bg-[var(--pt-blue-bright)]" />
            <div className="pt-label">System sync in progress</div>
        </div>
    );

    return (
        <div className={`space-y-5 ${className}`}>

            {error && (
                <div className="pt-panel border-[rgba(231,106,110,0.4)] px-4 py-2 pt-num text-[11px] text-[var(--pt-red-bright)]">
                    {error}
                </div>
            )}

            {/* Metrics strip */}
            <div className="pt-panel grid grid-cols-2 md:grid-cols-5 divide-x divide-[var(--pt-border)]">
                <MetricCard label="Global Nations" value={metrics.totalCountries} />
                <MetricCard label="Active Crisis Hubs" value={metrics.activeCrises} />
                <MetricCard label="Required Capital" value={`$${formatCompact(metrics.totalGap)}`} highlight />
                <MetricCard label="At Risk Population" value={formatCompact(metrics.totalPeople)} />
                <MetricCard label="Systemic Oversight" value={(metrics.avgHri * 100).toFixed(1)} />
            </div>

            {/* VISUALIZATION GRID */}
            <div className="grid grid-cols-12 gap-5">

                {/* 1. THE ATTENTION GAP (Scatter, log attention axis) */}
                <ChartShell label="The Attention Gap · Public Attention vs Severity (Wikipedia pageviews)" span="half">
                    <ResponsiveContainer width="100%" height="100%">
                        <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
                            <CartesianGrid stroke={CHART.grid} vertical={false} />
                            <XAxis
                                type="number" dataKey="x" name="Attention"
                                scale="log" domain={[40_000, 20_000_000]}
                                ticks={[100_000, 300_000, 1_000_000, 3_000_000, 10_000_000]}
                                stroke={CHART.grid} tick={CHART.tick} tickFormatter={formatCompact}
                            />
                            <YAxis
                                type="number" dataKey="y" name="Severity"
                                domain={[1, 5]} stroke={CHART.grid} tick={CHART.tick}
                            />
                            <Tooltip
                                contentStyle={customTooltipStyle}
                                cursor={{ strokeDasharray: '3 3', stroke: CHART.grid }}
                                formatter={(v, n) => [n === 'Attention' ? formatCompact(Number(v)) : v, n]}
                            />
                            <Scatter name="Coverage < 50%" data={attentionData.underfunded} fill={CHART.red} fillOpacity={0.8} stroke={CHART.red} isAnimationActive={false} />
                            <Scatter name="Coverage ≥ 50%" data={attentionData.funded} fill={CHART.blue} fillOpacity={0.55} stroke={CHART.blue} isAnimationActive={false} />
                        </ScatterChart>
                    </ResponsiveContainer>
                </ChartShell>

                {/* 2. CATEGORICAL_DISTRIBUTION (Radar) */}
                <ChartShell label="Categorical Pressure Analysis" span="half">
                    <ResponsiveContainer width="100%" height="100%">
                        <RadarChart cx="50%" cy="50%" outerRadius="80%" data={radarData}>
                            <PolarGrid stroke={CHART.grid} />
                            <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fill: '#98a6b5', fontWeight: 600 }} />
                            <Radar name="Index" dataKey="A" stroke={CHART.green} fill={CHART.green} fillOpacity={0.25} isAnimationActive={false} />
                            <Tooltip contentStyle={customTooltipStyle} />
                        </RadarChart>
                    </ResponsiveContainer>
                </ChartShell>

                {/* 3. COVERAGE_DISTRIBUTION (stacked bars: critical vs other) */}
                <ChartShell label="Funding Coverage Distribution · Critical (Sev ≥ 3.5) vs Other">
                    <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={coverageData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                            <CartesianGrid stroke={CHART.grid} vertical={false} />
                            <XAxis dataKey="name" stroke={CHART.grid} tick={CHART.tick} />
                            <YAxis stroke={CHART.grid} tick={CHART.tick} allowDecimals={false} />
                            <Tooltip contentStyle={customTooltipStyle} cursor={{ fill: 'rgba(151,166,181,0.06)' }} />
                            <Bar dataKey="critical" name="Critical (sev ≥ 3.5)" stackId="cov" fill={CHART.red} fillOpacity={0.85} barSize={26} isAnimationActive={false} />
                            <Bar dataKey="other" name="Other crises" stackId="cov" fill={CHART.blue} fillOpacity={0.55} barSize={26} isAnimationActive={false} />
                        </ComposedChart>
                    </ResponsiveContainer>
                </ChartShell>

                {/* 4. OPERATIONAL_LEDGER (List) */}
                <div className="col-span-12 pt-panel">
                    <div className="pt-panel-header">
                        <span>Critical Operational Ledger</span>
                        <span className="pt-num text-[9px] tracking-[0.18em] text-[var(--pt-blue-bright)] hover:underline cursor-pointer">
                            Export DAT →
                        </span>
                    </div>
                    <div className="divide-y divide-[var(--pt-border)]">
                        {topCrises.map(tx => <DataRow key={tx.id} {...tx} />)}
                    </div>
                </div>

                {/* 5. DEFICIT_HIERARCHY (Bar) */}
                <ChartShell label="Operational Deficit Hierarchy">
                    <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart layout="vertical" data={topCrises} margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
                            <CartesianGrid stroke={CHART.grid} horizontal={false} />
                            <XAxis type="number" stroke={CHART.grid} tick={CHART.tick} tickFormatter={formatCompact} />
                            <YAxis dataKey="label" type="category" stroke={CHART.grid} tick={{ fontSize: 10, fill: '#98a6b5', width: 80 }} width={120} />
                            <Tooltip contentStyle={customTooltipStyle} cursor={{ fill: 'rgba(151,166,181,0.06)' }} formatter={(v) => [`$${formatCompact(typeof v === "number" ? v : null)}`, 'Funding gap']} />
                            <Bar dataKey="gapUsd" fill={CHART.blue} fillOpacity={0.85} barSize={12} radius={[0, 0, 0, 0]} isAnimationActive={false} />
                        </ComposedChart>
                    </ResponsiveContainer>
                </ChartShell>

            </div>

            {/* Actian Section */}
            <div className="pt-panel">
                <div className="pt-panel-header">
                    <span>Infrastructure Performance Benchmark</span>
                </div>
                <div className="p-6 max-w-3xl">
                    <ActianBenchmark />
                </div>
            </div>

        </div>
    );
}
