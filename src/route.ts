// Alternative routes when lines are disrupted: Yen's k-shortest loopless paths over the rail graph
// (data/graph.json) plus optional bus legs (data/bus.json). Suspended sections are removed, delayed
// lines cost their reported delay each time they are boarded, and transfers are weighted by the
// accessibility profile. Minutes are estimates from the data; ranking penalties never change them.

import type { BusFile, Evidence, FacilitiesFile, GraphFile, StationsFile, StepFree } from "./network";
import type { GapReason } from "./gaps";
import type { TrainStatus } from "./odpt-parse";

export type Profile = "none" | "stroller" | "wheelchair";

/** Why a transfer is not proven step-free: a data gap, or a bus stop whose walk from the station is not in the data. */
export type TransferReason = GapReason | "no-bus-street";

export const DEFAULT_DELAY_MIN = 15;
export const STAIRS_PENALTY_MIN = 10;
/** Wheelchair ranking: a transfer with one exit unconfirmed is shown, after every fully proven route. */
export const ONE_SIDE_PENALTY_MIN = 500;
export const BUS_WAIT_MIN = 5;
const MAX_CANDIDATES = 12;

export interface RouteQuery {
  /** Station id or interchange group id. */
  from: string;
  to: string;
  profile?: Profile;
  /** Keep transfers that are not known to be step-free for wheelchair users (marked, ranked last). */
  showAll?: boolean;
  statuses?: TrainStatus[];
  k?: number;
  bus?: boolean;
}

export interface RouteData {
  stations: StationsFile;
  graph: GraphFile;
  facilities?: FacilitiesFile;
  bus?: BusFile;
}

export interface RideLeg {
  kind: "ride";
  railway: string;
  from: string;
  to: string;
  /** Stations passed through, from and to included. */
  stations: string[];
  minutes: number;
  /** Delay reported for this line, included in minutes. */
  delayMinutes?: number;
}

export interface BusLeg {
  kind: "bus";
  route: string;
  name: string;
  headsign: string;
  fromGroup: string;
  toGroup: string;
  fromStop: string;
  toStop: string;
  /** Riding time plus walks to and from the stops plus an assumed wait. */
  minutes: number;
}

export type Leg = RideLeg | BusLeg;

export interface TransferStep {
  /** Interchange group, e.g. "Otemachi". */
  at: string;
  from: string;
  to: string;
  minutes: number;
  estimated: boolean;
  stepFree: StepFree;
  evidence: Evidence[];
  /** Station to street (or street to station) for a bus leg rather than platform to platform. */
  street?: boolean;
  /** Station ids whose step-free exit the data does not show (one-side transfers). */
  unconfirmed?: string[];
  /** Why the transfer is not proven step-free. */
  reason?: TransferReason;
}

/**
 * A route's step-free verdict: the worst over its transfers, or "no-transfer" when it has none.
 * The app only checks transfers; the stations where the traveller boards and leaves are not judged,
 * so a through ride gets no step-free verdict at all.
 */
export type RouteAccess = StepFree | "no-transfer";

export interface Route {
  legs: Leg[];
  transfers: TransferStep[];
  totalMinutes: number;
  transferCount: number;
  /** Worst accessibility verdict over all transfers; "no-transfer" when there is none to judge. */
  stepFree: RouteAccess;
  /** Disrupted lines on the normal route that this route does not ride. */
  avoids: string[];
  /** Disrupted lines this route still rides (delayed ones). */
  rides: string[];
}

export interface Disruption {
  railway: string;
  state: "suspended" | "delayed";
  delayMinutes?: number;
  /** Suspended section, both ends included; undefined = the whole line. */
  section?: [string, string];
}

export interface RouteResult {
  from: string;
  to: string;
  profile: Profile;
  disruptions: Disruption[];
  /** Fastest route with every line running normally (ignoring the profile's exclusions). */
  normal?: Route;
  /** True when the normal route rides a suspended section or a delayed line. */
  affected: boolean;
  routes: Route[];
}

