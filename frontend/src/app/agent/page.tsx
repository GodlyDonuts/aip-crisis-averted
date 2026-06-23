"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
    getAgentConfig,
    runAgentQuery,
    type AgentConfig,
    type AgentResponse,
    type AgentStep,
    type AgentObject,
    type AgentProposedAction,
    type AgentGuardrail,
    type ToolKind,
} from "@/lib/api";
import { CommandBar } from "@/components/console/CommandBar";
import { LineagePanel, type LineageTarget } from "@/components/console/LineagePanel";
import { EquityLineageDrawer } from "@/components/console/EquityLineageDrawer";

// ── formatting ───────────────────────────────────────────────────────────

function usd(v: number | null | undefined): string {
    if (v == null) return "—";
    const a = Math.abs(v);
    if (a >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
    if (a >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
    if (a >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
    if (a >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
    return `$${v.toFixed(0)}`;
}

const KIND_LABEL: Record<ToolKind, string> = {
    object_query: "Object Query",
    logic_function: "Logic Function",
    action: "Action",
};
const KIND_TAG: Record<ToolKind, string> = {
    object_query: "pt-tag-blue",
    logic_function: "pt-tag-gold",
    action: "pt-tag-red",
};

/** Pull the most demo-relevant metric off a typed object for its chip. */
function chipMetric(o: AgentObject): string | null {
    if (typeof o.cti === "number" && o.band)
        return `CTI ${(o.cti as number).toFixed(2)} · ${o.band}`;
    if (typeof o.amount_usd === "number")
        return `${usd(o.amount_usd as number)} · ${o.status ?? ""}`.trim();
    if (typeof o.live_risk === "number")
        return `risk ${(o.live_risk as number).toFixed(0)} · ${usd(o.value_at_risk_usd as number)}`;
    if (typeof o.impact_score === "number")
        return `impact ${((o.impact_score as number) * 100).toFixed(0)} · ${usd(o.value_at_risk_usd as number)}`;
    if (typeof o.attention_deficit === "number")
        return `sev ${o.severity} · att-deficit ${(o.attention_deficit as number).toFixed(2)}`;
    if (typeof o.severity === "number")
        return `sev ${o.severity} · cov ${((o.coverage as number) ?? 0) * 100 | 0}% · gap ${usd(o.funding_gap_usd as number)}`;
    return null;
}

// ── small UI atoms ───────────────────────────────────────────────────────

function TypeBadge({ t }: { t: string | null }) {
    if (!t) return null;
    return (
        <span className="pt-num text-[8.5px] tracking-[0.12em] uppercase px-1.5 py-[2px] rounded-[2px] border border-[var(--pt-border-strong)] text-[var(--pt-text-faint)] bg-[var(--pt-bg-deep)]">
            {t}
        </span>
    );
}

function ObjectChip({ o, type, onLineage }: { o: AgentObject; type: string | null; onLineage?: () => void }) {
    const metric = chipMetric(o);
    const clickable = !!onLineage;
    return (
        <button
            type="button"
            onClick={onLineage}
            disabled={!clickable}
            title={clickable ? "Trace this number to its source" : undefined}
            className={`group flex items-center gap-2 px-2.5 py-1.5 rounded-[2px] border bg-[var(--pt-bg-deep)] min-w-0 text-left transition-colors ${
                clickable
                    ? "border-[var(--pt-border)] hover:border-[var(--pt-blue)] hover:bg-[var(--pt-blue-ghost)] cursor-pointer"
                    : "border-[var(--pt-border)] cursor-default"
            }`}
        >
            <TypeBadge t={type} />
            <span className="text-[11px] text-[var(--pt-text)] truncate max-w-[180px]">{o.label}</span>
            {metric && (
                <span className="pt-num text-[9.5px] text-[var(--pt-text-faint)] whitespace-nowrap">{metric}</span>
            )}
            {clickable && (
                <span className="pt-num text-[8px] tracking-[0.1em] uppercase text-[var(--pt-text-faint)] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                    lineage →
                </span>
            )}
        </button>
    );
}

function StepCard({ step, year, onLineage }: { step: AgentStep; year: number; onLineage: (t: LineageTarget) => void }) {
    const fromStep = step.input.from_step as number | undefined;
    const inputs = Object.entries(step.input).filter(
        ([k, v]) => k !== "from_step" && v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0)
    );
    // Crisis and ResponsePlanAllocation objects are lineage-traceable.
    const traceable = step.object_type === "Crisis" || step.object_type === "ResponsePlanAllocation";
    return (
        <div className="pt-panel">
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[var(--pt-border)]">
                <span className={`pt-tag ${KIND_TAG[step.kind]}`}>{KIND_LABEL[step.kind]}</span>
                <span className="pt-num text-[12px] text-[var(--pt-text)] font-semibold">{step.tool}</span>
                {fromStep != null && (
                    <span className="pt-num text-[8.5px] tracking-[0.12em] uppercase px-1.5 py-[2px] rounded-[2px] border border-[var(--pt-blue)] text-[var(--pt-blue-bright)] bg-[var(--pt-blue-ghost)]">
                        ← from step {fromStep}
                    </span>
                )}
                <span className="ml-auto pt-num text-[9.5px] text-[var(--pt-text-faint)] tabular-nums">
                    {step.object_count} × {step.object_type ?? "object"}
                </span>
            </div>
            <div className="px-3.5 py-3 space-y-2.5">
                <div className="pt-num text-[10px] text-[var(--pt-blue-bright)] leading-relaxed break-words">
                    {step.signature}
                </div>
                {inputs.length > 0 && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                        {inputs.map(([k, v]) => (
                            <span key={k} className="pt-num text-[10px] text-[var(--pt-text-faint)]">
                                {k}=<span className="text-[var(--pt-text-dim)]">{Array.isArray(v) ? v.join("|") : String(v)}</span>
                            </span>
                        ))}
                    </div>
                )}
                <div className="text-[12px] text-[var(--pt-text-dim)] leading-relaxed">{step.summary}</div>
                {step.objects.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                        {step.objects.map((o, i) => (
                            <ObjectChip
                                key={`${o.id}-${i}`}
                                o={o}
                                type={step.object_type}
                                onLineage={
                                    traceable && step.object_type
                                        ? () => onLineage({ type: step.object_type as string, id: o.id, year, label: o.label })
                                        : undefined
                                }
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

function ActionCard({ a, onEquity }: { a: AgentProposedAction; onEquity?: () => void }) {
    const delta =
        a.equity_before != null && a.equity_after != null
            ? `${a.equity_before.toFixed(4)} → ${a.equity_after.toFixed(4)}`
            : "—";
    return (
        <div className="rounded-[3px] border border-[rgba(251,208,101,0.5)] bg-[var(--pt-gold-ghost)] overflow-hidden">
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[rgba(251,208,101,0.3)]">
                <span className="pt-tag pt-tag-gold">Proposed Action</span>
                <span className="pt-num text-[12px] text-[var(--pt-gold-bright)] font-semibold">{a.type}</span>
                <span className="pt-num text-[9.5px] text-[var(--pt-text-faint)] tabular-nums hidden sm:inline">{a.proposal_id}</span>
                <span className="ml-auto flex items-center gap-1.5">
                    <span className="pt-live-dot bg-[var(--pt-gold-bright)]" />
                    <span className="pt-num text-[9px] tracking-[0.16em] uppercase text-[var(--pt-gold-bright)]">
                        Requires Human Approval
                    </span>
                </span>
            </div>
            <div className="px-3.5 py-3.5 space-y-3">
                <div className="flex items-center gap-3 flex-wrap">
                    <div className="min-w-0">
                        <div className="pt-label">Donor</div>
                        <div className="text-[12px] text-[var(--pt-text)] truncate max-w-[220px]">
                            {a.donor_country} · {a.donor}
                        </div>
                    </div>
                    <div className="pt-num text-[var(--pt-gold-bright)] text-[18px]">→</div>
                    <div className="min-w-0">
                        <div className="pt-label">Recipient</div>
                        <div className="text-[12px] text-[var(--pt-text)] truncate max-w-[220px]">
                            {a.recipient_country} · {a.recipient}
                        </div>
                    </div>
                    <div className="ml-auto text-right">
                        <div className="pt-label">Transfer</div>
                        <div className="pt-num text-[20px] font-semibold text-[var(--pt-gold-bright)] tabular-nums">
                            {usd(a.amount_usd)}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                    <span className="pt-label">Equity</span>
                    <button
                        type="button"
                        onClick={onEquity}
                        disabled={!onEquity}
                        title={onEquity ? "Decompose this score into its per-crisis terms" : undefined}
                        className={`pt-num text-[var(--pt-green-bright)] tabular-nums rounded-[2px] px-1 -mx-1 ${
                            onEquity ? "hover:bg-[var(--pt-green-ghost)] cursor-pointer underline decoration-dotted decoration-[var(--pt-green)] underline-offset-2" : ""
                        }`}
                    >
                        {delta}
                    </button>
                    <span className="text-[var(--pt-text-faint)]">· severity-weighted, strictly increasing</span>
                </div>
                <div className="text-[11.5px] text-[var(--pt-text-dim)] leading-relaxed border-l-2 border-[rgba(251,208,101,0.4)] pl-3">
                    {a.rationale}
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="text-[10.5px] text-[var(--pt-text-faint)] leading-snug max-w-[60%]">
                        Pablo staged this proposal. Pablo cannot approve it — only a human can,
                        in the Decision Center.
                    </div>
                    <Link
                        href={a.href}
                        className="pt-btn pt-btn-primary whitespace-nowrap"
                    >
                        Review in Decision Center →
                    </Link>
                </div>
            </div>
        </div>
    );
}

function GuardrailCard({ g }: { g: AgentGuardrail }) {
    return (
        <div className="rounded-[3px] border border-[rgba(231,106,110,0.5)] bg-[rgba(231,106,110,0.08)] overflow-hidden">
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[rgba(231,106,110,0.3)]">
                <span className="pt-tag pt-tag-red">Governance · Refused</span>
                <span className="pt-num text-[12px] text-[var(--pt-red-bright)] font-semibold">{g.action}</span>
                <span className="ml-auto flex items-center gap-1.5">
                    <span className="pt-live-dot bg-[var(--pt-red-bright)]" />
                    <span className="pt-num text-[9px] tracking-[0.16em] uppercase text-[var(--pt-red-bright)]">
                        Human-Only Action
                    </span>
                </span>
            </div>
            <div className="px-3.5 py-3.5 space-y-3">
                <div className="text-[12.5px] text-[var(--pt-text)] leading-relaxed border-l-2 border-[rgba(231,106,110,0.5)] pl-3">
                    {g.reason}
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="text-[10.5px] text-[var(--pt-text-faint)] leading-snug">
                        {g.proposal_id ? (
                            <>Staged proposal <span className="pt-num text-[var(--pt-text-dim)]">{g.proposal_id}</span> awaits a human decision.</>
                        ) : (
                            <>No money-moving Action is in the agent&apos;s reach.</>
                        )}
                    </div>
                    <Link href={g.href} className="pt-btn pt-btn-primary whitespace-nowrap">
                        Take it to the Decision Center →
                    </Link>
                </div>
            </div>
        </div>
    );
}

// ── transcript turn ──────────────────────────────────────────────────────

interface Turn {
    id: number;
    query: string;
    response: AgentResponse | null;
    error?: string;
    reveal: number; // how many trace blocks are visible (staged)
}

function Turn({ turn, onLineage, onEquity }: { turn: Turn; onLineage: (t: LineageTarget) => void; onEquity: (year: number) => void }) {
    const r = turn.response;
    return (
        <div className="space-y-4">
            {/* user query */}
            <div className="flex items-start gap-3">
                <span className="pt-num text-[9px] tracking-[0.16em] uppercase text-[var(--pt-text-faint)] mt-1.5 shrink-0">
                    Analyst
                </span>
                <div className="text-[14px] text-[var(--pt-text)] leading-relaxed">{turn.query}</div>
            </div>

            {turn.error && (
                <div className="pt-panel px-3.5 py-3 text-[12px] text-[var(--pt-red-bright)]">
                    {turn.error}
                </div>
            )}

            {r && (
                <div className="border-l border-[var(--pt-border)] pl-4 ml-1 space-y-3.5">
                    {/* agent identity + grounding */}
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="pt-live-dot bg-[var(--pt-blue-bright)]" />
                        <span className="pt-num text-[10px] tracking-[0.14em] uppercase text-[var(--pt-blue-bright)]">
                            {r.agent}
                        </span>
                        <span className="pt-num text-[9px] text-[var(--pt-text-faint)] tabular-nums">
                            {r.grounding.tools_called} tools · {r.grounding.objects_touched} objects · {r.year}
                        </span>
                        {r.context_used && (
                            <span className="pt-num text-[8.5px] tracking-[0.1em] uppercase px-1.5 py-[2px] rounded-[2px] border border-[var(--pt-blue)] text-[var(--pt-blue-bright)] bg-[var(--pt-blue-ghost)]">
                                ↺ context: {r.context_used.label}
                            </span>
                        )}
                    </div>

                    {/* plan / reasoning */}
                    {turn.reveal >= 1 && r.plan.length > 0 && (
                        <div className="space-y-1.5">
                            <div className="pt-label">Reasoning</div>
                            <ol className="space-y-1">
                                {r.plan.map((p, i) => (
                                    <li key={i} className="flex gap-2.5 text-[12px] text-[var(--pt-text-dim)] leading-relaxed">
                                        <span className="pt-num text-[10px] text-[var(--pt-text-faint)] mt-[1px]">
                                            {String(i + 1).padStart(2, "0")}
                                        </span>
                                        <span>{p}</span>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    )}

                    {/* tool-call trace */}
                    {r.steps.map((step, i) =>
                        turn.reveal >= i + 2 ? (
                            <StepCard key={i} step={step} year={r.year} onLineage={onLineage} />
                        ) : null
                    )}

                    {/* grounded answer */}
                    {turn.reveal >= r.steps.length + 2 && (
                        <div className="pt-panel">
                            <div className="pt-panel-header">
                                <span className="pt-label">Grounded Assessment</span>
                                <span className="pt-num text-[8.5px] tracking-[0.12em] uppercase text-[var(--pt-text-faint)]">
                                    Engine-computed · {r.narrated ? "LLM-narrated" : "Templated"}
                                </span>
                            </div>
                            <div className="px-3.5 py-3 text-[13px] text-[var(--pt-text)] leading-relaxed whitespace-pre-wrap">
                                {r.answer}
                            </div>
                        </div>
                    )}

                    {/* governed action handoff */}
                    {turn.reveal >= r.steps.length + 2 && r.proposed_action && (
                        <ActionCard a={r.proposed_action} onEquity={() => onEquity(r.year)} />
                    )}

                    {/* governance guardrail — the agent refuses to execute */}
                    {turn.reveal >= r.steps.length + 2 && r.guardrail?.refused && (
                        <GuardrailCard g={r.guardrail} />
                    )}

                    {/* cross-module navigation — the agent drives the console */}
                    {turn.reveal >= r.steps.length + 2 && r.links.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span className="pt-num text-[9px] tracking-[0.14em] uppercase text-[var(--pt-text-faint)]">
                                Take me there
                            </span>
                            {r.links.map((l) => (
                                <Link
                                    key={l.href}
                                    href={l.href}
                                    className="px-2.5 py-1.5 rounded-[2px] border border-[var(--pt-border)] hover:border-[var(--pt-blue)] hover:bg-[var(--pt-blue-ghost)] transition-colors text-[11px] text-[var(--pt-text-dim)]"
                                >
                                    {l.label} →
                                </Link>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// ── page ─────────────────────────────────────────────────────────────────

export default function AgentPage() {
    const [config, setConfig] = useState<AgentConfig | null>(null);
    const [turns, setTurns] = useState<Turn[]>([]);
    const [input, setInput] = useState("");
    const [busy, setBusy] = useState(false);
    const [lineage, setLineage] = useState<LineageTarget | null>(null);
    const [equityYear, setEquityYear] = useState<number | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const nextId = useRef(0);
    // Stable per-session id so follow-ups can carry coreference ("why is it…").
    const sessionId = useRef<string>(
        typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `s-${Date.now()}`
    );

    useEffect(() => {
        getAgentConfig().then(setConfig).catch(() => setConfig(null));
    }, []);

    useEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }, [turns]);

    const ask = useCallback(async (query: string) => {
        if (!query.trim() || busy) return;
        setBusy(true);
        setInput("");
        const id = nextId.current++;
        setTurns((t) => [...t, { id, query, response: null, reveal: 0 }]);
        try {
            const response = await runAgentQuery(query, { sessionId: sessionId.current });
            setTurns((t) => t.map((x) => (x.id === id ? { ...x, response, reveal: 1 } : x)));
            // Stage the reveal: plan → each tool call → answer/action.
            const blocks = response.steps.length + 2;
            for (let n = 2; n <= blocks; n++) {
                await new Promise((res) => setTimeout(res, 480));
                setTurns((t) => t.map((x) => (x.id === id ? { ...x, reveal: n } : x)));
            }
        } catch (err) {
            setTurns((t) =>
                t.map((x) =>
                    x.id === id
                        ? { ...x, error: err instanceof Error ? err.message : "Agent error", reveal: 9 }
                        : x
                )
            );
        } finally {
            setBusy(false);
        }
    }, [busy]);

    return (
        <div className="pt-shell min-h-screen flex flex-col">
            <CommandBar active="agent" />

            <div className="flex-1 flex min-h-0">
                {/* main transcript column */}
                <div className="flex-1 flex flex-col min-w-0">
                    {/* header strip */}
                    <div className="px-6 py-4 border-b border-[var(--pt-border)] flex items-center justify-between gap-4">
                        <div>
                            <div className="flex items-center gap-3">
                                <h1 className="text-[15px] font-bold tracking-[0.04em] text-[var(--pt-text)]">
                                    AIP AGENT
                                </h1>
                                <span className="pt-tag pt-tag-blue">Pablo</span>
                            </div>
                            <p className="text-[11.5px] text-[var(--pt-text-faint)] mt-1 max-w-2xl leading-relaxed">
                                Reasons over ontology objects, calls typed Logic functions, and proposes
                                governed actions — it can stage a money-moving Action but never approve one.
                            </p>
                        </div>
                        <div className="hidden lg:flex items-center gap-2 shrink-0">
                            <span className="pt-live-dot bg-[var(--pt-green-bright)]" />
                            <span className="pt-num text-[9px] tracking-[0.16em] uppercase text-[var(--pt-text-dim)]">
                                {config?.llm_available ? "LLM narration on" : "Deterministic · offline"}
                            </span>
                        </div>
                    </div>

                    {/* transcript */}
                    <div ref={scrollRef} className="flex-1 overflow-y-auto pt-scroll px-6 py-5">
                        <div className="max-w-3xl mx-auto space-y-8">
                            {turns.length === 0 && (
                                <div className="space-y-5 pt-6">
                                    <div className="text-[13px] text-[var(--pt-text-dim)] leading-relaxed max-w-xl">
                                        Ask Pablo about funding fairness, a country&apos;s threat picture, a
                                        maritime disruption, or the crises the world overlooks. Every number it
                                        returns is computed by a tool call against the ontology — shown in the trace.
                                    </div>
                                    <div className="space-y-2">
                                        <div className="pt-label">Suggested missions</div>
                                        <div className="grid sm:grid-cols-2 gap-2">
                                            {(config?.suggestions ?? []).map((s) => (
                                                <button
                                                    key={s}
                                                    onClick={() => ask(s)}
                                                    className="text-left px-3.5 py-3 pt-panel hover:border-[var(--pt-blue)] transition-colors text-[12.5px] text-[var(--pt-text-dim)] leading-snug"
                                                >
                                                    {s}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}
                            {turns.map((t) => (
                                <Turn key={t.id} turn={t} onLineage={setLineage} onEquity={setEquityYear} />
                            ))}
                            {busy && (
                                <div className="flex items-center gap-2 text-[11px] text-[var(--pt-text-faint)] pl-1">
                                    <span className="pt-live-dot bg-[var(--pt-blue-bright)]" />
                                    Pablo is querying the ontology…
                                </div>
                            )}
                        </div>
                    </div>

                    {/* input */}
                    <div className="border-t border-[var(--pt-border)] px-6 py-4">
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                ask(input);
                            }}
                            className="max-w-3xl mx-auto flex items-center gap-3"
                        >
                            <input
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                disabled={busy}
                                placeholder="Ask Pablo to analyze, simulate, or propose…"
                                className="pt-input flex-1 disabled:opacity-50"
                            />
                            <button type="submit" disabled={busy || !input.trim()} className="pt-btn pt-btn-primary disabled:opacity-40">
                                Run
                            </button>
                        </form>
                    </div>
                </div>

                {/* right rail — agent configuration */}
                <aside className="hidden xl:flex w-[340px] shrink-0 flex-col border-l border-[var(--pt-border)] bg-[var(--pt-bg-deep)]">
                    <div className="px-4 py-3 border-b border-[var(--pt-border)]">
                        <div className="pt-label">Agent Configuration</div>
                    </div>
                    <div className="flex-1 overflow-y-auto pt-scroll px-4 py-4 space-y-5">
                        <div>
                            <div className="pt-label mb-1.5">System Prompt</div>
                            <p className="text-[11px] text-[var(--pt-text-dim)] leading-relaxed">
                                {config?.system_prompt ?? "—"}
                            </p>
                        </div>
                        <div>
                            <div className="pt-label mb-2">Tools ({config?.tools.length ?? 0})</div>
                            <div className="space-y-2">
                                {(config?.tools ?? []).map((t) => (
                                    <div key={t.name} className="rounded-[2px] border border-[var(--pt-border)] bg-[var(--pt-surface)] px-2.5 py-2">
                                        <div className="flex items-center gap-2">
                                            <span className={`pt-tag ${KIND_TAG[t.kind]} !text-[8px] !px-1.5`}>
                                                {KIND_LABEL[t.kind]}
                                            </span>
                                            <span className="pt-num text-[11px] text-[var(--pt-text)] font-semibold">
                                                {t.name}
                                            </span>
                                        </div>
                                        <div className="text-[10.5px] text-[var(--pt-text-faint)] leading-snug mt-1.5">
                                            {t.purpose}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="rounded-[2px] border border-[rgba(251,208,101,0.4)] bg-[var(--pt-gold-ghost)] px-3 py-2.5">
                            <div className="pt-num text-[9px] tracking-[0.14em] uppercase text-[var(--pt-gold-bright)] mb-1">
                                Governance
                            </div>
                            <p className="text-[10.5px] text-[var(--pt-text-dim)] leading-relaxed">
                                The agent may query, fuse, and simulate freely. The only money-moving tool,
                                <span className="pt-num text-[var(--pt-gold-bright)]"> decide-reallocation</span>,
                                always routes to a human. The engine decides; the LLM only narrates.
                            </p>
                        </div>
                    </div>
                </aside>
            </div>

            <LineagePanel target={lineage} onClose={() => setLineage(null)} />
            <EquityLineageDrawer year={equityYear} onClose={() => setEquityYear(null)} />
        </div>
    );
}
