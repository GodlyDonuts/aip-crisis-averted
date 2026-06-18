"use client";

import type { ChokepointRisk } from "@/lib/api";
import { BAND_COLOR, BAND_TAG } from "@/components/Synthesis/intel-format";

/**
 * Floating detail card for a clicked maritime chokepoint — live risk, cargo
 * value-at-risk, dependent lanes, littoral instability, and a one-click jump
 * to simulate its closure. Makes every strait a first-class inspectable entity.
 */
export function ChokepointDetail({
    cp,
    onClose,
}: {
    cp: ChokepointRisk;
    onClose: () => void;
}) {
    return (
        <div
            className="pt-panel w-[min(540px,calc(100vw-340px))] backdrop-blur-md"
            style={{ background: "color-mix(in srgb, var(--pt-surface) 95%, transparent)" }}
        >
            <div className="pt-panel-header">
                <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full" style={{ background: BAND_COLOR[cp.band] }} />
                    Chokepoint · {cp.name}
                </span>
                <span className="flex items-center gap-2">
                    <span className={`pt-tag ${BAND_TAG[cp.band]} !py-0`}>{cp.band}</span>
                    <button onClick={onClose} className="text-[var(--pt-text-faint)] hover:text-[var(--pt-text)] text-[13px] leading-none">✕</button>
                </span>
            </div>

            <div className="p-3.5">
                {/* Top metrics */}
                <div className="grid grid-cols-4 gap-px bg-[var(--pt-border)] border border-[var(--pt-border)] mb-3">
                    {[
                        { l: "Live Risk", v: `${(cp.live_risk * 100).toFixed(0)}`, c: BAND_COLOR[cp.band] },
                        { l: "Cargo at Risk", v: `$${(cp.value_at_risk_usd / 1e12).toFixed(2)}T/yr` },
                        { l: "World Trade", v: `${(cp.trade_share * 100).toFixed(0)}%` },
                        { l: "Oil Transit", v: `${cp.oil_transit_mbd} Mb/d`, c: "var(--pt-orange-bright)" },
                    ].map((m) => (
                        <div key={m.l} className="bg-[var(--pt-surface)] px-2.5 py-2">
                            <div className="pt-label !text-[8px]">{m.l}</div>
                            <div className="pt-num text-[13px] mt-0.5" style={{ color: m.c ?? "var(--pt-text)" }}>{m.v}</div>
                        </div>
                    ))}
                </div>

                {/* Risk bar + drivers */}
                <div className="flex items-center gap-2 mb-1">
                    <span className="pt-label !text-[8px] w-14">Risk</span>
                    <div className="pt-bar flex-1">
                        <span style={{ width: `${cp.live_risk * 100}%`, background: BAND_COLOR[cp.band] }} />
                    </div>
                    {cp.risk_delta > 0.02 && (
                        <span className="pt-num text-[9px] text-[var(--pt-red-bright)]">▲{(cp.risk_delta * 100).toFixed(0)} vs baseline</span>
                    )}
                </div>
                <p className="text-[10.5px] text-[var(--pt-text-faint)] leading-relaxed mb-2.5">
                    Littoral: {cp.littoral_iso3.join(", ")} · max crisis severity {cp.littoral_max_severity.toFixed(1)},
                    conflict {(cp.littoral_max_conflict * 100).toFixed(0)}. {cp.note}
                </p>

                {/* Dependent lanes */}
                <div className="pt-label !text-[8px] mb-1.5">Dependent Lanes · {cp.dependent_lanes.length}</div>
                <div className="flex flex-wrap gap-1.5 mb-3">
                    {cp.dependent_lanes.map((l) => (
                        <span key={l} className="pt-tag !py-0 text-[var(--pt-text-dim)]">{l}</span>
                    ))}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--pt-border)]">
                    <span className="text-[10px] text-[var(--pt-text-faint)]">
                        {cp.reroute ? `Reroute: ${cp.reroute}` : "No reroute available"}
                    </span>
                    <a
                        href={`/synthesis?close=${cp.id}`}
                        className="pt-btn pt-btn-danger !py-1 !px-2.5 !text-[9px]"
                    >
                        Simulate Closure →
                    </a>
                </div>
            </div>
        </div>
    );
}
