"use client";

import { useEffect, useRef, useState } from "react";
import { useGlobeContext } from "@/context/GlobeContext";

const START_YEAR = 2022;
const END_YEAR = 2026;
const TOTAL = (END_YEAR - START_YEAR + 1) * 12; // 60 months

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toIndex(year: number, month: number | null): number {
    return (year - START_YEAR) * 12 + ((month ?? 1) - 1);
}
function fromIndex(idx: number): { year: number; month: number } {
    const clamped = Math.max(0, Math.min(TOTAL - 1, idx));
    return { year: START_YEAR + Math.floor(clamped / 12), month: (clamped % 12) + 1 };
}

const SPEEDS = [
    { label: "1×", ms: 1100 },
    { label: "2×", ms: 600 },
    { label: "4×", ms: 300 },
];

// Notable real events anchoring the timeline — surfaced as the scrubber passes
const EVENTS: { year: number; month: number; label: string }[] = [
    { year: 2022, month: 2, label: "Russia invades Ukraine" },
    { year: 2023, month: 2, label: "Türkiye–Syria earthquake" },
    { year: 2023, month: 4, label: "Sudan war erupts (RSF–SAF)" },
    { year: 2023, month: 10, label: "Gaza war begins" },
    { year: 2023, month: 11, label: "Red Sea anti-shipping campaign" },
    { year: 2024, month: 3, label: "Haiti gang takeover of Port-au-Prince" },
    { year: 2024, month: 12, label: "Assad regime falls in Syria" },
];

/**
 * Temporal scrubber for the globe — plays crisis topography forward month by
 * month across 2022–2026. Drives the globe's year/month filters, so the
 * choropleth, severity dots, and threat layers re-animate as the world
 * evolves.
 */
export default function TimelinePlayback() {
    const { filters, setFilters } = useGlobeContext();
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const idx = toIndex(filters.year, filters.month);

    const timer = useRef<ReturnType<typeof setInterval> | null>(null);

    useEffect(() => {
        if (!playing) return;
        timer.current = setInterval(() => {
            setFilters((f) => {
                const cur = toIndex(f.year, f.month);
                const next = cur + 1 >= TOTAL ? 0 : cur + 1;
                return { ...f, ...fromIndex(next) };
            });
        }, SPEEDS[speed].ms);
        return () => {
            if (timer.current) clearInterval(timer.current);
        };
    }, [playing, speed, setFilters]);

    const setIdx = (n: number) =>
        setFilters((f) => ({ ...f, ...fromIndex(n) }));

    const { year, month } = fromIndex(idx);
    const currentEvent = EVENTS.find((e) => toIndex(e.year, e.month) === idx);

    return (
        <div
            className="pt-panel absolute bottom-[52px] left-1/2 -translate-x-1/2 z-20 backdrop-blur-md px-3 py-2 flex items-center gap-3 w-[min(620px,calc(100vw-280px))]"
            style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
        >
            <button
                onClick={() => setPlaying((p) => !p)}
                className="shrink-0 w-7 h-7 flex items-center justify-center border border-[var(--pt-border-strong)] hover:border-[var(--pt-blue)] hover:text-[var(--pt-blue-bright)] text-[var(--pt-text-dim)] transition-colors"
                title={playing ? "Pause" : "Play timeline"}
            >
                {playing ? (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><rect x="1" y="1" width="3" height="8" /><rect x="6" y="1" width="3" height="8" /></svg>
                ) : (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><path d="M2 1l7 4-7 4z" /></svg>
                )}
            </button>

            <div className="shrink-0 text-center min-w-[64px]">
                <div className="pt-num text-[12px] font-semibold text-[var(--pt-text)] leading-none tabular-nums">
                    {MONTHS[month - 1]} {year}
                </div>
                <div className="pt-label mt-0.5 !text-[8px]">Timeline</div>
            </div>

            <div className="flex-1 relative">
                {/* Event markers on the track */}
                <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-3 pointer-events-none">
                    {EVENTS.map((e) => {
                        const pos = (toIndex(e.year, e.month) / (TOTAL - 1)) * 100;
                        const active = toIndex(e.year, e.month) === idx;
                        return (
                            <span
                                key={`${e.year}-${e.month}`}
                                title={`${MONTHS[e.month - 1]} ${e.year} — ${e.label}`}
                                className="absolute w-[3px] -translate-x-1/2 rounded-full"
                                style={{
                                    left: `${pos}%`,
                                    height: active ? "12px" : "8px",
                                    top: active ? "-3px" : "-1px",
                                    background: active ? "var(--pt-gold-bright)" : "var(--pt-orange)",
                                }}
                            />
                        );
                    })}
                </div>
                <input
                    type="range"
                    min={0}
                    max={TOTAL - 1}
                    value={idx}
                    onChange={(e) => setIdx(Number(e.target.value))}
                    className="w-full accent-[var(--pt-blue)] h-1 relative"
                />
                {/* Current event callout */}
                {currentEvent && (
                    <div
                        className="absolute -top-7 -translate-x-1/2 whitespace-nowrap px-2 py-0.5 bg-[var(--pt-bg-deep)] border border-[var(--pt-gold)]/50 pt-num text-[9px] text-[var(--pt-gold-bright)] pointer-events-none"
                        style={{ left: `${(idx / (TOTAL - 1)) * 100}%` }}
                    >
                        {currentEvent.label}
                    </div>
                )}
            </div>

            <div className="shrink-0 flex">
                {SPEEDS.map((s, i) => (
                    <button
                        key={s.label}
                        onClick={() => setSpeed(i)}
                        className={`pt-num px-1.5 py-0.5 text-[9px] border border-[var(--pt-border)] -ml-px first:ml-0 transition-colors ${i === speed
                            ? "bg-[var(--pt-blue-ghost)] text-[var(--pt-blue-bright)] border-[var(--pt-blue)] relative z-10"
                            : "text-[var(--pt-text-faint)] hover:text-[var(--pt-text-dim)]"
                            }`}
                    >
                        {s.label}
                    </button>
                ))}
            </div>
        </div>
    );
}