type EdgeInfo =
  | { kind: "origin" | "dest" }
  | { kind: "ride"; railway: string; from: string; to: string }
  | { kind: "transfer"; at: string; minutes: number; estimated: boolean; stepFree: StepFree; evidence: Evidence[]; unconfirmed?: string[]; reason?: TransferReason }
  | { kind: "board" | "alight"; group: string; stepFree: StepFree; evidence: Evidence[]; reason?: TransferReason }
  | { kind: "bus"; route: string; name: string; headsign: string; fromGroup: string; toGroup: string; fromStop: string; toStop: string; walkFrom: number; walkTo: number };

interface Edge {
  id: number;
  from: string;
  to: string;
  minutes: number;
  /** Ranking cost; Infinity = unusable. */
  cost: number;
  info: EdgeInfo;
}

interface Path {
  edges: Edge[];
  cost: number;
}

const ORIGIN = "@origin";
const DEST = "@dest";
/** Where a transfer arrives: only rides and the destination leave it, so transfers never chain. */
const changed = (station: string) => `changed:${station}`;
const real = (node: string) => (node.startsWith("changed:") ? node.slice("changed:".length) : node);

const rank: Record<StepFree, number> = { "step-free": 0, "one-side": 1, unknown: 2, stairs: 3 };

/** Worst verdict over the transfers. With no transfer there is nothing checked, so no verdict. */
function worst(values: StepFree[]): RouteAccess {
  if (values.length === 0) return "no-transfer";
  return values.reduce<StepFree>((w, v) => (rank[v] > rank[w] ? v : w), "step-free");
}

/** Disruptions from train status, with suspended sections resolved against the railway's station order. */
export function disruptionsFrom(statuses: TrainStatus[], stations: StationsFile): Disruption[] {
  const out: Disruption[] = [];
  for (const s of statuses) {
    if (!s.railway || (s.state !== "suspended" && s.state !== "delayed")) continue;
    if (s.state === "delayed") {
      out.push({ railway: s.railway, state: "delayed", delayMinutes: s.delayMinutes ?? DEFAULT_DELAY_MIN });
      continue;
    }
    const order = stations.railways.find((r) => r.id === s.railway)?.stations ?? [];
    const known = s.stationFrom && s.stationTo && order.includes(s.stationFrom) && order.includes(s.stationTo);
    out.push({ railway: s.railway, state: "suspended", section: known ? [s.stationFrom!, s.stationTo!] : undefined });
  }
  return out.sort((a, b) => a.railway.localeCompare(b.railway));
}

function transferCost(stepFree: StepFree, minutes: number, profile: Profile, showAll: boolean): number {
  if (profile === "wheelchair" && stepFree === "one-side") return minutes + ONE_SIDE_PENALTY_MIN;
  if (profile === "wheelchair" && stepFree !== "step-free") return showAll ? minutes + 1000 : Number.POSITIVE_INFINITY;
  if (profile === "stroller" && stepFree === "stairs") return minutes + STAIRS_PENALTY_MIN;
  return minutes;
}

/** Predicate: is the ride between two adjacent stations of a railway inside a suspended section? */
function suspendedSections(stations: StationsFile, disruptions: Disruption[]): (railway: string, a: string, b: string) => boolean {
  const cut = new Map<string, [number, number][] | "all">();
  const orders = new Map<string, Map<string, number>>();
  for (const d of disruptions) {
    if (d.state !== "suspended") continue;
    if (!d.section) {
      cut.set(d.railway, "all");
      continue;
    }
    const order = stations.railways.find((r) => r.id === d.railway)?.stations ?? [];
    orders.set(d.railway, new Map(order.map((s, i) => [s, i])));
    const [i, j] = [order.indexOf(d.section[0]), order.indexOf(d.section[1])].sort((a, b) => a - b) as [number, number];
    const prev = cut.get(d.railway);
    if (prev === "all") continue;
    cut.set(d.railway, [...(prev ?? []), [i, j]]);
  }
  // Express edges skip stations, so compare positions on the line: a ride is cut when it
  // shares at least one station-to-station segment with a suspended section.
  return (railway: string, a: string, b: string) => {
    const c = cut.get(railway);
    if (c === undefined) return false;
    if (c === "all") return true;
    const ia = orders.get(railway)?.get(a);
    const ib = orders.get(railway)?.get(b);
    if (ia === undefined || ib === undefined) return false;
    const [p, q] = ia < ib ? [ia, ib] : [ib, ia];
    return c.some(([i, j]) => Math.max(i, p) < Math.min(j, q));
  };
}

