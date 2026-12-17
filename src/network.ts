// Builds the compact data files (data/stations.json, graph.json, facilities.json, bus.json)
// from parsed ODPT records, GTFS-Pathways and GTFS bus tables. Used by scripts/build-data.mjs
// (via Node's type stripping, hence the explicit .ts extensions) and by tests on the fixtures.

import type { Multi, Operator, Railway, Station, StationFacility, TrainRun, BarrierFreeFacility } from "./odpt-parse.ts";
import type { CsvRow } from "./gtfs.ts";
import { floorLabel, sameStationName, streetWalk, type HokonaviStation, type WalkNetwork } from "./hokonavi.ts";
import { gtfsMinutes } from "./gtfs.ts";
import type { GapReason } from "./gaps.ts";

export type DataSource = "fixtures" | "odpt";

export interface StationRecord {
  id: string;
  railway: string;
  operator: string;
  code?: string;
  name: Multi;
  lat?: number;
  lon?: number;
  /** Stations of different lines that form one interchange share a group id, e.g. "Otemachi". */
  group: string;
}

export interface RailwayRecord {
  id: string;
  operator: string;
  name: Multi;
  lineCode?: string;
  color?: string;
  /** Station ids in line order. */
  stations: string[];
}

export interface StationsFile {
  source: DataSource;
  builtAt: string;
  operators: { id: string; name: Multi }[];
  railways: RailwayRecord[];
  stations: StationRecord[];
}

/**
 * "step-free": proven for the whole transfer (both stations' exits and the street walk, or a path inside one station).
 * "one-side": the street walk is step-free and one station's exit is proven, the other station's exit is not in the data.
 */
export type StepFree = "step-free" | "one-side" | "stairs" | "unknown";

/** How a step-free verdict was reached: a street walk between two proven exits, or a path inside one station's data. */
export type TransferBasis = "both-ends" | "in-station";

export interface Evidence {
  kind: BarrierFreeFacility["kind"];
  place?: string;
  source: string;
}

export interface RideEdge {
  kind: "ride";
  from: string;
  to: string;
  railway: string;
  minutes: number;
  /** "timetable" (median of train runs or recorded travel times) or "distance" (estimated). */
  basis: "timetable" | "distance";
}

export interface TransferEdge {
  kind: "transfer";
  from: string;
  to: string;
  minutes: number;
  /** True when no transfer time was published and a default was used. */
  estimated: boolean;
  stepFree: StepFree;
  evidence: Evidence[];
  /** Set on "step-free" transfers: what proved them. */
  basis?: TransferBasis;
  /** Station ids whose step-free exit is not in the data, when the street walk itself is step-free. */
  unconfirmed?: string[];
  /** Why the verdict is not "step-free" (unknown and one-side transfers). */
  reason?: GapReason;
}

export interface GraphFile {
  source: DataSource;
  builtAt: string;
  edges: (RideEdge | TransferEdge)[];
}

export interface GroupFacilities {
  group: string;
  name: Multi;
  elevators: Evidence[];
  escalators: Evidence[];
  accessibleToilets: Evidence[];
  stairs: Evidence[];
  /** Whether a step-free route exists from street to platform; null when no data. */
  stepFreeExit: boolean | null;
  /** Entrances with a step-free path to the platforms (from GTFS-Pathways). */
  stepFreeEntrances: string[];
  sources: string[];
}

/** Step-free exit of one operator's station (one station id), from that operator's own data. */
export interface StationExit {
  /** true: a step-free path from the street to this line's platforms; false: the data shows none. */
  stepFree: boolean;
  /** Entrances (or a description of the path) the data names. */
  entrances: string[];
  source: string;
}

export interface FacilitiesFile {
  source: DataSource;
  builtAt: string;
  stations: Record<string, GroupFacilities>;
  /** By station id. A station without an entry has no exit data of its own. */
  exits: Record<string, StationExit>;
}

