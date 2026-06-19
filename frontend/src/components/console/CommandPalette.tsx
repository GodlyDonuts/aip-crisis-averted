"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getThreats } from "@/lib/api";

type Item = {
    id: string;
    label: string;
    hint: string;
    group: "Module" | "Scenario" | "Country";
    run: () => void;
};

/**
 * App-wide command palette (⌘K / Ctrl-K). Jump to any module, fly to any
 * country on the globe, or launch a disruption scenario — from anywhere.
 */
export function CommandPalette() {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [active, setActive] = useState(0);
    const [countries, setCountries] = useState<{ iso3: string; country: string }[]>([]);
    const inputRef = useRef<HTMLInputElement>(null);

    // ⌘K / Ctrl-K toggles; also "g" sequences could be added later
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setOpen((o) => !o);
            } else if (e.key === "Escape") {
                setOpen(false);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    // Lazy-load the country list the first time the palette opens
    useEffect(() => {
        if (open && countries.length === 0) {
            getThreats()
                .then((r) => setCountries(r.threats.map((t) => ({ iso3: t.iso3, country: t.country }))))
                .catch(() => { });
        }
        if (open) {
            setQuery("");
            setActive(0);
            setTimeout(() => inputRef.current?.focus(), 30);
        }
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const go = (href: string) => { setOpen(false); router.push(href); };

    const items: Item[] = useMemo(() => {
        const modules: Item[] = [
            { id: "m-agent", label: "AIP Agent · Pablo", hint: "reason over the ontology", group: "Module", run: () => go("/agent") },
            { id: "m-globe", label: "Globe", hint: "3D command globe", group: "Module", run: () => go("/globe") },
            { id: "m-synth", label: "Synthesis Watch-Floor", hint: "fused threat board", group: "Module", run: () => go("/synthesis") },
            { id: "m-net", label: "Network Graph", hint: "entity resolution", group: "Module", run: () => go("/network") },
            { id: "m-ops", label: "Operations · Decision Center", hint: "approve / reject", group: "Module", run: () => go("/operations") },
            { id: "m-analytics", label: "Analytics", hint: "global monitor", group: "Module", run: () => go("/dashboard") },
        ];
        const scenarios: Item[] = [
            { id: "s-redsea", label: "Scenario: Red Sea Crisis", hint: "close Bab-el-Mandeb + Suez", group: "Scenario", run: () => go("/synthesis?close=bab_el_mandeb,suez") },
            { id: "s-hormuz", label: "Scenario: Hormuz Closure", hint: "Persian Gulf oil shock", group: "Scenario", run: () => go("/synthesis?close=hormuz") },
            { id: "s-taiwan", label: "Scenario: Taiwan Contingency", hint: "container shock", group: "Scenario", run: () => go("/synthesis?close=taiwan") },
        ];
        const countryItems: Item[] = countries.map((c) => ({
            id: `c-${c.iso3}`,
            label: c.country,
            hint: `${c.iso3} · fly to on globe`,
            group: "Country",
            run: () => go(`/globe?focus=${c.iso3}&mode=threat`),
        }));
        return [...modules, ...scenarios, ...countryItems];
    }, [countries]); // eslint-disable-line react-hooks/exhaustive-deps

    const results = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return items.filter((i) => i.group !== "Country").slice(0, 8);
        return items
            .filter((i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q))
            .slice(0, 9);
    }, [query, items]);

    useEffect(() => setActive(0), [query]);

    if (!open) return null;

    return (
        <div
            className="fixed inset-0 z-[100] flex items-start justify-center pt-[14vh] bg-black/55 backdrop-blur-sm"
            onMouseDown={() => setOpen(false)}
        >
            <div
                className="pt-panel w-[560px] max-w-[92vw] overflow-hidden shadow-2xl"
                style={{ background: "var(--pt-surface)" }}
                onMouseDown={(e) => e.stopPropagation()}
            >
                <div className="flex items-center gap-3 px-4 h-[46px] border-b border-[var(--pt-border)]">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="var(--pt-text-faint)" strokeWidth="1.5">
                        <circle cx="7" cy="7" r="5" /><path d="M11 11l3.5 3.5" />
                    </svg>
                    <input
                        ref={inputRef}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
                            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
                            else if (e.key === "Enter") { e.preventDefault(); results[active]?.run(); }
                        }}
                        placeholder="Jump to a module, country, or scenario…"
                        className="flex-1 bg-transparent border-0 outline-none text-[14px] text-[var(--pt-text)] placeholder:text-[var(--pt-text-faint)]"
                    />
                    <kbd className="pt-num text-[9px] text-[var(--pt-text-faint)] border border-[var(--pt-border)] rounded px-1.5 py-0.5">ESC</kbd>
                </div>
                <div className="max-h-[52vh] overflow-y-auto pt-scroll py-1">
                    {results.length === 0 && (
                        <div className="px-4 py-6 text-center text-[12px] text-[var(--pt-text-faint)]">No matches.</div>
                    )}
                    {results.map((it, i) => (
                        <button
                            key={it.id}
                            onMouseEnter={() => setActive(i)}
                            onClick={() => it.run()}
                            className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${i === active ? "bg-[var(--pt-blue-ghost)]" : "hover:bg-[var(--pt-surface-2)]"
                                }`}
                        >
                            <span className="flex items-center gap-3 min-w-0">
                                <span className={`pt-tag !py-0 ${it.group === "Scenario" ? "pt-tag-orange" : it.group === "Country" ? "pt-tag-blue" : ""}`}>
                                    {it.group}
                                </span>
                                <span className="text-[13px] text-[var(--pt-text)] truncate">{it.label}</span>
                            </span>
                            <span className="pt-num text-[10px] text-[var(--pt-text-faint)] shrink-0">{it.hint}</span>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
