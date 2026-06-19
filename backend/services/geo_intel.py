"""Geospatial intelligence reference layer.

Curated, real-world reference data for the multi-domain intelligence
synthesizer: maritime chokepoints, major container/oil ports, primary
shipping lanes, traded commodities, and a baseline of active armed
conflicts (2022-2026).

This is the second domain the platform fuses on top of the humanitarian
ontology (Crisis / ResponsePlanAllocation). The thesis of the synthesizer
(services/synthesizer.py) is that a crisis sitting on top of a maritime
chokepoint or an active conflict is a *strategic* exposure, not only a
humanitarian one — a fact no single dataset reveals on its own.

Figures are public, well-established orders of magnitude (EIA / UNCTAD /
Lloyd's List / ACLED-class reporting), encoded as static reference so the
platform runs fully offline. They are intentionally rounded; the engine
uses them as relative weights, never as precise accounting.
"""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from functools import lru_cache


# ---------------------------------------------------------------------------
# Maritime chokepoints — the arteries of global trade
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Chokepoint:
    id: str
    name: str
    lat: float
    lng: float
    # Daily seaborne crude + products that transit, million barrels/day
    oil_transit_mbd: float
    # Share of global *seaborne trade* (all cargo) that transits, 0-1
    trade_share: float
    # Bordering / controlling states (ISO3) — the geopolitical exposure
    littoral_iso3: list[str]
    # 0-1 baseline disruption risk from standing geopolitics (pre-fusion)
    baseline_risk: float
    note: str
    # Primary alternative routing if closed (longer / costlier)
    reroute: str | None = None


CHOKEPOINTS: list[Chokepoint] = [
    Chokepoint(
        "hormuz", "Strait of Hormuz", 26.57, 56.25,
        oil_transit_mbd=21.0, trade_share=0.030,
        littoral_iso3=["IRN", "OMN", "ARE"], baseline_risk=0.86,
        note="~21 Mb/d — roughly a fifth of global petroleum liquids. Declared "
             "closed by Iran during the Feb-2026 war; open transits fell to "
             "near zero through May before an April ceasefire and a June "
             "reopening MoU. No practical seaborne bypass for Gulf crude.",
        reroute="East-West & Petroline pipelines (partial only)",
    ),
    Chokepoint(
        "malacca", "Strait of Malacca", 2.5, 101.4,
        oil_transit_mbd=16.0, trade_share=0.300,
        littoral_iso3=["IDN", "MYS", "SGP"], baseline_risk=0.34,
        note="~30% of all seaborne trade and the main oil artery to China, "
             "Japan and South Korea; just 1.7 nm wide at Phillips Channel.",
        reroute="Sunda / Lombok Straits (adds days, draft-limited)",
    ),
    Chokepoint(
        "bab_el_mandeb", "Bab-el-Mandeb", 12.6, 43.4,
        oil_transit_mbd=6.2, trade_share=0.120,
        littoral_iso3=["YEM", "DJI", "ERI"], baseline_risk=0.80,
        note="Gateway between the Gulf of Aden and the Red Sea / Suez. A "
             "tentative carrier return began in early 2026, but resurgent "
             "Houthi strikes and the Iran war stalled any large-scale move "
             "back off the Cape.",
        reroute="Cape of Good Hope (+10-14 days Asia↔Europe)",
    ),
    Chokepoint(
        "suez", "Suez Canal", 30.02, 32.55,
        oil_transit_mbd=9.2, trade_share=0.120,
        littoral_iso3=["EGY"], baseline_risk=0.55,
        note="~12% of global trade and ~30% of container volume. Transits "
             "ran ~60% below pre-crisis levels into 2026 as boxes stayed on "
             "the Cape; a tentative carrier return is underway but fragile.",
        reroute="Cape of Good Hope (+10-14 days, +$ bunker)",
    ),
    Chokepoint(
        "bosphorus", "Turkish Straits (Bosphorus)", 41.1, 29.05,
        oil_transit_mbd=3.2, trade_share=0.030,
        littoral_iso3=["TUR"], baseline_risk=0.48,
        note="Sole outlet for Black Sea / Caspian crude and the Ukrainian "
             "grain corridor; transit governed by the Montreux Convention.",
        reroute="None (landlocked Black Sea)",
    ),
    Chokepoint(
        "panama", "Panama Canal", 9.08, -79.68,
        oil_transit_mbd=1.8, trade_share=0.050,
        littoral_iso3=["PAN"], baseline_risk=0.24,
        note="~5% of global maritime trade. Recovered to full capacity "
             "(38 daily slots) after the 2023-24 Gatún Lake drought; the "
             "standing 2026 risk is a fresh El Niño watch, not low water.",
        reroute="Strait of Magellan / US land bridge (far costlier)",
    ),
    Chokepoint(
        "gibraltar", "Strait of Gibraltar", 35.97, -5.5,
        oil_transit_mbd=4.0, trade_share=0.100,
        littoral_iso3=["ESP", "MAR", "GBR"], baseline_risk=0.20,
        note="Atlantic gateway to the Mediterranean and the Suez approach.",
        reroute="None for Med-bound traffic",
    ),
    Chokepoint(
        "danish", "Danish Straits", 55.5, 11.0,
        oil_transit_mbd=3.3, trade_share=0.030,
        littoral_iso3=["DNK", "SWE"], baseline_risk=0.30,
        note="Principal export route for Russian Baltic crude; a sanctions / "
             "shadow-fleet pressure point.",
        reroute="None (Baltic outlet)",
    ),
    Chokepoint(
        "taiwan", "Taiwan Strait", 24.5, 119.5,
        oil_transit_mbd=10.0, trade_share=0.200,
        littoral_iso3=["TWN", "CHN"], baseline_risk=0.66,
        note="A majority of the world's largest container ships transit; the "
             "single highest-stakes great-power flashpoint at sea.",
        reroute="East of Taiwan (+fuel, exposed to weather)",
    ),
    Chokepoint(
        "good_hope", "Cape of Good Hope", -34.84, 19.5,
        oil_transit_mbd=5.0, trade_share=0.090,
        littoral_iso3=["ZAF"], baseline_risk=0.12,
        note="The fallback artery when the Red Sea closes — already absorbing "
             "diverted Asia↔Europe traffic.",
        reroute="It *is* the reroute",
    ),
    Chokepoint(
        "dover", "Strait of Dover", 51.0, 1.45,
        oil_transit_mbd=2.5, trade_share=0.090,
        littoral_iso3=["GBR", "FRA"], baseline_risk=0.15,
        note="The world's busiest shipping lane by transit count, linking the "
             "North Sea and the Atlantic.",
        reroute="North-about Scotland (far longer)",
    ),
]


