"use client";

import { useEffect, useRef, useCallback } from "react";
import type { GraphNode, GraphEdge } from "@/lib/api";

export const NODE_STYLE: Record<
    string,
    { color: string; label: string }
> = {
    country: { color: "#4c90f0", label: "Country" },
    crisis: { color: "#e76a6e", label: "Crisis" },
    conflict: { color: "#ec9358", label: "Conflict" },
    chokepoint: { color: "#fbd065", label: "Chokepoint" },
    plan: { color: "#72ca9b", label: "Response Plan" },
    lane: { color: "#8f6fd6", label: "Trade Lane" },
    commodity: { color: "#9aa7b4", label: "Commodity" },
};

interface Pt {
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    fixed: boolean;
}

function nodeRadius(n: GraphNode): number {
    switch (n.type) {
        case "country":
            return 7 + (Number(n.cti) || 0.3) * 11;
        case "conflict":
            return 6 + (Number(n.intensity) || 0.5) * 8;
        case "chokepoint":
            return 6 + (Number(n.criticality) || 0.4) * 9;
        case "crisis":
            return 4 + ((Number(n.severity) || 3) / 5) * 6;
        case "lane":
            return 6;
        case "plan":
            return 5;
        default:
            return 4.5;
    }
}

/**
 * Self-contained force-directed graph on canvas. O(n²) repulsion is fine
 * for the ~60-node fused entity graph and keeps the bundle dependency-free.
 */
