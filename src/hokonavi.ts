// ほこナビ (歩行空間ネットワークデータ, MLIT) — link/node CSVs to step-free facts.
// Spec: 歩行空間ネットワークデータ整備仕様 (MLIT 2024-07), summarised in docs/odpt-api-notes.md §5.
// Imported by scripts/build-data.mjs through Node's type stripping, so only type imports and
// explicit .ts extensions here.

import { parseCsv, type CsvRow } from "./gtfs.ts";

export interface WalkNode {
  id: string;
  lat: number;
  lon: number;
  /** 0 = outdoor ground level, negative = underground. */
  floor: number;
  /** 1 outside, 2 boundary (entrance), 3 inside; undefined when not given. */
  inOut?: number;
}

export interface WalkLink {
  id: string;
  from: string;
  to: string;
  /** Metres; elevator links have none in the data and get 0 here. */
  meters: number;
  /** "both" or one way, from → to. */
  oneWay: boolean;
  /** route_type: 4 elevator, 5 escalator, 6 stairs, 7 slope (others are plain walkways). */
  routeType: number;
  /** Why a wheelchair cannot use this link, or undefined when it can. "unknown" when the data does not say. */
  barrier?: "stairs" | "escalator" | "step" | "steep" | "elevator" | "unknown";
  /** HHMM opening hours of the link (elevators in stations), when published. */
  hours?: { start: string; end: string };
}

export interface WalkNetwork {
  /** Dataset label, e.g. "nwd_tokyo" or "都営大江戸線 新宿駅". */
  name: string;
  nodes: Map<string, WalkNode>;
  links: WalkLink[];
}

/** Lower-cased header → value, so "Link_ID" and "link_id" both work. */
function field(row: CsvRow, ...names: string[]): string | undefined {
  for (const [k, v] of Object.entries(row)) {
    const key = k.trim().toLowerCase();
    if (names.includes(key)) return v.trim();
  }
  return undefined;
}

function num(v: string | undefined): number | undefined {
  if (v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/** UTF-8 when valid, else Shift_JIS (older MLIT CSVs). */
export function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("shift_jis").decode(bytes);
  }
}

const CODE_UNKNOWN = 99;

/** Classifies one link for wheelchair use (spec table 3.2 codes). */
export function linkBarrier(routeType: number | undefined, levDiff: number | undefined, slope: number | undefined, elevator: number | undefined): WalkLink["barrier"] {
  if (routeType === 6) return "stairs";
  if (routeType === 5) return "escalator";
  if (routeType === 4) {
    if (elevator === 3 || elevator === 5) return undefined;
    if (elevator === 2) return "elevator";
    return "unknown";
  }
  if (levDiff === 4 || levDiff === 5) return "step";
  if (slope !== undefined && slope >= 7 && slope <= 8) return "steep";
  if (routeType === undefined || routeType === CODE_UNKNOWN || levDiff === undefined || levDiff === CODE_UNKNOWN) return "unknown";
  return undefined;
}

/** Builds a network from node.csv and link.csv text. Throws when the columns are not the spec's. */
export function parseWalkNetwork(name: string, nodeCsv: string, linkCsv: string): WalkNetwork {
  const nodes = new Map<string, WalkNode>();
  const nodeRows = parseCsv(nodeCsv);
  for (const r of nodeRows) {
    const id = field(r, "node_id", "nodeid", "ノードid");
    const lat = num(field(r, "lat", "latitude", "緯度"));
    const lon = num(field(r, "lon", "lng", "longitude", "経度"));
    if (!id || lat === undefined || lon === undefined) continue;
    nodes.set(id, { id, lat, lon, floor: num(field(r, "floor", "階層")) ?? 0, inOut: num(field(r, "in_out", "屋内外")) });
  }
  if (nodeRows.length > 0 && nodes.size === 0) throw new Error(`${name}: node.csv has none of node_id/lat/lon (columns: ${Object.keys(nodeRows[0]!).join(",")})`);

  const links: WalkLink[] = [];
  const linkRows = parseCsv(linkCsv);
  for (const r of linkRows) {
    const id = field(r, "link_id", "linkid", "リンクid");
    const from = field(r, "start_id", "startid", "起点ノードid");
    const to = field(r, "end_id", "endid", "終点ノードid");
    if (!id || !from || !to || !nodes.has(from) || !nodes.has(to)) continue;
    const routeType = num(field(r, "route_type", "経路の種類"));
    const direction = num(field(r, "direction", "方向性"));
    const a = nodes.get(from)!;
    const b = nodes.get(to)!;
    const start = field(r, "start_time");
    const end = field(r, "end_time");
    links.push({
      id,
      from: direction === 3 ? to : from,
      to: direction === 3 ? from : to,
      meters: num(field(r, "distance", "リンク延長")) ?? (routeType === 4 ? 0 : haversine(a, b)),
      oneWay: direction === 2 || direction === 3,
      routeType: routeType ?? CODE_UNKNOWN,
      barrier: linkBarrier(routeType, num(field(r, "lev_diff", "段差")), num(field(r, "vtcl_slope", "縦断勾配")), num(field(r, "elevator", "エレベーター種別"))),
      hours: start && end && /^\d{3,4}$/.test(start) && /^\d{3,4}$/.test(end) ? { start: hhmm(start), end: hhmm(end) } : undefined,
    });
  }
  if (linkRows.length > 0 && links.length === 0) throw new Error(`${name}: link.csv has no usable link_id/start_id/end_id rows (columns: ${Object.keys(linkRows[0]!).join(",")})`);
  return { name, nodes, links };
}

