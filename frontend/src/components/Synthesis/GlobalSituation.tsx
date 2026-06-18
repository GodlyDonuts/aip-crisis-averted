"use client";

import { useEffect, useState } from "react";
import { getGlobalBrief, type GlobalBrief } from "@/lib/api";

/**
 * The watch-floor's top-line synthesized read — a duty-analyst global
 * situation brief. Deterministic facts narrated by the engine (or an LLM
 * when configured), mirroring the per-country briefs.
 */
export function GlobalSituation({ year }: { year?: number }) {
    const [brief, setBrief] = useState<GlobalBrief | null>(null);

    useEffect(() => {
        let live = true;
        getGlobalBrief(year)
            .then((b) => live && setBrief(b))
            .catch(() => { });
        return () => {
            live = false;
        };
    }, [year]);

    if (!brief) return null;

    return (
        <section className="pt-panel">
            <header className="pt-panel-header">
                <span className="flex items-center gap-2">
                    <span className="pt-live-dot bg-[var(--pt-blue-bright)]" />
                    Global Situation · Synthesized Top-Line
                </span>
                <span className={`pt-tag !py-0 ${brief.narrated ? "pt-tag-blue" : ""}`}>
                    {brief.narrated ? "AI-NARRATED" : "ENGINE-SYNTHESIZED"}
                </span>
            </header>
            <div className="px-4 py-3">
                <p className="text-[12.5px] leading-relaxed text-[var(--pt-text-dim)]">
                    {brief.brief}
                </p>
            </div>
        </section>
    );
}
