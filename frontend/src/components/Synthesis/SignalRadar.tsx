"use client";

import {
    Radar,
    RadarChart,
    PolarGrid,
    PolarAngleAxis,
    PolarRadiusAxis,
    ResponsiveContainer,
} from "recharts";
import type { ThreatSignals } from "@/lib/api";

const AXES: { key: keyof ThreatSignals; label: string }[] = [
    { key: "severity", label: "SEVERITY" },
    { key: "funding_deficit", label: "FUNDING" },
    { key: "attention_deficit", label: "ATTENTION" },
    { key: "conflict", label: "CONFLICT" },
    { key: "maritime", label: "MARITIME" },
];

/** Five-axis fusion fingerprint for a country's threat signature. */
export function SignalRadar({
    signals,
    color = "var(--pt-blue-bright)",
    height = 200,
}: {
    signals: ThreatSignals;
    color?: string;
    height?: number;
}) {
    const data = AXES.map((a) => ({
        axis: a.label,
        value: Math.round((signals[a.key] ?? 0) * 100),
    }));

    return (
        <ResponsiveContainer width="100%" height={height}>
            <RadarChart data={data} outerRadius="72%">
                <PolarGrid stroke="var(--pt-border-strong)" strokeOpacity={0.5} />
                <PolarAngleAxis
                    dataKey="axis"
                    tick={{
                        fill: "var(--pt-text-faint)",
                        fontSize: 8.5,
                        letterSpacing: "0.12em",
                        fontFamily: "var(--font-mono), monospace",
                    }}
                />
                <PolarRadiusAxis
                    domain={[0, 100]}
                    tick={false}
                    axisLine={false}
                />
                <Radar
                    dataKey="value"
                    stroke={color}
                    fill={color}
                    fillOpacity={0.28}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                />
            </RadarChart>
        </ResponsiveContainer>
    );
}
