"use client";

import { useState, useCallback, type RefObject } from "react";
import type { GlobeInstance } from "globe.gl";
import { useGlobeContext } from "@/context/GlobeContext";

const ZOOM_STEP = 0.3;
const MIN_ALTITUDE = 0.4;
const MAX_ALTITUDE = 3.5;
const TRANSITION_MS = 400;

const VIEW_MODES = [
  { key: "severity" as const, label: "Severity", desc: "ACAPS crisis severity" },
  { key: "threat" as const, label: "Threat Index", desc: "Composite multi-domain threat (severity · funding · attention · conflict · maritime)" },
  { key: "funding-gap" as const, label: "Funding Gap", desc: "Unmet funding needs" },
  { key: "anomalies" as const, label: "Overlooked", desc: "Oversight score (most overlooked)" },
  { key: "predictive-risks" as const, label: "Predictive Risks", desc: "AI-generated future safety risks" },
  { key: "reallocation" as const, label: "Capital Flows", desc: "Decision Center reallocation proposals" },
] as const;

interface GlobeControlsProps {
  globeRef: RefObject<GlobeInstance | null>;
}

export default function GlobeControls({ globeRef }: GlobeControlsProps) {
  const [autoRotate, setAutoRotate] = useState(false);
  const { viewMode, setViewMode, setSelectedCountry, setComparisonData, setGenieChartData, setAskResult, setIsSpotlightActive } = useGlobeContext();

  const handleModeChange = useCallback((mode: typeof viewMode) => {
    setViewMode(mode);
    setSelectedCountry(null);
    setComparisonData(null);
    setGenieChartData(null);
    setAskResult(null);
    setIsSpotlightActive(false);
  }, [setViewMode, setSelectedCountry, setComparisonData, setGenieChartData, setAskResult, setIsSpotlightActive]);

  const handleZoomIn = useCallback(() => {
    const g = globeRef.current;
    if (!g) return;
    const pov = g.pointOfView();
    const alt = typeof pov.altitude === "number" ? pov.altitude : 2.5;
    g.pointOfView({ ...pov, altitude: Math.max(MIN_ALTITUDE, alt - ZOOM_STEP) }, TRANSITION_MS);
  }, [globeRef]);

  const handleZoomOut = useCallback(() => {
    const g = globeRef.current;
    if (!g) return;
    const pov = g.pointOfView();
    const alt = typeof pov.altitude === "number" ? pov.altitude : 2.5;
    g.pointOfView({ ...pov, altitude: Math.min(MAX_ALTITUDE, alt + ZOOM_STEP) }, TRANSITION_MS);
  }, [globeRef]);

  const handleAutoSpin = useCallback(() => {
    const g = globeRef.current;
    if (!g) return;
    const next = !autoRotate;
    g.controls().autoRotate = next;
    g.controls().autoRotateSpeed = 0.5;
    setAutoRotate(next);
  }, [globeRef, autoRotate]);

  return (
    <>
      {/* View mode selector -- top center, below the command bar */}
      <div
        className="absolute top-[78px] left-1/2 -translate-x-1/2 z-20 inline-flex items-center border border-[var(--pt-border)] rounded-[2px] divide-x divide-[var(--pt-border)] backdrop-blur-md"
        style={{ background: "color-mix(in srgb, var(--pt-bg-deep) 88%, transparent)" }}
      >
        {VIEW_MODES.map((m) => {
          const isActive = viewMode === m.key;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => handleModeChange(m.key)}
              title={m.desc}
              className={`px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] whitespace-nowrap transition-colors ${isActive
                ? "bg-[var(--pt-blue-ghost)] text-[var(--pt-blue-bright)] shadow-[inset_0_-2px_0_var(--pt-blue-bright)]"
                : "text-[var(--pt-text-faint)] hover:text-[var(--pt-text-dim)] hover:bg-[var(--pt-surface)]"
                }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Zoom + spin controls -- bottom left */}
      <div
        className="absolute bottom-4 left-4 z-20 inline-flex items-center border border-[var(--pt-border)] rounded-[2px] divide-x divide-[var(--pt-border)] backdrop-blur-md"
        style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
      >
        <button
          type="button"
          onClick={handleZoomIn}
          className="px-3.5 py-2 pt-num text-[13px] text-[var(--pt-text-dim)] hover:text-[var(--pt-text)] hover:bg-[var(--pt-surface-2)] transition-colors"
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          className="px-3.5 py-2 pt-num text-[13px] text-[var(--pt-text-dim)] hover:text-[var(--pt-text)] hover:bg-[var(--pt-surface-2)] transition-colors"
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          onClick={handleAutoSpin}
          className={`px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.18em] transition-colors ${autoRotate
            ? "bg-[var(--pt-blue-ghost)] text-[var(--pt-blue-bright)] shadow-[inset_0_-2px_0_var(--pt-blue-bright)]"
            : "text-[var(--pt-text-faint)] hover:text-[var(--pt-text-dim)] hover:bg-[var(--pt-surface-2)]"
            }`}
          aria-label="Auto spin"
        >
          Spin
        </button>
      </div>
    </>
  );
}