class Graph {
  edges: Edge[] = [];
  out = new Map<string, Edge[]>();

  /** Stations a path must not leave (the destination) or enter (the origin) other than via @origin/@dest. */
  ends = { from: new Set<string>(), to: new Set<string>() };

  add(from: string, to: string, minutes: number, cost: number, info: EdgeInfo): void {
    if (!Number.isFinite(cost)) return;
    if (info.kind !== "dest" && this.ends.to.has(real(from))) return;
    if (info.kind !== "origin" && this.ends.from.has(real(to))) return;
    const e: Edge = { id: this.edges.length, from, to, minutes, cost, info };
    this.edges.push(e);
    this.out.set(from, [...(this.out.get(from) ?? []), e]);
  }

  sort(): void {
    for (const list of this.out.values()) list.sort((a, b) => a.to.localeCompare(b.to) || a.id - b.id);
  }
}

interface BuildOptions {
  profile: Profile;
  showAll: boolean;
  disruptions: Disruption[];
  bus: boolean;
  fromStations: string[];
  toStations: string[];
}

function buildGraph(data: RouteData, o: BuildOptions): Graph {
  const g = new Graph();
  g.ends = { from: new Set(o.fromStations), to: new Set(o.toStations) };
  const groupOf = new Map(data.stations.stations.map((s) => [s.id, s.group]));
  const railwayOf = new Map(data.stations.stations.map((s) => [s.id, s.railway]));
  const delay = new Map(o.disruptions.filter((d) => d.state === "delayed").map((d) => [d.railway, d.delayMinutes ?? DEFAULT_DELAY_MIN]));
  const suspended = suspendedSections(data.stations, o.disruptions);
  // A delayed line costs its delay once, on the edge that boards it.
  const boardDelay = (station: string) => delay.get(railwayOf.get(station) ?? "") ?? 0;

  for (const s of o.fromStations) g.add(ORIGIN, s, boardDelay(s), boardDelay(s), { kind: "origin" });
  for (const s of o.toStations) {
    g.add(s, DEST, 0, 0, { kind: "dest" });
    g.add(changed(s), DEST, 0, 0, { kind: "dest" });
  }

  for (const e of data.graph.edges) {
    if (e.kind === "ride") {
      if (suspended(e.railway, e.from, e.to)) continue;
      const info: EdgeInfo = { kind: "ride", railway: e.railway, from: e.from, to: e.to };
      g.add(e.from, e.to, e.minutes, e.minutes, info);
      g.add(changed(e.from), e.to, e.minutes, e.minutes, info);
    } else {
      const extra = boardDelay(e.to);
      g.add(e.from, changed(e.to), e.minutes + extra, transferCost(e.stepFree, e.minutes, o.profile, o.showAll) + extra, {
        kind: "transfer",
        at: groupOf.get(e.to) ?? "",
        minutes: e.minutes,
        estimated: e.estimated,
        stepFree: e.stepFree,
        evidence: e.evidence,
        ...(e.unconfirmed ? { unconfirmed: e.unconfirmed } : {}),
        ...(e.reason ? { reason: e.reason } : {}),
      });
    }
  }

  if (o.bus && data.bus) {
    // No data covers the walk between a station exit and a bus stop, so boarding or leaving a bus is never
    // proven step-free (the station's own exit, when known, is shown as evidence but does not decide).
    const street = (stationId: string): { stepFree: StepFree; evidence: Evidence[]; reason: TransferReason } => {
      const exit = data.facilities?.exits?.[stationId];
      const evidence: Evidence[] = exit?.stepFree ? [{ kind: "elevator", place: `段差なしの出入口 ${exit.entrances.slice(0, 3).join("・")}`, source: exit.source }] : [];
      return { stepFree: "unknown", evidence, reason: "no-bus-street" };
    };
    // Groups one running ride apart: a bus between them only repeats the train (高輪ゲートウェイ → 品川).
    const byRail = new Set<string>();
    for (const e of data.graph.edges) {
      if (e.kind !== "ride" || suspended(e.railway, e.from, e.to)) continue;
      byRail.add(`${groupOf.get(e.from)}|${groupOf.get(e.to)}`);
    }
    const best = new Map<string, { minutes: number; info: Extract<EdgeInfo, { kind: "bus" }> }>();
    for (const r of data.bus.routes) {
      for (let i = 0; i < r.stops.length; i++) {
        for (let j = i + 1; j < r.stops.length; j++) {
          const a = r.stops[i]!;
          const b = r.stops[j]!;
          if (a.group === b.group) continue;
          const key = `${a.group}|${b.group}`;
          if (byRail.has(key)) continue;
          const minutes = b.atMinute - a.atMinute + a.walkMinutes + b.walkMinutes + BUS_WAIT_MIN;
          const cur = best.get(key);
          if (!cur || minutes < cur.minutes || (minutes === cur.minutes && r.id < cur.info.route)) {
            best.set(key, {
              minutes,
              info: { kind: "bus", route: r.id, name: r.name, headsign: r.headsign, fromGroup: a.group, toGroup: b.group, fromStop: a.name, toStop: b.name, walkFrom: a.walkMinutes, walkTo: b.walkMinutes },
            });
          }
        }
      }
    }
    const groups = new Set<string>();
    for (const [, { minutes, info }] of [...best.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      g.add(`bus:${info.fromGroup}`, `bus-off:${info.toGroup}`, minutes, minutes, info);
      groups.add(info.fromGroup).add(info.toGroup);
    }
    // Board and alight edges are one-way so the street never becomes a free transfer within a group.
    for (const s of data.stations.stations) {
      if (!groups.has(s.group)) continue;
      const st = street(s.id);
      const cost = transferCost(st.stepFree, 0, o.profile, o.showAll);
      g.add(s.id, `bus:${s.group}`, 0, cost, { kind: "board", group: s.group, ...st });
      const extra = boardDelay(s.id);
      g.add(`bus-off:${s.group}`, s.id, extra, cost + extra, { kind: "alight", group: s.group, ...st });
    }
  }
  g.sort();
  return g;
}

/** Binary-heap Dijkstra; ties broken by node id so results are deterministic. */
function dijkstra(g: Graph, source: string, target: string, bannedEdges: Set<number>, bannedNodes: Set<string>): Path | undefined {
  const dist = new Map<string, number>([[source, 0]]);
  const via = new Map<string, Edge>();
  const heap: [number, string][] = [[0, source]];
  const less = (a: [number, string], b: [number, string]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = (x: [number, string]) => {
    heap.push(x);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(heap[i]!, heap[p]!)) break;
      [heap[i], heap[p]] = [heap[p]!, heap[i]!];
      i = p;
    }
  };
  const pop = (): [number, string] => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l]!, heap[m]!)) m = l;
        if (r < heap.length && less(heap[r]!, heap[m]!)) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m]!, heap[i]!];
        i = m;
      }
    }
    return top;
  };
  const done = new Set<string>();
  while (heap.length > 0) {
    const [d, node] = pop();
    if (done.has(node)) continue;
    done.add(node);
    if (node === target) break;
    for (const e of g.out.get(node) ?? []) {
      if (bannedEdges.has(e.id) || bannedNodes.has(e.to) || done.has(e.to)) continue;
      const nd = d + e.cost;
      const cur = dist.get(e.to);
      if (cur === undefined || nd < cur) {
        dist.set(e.to, nd);
        via.set(e.to, e);
        push([nd, e.to]);
      }
    }
  }
  if (!done.has(target)) return undefined;
  const edges: Edge[] = [];
  for (let n = target; n !== source; ) {
    const e = via.get(n)!;
    edges.push(e);
    n = e.from;
  }
  edges.reverse();
  return { edges, cost: dist.get(target)! };
}

