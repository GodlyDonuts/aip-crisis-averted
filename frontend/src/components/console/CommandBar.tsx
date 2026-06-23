"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getFoundryStatus, type FoundryStatus } from "@/lib/api";
import { CommandPalette } from "./CommandPalette";

export type ConsoleModule =
    | "agent"
    | "globe"
    | "synthesis"
    | "network"
    | "operations"
    | "analytics";

const MODULES: { key: ConsoleModule; label: string; href: string }[] = [
    { key: "agent", label: "Agent", href: "/agent" },
    { key: "globe", label: "Globe", href: "/globe" },
    { key: "synthesis", label: "Synthesis", href: "/synthesis" },
    { key: "network", label: "Network", href: "/network" },
    { key: "operations", label: "Operations", href: "/operations" },
    { key: "analytics", label: "Analytics", href: "/dashboard" },
];

function UtcClock() {
    const [now, setNow] = useState<string | null>(null);

    useEffect(() => {
        const tick = () => {
            const d = new Date();
            const pad = (n: number) => String(n).padStart(2, "0");
            setNow(
                `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
                `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`
            );
        };
        tick();
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, []);

    return (
        <span className="pt-num text-[10px] text-[var(--pt-text-dim)] tracking-wider tabular-nums">
            {now ?? "—"}
        </span>
    );
}

/** Live Foundry-link indicator: blue when the enrollment is connected. */
function FoundryPill() {
    const [status, setStatus] = useState<FoundryStatus | null>(null);

    useEffect(() => {
        let mounted = true;
        const poll = () =>
            getFoundryStatus()
                .then((s) => mounted && setStatus(s))
                .catch(() => mounted && setStatus(null));
        poll();
        const id = setInterval(poll, 45_000);
        return () => {
            mounted = false;
            clearInterval(id);
        };
    }, []);

    const live = status?.configured;
    const cluster = live && status?.host
        ? (() => {
            try {
                return new URL(status.host!).host.split(".")[1]?.toUpperCase();
            } catch {
                return null;
            }
        })()
        : null;

    return (
        <span
            className="hidden lg:flex items-center gap-2"
            title={live ? `${status?.host} — decision ledger committed as Foundry transactions` : "Running from the local ontology mirror"}
        >
            <span className={`pt-live-dot ${live ? "bg-[var(--pt-blue-bright)]" : "bg-[var(--pt-text-faint)]"}`} />
            <span className="pt-num text-[9px] tracking-[0.18em] uppercase text-[var(--pt-text-dim)]">
                {live ? `Foundry: Live${cluster ? ` · ${cluster}` : ""}` : "Ontology: Local_Mirror"}
            </span>
        </span>
    );
}

/** Reticle glyph — the console wordmark icon. */
function Glyph() {
    return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
            <rect x="1.5" y="1.5" width="15" height="15" stroke="var(--pt-blue-bright)" strokeWidth="1" />
            <circle cx="9" cy="9" r="3.25" stroke="var(--pt-text)" strokeWidth="1" />
            <circle cx="9" cy="9" r="1" fill="var(--pt-blue-bright)" />
            <path d="M9 0v3M9 15v3M0 9h3M15 9h3" stroke="var(--pt-blue-bright)" strokeWidth="1" />
        </svg>
    );
}

interface CommandBarProps {
    active: ConsoleModule;
    /** Absolute overlay (globe) vs sticky in-flow (operations/analytics). */
    overlay?: boolean;
}

export function CommandBar({ active, overlay = false }: CommandBarProps) {
    return (
        <header
            className={
                overlay
                    ? "absolute top-0 left-0 right-0 z-40"
                    : "sticky top-0 z-40"
            }
        >
            {/* Environment strip */}
            <div className="h-[20px] flex items-center justify-center gap-3 bg-[var(--pt-bg-deep)] border-b border-[var(--pt-border)]">
                <span className="h-px w-10 bg-[var(--pt-blue)]" />
                <span className="pt-num text-[8.5px] tracking-[0.3em] uppercase text-[var(--pt-text-faint)]">
                    Demonstration environment · Data: ACAPS / OCHA HPC / HDX / World Bank / Wikipedia · Local ontology mirror
                </span>
                <span className="h-px w-10 bg-[var(--pt-blue)]" />
            </div>

            {/* Main bar */}
            <div className="h-[46px] flex items-stretch justify-between bg-[color-mix(in_srgb,var(--pt-bg-deep)_88%,transparent)] backdrop-blur-md border-b border-[var(--pt-border)]">
                <div className="flex items-stretch min-w-0">
                    <Link
                        href="/"
                        className="flex items-center gap-3 px-4 border-r border-[var(--pt-border)] hover:bg-[var(--pt-surface)] transition-colors"
                    >
                        <Glyph />
                        <div className="leading-none">
                            <div className="text-[11px] font-bold tracking-[0.22em] uppercase text-[var(--pt-text)]">
                                Crisis Topography
                            </div>
                            <div className="pt-num text-[8px] tracking-[0.28em] uppercase text-[var(--pt-text-faint)] mt-1">
                                Ops Console
                            </div>
                        </div>
                    </Link>

                    <nav className="hidden md:flex items-stretch">
                        {MODULES.map((m) => {
                            const isActive = m.key === active;
                            return (
                                <Link
                                    key={m.key}
                                    href={m.href}
                                    className={`relative flex items-center px-5 text-[10.5px] font-semibold tracking-[0.2em] uppercase border-r border-[var(--pt-border)] transition-colors ${isActive
                                        ? "text-[var(--pt-text)] bg-[var(--pt-blue-ghost)]"
                                        : "text-[var(--pt-text-faint)] hover:text-[var(--pt-text-dim)] hover:bg-[var(--pt-surface)]"
                                        }`}
                                >
                                    {m.label}
                                    {isActive && (
                                        <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[var(--pt-blue-bright)]" />
                                    )}
                                </Link>
                            );
                        })}
                    </nav>
                </div>

                <div className="flex items-center gap-5 px-5">
                    <CommandPalette />
                    <button
                        onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }))}
                        className="hidden lg:flex items-center gap-1.5 px-2 py-1 border border-[var(--pt-border)] rounded-[2px] hover:border-[var(--pt-border-strong)] transition-colors"
                        title="Command palette"
                    >
                        <span className="pt-num text-[9px] text-[var(--pt-text-faint)] tracking-wider">⌘K</span>
                    </button>
                    <UtcClock />
                    <span className="hidden lg:block h-4 w-px bg-[var(--pt-border)]" />
                    <FoundryPill />
                    <span className="flex items-center gap-2">
                        <span className="pt-live-dot bg-[var(--pt-green-bright)]" />
                        <span className="pt-num text-[9px] tracking-[0.18em] uppercase text-[var(--pt-text-dim)]">
                            HITL Active
                        </span>
                    </span>
                </div>
            </div>
        </header>
    );
}
