"use client";

import { useMemo } from "react";
import type { MaritimeLane } from "@/lib/api";

const COMMODITY_ORDER = ["containers", "crude oil", "LNG", "grain", "dry bulk"];
const COMMODITY_COLOR: Record<string, string> = {
    containers: "#4c90f0",
    "crude oil": "#ec9358",
    LNG: "#2dd4bf",
    grain: "#72ca9b",
    "dry bulk": "#c8a45a",
};

function fmtT(v: number): string {
    return v >= 1e12 ? `$${(v / 1e12).toFixed(1)}T` : `$${(v / 1e9).toFixed(0)}B`;
}

/**
 * Commodity legend + filter for the maritime layer. Shows each commodity's
 * colour, lane count and annual value-in-motion; click to isolate / mute a
 * commodity across the lanes and vessels.
 */
export function MaritimeLegend({
    lanes,
    hidden,
    onToggle,
}: {
    lanes: MaritimeLane[];
    hidden: Set<string>;
    onToggle: (commodity: string) => void;
}) {
    const rows = useMemo(() => {
        const agg = new Map<string, { count: number; value: number }>();
        for (const l of lanes) {
            const a = agg.get(l.commodity) ?? { count: 0, value: 0 };
            a.count += 1;
            a.value += l.annual_value_usd;
            agg.set(l.commodity, a);
        }
        return COMMODITY_ORDER.filter((c) => agg.has(c)).map((c) => ({
            commodity: c,
            ...agg.get(c)!,
        }));
    }, [lanes]);

    if (rows.length === 0) return null;
    const totalVisible = rows
        .filter((r) => !hidden.has(r.commodity))
        .reduce((s, r) => s + r.value, 0);

    return (
        <div
            className="pt-panel w-[224px] backdrop-blur-md"
            style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
        >
            <div className="pt-panel-header">
                <span style={{ color: "var(--pt-blue-bright)" }}>Trade in Motion</span>
                <span className="pt-num text-[9px] text-[var(--pt-text-faint)] normal-case tracking-normal">
                    {fmtT(totalVisible)}/yr
                </span>
            </div>
            <div className="py-1">
                {rows.map((r) => {
                    const off = hidden.has(r.commodity);
                    return (
                        <button
                            key={r.commodity}
                            onClick={() => onToggle(r.commodity)}
                            className={`w-full flex items-center gap-2.5 px-3 py-1.5 hover:bg-[var(--pt-surface-2)] transition-colors ${off ? "opacity-40" : ""}`}
                            title={off ? `Show ${r.commodity}` : `Mute ${r.commodity}`}
                        >
                            <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ background: COMMODITY_COLOR[r.commodity], boxShadow: off ? "none" : `0 0 6px ${COMMODITY_COLOR[r.commodity]}` }}
                            />
                            <span className={`text-[11px] capitalize flex-1 text-left ${off ? "line-through text-[var(--pt-text-faint)]" : "text-[var(--pt-text)]"}`}>
                                {r.commodity}
                            </span>
                            <span className="pt-num text-[9px] text-[var(--pt-text-faint)]">{r.count}× · {fmtT(r.value)}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
