import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";
import { stationsData } from "../src/data";
import { fixtureNetwork, fixtureTrainInformation } from "../src/fixtures";
import type { BusFile, FacilitiesFile, GraphFile, RideEdge, StationsFile, StepFree, TransferEdge } from "../src/network";
import type { TrainStatus } from "../src/odpt-parse";
import { DEFAULT_DELAY_MIN, disruptionsFrom, findRoutes, RouteError, type RideLeg, type Route, type RouteData } from "../src/route";

// Synthetic network:
//   line A: A1 - A2 - A3 - A4   (2 min per hop)
//   line B: B1 - B2 - B3        (3 min per hop)
//   line C: C1 - C2             (5 min)
// Interchanges: O = {A1}, Q = {A2, B1} (stairs only, 2 min), R = {A3, C1} (elevator, 3 min), D = {A4, B3, C2} (unknown).
const station = (id: string, railway: string, group: string) => ({ id, railway, operator: "Op", name: { en: id }, group });
const stations: StationsFile = {
  source: "fixtures",
  builtAt: "t",
  operators: [{ id: "Op", name: { en: "Op" } }],
  railways: [
    { id: "A", operator: "Op", name: { en: "A" }, stations: ["A1", "A2", "A3", "A4"] },
    { id: "B", operator: "Op", name: { en: "B" }, stations: ["B1", "B2", "B3"] },
    { id: "C", operator: "Op", name: { en: "C" }, stations: ["C1", "C2"] },
  ],
  stations: [
    station("A1", "A", "O"),
    station("A2", "A", "Q"),
    station("A3", "A", "R"),
    station("A4", "A", "D"),
    station("B1", "B", "Q"),
    station("B2", "B", "S"),
    station("B3", "B", "D"),
    station("C1", "C", "R"),
    station("C2", "C", "D"),
  ],
};

function line(railway: string, ids: string[], minutes: number): RideEdge[] {
  return ids.slice(1).flatMap((to, i) => [
    { kind: "ride" as const, from: ids[i]!, to, railway, minutes, basis: "timetable" as const },
    { kind: "ride" as const, from: to, to: ids[i]!, railway, minutes, basis: "timetable" as const },
  ]);
}
function transfer(a: string, b: string, minutes: number, stepFree: StepFree): TransferEdge[] {
  const evidence = stepFree === "step-free" ? [{ kind: "elevator" as const, place: `${a}-${b} elevator`, source: "test" }] : stepFree === "stairs" ? [{ kind: "stairs" as const, source: "test" }] : [];
  return [
    { kind: "transfer", from: a, to: b, minutes, estimated: false, stepFree, evidence },
    { kind: "transfer", from: b, to: a, minutes, estimated: false, stepFree, evidence },
  ];
}
const graph: GraphFile = {
  source: "fixtures",
  builtAt: "t",
  edges: [
    ...line("A", ["A1", "A2", "A3", "A4"], 2),
    ...line("B", ["B1", "B2", "B3"], 3),
    ...line("C", ["C1", "C2"], 5),
    ...transfer("A2", "B1", 2, "stairs"),
    ...transfer("A3", "C1", 3, "step-free"),
    ...transfer("A4", "B3", 4, "unknown"),
    ...transfer("A4", "C2", 4, "unknown"),
    ...transfer("B3", "C2", 4, "unknown"),
  ],
};
const data: RouteData = { stations, graph };

function status(railway: string, state: TrainStatus["state"], extra: Partial<TrainStatus> = {}): TrainStatus {
  return { id: `TI.${railway}`, operator: "Op", railway, state, text: { ja: "…" }, transferRailways: [], date: "t", ...extra };
}
const suspendA34 = status("A", "suspended", { stationFrom: "A3", stationTo: "A4" });

const lines = (r: Route) => r.legs.map((l) => (l.kind === "ride" ? l.railway : `bus:${l.route}`));

