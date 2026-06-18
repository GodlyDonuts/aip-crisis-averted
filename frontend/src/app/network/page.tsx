"use client";

import { useEffect, useMemo, useState } from "react";
import { CommandBar } from "@/components/console/CommandBar";
import { ForceGraph, NODE_STYLE } from "@/components/Network/ForceGraph";
import { getEntityGraph, type GraphResponse, type GraphNode } from "@/lib/api";

const YEARS = [2022, 2023, 2024, 2025, 2026];

export default function NetworkPage() {
    const [year, setYear] = useState<number | null>(null);
    const [topN, setTopN] = useState(14);
    const [graph, setGraph] = useState<GraphResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [hiddenTypes, setHiddenTypes] = useState<Set<string>>(new Set());

    // Graph filtered by hidden node types (drop nodes + any edges touching them)
    const filtered = useMemo(() => {
        if (!graph) return null;
        if (hiddenTypes.size === 0) return graph;
        const nodes = graph.nodes.filter((n) => !hiddenTypes.has(n.type));
        const keep = new Set(nodes.map((n) => n.id));
        const edges = graph.edges.filter((e) => keep.has(e.source) && keep.has(e.target));
        return { ...graph, nodes, edges };
    }, [graph, hiddenTypes]);

    useEffect(() => {
        let live = true;
        setLoading(true);
        setError(null);
        getEntityGraph(year ?? undefined, topN)
            .then((g) => {
                if (!live) return;
                setGraph(g);
                if (year == null) setYear(g.year);
            })
            .catch((e) => live && setError(String(e?.message ?? e)))
            .finally(() => live && setLoading(false));
        return () => {
            live = false;
        };
    }, [year, topN]);

    const selectedNode = useMemo(
        () => filtered?.nodes.find((n) => n.id === selected) ?? null,
        [filtered, selected]
    );

    const connections = useMemo(() => {
        if (!filtered || !selected) return [];
        const out: { node: GraphNode; rel: string }[] = [];
        const byId = new Map(filtered.nodes.map((n) => [n.id, n]));
        filtered.edges.forEach((e) => {
            if (e.source === selected && byId.has(e.target))
                out.push({ node: byId.get(e.target)!, rel: e.rel });
            else if (e.target === selected && byId.has(e.source))
                out.push({ node: byId.get(e.source)!, rel: e.rel });
        });
        return out;
    }, [filtered, selected]);

    return (
        <div className="pt-shell h-screen flex flex-col overflow-hidden">
            <CommandBar active="network" />

            <div className="flex-1 flex min-h-0">
                {/* Graph canvas */}
                <div className="flex-1 relative min-w-0">
                    {/* Floating header */}
                    <div className="absolute top-4 left-4 z-10 max-w-md pointer-events-none">
                        <div className="pt-label mb-1">Entity Resolution · Fused Ontology</div>
                        <h1 className="text-[20px] font-bold text-[var(--pt-text)]">Network Graph</h1>
                        <p className="text-[11px] text-[var(--pt-text-dim)] mt-1 leading-relaxed">
                            Countries, crises, response plans, conflicts, chokepoints, trade
                            lanes and commodities as one linked graph — the same object model
                            the platform reasons over. Drag nodes; click to trace links.
                        </p>
                    </div>

                    {/* Controls */}
                    <div className="absolute top-4 right-4 z-10 flex flex-col items-end gap-2">
                        <div className="flex">
                            {YEARS.map((y) => (
                                <button
                                    key={y}
                                    onClick={() => setYear(y)}
                                    className={`pt-num px-2.5 py-1 text-[10px] border border-[var(--pt-border)] -ml-px first:ml-0 backdrop-blur-md ${y === year
                                        ? "bg-[var(--pt-blue-ghost)] text-[var(--pt-blue-bright)] border-[var(--pt-blue)] relative z-10"
                                        : "bg-[var(--pt-bg-deep)]/60 text-[var(--pt-text-faint)]"
                                        }`}
                                >
                                    {y}
                                </button>
                            ))}
                        </div>
                        <div className="flex items-center gap-2 bg-[var(--pt-bg-deep)]/60 backdrop-blur-md border border-[var(--pt-border)] px-2.5 py-1">
                            <span className="pt-label">Depth</span>
                            <input
                                type="range"
                                min={6}
                                max={28}
                                value={topN}
                                onChange={(e) => setTopN(Number(e.target.value))}
                                className="w-24 accent-[var(--pt-blue)]"
                            />
                            <span className="pt-num text-[10px] text-[var(--pt-text-dim)] w-6">{topN}</span>
                        </div>
                    </div>

                    {/* Legend — click a type to toggle it */}
                    <div className="absolute bottom-4 left-4 z-10 flex flex-wrap gap-x-3 gap-y-1.5 max-w-lg bg-[var(--pt-bg-deep)]/55 backdrop-blur-md border border-[var(--pt-border)] px-3 py-2">
                        {Object.entries(NODE_STYLE).map(([k, v]) => {
                            const hidden = hiddenTypes.has(k);
                            return (
                                <button
                                    key={k}
                                    onClick={() =>
                                        setHiddenTypes((prev) => {
                                            const next = new Set(prev);
                                            next.has(k) ? next.delete(k) : next.add(k);
                                            return next;
                                        })
                                    }
                                    className={`flex items-center gap-1.5 transition-opacity ${hidden ? "opacity-35" : ""}`}
                                    title={hidden ? `Show ${v.label}` : `Hide ${v.label}`}
                                >
                                    <span
                                        className="w-2.5 h-2.5 rounded-full"
                                        style={{ background: v.color }}
                                    />
                                    <span className={`pt-num text-[9px] uppercase tracking-wider ${hidden ? "line-through text-[var(--pt-text-faint)]" : "text-[var(--pt-text-dim)]"}`}>
                                        {v.label}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Stats */}
                    {filtered && (
                        <div className="absolute bottom-4 right-4 z-10 flex gap-4 bg-[var(--pt-bg-deep)]/55 backdrop-blur-md border border-[var(--pt-border)] px-3 py-2">
                            <Stat label="Nodes" value={filtered.nodes.length} />
                            <Stat label="Links" value={filtered.edges.length} />
                            <Stat label="Year" value={filtered.year} mono />
                        </div>
                    )}

                    {error && (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <div className="pt-panel p-4 text-[12px] text-[var(--pt-red-bright)]">
                                {error} — is the backend running on :8000?
                            </div>
                        </div>
                    )}
                    {loading && !graph && (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <span className="pt-num text-[11px] text-[var(--pt-text-faint)] animate-pulse">
                                Resolving entity graph…
                            </span>
                        </div>
                    )}

                    {filtered && (
                        <ForceGraph
                            nodes={filtered.nodes}
                            edges={filtered.edges}
                            selectedId={selected}
                            onSelect={setSelected}
                        />
                    )}
                </div>

                {/* Inspector */}
                <aside className="w-[320px] shrink-0 border-l border-[var(--pt-border)] bg-[var(--pt-surface)] overflow-y-auto pt-scroll">
                    {selectedNode ? (
                        <NodeInspector node={selectedNode} connections={connections} onSelect={setSelected} />
                    ) : (
                        <div className="p-5">
                            <div className="pt-label mb-2">Inspector</div>
                            <p className="text-[12px] text-[var(--pt-text-dim)] leading-relaxed">
                                Select any node to trace its links across the fused ontology.
                                A response plan in one country can be traced to the crises it
                                funds; a chokepoint to the lanes that depend on it.
                            </p>
                            <div className="mt-4 grid grid-cols-2 gap-px bg-[var(--pt-border)] border border-[var(--pt-border)]">
                                {graph &&
                                    Object.entries(graph.type_counts).map(([k, v]) => (
                                        <div key={k} className="bg-[var(--pt-surface)] px-3 py-2">
                                            <div className="flex items-center gap-1.5 mb-1">
                                                <span
                                                    className="w-2 h-2 rounded-full"
                                                    style={{ background: NODE_STYLE[k]?.color }}
                                                />
                                                <span className="pt-label">{NODE_STYLE[k]?.label ?? k}</span>
                                            </div>
                                            <div className="pt-num text-[16px] text-[var(--pt-text)]">{v}</div>
                                        </div>
                                    ))}
                            </div>
                        </div>
                    )}
                </aside>
            </div>
        </div>
    );
}

function Stat({ label, value, mono }: { label: string; value: number; mono?: boolean }) {
    return (
        <div>
            <div className="pt-label">{label}</div>
            <div className={`text-[14px] text-[var(--pt-text)] ${mono ? "pt-num" : "pt-num"}`}>
                {value}
            </div>
        </div>
    );
}

function NodeInspector({
    node,
    connections,
    onSelect,
}: {
    node: GraphNode;
    connections: { node: GraphNode; rel: string }[];
    onSelect: (id: string) => void;
}) {
    const style = NODE_STYLE[node.type] ?? NODE_STYLE.commodity;
    const fields = Object.entries(node).filter(
        ([k]) => !["id", "type", "label"].includes(k)
    );
    return (
        <div className="p-5">
            <div className="flex items-center gap-2 mb-1">
                <span className="w-3 h-3 rounded-full" style={{ background: style.color }} />
                <span className="pt-label" style={{ color: style.color }}>
                    {style.label}
                </span>
            </div>
            <h2 className="text-[16px] font-bold text-[var(--pt-text)] leading-tight">
                {node.label}
            </h2>

            {fields.length > 0 && (
                <div className="mt-4 space-y-1.5">
                    {fields.map(([k, v]) => (
                        <div key={k} className="flex items-center justify-between gap-3 text-[11px]">
                            <span className="pt-label">{k.replace(/_/g, " ")}</span>
                            <span className="pt-num text-[var(--pt-text-dim)] text-right truncate max-w-[60%]">
                                {formatVal(v)}
                            </span>
                        </div>
                    ))}
                </div>
            )}

            <div className="mt-5">
                <div className="pt-label mb-2">Linked entities · {connections.length}</div>
                <div className="space-y-1">
                    {connections.map(({ node: n, rel }, i) => {
                        const s = NODE_STYLE[n.type] ?? NODE_STYLE.commodity;
                        return (
                            <button
                                key={`${n.id}-${i}`}
                                onClick={() => onSelect(n.id)}
                                className="w-full flex items-center gap-2 py-1.5 px-2 hover:bg-[var(--pt-surface-2)] transition-colors text-left border-b border-[var(--pt-border)] last:border-0"
                            >
                                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: s.color }} />
                                <span className="pt-num text-[9px] uppercase text-[var(--pt-text-faint)] w-16 shrink-0">
                                    {rel}
                                </span>
                                <span className="text-[11px] text-[var(--pt-text-dim)] truncate">
                                    {n.label}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

function formatVal(v: unknown): string {
    if (typeof v === "number") {
        if (Math.abs(v) >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
        if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
        if (!Number.isInteger(v)) return v.toFixed(2);
        return String(v);
    }
    if (typeof v === "boolean") return v ? "yes" : "no";
    return String(v);
}
