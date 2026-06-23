"use client";

import React, { useState } from "react";
import {
    verifyLedger,
    type AuditEvent,
    type FoundryStatus,
    type LedgerVerification,
} from "@/lib/api";
import { formatTimestamp } from "./format";

const ACTION_TAG: Record<string, string> = {
    proposed: "pt-tag-blue",
    approved: "pt-tag-green",
    rejected: "pt-tag-red",
};

function short(hash?: string): string {
    return hash ? `…${hash.slice(-8)}` : "—";
}

export function AuditLog({
    events,
    foundry,
}: {
    events: AuditEvent[];
    foundry?: FoundryStatus | null;
}) {
    const [verif, setVerif] = useState<LedgerVerification | null>(null);
    const [verifying, setVerifying] = useState(false);

    // Newest first for display.
    const sorted = [...events].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    // Chronological order matches the backend's hash-chain indexing.
    const chron = [...events].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    const chronIndex = (e: AuditEvent) =>
        chron.findIndex((x) => x.entry_hash === e.entry_hash && x.timestamp === e.timestamp);

    const runVerify = async () => {
        setVerifying(true);
        try {
            setVerif(await verifyLedger());
        } catch {
            setVerif(null);
        } finally {
            setVerifying(false);
        }
    };

    const hashed = sorted.some((e) => e.entry_hash);

    return (
        <div className="pt-panel">
            <div className="pt-panel-header">
                <span>Action Audit Log</span>
                <span className="flex items-center gap-2">
                    <span className="pt-num text-[10px] tabular-nums text-[var(--pt-text-faint)] normal-case tracking-normal">
                        {sorted.length} events
                    </span>
                    {hashed && (
                        <button
                            onClick={runVerify}
                            disabled={verifying}
                            className="pt-num text-[8.5px] tracking-[0.14em] uppercase px-2 py-1 rounded-[2px] border border-[var(--pt-border-strong)] text-[var(--pt-text-dim)] hover:border-[var(--pt-blue)] hover:text-[var(--pt-blue-bright)] transition-colors disabled:opacity-50 normal-case"
                        >
                            {verifying ? "Verifying…" : "Verify integrity"}
                        </button>
                    )}
                </span>
            </div>

            {/* Hash-chain verification banner */}
            {verif && (
                <div
                    className={`flex items-center gap-2.5 px-4 py-2.5 border-b ${
                        verif.valid
                            ? "border-[rgba(114,202,155,0.35)] bg-[var(--pt-green-ghost)]"
                            : "border-[rgba(231,106,110,0.4)] bg-[rgba(231,106,110,0.1)]"
                    }`}
                >
                    <span
                        className={`pt-num text-[13px] ${
                            verif.valid ? "text-[var(--pt-green-bright)]" : "text-[var(--pt-red-bright)]"
                        }`}
                    >
                        {verif.valid ? "✓" : "✕"}
                    </span>
                    <div className="min-w-0">
                        <div
                            className={`pt-num text-[9px] tracking-[0.16em] uppercase ${
                                verif.valid ? "text-[var(--pt-green-bright)]" : "text-[var(--pt-red-bright)]"
                            }`}
                        >
                            {verif.valid
                                ? `Chain verified · ${verif.checked} entries`
                                : `Chain broken at entry ${verif.broken_at}`}
                        </div>
                        <div className="pt-num text-[9px] text-[var(--pt-text-faint)] mt-0.5">
                            {verif.valid
                                ? `head ${short(verif.head_hash)} · ${verif.algorithm}`
                                : "an entry was altered after it was written — every link after it fails"}
                        </div>
                    </div>
                </div>
            )}

            {/* Foundry ledger sync strip */}
            {foundry?.configured && (
                <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-[var(--pt-border)] bg-[var(--pt-blue-ghost)]">
                    <span className="flex items-center gap-2 min-w-0">
                        <span className={`pt-live-dot shrink-0 ${foundry.last_error ? "bg-[var(--pt-red-bright)]" : "bg-[var(--pt-blue-bright)]"}`} />
                        <span className="pt-num text-[9px] tracking-[0.14em] uppercase text-[var(--pt-blue-bright)] truncate">
                            {foundry.last_transaction
                                ? `Ledger → Foundry · txn …${foundry.last_transaction.slice(-8)} · ${foundry.last_sync_at ?? ""}`
                                : foundry.last_error
                                    ? "Ledger sync error — decisions kept locally"
                                    : "Ledger → Foundry on next decision"}
                        </span>
                    </span>
                    {foundry.dataset_url && (
                        <a
                            href={foundry.dataset_url}
                            target="_blank"
                            rel="noreferrer"
                            className="pt-num text-[9px] tracking-[0.14em] uppercase text-[var(--pt-blue-bright)] hover:underline shrink-0"
                        >
                            View dataset →
                        </a>
                    )}
                </div>
            )}

            {sorted.length === 0 ? (
                <div className="px-6 py-10 text-center pt-label">
                    No events recorded
                </div>
            ) : (
                <div className="max-h-[640px] overflow-y-auto pt-scroll">
                    {sorted.map((event, i) => {
                        const broken = verif && !verif.valid && chronIndex(event) === verif.broken_at;
                        return (
                        <div
                            key={`${event.proposal_id}-${event.timestamp}-${i}`}
                            className={`relative px-4 py-2.5 border-b border-[var(--pt-border)] last:border-b-0 transition-colors ${
                                broken ? "bg-[rgba(231,106,110,0.12)]" : "hover:bg-[var(--pt-surface-2)]"
                            }`}
                        >
                            <span
                                className={`absolute left-0 top-0 bottom-0 w-[2px] ${event.action === "approved"
                                    ? "bg-[var(--pt-green)]"
                                    : event.action === "rejected"
                                        ? "bg-[var(--pt-red)]"
                                        : "bg-[var(--pt-blue)]"
                                    }`}
                            />
                            <div className="flex items-center justify-between gap-2">
                                <span className="pt-num text-[9.5px] text-[var(--pt-text-faint)] tabular-nums">
                                    {formatTimestamp(event.timestamp)}
                                </span>
                                <span className={`pt-tag ${ACTION_TAG[event.action] ?? "pt-tag-blue"} !text-[8px]`}>
                                    {event.action}
                                </span>
                            </div>
                            <div className="mt-1 pt-num text-[10px] text-[var(--pt-text-dim)] break-words">
                                {event.proposal_id}
                                {event.actor ? (
                                    <span className="text-[var(--pt-text-faint)]"> · {event.actor}</span>
                                ) : null}
                            </div>
                            {event.detail && (
                                <div className="mt-0.5 text-[11px] text-[var(--pt-text-faint)] leading-snug">
                                    {event.detail}
                                </div>
                            )}
                            {event.entry_hash && (
                                <div className="mt-1.5 flex items-center gap-1.5 pt-num text-[8.5px] text-[var(--pt-text-faint)]">
                                    <span className="opacity-60">prev {short(event.prev_hash)}</span>
                                    <span className="opacity-40">→</span>
                                    <span
                                        className={`px-1.5 py-[1px] rounded-[2px] border ${
                                            broken
                                                ? "border-[var(--pt-red)] text-[var(--pt-red-bright)]"
                                                : "border-[var(--pt-border)] text-[var(--pt-text-dim)]"
                                        }`}
                                    >
                                        {short(event.entry_hash)}
                                    </span>
                                    {broken && (
                                        <span className="text-[var(--pt-red-bright)] tracking-[0.1em] uppercase">
                                            chain broken here
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
