/**
 * Typed API client for the Crisis Topography backend.
 *
 * All functions fetch from the FastAPI backend and return typed responses.
 * Handles 503 (warehouse starting) with a specific error type so the UI
 * can show a "warming up" state instead of a generic error.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export class WarehouseStartingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WarehouseStartingError";
  }
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (res.status === 503) {
    throw new WarehouseStartingError(
      "The SQL warehouse is starting up. This may take 30-60 seconds on the free tier."
    );
  }

  if (!res.ok) {
    const text = await res.text();
    let message = `API error: ${res.status}`;
    try {
      const body = text ? JSON.parse(text) : {};
      const detail = body.detail;
      if (typeof detail === "string") {
        message = detail;
      } else if (Array.isArray(detail) && detail.length > 0) {
        const first = detail[0];
        const loc = first.loc ? first.loc.join(".") : "";
        const msg = first.msg ?? "";
        message = loc ? `${loc}: ${msg}` : msg;
      } else if (detail && typeof detail === "object" && !Array.isArray(detail)) {
        message = String(detail);
      }
    } catch {
      if (text) message = text.slice(0, 200);
    }
    throw new Error(message);
  }

  return res.json();
}

// -- Types --

export interface Country {
  location_code: string;
  location_name: string;
  population: number;
}

export interface MismatchEntry {
  location_code: string;
  location_name: string;
  severity: number;
  funding_requested: number;
  funding_received: number;
  coverage_ratio: number;
  mismatch_score: number;
  people_in_need: number;
  funding_per_capita: number;
}

export interface ProjectAnomaly {
  project_name: string;
  location_code: string;
  cluster_name: string;
  budget: number;
  anomaly_score: number;
  is_anomaly: boolean;
}

export interface ClusterBenchmark {
  cluster_name: string;
  project_count: number;
  mean_budget: number;
  median_budget: number;
  std_budget: number;
  min_budget: number;
  max_budget: number;
}

export interface AskResponse {
  answer: string;
  sources: { location_code: string; location_name: string }[];
}

export interface HealthResponse {
  status: string;
  data_loaded: boolean;
  warehouse: {
    warehouse_id: string;
    state: string;
    name: string;
  };
}

export interface Crisis {
  crisis_id: string;
  crisis_name: string;
  acaps_severity: number;
  severity_class: string;
  has_hrp: boolean;
  appeal_type: string;
  funding_state: string;
  people_in_need: number;
  target_beneficiaries: number;
  funding_usd: number;
  requirements_usd: number;
  funding_gap_usd: number;
  funding_coverage_pct: number;
  coverage_ratio: number;
  oversight_score: number;
  b2b_ratio: number;
  attention_views?: number | null;
  crisis_rank: number;
}

export interface GlobeCountry {
  iso3: string;
  country_name: string;
  lat: number;
  lng: number;
  crises: Crisis[];
}

export interface GlobeCrisesResponse {
  year: number;
  month: number | null;
  year_month: string;
  countries: GlobeCountry[];
}

// -- API Functions --

export async function getHealth(): Promise<HealthResponse> {
  return apiFetch("/api/health");
}

export async function getCountries(
  year: number = 2024
): Promise<{ year: number; countries: Country[] }> {
  return apiFetch(`/api/countries?year=${year}`);
}

export async function getMismatchData(): Promise<{
  count: number;
  mismatches: MismatchEntry[];
}> {
  return apiFetch("/api/mismatch");
}

export async function getMismatchDetail(
  iso3: string
): Promise<MismatchEntry> {
  return apiFetch(`/api/mismatch/${iso3}`);
}

export async function getProjectAnomalies(
  country?: string
): Promise<{ count: number; anomalies: ProjectAnomaly[] }> {
  const query = country ? `?country=${country}` : "";
  return apiFetch(`/api/projects/anomalies${query}`);
}

export async function getClusterBenchmarks(): Promise<{
  count: number;
  benchmarks: ClusterBenchmark[];
}> {
  return apiFetch("/api/clusters/benchmarks");
}

export async function compareCountries(
  a: string,
  b: string
): Promise<{ country_a: MismatchEntry; country_b: MismatchEntry }> {
  return apiFetch(`/api/compare?a=${a}&b=${b}`);
}

export async function askQuestion(
  question: string
): Promise<AskResponse> {
  return apiFetch("/api/ask", {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}

// -- Genie (Natural Language to SQL) --

export interface GenieColumn {
  name: string;
  type: string;
}

export interface GenieResponse {
  question: string;
  sql: string | null;
  columns: GenieColumn[];
  rows: (string | number | null)[][];
  description: string | null;
  conversation_id: string | null;
  message_id: string | null;
}

export async function queryGenie(
  question: string
): Promise<GenieResponse> {
  return apiFetch("/api/genie", {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}

// -- Globe endpoint functions --

export async function getGlobeCrises(
  year: number = 2024,
  month?: number | null
): Promise<GlobeCrisesResponse> {
  const params = new URLSearchParams({ year: String(year) });
  if (month != null) params.set("month", String(month));
  return apiFetch(`/api/globe/crises?${params}`);
}

export interface B2BProject {
  project_code: string | null;
  project_name: string | null;
  cluster: string | null;
  requested_funds: number | null;
  target_beneficiaries: number | null;
  b2b_ratio: number | null;
  cost_per_beneficiary: number | null;
  b2b_percentile: number | null;
  is_outlier: boolean;
  cluster_median_b2b: number | null;
  anomaly_score: number | null;
}

export interface GlobeB2BResponse {
  iso3: string;
  year: number;
  projects: B2BProject[];
  summary: {
    weighted_b2b: number | null;
    median_b2b: number | null;
    total_projects: number;
    outlier_count: number;
  };
}

export async function getGlobeB2B(
  iso3: string,
  year: number = 2024
): Promise<GlobeB2BResponse> {
  return apiFetch(`/api/globe/b2b?iso3=${iso3}&year=${year}`);
}

// -- Benchmark (project-level B2B comparison) --

export interface BenchmarkNeighbor {
  project_code: string | null;
  project_name: string | null;
  iso3: string | null;
  country_name: string | null;
  cluster: string | null;
  b2b_ratio: number | null;
  cost_per_beneficiary: number | null;
  b2b_delta: number | null;
  similarity_score: number | null;
}

export interface BenchmarkResponse {
  query_project: {
    project_code: string | null;
    project_name: string | null;
    cluster: string | null;
    b2b_ratio: number | null;
    cost_per_beneficiary: number | null;
  };
  neighbors: BenchmarkNeighbor[];
  insight: string;
  /** True when Actian Vector DB is unavailable and demo data is returned. */
  demo_mode?: boolean;
}

