/** Shared formatting helpers for the Decision Center (Operations) page. */

export const EM_DASH = "—";

/** "$12.5M" style compact USD formatting; em-dash for null/undefined. */
export function formatUsd(v: number | null | undefined): string {
    if (v === null || v === undefined || Number.isNaN(v)) return EM_DASH;
    const abs = Math.abs(v);
    if (abs >= 1_000_000_000) return `$${(v / 1_000_000_000).toFixed(1)}B`;
    if (abs >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
    return `$${v.toFixed(0)}`;
}

/** "92.0%" style percent formatting; em-dash for null/undefined. */
export function formatPct(v: number | null | undefined): string {
    if (v === null || v === undefined || Number.isNaN(v)) return EM_DASH;
    return `${v.toFixed(1)}%`;
}

/** Compact count formatting (people figures); em-dash for null/undefined. */
export function formatCount(v: number | null | undefined): string {
    if (v === null || v === undefined || Number.isNaN(v)) return EM_DASH;
    const abs = Math.abs(v);
    if (abs >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
    if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
    return String(Math.round(v));
}

/** Fixed-decimal score (equity / severity); em-dash for null/undefined. */
export function formatScore(
    v: number | null | undefined,
    decimals: number = 2
): string {
    if (v === null || v === undefined || Number.isNaN(v)) return EM_DASH;
    return v.toFixed(decimals);
}

/** "2026-06-12 14:03 UTC" style timestamp; em-dash when missing/invalid. */
export function formatTimestamp(iso: string | null | undefined): string {
    if (!iso) return EM_DASH;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(
        d.getUTCDate()
    )} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}
