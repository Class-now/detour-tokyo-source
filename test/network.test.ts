import { describe, expect, it } from "vitest";
import { fixtureNetwork } from "../src/fixtures";
import { analysePathways, buildBus, buildNetwork, type TransferEdge, type RideEdge } from "../src/network";
import type { WalkNetwork } from "../src/hokonavi";
import { gtfsMinutes, parseCsv, readGtfs, unzip } from "../src/gtfs";
import { stationsData, graphData } from "../src/data";

const net = fixtureNetwork();
const transfers = net.graph.edges.filter((e): e is TransferEdge => e.kind === "transfer");
const rides = net.graph.edges.filter((e): e is RideEdge => e.kind === "ride");
const transfer = (from: string, to: string) => transfers.find((t) => t.from === from && t.to === to);

describe("network built from the fixtures", () => {
  it("keeps every station and links adjacent stations both ways with recorded minutes", () => {
    expect(net.stations.stations).toHaveLength(90);
    const pair = rides.filter((r) => [r.from, r.to].sort().join() === ["odpt.Station:TokyoMetro.Marunouchi.Otemachi", "odpt.Station:TokyoMetro.Marunouchi.Tokyo"].sort().join());
    expect(pair).toHaveLength(2);
    expect(pair[0]!.basis).toBe("timetable");
    expect(rides.every((r) => r.minutes >= 1)).toBe(true);
  });

  it("groups same-name stations of different operators into one interchange", () => {
    const groups = new Map(net.stations.stations.map((s) => [s.id, s.group]));
    expect(groups.get("odpt.Station:TokyoMetro.Chiyoda.Otemachi")).toBe("Otemachi");
    expect(groups.get("odpt.Station:Toei.Mita.Otemachi")).toBe("Otemachi");
    expect(groups.get("odpt.Station:TokyoMetro.Marunouchi.Ginza")).toBe(groups.get("odpt.Station:TokyoMetro.Ginza.Ginza"));
  });

  it("marks transfers step-free with elevator evidence, stairs-only, or unknown", () => {
    const ok = transfer("odpt.Station:TokyoMetro.Marunouchi.Otemachi", "odpt.Station:TokyoMetro.Chiyoda.Otemachi")!;
    expect(ok).toMatchObject({ minutes: 6, estimated: false, stepFree: "step-free" });
    expect(ok.evidence.map((e) => e.place)).toContain("丸ノ内線ホーム～千代田線ホーム乗換通路");
    // Published one way, applied both ways.
    expect(transfer("odpt.Station:TokyoMetro.Chiyoda.Otemachi", "odpt.Station:TokyoMetro.Marunouchi.Otemachi")?.stepFree).toBe("step-free");

    const stairs = transfer("odpt.Station:TokyoMetro.Tozai.Kudanshita", "odpt.Station:TokyoMetro.Hanzomon.Kudanshita")!;
    expect(stairs).toMatchObject({ stepFree: "stairs", minutes: 4 });
    expect(stairs.evidence[0]).toMatchObject({ kind: "stairs", source: "sample data" });

    const unknown = transfer("odpt.Station:Toei.Mita.Otemachi", "odpt.Station:TokyoMetro.Chiyoda.Otemachi")!;
    expect(unknown).toMatchObject({ stepFree: "unknown", minutes: 6, estimated: false });
  });

  it("uses a default, flagged transfer time when none is published", () => {
    const t = transfers.find((e) => e.estimated)!;
    expect([4, 6]).toContain(t.minutes);
    expect(t.stepFree).toBe("unknown");
  });

  it("summarises facilities per interchange", () => {
    const o = net.facilities.stations.Otemachi!;
    expect(o.stepFreeExit).toBe(true);
    expect(o.elevators.map((e) => e.place)).toContain("C13b出入口付近");
    expect(o.accessibleToilets).toHaveLength(1);
    expect(net.facilities.stations.Kudanshita!.stepFreeExit).toBeNull();
  });

  it("matches the committed build output (data/ built from fixtures)", () => {
    // npm run build creates data/ from the fixtures when no key is set.
    if (stationsData.source !== "fixtures") return;
    expect(stationsData.stations).toEqual(net.stations.stations);
    expect(graphData.edges).toEqual(net.graph.edges);
  });
});