/** Sorted edge key so undirected edges match regardless of direction. */
export function edgeKey(a: string, b: string): string {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function ForceGraph({
    nodes,
    edges,
    selectedId,
    onSelect,
    pathNodes,
    pathEdgeKeys,
}: {
    nodes: GraphNode[];
    edges: GraphEdge[];
    selectedId: string | null;
    onSelect: (id: string | null) => void;
    pathNodes?: Set<string>;
    pathEdgeKeys?: Set<string>;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // Path-highlight state read live by the render loop without restarting it.
    const pathNodesRef = useRef<Set<string> | undefined>(pathNodes);
    pathNodesRef.current = pathNodes;
    const pathEdgeKeysRef = useRef<Set<string> | undefined>(pathEdgeKeys);
    pathEdgeKeysRef.current = pathEdgeKeys;
    const wrapRef = useRef<HTMLDivElement>(null);
    const posRef = useRef<Map<string, Pt>>(new Map());
    const rafRef = useRef<number>(0);
    const dragRef = useRef<string | null>(null);
    const hoverRef = useRef<string | null>(null);
    const sizeRef = useRef({ w: 800, h: 600 });

    // Adjacency for highlight
    const adj = useRef<Map<string, Set<string>>>(new Map());

    // Seed positions when graph changes
    useEffect(() => {
        const pos = new Map<string, Pt>();
        const { w, h } = sizeRef.current;
        const cx = w / 2;
        const cy = h / 2;
        nodes.forEach((n, i) => {
            const angle = (i / Math.max(nodes.length, 1)) * Math.PI * 2;
            // Countries pulled toward center; satellites ring out
            const ring = n.type === "country" ? 0.28 : 0.42;
            const jitter = ((i * 37) % 60) - 30;
            pos.set(n.id, {
                x: cx + Math.cos(angle) * (Math.min(w, h) * ring + jitter),
                y: cy + Math.sin(angle) * (Math.min(w, h) * ring + jitter),
                vx: 0,
                vy: 0,
                r: nodeRadius(n),
                fixed: false,
            });
        });
        posRef.current = pos;

        const a = new Map<string, Set<string>>();
        edges.forEach((e) => {
            if (!a.has(e.source)) a.set(e.source, new Set());
            if (!a.has(e.target)) a.set(e.target, new Set());
            a.get(e.source)!.add(e.target);
            a.get(e.target)!.add(e.source);
        });
        adj.current = a;
    }, [nodes, edges]);

    // Resize observer
    useEffect(() => {
        const wrap = wrapRef.current;
        if (!wrap) return;
        const ro = new ResizeObserver(() => {
            const r = wrap.getBoundingClientRect();
            sizeRef.current = { w: r.width, h: r.height };
            const canvas = canvasRef.current;
            if (canvas) {
                const dpr = window.devicePixelRatio || 1;
                canvas.width = r.width * dpr;
                canvas.height = r.height * dpr;
                canvas.style.width = `${r.width}px`;
                canvas.style.height = `${r.height}px`;
            }
        });
        ro.observe(wrap);
        return () => ro.disconnect();
    }, []);

    // Simulation + render loop
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d")!;
        const nodeById = new Map(nodes.map((n) => [n.id, n]));

        const step = () => {
            const pos = posRef.current;
            const { w, h } = sizeRef.current;
            // Bias the cluster centre right + down so it clears the title/legend overlays
            const cx = w * 0.54;
            const cy = h * 0.56;
            const REPULSE = 4600;
            const SPRING = 0.013;
            const SPRING_LEN = 74;
            const GRAVITY = 0.022;
            const DAMP = 0.86;

            const arr = Array.from(pos.entries());
            // Repulsion (O(n²))
            for (let i = 0; i < arr.length; i++) {
                const [, p] = arr[i];
                for (let j = i + 1; j < arr.length; j++) {
                    const [, q] = arr[j];
                    let dx = p.x - q.x;
                    let dy = p.y - q.y;
                    let d2 = dx * dx + dy * dy;
                    if (d2 < 1) d2 = 1;
                    const f = REPULSE / d2;
                    const d = Math.sqrt(d2);
                    const fx = (dx / d) * f;
                    const fy = (dy / d) * f;
                    p.vx += fx;
                    p.vy += fy;
                    q.vx -= fx;
                    q.vy -= fy;
                }
            }
            // Springs
            edges.forEach((e) => {
                const p = pos.get(e.source);
                const q = pos.get(e.target);
                if (!p || !q) return;
                const dx = q.x - p.x;
                const dy = q.y - p.y;
                const d = Math.sqrt(dx * dx + dy * dy) || 1;
                const f = (d - SPRING_LEN) * SPRING;
                const fx = (dx / d) * f;
                const fy = (dy / d) * f;
                p.vx += fx;
                p.vy += fy;
                q.vx -= fx;
                q.vy -= fy;
            });
            // Gravity + integrate
            pos.forEach((p) => {
                if (p.fixed) {
                    p.vx = 0;
                    p.vy = 0;
                    return;
                }
                p.vx += (cx - p.x) * GRAVITY;
                p.vy += (cy - p.y) * GRAVITY;
                p.vx *= DAMP;
                p.vy *= DAMP;
                p.x += p.vx;
                p.y += p.vy;
                p.x = Math.max(p.r + 4, Math.min(w - p.r - 4, p.x));
                p.y = Math.max(p.r + 4, Math.min(h - p.r - 4, p.y));
            });

            // ── Render ──
            const dpr = window.devicePixelRatio || 1;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);

            const sel = selectedId;
            const hov = hoverRef.current;
            const focus = sel || hov;
            const neighbors = focus ? adj.current.get(focus) : null;
            const pNodes = pathNodesRef.current;
            const pEdges = pathEdgeKeysRef.current;
            const pathMode = !!pNodes && pNodes.size > 0;

            // Edges
            edges.forEach((e) => {
                const p = pos.get(e.source);
                const q = pos.get(e.target);
                if (!p || !q) return;
                ctx.beginPath();
                ctx.moveTo(p.x, p.y);
                ctx.lineTo(q.x, q.y);
                if (pathMode) {
                    const onPath = pEdges?.has(edgeKey(e.source, e.target));
                    ctx.strokeStyle = onPath ? "rgba(251,208,101,0.9)" : "rgba(151,166,181,0.05)";
                    ctx.lineWidth = onPath ? 2.2 : 0.6;
                } else {
                    const lit = focus && (e.source === focus || e.target === focus);
                    ctx.strokeStyle = lit
                        ? "rgba(76,144,240,0.55)"
                        : focus
                            ? "rgba(151,166,181,0.05)"
                            : "rgba(151,166,181,0.13)";
                    ctx.lineWidth = lit ? 1.4 : 0.7;
                }
                ctx.stroke();
            });

            // Nodes
            pos.forEach((p, id) => {
                const n = nodeById.get(id);
                if (!n) return;
                const style = NODE_STYLE[n.type] ?? NODE_STYLE.commodity;
                const onPath = pathMode && pNodes!.has(id);
                const isFocus = pathMode ? false : id === focus;
                const isNeighbor = pathMode ? false : neighbors?.has(id);
                const dim = pathMode ? !onPath : focus && !isFocus && !isNeighbor;

                ctx.globalAlpha = dim ? 0.18 : 1;
                // glow for focus / path nodes
                if (isFocus || onPath) {
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.r + 6, 0, Math.PI * 2);
                    ctx.fillStyle = (onPath ? "#fbd065" : style.color) + "22";
                    ctx.fill();
                }
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fillStyle = style.color;
                ctx.fill();
                ctx.lineWidth = isFocus || onPath ? 2 : 1;
                ctx.strokeStyle = onPath ? "#fbd065" : isFocus ? "#fff" : "rgba(13,17,23,0.85)";
                ctx.stroke();

                // Labels: countries always; others on focus/neighbor/path.
                const showLabel = n.type === "country" || isFocus || isNeighbor || onPath;
                if (showLabel && !dim) {
                    ctx.globalAlpha = isFocus || isNeighbor || onPath ? 1 : 0.8;
                    ctx.font = `${n.type === "country" || onPath ? 600 : 400} ${n.type === "country" ? 11 : 9.5
                        }px var(--font-geist-mono), monospace`;
                    ctx.fillStyle = isFocus || onPath
                        ? "#fff"
                        : n.type === "country"
                            ? "#dde6ee"
                            : "#98a6b5";
                    ctx.textAlign = "center";
                    const lbl = String(n.label).length > 22 ? String(n.label).slice(0, 20) + "…" : String(n.label);
                    ctx.fillText(lbl, p.x, p.y - p.r - 4);
                }
                ctx.globalAlpha = 1;
            });

            rafRef.current = requestAnimationFrame(step);
        };

        rafRef.current = requestAnimationFrame(step);
        return () => cancelAnimationFrame(rafRef.current);
    }, [nodes, edges, selectedId]);

    // Pointer interaction
    const pick = useCallback((clientX: number, clientY: number): string | null => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        const x = clientX - rect.left;
        const y = clientY - rect.top;
        let best: string | null = null;
        let bestD = Infinity;
        posRef.current.forEach((p, id) => {
            const dx = p.x - x;
            const dy = p.y - y;
            const d = dx * dx + dy * dy;
            if (d < (p.r + 5) * (p.r + 5) && d < bestD) {
                bestD = d;
                best = id;
            }
        });
        return best;
    }, []);

    return (
        <div ref={wrapRef} className="relative w-full h-full">
            <canvas
                ref={canvasRef}
                className="block w-full h-full cursor-grab active:cursor-grabbing"
                onMouseDown={(e) => {
                    const id = pick(e.clientX, e.clientY);
                    dragRef.current = id;
                    if (id) {
                        const p = posRef.current.get(id);
                        if (p) p.fixed = true;
                    }
                }}
                onMouseMove={(e) => {
                    const canvas = canvasRef.current!;
                    const rect = canvas.getBoundingClientRect();
                    if (dragRef.current) {
                        const p = posRef.current.get(dragRef.current);
                        if (p) {
                            p.x = e.clientX - rect.left;
                            p.y = e.clientY - rect.top;
                        }
                    } else {
                        const id = pick(e.clientX, e.clientY);
                        if (id !== hoverRef.current) {
                            hoverRef.current = id;
                            canvas.style.cursor = id ? "pointer" : "grab";
                        }
                    }
                }}
                onMouseUp={(e) => {
                    const wasDrag = dragRef.current;
                    if (wasDrag) {
                        const p = posRef.current.get(wasDrag);
                        if (p) p.fixed = false;
                    }
                    const id = pick(e.clientX, e.clientY);
                    if (id && id === wasDrag) onSelect(id === selectedId ? null : id);
                    else if (!id) onSelect(null);
                    dragRef.current = null;
                }}
                onMouseLeave={() => {
                    dragRef.current = null;
                    hoverRef.current = null;
                }}
            />
        </div>
    );
}