# ---------------------------------------------------------------------------
# Major ports — throughput anchors for the lane network
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Port:
    id: str
    name: str
    iso3: str
    lat: float
    lng: float
    teu_million: float   # annual container throughput, million TEU
    kind: str            # "container" | "oil" | "mixed"


PORTS: list[Port] = [
    Port("shanghai", "Shanghai", "CHN", 31.23, 121.50, 49.3, "container"),
    Port("singapore", "Singapore", "SGP", 1.26, 103.83, 39.0, "container"),
    Port("ningbo", "Ningbo-Zhoushan", "CHN", 29.87, 122.0, 35.3, "container"),
    Port("shenzhen", "Shenzhen", "CHN", 22.55, 114.1, 30.0, "container"),
    Port("qingdao", "Qingdao", "CHN", 36.07, 120.32, 27.0, "container"),
    Port("busan", "Busan", "KOR", 35.1, 129.04, 23.0, "container"),
    Port("rotterdam", "Rotterdam", "NLD", 51.95, 4.14, 14.5, "mixed"),
    Port("dubai", "Jebel Ali (Dubai)", "ARE", 25.01, 55.06, 14.0, "container"),
    Port("portklang", "Port Klang", "MYS", 3.0, 101.39, 13.2, "container"),
    Port("antwerp", "Antwerp-Bruges", "BEL", 51.30, 4.31, 13.5, "mixed"),
    Port("tanjung", "Tanjung Pelepas", "MYS", 1.36, 103.55, 10.5, "container"),
    Port("losangeles", "Los Angeles / Long Beach", "USA", 33.74, -118.26, 17.3, "container"),
    Port("hamburg", "Hamburg", "DEU", 53.54, 9.97, 8.3, "container"),
    Port("portsaid", "Port Said", "EGY", 31.26, 32.30, 4.0, "container"),
    Port("colombo", "Colombo", "LKA", 6.95, 79.84, 7.0, "container"),
    Port("jeddah", "Jeddah", "SAU", 21.48, 39.16, 5.8, "container"),
    Port("hongkong", "Hong Kong", "HKG", 22.30, 114.13, 14.4, "container"),
    Port("newyork", "New York / New Jersey", "USA", 40.66, -74.05, 9.5, "container"),
    Port("santos", "Santos", "BRA", -23.98, -46.30, 4.8, "mixed"),
    Port("durban", "Durban", "ZAF", -29.87, 31.03, 2.9, "mixed"),
    Port("mundra", "Mundra", "IND", 22.84, 69.70, 7.4, "container"),
    Port("ras_tanura", "Ras Tanura", "SAU", 26.64, 50.16, 0.0, "oil"),
    Port("kharg", "Kharg Island", "IRN", 29.23, 50.32, 0.0, "oil"),
    Port("novorossiysk", "Novorossiysk", "RUS", 44.72, 37.78, 0.0, "oil"),
]