describe("GTFS helpers", () => {
  it("parse CSV with quotes, CRLF and a BOM", () => {
    const rows = parseCsv('﻿stop_id,stop_name\r\n1,"Otemachi, ""C13b"""\r\n2,大手町\r\n');
    expect(rows).toEqual([
      { stop_id: "1", stop_name: 'Otemachi, "C13b"' },
      { stop_id: "2", stop_name: "大手町" },
    ]);
  });

  it("read stored and deflated zip entries", async () => {
    const zip = await makeZip([
      ["stops.txt", "stop_id\nA\n", 8],
      ["dir/pathways.txt", "pathway_id\nP\n", 0],
    ]);
    const files = await unzip(zip);
    expect(new TextDecoder().decode(files.get("stops.txt"))).toBe("stop_id\nA\n");
    const tables = await readGtfs(zip, ["stops", "pathways", "levels"]);
    expect(tables.pathways).toEqual([{ pathway_id: "P" }]);
    expect(tables.levels).toEqual([]);
  });

  it("convert GTFS times past midnight", () => {
    expect(gtfsMinutes("25:10:00")).toBe(1510);
    expect(gtfsMinutes("bad")).toBeUndefined();
  });
});

describe("GTFS-Pathways", () => {
  // Station S: entrance E1 -> elevator -> node -> platform boarding area; entrance E2 has stairs only.
  const stops = parseCsv(
    [
      "stop_id,stop_code,stop_name,location_type,parent_station",
      "S,,新宿西口,1,",
      "SP1,E-01,新宿西口,0,S",
      "SB1,,,4,SP1",
      "E1,,D1,2,S",
      "E2,,D5,2,S",
      "N1,,,3,S",
    ].join("\n"),
  );
  const pathways = parseCsv(
    [
      "pathway_id,from_stop_id,to_stop_id,pathway_mode,is_bidirectional",
      "L1,E1,N1,5,1",
      "L2,N1,SB1,1,1",
      "L3,E2,N1,2,1",
    ].join("\n"),
  );

  it("find entrances with a step-free path to the platform", () => {
    expect(analysePathways(stops, pathways)).toEqual([
      { name: "新宿西口", codes: ["E-01"], elevators: 1, stepFreeEntrances: ["D1"], entrances: 2, exitsByCode: { "E-01": ["D1"] }, stepFreePairs: [] },
    ]);
  });

  it("respect one-way pathways", () => {
    const oneWay = pathways.map((p) => (p.pathway_id === "L1" ? { ...p, is_bidirectional: "0" } : p));
    expect(analysePathways(stops, oneWay)[0]!.stepFreeEntrances).toEqual([]);
    expect(analysePathways(stops, oneWay)[0]!.exitsByCode).toEqual({});
  });

  it("give step-free exits per platform code and step-free platform pairs", () => {
    // A second line's platform SP2 (E-02) joins the concourse only by stairs; SP3 (E-03) by a walkway.
    const more = parseCsv(
      ["stop_id,stop_code,stop_name,location_type,parent_station", "SP2,E-02,新宿西口,0,S", "SP3,E-03,新宿西口,0,S"].join("\n"),
    );
    const extra = parseCsv(["pathway_id,from_stop_id,to_stop_id,pathway_mode,is_bidirectional", "L4,N1,SP2,2,1", "L5,N1,SP3,1,1"].join("\n"));
    const [st] = analysePathways([...stops, ...more], [...pathways, ...extra], "都営");
    expect(st!.publisher).toBe("都営");
    expect(st!.exitsByCode).toEqual({ "E-01": ["D1"], "E-03": ["D1"] });
    expect(st!.stepFreePairs).toEqual([["E-01", "E-03"]]);
  });

  it("reach platforms through the boarding areas under them (JR East links only those)", () => {
    const more = parseCsv(["stop_id,stop_code,stop_name,location_type,parent_station", "SP4,E-04,新宿西口,0,S", "SB4,,,4,SP4"].join("\n"));
    const extra = parseCsv(["pathway_id,from_stop_id,to_stop_id,pathway_mode,is_bidirectional", "L6,N1,SB4,1,1"].join("\n"));
    const [st] = analysePathways([...stops, ...more], [...pathways, ...extra]);
    expect(st!.exitsByCode).toEqual({ "E-01": ["D1"], "E-04": ["D1"] });
    expect(st!.stepFreePairs).toEqual([["E-01", "E-04"]]);
  });
});