const pathKey = (p: Path) => p.edges.map((e) => e.id).join(",");
const sumCost = (edges: Edge[]) => edges.reduce((s, e) => s + e.cost, 0);

/** Yen's algorithm: up to `k` loopless paths in increasing cost. */
function yen(g: Graph, k: number): Path[] {
  const first = dijkstra(g, ORIGIN, DEST, new Set(), new Set());
  if (!first) return [];
  const found: Path[] = [first];
  const candidates: Path[] = [];
  const seen = new Set([pathKey(first)]);
  while (found.length < k) {
    const last = found[found.length - 1]!;
    for (let i = 0; i < last.edges.length; i++) {
      const root = last.edges.slice(0, i);
      const spur = i === 0 ? ORIGIN : root[i - 1]!.to;
      const rootKey = root.map((e) => e.id).join(",");
      const bannedEdges = new Set<number>();
      for (const p of found) {
        if (p.edges.length > i && p.edges.slice(0, i).map((e) => e.id).join(",") === rootKey) bannedEdges.add(p.edges[i]!.id);
      }
      const bannedNodes = new Set<string>([ORIGIN, ...root.flatMap((e) => [real(e.to), changed(real(e.to))])]);
      bannedNodes.delete(spur);
      bannedNodes.delete(real(spur));
      const tail = dijkstra(g, spur, DEST, bannedEdges, bannedNodes);
      if (!tail) continue;
      const edges = [...root, ...tail.edges];
      const path = { edges, cost: sumCost(edges) };
      const key = pathKey(path);
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(path);
    }
    if (candidates.length === 0) break;
    candidates.sort((a, b) => a.cost - b.cost || pathKey(a).localeCompare(pathKey(b)));
    found.push(candidates.shift()!);
  }
  return found;
}