function hhmm(v: string): string {
  const p = v.padStart(4, "0");
  return `${p.slice(0, 2)}:${p.slice(2)}`;
}

export function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(s));
}

type Adjacency = Map<string, { to: string; link: WalkLink }[]>;

const adjacencyCache = new WeakMap<WalkNetwork, { any: Adjacency; free: Adjacency }>();

function adjacency(net: WalkNetwork, stepFreeOnly: boolean): Adjacency {
  let cached = adjacencyCache.get(net);
  if (!cached) {
    const build = (freeOnly: boolean) => {
      const adj: Adjacency = new Map();
      const add = (a: string, b: string, link: WalkLink) => {
        const list = adj.get(a);
        if (list) list.push({ to: b, link });
        else adj.set(a, [{ to: b, link }]);
      };
      for (const l of net.links) {
        if (freeOnly && l.barrier !== undefined) continue;
        add(l.from, l.to, l);
        if (!l.oneWay) add(l.to, l.from, l);
      }
      return adj;
    };
    cached = { any: build(false), free: build(true) };
    adjacencyCache.set(net, cached);
  }
  return stepFreeOnly ? cached.free : cached.any;
}

/** Longest walk considered, metres: a transfer longer than this is not one people make on foot. */
export const MAX_WALK_M = 2000;

/** Dijkstra by metres from several start nodes (binary heap, stops at `limit`); distance and the link used to reach each node. */
function shortest(adj: Adjacency, starts: string[] | Map<string, number>, limit = MAX_WALK_M): Map<string, { meters: number; via?: WalkLink; prev?: string }> {
  const best = new Map<string, { meters: number; via?: WalkLink; prev?: string }>();
  const heap: [number, string][] = [];
  const push = (item: [number, string]) => {
    heap.push(item);
    for (let i = heap.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (heap[p]![0] <= heap[i]![0]) break;
      [heap[p], heap[i]] = [heap[i]!, heap[p]!];
      i = p;
    }
  };
  const pop = (): [number, string] => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i]!, heap[m]!];
        i = m;
      }
    }
    return top;
  };
  for (const [s, m] of Array.isArray(starts) ? starts.map((x) => [x, 0] as const) : starts) {
    if (m >= (best.get(s)?.meters ?? Infinity)) continue;
    best.set(s, { meters: m });
    push([m, s]);
  }
  while (heap.length > 0) {
    const [d, n] = pop();
    if (d > (best.get(n)?.meters ?? Infinity)) continue;
    for (const { to, link } of adj.get(n) ?? []) {
      const nd = d + link.meters;
      if (nd <= limit && nd < (best.get(to)?.meters ?? Infinity)) {
        best.set(to, { meters: nd, via: link, prev: n });
        push([nd, to]);
      }
    }
  }
  return best;
}

/** Nodes within `radius` metres of a point, nearest first (outdoor and entrance nodes only when `outdoor`). */
export function nearNodes(net: WalkNetwork, at: { lat: number; lon: number }, radius: number, outdoor = false): WalkNode[] {
  const out: [number, WalkNode][] = [];
  for (const n of net.nodes.values()) {
    if (outdoor && n.inOut === 3) continue;
    const d = haversine(at, n);
    if (d <= radius) out.push([d, n]);
  }
  return out.sort((x, y) => x[0] - y[0]).map(([, n]) => n);
}

const boxCache = new WeakMap<WalkNetwork, { minLat: number; maxLat: number; minLon: number; maxLon: number }>();