describe("transfer verdicts by what each station's own data proves", () => {
  // Group "Foo": operator X has lines X1 (code X01) and X2 (code X02, 100 m north); operator Y has line Y1 (code Y01, 150 m east).
  const op = (id: string) => ({ id, title: { en: id } });
  const rw = (id: string, operator: string, station: string) => ({ id, operator, title: { en: id }, stationOrder: [{ station, index: 1 }] });
  const st = (id: string, operator: string, railway: string, code: string, lat: number, lon: number) => ({
    id,
    operator,
    railway,
    code,
    title: { ja: "Foo", en: "Foo" },
    lat,
    lon,
    connectingRailways: [],
    connectingStations: [],
  });
  const x1 = st("X.X1.Foo", "X", "X1", "X01", 35, 139);
  const x2 = st("X.X2.Foo", "X", "X2", "X02", 35.0009, 139);
  const y1 = st("Y.Y1.Foo", "Y", "Y1", "Y01", 35, 139.00165);
  // A street network with step-free walks between all three points.
  const node = (id: string, lat: number, lon: number) => [id, { id, lat, lon, floor: 0, inOut: 1 }] as const;
  const walk: WalkNetwork = {
    name: "test streets",
    nodes: new Map([node("nx1", 35, 139), node("nx2", 35.0009, 139), node("ny1", 35, 139.00165)]),
    links: [
      { id: "l1", from: "nx1", to: "ny1", meters: 150, oneWay: false, routeType: 1 },
      { id: "l2", from: "nx1", to: "nx2", meters: 100, oneWay: false, routeType: 1 },
    ],
  };
  const pathway = (codes: string[], exits: Record<string, string[]>, pairs: [string, string][] = []) => ({
    name: "Foo",
    codes,
    elevators: 1,
    stepFreeEntrances: Object.values(exits).flat(),
    entrances: 2,
    publisher: "test",
    exitsByCode: exits,
    stepFreePairs: pairs,
  });
  const build = (pathways: ReturnType<typeof pathway>[]) =>
    buildNetwork({
      source: "fixtures",
      builtAt: "t",
      operators: [op("X"), op("Y")],
      railways: [rw("X1", "X", x1.id), rw("X2", "X", x2.id), rw("Y1", "Y", y1.id)],
      stations: [x1, x2, y1],
      pathways,
      walkNetworks: [walk],
    });
  const edge = (n: ReturnType<typeof build>, from: string, to: string) => n.graph.edges.find((e): e is TransferEdge => e.kind === "transfer" && e.from === from && e.to === to)!;

  it("one exit proven: one-side, naming the station whose exit is not in the data", () => {
    const n = build([pathway(["X01", "X02"], { X01: ["A1"] })]);
    const t = edge(n, x1.id, y1.id);
    expect(t).toMatchObject({ stepFree: "one-side", unconfirmed: [y1.id], reason: "no-exit-data" });
    expect(t.evidence[0]).toMatchObject({ kind: "link", source: "ほこナビ" });
    expect(t.evidence.some((e) => e.place?.includes("A1"))).toBe(true);
    expect(n.facilities.exits[x1.id]).toEqual({ stepFree: true, entrances: ["A1"], source: "GTFS-Pathways（test）" });
    expect(n.facilities.exits[y1.id]).toBeUndefined();
  });

  it("both exits proven: step-free at both ends", () => {
    const n = build([pathway(["X01", "X02"], { X01: ["A1"] }), { ...pathway(["Y01"], { Y01: ["B2"] }), name: "Foo Y" }]);
    expect(edge(n, y1.id, x1.id)).toMatchObject({ stepFree: "step-free", basis: "both-ends" });
    expect(edge(n, y1.id, x1.id).unconfirmed).toBeUndefined();
  });

  it("no exit proven: unknown even with a step-free street walk", () => {
    const n = build([]);
    expect(edge(n, x1.id, y1.id)).toMatchObject({ stepFree: "unknown", unconfirmed: [x1.id, y1.id], reason: "no-exit-data" });
  });

  it("never uses the street for a change between two lines of one operator", () => {
    const n = build([pathway(["X01", "X02"], { X01: ["A1"], X02: ["A2"] })]);
    const t = edge(n, x1.id, x2.id);
    expect(t).toMatchObject({ stepFree: "unknown", reason: "no-station-data" });
    expect(t.evidence).toEqual([]);
    // Proven only by a path between the two platforms inside the station data.
    const inside = edge(build([pathway(["X01", "X02"], { X01: ["A1"] }, [["X01", "X02"]])]), x2.id, x1.id);
    expect(inside).toMatchObject({ stepFree: "step-free", basis: "in-station" });
    expect(inside.evidence[0]!.source).toBe("GTFS-Pathways（test）");
  });
});

