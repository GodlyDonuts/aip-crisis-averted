"use client";

/**
 * GlobeView.tsx
 *
 * Main 3D globe component rendering crisis data as raised country polygons.
 * Countries are elevated proportional to average crisis severity (polygon altitude),
 * colored by a continuous gradient, with atmosphere glow and smooth transitions.
 *
 * Hover over a country to spotlight it (flatten/dim all others).
 * Voice agent fly-to also spotlights the nearest country.
 */

import { useState, useMemo, useEffect, useRef } from "react";
import * as THREE from "three";
import Globe, { GlobeInstance } from "globe.gl";

// Great-circle interpolation between two lat/lng points (fraction 0-1)
function gcInterp(lat1: number, lng1: number, lat2: number, lng2: number, f: number): [number, number] {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const φ1 = toRad(lat1), λ1 = toRad(lng1), φ2 = toRad(lat2), λ2 = toRad(lng2);
  const x1 = Math.cos(φ1) * Math.cos(λ1), y1 = Math.cos(φ1) * Math.sin(λ1), z1 = Math.sin(φ1);
  const x2 = Math.cos(φ2) * Math.cos(λ2), y2 = Math.cos(φ2) * Math.sin(λ2), z2 = Math.sin(φ2);
  let dot = x1 * x2 + y1 * y2 + z1 * z2;
  dot = Math.max(-1, Math.min(1, dot));
  const ω = Math.acos(dot);
  if (ω < 1e-6) return [lat1, lng1];
  const a = Math.sin((1 - f) * ω) / Math.sin(ω), b = Math.sin(f * ω) / Math.sin(ω);
  const x = a * x1 + b * x2, y = a * y1 + b * y2, z = a * z1 + b * z2;
  return [toDeg(Math.atan2(z, Math.sqrt(x * x + y * y))), toDeg(Math.atan2(y, x))];
}

// Densify a waypoint polyline into evenly-spaced great-circle points
function densifyPath(waypoints: { lat: number; lng: number }[], stepDeg = 2.2): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i], b = waypoints[i + 1];
    const dLat = b.lat - a.lat;
    let dLng = b.lng - a.lng;
    if (dLng > 180) dLng -= 360; else if (dLng < -180) dLng += 360;
    const dist = Math.sqrt(dLat * dLat + dLng * dLng);
    const n = Math.max(2, Math.round(dist / stepDeg));
    for (let s = 0; s < n; s++) out.push(gcInterp(a.lat, a.lng, b.lat, b.lng, s / n));
  }
  out.push([waypoints[waypoints.length - 1].lat, waypoints[waypoints.length - 1].lng]);
  return out;
}
import GlobeControls from "./GlobeControls";
import { GlobeSearch } from "./GlobeSearch";
import { GlobeIntelPanel } from "./GlobeIntelPanel";
import { MaritimeLegend } from "./MaritimeLegend";
import { ChokepointDetail } from "./ChokepointDetail";
import GenieChartPanel from "./GenieChartPanel";
import CountryDetailOverlay from "./CountryDetailOverlay";
import AgentActivityFeed from "./AgentActivityFeed";
import { useGlobeContext, type PredictiveRisk } from "@/context/GlobeContext";
import {
  getGlobeCrises,
  GlobeCountry,
  getPredictiveRisks,
  getReallocationProposals,
  getMaritime,
  getChokepointRisk,
  getThreats,
  type ReallocationProposal,
  type MaritimeResponse,
  type ChokepointRisk,
  type CountryThreat,
} from "@/lib/api";

// Trade-lane colors per commodity (cap + glow)
const COMMODITY_COLOR: Record<string, string> = {
  containers: "#4c90f0",   // blue
  "crude oil": "#ec9358",  // orange
  LNG: "#2dd4bf",          // teal
  grain: "#72ca9b",        // green
  "dry bulk": "#c8a45a",   // tan
};

// Chokepoint risk → color (matches synthesizer bands)
function chokepointColor(band: string): string {
  switch (band) {
    case "CRITICAL": return "#e76a6e";
    case "SEVERE": return "#ec9358";
    case "ELEVATED": return "#fbd065";
    default: return "#4c90f0";
  }
}

// Capital-flow arc gradients per proposal status (Decision Center)
const FLOW_ARC_COLORS: Record<string, [string, string]> = {
  pending: ["rgba(76, 144, 240, 0.95)", "rgba(124, 184, 255, 0.45)"],
  approved: ["rgba(50, 164, 103, 1)", "rgba(114, 202, 155, 0.55)"],
};

// Color gradient stops per view mode. Each maps a 0-1 range to RGB.
// Low end is muted so calm countries recede and the crises pop.
const SEVERITY_STOPS: [number, number, number, number][] = [
  [0.0, 38, 56, 88],     // muted slate (low — recedes)
  [0.25, 44, 122, 158],  // muted teal
  [0.45, 64, 178, 118],  // green
  [0.65, 232, 196, 64],  // yellow
  [0.82, 244, 132, 38],  // orange
  [1.0, 232, 52, 52],    // red (high — pops)
];

const FUNDING_GAP_STOPS: [number, number, number, number][] = [
  [0.0, 40, 180, 80],    // green (small gap)
  [0.3, 200, 200, 40],   // yellow
  [0.6, 230, 130, 20],   // orange
  [1.0, 200, 30, 30],    // red (large gap)
];

const OVERSIGHT_STOPS: [number, number, number, number][] = [
  [0.0, 60, 60, 100],    // muted blue-grey (well-covered)
  [0.3, 120, 50, 180],   // purple
  [0.6, 200, 40, 160],   // magenta
  [1.0, 255, 60, 60],    // bright red (most overlooked)
];

// Composite Threat Index — the synthesizer's fused score painted on the globe
const THREAT_STOPS: [number, number, number, number][] = [
  [0.0, 45, 90, 160],    // dim blue (guarded)
  [0.35, 76, 144, 240],  // blue (elevated)
  [0.52, 251, 208, 101], // gold
  [0.62, 236, 147, 88],  // orange (severe)
  [0.72, 231, 106, 110], // red (critical)
  [1.0, 231, 106, 110],
];

type ColorStops = [number, number, number, number][];
const COLOR_STOPS: Record<string, ColorStops> = {
  severity: SEVERITY_STOPS,
  threat: THREAT_STOPS,
  "funding-gap": FUNDING_GAP_STOPS,
  anomalies: OVERSIGHT_STOPS,
};


