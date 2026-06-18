"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import type { GlobeCountry } from "@/lib/api";

/**
 * Type-to-fly country search for the globe. Filters the active countries and
 * flies the camera to the chosen one — the fast way to navigate a sphere.
 */
export function GlobeSearch({
    countries,
    onSelect,
}: {
    countries: GlobeCountry[];
    onSelect: (iso3: string, lat: number, lng: number) => void;
}) {
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const ref = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    // "/" focuses the search from anywhere on the globe
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
            if (e.key === "/" && tag !== "input" && tag !== "textarea") {
                e.preventDefault();
                inputRef.current?.focus();
                setOpen(true);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    const sorted = useMemo(
        () =>
            [...countries]
                .filter((c) => c.lat && c.lng)
                .sort((a, b) => a.country_name.localeCompare(b.country_name)),
        [countries]
    );

    const matches = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        return sorted
            .filter(
                (c) =>
                    c.country_name.toLowerCase().includes(q) ||
                    c.iso3.toLowerCase().includes(q)
            )
            .slice(0, 7);
    }, [query, sorted]);

    useEffect(() => setActive(0), [query]);

    useEffect(() => {
        const onDoc = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", onDoc);
        return () => document.removeEventListener("mousedown", onDoc);
    }, []);

    const choose = (c: GlobeCountry) => {
        onSelect(c.iso3, c.lat, c.lng);
        setQuery("");
        setOpen(false);
    };

    return (
        <div ref={ref} className="relative w-[230px]">
            <div className="pt-panel flex items-center gap-2 px-3 h-[34px] backdrop-blur-md"
                style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}>
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="var(--pt-text-faint)" strokeWidth="1.6">
                    <circle cx="7" cy="7" r="5" /><path d="M11 11l3.5 3.5" />
                </svg>
                <input
                    ref={inputRef}
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
                    onFocus={() => setOpen(true)}
                    onKeyDown={(e) => {
                        if (matches.length === 0) return;
                        if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % matches.length); }
                        else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + matches.length) % matches.length); }
                        else if (e.key === "Enter") { e.preventDefault(); choose(matches[active]); }
                        else if (e.key === "Escape") setOpen(false);
                    }}
                    placeholder="Search country…"
                    className="bg-transparent border-0 outline-none flex-1 text-[12px] text-[var(--pt-text)] placeholder:text-[var(--pt-text-faint)]"
                />
                {query ? (
                    <button onClick={() => { setQuery(""); setOpen(false); }}
                        className="text-[var(--pt-text-faint)] hover:text-[var(--pt-text)] text-[12px] leading-none">✕</button>
                ) : (
                    <kbd className="pt-num text-[9px] text-[var(--pt-text-faint)] border border-[var(--pt-border)] rounded px-1 leading-[14px]">/</kbd>
                )}
            </div>

            {open && matches.length > 0 && (
                <div className="pt-panel absolute top-[38px] left-0 right-0 z-30 backdrop-blur-md overflow-hidden"
                    style={{ background: "color-mix(in srgb, var(--pt-surface) 96%, transparent)" }}>
                    {matches.map((c, i) => (
                        <button
                            key={c.iso3}
                            onMouseEnter={() => setActive(i)}
                            onClick={() => choose(c)}
                            className={`w-full flex items-center justify-between px-3 py-2 text-left transition-colors ${i === active ? "bg-[var(--pt-blue-ghost)]" : "hover:bg-[var(--pt-surface-2)]"
                                }`}
                        >
                            <span className="text-[12px] text-[var(--pt-text)] truncate">{c.country_name}</span>
                            <span className="pt-num text-[9px] text-[var(--pt-text-faint)] shrink-0 ml-2">
                                {c.iso3} · {(c.crises ?? []).length} {(c.crises ?? []).length === 1 ? "crisis" : "crises"}
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
