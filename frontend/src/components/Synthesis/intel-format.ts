import type { ThreatBand } from "@/lib/api";

/** Console color token per threat band. */
export const BAND_COLOR: Record<ThreatBand, string> = {
    CRITICAL: "var(--pt-red-bright)",
    SEVERE: "var(--pt-orange-bright)",
    ELEVATED: "var(--pt-gold-bright)",
    GUARDED: "var(--pt-text-dim)",
};

export const BAND_TAG: Record<ThreatBand, string> = {
    CRITICAL: "pt-tag-red",
    SEVERE: "pt-tag-orange",
    ELEVATED: "pt-tag-gold",
    GUARDED: "pt-tag",
};

/** Continuous CTI → color ramp (blue→gold→orange→red). */
export function ctiColor(cti: number): string {
    if (cti >= 0.7) return "#e76a6e";
    if (cti >= 0.55) return "#ec9358";
    if (cti >= 0.4) return "#fbd065";
    if (cti >= 0.25) return "#4c90f0";
    return "#5d6b7a";
}

export function fmtUsd(v: number | null | undefined): string {
    if (v == null) return "—";
    const a = Math.abs(v);
    if (a >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
    if (a >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
    if (a >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
    if (a >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
    return `$${v.toFixed(0)}`;
}

export function fmtNum(v: number | null | undefined): string {
    if (v == null) return "—";
    const a = Math.abs(v);
    if (a >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
    if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
    if (a >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
    return String(Math.round(v));
}

export const SIGNAL_META: { key: keyof import("@/lib/api").ThreatSignals; label: string; color: string }[] = [
    { key: "severity", label: "SEV", color: "#e76a6e" },
    { key: "funding_deficit", label: "FUND", color: "#ec9358" },
    { key: "attention_deficit", label: "ATTN", color: "#fbd065" },
    { key: "conflict", label: "CONF", color: "#cd4246" },
    { key: "maritime", label: "MAR", color: "#4c90f0" },
];