function toRoute(path: Path, delays: Map<string, number>): Route {
  const legs: Leg[] = [];
  const transfers: TransferStep[] = [];
  let ride: RideLeg | undefined;
  const close = () => {
    if (ride) legs.push(ride);
    ride = undefined;
  };
  path.edges.forEach((e, idx) => {
    const info = e.info;
    if (info.kind === "ride") {
      if (ride && ride.railway === info.railway) {
        ride.to = info.to;
        ride.stations.push(info.to);
        ride.minutes += e.minutes;
      } else {
        close();
        const d = delays.get(info.railway);
        ride = { kind: "ride", railway: info.railway, from: info.from, to: info.to, stations: [info.from, info.to], minutes: e.minutes + (d ?? 0), ...(d ? { delayMinutes: d } : {}) };
      }
    } else if (info.kind === "transfer") {
      close();
      transfers.push({
        at: info.at,
        from: e.from,
        to: e.to.slice(changed("").length),
        minutes: info.minutes,
        estimated: info.estimated,
        stepFree: info.stepFree,
        evidence: info.evidence,
        ...(info.unconfirmed ? { unconfirmed: info.unconfirmed } : {}),
        ...(info.reason ? { reason: info.reason } : {}),
      });
    } else if (info.kind === "board" || info.kind === "alight") {
      close();
      // The walk between the station and the stop is part of the bus edge's minutes; show it on this step instead of 0.
      const bus = (info.kind === "board" ? path.edges[idx + 1] : path.edges[idx - 1])?.info;
      const walk = bus?.kind === "bus" ? (info.kind === "board" ? bus.walkFrom : bus.walkTo) : 0;
      transfers.push({ at: info.group, from: e.from, to: e.to, minutes: walk, estimated: true, stepFree: info.stepFree, evidence: info.evidence, street: true, ...(info.reason ? { reason: info.reason } : {}) });
    } else if (info.kind === "bus") {
      close();
      legs.push({
        kind: "bus",
        route: info.route,
        name: info.name,
        headsign: info.headsign,
        fromGroup: info.fromGroup,
        toGroup: info.toGroup,
        fromStop: info.fromStop,
        toStop: info.toStop,
        minutes: e.minutes - info.walkFrom - info.walkTo,
      });
    }
  });
  close();
  const minutes = legs.reduce((s, l) => s + l.minutes, 0) + transfers.reduce((s, t) => s + t.minutes, 0);
  return {
    legs,
    transfers,
    totalMinutes: Math.round(minutes),
    transferCount: Math.max(0, legs.length - 1),
    stepFree: worst(transfers.map((t) => t.stepFree)),
    avoids: [],
    rides: [],
  };
}