export interface BusStopOnRoute {
  stopId: string;
  name: string;
  group: string;
  /** Walk from the bus stop to the nearest station of the group. */
  walkMinutes: number;
  /** Minutes after the first stop of the representative trip. */
  atMinute: number;
}

export interface BusRoute {
  id: string;
  name: string;
  headsign: string;
  stops: BusStopOnRoute[];
}

export interface BusFile {
  source: DataSource;
  builtAt: string;
  routes: BusRoute[];
}

export interface PathwayStation {
  name: string;
  codes: string[];
  elevators: number;
  stepFreeEntrances: string[];
  entrances: number;
  /** Who publishes these pathways ("都営" / "JR東日本"), for the evidence label. */
  publisher?: string;
  /** Step-free entrances by platform code; a code is listed only when every platform with it reaches an entrance and back without stairs or escalators. */
  exitsByCode?: Record<string, string[]>;
  /** Platform codes joined by a step-free path inside the station, both ways (sorted pairs). */
  stepFreePairs?: [string, string][];
}

export interface NetworkInput {
  source: DataSource;
  builtAt: string;
  operators: Operator[];
  railways: Railway[];
  stations: Station[];
  facilities?: StationFacility[];
  /** Recorded minutes between adjacent stations (fixtures/odpt/travel-times.json). */
  travelTimes?: { railway: string; from: string; to: string; minutes: number }[];
  trainRuns?: TrainRun[];
  pathways?: PathwayStation[];
  /** ほこナビ station networks (Toei Oedo 12 stations, JR East 6 stations), with the operator they belong to. */
  hokonaviStations?: (HokonaviStation & { operator: string })[];
  /** ほこナビ street networks around stations, for transfers between stations that are not in one building. */
  walkNetworks?: WalkNetwork[];
}

export interface Network {
  stations: StationsFile;
  graph: GraphFile;
  facilities: FacilitiesFile;
  /** Why each transfer left "unknown" is unknown, by "from|to" (for data/gaps.json, not shipped in graph.json). */
  gapReasons: Map<string, GapReason>;
}

const SAME_OPERATOR_TRANSFER_MIN = 4;
const OTHER_OPERATOR_TRANSFER_MIN = 6;
const GROUP_RADIUS_M = 1000;
/** Stations closer than this share a building; their transfer is not a street walk. */
const SAME_BUILDING_M = 60;
const WALK_TRANSFER_M_PER_MIN = 70;
const HOKONAVI = "ほこナビ";
/** JR East station networks follow the ほこナビ (walking-space network) format but are JR East's own challenge-only data. */
const JR_EAST_STATION_NETWORK = "JR東日本 駅構内ネットワーク";
const TOEI_OEDO = "odpt.Railway:Toei.Oedo";
const stationNetworkSource =(operator: string) => (operator === "odpt.Operator:JR-East" ? JR_EAST_STATION_NETWORK : HOKONAVI);

/** Great-circle distance in metres. */
export function distanceMeters(a: { lat?: number; lon?: number }, b: { lat?: number; lon?: number }): number {
  if (a.lat === undefined || a.lon === undefined || b.lat === undefined || b.lon === undefined) return Number.POSITIVE_INFINITY;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

function lastSegment(id: string): string {
  return id.slice(id.lastIndexOf(".") + 1);
}

function slug(name: Multi, fallback: string): string {
  const en = (name.en ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "");
  const words = en.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.length > 0 ? words.map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase()).join("") : fallback;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Union-find over station ids: same Japanese name within GROUP_RADIUS_M, or linked by odpt:connectingStation. */
function groupStations(stations: Station[]): Map<string, string> {
  const parent = new Map(stations.map((s) => [s.id, s.id]));
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const union = (a: string, b: string) => {
    if (!parent.has(a) || !parent.has(b)) return;
    const [ra, rb] = [find(a), find(b)].sort();
    if (ra !== rb) parent.set(rb!, ra!);
  };
  const byName = new Map<string, Station[]>();
  for (const s of stations) {
    const key = (s.title.ja ?? lastSegment(s.id)).normalize("NFKC").replace(/[〈<].*$/, "").replace(/ヶ/g, "ケ");
    byName.set(key, [...(byName.get(key) ?? []), s]);
  }
  for (const list of byName.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const d = distanceMeters(list[i]!, list[j]!);
        if (d <= GROUP_RADIUS_M || d === Number.POSITIVE_INFINITY) union(list[i]!.id, list[j]!.id);
      }
    }
  }
  for (const s of stations) for (const c of s.connectingStations) union(s.id, c);

  const members = new Map<string, Station[]>();
  for (const s of stations) members.set(find(s.id), [...(members.get(find(s.id)) ?? []), s]);
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const list of [...members.values()].sort((a, b) => a[0]!.id.localeCompare(b[0]!.id))) {
    const first = [...list].sort((a, b) => a.id.localeCompare(b.id))[0]!;
    let id = slug(first.title, lastSegment(first.id));
    if (used.has(id)) id = `${id}${lastSegment(first.operator)}`;
    let n = 2;
    while (used.has(id)) id = `${slug(first.title, lastSegment(first.id))}${n++}`;
    used.add(id);
    for (const s of list) out.set(s.id, id);
  }
  return out;
}

