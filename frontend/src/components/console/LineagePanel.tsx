"use client";

import { useEffect, useState } from "react";
import { getLineage, type LineageResponse, type LineageDerivation } from "@/lib/api";

export interface LineageTarget {
  type: string;
  id: string;
  year: number;
  label?: string;
}

function usd(v: unknown): string {
  if (typeof v !== "number") return "—";
  const a = Math.abs(v);
  if (a >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

/** Render a derivation's value in its most legible form. */
function fmtValue(d: LineageDerivation): string {
  if (typeof d.value === "boolean") return d.value ? "true" : "false";
  if (d.value == null) return "—";
  if (d.field.endsWith("_usd")) return usd(d.value);
  if (d.field === "coverage") return `${(d.value * 100).toFixed(1)}%`;
  if (d.field === "percent_funding") return `${d.value}%`;
  return String(d.value);
}

const KIND_TAG: Record<LineageDerivation["kind"], string> = {
  ingested: "pt-tag-blue",
  aggregation: "pt-tag-gold",
  derived: "pt-tag-green",
};
const KIND_LABEL: Record<LineageDerivation["kind"], string> = {
  ingested: "Ingested",
  aggregation: "Aggregation",
  derived: "Derived",
};

export function LineagePanel({
  target,
  onClose,
}: {
  target: LineageTarget | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<LineageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!target) return;
    setData(null);
    setError(null);
    setLoading(true);
    getLineage(target.type, target.id, target.year)
      .then((d) => setData(d))
      .catch((e) => setError(e instanceof Error ? e.message : "Lineage unavailable"))
      .finally(() => setLoading(false));
  }, [target]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!target) return null;

  return (
    <>
      {/* scrim */}
      <div
        className="fixed inset-0 z-40 bg-[rgba(2,6,12,0.55)] backdrop-blur-[1px]"
        onClick={onClose}
      />
      {/* drawer */}
      <aside className="fixed right-0 top-0 z-50 h-screen w-[min(440px,92vw)] flex flex-col border-l border-[var(--pt-border-strong)] bg-[var(--pt-bg-deep)] shadow-[-24px_0_60px_rgba(0,0,0,0.5)] pt-lineage-in">
        {/* header */}
        <div className="px-4 py-3 border-b border-[var(--pt-border)] flex items-center gap-2.5">
          <span className="pt-num text-[8.5px] tracking-[0.22em] uppercase text-[var(--pt-blue-bright)]">
            Data Lineage
          </span>
          <span className="pt-num text-[9px] text-[var(--pt-text-faint)] truncate">
            {data?.primary_key ?? `${target.type}:${target.id}`}
          </span>
          <button
            onClick={onClose}
            className="ml-auto text-[var(--pt-text-faint)] hover:text-[var(--pt-text)] text-[16px] leading-none px-1"
            aria-label="Close lineage"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto pt-scroll px-4 py-4 space-y-5">
          {loading && (
            <div className="flex items-center gap-2 text-[11px] text-[var(--pt-text-faint)]">
              <span className="pt-live-dot bg-[var(--pt-blue-bright)]" />
              Tracing lineage to source…
            </div>
          )}
          {error && (
            <div className="text-[12px] text-[var(--pt-red-bright)]">{error}</div>
          )}

          {data && (
            <>
              {/* object identity */}
              <div>
                <div className="text-[14px] text-[var(--pt-text)] font-semibold leading-tight">
                  {data.label}
                </div>
                <div className="pt-num text-[10px] text-[var(--pt-blue-bright)] mt-1">
                  {data.object_type}
                </div>
              </div>

              {/* live re-derivation — recomputed == published */}
              {data.verification && (
                <div
                  className={`rounded-[2px] border px-3 py-2.5 ${
                    data.verification.matches
                      ? "border-[rgba(114,202,155,0.4)] bg-[var(--pt-green-ghost)]"
                      : "border-[rgba(231,106,110,0.4)] bg-[rgba(231,106,110,0.1)]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`pt-num text-[12px] ${
                        data.verification.matches ? "text-[var(--pt-green-bright)]" : "text-[var(--pt-red-bright)]"
                      }`}
                    >
                      {data.verification.matches ? "✓" : "✕"}
                    </span>
                    <span className="pt-num text-[9px] tracking-[0.16em] uppercase text-[var(--pt-text-dim)]">
                      {data.verification.matches ? "Recomputed = Published" : "Mismatch detected"}
                    </span>
                  </div>
                  <div className="pt-num text-[10px] text-[var(--pt-text-faint)] leading-relaxed mt-1.5">
                    {data.verification.method}. Re-derived live from {data.upstream.length} source row
                    {data.upstream.length === 1 ? "" : "s"} — not stored.
                  </div>
                </div>
              )}

              {/* derivations — the heart of lineage */}
              <div className="space-y-2">
                <div className="pt-label">Field derivations</div>
                {data.derivations.map((d) => (
                  <div
                    key={d.field}
                    className="rounded-[2px] border border-[var(--pt-border)] bg-[var(--pt-surface)] px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`pt-tag ${KIND_TAG[d.kind]} !text-[8px] !px-1.5`}>
                        {KIND_LABEL[d.kind]}
                      </span>
                      <span className="pt-num text-[11px] text-[var(--pt-text)]">{d.field}</span>
                      <span className="ml-auto pt-num text-[12px] text-[var(--pt-text)] font-semibold tabular-nums">
                        {fmtValue(d)}
                      </span>
                    </div>
                    <div className="pt-num text-[10px] text-[var(--pt-text-faint)] leading-relaxed mt-1.5">
                      {d.formula}
                    </div>
                    {(d.source_column || d.depends_on) && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {d.source_column && (
                          <span className="pt-num text-[9px] text-[var(--pt-text-dim)] px-1.5 py-[1px] rounded-[2px] border border-[var(--pt-border)]">
                            col: {d.source_column}
                          </span>
                        )}
                        {(d.depends_on ?? []).map((dep) => (
                          <span
                            key={dep}
                            className="pt-num text-[9px] text-[var(--pt-text-dim)] px-1.5 py-[1px] rounded-[2px] border border-[var(--pt-border)]"
                          >
                            ← {dep}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* link traversal */}
              <div className="space-y-2">
                <div className="pt-label">
                  Link traversed · {data.link.traversed} object{data.link.traversed === 1 ? "" : "s"}
                </div>
                <div className="pt-num text-[10px] text-[var(--pt-text-dim)] leading-relaxed border-l-2 border-[var(--pt-blue)] pl-2.5">
                  {data.link.name}
                </div>
              </div>

              {/* upstream objects (the source rows) */}
              {data.upstream.length > 0 && (
                <div className="space-y-2">
                  <div className="pt-label">Upstream objects</div>
                  {data.upstream.map((u) => (
                    <div
                      key={u.primary_key}
                      className="rounded-[2px] border border-[var(--pt-border)] bg-[var(--pt-bg-deep)] px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="pt-num text-[9px] text-[var(--pt-text-faint)]">
                          {u.object_type}
                        </span>
                        <span className="text-[11px] text-[var(--pt-text-dim)] truncate">
                          {u.label}
                        </span>
                      </div>
                      {(u.requirements_usd != null || u.severity != null) && (
                        <div className="flex items-center gap-3 mt-1 pt-num text-[9.5px] text-[var(--pt-text-faint)] tabular-nums">
                          {u.requirements_usd != null && <span>req {usd(u.requirements_usd)}</span>}
                          {u.funding_usd != null && <span>fund {usd(u.funding_usd)}</span>}
                          {u.percent_funding != null && <span>{u.percent_funding}%</span>}
                          {u.severity != null && <span>sev {u.severity}</span>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* source provenance */}
              <div className="space-y-2">
                <div className="pt-label">Source</div>
                <div className="pt-num text-[10px] text-[var(--pt-text-dim)]">
                  {data.source.dataset} · {data.source.rows_contributing} row
                  {data.source.rows_contributing === 1 ? "" : "s"}
                </div>
                <div className="space-y-1">
                  {data.source.providers.map((p) => (
                    <div key={p.signal} className="flex items-baseline gap-2">
                      <span className="pt-num text-[9px] text-[var(--pt-text-faint)] w-[120px] shrink-0">
                        {p.signal}
                      </span>
                      <span className="text-[10px] text-[var(--pt-text-dim)]">{p.provider}</span>
                    </div>
                  ))}
                </div>
                <div className="pt-num text-[9px] text-[var(--pt-text-faint)] leading-relaxed pt-1 border-t border-[var(--pt-border)]">
                  {data.source.note}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
