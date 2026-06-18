"use client";

import { useEffect, useState } from "react";
import { getIntelBrief, type IntelBrief } from "@/lib/api";
import { BAND_COLOR, BAND_TAG, ctiColor } from "@/components/Synthesis/intel-format";

/**
 * Synthesized intelligence assessment for the selected country, shown at the
 * top of the globe's detail overlay — the fusion engine's read, inline.
 */
export function CountryBrief({ iso3, year }: { iso3: string; year: number }) {
    const [brief, setBrief] = useState<IntelBrief | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let live = true;
        setLoading(true);
        setBrief(null);
        getIntelBrief(iso3, year)
            .then((b) => live && setBrief(b))
            .catch(() => live && setBrief(null))
            .finally(() => live && setLoading(false));
        return () => { live = false; };
    }, [iso3, year]);

    if (loading) {
        return (
            <div className="border border-[var(--pt-border)] rounded-[2px] p-3 text-[11px] text-[var(--pt-text-faint)] animate-pulse">
                Synthesizing assessment…
            </div>
        );
    }
    if (!brief) return null;

    return (
        <div className="border border-[var(--pt-border)] rounded-[2px] overflow-hidden">
            <div className="flex items-center justify-between px-3 h-[30px] border-b border-[var(--pt-border)] bg-[var(--pt-surface-2)]">
                <span className="pt-label">Synthesized Assessment</span>
                <span className="flex items-center gap-2">
                    <span className="pt-num text-[11px] font-semibold" style={{ color: ctiColor(brief.cti) }}>
                        CTI {brief.cti.toFixed(2)}
                    </span>
                    <span className={`pt-tag ${BAND_TAG[brief.band]} !py-0`}>{brief.band}</span>
                </span>
            </div>
            <div className="p-3">
                <p
                    className="text-[11.5px] leading-relaxed text-[var(--pt-text-dim)] border-l-2 pl-2.5 mb-2"
                    style={{ borderColor: BAND_COLOR[brief.band] }}
                >
                    {brief.headline}
                </p>
                {/* Five-signal mini bars */}
                <div className="grid grid-cols-5 gap-1.5 mt-2">
                    {([
                        ["SEV", brief.signals.severity, "#e76a6e"],
                        ["FUND", brief.signals.funding_deficit, "#ec9358"],
                        ["ATTN", brief.signals.attention_deficit, "#fbd065"],
                        ["CONF", brief.signals.conflict, "#cd4246"],
                        ["MAR", brief.signals.maritime, "#4c90f0"],
                    ] as const).map(([label, v, color]) => (
                        <div key={label} className="text-center">
                            <div className="h-8 flex items-end justify-center">
                                <div className="w-full rounded-[1px]" style={{ height: `${Math.max(v * 100, 4)}%`, background: color, opacity: 0.55 + v * 0.45 }} />
                            </div>
                            <div className="pt-num text-[8px] text-[var(--pt-text-faint)] mt-1">{label}</div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