function evidence(f: BarrierFreeFacility, source: string): Evidence {
  return { kind: f.kind, place: f.place, source };
}

function isAccessibleToilet(f: BarrierFreeFacility): boolean {
  return f.kind === "toilet" && f.assistants.some((a) => /Wheelchair/i.test(a));
}

export function buildNetwork(input: NetworkInput): Network {
  const { source, builtAt } = input;
  const stationIds = new Set(input.stations.map((s) => s.id));
  const groups = groupStations(input.stations);
  const byId = new Map(input.stations.map((s) => [s.id, s]));

  const stations: StationsFile = {
    source,
    builtAt,
    // Only operators with a railway in the area (Tama Monorail lies west of the area and has none).
    operators: input.operators.filter((o) => input.railways.some((r) => r.operator === o.id)).map((o) => ({ id: o.id, name: o.title })),
    railways: input.railways.map((r) => ({
      id: r.id,
      operator: r.operator,
      name: r.title,
      lineCode: r.lineCode,
      color: r.color,
      stations: r.stationOrder.map((o) => o.station).filter((id) => stationIds.has(id)),
    })),
    stations: input.stations
      .map((s) => ({ id: s.id, railway: s.railway, operator: s.operator, code: s.code, name: s.title, lat: s.lat, lon: s.lon, group: groups.get(s.id)! }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };

  // Ride edges: adjacent stations in station order and consecutive stops of train runs.
  const samples = new Map<string, number[]>();
  const pairKey = (railway: string, a: string, b: string) => `${railway}|${[a, b].sort().join("|")}`;
  const addSample = (railway: string, a: string, b: string, minutes: number) => {
    if (!stationIds.has(a) || !stationIds.has(b) || a === b || minutes <= 0) return;
    const k = pairKey(railway, a, b);
    samples.set(k, [...(samples.get(k) ?? []), minutes]);
  };
  for (const t of input.travelTimes ?? []) addSample(t.railway, t.from, t.to, t.minutes);
  for (const run of input.trainRuns ?? []) {
    for (let i = 1; i < run.stops.length; i++) addSample(run.railway, run.stops[i - 1]!.station, run.stops[i]!.station, run.stops[i]!.minutes - run.stops[i - 1]!.minutes);
  }
  const pairs = new Map<string, { railway: string; a: string; b: string }>();
  for (const r of stations.railways) {
    for (let i = 1; i < r.stations.length; i++) pairs.set(pairKey(r.id, r.stations[i - 1]!, r.stations[i]!), { railway: r.id, a: r.stations[i - 1]!, b: r.stations[i]! });
  }
  for (const k of samples.keys()) {
    if (pairs.has(k)) continue;
    const [railway, a, b] = k.split("|") as [string, string, string];
    pairs.set(k, { railway, a, b });
  }
  const edges: (RideEdge | TransferEdge)[] = [];
  for (const [k, { railway, a, b }] of [...pairs.entries()].sort(([x], [y]) => x.localeCompare(y))) {
    const s = samples.get(k);
    const minutes = s ? Math.max(1, Math.round(median(s))) : Math.max(1, Math.round(distanceMeters(byId.get(a)!, byId.get(b)!) / 600 + 0.5));
    const basis = s ? "timetable" : "distance";
    if (!Number.isFinite(minutes)) continue;
    edges.push({ kind: "ride", from: a, to: b, railway, minutes, basis }, { kind: "ride", from: b, to: a, railway, minutes, basis });
  }

  // Facilities per group, from legacy StationFacility records and GTFS-Pathways.
  const facilityById = new Map<string, BarrierFreeFacility>();
  const facilities: FacilitiesFile = { source, builtAt, stations: {}, exits: {} };
  /** Records a station's own exit fact; a proven exit is never overwritten by a weaker one. */
  const setExit = (stationId: string, exit: StationExit) => {
    const cur = facilities.exits[stationId];
    if (cur?.stepFree === true && !exit.stepFree) return;
    if (cur?.stepFree === true && exit.stepFree) {
      cur.entrances = [...new Set([...cur.entrances, ...exit.entrances])].sort();
      if (!cur.source.includes(exit.source)) cur.source = `${cur.source}・${exit.source}`;
      return;
    }
    facilities.exits[stationId] = { ...exit, entrances: [...exit.entrances].sort() };
  };
  const groupFacilities = (group: string): GroupFacilities => {
    const existing = facilities.stations[group];
    if (existing) return existing;
    const member = stations.stations.find((s) => s.group === group)!;
    const created: GroupFacilities = { group, name: member.name, elevators: [], escalators: [], accessibleToilets: [], stairs: [], stepFreeExit: null, stepFreeEntrances: [], sources: [] };
    facilities.stations[group] = created;
    return created;
  };
  const facilityGroup = new Map<string, string>();
  for (const sf of input.facilities ?? []) {
    const name = lastSegment(sf.id);
    const member = input.stations.find((s) => s.operator === sf.operator && lastSegment(s.id) === name);
    if (!member) continue;
    const group = groups.get(member.id)!;
    facilityGroup.set(sf.id, group);
    const g = groupFacilities(group);
    const src = source === "fixtures" ? "sample data" : "ODPT StationFacility";
    if (!g.sources.includes(src)) g.sources.push(src);
    for (const f of sf.facilities) {
      facilityById.set(f.id, f);
      if (f.kind === "elevator") g.elevators.push(evidence(f, src));
      else if (f.kind === "escalator") g.escalators.push(evidence(f, src));
      else if (f.kind === "stairs") g.stairs.push(evidence(f, src));
      else if (isAccessibleToilet(f)) g.accessibleToilets.push(evidence(f, src));
      if (f.kind === "elevator" && !f.inside && f.availableTo.some((a) => /Wheelchair/i.test(a))) {
        g.stepFreeExit = true;
        // This operator's station(s) of that name: the elevator is in its own facility record.
        for (const s of input.stations) if (s.operator === sf.operator && lastSegment(s.id) === name) setExit(s.id, { stepFree: true, entrances: [f.place ?? "elevator"], source: src });
      }
    }
  }
  for (const p of input.pathways ?? []) {
    const covered = input.stations.filter((s) => s.code && p.codes.includes(s.code));
    if (covered.length === 0) continue;
    const src = p.publisher ? `GTFS-Pathways（${p.publisher}）` : "GTFS-Pathways";
    for (const member of covered) {
      const g = groupFacilities(groups.get(member.id)!);
      if (!g.sources.includes("GTFS-Pathways")) g.sources.push("GTFS-Pathways");
      g.stepFreeEntrances = [...new Set([...g.stepFreeEntrances, ...p.stepFreeEntrances])].sort();
      g.stepFreeExit = g.stepFreeExit === true || p.stepFreeEntrances.length > 0;
      // Per line: only the platforms with this station's code count (older data without per-code results: the whole station).
      const entrances = p.exitsByCode ? p.exitsByCode[member.code!] : p.stepFreeEntrances.length > 0 ? p.stepFreeEntrances : undefined;
      if (entrances && entrances.length > 0) setExit(member.id, { stepFree: true, entrances, source: src });
    }
  }
  for (const hs of input.hokonaviStations ?? []) {
    const matches = input.stations.filter(
      (s) =>
        s.operator === hs.operator &&
        // Toei's ほこナビ station networks are Oedo Line stations only; the Shinjuku Line's 新宿 is another station.
        (hs.operator !== "odpt.Operator:Toei" || s.railway === TOEI_OEDO) &&
        hs.names.some((n) => (s.title.ja !== undefined && sameStationName(s.title.ja, n)) || sameStationName(lastSegment(s.id), n)),
    );
    const member = matches[0];
    if (!member) continue;
    // A station network covers the operator's whole station of that name (JR 新宿 = every JR line there).
    for (const s of matches) {
      if (groups.get(s.id) !== groups.get(member.id)) continue;
      if (hs.stepFreeToPlatform) setExit(s.id, { stepFree: true, entrances: ["地上⇔ホームの段差なしの経路"], source: stationNetworkSource(hs.operator) });
      else if (hs.unknownLinks === 0 && hs.elevators.length === 0) setExit(s.id, { stepFree: false, entrances: [], source: stationNetworkSource(hs.operator) });
    }
    const g = groupFacilities(groups.get(member.id)!);
    const src = stationNetworkSource(hs.operator);
    if (!g.sources.includes(src)) g.sources.push(src);
    for (const e of hs.elevators) {
      const hours = e.hours ? ` ${e.hours.start}–${e.hours.end}` : "";
      const style = hs.floorStyle ?? "ground0";
      const note = e.unlisted ? "（車いす対応はデータに記載なし）" : "";
      g.elevators.push({ kind: "elevator", place: `${member.title.ja ?? hs.names[0]} ${floorLabel(e.floors[1], style)}⇔${floorLabel(e.floors[0], style)}${hours}${note}`, source: src });
    }
    if (hs.stepFreeToPlatform) g.stepFreeExit = true;
    else if (g.stepFreeExit === null && hs.unknownLinks === 0 && hs.elevators.length === 0) g.stepFreeExit = false;
  }

  /** A step-free path between the platforms of two lines inside one GTFS-Pathways station, if the data has one. */
  const insideStepFree = (a: StationRecord, b: StationRecord): { name: string; source: string } | undefined => {
    if (!a.code || !b.code || a.code === b.code) return undefined;
    const pair = [a.code, b.code].sort().join("|");
    const p = (input.pathways ?? []).find((x) => x.codes.includes(a.code!) && x.codes.includes(b.code!) && (x.stepFreePairs ?? []).some((q) => q.join("|") === pair));
    return p ? { name: p.name, source: p.publisher ? `GTFS-Pathways（${p.publisher}）` : "GTFS-Pathways" } : undefined;
  };

  // Transfer edges between stations of different lines in one group.
  const platformTransfers = (input.facilities ?? []).flatMap((sf) => sf.transfers.map((t) => ({ ...t, group: facilityGroup.get(sf.id) })));
  const members = new Map<string, StationRecord[]>();
  const gapReasons = new Map<string, GapReason>();
  for (const s of stations.stations) members.set(s.group, [...(members.get(s.group) ?? []), s]);
  for (const [group, list] of [...members.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    for (const a of list) {
      for (const b of list) {
        if (a.id === b.id || a.railway === b.railway) continue;
        const published = platformTransfers.find(
          (t) => t.group === group && ((t.fromRailway === a.railway && t.toRailway === b.railway) || (t.fromRailway === b.railway && t.toRailway === a.railway)),
        );
        const used = (published?.facilities ?? []).map((id) => facilityById.get(id)).filter((f): f is BarrierFreeFacility => !!f);
        const src = source === "fixtures" ? "sample data" : "ODPT StationFacility";
        const elevators = used.filter((f) => f.kind === "elevator");
        const stairs = used.filter((f) => f.kind === "stairs");
        let stepFree: StepFree = "unknown";
        let ev: Evidence[] = [];
        if (elevators.length > 0) {
          stepFree = "step-free";
          ev = elevators.map((f) => evidence(f, src));
        } else if (stairs.length > 0) {
          stepFree = "stairs";
          ev = stairs.map((f) => evidence(f, src));
        }
        let basis: TransferBasis | undefined = stepFree === "step-free" ? "in-station" : undefined;
        let unconfirmed: string[] | undefined;
        let minutes = published?.minutes ?? (a.operator === b.operator ? SAME_OPERATOR_TRANSFER_MIN : OTHER_OPERATOR_TRANSFER_MIN);
        const apart = distanceMeters(a, b) >= SAME_BUILDING_M;
        const sameOperator = a.operator === b.operator;
        let reason: GapReason = apart && !sameOperator ? "no-street-network" : "no-station-data";
        if (stepFree === "unknown" && sameOperator) {
          // A change between lines of one operator happens inside the fare gates: the street proves nothing.
          // Only the operator's own station data (GTFS-Pathways) can show a step-free path between the two platforms.
          const inside = insideStepFree(a, b);
          if (inside) {
            stepFree = "step-free";
            basis = "in-station";
            ev = [{ kind: "link", place: `駅の中の段差なしの経路（${inside.name}）`, source: inside.source }];
          }
        } else if (stepFree === "unknown" && (input.walkNetworks?.length ?? 0) > 0 && apart) {
          const walk = input.walkNetworks!.map((n) => streetWalk(n, a, b)).find((w) => w?.anyMeters !== undefined || w?.stepFreeMeters !== undefined);
          if (walk) {
            const meters = walk.stepFreeMeters ?? walk.anyMeters!;
            if (walk.stepFreeMeters !== undefined) {
              ev = [{ kind: "link", place: `段差なしの道 約${walk.stepFreeMeters} m${walk.elevators > 0 ? `（エレベーター ${walk.elevators}）` : ""}`, source: HOKONAVI }];
              // The street part is proven; each end needs its own operator's step-free exit at that station.
              const ea = facilities.exits[a.id];
              const eb = facilities.exits[b.id];
              for (const [s, e] of [[a, ea], [b, eb]] as const) {
                if (e?.stepFree) ev.push({ kind: "elevator", place: `${s.name.ja ?? s.id} 段差なしの出入口 ${e.entrances.slice(0, 3).join("・")}`, source: e.source });
              }
              if (ea?.stepFree === false || eb?.stepFree === false) {
                stepFree = "stairs";
              } else if (ea?.stepFree && eb?.stepFree) {
                stepFree = "step-free";
                basis = "both-ends";
              } else {
                unconfirmed = [a, b].filter((s) => !facilities.exits[s.id]?.stepFree).map((s) => s.id);
                if (unconfirmed.length === 1) stepFree = "one-side";
                reason = "no-exit-data";
              }
            } else {
              ev = [{ kind: "stairs", place: `地上の道は段差あり 約${walk.anyMeters} m`, source: HOKONAVI }];
              reason = "street-steps";
            }
            if (published?.minutes === undefined) minutes = Math.max(minutes, Math.ceil(meters / WALK_TRANSFER_M_PER_MIN) + 2);
          }
        }
        if (stepFree === "unknown" || stepFree === "one-side") gapReasons.set(`${a.id}|${b.id}`, reason);
        edges.push({
          kind: "transfer",
          from: a.id,
          to: b.id,
          minutes,
          estimated: published?.minutes === undefined,
          stepFree,
          evidence: ev,
          ...(basis && stepFree === "step-free" ? { basis } : {}),
          ...(unconfirmed ? { unconfirmed } : {}),
          ...(stepFree === "unknown" || stepFree === "one-side" ? { reason } : {}),
        });
      }
    }
  }

  return { stations, graph: { source, builtAt, edges }, facilities, gapReasons };
}

/**
 * Step-free reachability inside GTFS-Pathways stations: an entrance (location_type 2) counts
 * when a path without stairs (mode 2) or escalators (mode 4) leads to a platform and back.
 */
export function analysePathways(stops: CsvRow[], pathways: CsvRow[], publisher?: string): PathwayStation[] {
  const parents = new Map<string, CsvRow>();
  for (const s of stops) if (s.location_type === "1") parents.set(s.stop_id!, s);
  const parentOf = new Map(stops.filter((s) => s.parent_station).map((s) => [s.stop_id!, s.parent_station!]));
  // Boarding areas hang under platforms, platforms and nodes under the station: walk up to the station.
  const stationOf = (id: string): string | undefined => {
    let cur: string | undefined = id;
    for (let depth = 0; cur && depth < 4; depth++) {
      if (parents.has(cur)) return cur;
      cur = parentOf.get(cur);
    }
    return undefined;
  };
  const fwd = new Map<string, string[]>();
  const back = new Map<string, string[]>();
  const link = (m: Map<string, string[]>, a: string, b: string) => m.set(a, [...(m.get(a) ?? []), b]);
  const elevatorsByStation = new Map<string, number>();
  for (const p of pathways) {
    const from = p.from_stop_id!;
    const to = p.to_stop_id!;
    if (p.pathway_mode === "5") {
      const st = stationOf(from) ?? stationOf(to);
      if (st) elevatorsByStation.set(st, (elevatorsByStation.get(st) ?? 0) + 1);
    }
    if (p.pathway_mode === "2" || p.pathway_mode === "4") continue;
    link(fwd, from, to);
    link(back, to, from);
    if (p.is_bidirectional === "1") {
      link(fwd, to, from);
      link(back, from, to);
    }
  }
  const reach = (start: string[], adj: Map<string, string[]>) => {
    const seen = new Set(start);
    const queue = [...start];
    while (queue.length > 0) for (const n of adj.get(queue.shift()!) ?? []) if (!seen.has(n)) {
      seen.add(n);
      queue.push(n);
    }
    return seen;
  };
  const out: PathwayStation[] = [];
  for (const [id, parent] of [...parents.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const children = stops.filter((s) => s.stop_id !== id && stationOf(s.stop_id!) === id);
    const platforms = children.filter((s) => (s.location_type ?? "") === "0" || s.location_type === "");
    const boarding = children.filter((s) => s.location_type === "4");
    const entrances = children.filter((s) => s.location_type === "2");
    if (platforms.length === 0 || entrances.length === 0) continue;
    const starts = [...platforms, ...boarding].map((s) => s.stop_id!);
    const down = reach(starts, back);
    const up = reach(starts, fwd);
    // Per platform: a platform and the boarding areas under it, reached both ways from the street and from each other.
    const boardingOf = (p: CsvRow) => boarding.filter((b) => b.parent_station === p.stop_id).map((b) => b.stop_id!);
    const perPlatform = platforms.map((p) => {
      const start = [p.stop_id!, ...boardingOf(p)];
      const fromP = reach(start, fwd);
      const toP = reach(start, back);
      return { p, start, both: (id: string) => fromP.has(id) && toP.has(id) };
    });
    const exitsByCode: Record<string, string[]> = {};
    const byCode = new Map<string, typeof perPlatform>();
    for (const x of perPlatform) if (x.p.stop_code) byCode.set(x.p.stop_code, [...(byCode.get(x.p.stop_code) ?? []), x]);
    for (const [code, list] of byCode) {
      const per = list.map((x) => entrances.filter((e) => x.both(e.stop_id!)).map((e) => e.stop_name || e.stop_id!));
      if (per.every((names) => names.length > 0)) exitsByCode[code] = [...new Set(per.flat())].sort();
    }
    const stepFreePairs: [string, string][] = [];
    const codes = [...byCode.keys()].sort();
    for (let i = 0; i < codes.length; i++) {
      for (let j = i + 1; j < codes.length; j++) {
        // A platform is reached through itself or a boarding area under it (JR East links only the boarding areas).
        const ok = byCode.get(codes[i]!)!.every((x) => byCode.get(codes[j]!)!.every((y) => y.start.some((id) => x.both(id))));
        if (ok) stepFreePairs.push([codes[i]!, codes[j]!]);
      }
    }
    out.push({
      name: parent.stop_name ?? id,
      codes: [...new Set(platforms.map((s) => s.stop_code!).filter(Boolean))],
      elevators: elevatorsByStation.get(id) ?? 0,
      stepFreeEntrances: entrances.filter((e) => down.has(e.stop_id!) && up.has(e.stop_id!)).map((e) => e.stop_name || e.stop_id!).sort(),
      entrances: entrances.length,
      ...(publisher ? { publisher } : {}),
      exitsByCode,
      stepFreePairs,
    });
  }
  return out;
}

const BUS_RADIUS_M = 600;
const WALK_M_PER_MIN = 70;

/** Bus routes (one representative trip per route and direction) with their stops near rail stations. */
export function buildBus(
  tables: { stops: CsvRow[]; routes: CsvRow[]; trips: CsvRow[]; stop_times: CsvRow[] },
  stations: StationRecord[],
  meta: { source: DataSource; builtAt: string },
): BusFile {
  const stopById = new Map(tables.stops.map((s) => [s.stop_id!, s]));
  const routeById = new Map(tables.routes.map((r) => [r.route_id!, r]));
  const timesByTrip = new Map<string, CsvRow[]>();
  for (const st of tables.stop_times) timesByTrip.set(st.trip_id!, [...(timesByTrip.get(st.trip_id!) ?? []), st]);
  const best = new Map<string, { trip: CsvRow; times: CsvRow[] }>();
  for (const trip of tables.trips) {
    const times = timesByTrip.get(trip.trip_id!) ?? [];
    const key = `${trip.route_id}|${trip.direction_id ?? ""}`;
    const cur = best.get(key);
    if (!cur || times.length > cur.times.length || (times.length === cur.times.length && trip.trip_id! < cur.trip.trip_id!)) best.set(key, { trip, times });
  }
  const nearest = new Map<string, { group: string; distance: number } | null>();
  const near = (stopId: string) => {
    if (nearest.has(stopId)) return nearest.get(stopId)!;
    const s = stopById.get(stopId);
    let found: { group: string; distance: number } | null = null;
    if (s) {
      const pos = { lat: Number(s.stop_lat), lon: Number(s.stop_lon) };
      for (const st of stations) {
        const d = distanceMeters(pos, st);
        if (d <= BUS_RADIUS_M && (!found || d < found.distance)) found = { group: st.group, distance: d };
      }
    }
    nearest.set(stopId, found);
    return found;
  };
  const routes: BusRoute[] = [];
  for (const [key, { trip, times }] of [...best.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const ordered = [...times].sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
    const start = gtfsMinutes(ordered[0]?.departure_time || ordered[0]?.arrival_time || "");
    if (start === undefined) continue;
    const stops: BusStopOnRoute[] = [];
    for (const t of ordered) {
      const hit = near(t.stop_id!);
      const at = gtfsMinutes(t.arrival_time || t.departure_time || "");
      if (!hit || at === undefined) continue;
      stops.push({ stopId: t.stop_id!, name: stopById.get(t.stop_id!)?.stop_name ?? t.stop_id!, group: hit.group, walkMinutes: Math.max(1, Math.ceil(hit.distance / WALK_M_PER_MIN)), atMinute: at - start });
    }
    if (new Set(stops.map((s) => s.group)).size < 2) continue;
    const route = routeById.get(trip.route_id!);
    routes.push({ id: key, name: route?.route_short_name || route?.route_long_name || trip.route_id!, headsign: trip.trip_headsign ?? "", stops });
  }
  return { ...meta, routes };
}
