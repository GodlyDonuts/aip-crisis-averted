"use client";

import React, { useEffect, useState } from "react";
import {
    getProposalProvenance,
    getProposalPolicy,
    type ReallocationProposal,
    type ProposalProvenance,
    type PolicyVerdict,
} from "@/lib/api";
import { SeverityBadge } from "./SeverityBadge";
import {
    EM_DASH,
    formatCount,
    formatPct,
    formatTimestamp,
    formatUsd,
} from "./format";

interface ProposalCardProps {
    proposal: ReallocationProposal;
    /** Resolves when the decision is persisted; rejects on API error (e.g. 409). */
    onDecide: (
        proposalId: string,
        decision: "approve" | "reject",
        note?: string
    ) => Promise<void>;
}

const STATUS_STRIP: Record<string, string> = {
    pending: "bg-[var(--pt-blue)]",
    approved: "bg-[var(--pt-green)]",
    rejected: "bg-[var(--pt-red)]",
};

function CoverageBar({ pct, tone }: { pct: number | null; tone: "blue" | "red" | "green" }) {
    if (pct === null || pct === undefined || Number.isNaN(pct)) return null;
    const clamped = Math.max(0, Math.min(pct, 130));
    const color =
        tone === "blue"
            ? "var(--pt-blue-bright)"
            : tone === "green"
                ? "var(--pt-green-bright)"
                : "var(--pt-red-bright)";
    return (
        <div className="pt-bar mt-1.5 w-full max-w-[260px]">
            <span style={{ width: `${(clamped / 130) * 100}%`, background: color }} />
        </div>
    );
}

function hashShort(h?: string): string {
    return h ? `…${h.slice(-12)}` : "—";
}

/** Cryptographic receipt binding a decision to the exact inputs it acted on. */
function ProvenanceReceipt({ proposalId }: { proposalId: string }) {
    const [data, setData] = useState<ProposalProvenance | null>(null);

    useEffect(() => {
        let live = true;
        getProposalProvenance(proposalId)
            .then((d) => live && setData(d))
            .catch(() => live && setData(null));
        return () => {
            live = false;
        };
    }, [proposalId]);

    if (!data?.bound || !data.receipt) return null;
    const r = data.receipt;
    const rows: [string, string][] = [
        ["proposal content", hashShort(r.proposal_content_hash)],
        ["engine thresholds", hashShort(r.engine_thresholds_digest)],
        ["dataset fingerprint", hashShort(r.dataset_fingerprint)],
    ];

    return (
        <div className="mt-2.5 rounded-[2px] border border-[var(--pt-border)] bg-[var(--pt-bg-deep)] px-3 py-2.5">
            <div className="flex items-center gap-2 mb-2">
                <span className="pt-num text-[8.5px] tracking-[0.16em] uppercase text-[var(--pt-text-faint)]">
                    Decision provenance
                </span>
                {data.verified && (
                    <span className="pt-num text-[8.5px] tracking-[0.12em] uppercase text-[var(--pt-green-bright)]">
                        ✓ bound &amp; verified
                    </span>
                )}
                <span className="ml-auto pt-num text-[9px] text-[var(--pt-text-faint)]">
                    receipt {hashShort(r.receipt_hash)}
                </span>
            </div>
            <div className="space-y-1">
                {rows.map(([label, val]) => (
                    <div key={label} className="flex items-center justify-between gap-3">
                        <span className="pt-num text-[9px] text-[var(--pt-text-faint)] uppercase tracking-[0.08em]">
                            {label}
                        </span>
                        <span className="pt-num text-[9.5px] text-[var(--pt-text-dim)] tabular-nums">{val}</span>
                    </div>
                ))}
            </div>
            <div className="pt-num text-[8.5px] text-[var(--pt-text-faint)] leading-relaxed mt-2 pt-1.5 border-t border-[var(--pt-border)]">
                Bound to cycle {r.year} · equity {r.equity_before?.toFixed(4)} → {r.equity_after?.toFixed(4)}.
                The receipt hash is folded into the audit chain — re-derived live and verified.
            </div>
        </div>
    );
}