describe("routing on a synthetic network", () => {
  it("rides the direct line when nothing is disrupted", () => {
    const res = findRoutes(data, { from: "A1", to: "D" });
    expect(res.affected).toBe(false);
    // A through ride has no transfer to check, and the boarding and alighting stations are not judged: no verdict.
    expect(res.routes[0]).toMatchObject({ totalMinutes: 6, transferCount: 0, avoids: [], stepFree: "no-transfer" });
    expect(lines(res.routes[0]!)).toEqual(["A"]);
    expect((res.routes[0]!.legs[0] as RideLeg).stations).toEqual(["A1", "A2", "A3", "A4"]);
    expect(res.routes.length).toBeLessThanOrEqual(3);
  });

  it("a suspended section forces a detour that avoids the line", () => {
    const res = findRoutes(data, { from: "O", to: "D", statuses: [suspendA34] });
    expect(res.affected).toBe(true);
    expect(res.disruptions).toEqual([{ railway: "A", state: "suspended", section: ["A3", "A4"] }]);
    expect(lines(res.normal!)).toEqual(["A"]);
    expect(res.routes.map(lines)).toEqual([["A", "B"], ["A", "C"]]);
    const [viaQ, viaR] = res.routes as [Route, Route];
    expect(viaQ).toMatchObject({ totalMinutes: 10, transferCount: 1, stepFree: "stairs", avoids: ["A"] });
    expect(viaQ.transfers[0]).toMatchObject({ at: "Q", from: "A2", to: "B1", minutes: 2, stepFree: "stairs" });
    expect(viaR).toMatchObject({ totalMinutes: 12, stepFree: "step-free" });
    expect(viaR.transfers[0]!.evidence[0]!.place).toBe("A3-C1 elevator");
    // No route rides the suspended hop.
    for (const r of res.routes) {
      for (const l of r.legs) if (l.kind === "ride" && l.railway === "A") expect(l.stations).not.toContain("A4");
    }
  });

  it("wheelchair excludes the stairs-only transfer", () => {
    const res = findRoutes(data, { from: "O", to: "D", profile: "wheelchair", statuses: [suspendA34] });
    expect(res.routes.map(lines)).toEqual([["A", "C"]]);
    expect(res.routes.every((r) => r.stepFree === "step-free")).toBe(true);
  });

  it("wheelchair with show-all keeps other transfers but ranks them last", () => {
    const res = findRoutes(data, { from: "O", to: "D", profile: "wheelchair", showAll: true, statuses: [suspendA34] });
    expect(res.routes.map(lines)).toEqual([["A", "C"], ["A", "B"]]);
    expect(res.routes[1]!.stepFree).toBe("stairs");
  });

  it("stroller penalises stairs for ranking without changing the time estimate", () => {
    const res = findRoutes(data, { from: "O", to: "D", profile: "stroller", statuses: [suspendA34] });
    expect(res.routes.map(lines)).toEqual([["A", "C"], ["A", "B"]]);
    expect(res.routes[1]!.totalMinutes).toBe(10);
  });

  it("delayed lines cost their reported delay, or a default when unspecified", () => {
    const delayed = findRoutes(data, { from: "O", to: "D", statuses: [suspendA34, status("B", "delayed", { delayMinutes: 5 })] });
    expect(delayed.routes.map(lines)).toEqual([["A", "C"], ["A", "B"]]);
    const viaB = delayed.routes[1]!;
    // A still runs between A1 and A2, so the route rides both disrupted lines.
    expect(viaB).toMatchObject({ totalMinutes: 15, rides: ["A", "B"], avoids: ["A"] });
    expect(viaB.legs[1]).toMatchObject({ railway: "B", delayMinutes: 5 });

    const unspecified = disruptionsFrom([status("B", "delayed")], stations);
    expect(unspecified).toEqual([{ railway: "B", state: "delayed", delayMinutes: DEFAULT_DELAY_MIN }]);

    // Delay on the normal route marks the trip affected and alternatives avoid it.
    const res = findRoutes(data, { from: "O", to: "D", statuses: [status("A", "delayed", { delayMinutes: 20 })] });
    expect(res.affected).toBe(true);
    expect(res.routes.every((r) => r.totalMinutes >= 10)).toBe(true);
  });

  it("cuts express edges that pass through a suspended section", () => {
    const express: RideEdge[] = [
      { kind: "ride", from: "A1", to: "A4", railway: "A", minutes: 4, basis: "timetable" },
      { kind: "ride", from: "A2", to: "A4", railway: "A", minutes: 3, basis: "timetable" },
      { kind: "ride", from: "A1", to: "A3", railway: "A", minutes: 3, basis: "timetable" },
    ];
    const withExpress: RouteData = { stations, graph: { ...graph, edges: [...graph.edges, ...express] } };
    expect(findRoutes(withExpress, { from: "O", to: "D" }).routes[0]!.totalMinutes).toBe(4);
    const res = findRoutes(withExpress, { from: "O", to: "D", statuses: [suspendA34] });
    expect(res.affected).toBe(true);
    for (const r of res.routes) {
      for (const l of r.legs) if (l.kind === "ride" && l.railway === "A") expect(l.stations).not.toContain("A4");
    }
    // The express that stops short of the section still runs.
    const b23 = findRoutes(withExpress, { from: "O", to: "R", statuses: [suspendA34] });
    expect(b23.routes[0]!.totalMinutes).toBe(3);
  });

  it("suspends the whole line when the section is not given", () => {
    const res = findRoutes(data, { from: "O", to: "D", statuses: [status("A", "suspended")] });
    expect(res.disruptions[0]!.section).toBeUndefined();
    expect(res.routes).toEqual([]);
  });

  it("never chains two transfers to dodge a stairs-only link", () => {
    // At interchange G the direct X2→Y1 link is stairs; walking X2→Z1→Y1 through a third platform would dodge the stroller penalty.
    const g: RouteData = {
      stations: {
        ...stations,
        railways: [
          { id: "X", operator: "Op", name: { en: "X" }, stations: ["X1", "X2"] },
          { id: "Y", operator: "Op", name: { en: "Y" }, stations: ["Y1", "Y2"] },
          { id: "Z", operator: "Op", name: { en: "Z" }, stations: ["Z1"] },
        ],
        stations: [station("X1", "X", "From"), station("X2", "X", "G"), station("Y1", "Y", "G"), station("Z1", "Z", "G"), station("Y2", "Y", "To")],
      },
      graph: { ...graph, edges: [...line("X", ["X1", "X2"], 2), ...line("Y", ["Y1", "Y2"], 2), ...transfer("X2", "Y1", 2, "stairs"), ...transfer("X2", "Z1", 1, "unknown"), ...transfer("Z1", "Y1", 1, "unknown")] },
    };
    const res = findRoutes(g, { from: "From", to: "To", profile: "stroller", k: 10 });
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0]!.transfers).toMatchObject([{ at: "G", from: "X2", to: "Y1", stepFree: "stairs" }]);
    expect(res.routes[0]!.totalMinutes).toBe(6);
  });

  it("breaks ties deterministically regardless of edge order", () => {
    const shuffled: RouteData = { stations: { ...stations, stations: [...stations.stations].reverse() }, graph: { ...graph, edges: [...graph.edges].reverse() } };
    const a = findRoutes(data, { from: "O", to: "D", statuses: [suspendA34], showAll: true, profile: "wheelchair" });
    const b = findRoutes(shuffled, { from: "O", to: "D", statuses: [suspendA34], showAll: true, profile: "wheelchair" });
    expect(JSON.stringify(b.routes)).toBe(JSON.stringify(a.routes));

    // With B at 4 min per hop the routes via Q and via R both take 12 minutes.
    const tie: GraphFile = { ...graph, edges: graph.edges.map((e) => (e.kind === "ride" && e.railway === "B" ? { ...e, minutes: 4 } : e)) };
    const t1 = findRoutes({ stations, graph: tie }, { from: "O", to: "D", statuses: [suspendA34] });
    const t2 = findRoutes({ stations, graph: { ...tie, edges: [...tie.edges].reverse() } }, { from: "O", to: "D", statuses: [suspendA34] });
    expect(t1.routes.map((r) => r.totalMinutes)).toEqual([12, 12]);
    expect(t2.routes.map(lines)).toEqual(t1.routes.map(lines));
  });

  it("uses a bus between stations when the rail network is cut", () => {
    const bus: BusFile = {
      source: "fixtures",
      builtAt: "t",
      routes: [{ id: "都01|0", name: "都01", headsign: "D", stops: [
        { stopId: "s1", name: "O bus stop", group: "O", walkMinutes: 2, atMinute: 0 },
        { stopId: "s2", name: "D bus stop", group: "D", walkMinutes: 3, atMinute: 10 },
      ] }],
    };
    const statuses = [status("A", "suspended")];
    const res = findRoutes({ ...data, bus }, { from: "O", to: "D", statuses });
    expect(res.routes).toHaveLength(1);
    const r = res.routes[0]!;
    // The walks to and from the stops show on the street steps, not as 0 minutes; the total is unchanged.
    expect(r.legs[0]).toMatchObject({ kind: "bus", name: "都01", fromStop: "O bus stop", toStop: "D bus stop", minutes: 15 });
    expect(r.transfers.map((t) => t.minutes)).toEqual([2, 3]);
    expect(r.totalMinutes).toBe(20);
    expect(r.transfers.every((t) => t.street)).toBe(true);
    expect(findRoutes({ ...data, bus }, { from: "O", to: "D", statuses, bus: false }).routes).toEqual([]);

    // Wheelchair: no data covers the walk from a station exit to a bus stop, so the bus is never step-free,
    // even when both stations have a proven step-free exit of their own.
    expect(findRoutes({ ...data, bus }, { from: "O", to: "D", statuses, profile: "wheelchair" }).routes).toEqual([]);
    const fac = (group: string, stepFreeExit: boolean) => ({ group, name: { en: group }, elevators: [{ kind: "elevator" as const, place: `${group} exit`, source: "test" }], escalators: [], accessibleToilets: [], stairs: [], stepFreeExit, stepFreeEntrances: [], sources: ["test"] });
    const exit = { stepFree: true, entrances: ["E1"], source: "test" };
    const facilities: FacilitiesFile = { source: "fixtures", builtAt: "t", stations: { O: fac("O", true), D: fac("D", true) }, exits: { A1: exit, A4: exit } };
    expect(findRoutes({ ...data, bus, facilities }, { from: "O", to: "D", statuses, profile: "wheelchair" }).routes).toEqual([]);
    const all = findRoutes({ ...data, bus, facilities }, { from: "O", to: "D", statuses, profile: "wheelchair", showAll: true });
    expect(all.routes[0]!.stepFree).toBe("unknown");
    expect(all.routes[0]!.transfers[0]).toMatchObject({ stepFree: "unknown", reason: "no-bus-street", street: true });
    expect(all.routes[0]!.transfers[0]!.evidence[0]!.place).toContain("E1");
  });

  it("drops a bus between two stations one running train ride apart", () => {
    // R and D are one ride apart on line C; a bus between them only repeats the train.
    const bus: BusFile = {
      source: "fixtures",
      builtAt: "t",
      routes: [{ id: "反96|0", name: "反96", headsign: "D", stops: [
        { stopId: "r", name: "R bus stop", group: "R", walkMinutes: 1, atMinute: 0 },
        { stopId: "d", name: "D bus stop", group: "D", walkMinutes: 1, atMinute: 1 },
      ] }],
    };
    const res = findRoutes({ ...data, bus }, { from: "R", to: "D", statuses: [status("C", "delayed", { delayMinutes: 30 })], k: 5 });
    expect(res.routes.some((r) => r.legs.some((l) => l.kind === "bus"))).toBe(false);
    // When that ride is suspended, the bus is a real detour again.
    const cut = findRoutes({ ...data, bus }, { from: "R", to: "D", statuses: [status("C", "suspended"), status("A", "suspended")] });
    expect(cut.routes[0]!.legs.map((l) => l.kind)).toEqual(["bus"]);
  });

  it("wheelchair shows one-side transfers after proven ones, with the unconfirmed station", () => {
    const oneSide: TransferEdge[] = transfer("A2", "B1", 2, "one-side").map((e) => ({ ...e, evidence: [{ kind: "link" as const, place: "段差なしの道 約150 m", source: "ほこナビ" }], unconfirmed: ["B1"], reason: "no-exit-data" as const }));
    const g: RouteData = { stations, graph: { ...graph, edges: [...graph.edges.filter((e) => !(e.kind === "transfer" && [e.from, e.to].includes("A2"))), ...oneSide] } };
    const res = findRoutes(g, { from: "O", to: "D", profile: "wheelchair", statuses: [suspendA34] });
    expect(res.routes.map(lines)).toEqual([["A", "C"], ["A", "B"]]);
    expect(res.routes.map((r) => r.stepFree)).toEqual(["step-free", "one-side"]);
    expect(res.routes[1]!.transfers[0]).toMatchObject({ stepFree: "one-side", unconfirmed: ["B1"], reason: "no-exit-data" });
  });

  it("rejects unknown stations and returns nothing for the same interchange", () => {
    expect(() => findRoutes(data, { from: "nowhere", to: "D" })).toThrow(RouteError);
    expect(findRoutes(data, { from: "A4", to: "C2" }).routes).toEqual([]);
  });
});