const NEUTRAL_CAP = "rgba(255, 255, 255, 0.03)";
const NEUTRAL_SIDE = "rgba(255, 255, 255, 0.02)";
const DIMMED_CAP = "rgba(255, 255, 255, 0.06)";
const DIMMED_SIDE = "rgba(255, 255, 255, 0.03)";

const GEOJSON_URL =
  "https://raw.githubusercontent.com/vasturiano/globe.gl/master/example/datasets/ne_110m_admin_0_countries.geojson";

function formatCompact(v: number | null | undefined): string {
  if (v === null || v === undefined) return "--";
  if (Math.abs(v) >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function severityToT(severity: number): number {
  return Math.min(1, Math.max(0, (severity - 1) / 4));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleGradient(t: number, stops: ColorStops): [number, number, number] {
  const tc = Math.min(1, Math.max(0, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const [pos0, r0, g0, b0] = stops[i];
    const [pos1, r1, g1, b1] = stops[i + 1];
    if (tc >= pos0 && tc <= pos1) {
      const local = (tc - pos0) / (pos1 - pos0);
      return [
        Math.round(lerp(r0, r1, local)),
        Math.round(lerp(g0, g1, local)),
        Math.round(lerp(b0, b1, local)),
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3]];
}

function capColorForMode(t: number, mode: string): string {
  const stops = COLOR_STOPS[mode] ?? SEVERITY_STOPS;
  const [r, g, b] = sampleGradient(t, stops);
  return `rgba(${r}, ${g}, ${b}, 0.75)`;
}

function sideColorForMode(t: number, mode: string): string {
  const stops = COLOR_STOPS[mode] ?? SEVERITY_STOPS;
  const [r, g, b] = sampleGradient(t, stops);
  return `rgba(${Math.round(r * 0.4)}, ${Math.round(g * 0.4)}, ${Math.round(b * 0.4)}, 0.2)`;
}

interface CrisisFeature {
  type: string;
  properties: Record<string, unknown>;
  geometry: Record<string, unknown>;
  __severity: number;
  __fundingGapNorm: number;   // 0-1 normalized funding gap
  __oversightScore: number;   // 0-1 oversight (higher = more overlooked)
  __hasCrisis: boolean;
}

export default function GlobeView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const globeRef = useRef<GlobeInstance | null>(null);
  const geoJsonRef = useRef<CrisisFeature[] | null>(null);

  const [data, setData] = useState<GlobeCountry[]>([]);
  const [geoReady, setGeoReady] = useState(false);
  const [hoveredIso, setHoveredIso] = useState<string | null>(null);

  const { selectedCountry, setSelectedCountry, flyToCoordinates, comparisonData, viewMode, setViewMode, filters, predictiveRisks, setPredictiveRisks, isSpotlightActive, setIsSpotlightActive, setFlyToCoordinates } =
    useGlobeContext();

  // Deep-link focus: /globe?focus=ISO3&mode=threat (e.g. from a Synthesis brief)
  const pendingFocusRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get("mode");
    const focus = params.get("focus");
    const validModes = ["severity", "threat", "funding-gap", "anomalies", "predictive-risks", "reallocation"];
    if (mode && validModes.includes(mode)) setViewMode(mode as typeof viewMode);
    if (focus) pendingFocusRef.current = focus.toUpperCase();
  }, [setViewMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const [loadingRisks, setLoadingRisks] = useState(false);
  const [proposals, setProposals] = useState<ReallocationProposal[]>([]);

  // Maritime intelligence overlay (independent of viewMode — uses the
  // globe's paths + points layers, which the main render effect never touches)
  const [showMaritime, setShowMaritime] = useState(true);
  const [showConflicts, setShowConflicts] = useState(true);
  const [hiddenCommodities, setHiddenCommodities] = useState<Set<string>>(new Set());
  const [selectedChokepoint, setSelectedChokepoint] = useState<ChokepointRisk | null>(null);
  const [maritime, setMaritime] = useState<MaritimeResponse | null>(null);
  const [chokepointRisks, setChokepointRisks] = useState<ChokepointRisk[]>([]);

  // Composite Threat Index per country (for the "threat" view mode + intel panel)
  const [ctiByIso, setCtiByIso] = useState<Map<string, number>>(new Map());
  const [threats, setThreats] = useState<CountryThreat[]>([]);
  const [patrol, setPatrol] = useState(false);
  useEffect(() => {
    if (!filters.year) return;
    getThreats(filters.year)
      .then((r) => {
        setThreats(r.threats);
        setCtiByIso(new Map(r.threats.map((t) => [t.iso3, t.cti])));
      })
      .catch((e) => console.error("threats load:", e));
  }, [filters.year]);

  // Fetch the maritime reference layer + live chokepoint risk once
  useEffect(() => {
    getMaritime().then(setMaritime).catch((e) => console.error("maritime load:", e));
    getChokepointRisk(filters.year)
      .then((r) => setChokepointRisks(r.chokepoints))
      .catch((e) => console.error("chokepoint risk load:", e));
  }, [filters.year]);

  // Fetch predictive risks when mode is activated
  useEffect(() => {
    if (viewMode === "predictive-risks" && !predictiveRisks && !loadingRisks) {
      setLoadingRisks(true);
      getPredictiveRisks()
        .then((res) => {
          setPredictiveRisks(res.risks);
        })
        .catch((err) => console.error("Failed to load predictive risks:", err))
        .finally(() => setLoadingRisks(false));
    }
  }, [viewMode, predictiveRisks, setPredictiveRisks, loadingRisks]);

  // Fetch crisis data when year/month filters change
  useEffect(() => {
    if (!filters.year) return;
    getGlobeCrises(filters.year, filters.month)
      .then((res) => {
        setData(res && res.countries ? res.countries : []);
      })
      .catch((err) => console.error("Failed to load globe crises data:", err));
  }, [filters.year, filters.month]);

  // Fetch GeoJSON country shapes once
  useEffect(() => {
    fetch(GEOJSON_URL)
      .then((res) => res.json())
      .then((geo) => {
        geoJsonRef.current = geo.features as CrisisFeature[];
        setGeoReady(true);
      })
      .catch((err) => console.error("Failed to load GeoJSON:", err));
  }, []);

  // Build lookup from iso3 -> per-mode metrics
  const countryMetrics = useMemo(() => {
    const map = new Map<string, {
      severity: number;
      fundingGap: number;
      oversightScore: number;
      lat: number;
      lng: number;
    }>();
    for (const country of data) {
      const crises = country.crises ?? [];
      if (crises.length === 0) continue;
      let totalSeverity = 0;
      let totalOversight = 0;
      let totalCoverageRatio = 0;
      for (const c of crises) {
        totalSeverity += c.acaps_severity ?? 0;
        totalOversight += c.oversight_score ?? 0;
        totalCoverageRatio += c.coverage_ratio ?? 1;
      }
      const avgCoverage = totalCoverageRatio / crises.length;
      map.set(country.iso3, {
        severity: totalSeverity / crises.length,
        fundingGap: Math.min(1, Math.max(0, 1 - avgCoverage)),  // 0 = fully funded, 1 = no funding
        oversightScore: totalOversight / crises.length,  // already 0-1 from backend
        lat: country.lat,
        lng: country.lng,
      });
    }
    return map;
  }, [data]);

  // Watch Patrol: auto-tour the top threats, flying to each in sequence
  useEffect(() => {
    if (!patrol || threats.length === 0) return;
    const top = threats.slice(0, 10).filter((t) => countryMetrics.has(t.iso3));
    if (top.length === 0) return;
    let i = 0;
    const visit = () => {
      const t = top[i % top.length];
      const m = countryMetrics.get(t.iso3);
      if (m) {
        setSelectedCountry(t.iso3);
        setIsSpotlightActive(true);
        setFlyToCoordinates({ lat: m.lat, lng: m.lng, altitude: 1.7 });
      }
      i += 1;
    };
    visit();
    const id = setInterval(visit, 5500);
    return () => clearInterval(id);
  }, [patrol, threats, countryMetrics, setSelectedCountry, setIsSpotlightActive, setFlyToCoordinates]);

  // Refetch proposals every time Capital Flows mode is activated so freshly
  // approved decisions show up immediately as green arcs, and glide the
  // camera toward the center of mass of the proposed transfers.
  useEffect(() => {
    if (viewMode !== "reallocation") return;
    getReallocationProposals()
      .then((res) => {
        setProposals(res.proposals);
        const live = res.proposals.filter((p) => p.status !== "rejected");
        if (live.length > 0 && globeRef.current) {
          const pts = live.flatMap((p) => {
            const donor = countryMetrics.get(p.donor.iso3);
            const recipient = countryMetrics.get(p.recipient.iso3);
            return [donor, recipient].filter(Boolean) as { lat: number; lng: number }[];
          });
          if (pts.length > 0) {
            const lat = pts.reduce((s, m) => s + m.lat, 0) / pts.length;
            const lng = pts.reduce((s, m) => s + m.lng, 0) / pts.length;
            globeRef.current.pointOfView({ lat, lng, altitude: 2.4 }, 1800);
          }
        }
      })
      .catch((err) => console.error("Failed to load reallocation proposals:", err));
  }, [viewMode, countryMetrics]);

  // When flyToCoordinates is set, find the nearest country ISO to spotlight
  const spotlightIso = useMemo(() => {
    if (!flyToCoordinates) return null;
    let bestIso: string | null = null;
    let bestDist = Infinity;
    for (const [iso, m] of countryMetrics) {
      const dLat = m.lat - flyToCoordinates.lat;
      const dLng = m.lng - flyToCoordinates.lng;
      const dist = dLat * dLat + dLng * dLng;
      if (dist < bestDist) {
        bestDist = dist;
        bestIso = iso;
      }
    }
    return bestIso;
  }, [flyToCoordinates, countryMetrics]);

  // Merge GeoJSON features with all crisis metrics
  const polygonFeatures = useMemo((): CrisisFeature[] => {
    if (!geoJsonRef.current) return [];
    return geoJsonRef.current.map((feat) => {
      const iso = feat.properties.ISO_A3 as string;
      const metrics = countryMetrics.get(iso);

      return {
        ...feat,
        __severity: metrics?.severity ?? 1,
        __fundingGapNorm: metrics?.fundingGap ?? 0,
        __oversightScore: metrics?.oversightScore ?? 0,
        __hasCrisis: true,
      };
    });
  }, [countryMetrics, geoReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Globe init
  useEffect(() => {
    if (!containerRef.current) return;

    const globe = new Globe(containerRef.current)
      .globeImageUrl("//unpkg.com/three-globe/example/img/earth-night.jpg")
      .backgroundColor("#080c12")
      .showAtmosphere(true)
      .atmosphereColor("#00d4ff")
      .atmosphereAltitude(0.18)
      .width(containerRef.current.clientWidth)
      .height(containerRef.current.clientHeight)
      .pointOfView({ lat: 20, lng: 0, altitude: 3.2 });

    globeRef.current = globe;

    const onResize = () => {
      if (!containerRef.current || !globeRef.current) return;
      globeRef.current.width(containerRef.current.clientWidth);
      globeRef.current.height(containerRef.current.clientHeight);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      globe._destructor?.();
    };
  }, []);

  // Update polygon layers and atmosphere
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) return;

    if (polygonFeatures.length === 0) {
      globe.polygonsData([]);
      globe.arcsData([]);
      globe.atmosphereColor("#00d4ff");
      return;
    }

    // Hover takes priority, then selected country, then voice-agent spotlight (if active)
    const spotlight = hoveredIso ?? selectedCountry ?? (isSpotlightActive ? spotlightIso : null);

    // Select the metric value (0-1) based on current view mode
    const metricForMode = (feat: CrisisFeature): number => {
      switch (viewMode) {
        case "funding-gap":
          return feat.__fundingGapNorm;
        case "anomalies":
          return feat.__oversightScore;
        case "threat":
          return ctiByIso.get(feat.properties.ISO_A3 as string) ?? 0;
        default: // severity
          return severityToT(feat.__severity);
      }
    };

    // Update Atmosphere Color based on Spotlight
    if (spotlight) {
      const spotlightFeat = polygonFeatures.find(f => f.properties.ISO_A3 === spotlight);
      if (spotlightFeat && spotlightFeat.__hasCrisis) {
        const t = metricForMode(spotlightFeat);
        const stops = COLOR_STOPS[viewMode] ?? SEVERITY_STOPS;
        const [r, g, b] = sampleGradient(t, stops);
        // Use a slightly more vibrant version for the atmosphere
        globe.atmosphereColor(`rgb(${Math.min(255, r + 20)}, ${Math.min(255, g + 20)}, ${Math.min(255, b + 20)})`);
      } else {
        globe.atmosphereColor("#00d4ff");
      }
    } else {
      globe.atmosphereColor("#00d4ff");
    }

    globe
      .polygonsData(polygonFeatures)
      .polygonAltitude((d) => {
        const feat = d as CrisisFeature;
        const iso = feat.properties.ISO_A3 as string;
        if (!feat.__hasCrisis) return 0.004;
        if (spotlight && iso !== spotlight) return 0.004;
        return 0.006 + metricForMode(feat) * 0.085;
      })
      .polygonCapColor((d) => {
        const feat = d as CrisisFeature;
        const iso = feat.properties.ISO_A3 as string;
        if (!feat.__hasCrisis) return NEUTRAL_CAP;
        if (spotlight && iso !== spotlight) return DIMMED_CAP;
        return capColorForMode(metricForMode(feat), viewMode);
      })
      .polygonSideColor((d) => {
        const feat = d as CrisisFeature;
        const iso = feat.properties.ISO_A3 as string;
        if (!feat.__hasCrisis) return NEUTRAL_SIDE;
        if (spotlight && iso !== spotlight) return DIMMED_SIDE;
        return sideColorForMode(metricForMode(feat), viewMode);
      })
      .polygonStrokeColor((d) => {
        const feat = d as CrisisFeature;
        const iso = feat.properties.ISO_A3 as string;
        if (spotlight && iso === spotlight) return "rgba(255, 255, 255, 0.7)";
        if (spotlight) return "rgba(255, 255, 255, 0.04)";
        return "rgba(150, 170, 190, 0.12)";
      })
      .polygonsTransitionDuration(300)
      .onPolygonHover((poly) => {
        if (!poly) {
          setHoveredIso(null);
          return;
        }
        const feat = poly as CrisisFeature;
        if (feat.__hasCrisis) {
          setHoveredIso(feat.properties.ISO_A3 as string);
        } else {
          setHoveredIso(null);
        }
      })
      .polygonLabel(() => "")
      .onPolygonClick((poly) => {
        if (!poly) return;
        const feat = poly as CrisisFeature;
        const iso = feat.properties.ISO_A3 as string;
        if (feat.__hasCrisis) {
          setSelectedCountry(iso);
        }
        const metrics = countryMetrics.get(iso);
        if (metrics && globeRef.current) {
          globeRef.current.pointOfView(
            { lat: metrics.lat, lng: metrics.lng, altitude: 1.5 },
            1500
          );
        } else if (globeRef.current) {
          // Compute centroid from GeoJSON geometry for countries without crisis data
          const geom = feat.geometry as { type: string; coordinates: number[][][] | number[][][][] };
          let sumLat = 0, sumLng = 0, count = 0;
          const rings = geom.type === 'MultiPolygon'
            ? (geom.coordinates as number[][][][]).map(p => p[0])
            : [((geom.coordinates as number[][][])[0])];
          for (const ring of rings) {
            if (!ring) continue;
            for (const coord of ring) {
              sumLng += coord[0];
              sumLat += coord[1];
              count++;
            }
          }
          if (count > 0) {
            globeRef.current.pointOfView(
              { lat: sumLat / count, lng: sumLng / count, altitude: 1.5 },
              1500
            );
          }
        }
      })
      .enablePointerInteraction(true);

    // Arcs: Capital Flows (Decision Center proposals) take priority over
    // voice-agent comparison arcs.
    if (viewMode === "reallocation" && proposals.length > 0) {
      const flowArcs = proposals.reduce((acc, p) => {
        if (p.status === "rejected") return acc;
        const donor = countryMetrics.get(p.donor.iso3);
        const recipient = countryMetrics.get(p.recipient.iso3);
        if (!donor || !recipient) return acc;
        acc.push({
          startLat: donor.lat,
          startLng: donor.lng,
          endLat: recipient.lat,
          endLng: recipient.lng,
          color: FLOW_ARC_COLORS[p.status] ?? FLOW_ARC_COLORS.pending,
          stroke: 0.3 + Math.min((p.amount_usd ?? 0) / 25_000_000, 1) * 0.7,
        });
        return acc;
      }, [] as { startLat: number; startLng: number; endLat: number; endLng: number; color: [string, string]; stroke: number }[]);

      globe
        .arcsData(flowArcs)
        .arcStartLat((d) => (d as any).startLat)
        .arcStartLng((d) => (d as any).startLng)
        .arcEndLat((d) => (d as any).endLat)
        .arcEndLng((d: any) => d.endLng)
        .arcColor((d: any) => d.color)
        .arcStroke((d: any) => d.stroke)
        .arcDashLength(0.35)
        .arcDashGap(0.15)
        .arcDashInitialGap(() => Math.random())
        .arcDashAnimateTime(2200)
        .arcAltitude(0.35);

      // Pulsing need-rings at recipient crises
      const rings = proposals.reduce((acc, p) => {
        if (p.status === "rejected") return acc;
        const recipient = countryMetrics.get(p.recipient.iso3);
        if (!recipient) return acc;
        acc.push({ lat: recipient.lat, lng: recipient.lng, approved: p.status === "approved" });
        return acc;
      }, [] as { lat: number; lng: number; approved: boolean }[]);

      globe
        .ringsData(rings)
        .ringLat((d: any) => d.lat)
        .ringLng((d: any) => d.lng)
        .ringColor((d: any) =>
          (t: number) =>
            d.approved
              ? `rgba(114, 202, 155, ${Math.max(0, 1 - t)})`
              : `rgba(231, 106, 110, ${Math.max(0, 1 - t)})`
        )
        .ringMaxRadius(4)
        .ringPropagationSpeed(1.4)
        .ringRepeatPeriod(900);
    } else if (comparisonData) {
      globe
        .ringsData([])
        .arcsData([
          {
            startLat: comparisonData.sourceLat,
            startLng: comparisonData.sourceLng,
            endLat: comparisonData.targetLat,
            endLng: comparisonData.targetLng,
            color: ["#00FF88", "#00DDFF"],
          },
        ])
        .arcStartLat((d) => (d as any).startLat)
        .arcStartLng((d) => (d as any).startLng)
        .arcEndLat((d) => (d as any).endLat)
        .arcEndLng((d: any) => d.endLng)
        .arcColor((d: any) => d.color)
        .arcDashLength(0.4)
        .arcDashGap(0.2)
        .arcDashInitialGap(() => Math.random())
        .arcDashAnimateTime(1500)
        .arcAltitude(0.5);
    } else {
      globe.arcsData([]);
      globe.ringsData([]);
    }

    if (viewMode === "predictive-risks" && predictiveRisks) {
      const markers = predictiveRisks.reduce((acc, risk) => {
        const metrics = countryMetrics.get(risk.iso3);
        if (metrics) {
          acc.push({
            lat: metrics.lat,
            lng: metrics.lng,
            risk,
          });
        }
        return acc;
      }, [] as { lat: number; lng: number; risk: PredictiveRisk }[]);

      globe
        .htmlElementsData(markers)
        .htmlElement((d: any) => {
          const el = document.createElement("div");
          el.innerHTML = `
            <div class="relative flex flex-col items-center justify-center translate-x-[-50%] translate-y-[-50%] pointer-events-auto cursor-pointer group">
              <div class="w-8 h-8 bg-red-600/20 border-2 border-red-500 rounded-full animate-ping absolute"></div>
              <div class="w-4 h-4 bg-red-500 rounded-full relative z-10 shadow-[0_0_15px_rgba(239,68,68,0.8)]"></div>
              <div class="absolute top-6 left-1/2 -translate-x-1/2 mt-2 w-64 bg-black/90 border border-red-500/50 rounded-lg p-3 hidden group-hover:block z-50 pointer-events-none">
                <div class="text-[10px] font-bold text-red-500 tracking-widest uppercase mb-1">
                  SYS.PREDICT_RISK :: ${d.risk.risk_level}
                </div>
                <div class="text-sm font-semibold text-white mb-1">
                  ${d.risk.risk_title}
                </div>
                <div class="text-xs text-gray-300 mb-2 leading-relaxed">
                  ${d.risk.risk_description}
                </div>
                <div class="text-[10px] text-gray-500 mb-1 tracking-wider uppercase">Driving Factors:</div>
                <ul class="text-[10px] text-gray-400 list-disc list-inside">
                  ${d.risk.factors.map((f: string) => `<li>${f}</li>`).join('')}
                </ul>
              </div>
            </div>
          `;
          return el;
        });
    } else {
      // One clean marker per active-crisis country — a single dot sized by the
      // country's worst crisis severity. Only the highest-severity countries get
      // a visible marker so the globe stays readable; the choropleth carries the
      // rest. Hidden while spotlighting another country.
      const crisisMarkers = data.reduce((acc, country) => {
        const crises = country.crises ?? [];
        if (crises.length === 0 || !country.lat || !country.lng) return acc;
        if (spotlight && country.iso3 !== spotlight) return acc;

        const maxSev = Math.max(0, ...crises.map((c) => c.acaps_severity ?? 0));
        if (maxSev < 3.5) return acc; // only flag serious crises — keeps it clean

        const feat = polygonFeatures.find((f) => f.properties.ISO_A3 === country.iso3);
        const alt = feat && feat.__hasCrisis ? 0.006 + metricForMode(feat) * 0.085 : 0.006;
        acc.push({
          lat: country.lat,
          lng: country.lng,
          alt: alt + 0.004,
          sev: maxSev,
          count: crises.length,
          name: country.country_name,
        });
        return acc;
      }, [] as { lat: number; lng: number; alt: number; sev: number; count: number; name: string }[]);

      globe
        .htmlElementsData(crisisMarkers)
        .htmlAltitude((d: any) => d.alt)
        .htmlElement((d: any) => {
          const el = document.createElement("div");
          const sevColor = d.sev >= 4.5 ? "#ef4444" : d.sev >= 4 ? "#f97316" : "#eab308";
          const size = 5 + Math.min((d.sev - 3.5) / 1.5, 1) * 5; // 5–10px
          // The most severe crises (>=4.5) get a pulsing alert ring to draw the eye
          const ping = d.sev >= 4.5
            ? `<div class="crisis-ping" style="width:${size + 6}px;height:${size + 6}px;
                 background:${sevColor};opacity:0.5;"></div>`
            : "";
          el.innerHTML = `
            <div style="position:relative;transform:translate(-50%,-50%);width:0;height:0;">
              ${ping}
              <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
                width:${size}px;height:${size}px;border-radius:50%;
                background:${sevColor};box-shadow:0 0 6px ${sevColor},0 0 2px #000;
                border:1px solid rgba(255,255,255,0.55);pointer-events:none;"></div>
            </div>`;
          return el;
        });
    }

  }, [polygonFeatures, comparisonData, viewMode, spotlightIso, hoveredIso, selectedCountry, countryMetrics, setSelectedCountry, predictiveRisks, data, proposals, ctiByIso]);

  // ── Maritime overlay: trade lanes (paths) + chokepoints/ports (points) ──
  // Wholly independent of viewMode and the main render effect, which never
  // touches the paths/points layers.
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) return;

    if ((!showMaritime && !showConflicts) || !maritime) {
      globe.pathsData([]);
      globe.pointsData([]);
      return;
    }

    const riskById = new Map(chokepointRisks.map((c) => [c.id, c]));

    // Trade lanes → great-circle polylines, flowing dashes (maritime only)
    const lanePaths = showMaritime
      ? maritime.lanes
        .filter((lane) => !hiddenCommodities.has(lane.commodity))
        .map((lane) => ({
          coords: lane.waypoints.map((w) => [w.lat, w.lng] as [number, number]),
          color: COMMODITY_COLOR[lane.commodity] ?? "#9aa7b4",
          name: lane.name,
          commodity: lane.commodity,
        }))
      : [];

    globe
      .pathsData(lanePaths)
      .pathPoints((d: any) => d.coords)
      .pathPointLat((p: any) => p[0])
      .pathPointLng((p: any) => p[1])
      .pathColor((d: any) => d.color)
      .pathStroke(1.2)
      .pathDashLength(0.45)
      .pathDashGap(0.5)
      .pathDashInitialGap(() => Math.random())
      .pathDashAnimateTime(16000)
      .pathPointAlt(0.01)
      .pathTransitionDuration(0)
      .pathLabel((d: any) => `<div class="point-label" style="background:${d.color};">${d.name}</div>`);

    // Chokepoints (risk-colored bars) + major ports (small blue markers)
    type MPoint = {
      lat: number; lng: number; color: string; alt: number; radius: number;
      kind: "chokepoint" | "port" | "conflict"; label: string; cpId?: string;
    };
    const points: MPoint[] = [];

    // Armed-conflict markers — crimson, height by standing intensity
    if (showConflicts && maritime.conflicts) {
      for (const k of maritime.conflicts) {
        points.push({
          lat: k.lat,
          lng: k.lng,
          color: "#cd4246",
          alt: 0.01,
          radius: 0.28 + k.intensity * 0.18,
          kind: "conflict",
          label: `<div class="point-label" style="background:#cd4246;">
            <div style="font-weight:700;">⚔ ${k.name}</div>
            <div>${k.kind} · intensity ${(k.intensity * 100).toFixed(0)} · since ${k.since}</div>
          </div>`,
        });
      }
    }

    if (showMaritime) for (const cp of maritime.chokepoints) {
      const risk = riskById.get(cp.id);
      const live = risk?.live_risk ?? cp.baseline_risk;
      const band = risk?.band ?? "GUARDED";
      const color = chokepointColor(band);
      const var_ = risk?.value_at_risk_usd ?? 0;
      points.push({
        lat: cp.lat,
        lng: cp.lng,
        color,
        alt: 0.012,
        radius: 0.34 + live * 0.22,
        kind: "chokepoint",
        cpId: cp.id,
        label: `<div class="point-label" style="background:${color};color:#0a0a0a;">
          <div style="font-weight:700;">${cp.name}</div>
          <div>RISK ${(live * 100).toFixed(0)} · ${band}</div>
          <div>${(cp.trade_share * 100).toFixed(0)}% world trade · ${cp.oil_transit_mbd} Mb/d</div>
          <div>VaR $${(var_ / 1e12).toFixed(2)}T/yr</div>
        </div>`,
      });
    }
    if (showMaritime) for (const port of maritime.ports) {
      points.push({
        lat: port.lat,
        lng: port.lng,
        color: "rgba(110, 165, 235, 0.7)",
        alt: 0.006,
        radius: 0.16 + Math.min(port.teu_million / 50, 1) * 0.12,
        kind: "port",
        label: `<div class="point-label" style="background:rgba(76,144,240,0.95);">${port.name} · ${port.teu_million}M TEU</div>`,
      });
    }

    globe
      .pointsData(points)
      .pointLat((d: any) => d.lat)
      .pointLng((d: any) => d.lng)
      .pointColor((d: any) => d.color)
      .pointAltitude((d: any) => d.alt)
      .pointRadius((d: any) => d.radius)
      .pointsMerge(false)
      .pointsTransitionDuration(400)
      .pointLabel((d: any) => d.label)
      .onPointClick((d: any) => {
        if (globeRef.current && d) {
          globeRef.current.pointOfView(
            { lat: d.lat, lng: d.lng, altitude: d.kind === "conflict" ? 1.4 : 1.1 },
            1200
          );
          if (d.kind === "chokepoint" && d.cpId) {
            setSelectedChokepoint(chokepointRisks.find((c) => c.id === d.cpId) ?? null);
          }
        }
      });
  }, [showMaritime, showConflicts, maritime, chokepointRisks, geoReady, hiddenCommodities]);

  // ── Live vessel surveillance: animated ships streaming along the trade
  // lanes via globe.gl's custom three.js layer (independent of all others). ──
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) return;
    let raf = 0;

    if (!showMaritime || !maritime || maritime.lanes.length === 0) {
      globe.customLayerData([]);
      return;
    }

    type Vessel = {
      path: [number, number][];
      idx: number;
      speed: number;     // dense-points per second
      color: string;
      mesh?: THREE.Object3D;
    };
    const vessels: Vessel[] = [];
    for (const lane of maritime.lanes) {
      if (lane.waypoints.length < 2) continue;
      if (hiddenCommodities.has(lane.commodity)) continue;
      const path = densifyPath(lane.waypoints);
      const color = COMMODITY_COLOR[lane.commodity] ?? "#9aa7b4";
      // vessel count ~ trade value, capped for legibility
      const count = Math.max(2, Math.min(12, Math.round(lane.annual_value_usd / 6e10)));
      for (let v = 0; v < count; v++) {
        vessels.push({
          path,
          idx: (v / count) * path.length + Math.random() * 2,
          speed: 5 + Math.random() * 3,
          color,
        });
      }
    }

    const geo = new THREE.SphereGeometry(0.9, 8, 8);
    globe
      .customLayerData(vessels as object[])
      .customThreeObject((d) => {
        const vessel = d as Vessel;
        const mat = new THREE.MeshBasicMaterial({ color: vessel.color, transparent: true, opacity: 0.95 });
        const mesh = new THREE.Mesh(geo, mat);
        vessel.mesh = mesh;
        return mesh;
      })
      .customThreeObjectUpdate((obj, d) => {
        const vessel = d as Vessel;
        vessel.mesh = obj as THREE.Object3D;
      });

    let last = performance.now();
    const ALT = 0.008;
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      for (const vessel of vessels) {
        if (!vessel.mesh) continue;
        vessel.idx = (vessel.idx + vessel.speed * dt) % vessel.path.length;
        const [lat, lng] = vessel.path[Math.floor(vessel.idx)];
        const c = globe.getCoords(lat, lng, ALT) as { x: number; y: number; z: number };
        vessel.mesh.position.set(c.x, c.y, c.z);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      globe.customLayerData([]);
      geo.dispose();
    };
  }, [showMaritime, maritime, geoReady, hiddenCommodities]);

  // Esc resets the view: deselect, clear spotlight, zoom back to the overview
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (e.key === "Escape" && tag !== "input") {
        setPatrol(false);
        setSelectedCountry(null);
        setSelectedChokepoint(null);
        setIsSpotlightActive(false);
        setFlyToCoordinates(null);
        globeRef.current?.pointOfView({ lat: 20, lng: 0, altitude: 2.5 }, 1200);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSelectedCountry, setIsSpotlightActive, setFlyToCoordinates]);

  // Apply a pending deep-link focus once its centroid is known
  useEffect(() => {
    const iso = pendingFocusRef.current;
    if (!iso) return;
    const m = countryMetrics.get(iso);
    if (!m) return;
    pendingFocusRef.current = null;
    setSelectedCountry(iso);
    setIsSpotlightActive(true);
    setFlyToCoordinates({ lat: m.lat, lng: m.lng, altitude: 1.6 });
  }, [countryMetrics, setSelectedCountry, setIsSpotlightActive, setFlyToCoordinates]);

  // Camera: fly to coordinates from context
  useEffect(() => {
    if (flyToCoordinates && globeRef.current) {
      globeRef.current.pointOfView(
        {
          lat: flyToCoordinates.lat,
          lng: flyToCoordinates.lng,
          altitude: flyToCoordinates.altitude ?? 1.5,
        },
        2000
      );
    }
  }, [flyToCoordinates]);

  // Look up hovered country info for the tooltip
  const hoveredInfo = useMemo(() => {
    if (!hoveredIso) return null;
    const feat = polygonFeatures.find((f) => f.properties.ISO_A3 === hoveredIso);
    if (!feat || !feat.__hasCrisis) return null;
    const country = data.find((c) => c.iso3 === hoveredIso);
    const crises = country?.crises ?? [];
    const crisisCount = crises.length;
    // Use Math.max to de-duplicate country-level metrics across crisis rows
    const totalFunding = Math.max(0, ...crises.map((c) => c.funding_usd ?? 0));
    const totalPeopleInNeed = Math.max(0, ...crises.map((c) => c.people_in_need ?? 0));
    return {
      name: (feat.properties.NAME as string) ?? hoveredIso,
      iso: hoveredIso,
      crisisCount,
      totalFunding,
      totalPeopleInNeed,
    };
  }, [hoveredIso, polygonFeatures, data]);

  return (
    <div className="relative w-full h-screen">
      <div ref={containerRef} className="w-full h-full" />

      {/* Live indicator -- top left (current reporting period) */}
      <div
        className="pt-panel absolute top-[78px] left-4 z-20 backdrop-blur-md px-4 py-2.5"
        style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
      >
        <div className="min-w-[100px]">
          <div className="flex items-center gap-2">
            <span className="pt-live-dot bg-[var(--pt-green-bright)]" />
            <p className="pt-num text-[15px] font-semibold text-[var(--pt-text)] leading-tight tracking-wider">
              LIVE
            </p>
          </div>
          <p className="pt-label mt-1">Current · {filters.year}</p>
        </div>
      </div>

      {/* Maritime overlay toggle */}
      <button
        onClick={() => setShowMaritime((v) => !v)}
        className="pt-panel absolute top-[150px] left-4 z-20 backdrop-blur-md px-3 py-2.5 flex items-center gap-2.5 hover:border-[var(--pt-border-strong)] transition-colors"
        style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
        title="Toggle maritime trade lanes, chokepoints, and ports"
      >
        <span
          className={`pt-live-dot ${showMaritime ? "bg-[var(--pt-blue-bright)]" : "bg-[var(--pt-text-faint)]"}`}
        />
        <div className="text-left leading-none">
          <div className="pt-num text-[11px] font-semibold text-[var(--pt-text)]">
            Maritime Layer
          </div>
          <div className="pt-label mt-0.5">
            {showMaritime ? "Lanes · Chokepoints · Ports" : "Hidden"}
          </div>
        </div>
      </button>

      {/* Conflict overlay toggle */}
      <button
        onClick={() => setShowConflicts((v) => !v)}
        className="pt-panel absolute top-[206px] left-4 z-20 backdrop-blur-md px-3 py-2.5 flex items-center gap-2.5 hover:border-[var(--pt-border-strong)] transition-colors"
        style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
        title="Toggle active armed-conflict markers"
      >
        <span
          className={`pt-live-dot ${showConflicts ? "bg-[var(--pt-red-bright)]" : "bg-[var(--pt-text-faint)]"}`}
        />
        <div className="text-left leading-none">
          <div className="pt-num text-[11px] font-semibold text-[var(--pt-text)]">
            Conflict Layer
          </div>
          <div className="pt-label mt-0.5">
            {showConflicts ? "Active Armed Conflicts" : "Hidden"}
          </div>
        </div>
      </button>

      {/* Country search — type to fly */}
      <div className="absolute top-[262px] left-4 z-30">
        <GlobeSearch
          countries={data}
          onSelect={(iso3, lat, lng) => {
            setPatrol(false);
            setSelectedCountry(iso3);
            setIsSpotlightActive(true);
            setFlyToCoordinates({ lat, lng, altitude: 1.6 });
          }}
        />
      </div>

      {/* Watch Patrol — auto-tour the top threats */}
      <button
        onClick={() => setPatrol((v) => !v)}
        className={`pt-panel absolute top-[306px] left-4 z-20 backdrop-blur-md px-3 py-2.5 flex items-center gap-2.5 transition-colors ${patrol ? "border-[var(--pt-blue)]" : "hover:border-[var(--pt-border-strong)]"}`}
        style={{ background: patrol ? "var(--pt-blue-ghost)" : "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
        title="Auto-tour the highest composite threats"
      >
        <span className={`pt-live-dot ${patrol ? "bg-[var(--pt-blue-bright)]" : "bg-[var(--pt-text-faint)]"}`} />
        <div className="text-left leading-none">
          <div className="pt-num text-[11px] font-semibold text-[var(--pt-text)]">Watch Patrol</div>
          <div className="pt-label mt-0.5">{patrol ? "Touring Top Threats" : "Cycle Top Threats"}</div>
        </div>
      </button>

      {/* Intel panel: top threats (click to fly) + trade-artery risk.
          Hidden in reallocation mode to avoid overlap with Capital Flows. */}
      {viewMode !== "reallocation" && (
        <div className="absolute top-[124px] right-4 z-20">
          <GlobeIntelPanel
            threats={threats}
            chokepoints={chokepointRisks}
            onCountry={(iso3) => {
              const m = countryMetrics.get(iso3);
              setSelectedCountry(iso3);
              setIsSpotlightActive(true);
              if (m) setFlyToCoordinates({ lat: m.lat, lng: m.lng, altitude: 1.6 });
            }}
            onChokepoint={(cp) => {
              setSelectedChokepoint(cp);
              setFlyToCoordinates({ lat: cp.lat, lng: cp.lng, altitude: 1.5 });
            }}
          />
        </div>
      )}

      {/* Hovered country tooltip -- bottom right corner */}
      {hoveredInfo && (
        <div
          className="pt-panel absolute bottom-4 right-4 px-4 py-3.5 backdrop-blur-md"
          style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
        >
          <div className="text-[14px] font-semibold tracking-tight text-[var(--pt-text)]">
            {hoveredInfo.name}{" "}
            <span className="pt-num text-[10px] text-[var(--pt-text-faint)]">({hoveredInfo.iso})</span>
          </div>
          <div className="text-[11px] mt-2 space-y-1">
            <div className="flex justify-between gap-6">
              <span className="pt-label">Crises</span>
              <span className="pt-num text-[var(--pt-text)]">{hoveredInfo.crisisCount}</span>
            </div>
            <div className="flex justify-between gap-6">
              <span className="pt-label">Total Funding</span>
              <span className="pt-num text-[var(--pt-blue-bright)]">${formatCompact(hoveredInfo.totalFunding)}</span>
            </div>
            <div className="flex justify-between gap-6">
              <span className="pt-label">People in Need</span>
              <span className="pt-num text-[var(--pt-text)]">{formatCompact(hoveredInfo.totalPeopleInNeed)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Legend */}
      <div
        className="pt-panel absolute bottom-[64px] left-4 px-4 py-3 backdrop-blur-md z-10 flex flex-col gap-2 pointer-events-none"
        style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
      >
        <div className="pt-label mb-1" style={{ color: "var(--pt-blue-bright)" }}>
          {viewMode === "funding-gap" ? "Funding Gap" : viewMode === "anomalies" ? "Oversight/Anomalies" : viewMode === "reallocation" ? "Capital Flows" : viewMode === "threat" ? "Composite Threat Index" : "Severity Index"}
        </div>
        {viewMode === "reallocation" ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="h-[3px] w-8 rounded-[1px]" style={{ background: "linear-gradient(to right, rgba(76,144,240,1), rgba(124,184,255,0.4))" }} />
              <span className="pt-num text-[9px] uppercase tracking-[0.1em] text-[var(--pt-text-faint)]">Pending transfer</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-[3px] w-8 rounded-[1px]" style={{ background: "linear-gradient(to right, rgba(50,164,103,1), rgba(114,202,155,0.5))" }} />
              <span className="pt-num text-[9px] uppercase tracking-[0.1em] text-[var(--pt-text-faint)]">Approved transfer</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full border border-[var(--pt-red-bright)]" />
              <span className="pt-num text-[9px] uppercase tracking-[0.1em] text-[var(--pt-text-faint)]">Recipient crisis</span>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <div className="h-[6px] w-32 rounded-[1px]" style={{
                background: `linear-gradient(to right, ${(viewMode === "funding-gap" ? FUNDING_GAP_STOPS : viewMode === "anomalies" ? OVERSIGHT_STOPS : viewMode === "threat" ? THREAT_STOPS : SEVERITY_STOPS)
                  .map(stop => `rgb(${stop[1]}, ${stop[2]}, ${stop[3]}) ${stop[0] * 100}%`)
                  .join(", ")
                  })`
              }} />
            </div>
            <div className="pt-num flex justify-between w-32 text-[9px] uppercase tracking-[0.1em] text-[var(--pt-text-faint)]">
              <span>{viewMode === "funding-gap" ? "Funded" : viewMode === "anomalies" ? "Covered" : viewMode === "threat" ? "Guarded" : "Low (1)"}</span>
              <span>{viewMode === "funding-gap" ? "Critical" : viewMode === "anomalies" ? "Overlooked" : viewMode === "threat" ? "Critical" : "High (5)"}</span>
            </div>
          </>
        )}
      </div>

      {/* Capital Flows summary panel */}
      {viewMode === "reallocation" && !selectedCountry && (
        <div
          className="pt-panel absolute top-[124px] right-4 z-20 w-[320px] backdrop-blur-md"
          style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
        >
          <div className="pt-panel-header">
            <span>Capital Flows · Proposed</span>
            <span className="pt-num text-[10px] text-[var(--pt-text-faint)] normal-case tracking-normal">
              {proposals.filter((p) => p.status !== "rejected").length} transfers
            </span>
          </div>
          <div className="max-h-[420px] overflow-y-auto pt-scroll">
            {proposals.filter((p) => p.status !== "rejected").map((p) => (
              <div key={p.proposal_id} className="px-4 py-2.5 border-b border-[var(--pt-border)] last:border-b-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="pt-num text-[11px] text-[var(--pt-text)]">
                    {p.donor.iso3}
                    <span className="text-[var(--pt-blue-bright)] mx-1.5">→</span>
                    {p.recipient.iso3}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="pt-num text-[12px] font-semibold text-[var(--pt-text)] tabular-nums">
                      ${formatCompact(p.amount_usd)}
                    </span>
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ background: p.status === "approved" ? "var(--pt-green-bright)" : "var(--pt-blue-bright)" }}
                      title={p.status}
                    />
                  </span>
                </div>
                <div className="text-[10px] text-[var(--pt-text-faint)] truncate mt-0.5" title={p.recipient.crisis_name ?? undefined}>
                  {p.recipient.crisis_name}
                </div>
              </div>
            ))}
          </div>
          <div className="px-4 py-2.5 border-t border-[var(--pt-border)] flex items-center justify-between">
            <span className="pt-label">Decide in Operations</span>
            <a href="/operations" className="pt-num text-[10px] tracking-[0.14em] uppercase text-[var(--pt-blue-bright)] hover:underline">
              Decision Center →
            </a>
          </div>
        </div>
      )}

      {loadingRisks && viewMode === "predictive-risks" && (
        <div
          className="pt-panel absolute top-[122px] left-1/2 -translate-x-1/2 backdrop-blur-md px-5 py-2.5 pt-num text-[10px] uppercase tracking-[0.18em] text-[var(--pt-blue-bright)] flex items-center gap-3"
          style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)", borderColor: "rgba(76,144,240,0.45)" }}
        >
          <div className="w-3.5 h-3.5 rounded-full border-2 border-[var(--pt-blue-bright)] border-t-transparent animate-spin"></div>
          GEMINI INTELLIGENCE: ANALYZING ACTIAN VECTOR ANOMALIES...
        </div>
      )}

      {/* Clicked-chokepoint detail card (bottom-center, above the timeline) */}
      {selectedChokepoint && (
        <div className="absolute bottom-[104px] left-1/2 -translate-x-1/2 z-30">
          <ChokepointDetail cp={selectedChokepoint} onClose={() => setSelectedChokepoint(null)} />
        </div>
      )}

      {/* Maritime commodity legend + filter (bottom-right, above the tooltip) */}
      {showMaritime && viewMode !== "reallocation" && maritime && !hoveredInfo && (
        <div className="absolute bottom-4 right-4 z-20">
          <MaritimeLegend
            lanes={maritime.lanes}
            hidden={hiddenCommodities}
            onToggle={(c) =>
              setHiddenCommodities((prev) => {
                const next = new Set(prev);
                next.has(c) ? next.delete(c) : next.add(c);
                return next;
              })
            }
          />
        </div>
      )}

      <GlobeControls globeRef={globeRef} />
      <GenieChartPanel />
      <CountryDetailOverlay countries={data} />
      <AgentActivityFeed />
    </div>
  );
}
