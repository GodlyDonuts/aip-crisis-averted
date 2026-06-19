"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
    decideReallocationProposal,
    getFoundryStatus,
    getReallocationAudit,
    getReallocationProposals,
    regenerateReallocationProposals,
    type AuditEvent,
    type FoundryStatus,
    type ReallocationProposal,
    type ReallocationProposalsResponse,
} from "@/lib/api";
import { CommandBar } from "@/components/console/CommandBar";
import { ProposalCard } from "@/components/Operations/ProposalCard";
import { AuditLog } from "@/components/Operations/AuditLog";
import { StatusTabs, type StatusFilter } from "@/components/Operations/StatusTabs";
import { EM_DASH, formatScore, formatUsd } from "@/components/Operations/format";

function Stat({
    label,
    value,
    sub,
    accent,
}: {
    label: string;
    value: React.ReactNode;
    sub?: React.ReactNode;
    accent?: boolean;
}) {
    return (
        <div className="px-5 py-4 min-w-0">
            <div className="pt-label">{label}</div>
            <div
                className={`pt-num text-[26px] leading-tight font-semibold tabular-nums mt-1.5 ${accent ? "text-[var(--pt-blue-bright)]" : "text-[var(--pt-text)]"
                    }`}
            >
                {value}
            </div>
            {sub && (
                <div className="pt-num text-[9.5px] tracking-[0.12em] uppercase text-[var(--pt-text-faint)] mt-1">
                    {sub}
                </div>
            )}
        </div>
    );
}

