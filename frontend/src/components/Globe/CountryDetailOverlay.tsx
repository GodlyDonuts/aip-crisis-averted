"use client";

/**
 * CountryDetailOverlay
 *
 * Right-side panel that appears when a country is selected (click on globe polygon).
 * Two sections:
 *   1. Crisis cards -- severity, funding, coverage, oversight for each crisis
 *   2. Project B2B breakdown -- fetched on demand, flags outliers, benchmarking
 */

import { useMemo, useState, useEffect, useCallback } from "react";
import { useGlobeContext } from "@/context/GlobeContext";
import {
  type GlobeCountry,
  type Crisis,
  type B2BProject,
  type BenchmarkNeighbor,
  getGlobeB2B,
  benchmarkProject,
} from "@/lib/api";
import { CountryBrief } from "./CountryBrief";

const SEVERITY_TAGS: Record<string, { tag: string; border: string }> = {
  "Very High": { tag: "pt-tag-red", border: "rgba(231,106,110,0.4)" },
  "High": { tag: "pt-tag-orange", border: "rgba(236,147,88,0.4)" },
  "Medium": { tag: "pt-tag-gold", border: "rgba(251,208,101,0.4)" },
  "Low": { tag: "pt-tag-green", border: "rgba(114,202,155,0.4)" },
  "Very Low": { tag: "pt-tag-green", border: "rgba(114,202,155,0.4)" },
};