/** Cheap bounding-box test (with the snap radius as margin) before scanning every node. */
function covers(net: WalkNetwork, lat: number, lon: number): boolean {
  let box = boxCache.get(net);
  if (!box) {
    box = { minLat: Infinity, maxLat: -Infinity, minLon: Infinity, maxLon: -Infinity };
    for (const n of net.nodes.values()) {
      box.minLat = Math.min(box.minLat, n.lat);
      box.maxLat = Math.max(box.maxLat, n.lat);
      box.minLon = Math.min(box.minLon, n.lon);
      box.maxLon = Math.max(box.maxLon, n.lon);
    }
    boxCache.set(net, box);
  }
  const m = SNAP_RADIUS_M / 90000; // degrees, generous at Tokyo's latitude
  return lat >= box.minLat - m && lat <= box.maxLat + m && lon >= box.minLon - m && lon <= box.maxLon + m;
}

export interface StreetWalk {
  network: string;
  /** Shortest walk with any links (stairs allowed), metres. */
  anyMeters?: number;
  /** Shortest walk avoiding stairs, escalators, steps > 5 cm, slopes > 18 % and unverified links, metres. */
  stepFreeMeters?: number;
  /** Elevators (wheelchair) used on the step-free walk. */
  elevators: number;
}

/** Snap radius from a station's coordinate to the walking network. ODPT gives one point per station. */
export const SNAP_RADIUS_M = 200;

/**
 * Walk between two station coordinates on a street network. Undefined when the network does not
 * cover both points. The start set is every node within the snap radius, so the result does not
 * depend on which entrance the ODPT coordinate happens to be closest to.
 */
export function streetWalk(net: WalkNetwork, a: { lat?: number; lon?: number }, b: { lat?: number; lon?: number }): StreetWalk | undefined {
  if (a.lat === undefined || a.lon === undefined || b.lat === undefined || b.lon === undefined) return undefined;
  if (!covers(net, a.lat, a.lon) || !covers(net, b.lat, b.lon)) return undefined;
  // Each end keeps only the nodes nearer to its own station than to the other one. Without this, stations a
  // few tens of metres apart (東急 and JR 渋谷) share snap nodes and the "walk" comes out as 0 m, which proves nothing.
  const pa = { lat: a.lat, lon: a.lon };
  const pb = { lat: b.lat, lon: b.lon };
  const from = nearNodes(net, pa, SNAP_RADIUS_M, true)
    .filter((n) => haversine(n, pa) < haversine(n, pb))
    .map((n) => n.id);
  const to = new Set(
    nearNodes(net, pb, SNAP_RADIUS_M, true)
      .filter((n) => haversine(n, pb) < haversine(n, pa))
      .map((n) => n.id),
  );
  if (from.length === 0 || to.size === 0) return undefined;
  // The walk counts the straight step from each station point to the node it starts or ends at.
  const startCost = new Map(from.map((id) => [id, haversine(pa, net.nodes.get(id)!)]));
  const endCost = (id: string) => haversine(net.nodes.get(id)!, pb);
  const pick = (adj: Adjacency) => {
    const best = shortest(adj, startCost);
    let end: string | undefined;
    let total = Infinity;
    for (const t of to) {
      const d = best.get(t);
      if (d && d.meters + endCost(t) < total) {
        end = t;
        total = d.meters + endCost(t);
      }
    }
    return end === undefined ? undefined : { end, best, total };
  };
  const any = pick(adjacency(net, false));
  const free = pick(adjacency(net, true));
  let elevators = 0;
  if (free) for (let n: string | undefined = free.end; n !== undefined; n = free.best.get(n)?.prev) if (free.best.get(n)?.via?.routeType === 4) elevators++;
  return {
    network: net.name,
    anyMeters: any ? Math.round(any.total) : undefined,
    stepFreeMeters: free ? Math.round(free.total) : undefined,
    elevators,
  };
}

export interface HokonaviStation {
  /** Station names from the dataset title or file name, e.g. ["新宿", "shinjuku"] (stationNamesOf). */
  names: string[];
  /**
   * Elevators in the station network. `unlisted` marks elevators whose wheelchair column the data leaves
   * unknown (JR East's station files code every link's elevator type and step height as 99).
   */
  elevators: { floors: [number, number]; hours?: { start: string; end: string }; unlisted?: true }[];
  /** "ground0": floor 0 is street level (Toei); "building": floors count 1, 2, … and -1 is B1 (JR East). */
  floorStyle: "ground0" | "building";
  stairs: number;
  escalators: number;
  /** Deepest floor in the data (taken as the platform level). */
  platformFloor: number;
  /** True when a link path without barriers goes from an entrance (in_out 2, or a ground-level node) down to the platform floor and back. */
  stepFreeToPlatform: boolean;
  /** Links whose accessibility the data leaves unknown. */
  unknownLinks: number;
}

