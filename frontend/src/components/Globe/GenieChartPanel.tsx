"use client";

/**
 * GenieChartPanel
 *
 * Slide-in overlay that renders when genie query data is present in GlobeContext.
 * Auto-detects whether the result is chartable (string label column + numeric
 * value columns) and renders a horizontal bar chart via recharts. Always shows
 * a data table beneath the chart.
 */

import { useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { useGlobeContext, type GenieChartData, type AskResult } from "@/context/GlobeContext";

/** Gradient palette -- each entry is [barColor, glowColor] (PT console hues) */
const BAR_GRADIENTS = [
  ["#4c90f0", "rgba(76,144,240,0.3)"],
  ["#72ca9b", "rgba(114,202,155,0.3)"],
  ["#ec9358", "rgba(236,147,88,0.3)"],
  ["#e76a6e", "rgba(231,106,110,0.3)"],
  ["#fbd065", "rgba(251,208,101,0.3)"],
];

const PANEL_BG = { background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" } as const;

function isNumericType(type: string): boolean {
  const t = type.toUpperCase();
  return (
    t.includes("INT") ||
    t.includes("DECIMAL") ||
    t.includes("DOUBLE") ||
    t.includes("FLOAT") ||
    t.includes("LONG") ||
    t.includes("SHORT") ||
    t.includes("BIGINT") ||
    t.includes("NUMBER") ||
    t === "NUMERIC"
  );
}

function formatValue(val: string | number | null, type: string): string {
  if (val === null || val === undefined) return "--";
  if (typeof val === "number" || (typeof val === "string" && isNumericType(type))) {
    const num = typeof val === "string" ? parseFloat(val) : val;
    if (isNaN(num)) return String(val);
    if (Math.abs(num) >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}B`;
    if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
    if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
    return Number.isInteger(num) ? String(num) : num.toFixed(2);
  }
  return String(val);
}

function humanizeColumnName(name: string): string {
  return name
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

interface ChartSpec {
  labelIndex: number;
  valueIndices: number[];
  data: Record<string, string | number>[];
}

function detectChart(chartData: GenieChartData): ChartSpec | null {
  const { columns, rows } = chartData;
  if (!columns.length || !rows.length || rows.length > 50) return null;

  let labelIndex = -1;
  const valueIndices: number[] = [];

  for (let i = 0; i < columns.length; i++) {
    if (isNumericType(columns[i].type)) {
      valueIndices.push(i);
    } else if (labelIndex === -1) {
      labelIndex = i;
    }
  }

  if (valueIndices.length === 0 || labelIndex === -1) return null;

  const data = rows.map((row) => {
    const entry: Record<string, string | number> = {
      label: String(row[labelIndex] ?? ""),
    };
    for (const vi of valueIndices) {
      const raw = row[vi];
      entry[columns[vi].name] =
        typeof raw === "number" ? raw : parseFloat(String(raw ?? "0")) || 0;
    }
    return entry;
  });

  return { labelIndex, valueIndices, data };
}

/** Custom tooltip matching the panel aesthetic */
function ChartTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[2px] border border-[var(--pt-border)] bg-[var(--pt-surface-2)] px-3 py-2 shadow-xl">
      <p className="text-[11px] font-medium text-[var(--pt-text)] mb-1">{label}</p>
      {payload.map((entry, i) => (
        <div key={i} className="flex items-center gap-2 text-[10px]">
          <span className="w-2 h-2" style={{ backgroundColor: entry.color }} />
          <span className="text-[var(--pt-text-dim)]">{humanizeColumnName(entry.name)}:</span>
          <span className="pt-num font-medium text-[var(--pt-text)]">
            {formatValue(entry.value, "INT")}
          </span>
        </div>
      ))}
    </div>
  );
}

/** RAG answer + sources view (from /api/ask) */
function AskResultView({
  askResult,
  onClose,
}: {
  askResult: AskResult;
  onClose: () => void;
}) {
  const { question, answer, sources } = askResult;
  return (
    <div
      className="pt-panel absolute top-[78px] left-4 z-30 w-[460px] max-h-[calc(100vh-94px)] flex flex-col backdrop-blur-md shadow-2xl overflow-hidden"
      style={PANEL_BG}
    >
      <div className="px-4 pt-4 pb-3 border-b border-[var(--pt-border)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-2">
              <span className="pt-live-dot bg-[var(--pt-green-bright)]" />
              <p className="pt-label" style={{ color: "var(--pt-green-bright)" }}>
                Vector search answer
              </p>
            </div>
            <p className="text-[13px] text-[var(--pt-text)] leading-snug font-medium" title={question}>
              {question}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 mt-0.5 w-6 h-6 flex items-center justify-center rounded-[2px] text-[var(--pt-text-faint)] hover:text-[var(--pt-text)] hover:bg-[var(--pt-surface-2)] transition-colors"
            aria-label="Close panel"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 pt-scroll">
        <p className="text-[13px] text-[var(--pt-text)] leading-relaxed whitespace-pre-wrap">{answer}</p>
        {sources.length > 0 && (
          <div>
            <p className="pt-label mb-2">Sources</p>
            <ul className="space-y-1.5">
              {sources.map((s, i) => (
                <li
                  key={s.id ?? i}
                  className="text-[12px] text-[var(--pt-text-dim)] flex items-center gap-2"
                >
                  <span className="w-1.5 h-1.5 bg-[var(--pt-text-faint)] shrink-0" />
                  {s.country_name ?? s.location_code ?? s.id ?? `Source ${i + 1}`}
                  {s.location_code && s.country_name !== s.location_code && (
                    <span className="pt-num text-[var(--pt-text-faint)]">({s.location_code})</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export default function GenieChartPanel() {
  const { genieChartData, setGenieChartData, askResult, setAskResult } = useGlobeContext();
  const [showSql, setShowSql] = useState(false);

  const chartSpec = useMemo(() => {
    if (!genieChartData) return null;
    return detectChart(genieChartData);
  }, [genieChartData]);

  if (askResult) {
    return <AskResultView askResult={askResult} onClose={() => setAskResult(null)} />;
  }

  if (!genieChartData) return null;

  const { columns, rows, question, description, sql } = genieChartData;
  const hasData = rows.length > 0;

  // For the primary value column, find the max to compute bar widths for visual ranking
  const primaryValueCol = chartSpec
    ? columns[chartSpec.valueIndices[0]]?.name
    : null;

  return (
    <div
      className="pt-panel absolute top-[78px] left-4 z-30 w-[460px] max-h-[calc(100vh-94px)] flex flex-col backdrop-blur-md shadow-2xl overflow-hidden"
      style={PANEL_BG}
    >
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-[var(--pt-border)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-2">
              <span className="pt-live-dot bg-[var(--pt-blue-bright)]" />
              <p className="pt-label" style={{ color: "var(--pt-blue-bright)" }}>
                Query Result
              </p>
            </div>
            <p className="text-[13px] text-[var(--pt-text)] leading-snug font-medium" title={question}>
              {question}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGenieChartData(null)}
            className="shrink-0 mt-0.5 w-6 h-6 flex items-center justify-center rounded-[2px] text-[var(--pt-text-faint)] hover:text-[var(--pt-text)] hover:bg-[var(--pt-surface-2)] transition-colors"
            aria-label="Close panel"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {description && (
          <p className="text-[12px] text-[var(--pt-text-dim)] leading-relaxed mt-2">{description}</p>
        )}
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 pt-scroll">
        {/* Horizontal bar chart */}
        {chartSpec && chartSpec.data.length <= 20 && (
          <div style={{ height: Math.max(180, chartSpec.data.length * 36 + 24) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartSpec.data}
                layout="vertical"
                margin={{ top: 4, right: 12, left: 4, bottom: 4 }}
                barCategoryGap="20%"
              >
                <XAxis
                  type="number"
                  tick={{ fill: "#98a6b5", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => formatValue(v, "INT")}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  tick={{ fill: "#98a6b5", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={100}
                />
                <Tooltip
                  content={<ChartTooltip />}
                  cursor={{ fill: "rgba(151,166,181,0.06)" }}
                />
                {chartSpec.valueIndices.map((vi, idx) => (
                  <Bar
                    key={columns[vi].name}
                    dataKey={columns[vi].name}
                    radius={[0, 0, 0, 0]}
                    barSize={chartSpec.data.length > 10 ? 14 : 20}
                  >
                    {chartSpec.data.map((_, entryIdx) => (
                      <Cell
                        key={entryIdx}
                        fill={BAR_GRADIENTS[(idx + entryIdx) % BAR_GRADIENTS.length][0]}
                        fillOpacity={0.85}
                      />
                    ))}
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Inline ranked list for small result sets */}
        {chartSpec && primaryValueCol && chartSpec.data.length <= 20 && (
          <div className="space-y-1.5">
            {chartSpec.data.map((row, i) => {
              const val = row[primaryValueCol] as number;
              const max = Math.max(
                ...chartSpec.data.map((r) => (r[primaryValueCol] as number) || 0),
                1
              );
              const pct = (val / max) * 100;
              const color = BAR_GRADIENTS[i % BAR_GRADIENTS.length];
              return (
                <div key={i} className="group relative">
                  {/* Background bar */}
                  <div
                    className="absolute inset-0 rounded-[2px] opacity-[0.08] transition-opacity group-hover:opacity-[0.14]"
                    style={{
                      background: `linear-gradient(90deg, ${color[0]} ${pct}%, transparent ${pct}%)`,
                    }}
                  />
                  <div className="relative flex items-center justify-between px-3 py-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="pt-num text-[11px] font-bold w-5 text-center"
                        style={{ color: color[0] }}
                      >
                        {i + 1}
                      </span>
                      <span className="text-[13px] text-[var(--pt-text)] truncate">
                        {row.label}
                      </span>
                    </div>
                    <span className="pt-num text-[13px] font-semibold text-[var(--pt-text)] tabular-nums">
                      {formatValue(val, "INT")}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Data table for larger or multi-column results */}
        {hasData && chartSpec && chartSpec.valueIndices.length > 1 && (
          <div className="overflow-x-auto rounded-[2px] border border-[var(--pt-border)]">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-[var(--pt-border)] bg-[rgba(151,166,181,0.05)]">
                  {columns.map((col) => (
                    <th
                      key={col.name}
                      className={`py-2.5 px-3 font-medium whitespace-nowrap ${
                        isNumericType(col.type)
                          ? "text-right text-[var(--pt-text-faint)]"
                          : "text-left text-[var(--pt-text-faint)]"
                      }`}
                    >
                      {humanizeColumnName(col.name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 25).map((row, ri) => (
                  <tr
                    key={ri}
                    className="border-b border-[var(--pt-border)] hover:bg-[rgba(151,166,181,0.05)] transition-colors"
                  >
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={`py-2 px-3 whitespace-nowrap ${
                          isNumericType(columns[ci]?.type ?? "STRING")
                            ? "pt-num text-right text-[var(--pt-text)] tabular-nums"
                            : "text-[var(--pt-text-dim)]"
                        }`}
                      >
                        {formatValue(cell, columns[ci]?.type ?? "STRING")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 25 && (
              <p className="pt-num text-[10px] text-[var(--pt-text-faint)] py-2 text-center">
                Showing 25 of {rows.length} rows
              </p>
            )}
          </div>
        )}

        {/* Table-only fallback when not chartable */}
        {hasData && !chartSpec && (
          <div className="overflow-x-auto rounded-[2px] border border-[var(--pt-border)]">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-[var(--pt-border)] bg-[rgba(151,166,181,0.05)]">
                  {columns.map((col) => (
                    <th
                      key={col.name}
                      className={`py-2.5 px-3 font-medium whitespace-nowrap ${
                        isNumericType(col.type)
                          ? "text-right text-[var(--pt-text-faint)]"
                          : "text-left text-[var(--pt-text-faint)]"
                      }`}
                    >
                      {humanizeColumnName(col.name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 25).map((row, ri) => (
                  <tr
                    key={ri}
                    className="border-b border-[var(--pt-border)] hover:bg-[rgba(151,166,181,0.05)] transition-colors"
                  >
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={`py-2 px-3 whitespace-nowrap ${
                          isNumericType(columns[ci]?.type ?? "STRING")
                            ? "pt-num text-right text-[var(--pt-text)] tabular-nums"
                            : "text-[var(--pt-text-dim)]"
                        }`}
                      >
                        {formatValue(cell, columns[ci]?.type ?? "STRING")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!hasData && !description && (
          <p className="text-[12px] text-[var(--pt-text-faint)] text-center py-6">
            No data returned for this query.
          </p>
        )}

        {/* SQL toggle */}
        {sql && (
          <div>
            <button
              type="button"
              onClick={() => setShowSql(!showSql)}
              className="pt-label flex items-center gap-1.5 hover:text-[var(--pt-text-dim)] transition-colors"
            >
              <svg
                width="8"
                height="8"
                viewBox="0 0 8 8"
                fill="currentColor"
                className={`transition-transform ${showSql ? "rotate-90" : ""}`}
              >
                <path d="M2 1l4 3-4 3z" />
              </svg>
              Generated SQL
            </button>
            {showSql && (
              <pre className="pt-num mt-2 p-3 rounded-[2px] bg-[var(--pt-bg-deep)] border border-[var(--pt-border)] text-[11px] text-[var(--pt-text-dim)] overflow-x-auto leading-relaxed">
                {sql}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