export default function OperationsPage() {
    const [data, setData] = useState<ReallocationProposalsResponse | null>(null);
    const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [regenerating, setRegenerating] = useState(false);
    const [filter, setFilter] = useState<StatusFilter>("all");

    const [foundry, setFoundry] = useState<FoundryStatus | null>(null);

    const refreshFoundry = useCallback(async () => {
        try {
            setFoundry(await getFoundryStatus());
        } catch {
            // Status pill is non-critical.
        }
    }, []);

    const refreshAudit = useCallback(async () => {
        try {
            const audit = await getReallocationAudit();
            setAuditEvents(audit.events);
        } catch {
            // Audit log is non-critical; keep whatever we have.
        }
        refreshFoundry();
    }, [refreshFoundry]);

    const loadData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [proposals] = await Promise.all([
                getReallocationProposals(),
                refreshAudit(),
            ]);
            setData(proposals);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to load proposals");
        } finally {
            setLoading(false);
        }
    }, [refreshAudit]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    async function handleRegenerate() {
        setRegenerating(true);
        setError(null);
        try {
            const res = await regenerateReallocationProposals();
            setData(res);
            await refreshAudit();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Regeneration failed");
        } finally {
            setRegenerating(false);
        }
    }

    const handleDecide = useCallback(
        async (proposalId: string, decision: "approve" | "reject", note?: string) => {
            const updated = await decideReallocationProposal(proposalId, decision, note);
            setData((prev) =>
                prev
                    ? {
                        ...prev,
                        proposals: prev.proposals.map((p) =>
                            p.proposal_id === proposalId ? updated : p
                        ),
                    }
                    : prev
            );
            await refreshAudit();
            // The Foundry ledger commit is async on the backend — poll once
            // more so the transaction RID appears without a manual refresh.
            setTimeout(refreshFoundry, 4000);
        },
        [refreshAudit, refreshFoundry]
    );

    const proposals = useMemo(() => data?.proposals ?? [], [data]);

    const metrics = useMemo(() => {
        const pending = proposals.filter((p) => p.status === "pending");
        const approved = proposals.filter((p) => p.status === "approved");
        const rejected = proposals.filter((p) => p.status === "rejected");
        const totalProposed = [...pending, ...approved].reduce(
            (sum, p) => sum + (p.amount_usd ?? 0),
            0
        );
        return {
            totalProposed,
            pendingCount: pending.length,
            approvedCount: approved.length,
            rejectedCount: rejected.length,
        };
    }, [proposals]);

    const counts = useMemo<Record<StatusFilter, number>>(
        () => ({
            all: proposals.length,
            pending: metrics.pendingCount,
            approved: metrics.approvedCount,
            rejected: metrics.rejectedCount,
        }),
        [proposals.length, metrics]
    );

    const visibleProposals = useMemo(
        () =>
            filter === "all"
                ? proposals
                : proposals.filter((p) => p.status === filter),
        [proposals, filter]
    );

    const equityDeltaPct =
        data && data.equity_score_before && data.equity_score_after
            ? ((data.equity_score_after - data.equity_score_before) /
                data.equity_score_before) *
            100
            : null;

    return (
        <div className="min-h-screen flex flex-col pt-shell">
            <CommandBar active="operations" />

            <main className="flex-1 w-full">
                <div className="max-w-[1600px] mx-auto px-6 lg:px-10 py-8 space-y-6">
                    {/* Title row */}
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div>
                            <div className="pt-num text-[9.5px] tracking-[0.28em] uppercase text-[var(--pt-text-faint)]">
                                Operations Module · Reallocation
                            </div>
                            <h1 className="text-[22px] font-semibold tracking-tight text-[var(--pt-text)] mt-1">
                                Decision Center
                            </h1>
                            <p className="text-[12px] text-[var(--pt-text-dim)] mt-1 max-w-2xl">
                                Reallocations the agent staged, applied as governed ontology
                                actions with a human in the loop. The deterministic engine
                                selects every number — the agent proposes, and analysts hold
                                sole approval authority.
                            </p>
                        </div>
                        <div className="flex items-center gap-3">
                            {data && (
                                <span className="pt-tag">
                                    Cycle {data.year}
                                    {data.generated_at
                                        ? ` · Generated ${new Date(data.generated_at)
                                            .toISOString()
                                            .replace("T", " ")
                                            .slice(0, 16)}Z`
                                        : ""}
                                </span>
                            )}
                            <button
                                onClick={handleRegenerate}
                                disabled={regenerating || loading}
                                className="pt-btn pt-btn-primary"
                            >
                                {regenerating ? "Running Engine…" : "⟳ Regenerate"}
                            </button>
                        </div>
                    </div>

                    {/* Loading / error states */}
                    {loading ? (
                        <div className="pt-panel min-h-[400px] flex flex-col items-center justify-center gap-3">
                            <span className="pt-live-dot bg-[var(--pt-blue-bright)]" />
                            <div className="pt-label">Proposal sync in progress</div>
                        </div>
                    ) : error && !data ? (
                        <div className="pt-panel min-h-[400px] flex flex-col items-center justify-center gap-4">
                            <span className="pt-tag pt-tag-red">Engine link failure</span>
                            <div className="text-[12px] text-[var(--pt-text-dim)] max-w-md text-center">
                                {error}
                            </div>
                            <button onClick={loadData} className="pt-btn">
                                Retry
                            </button>
                        </div>
                    ) : (
                        <>
                            {error && (
                                <div className="pt-panel border-[rgba(231,106,110,0.4)] px-4 py-2 pt-num text-[11px] text-[var(--pt-red-bright)]">
                                    {error}
                                </div>
                            )}

                            {/* Stat strip */}
                            <div className="pt-panel grid grid-cols-2 lg:grid-cols-4 divide-x divide-[var(--pt-border)]">
                                <Stat
                                    label="Total Proposed Capital"
                                    value={formatUsd(metrics.totalProposed)}
                                    sub={`${proposals.length} proposals · cycle ${data?.year ?? EM_DASH}`}
                                    accent
                                />
                                <Stat
                                    label="Pending Review"
                                    value={metrics.pendingCount}
                                    sub="Require analyst decision"
                                />
                                <Stat
                                    label="Decided"
                                    value={
                                        <>
                                            <span className="text-[var(--pt-green-bright)]">
                                                {metrics.approvedCount}
                                            </span>
                                            <span className="text-[var(--pt-text-faint)] mx-1.5 text-[18px]">
                                                /
                                            </span>
                                            <span className="text-[var(--pt-red-bright)]">
                                                {metrics.rejectedCount}
                                            </span>
                                        </>
                                    }
                                    sub="Approved / Rejected"
                                />
                                <Stat
                                    label="Portfolio Equity Score"
                                    value={
                                        data &&
                                            (data.equity_score_before != null ||
                                                data.equity_score_after != null) ? (
                                            <>
                                                {formatScore(data.equity_score_before, 3)}
                                                <span className="text-[var(--pt-text-faint)] mx-1.5 text-[18px]">
                                                    →
                                                </span>
                                                <span className="text-[var(--pt-green-bright)]">
                                                    {formatScore(data.equity_score_after, 3)}
                                                </span>
                                            </>
                                        ) : (
                                            EM_DASH
                                        )
                                    }
                                    sub={
                                        equityDeltaPct != null
                                            ? `▲ ${equityDeltaPct.toFixed(1)}% · severity-weighted √coverage utility`
                                            : "severity-weighted √coverage utility"
                                    }
                                />
                            </div>

                            {/* Main grid: proposals + audit log */}
                            <div className="grid grid-cols-12 gap-5 items-start">
                                <div className="col-span-12 xl:col-span-8 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <StatusTabs
                                            active={filter}
                                            counts={counts}
                                            onChange={setFilter}
                                        />
                                        <span className="pt-num text-[9.5px] uppercase tracking-[0.18em] text-[var(--pt-text-faint)]">
                                            Sorted: pending first · amount desc
                                        </span>
                                    </div>

                                    {visibleProposals.length === 0 ? (
                                        <div className="pt-panel px-6 py-16 text-center">
                                            <div className="pt-label">
                                                {proposals.length === 0
                                                    ? "No proposals generated"
                                                    : `No ${filter} proposals`}
                                            </div>
                                            {proposals.length === 0 && (
                                                <p className="text-[12px] text-[var(--pt-text-dim)] mt-3">
                                                    Run the funding-equity engine to generate
                                                    reallocation proposals.
                                                </p>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                            {visibleProposals.map((proposal: ReallocationProposal) => (
                                                <ProposalCard
                                                    key={proposal.proposal_id}
                                                    proposal={proposal}
                                                    onDecide={handleDecide}
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="col-span-12 xl:col-span-4 xl:sticky xl:top-[80px]">
                                    <AuditLog events={auditEvents} foundry={foundry} />
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </main>
        </div>
    );
}