/** Maker-checker policy gate shown on a pending proposal (read-only). */
function PolicyBar({ proposalId }: { proposalId: string }) {
    const [v, setV] = useState<PolicyVerdict | null>(null);

    useEffect(() => {
        let live = true;
        getProposalPolicy(proposalId, "analyst", "analyst")
            .then((d) => live && setV(d))
            .catch(() => live && setV(null));
        return () => {
            live = false;
        };
    }, [proposalId]);

    if (!v) return null;
    return (
        <div className="mb-2.5 rounded-[2px] border border-[var(--pt-border)] bg-[var(--pt-bg-deep)] px-3 py-2">
            <div className="flex items-center gap-2 mb-1.5">
                <span className="pt-num text-[8.5px] tracking-[0.16em] uppercase text-[var(--pt-text-faint)]">
                    Separation of duties
                </span>
                <span
                    className={`pt-num text-[8.5px] tracking-[0.12em] uppercase ${
                        v.permitted ? "text-[var(--pt-green-bright)]" : "text-[var(--pt-red-bright)]"
                    }`}
                >
                    {v.permitted ? "✓ Analyst may approve" : `✕ ${v.denied_reason}`}
                </span>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
                {v.checks.map((c) => (
                    <span
                        key={c.name}
                        title={c.detail}
                        className="pt-num text-[9px] text-[var(--pt-text-dim)]"
                    >
                        <span className={c.ok ? "text-[var(--pt-green-bright)]" : "text-[var(--pt-red-bright)]"}>
                            {c.ok ? "✓" : "✕"}
                        </span>{" "}
                        {c.name}
                    </span>
                ))}
                <span className="pt-num text-[9px] text-[var(--pt-text-faint)]">
                    · proposer (engine) barred from self-approval
                </span>
            </div>
        </div>
    );
}

