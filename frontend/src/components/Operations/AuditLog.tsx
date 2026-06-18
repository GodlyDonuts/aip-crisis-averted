import React from "react";
import type { AuditEvent, FoundryStatus } from "@/lib/api";
import { formatTimestamp } from "./format";

const ACTION_TAG: Record<string, string> = {
    proposed: "pt-tag-blue",
    approved: "pt-tag-green",
    rejected: "pt-tag-red",
};

export function AuditLog({
    events,
    foundry,
}: {
    events: AuditEvent[];
    foundry?: FoundryStatus | null;
}) {
    // Newest first, regardless of backend ordering.
    const sorted = [...events].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    return (
        <div className="pt-panel">
            <div className="pt-panel-header">
                <span>Action Audit Log</span>
                <span className="pt-num text-[10px] tabular-nums text-[var(--pt-text-faint)] normal-case tracking-normal">
                    {sorted.length} events
                </span>
            </div>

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
                    {sorted.map((event, i) => (
                        <div
                            key={`${event.proposal_id}-${event.timestamp}-${i}`}
                            className="relative px-4 py-2.5 border-b border-[var(--pt-border)] last:border-b-0 hover:bg-[var(--pt-surface-2)] transition-colors"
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
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
