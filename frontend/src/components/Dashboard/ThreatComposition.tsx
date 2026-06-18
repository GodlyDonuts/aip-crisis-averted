"use client";

import { useEffect, useState } from "react";
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    ResponsiveContainer,
    Cell,
    Legend,
} from "recharts";
import { getThreats, type CountryThreat } from "@/lib/api";

// Signal → display color + label (matches the rest of the console)
const SIGNALS = [
    { key: "severity", label: "Severity", color: "#e76a6e" },
    { key: "funding_deficit", label: "Funding deficit", color: "#ec9358" },
    { key: "attention_deficit", label: "Attention deficit", color: "#fbd065" },
    { key: "conflict", label: "Conflict", color: "#cd4246" },
    { key: "maritime", label: "Maritime exposure", color: "#4c90f0" },
] as const;

interface Row {
    country: string;
    cti: number;
    [k: string]: number | string;
}

/**
 * Horizontal stacked bars: each country's Composite Threat Index decomposed
 * into the five weighted signal contributions (weight × signal), summing to
 * the CTI. The single clearest picture of *the fusion* — what drives each
 * country's threat, not just how high it is.
 */
export default function ThreatComposition() {
    const [rows, setRows] = useState<Row[]>([]);
    const [year, setYear] = useState<number | null>(null);

    useEffect(() => {
        let live = true;
        getThreats(undefined, 12)
            .then((res) => {
                if (!live) return;
                setYear(res.year);
                const w = res.weights;
                setRows(
                    res.threats.map((t: CountryThreat) => {
                        const row: Row = { country: t.country, cti: t.cti };
                        for (const s of SIGNALS) {
                            row[s.key] = +(w[s.key] * (t.signals[s.key] ?? 0)).toFixed(4);
                        }
                        return row;
                    })
                );
            })
            .catch(() => { });
        return () => {
            live = false;
        };
    }, []);

    if (rows.length === 0) return null;

    return (
        <section className="pt-panel">
            <header className="pt-panel-header">
                <span>Composite Threat Index · Signal Decomposition{year ? ` · ${year}` : ""}</span>
                <span className="pt-num text-[9px] text-[var(--pt-text-faint)] normal-case tracking-normal">
                    weight × signal · top 12
                </span>
            </header>
            <div className="p-4">
                <p className="text-[11px] text-[var(--pt-text-faint)] mb-3 max-w-3xl leading-relaxed">
                    Each bar is one country&apos;s fused threat score, broken into the five
                    weighted contributions. Yemen rises on maritime exposure no other
                    severe country carries; the Sahel and Sudan are conflict-and-funding
                    driven. The fusion is what the ranking sees.
                </p>
                <ResponsiveContainer width="100%" height={Math.max(rows.length * 34, 340)}>
                    <BarChart
                        data={rows}
                        layout="vertical"
                        margin={{ top: 4, right: 24, bottom: 4, left: 4 }}
                        barCategoryGap={6}
                    >
                        <XAxis
                            type="number"
                            domain={[0, "dataMax"]}
                            tick={{ fill: "var(--pt-text-faint)", fontSize: 9, fontFamily: "var(--font-mono), monospace" }}
                            stroke="var(--pt-border)"
                        />
                        <YAxis
                            type="category"
                            dataKey="country"
                            width={92}
                            tick={{ fill: "var(--pt-text-dim)", fontSize: 10 }}
                            stroke="var(--pt-border)"
                        />
                        <Tooltip
                            contentStyle={{
                                background: "var(--pt-bg-deep)",
                                border: "1px solid var(--pt-border-strong)",
                                borderRadius: 2,
                                fontSize: 11,
                            }}
                            labelStyle={{ color: "var(--pt-text)", fontWeight: 600 }}
                            formatter={(v, name) => [Number(v).toFixed(3), name]}
                        />
                        <Legend
                            wrapperStyle={{ fontSize: 9, textTransform: "uppercase", letterSpacing: "0.1em" }}
                            iconType="square"
                            iconSize={8}
                        />
                        {SIGNALS.map((s) => (
                            <Bar key={s.key} dataKey={s.key} name={s.label} stackId="cti" fill={s.color} isAnimationActive={false}>
                                {rows.map((_, i) => (
                                    <Cell key={i} />
                                ))}
                            </Bar>
                        ))}
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </section>
    );
}