export function ProposalCard({ proposal, onDecide }: ProposalCardProps) {
    const [confirming, setConfirming] = useState<"approve" | "reject" | null>(null);
    const [note, setNote] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const { donor, recipient } = proposal;
    const pending = proposal.status === "pending";

    async function handleConfirm() {
        if (!confirming) return;
        setSubmitting(true);
        setError(null);
        try {
            await onDecide(proposal.proposal_id, confirming, note.trim() || undefined);
            setConfirming(null);
            setNote("");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Decision failed");
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <div className="relative pt-panel hover:border-[var(--pt-border-strong)] transition-colors overflow-hidden">
            {/* Status intent strip */}
            <span className={`absolute left-0 top-0 bottom-0 w-[3px] ${STATUS_STRIP[proposal.status] ?? STATUS_STRIP.pending}`} />

            {/* Header: id / status / amount */}
            <div className="flex items-center justify-between gap-3 pl-5 pr-4 py-2.5 border-b border-[var(--pt-border)] bg-[linear-gradient(180deg,rgba(151,166,181,0.04),transparent)]">
                <div className="flex items-center gap-3 min-w-0">
                    <span className="pt-num text-[10px] text-[var(--pt-text-faint)] tracking-wide shrink-0">
                        {proposal.proposal_id}
                    </span>
                    {proposal.status === "approved" && <span className="pt-tag pt-tag-green">Approved</span>}
                    {proposal.status === "rejected" && <span className="pt-tag pt-tag-red">Rejected</span>}
                    {pending && <span className="pt-tag pt-tag-blue">Pending Review</span>}
                </div>
                <div className="flex items-baseline gap-2 shrink-0">
                    <span className="pt-num text-[19px] font-semibold text-[var(--pt-text)] tabular-nums">
                        {formatUsd(proposal.amount_usd)}
                    </span>
                    <span className="pt-label !text-[8px]">USD proposed</span>
                </div>
            </div>

            {/* Donor -> Recipient flow */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 pl-5 pr-4 py-4 items-start">
                {/* Donor */}
                <div className="min-w-0">
                    <div className="pt-label mb-1.5">Source · Plan Allocation</div>
                    <div className="text-[13.5px] font-semibold text-[var(--pt-text)]">
                        {donor.country}{" "}
                        <span className="pt-num text-[10px] text-[var(--pt-text-faint)]">{donor.iso3}</span>
                    </div>
                    <div
                        className="text-[11px] text-[var(--pt-text-dim)] mt-0.5 truncate"
                        title={donor.hrp_name ?? undefined}
                    >
                        {donor.hrp_name || EM_DASH}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pt-num text-[10px] text-[var(--pt-text-dim)] tabular-nums">
                        <span>
                            FUNDED{" "}
                            <span className="text-[var(--pt-green-bright)]">{formatPct(donor.percent_funding)}</span>
                        </span>
                        <span>REQ {formatUsd(donor.requirements_usd)}</span>
                        <span>RCVD {formatUsd(donor.funding_usd)}</span>
                    </div>
                    <CoverageBar pct={donor.percent_funding} tone="green" />
                </div>

                {/* Flow */}
                <div className="hidden md:flex flex-col items-center justify-center self-center px-3 gap-1">
                    <span className="pt-num text-[9px] tracking-[0.2em] text-[var(--pt-blue-bright)]">
                        {formatUsd(proposal.amount_usd)}
                    </span>
                    <svg width="72" height="10" viewBox="0 0 72 10" fill="none" aria-hidden>
                        <line x1="0" y1="5" x2="64" y2="5" stroke="var(--pt-blue-bright)" strokeWidth="1" strokeDasharray="3 3" />
                        <path d="M64 1l7 4-7 4z" fill="var(--pt-blue-bright)" />
                    </svg>
                    <span className="pt-label !text-[8px]">Reallocate</span>
                </div>

                {/* Recipient */}
                <div className="min-w-0">
                    <div className="pt-label mb-1.5">Recipient · Crisis</div>
                    <div className="text-[13.5px] font-semibold text-[var(--pt-text)] flex items-center gap-2 flex-wrap">
                        <span>
                            {recipient.country}{" "}
                            <span className="pt-num text-[10px] text-[var(--pt-text-faint)]">{recipient.iso3}</span>
                        </span>
                        {recipient.overlooked && <span className="pt-tag pt-tag-red">Overlooked</span>}
                    </div>
                    <div
                        className="text-[11px] text-[var(--pt-text-dim)] mt-0.5 truncate"
                        title={recipient.crisis_name ?? undefined}
                    >
                        {recipient.crisis_name || EM_DASH}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        <SeverityBadge severity={recipient.severity} />
                        <span className="pt-num text-[10px] text-[var(--pt-text-dim)] tabular-nums">
                            FUNDED{" "}
                            <span className="text-[var(--pt-red-bright)]">{formatPct(recipient.percent_funding)}</span>
                        </span>
                        <span className="pt-num text-[10px] text-[var(--pt-text-dim)] tabular-nums">
                            GAP {formatUsd(recipient.funding_gap_usd)}
                        </span>
                        <span className="pt-num text-[10px] text-[var(--pt-text-dim)] tabular-nums">
                            AFFECTED {formatCount(recipient.total_affected)}
                        </span>
                    </div>
                    <CoverageBar pct={recipient.percent_funding} tone="red" />
                </div>
            </div>

            {/* Rationale + factor chips */}
            <div className="pl-5 pr-4 pb-4">
                <p className="text-[12.5px] leading-relaxed text-[var(--pt-text-dim)] border-l-2 border-[var(--pt-border)] pl-3">
                    {proposal.rationale}
                </p>
                {proposal.factors.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                        {proposal.factors.map((factor) => (
                            <span key={factor} className="pt-tag">
                                {factor}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            {/* Footer: actions or decision record */}
            <div className="border-t border-[var(--pt-border)] pl-5 pr-4 py-2.5 bg-[var(--pt-bg-deep)]/40">
                {pending ? (
                    confirming ? (
                        <div className="space-y-2.5">
                            <div className="pt-num text-[10px] uppercase tracking-[0.18em] text-[var(--pt-text-dim)]">
                                Confirm{" "}
                                <span className={confirming === "approve" ? "text-[var(--pt-green-bright)]" : "text-[var(--pt-red-bright)]"}>
                                    {confirming === "approve" ? "approval" : "rejection"}
                                </span>{" "}
                                of {formatUsd(proposal.amount_usd)} → {recipient.country} — this action is recorded
                            </div>
                            <input
                                type="text"
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                placeholder="Decision note (optional, recorded in audit log)…"
                                disabled={submitting}
                                className="pt-input"
                            />
                            {error && (
                                <div className="pt-num text-[11px] text-[var(--pt-red-bright)]">{error}</div>
                            )}
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handleConfirm}
                                    disabled={submitting}
                                    className={`pt-btn ${confirming === "approve" ? "pt-btn-success" : "pt-btn-danger"}`}
                                >
                                    {submitting ? "Committing…" : `Confirm ${confirming}`}
                                </button>
                                <button
                                    onClick={() => {
                                        setConfirming(null);
                                        setError(null);
                                    }}
                                    disabled={submitting}
                                    className="pt-btn"
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div>
                            <PolicyBar proposalId={proposal.proposal_id} />
                            <div className="flex items-center gap-2">
                                <button onClick={() => setConfirming("approve")} className="pt-btn pt-btn-success">
                                    ✓ Approve
                                </button>
                                <button onClick={() => setConfirming("reject")} className="pt-btn pt-btn-danger">
                                    ✕ Reject
                                </button>
                                <span className="ml-auto pt-num text-[9.5px] text-[var(--pt-text-faint)]">
                                    CREATED {formatTimestamp(proposal.created_at)}
                                </span>
                            </div>
                        </div>
                    )
                ) : (
                    <div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-num text-[10px] text-[var(--pt-text-faint)]">
                            <span>
                                DECIDED {formatTimestamp(proposal.decided_at)}
                                {proposal.decided_by ? ` BY ${proposal.decided_by.toUpperCase()}` : ""}
                            </span>
                            {proposal.decision_note && (
                                <span className="text-[var(--pt-text-dim)]">“{proposal.decision_note}”</span>
                            )}
                        </div>
                        <ProvenanceReceipt proposalId={proposal.proposal_id} />
                    </div>
                )}
            </div>
        </div>
    );
}