# ---------------------------------------------------------------------------
# Primary shipping lanes — ordered waypoints through the chokepoints
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Lane:
    id: str
    name: str
    commodity: str
    annual_value_usd: float       # rough annual cargo value carried
    chokepoints: list[str]        # chokepoint ids it depends on, in order
    waypoints: list[tuple[float, float]]  # (lat, lng) polyline for the globe


LANES: list[Lane] = [
    # ── Containers ──────────────────────────────────────────────────────
    Lane(
        # Heavily reduced since late 2023 — most boxes now divert via the Cape
        # (see cape_route) to avoid the Red Sea / Bab-el-Mandeb threat.
        "asia_europe", "Asia → Europe (Suez · reduced by Red Sea diversions)", "containers",
        2.2e11,
        ["malacca", "bab_el_mandeb", "suez", "gibraltar"],
        [(31.23, 121.5), (1.26, 103.83), (2.5, 101.4), (6.95, 79.84),
         (12.6, 43.4), (20.0, 38.0), (30.02, 32.55), (35.97, -5.5),
         (51.95, 4.14)],
    ),
    Lane(
        "transpacific", "Trans-Pacific (Asia → US West)", "containers",
        6.5e11,
        ["taiwan"],
        [(31.23, 121.5), (24.5, 119.5), (35.0, 150.0), (40.0, -160.0),
         (33.74, -118.26)],
    ),
    Lane(
        "asia_useast", "Asia → US East Coast (via Panama)", "containers",
        4.2e11,
        ["taiwan", "panama"],
        [(31.23, 121.5), (24.5, 119.5), (20.0, 150.0), (15.0, -170.0),
         (12.0, -120.0), (9.08, -79.68), (16.0, -75.0), (25.0, -76.0),
         (40.66, -74.05)],
    ),
    Lane(
        "transatlantic", "Trans-Atlantic", "containers",
        3.2e11,
        ["dover"],
        [(51.95, 4.14), (51.0, 1.45), (49.0, -10.0), (43.0, -40.0),
         (40.66, -74.05)],
    ),
    Lane(
        "intra_asia", "Intra-Asia trade", "containers",
        5.0e11,
        ["malacca"],
        [(35.1, 129.04), (31.23, 121.5), (22.3, 114.13), (1.26, 103.83),
         (2.5, 101.4), (3.0, 101.39), (13.0, 100.9)],
    ),
    Lane(
        # Now the primary Asia↔Europe container artery — ~$800B/yr of boxes
        # rerouted off the Red Sea around southern Africa since the crisis.
        "cape_route", "Asia → Europe (Cape · primary since Red Sea crisis)", "containers",
        8.0e11,
        ["malacca", "good_hope", "gibraltar"],
        [(1.26, 103.83), (2.5, 101.4), (6.95, 79.84), (-5.0, 60.0),
         (-34.84, 19.5), (-15.0, 5.0), (10.0, -18.0), (35.97, -5.5),
         (51.95, 4.14)],
    ),
    # ── Crude oil ───────────────────────────────────────────────────────
    Lane(
        "gulf_asia", "Persian Gulf → East Asia (crude)", "crude oil",
        7.0e11,
        ["hormuz", "malacca"],
        [(29.23, 50.32), (26.57, 56.25), (20.0, 62.0), (6.95, 79.84),
         (2.5, 101.4), (1.26, 103.83), (22.55, 114.1), (31.23, 121.5)],
    ),
    Lane(
        "gulf_europe", "Persian Gulf → Europe (crude)", "crude oil",
        3.5e11,
        ["hormuz", "bab_el_mandeb", "suez"],
        [(26.57, 56.25), (15.0, 52.0), (12.6, 43.4), (20.0, 38.0),
         (30.02, 32.55), (35.97, -5.5), (43.0, -9.0), (51.95, 4.14)],
    ),
    Lane(
        "gulf_us", "Persian Gulf → US Gulf (crude, via Cape)", "crude oil",
        1.8e11,
        ["hormuz", "good_hope"],
        [(26.57, 56.25), (15.0, 60.0), (-5.0, 55.0), (-34.84, 19.5),
         (-10.0, -10.0), (15.0, -45.0), (25.0, -85.0), (29.3, -94.8)],
    ),
    Lane(
        "westafrica_europe", "West Africa → Europe (crude)", "crude oil",
        1.4e11,
        ["gibraltar"],
        [(6.4, 3.4), (0.0, 0.0), (20.0, -17.0), (35.97, -5.5), (43.0, -9.0),
         (51.95, 4.14)],
    ),
    Lane(
        "russia_baltic", "Russian Baltic crude", "crude oil",
        1.2e11,
        ["danish"],
        [(59.9, 30.2), (59.4, 24.7), (55.5, 11.0), (57.0, 8.0), (51.95, 4.14)],
    ),
    # ── LNG ─────────────────────────────────────────────────────────────
    Lane(
        "qatar_asia_lng", "Qatar → East Asia (LNG)", "LNG",
        1.6e11,
        ["hormuz", "malacca"],
        [(25.9, 51.6), (26.57, 56.25), (20.0, 62.0), (6.95, 79.84),
         (2.5, 101.4), (1.26, 103.83), (22.55, 114.1), (31.23, 121.5)],
    ),
    Lane(
        "usgulf_asia_lng", "US Gulf → Asia (LNG, via Panama)", "LNG",
        1.1e11,
        ["panama"],
        [(29.3, -94.8), (18.0, -88.0), (9.08, -79.68), (8.0, -100.0),
         (15.0, -140.0), (22.0, 175.0), (28.0, 140.0), (31.23, 121.5)],
    ),
    Lane(
        "usgulf_europe_lng", "US Gulf → Europe (LNG)", "LNG",
        9.0e10,
        ["gibraltar"],
        [(29.3, -94.8), (25.0, -80.0), (32.0, -45.0), (40.0, -15.0),
         (35.97, -5.5), (43.0, -5.0), (51.95, 4.14)],
    ),
    # ── Grain ───────────────────────────────────────────────────────────
    Lane(
        "blacksea_grain", "Black Sea grain corridor", "grain",
        4.0e10,
        ["bosphorus", "suez", "bab_el_mandeb"],
        [(46.48, 30.74), (44.62, 33.52), (41.1, 29.05), (40.0, 26.0),
         (35.0, 28.0), (31.5, 32.3), (30.02, 32.55), (20.0, 38.0),
         (12.6, 43.4)],
    ),
    Lane(
        "usgulf_grain", "US Gulf → Asia (grain, via Panama)", "grain",
        5.5e10,
        ["panama"],
        [(29.3, -94.8), (18.0, -88.0), (9.08, -79.68), (8.0, -105.0),
         (18.0, -150.0), (28.0, 150.0), (31.23, 121.5)],
    ),
    # ── Dry bulk (iron ore / coal) ──────────────────────────────────────
    Lane(
        "australia_china", "Australia → China (iron ore / coal)", "dry bulk",
        2.2e11,
        [],
        [(-20.6, 116.7), (-8.0, 120.0), (4.0, 120.0), (15.0, 117.0),
         (22.55, 114.1), (29.87, 122.0)],
    ),
    Lane(
        "brazil_china", "Brazil → China (iron ore, via Cape)", "dry bulk",
        9.0e10,
        ["good_hope", "malacca"],
        [(-23.98, -46.30), (-34.0, 18.0), (-34.84, 19.5), (-20.0, 60.0),
         (2.5, 101.4), (1.26, 103.83), (22.55, 114.1), (29.87, 122.0)],
    ),
]


