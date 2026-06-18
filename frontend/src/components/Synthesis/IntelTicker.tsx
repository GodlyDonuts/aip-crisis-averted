"use client";

import { useEffect, useState } from "react";
import { getIntelFeed, type FeedEvent } from "@/lib/api";
import { BAND_COLOR } from "./intel-format";

const KIND_COLOR: Record<string, string> = {
    THREAT: "var(--pt-red-bright)",
    MARITIME: "var(--pt-blue-bright)",
    CONFLICT: "var(--pt-orange-bright)",
    OVERLOOKED: "var(--pt-gold-bright)",
};

/**
 * A continuously scrolling synthesized-intelligence ticker — the watch-floor's
 * live pulse. Reads the /api/intel/feed stream and marquees it.
 */
export function IntelTicker({ year }: { year?: number }) {
    const [events, setEvents] = useState<FeedEvent[]>([]);

    useEffect(() => {
        let live = true;
        const load = () =>
            getIntelFeed(year)
                .then((r) => live && setEvents(r.events))
                .catch(() => { });
        load();
        const id = setInterval(load, 30_000);
        return () => {
            live = false;
            clearInterval(id);
        };
    }, [year]);

    if (events.length === 0) return null;
    // Duplicate the stream so the marquee loops seamlessly
    const stream = [...events, ...events];

    return (
        <div className="pt-panel overflow-hidden relative h-[34px] flex items-center">
            <div className="shrink-0 h-full flex items-center gap-2 px-3 border-r border-[var(--pt-border)] bg-[var(--pt-surface-2)] z-10">
                <span className="pt-live-dot bg-[var(--pt-green-bright)]" />
                <span className="pt-label !text-[9px]">Live Intel</span>
            </div>
            <div className="flex-1 overflow-hidden">
                <div className="intel-marquee flex items-center gap-8 whitespace-nowrap pl-8">
                    {stream.map((e, i) => (
                        <span key={i} className="inline-flex items-center gap-2 text-[11px]">
                            <span
                                className="pt-num text-[9px] font-bold tracking-[0.12em]"
                                style={{ color: KIND_COLOR[e.kind] }}
                            >
                                {e.kind}
                            </span>
                            <span
                                className="w-1 h-1 rounded-full"
                                style={{ background: BAND_COLOR[e.level] }}
                            />
                            <span className="text-[var(--pt-text-dim)]">{e.text}</span>
                            <span className="text-[var(--pt-text-faint)] mx-1">·</span>
                        </span>
                    ))}
                </div>
            </div>

            <style jsx>{`
                .intel-marquee {
                    animation: intel-scroll 90s linear infinite;
                    will-change: transform;
                }
                .intel-marquee:hover {
                    animation-play-state: paused;
                }
                @keyframes intel-scroll {
                    from { transform: translateX(0); }
                    to { transform: translateX(-50%); }
                }
            `}</style>
        </div>
    );
}