describe("bus routes", () => {
  it("keep stops within 600 m of stations and need two interchanges", () => {
    const stations = net.stations.stations;
    const otemachi = stations.find((s) => s.group === "Otemachi")!;
    const ginza = stations.find((s) => s.group === "Ginza")!;
    const bus = buildBus(
      {
        stops: [
          { stop_id: "b1", stop_name: "大手町駅前", stop_lat: String(otemachi.lat), stop_lon: String(otemachi.lon) },
          { stop_id: "b2", stop_name: "far away", stop_lat: "35.9", stop_lon: "139.9" },
          { stop_id: "b3", stop_name: "銀座四丁目", stop_lat: String(ginza.lat! + 0.003), stop_lon: String(ginza.lon) },
        ],
        routes: [{ route_id: "r", route_short_name: "都01" }],
        trips: [
          { route_id: "r", trip_id: "t1", direction_id: "0", trip_headsign: "銀座" },
          { route_id: "r", trip_id: "t0", direction_id: "0", trip_headsign: "short" },
        ],
        stop_times: [
          { trip_id: "t1", stop_id: "b1", stop_sequence: "1", arrival_time: "08:00:00", departure_time: "08:00:00" },
          { trip_id: "t1", stop_id: "b2", stop_sequence: "2", arrival_time: "08:05:00", departure_time: "08:05:00" },
          { trip_id: "t1", stop_id: "b3", stop_sequence: "3", arrival_time: "08:12:00", departure_time: "08:12:00" },
          { trip_id: "t0", stop_id: "b1", stop_sequence: "1", arrival_time: "09:00:00", departure_time: "09:00:00" },
        ],
      },
      stations,
      { source: "fixtures", builtAt: "x" },
    );
    expect(bus.routes).toHaveLength(1);
    expect(bus.routes[0]).toMatchObject({ name: "都01", headsign: "銀座" });
    expect(bus.routes[0]!.stops.map((s) => [s.group, s.atMinute])).toEqual([["Otemachi", 0], ["Ginza", 12]]);
    expect(bus.routes[0]!.stops[1]!.walkMinutes).toBeGreaterThanOrEqual(5);
  });
});

/** Builds a zip archive with the given [name, content, method] entries. */
async function makeZip(entries: [string, string, 0 | 8][]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content, method] of entries) {
    const nameBytes = enc.encode(name);
    const raw = enc.encode(content);
    const data = method === 8 ? await deflateRaw(raw) : raw;
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let p = 0;
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice()]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