# ---------------------------------------------------------------------------
# Active armed conflicts (2022-2026 baseline)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Conflict:
    id: str
    name: str
    iso3: str
    lat: float
    lng: float
    intensity: float       # 0-1 standing intensity (fatalities / spread)
    kind: str              # "interstate" | "civil" | "insurgency" | "gang"
    since: int             # year the current phase escalated
    note: str


CONFLICTS: list[Conflict] = [
    Conflict("ukraine", "Russia–Ukraine war", "UKR", 48.5, 34.0, 0.98,
             "interstate", 2022,
             "Largest interstate war in Europe since 1945; grinding "
             "Pokrovsk-axis fighting (Russia past 1M casualties) and a "
             "fragile temporary Black Sea grain corridor."),
    Conflict("iran", "Iran–Israel/US war (2026)", "IRN", 32.4, 53.7, 0.83,
             "interstate", 2026,
             "Feb-2026 Israeli–US strikes on Iran's nuclear and missile "
             "program; Iran declared the Strait of Hormuz closed and open "
             "transits fell to near zero before an April ceasefire and a "
             "June reopening MoU."),
    Conflict("gaza", "Gaza / Israel", "PSE", 31.4, 34.4, 0.74,
             "interstate", 2023,
             "Oct-2025 ceasefire holding but fragile along the 'yellow line'; "
             "77% of Gaza still acute-food-insecure. Sparked the Red Sea "
             "anti-shipping campaign on Bab-el-Mandeb."),
    Conflict("sudan", "Sudan civil war", "SDN", 15.5, 32.5, 0.96,
             "civil", 2023,
             "RSF seized El Fasher (Oct 2025); ~12M displaced and IPC-5 "
             "famine. The world's largest crisis — and near-invisible in "
             "global attention."),
    Conflict("yemen", "Yemen war / Houthi theatre", "YEM", 15.5, 44.2, 0.84,
             "civil", 2015,
             "Source of Red Sea / Bab-el-Mandeb missile and drone strikes on "
             "shipping."),
    Conflict("myanmar", "Myanmar civil war", "MMR", 21.0, 96.0, 0.80,
             "civil", 2021,
             "Post-coup resistance war across multiple fronts."),
    Conflict("sahel_mali", "Sahel insurgency (Mali)", "MLI", 17.0, -3.0, 0.74,
             "insurgency", 2012,
             "Jihadist insurgency across the central Sahel."),
    Conflict("sahel_bfa", "Sahel insurgency (Burkina Faso)", "BFA", 12.5, -1.5, 0.78,
             "insurgency", 2018,
             "Highest terrorism-fatality burden globally in recent years."),
    Conflict("drc", "DR Congo (east)", "COD", -1.5, 28.8, 0.85,
             "insurgency", 2022,
             "M23 holds Goma and Bukavu after the 2025 offensives; mineral-"
             "rich Kivus; the response plan is barely a fifth funded."),
    Conflict("ethiopia", "Ethiopia (Amhara / Tigray aftermath)", "ETH", 11.5, 38.5, 0.66,
             "civil", 2020,
             "Post-Tigray instability; severe and chronically underfunded."),
    Conflict("syria", "Syria", "SYR", 35.0, 38.5, 0.6,
             "civil", 2011,
             "Frozen-then-shifting conflict; transitional instability."),
    Conflict("somalia", "Somalia (al-Shabaab)", "SOM", 4.0, 46.0, 0.72,
             "insurgency", 2009,
             "Long-running insurgency plus Gulf of Aden piracy resurgence."),
    Conflict("haiti", "Haiti gang collapse", "HTI", 18.6, -72.3, 0.7,
             "gang", 2023,
             "State collapse under coalition gang control of Port-au-Prince."),
    Conflict("sahel_ner", "Sahel insurgency (Niger)", "NER", 14.0, 7.0, 0.6,
             "insurgency", 2023,
             "Post-coup junta; expanding insurgent footprint."),
]