/** Same lines, same boarding and alighting interchanges = the same alternative for a traveller. */
function signature(r: Route, groupOf: Map<string, string>): string {
  return r.legs
    .map((l) => (l.kind === "ride" ? `${l.railway}:${groupOf.get(l.from)}>${groupOf.get(l.to)}` : `bus:${l.route}:${l.fromGroup}>${l.toGroup}`))
    .join("|");
}

function resolve(data: RouteData, idOrGroup: string): { group: string; stations: string[] } | undefined {
  const station = data.stations.stations.find((s) => s.id === idOrGroup);
  const group = station?.group ?? idOrGroup;
  const stations = data.stations.stations.filter((s) => s.group === group).map((s) => s.id).sort();
  return stations.length > 0 ? { group, stations } : undefined;
}

export class RouteError extends Error {}

export function findRoutes(data: RouteData, q: RouteQuery): RouteResult {
  const profile = q.profile ?? "none";
  const k = q.k ?? 3;
  const from = resolve(data, q.from);
  const to = resolve(data, q.to);
  if (!from) throw new RouteError(`unknown station: ${q.from}`);
  if (!to) throw new RouteError(`unknown station: ${q.to}`);
  const disruptions = disruptionsFrom(q.statuses ?? [], data.stations);
  const result: RouteResult = { from: from.group, to: to.group, profile, disruptions, affected: false, routes: [] };
  if (from.group === to.group) return result;

  const base = { fromStations: from.stations, toStations: to.stations, bus: q.bus ?? true, showAll: q.showAll ?? false };
  const groupOf = new Map(data.stations.stations.map((s) => [s.id, s.group]));
  const delays = new Map(disruptions.filter((d) => d.state === "delayed").map((d) => [d.railway, d.delayMinutes ?? DEFAULT_DELAY_MIN]));
  const disrupted = new Set(disruptions.map((d) => d.railway));
  const suspendedLines = new Set(disruptions.filter((d) => d.state === "suspended").map((d) => d.railway));

  const normalPath = yen(buildGraph(data, { ...base, profile: "none", showAll: true, disruptions: [] }), 1)[0];
  if (normalPath) {
    result.normal = toRoute(normalPath, new Map());
    const suspended = suspendedSections(data.stations, disruptions);
    result.affected = normalPath.edges.some(
      (e) => e.info.kind === "ride" && (delays.has(e.info.railway) || suspended(e.info.railway, e.info.from, e.info.to)),
    );
  }
  const normalLines = new Set(result.normal?.legs.flatMap((l) => (l.kind === "ride" ? [l.railway] : [])) ?? []);

  const paths = yen(buildGraph(data, { ...base, profile, disruptions }), MAX_CANDIDATES);
  const seen = new Set<string>();
  const ranked: { route: Route; cost: number; sig: string }[] = [];
  for (const p of paths) {
    const route = toRoute(p, delays);
    const sig = signature(route, groupOf);
    if (seen.has(sig)) continue;
    seen.add(sig);
    const ridden = new Set(route.legs.flatMap((l) => (l.kind === "ride" ? [l.railway] : [])));
    // A suspended line counts as avoided even when the route rides its running part.
    route.avoids = [...normalLines].filter((l) => suspendedLines.has(l) || (delays.has(l) && !ridden.has(l))).sort();
    route.rides = [...ridden].filter((l) => disrupted.has(l)).sort();
    ranked.push({ route, cost: p.cost, sig });
  }
  ranked.sort((a, b) => a.cost - b.cost || a.route.transferCount - b.route.transferCount || a.sig.localeCompare(b.sig));
  result.routes = ranked.slice(0, k).map((r) => r.route);
  return result;
}
