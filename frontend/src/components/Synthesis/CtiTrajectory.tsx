"use client";

import { useEffect, useState } from "react";
import { getThreatTrajectory, type TrajectoryPoint } from "@/lib/api";
import { ctiColor } from "./intel-format";

/**
 * Compact CTI-over-years sparkline for the brief panel. Shows whether a
 * country's fused threat is escalating or easing — trend, not just snapshot.
 */
export function CtiTrajectory({ iso3 }: { iso3: string }) {
    const [series, setSeries] = useState<TrajectoryPoint[]>([]);

    useEffect(() => {
        let live = true;
        getThreatTrajectory(iso3)
            .then((r) => live && setSeries(r.series))
            .catch(() => live && setSeries([]));
        return () => {
            live = false;
        };
    }, [iso3]);

    if (series.length < 2) return null;

    const W = 240;
    const H = 46;
    const pad = 6;
    const ctis = series.map((s) => s.cti);
    const min = Math.min(...ctis, 0.2);
    const max = Math.max(...ctis, 0.8);
    const span = max - min || 1;
    const x = (i: number) => pad + (i / (series.length - 1)) * (W - 2 * pad);
    const y = (v: number) => H - pad - ((v - min) / span) * (H - 2 * pad);

    const path = series.map((s, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(s.cti).toFixed(1)}`).join(" ");
    const last = series[series.length - 1];
    const first = series[0];
    const delta = last.cti - first.cti;

    return (
        <div className="mt-3 pt-3 border-t border-[var(--pt-border)]">
            <div className="flex items-center justify-between mb-1.5">
                <span className="pt-label">CTI Trajectory</span>
                <span
                    className="pt-num text-[10px]"
                    style={{ color: delta > 0.01 ? "var(--pt-red-bright)" : delta < -0.01 ? "var(--pt-green-bright)" : "var(--pt-text-dim)" }}
                >
                    {delta >= 0 ? "▲" : "▼"} {Math.abs(delta * 100).toFixed(0)} since {first.year}
                </span>
            </div>
            <svg width="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block">
                <defs>
                    <linearGradient id={`cti-fill-${iso3}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={ctiColor(last.cti)} stopOpacity="0.28" />
                        <stop offset="100%" stopColor={ctiColor(last.cti)} stopOpacity="0" />
                    </linearGradient>
                </defs>
                <path d={`${path} L${x(series.length - 1)},${H - pad} L${x(0)},${H - pad} Z`} fill={`url(#cti-fill-${iso3})`} />
                <path d={path} fill="none" stroke={ctiColor(last.cti)} strokeWidth="1.5" />
                {series.map((s, i) => (
                    <g key={s.year}>
                        <circle cx={x(i)} cy={y(s.cti)} r={i === series.length - 1 ? 2.6 : 1.6} fill={ctiColor(s.cti)} />
                    </g>
                ))}
            </svg>
            <div className="flex justify-between mt-1">
                {series.map((s) => (
                    <span key={s.year} className="pt-num text-[8px] text-[var(--pt-text-faint)]">
                        {String(s.year).slice(2)}
                    </span>
                ))}
            </div>
        </div>
    );
}