/** Step-free facts of one station network (Toei Oedo 12 stations, JR East 6 stations). */
export function analyseStation(names: string[], net: WalkNetwork): HokonaviStation {
  const nodes = [...net.nodes.values()];
  const platformFloor = Math.min(...nodes.map((n) => n.floor));
  const entrances = nodes.filter((n) => n.inOut === 2 || (n.inOut !== 3 && n.floor === 0)).map((n) => n.id);
  const platform = new Set(nodes.filter((n) => n.floor === platformFloor).map((n) => n.id));
  const adj = adjacency(net, true);
  const down = shortest(adj, entrances, Infinity);
  const reached = [...platform].filter((p) => down.has(p));
  const up = reached.length > 0 ? shortest(adj, reached, Infinity) : new Map();
  const back = entrances.some((e) => up.has(e));
  // The real station files split one ride into several elevator links, some between nodes on the same floor
  // (新宿 has "B1⇔B1" and the same pair of floors many times). Keep one entry per pair of different floors and hours.
  // An elevator whose wheelchair column is unknown is still an elevator; it is listed with `unlisted` so the
  // screen can say so, but it never makes a route step-free (the step-free search above skips it).
  const seen = new Set<string>();
  const elevators: HokonaviStation["elevators"] = [];
  for (const l of net.links) {
    if (l.routeType !== 4 || (l.barrier !== undefined && l.barrier !== "unknown")) continue;
    const f = [net.nodes.get(l.from)!.floor, net.nodes.get(l.to)!.floor].sort((x, y) => x - y) as [number, number];
    if (f[0] === f[1]) continue;
    const unlisted = l.barrier === "unknown";
    const key = `${f[0]}|${f[1]}|${l.hours?.start ?? ""}|${l.hours?.end ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    elevators.push(unlisted ? { floors: f, hours: l.hours, unlisted: true } : { floors: f, hours: l.hours });
  }
  const floorStyle = !nodes.some((n) => n.floor === 0) && nodes.some((n) => n.floor >= 1) ? "building" : "ground0";
  return {
    names,
    elevators,
    stairs: net.links.filter((l) => l.routeType === 6).length,
    escalators: net.links.filter((l) => l.routeType === 5).length,
    platformFloor,
    floorStyle,
    stepFreeToPlatform: platform.size > 0 && reached.length > 0 && back,
    unknownLinks: net.links.filter((l) => l.barrier === "unknown").length,
  };
}

/**
 * Label of a ほこナビ floor number. "ground0": 0 is outdoor ground level, negatives are underground ("B2").
 * "building": 1 is the ground floor ("1F"), -1 is the first basement ("B1").
 */
export function floorLabel(floor: number, style: HokonaviStation["floorStyle"] = "ground0"): string {
  const n = Math.round(Math.abs(floor) * 10) / 10;
  if (floor < 0) return `B${n}`;
  if (style === "building") return `${n}F`;
  return floor === 0 ? "地上" : `${Math.round((floor + 1) * 10) / 10}F`; // floor 1 above the street is the 2nd floor
}

/**
 * Station names a dataset label may carry, Japanese and romanised:
 * "station_oedo_shinjuku 都営大江戸線 新宿駅" → ["新宿", "shinjuku"], "jrc_nwd_shinjuku" → ["shinjuku"].
 */
export function stationNamesOf(label: string): string[] {
  const out: string[] = [];
  const ja = /([^\s　_]+?)駅/.exec(label.replace(/(都営)?大江戸線[\s　]*/g, " "));
  if (ja) out.push(ja[1]!);
  const en = /(?:oedo|jrc_nwd|nwd_oedo)[_-]([a-z0-9_-]+?)(?:_csv)?(?:\.zip)?(?:\s|$)/i.exec(label);
  if (en) out.push(en[1]!.toLowerCase());
  return out.length > 0 ? out : [label.trim()];
}

/** Compares romanised names loosely ("shinjuku-nishiguchi" = "ShinjukuNishiguchi"); Japanese names as they are. */
export function sameStationName(a: string, b: string): boolean {
  const norm = (x: string) => (/^[\x00-\x7f]+$/.test(x) ? x.toLowerCase().replace(/[^a-z0-9]/g, "") : x);
  return norm(a) === norm(b);
}