# ---------------------------------------------------------------------------
# Lookups / serialization
# ---------------------------------------------------------------------------

@lru_cache(maxsize=1)
def chokepoints_by_id() -> dict[str, Chokepoint]:
    return {c.id: c for c in CHOKEPOINTS}


@lru_cache(maxsize=1)
def conflict_by_iso3() -> dict[str, Conflict]:
    # Strongest conflict per country wins the lookup
    out: dict[str, Conflict] = {}
    for c in sorted(CONFLICTS, key=lambda x: x.intensity, reverse=True):
        out.setdefault(c.iso3, c)
    return out


@lru_cache(maxsize=1)
def chokepoints_by_littoral() -> dict[str, list[Chokepoint]]:
    out: dict[str, list[Chokepoint]] = {}
    for cp in CHOKEPOINTS:
        for iso in cp.littoral_iso3:
            out.setdefault(iso, []).append(cp)
    return out


def serialize_chokepoint(c: Chokepoint) -> dict:
    return asdict(c)


def serialize_port(p: Port) -> dict:
    return asdict(p)


def serialize_lane(l: Lane) -> dict:
    d = asdict(l)
    # JSON-friendly waypoints
    d["waypoints"] = [{"lat": lat, "lng": lng} for lat, lng in l.waypoints]
    return d


def serialize_conflict(c: Conflict) -> dict:
    return asdict(c)