describe("routing on the fixture network", () => {
  const net = fixtureNetwork();
  const fixtureData: RouteData = { stations: net.stations, graph: net.graph, facilities: net.facilities };
  const statuses = fixtureTrainInformation();
  const marunouchi = "odpt.Railway:TokyoMetro.Marunouchi";
  const section = new Set(["Ginza", "Tokyo", "Otemachi", "Awajicho", "Ochanomizu"].map((s) => `odpt.Station:TokyoMetro.Marunouchi.${s}`));

  it("the Marunouchi suspension forces a detour from Ginza to Korakuen", () => {
    const res = findRoutes(fixtureData, { from: "Ginza", to: "Korakuen", statuses });
    expect(res.affected).toBe(true);
    expect(res.normal!.legs.map((l) => (l as RideLeg).railway)).toEqual([marunouchi]);
    expect(res.routes.length).toBeGreaterThan(0);
    for (const r of res.routes) {
      expect(r.avoids).toContain(marunouchi);
      for (const l of r.legs) {
        if (l.kind !== "ride" || l.railway !== marunouchi) continue;
        const inside = l.stations.filter((s) => section.has(s));
        expect(inside.length).toBeLessThanOrEqual(1);
      }
    }
  });

  it("wheelchair avoids the stairs-only Kudanshita transfer and shows elevator evidence", () => {
    const none = findRoutes(fixtureData, { from: "Iidabashi", to: "Hanzomon", statuses });
    expect(none.routes[0]!.transfers[0]).toMatchObject({ at: "Kudanshita", stepFree: "stairs" });
    const wc = findRoutes(fixtureData, { from: "Iidabashi", to: "Hanzomon", profile: "wheelchair", statuses });
    expect(wc.routes.length).toBeGreaterThan(0);
    expect(wc.routes.every((r) => r.transfers.every((t) => t.stepFree === "step-free"))).toBe(true);
    expect(wc.routes[0]!.transfers[0]!.at).toBe("Otemachi");
    expect(wc.routes[0]!.transfers[0]!.evidence.length).toBeGreaterThan(0);
  });

  it("the Mita delay is reported on routes that still ride it", () => {
    const res = findRoutes(fixtureData, { from: "Shinjuku", to: "Otemachi", profile: "wheelchair", statuses });
    const mita = res.routes.find((r) => r.rides.includes("odpt.Railway:Toei.Mita"));
    expect(mita?.legs.find((l) => l.kind === "ride" && l.railway === "odpt.Railway:Toei.Mita")).toMatchObject({ delayMinutes: 15 });
    expect(mita!.totalMinutes).toBe(res.normal!.totalMinutes + 15);
    expect(res.routes[0]!.avoids).toContain("odpt.Railway:Toei.Mita");
  });
});

// These need the sample network in data/ (a machine with live data keeps it; see build-data.mjs).
describe.skipIf(stationsData.source !== "fixtures")("GET /api/route", () => {
  const env = { ASSETS: { fetch: async () => new Response("asset") } as unknown as Fetcher, DATA_MODE: "fixtures" } as unknown as Env;

  it("returns alternatives for a trip across the sample suspension", async () => {
    const res = await worker.fetch(new Request("https://x/api/route?from=Ginza&to=Korakuen&profile=none"), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { source: string; affected: boolean; routes: Route[] };
    expect(body.source).toBe("sample");
    expect(body.affected).toBe(true);
    expect(body.routes.length).toBeGreaterThan(0);
  });

  it("validates the query", async () => {
    expect((await worker.fetch(new Request("https://x/api/route?from=Ginza&to=Korakuen&profile=bike"), env)).status).toBe(400);
    expect((await worker.fetch(new Request("https://x/api/route?from=Atlantis&to=Korakuen"), env)).status).toBe(404);
  });
});