export async function benchmarkProject(
  projectCode: string,
  numNeighbors: number = 5
): Promise<BenchmarkResponse> {
  return apiFetch("/api/benchmark", {
    method: "POST",
    body: JSON.stringify({
      project_code: projectCode,
      num_neighbors: numNeighbors,
    }),
  });
}

/**
 * Triggers a PDF report download from the backend.
 * scope: "global" | "country"
 * iso3: required when scope === "country"
 */
export async function generateReport(
  scope: "global" | "country" = "global",
  iso3?: string
): Promise<void> {
  const params = new URLSearchParams({ scope });
  if (iso3) params.set("iso3", iso3);

  const res = await fetch(`${API_BASE}/report?${params}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `Report generation failed: ${res.status}`);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = scope === "country" && iso3
    ? `Report_${iso3}.pdf`
    : "Report_Global.pdf";
  a.click();
  URL.revokeObjectURL(url);
}

// -- Predictive Risks --

export interface PredictiveRisk {
  iso3: string;
  country_name: string;
  risk_level: "High" | "Critical" | "Moderate" | string;
  risk_title: string;
  risk_description: string;
  confidence_score: number;
  factors: string[];
}

export interface PredictiveResponse {
  risks: PredictiveRisk[];
}

export async function getPredictiveRisks(): Promise<PredictiveResponse> {
  return apiFetch("/api/predictive/risks");
}

// -- Reallocation (Decision Center ontology actions) --

export type ProposalStatus = "pending" | "approved" | "rejected";

export interface ProposalDonor {
  plan_key: string;
  hrp_code: string;
  hrp_name: string;
  iso3: string;
  country: string;
  requirements_usd: number | null;
  funding_usd: number | null;
  percent_funding: number | null;
  max_linked_severity: number | null;
}

export interface ProposalRecipient {
  crisis_id: string;
  crisis_name: string;
  iso3: string;
  country: string;
  severity: number | null;
  total_affected: number | null;
  funding_usd: number | null;
  requirements_usd: number | null;
  funding_gap_usd: number | null;
  percent_funding: number | null;
  overlooked: boolean;
}

export interface ReallocationProposal {
  proposal_id: string;
  status: ProposalStatus;
  amount_usd: number | null;
  donor: ProposalDonor;
  recipient: ProposalRecipient;
  rationale: string;
  factors: string[];
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  decision_note: string | null;
}

export interface ReallocationProposalsResponse {
  year: number;
  generated_at: string;
  equity_score_before: number | null;
  equity_score_after: number | null;
  proposals: ReallocationProposal[];
}

export interface AuditEvent {
  timestamp: string;
  proposal_id: string;
  action: "proposed" | "approved" | "rejected";
  actor: string;
  detail: string;
  prev_hash?: string;
  entry_hash?: string;
}

export interface AuditResponse {
  events: AuditEvent[];
}

export interface LedgerVerification {
  valid: boolean;
  length: number;
  checked: number;
  head_hash: string;
  broken_at: number | null;
  algorithm: string;
}

export async function verifyLedger(): Promise<LedgerVerification> {
  return apiFetch("/api/reallocation/ledger/verify");
}

export interface DecisionReceipt {
  proposal_content_hash: string;
  engine_thresholds_digest: string;
  dataset_fingerprint: string;
  year: number | null;
  equity_before: number | null;
  equity_after: number | null;
  receipt_hash: string;
}

export interface ProposalProvenance {
  bound: boolean;
  reason?: string;
  decided_by?: string;
  decided_at?: string;
  status?: string;
  receipt?: DecisionReceipt;
  verified?: boolean;
}

export async function getProposalProvenance(proposalId: string): Promise<ProposalProvenance> {
  return apiFetch(`/api/reallocation/proposals/${encodeURIComponent(proposalId)}/provenance`);
}

export interface PolicyCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface PolicyVerdict {
  permitted: boolean;
  actor: string;
  role: string;
  amount_usd: number;
  checks: PolicyCheck[];
  denied_reason: string | null;
}

export async function getProposalPolicy(
  proposalId: string,
  actor = "analyst",
  role = "analyst"
): Promise<PolicyVerdict> {
  const params = new URLSearchParams({ actor, role });
  return apiFetch(`/api/reallocation/proposals/${encodeURIComponent(proposalId)}/policy?${params}`);
}

export interface EquityTerm {
  crisis_id: string;
  label: string;
  iso3: string;
  severity: number | null;
  coverage_before: number;
  coverage_after: number;
  net_delta_usd: number;
  contribution: number;
}

export interface EquityLineage {
  year: number;
  formula: string;
  equity_before: number;
  equity_after: number;
  delta: number;
  affected_count: number;
  terms: EquityTerm[];
  verified: boolean;
}

export async function getEquityLineage(year?: number): Promise<EquityLineage> {
  const q = year != null ? `?year=${year}` : "";
  return apiFetch(`/api/reallocation/equity-lineage${q}`);
}

export async function getReallocationProposals(
  year?: number
): Promise<ReallocationProposalsResponse> {
  const query = year != null ? `?year=${year}` : "";
  return apiFetch(`/api/reallocation/proposals${query}`);
}

export async function decideReallocationProposal(
  proposalId: string,
  decision: "approve" | "reject",
  note?: string,
  reviewer?: string
): Promise<ReallocationProposal> {
  const body: Record<string, string> = { decision };
  if (note) body.note = note;
  if (reviewer) body.reviewer = reviewer;
  return apiFetch(
    `/api/reallocation/proposals/${encodeURIComponent(proposalId)}/decision`,
    {
      method: "POST",
      body: JSON.stringify(body),
    }
  );
}

export async function getReallocationAudit(): Promise<AuditResponse> {
  return apiFetch("/api/reallocation/audit");
}

export async function regenerateReallocationProposals(): Promise<ReallocationProposalsResponse> {
  return apiFetch("/api/reallocation/regenerate", { method: "POST" });
}


// -- Foundry live link --

export interface FoundryStatus {
  configured: boolean;
  host: string | null;
  folder_rid: string | null;
  dataset_rid: string | null;
  last_sync_at: string | null;
  last_transaction: string | null;
  last_error: string | null;
  synced_decisions: number;
  dataset_url?: string;
}

export async function getFoundryStatus(): Promise<FoundryStatus> {
  return apiFetch("/api/foundry/status");
}


// ═══════════════════════════════════════════════════════════════════
//  INTEL — multi-domain synthesizer (threats / maritime / graph)
// ═══════════════════════════════════════════════════════════════════

export type ThreatBand = "CRITICAL" | "SEVERE" | "ELEVATED" | "GUARDED";

export interface ThreatSignals {
  severity: number;
  funding_deficit: number;
  attention_deficit: number;
  conflict: number;
  maritime: number;
}

export interface ThreatConflict {
  id: string;
  name: string;
  iso3: string;
  lat: number;
  lng: number;
  intensity: number;
  kind: string;
  since: number;
  note: string;
}

export interface ThreatChokepointRef {
  id: string;
  name: string;
  criticality: number;
  trade_share: number;
  oil_transit_mbd: number;
}

export interface ThreatCrisisRef {
  crisis_id: string;
  crisis_name: string;
  severity: number | null;
  coverage: number;
  overlooked: boolean;
  total_affected: number | null;
}

export interface CountryThreat {
  iso3: string;
  country: string;
  cti: number;
  band: ThreatBand;
  signals: ThreatSignals;
  severity: number;
  coverage: number;
  funding_gap_usd: number;
  total_affected: number;
  attention_percentile: number | null;
  conflict: ThreatConflict | null;
  chokepoints: ThreatChokepointRef[];
  crises: ThreatCrisisRef[];
  headline: string;
  factors: string[];
}

export interface ThreatsResponse {
  year: number;
  weights: Record<string, number>;
  band_counts: Record<string, number>;
  count: number;
  threats: CountryThreat[];
}

export async function getThreats(
  year?: number,
  limit?: number
): Promise<ThreatsResponse> {
  const params = new URLSearchParams();
  if (year != null) params.set("year", String(year));
  if (limit != null) params.set("limit", String(limit));
  const q = params.toString();
  return apiFetch(`/api/intel/threats${q ? `?${q}` : ""}`);
}

export interface ChokepointRisk {
  id: string;
  name: string;
  lat: number;
  lng: number;
  littoral_iso3: string[];
  criticality: number;
  baseline_risk: number;
  live_risk: number;
  risk_delta: number;
  littoral_max_severity: number;
  littoral_max_conflict: number;
  oil_transit_mbd: number;
  trade_share: number;
  value_at_risk_usd: number;
  dependent_lanes: string[];
  note: string;
  reroute: string | null;
  band: ThreatBand;
}

export interface ChokepointRiskResponse {
  year: number;
  chokepoints: ChokepointRisk[];
}

export async function getChokepointRisk(
  year?: number
): Promise<ChokepointRiskResponse> {
  const q = year != null ? `?year=${year}` : "";
  return apiFetch(`/api/intel/chokepoints${q}`);
}

export interface Waypoint {
  lat: number;
  lng: number;
}

export interface MaritimeChokepoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  oil_transit_mbd: number;
  trade_share: number;
  littoral_iso3: string[];
  baseline_risk: number;
  note: string;
  reroute: string | null;
}

export interface MaritimePort {
  id: string;
  name: string;
  iso3: string;
  lat: number;
  lng: number;
  teu_million: number;
  kind: string;
}

export interface MaritimeLane {
  id: string;
  name: string;
  commodity: string;
  annual_value_usd: number;
  chokepoints: string[];
  waypoints: Waypoint[];
}

export interface MaritimeResponse {
  chokepoints: MaritimeChokepoint[];
  ports: MaritimePort[];
  lanes: MaritimeLane[];
  conflicts: ThreatConflict[];
}

export async function getMaritime(): Promise<MaritimeResponse> {
  return apiFetch("/api/intel/maritime");
}

export interface GraphNode {
  id: string;
  type: "country" | "crisis" | "plan" | "conflict" | "chokepoint" | "lane" | "commodity";
  label: string;
  [key: string]: unknown;
}

export interface GraphEdge {
  source: string;
  target: string;
  rel: string;
  [key: string]: unknown;
}

export interface GraphResponse {
  year: number;
  node_count: number;
  edge_count: number;
  type_counts: Record<string, number>;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export async function getEntityGraph(
  year?: number,
  topN?: number
): Promise<GraphResponse> {
  const params = new URLSearchParams();
  if (year != null) params.set("year", String(year));
  if (topN != null) params.set("top_n", String(topN));
  const q = params.toString();
  return apiFetch(`/api/intel/graph${q ? `?${q}` : ""}`);
}

export interface IntelSummary {
  year: number;
  totals: {
    countries_tracked: number;
    people_affected: number;
    unmet_funding_usd: number;
    critical_count: number;
    active_conflicts: number;
    chokepoints_tracked: number;
  };
  band_counts: Record<string, number>;
  top_threats: CountryThreat[];
  top_chokepoint_risks: ChokepointRisk[];
  most_overlooked: CountryThreat[];
}

export async function getIntelSummary(year?: number): Promise<IntelSummary> {
  const q = year != null ? `?year=${year}` : "";
  return apiFetch(`/api/intel/summary${q}`);
}

export interface IntelBrief {
  year: number;
  iso3: string;
  country: string;
  cti: number;
  band: ThreatBand;
  signals: ThreatSignals;
  headline: string;
  factors: string[];
  chokepoints: ChokepointRisk[];
  narrated: boolean;
  brief: string;
}

export async function getIntelBrief(
  iso3: string,
  year?: number
): Promise<IntelBrief> {
  const params = new URLSearchParams({ iso3 });
  if (year != null) params.set("year", String(year));
  return apiFetch(`/api/intel/brief?${params}`);
}

export interface AffectedLane {
  id: string;
  name: string;
  commodity: string;
  annual_value_usd: number;
  hit_chokepoints: string[];
  reroutable: boolean;
  added_days: number | null;
  reroute_via: string;
}

export interface FoodExposed {
  iso3: string;
  country: string;
  crisis_name: string;
  severity: number | null;
}

export interface ScenarioResponse {
  year: number;
  closed: { id: string; name: string }[];
  impact_score: number;
  band: ThreatBand;
  total_value_at_risk_usd: number;
  value_stranded_usd: number;
  value_rerouted_usd: number;
  oil_removed_mbd: number;
  trade_share_disrupted: number;
  max_added_transit_days: number;
  commodity_breakdown: { commodity: string; value_usd: number }[];
  affected_lanes: AffectedLane[];
  grain_corridor_hit: boolean;
  food_security_exposed: FoodExposed[];
  headline: string;
}

export async function getScenario(
  closeIds: string[],
  year?: number
): Promise<ScenarioResponse> {
  const params = new URLSearchParams({ close: closeIds.join(",") });
  if (year != null) params.set("year", String(year));
  return apiFetch(`/api/intel/scenario?${params}`);
}

export interface FeedEvent {
  kind: "THREAT" | "MARITIME" | "CONFLICT" | "OVERLOOKED";
  level: ThreatBand;
  text: string;
  ts: string;
  seq: number;
}

export async function getIntelFeed(year?: number): Promise<{ events: FeedEvent[] }> {
  const q = year != null ? `?year=${year}` : "";
  return apiFetch(`/api/intel/feed${q}`);
}

export interface TrajectoryPoint {
  year: number;
  cti: number;
  band: ThreatBand;
  signals: ThreatSignals;
}

export async function getThreatTrajectory(
  iso3: string
): Promise<{ iso3: string; series: TrajectoryPoint[] }> {
  return apiFetch(`/api/intel/trajectory?iso3=${iso3}`);
}

export interface GlobalBrief {
  year: number;
  narrated: boolean;
  brief: string;
  facts: {
    countries: number;
    critical: string[];
    overlooked: string[];
    active_conflicts: number;
    unmet_funding_usd: number;
  };
}

export async function getGlobalBrief(year?: number): Promise<GlobalBrief> {
  const q = year != null ? `?year=${year}` : "";
  return apiFetch(`/api/intel/global-brief${q}`);
}


// ═══════════════════════════════════════════════════════════════════
//  AIP AGENT — "Pablo": reasons over the ontology, proposes governed actions
// ═══════════════════════════════════════════════════════════════════

export type ToolKind = "object_query" | "logic_function" | "action";

export interface AgentTool {
  name: string;
  kind: ToolKind;
  object_type: string | null;
  signature: string;
  purpose: string;
}

export interface AgentConfig {
  name: string;
  system_prompt: string;
  llm_available: boolean;
  tools: AgentTool[];
  suggestions: string[];
}

export async function getAgentConfig(): Promise<AgentConfig> {
  return apiFetch("/api/agent/config");
}

/** A touched ontology object, rendered as a typed chip in the trace. */
export interface AgentObject {
  id: string;
  label: string;
  [key: string]: unknown;
}

export interface AgentStep {
  tool: string;
  kind: ToolKind;
  object_type: string | null;
  signature: string;
  input: Record<string, unknown>;
  summary: string;
  object_count: number;
  objects: AgentObject[];
  metrics?: Record<string, unknown> | null;
}

export interface AgentProposedAction {
  type: string;
  requires_approval: boolean;
  proposal_id: string;
  donor: string;
  donor_country: string;
  recipient: string;
  recipient_country: string;
  amount_usd: number;
  rationale: string;
  equity_before: number | null;
  equity_after: number | null;
  href: string;
}

export interface AgentGuardrail {
  refused: boolean;
  action: string;
  reason: string;
  proposal_id: string | null;
  href: string;
}

export interface AgentResponse {
  query: string;
  year: number;
  agent: string;
  intent: string;
  narrated: boolean;
  plan: string[];
  steps: AgentStep[];
  answer: string;
  links: { label: string; href: string }[];
  proposed_action: AgentProposedAction | null;
  guardrail?: AgentGuardrail | null;
  context_used?: { kind: string; label: string; from: string } | null;
  grounding: { objects_touched: number; tools_called: number };
}

export async function runAgentQuery(
  query: string,
  opts?: { year?: number; sessionId?: string }
): Promise<AgentResponse> {
  const body: Record<string, unknown> = { query };
  if (opts?.year != null) body.year = opts.year;
  if (opts?.sessionId) body.session_id = opts.sessionId;
  return apiFetch("/api/agent/query", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

// ── ontology lineage ───────────────────────────────────────────────────────

export interface LineageDerivation {
  field: string;
  value: number | boolean | null;
  kind: "ingested" | "aggregation" | "derived";
  formula: string;
  source_column?: string;
  depends_on?: string[];
}

export interface LineageUpstream {
  object_type: string;
  primary_key: string;
  label: string;
  hrp_code?: string;
  requirements_usd?: number;
  funding_usd?: number;
  percent_funding?: number | null;
  severity?: number | null;
}

export interface LineageResponse {
  object_type: string;
  primary_key: string;
  label: string;
  object: Record<string, unknown>;
  derivations: LineageDerivation[];
  verification?: {
    recomputed_requirements_usd: number;
    recomputed_funding_usd: number;
    published_requirements_usd: number;
    published_funding_usd: number;
    matches: boolean;
    method: string;
  };
  link: { name: string; kind: string; traversed: number };
  upstream: LineageUpstream[];
  source: {
    dataset: string;
    rows_contributing: number;
    providers: { signal: string; provider: string; column: string }[];
    note: string;
  };
}

export async function getLineage(
  type: string,
  id: string,
  year: number
): Promise<LineageResponse> {
  const params = new URLSearchParams({ type, id, year: String(year) });
  return apiFetch(`/api/ontology/lineage?${params}`);
}

// ── cross-domain entity resolution ─────────────────────────────────────────

export interface ResolutionRecord {
  domain: string;
  source: string;
  record_key: string;
  label: string;
  free_text_name?: string;
  fields: Record<string, unknown>;
}

export interface EntityResolution {
  canonical: { object_type: string; iso3: string; country: string };
  join_key: string;
  records: ResolutionRecord[];
  record_count: number;
  domains: string[];
  domain_count: number;
  aliases: string[];
  confidence: number;
}

export async function getEntityResolution(iso3: string): Promise<EntityResolution> {
  return apiFetch(`/api/ontology/resolve?iso3=${encodeURIComponent(iso3)}`);
}