const PANEL_BG = { background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" } as const;

function formatCompact(v: number | null | undefined): string {
  if (v === null || v === undefined) return "--";
  if (Math.abs(v) >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function CoverageBar({ pct }: { pct: number }) {
  const clamped = Math.min(100, Math.max(0, pct));
  const color =
    clamped >= 60
      ? "var(--pt-green-bright)"
      : clamped >= 30
        ? "var(--pt-gold-bright)"
        : "var(--pt-red-bright)";
  return (
    <div className="pt-bar w-full">
      <span
        className="transition-all duration-500"
        style={{ width: `${clamped}%`, background: color }}
      />
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="pt-label">{label}</p>
      <p className="pt-num text-[13px] text-[var(--pt-text)] mt-0.5">{value}</p>
    </div>
  );
}

// -- Crisis Card --

function CrisisCard({ crisis, index }: { crisis: Crisis; index: number }) {
  const sev = SEVERITY_TAGS[crisis.severity_class] ?? SEVERITY_TAGS["Medium"];
  return (
    <div
      className="pt-panel p-4 space-y-3"
      style={{ borderColor: sev.border, background: "rgba(151,166,181,0.04)" }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-[var(--pt-text)] leading-snug">
            {crisis.crisis_name || `Crisis ${index + 1}`}
          </p>
          <div className="flex items-center gap-2 mt-1.5">
            <span className={`pt-tag ${sev.tag}`}>{crisis.severity_class}</span>
            <span className="pt-num text-[9.5px] uppercase tracking-[0.12em] text-[var(--pt-text-faint)]">
              Severity {crisis.acaps_severity?.toFixed(1) ?? "--"}
            </span>
            {crisis.has_hrp && <span className="pt-tag pt-tag-blue">HRP</span>}
          </div>
        </div>
        {crisis.crisis_rank != null && crisis.crisis_rank > 0 && (
          <span className="shrink-0 pt-num text-[11px] text-[var(--pt-text-faint)]">
            #{crisis.crisis_rank}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
        <Metric label="People in Need" value={formatCompact(crisis.people_in_need)} />
        <Metric label="Target Beneficiaries" value={formatCompact(crisis.target_beneficiaries)} />
        <Metric label="Funding Planned" value={`$${formatCompact(crisis.requirements_usd)}`} />
        <Metric label="Funding Received" value={`$${formatCompact(crisis.funding_usd)}`} />
        <Metric label="Severity Score" value={crisis.acaps_severity?.toFixed(1) ?? "--"} />
        <Metric label="B2B Ratio" value={crisis.b2b_ratio != null ? crisis.b2b_ratio.toFixed(3) : "--"} />
        <Metric label="Oversight Score" value={crisis.oversight_score != null ? crisis.oversight_score.toFixed(2) : "--"} />
        <Metric label="Coverage" value={`${crisis.funding_coverage_pct?.toFixed(1) ?? "--"}%`} />
      </div>
      {crisis.funding_coverage_pct != null && <CoverageBar pct={crisis.funding_coverage_pct} />}
    </div>
  );
}

// -- Project Card with outlier flag --

function ProjectCard({
  project,
  onBenchmark,
}: {
  project: B2BProject;
  onBenchmark: (code: string) => void;
}) {
  const isOutlier = project.is_outlier;
  return (
    <div
      className="pt-panel p-3 space-y-2"
      style={
        isOutlier
          ? { borderColor: "rgba(251,208,101,0.4)", background: "var(--pt-gold-ghost)" }
          : { background: "rgba(151,166,181,0.03)" }
      }
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-[var(--pt-text)] leading-snug truncate">
            {project.project_name ?? project.project_code ?? "Unknown"}
          </p>
          <p className="pt-num text-[9.5px] uppercase tracking-[0.1em] text-[var(--pt-text-faint)] mt-0.5">
            {project.cluster ?? "No cluster"} | {project.project_code}
          </p>
        </div>
        {isOutlier && <span className="shrink-0 pt-tag pt-tag-gold">Outlier</span>}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div>
          <p className="pt-label">B2B</p>
          <p
            className="pt-num text-[12px]"
            style={{ color: isOutlier ? "var(--pt-gold-bright)" : "var(--pt-text-dim)" }}
          >
            {project.b2b_ratio?.toFixed(3) ?? "--"}
          </p>
        </div>
        <div>
          <p className="pt-label">Cluster Median</p>
          <p className="pt-num text-[12px] text-[var(--pt-text-faint)]">
            {project.cluster_median_b2b?.toFixed(3) ?? "--"}
          </p>
        </div>
        <div>
          <p className="pt-label">Budget</p>
          <p className="pt-num text-[12px] text-[var(--pt-text-dim)]">
            ${formatCompact(project.requested_funds)}
          </p>
        </div>
      </div>

      {/* B2B percentile bar */}
      {project.b2b_percentile != null && (
        <div className="flex items-center gap-2">
          <div className="pt-bar flex-1">
            <span
              className="transition-all duration-500"
              style={{
                width: `${Math.min(100, project.b2b_percentile * 100)}%`,
                background: isOutlier ? "var(--pt-gold-bright)" : "var(--pt-blue-bright)",
              }}
            />
          </div>
          <span className="pt-num text-[9.5px] text-[var(--pt-text-faint)] w-8 text-right">
            P{(project.b2b_percentile * 100).toFixed(0)}
          </span>
        </div>
      )}

      {project.project_code && (
        <button
          type="button"
          onClick={() => onBenchmark(project.project_code!)}
          className="pt-btn w-full mt-1"
        >
          Find comparable projects
        </button>
      )}
    </div>
  );
}

// -- Benchmark Results --

function BenchmarkResults({
  insight,
  neighbors,
  onClose,
}: {
  insight: string;
  neighbors: BenchmarkNeighbor[];
  onClose: () => void;
}) {
  return (
    <div
      className="pt-panel p-4 space-y-3"
      style={{ borderColor: "rgba(76,144,240,0.45)", background: "var(--pt-blue-ghost)" }}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="pt-label" style={{ color: "var(--pt-blue-bright)" }}>
          Benchmark Comparison
        </p>
        <button
          type="button"
          onClick={onClose}
          className="pt-num text-[10px] uppercase tracking-[0.12em] text-[var(--pt-text-faint)] hover:text-[var(--pt-text-dim)]"
        >
          close
        </button>
      </div>
      <p className="text-[12px] text-[var(--pt-text-dim)] leading-relaxed">{insight}</p>
      {neighbors.length > 0 && (
        <div className="space-y-2">
          <p className="pt-label">Comparable Projects</p>
          {neighbors.map((n, i) => (
            <div
              key={n.project_code ?? i}
              className="flex items-center justify-between gap-2 px-3 py-2.5 pt-panel"
              style={{ background: "rgba(151,166,181,0.04)" }}
            >
              <div className="min-w-0 flex-1">
                <p className="text-[12px] text-[var(--pt-text)] truncate">
                  {n.project_name ?? n.project_code}
                </p>
                <p className="pt-num text-[9.5px] uppercase tracking-[0.1em] text-[var(--pt-text-faint)]">
                  {n.country_name ?? n.iso3} | {n.cluster}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="pt-num text-[12px] text-[var(--pt-text-dim)]">
                  B2B {n.b2b_ratio?.toFixed(3) ?? "--"}
                </p>
                {n.b2b_delta != null && (
                  <p
                    className="pt-num text-[9.5px]"
                    style={{
                      color: n.b2b_delta > 0 ? "var(--pt-green-bright)" : "var(--pt-red-bright)",
                    }}
                  >
                    {n.b2b_delta > 0 ? "+" : ""}
                    {n.b2b_delta.toFixed(3)}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// -- Main Overlay --

interface CountryDetailOverlayProps {
  countries: GlobeCountry[];
}

export default function CountryDetailOverlay({ countries }: CountryDetailOverlayProps) {
  const { selectedCountry, setSelectedCountry, filters } = useGlobeContext();

  // B2B project data (fetched on demand)
  const [projects, setProjects] = useState<B2BProject[]>([]);
  const [b2bSummary, setB2bSummary] = useState<{
    weighted_b2b: number | null;
    median_b2b: number | null;
    total_projects: number;
    outlier_count: number;
  } | null>(null);
  const [b2bLoading, setB2bLoading] = useState(false);
  const [showProjects, setShowProjects] = useState(false);

  // Benchmark state
  const [benchmarkResult, setBenchmarkResult] = useState<{
    insight: string;
    neighbors: BenchmarkNeighbor[];
  } | null>(null);
  const [benchmarkLoading, setBenchmarkLoading] = useState(false);

  const country = useMemo(() => {
    if (!selectedCountry) return null;
    return countries.find((c) => c.iso3 === selectedCountry) ?? null;
  }, [selectedCountry, countries]);

  // Reset state when country changes
  useEffect(() => {
    setProjects([]);
    setB2bSummary(null);
    setShowProjects(false);
    setBenchmarkResult(null);
  }, [selectedCountry]);

  // Fetch B2B data when projects section is expanded
  useEffect(() => {
    if (!showProjects || !selectedCountry || projects.length > 0) return;
    let cancelled = false;
    setB2bLoading(true);
    getGlobeB2B(selectedCountry, filters.year)
      .then((res) => {
        if (cancelled) return;
        setProjects(res.projects ?? []);
        setB2bSummary(res.summary);
      })
      .catch((err) => console.error("Failed to fetch B2B data:", err))
      .finally(() => { if (!cancelled) setB2bLoading(false); });
    return () => { cancelled = true; };
  }, [showProjects, selectedCountry, filters.year, projects.length]);

  const handleBenchmark = useCallback(async (projectCode: string) => {
    setBenchmarkLoading(true);
    setBenchmarkResult(null);
    try {
      const res = await benchmarkProject(projectCode);
      setBenchmarkResult({ insight: res.insight, neighbors: res.neighbors });
    } catch (err) {
      console.error("Benchmark failed:", err);
      setBenchmarkResult({ insight: "Benchmark unavailable.", neighbors: [] });
    } finally {
      setBenchmarkLoading(false);
    }
  }, []);

  // Compute overlooked ranking: sort all countries by avg oversight_score descending.
  // Must be above the early return to satisfy React's Rules of Hooks.
  const overlookedRank = useMemo(() => {
    if (!selectedCountry || countries.length === 0) return null;
    const scored = countries
      .filter((c) => (c.crises ?? []).length > 0)
      .map((c) => {
        const avg =
          c.crises.reduce((sum, cr) => sum + (cr.oversight_score ?? 0), 0) /
          c.crises.length;
        return { iso3: c.iso3, avg };
      })
      .sort((a, b) => b.avg - a.avg);
    const idx = scored.findIndex((s) => s.iso3 === selectedCountry);
    if (idx === -1) return null;
    return { rank: idx + 1, total: scored.length };
  }, [selectedCountry, countries]);

  if (!country) return null;

  const crises = country.crises ?? [];
  // people_in_need and funding_usd are country-level metrics duplicated
  // across every crisis row; use max to de-duplicate instead of summing
  const totalPeopleInNeed = Math.max(0, ...crises.map((c) => c.people_in_need ?? 0));
  const totalFunding = Math.max(0, ...crises.map((c) => c.funding_usd ?? 0));
  const outlierProjects = projects.filter((p) => p.is_outlier);

  return (
    <div
      className="pt-panel absolute top-[78px] right-4 z-30 w-[420px] max-h-[calc(100vh-94px)] flex flex-col backdrop-blur-md shadow-2xl overflow-hidden"
      style={PANEL_BG}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-3 border-b border-[var(--pt-border)]">
        <div>
          <p className="text-[16px] font-semibold tracking-tight text-[var(--pt-text)]">
            {country.country_name}
          </p>
          <p className="pt-num text-[9.5px] uppercase tracking-[0.18em] text-[var(--pt-text-faint)] mt-1">
            {country.iso3} · {crises.length} crisis{crises.length !== 1 ? "es" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelectedCountry(null)}
          className="shrink-0 mt-0.5 w-6 h-6 flex items-center justify-center rounded-[2px] border border-transparent text-[var(--pt-text-faint)] hover:text-[var(--pt-text)] hover:border-[var(--pt-border-strong)] hover:bg-[var(--pt-surface-2)] transition-colors"
          aria-label="Close panel"
        >
          ×
        </button>
      </div>

      {/* Summary bar */}
      <div className="grid grid-cols-4 divide-x divide-[var(--pt-border)] border-b border-[var(--pt-border)]">
        <div className="px-3 py-2.5 min-w-0">
          <p className="pt-label">In Need</p>
          <p className="pt-num text-[14px] font-semibold text-[var(--pt-text)] mt-0.5">
            {formatCompact(totalPeopleInNeed)}
          </p>
        </div>
        <div className="px-3 py-2.5 min-w-0">
          <p className="pt-label">Funding</p>
          <p className="pt-num text-[14px] font-semibold text-[var(--pt-blue-bright)] mt-0.5">
            ${formatCompact(totalFunding)}
          </p>
        </div>
        <div className="px-3 py-2.5 min-w-0">
          <p className="pt-label">Crises</p>
          <p className="pt-num text-[14px] font-semibold text-[var(--pt-text)] mt-0.5">
            {crises.length}
          </p>
        </div>
        {overlookedRank ? (
          <div className="px-3 py-2.5 min-w-0">
            <p className="pt-label">Overlooked</p>
            <p className="pt-num text-[14px] font-semibold text-[var(--pt-text)] mt-0.5">
              #{overlookedRank.rank}
              <span className="text-[10px] text-[var(--pt-text-faint)]"> /{overlookedRank.total}</span>
            </p>
          </div>
        ) : (
          <div className="px-3 py-2.5" />
        )}
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 pt-scroll">
        {/* Section: synthesized intelligence assessment */}
        {selectedCountry && <CountryBrief iso3={selectedCountry} year={filters.year} />}

        {/* Section: Crises */}
        <div className="space-y-3">
          <p className="pt-label">Crisis Details</p>
          {crises.length > 0 ? (
            crises.map((crisis, idx) => (
              <CrisisCard key={`${crisis.crisis_id ?? 'crisis'}-${idx}`} crisis={crisis} index={idx} />
            ))
          ) : (
            <p className="text-[12px] text-[var(--pt-text-faint)] text-center py-4">No crisis data.</p>
          )}
        </div>

        {/* Section: Projects (expandable) */}
        <div className="space-y-3 border-t border-[var(--pt-border)] pt-4">
          <button
            type="button"
            onClick={() => setShowProjects(!showProjects)}
            className="w-full flex items-center justify-between pt-label hover:text-[var(--pt-text-dim)] transition-colors"
          >
            <span className="flex items-center gap-2">
              Project-Level B2B Analysis
              {b2bSummary && (
                <span className="pt-tag pt-tag-gold">
                  {b2bSummary.outlier_count} outlier{b2bSummary.outlier_count !== 1 ? "s" : ""}
                </span>
              )}
            </span>
            <span className="pt-num text-[var(--pt-text-faint)]">{showProjects ? "▾" : "▸"}</span>
          </button>

          {showProjects && (
            <>
              {b2bLoading && (
                <p className="pt-num text-[10px] uppercase tracking-[0.14em] text-[var(--pt-text-faint)] text-center py-4">
                  Loading projects…
                </p>
              )}

              {!b2bLoading && b2bSummary && (
                <div className="grid grid-cols-3 gap-3 px-1">
                  <div>
                    <p className="pt-label">Weighted B2B</p>
                    <p className="pt-num text-[12px] text-[var(--pt-text-dim)]">
                      {b2bSummary.weighted_b2b?.toFixed(3) ?? "--"}
                    </p>
                  </div>
                  <div>
                    <p className="pt-label">Median B2B</p>
                    <p className="pt-num text-[12px] text-[var(--pt-text-dim)]">
                      {b2bSummary.median_b2b?.toFixed(3) ?? "--"}
                    </p>
                  </div>
                  <div>
                    <p className="pt-label">Projects</p>
                    <p className="pt-num text-[12px] text-[var(--pt-text-dim)]">{b2bSummary.total_projects}</p>
                  </div>
                </div>
              )}

              {/* Outliers first */}
              {outlierProjects.length > 0 && (
                <div className="space-y-2">
                  <p className="pt-label" style={{ color: "var(--pt-gold-bright)" }}>
                    Flagged Projects ({outlierProjects.length})
                  </p>
                  {outlierProjects.map((p, i) => (
                    <ProjectCard
                      key={p.project_code ?? i}
                      project={p}
                      onBenchmark={handleBenchmark}
                    />
                  ))}
                </div>
              )}

              {/* Normal projects */}
              {projects.filter((p) => !p.is_outlier).length > 0 && (
                <div className="space-y-2">
                  <p className="pt-label">
                    Other Projects ({projects.filter((p) => !p.is_outlier).length})
                  </p>
                  {projects
                    .filter((p) => !p.is_outlier)
                    .slice(0, 10)
                    .map((p, i) => (
                      <ProjectCard
                        key={p.project_code ?? i}
                        project={p}
                        onBenchmark={handleBenchmark}
                      />
                    ))}
                  {projects.filter((p) => !p.is_outlier).length > 10 && (
                    <p className="pt-num text-[10px] text-[var(--pt-text-faint)] text-center">
                      +{projects.filter((p) => !p.is_outlier).length - 10} more
                    </p>
                  )}
                </div>
              )}

              {!b2bLoading && projects.length === 0 && (
                <p className="text-[11px] text-[var(--pt-text-faint)] text-center py-4">
                  No project data available.
                </p>
              )}
            </>
          )}
        </div>

        {/* Benchmark results */}
        {benchmarkLoading && (
          <p className="pt-num text-[10px] uppercase tracking-[0.14em] text-[var(--pt-text-faint)] text-center py-2">
            Finding comparable projects…
          </p>
        )}
        {benchmarkResult && (
          <BenchmarkResults
            insight={benchmarkResult.insight}
            neighbors={benchmarkResult.neighbors}
            onClose={() => setBenchmarkResult(null)}
          />
        )}
      </div>
    </div>
  );
}
