import { describe, expect, it } from "vitest";
import {
  analyseStation,
  decodeCsv,
  floorLabel,
  linkBarrier,
  parseWalkNetwork,
  sameStationName,
  stationNamesOf,
  streetWalk,
} from "../src/hokonavi";
import { buildNetwork, type TransferEdge } from "../src/network";
import type { Railway, Station } from "../src/odpt-parse";

// Columns as in 歩行空間ネットワークデータ整備仕様 (MLIT 2024-07): node.csv / link.csv.
const NODE_HEAD = "node_id,lat,lon,floor,in_out";
const LINK_HEAD = "link_id,start_id,end_id,distance,rt_struct,route_type,direction,width,vtcl_slope,lev_diff,elevator,start_time,end_time";

// Station: entrance on the street (floor 0), concourse B1, platform B2.
const stationNodes = [NODE_HEAD, "E1,35.6900,139.7000,0,2", "C1,35.6901,139.7001,-1,3", "P1,35.6902,139.7002,-2,3"].join("\n");
const stairsOnly = [LINK_HEAD, "L1,E1,C1,20.0,7,6,1,3,1,5,1,,", "L2,C1,P1,15.0,7,6,1,3,1,5,1,,"].join("\n");
const withElevators = [
  LINK_HEAD,
  "L1,E1,C1,20.0,7,6,1,3,1,5,1,,",
  "L2,C1,P1,15.0,7,6,1,3,1,5,1,,",
  "L3,E1,C1,,7,4,1,3,1,1,3,0530,2400",
  "L4,C1,P1,,7,4,1,3,1,1,5,,",
].join("\n");

// Street: A → B directly over a pedestrian bridge with stairs (≈350 m), or round by a level path (≈680 m).
const streetNodes = [NODE_HEAD, "A,35.6900,139.7000,0,1", "M,35.6920,139.7020,0,1", "B,35.6940,139.7040,0,1", "N,35.6900,139.7040,0,1"].join("\n");
const streetLinks = [
  LINK_HEAD,
  "S1,A,M,210.0,6,6,1,3,1,5,1,,",
  "S2,M,B,140.0,1,1,1,3,1,1,1,,",
  "S3,A,N,280.0,1,1,1,3,2,1,1,,",
  "S4,N,B,400.0,1,7,1,3,3,2,1,,",
].join("\n");

describe("ほこナビ links", () => {
  it("classifies wheelchair barriers from route_type, lev_diff, vtcl_slope and elevator codes", () => {
    expect(linkBarrier(6, 1, 1, 1)).toBe("stairs");
    expect(linkBarrier(5, 1, 1, 1)).toBe("escalator");
    expect(linkBarrier(4, undefined, undefined, 3)).toBeUndefined();
    expect(linkBarrier(4, undefined, undefined, 2)).toBe("elevator");
    expect(linkBarrier(4, undefined, undefined, 99)).toBe("unknown");
    expect(linkBarrier(1, 5, 1, 1)).toBe("step");
    expect(linkBarrier(1, 2, 7, 1)).toBe("steep");
    expect(linkBarrier(7, 1, 3, 1)).toBeUndefined();
    expect(linkBarrier(99, 1, 1, 1)).toBe("unknown");
  });

  it("reads Shift_JIS as well as UTF-8", () => {
    const sjis = new Uint8Array([0x90, 0x56, 0x8f, 0x68]); // 新宿
    expect(decodeCsv(sjis)).toBe("新宿");
    expect(decodeCsv(new TextEncoder().encode("新宿"))).toBe("新宿");
  });

  it("names unknown columns instead of returning an empty network", () => {
    expect(() => parseWalkNetwork("x", "id,y,x\n1,35,139", LINK_HEAD)).toThrow(/columns: id,y,x/);
  });

  it("parses opening hours and reversed one-way links", () => {
    const net = parseWalkNetwork("s", stationNodes, [LINK_HEAD, "L3,E1,C1,,7,4,3,3,1,1,3,0530,2400"].join("\n"));
    expect(net.links[0]).toMatchObject({ from: "C1", to: "E1", oneWay: true, meters: 0, hours: { start: "05:30", end: "24:00" } });
  });
});

describe("ほこナビ station networks", () => {
  it("finds no step-free route when only stairs reach the platform", () => {
    const st = analyseStation(["新宿"], parseWalkNetwork("s", stationNodes, stairsOnly));
    expect(st).toMatchObject({ platformFloor: -2, stepFreeToPlatform: false, stairs: 2, elevators: [] });
  });

  it("finds the elevator route from the street to the platform, with hours", () => {
    const st = analyseStation(["新宿"], parseWalkNetwork("s", stationNodes, withElevators));
    expect(st.stepFreeToPlatform).toBe(true);
    expect(st.elevators).toEqual([{ floors: [-1, 0], hours: { start: "05:30", end: "24:00" } }, { floors: [-2, -1], hours: undefined }]);
    const noisy = [withElevators, "L5,E1,C1,,7,4,1,3,1,1,3,0530,2400", "L6,C1,C1,,7,4,1,3,1,1,5,,"].join("\n");
    expect(analyseStation(["新宿"], parseWalkNetwork("s", stationNodes, noisy)).elevators).toEqual(st.elevators);
    expect(floorLabel(-2)).toBe("B2");
    expect(floorLabel(0)).toBe("地上");
    expect(floorLabel(1)).toBe("2F");
  });

  it("lists JR East elevators whose wheelchair column is 99, on 1F/2F floors, without making the station step-free", () => {
    // As in jrc_nwd_shibuya: every node is inside (in_out 3), floors count from 1, elevator and lev_diff are 99.
    const nodes = [NODE_HEAD, "A,35.6580,139.7010,1,3", "B,35.6581,139.7011,2,3", "C,35.6582,139.7012,3,3"].join("\n");
    const links = [LINK_HEAD, "J1,A,B,,7,4,1,99,99,99,99,,", "J2,B,C,,7,4,1,99,99,99,99,,", "J3,A,B,5.0,7,6,1,99,99,99,99,,"].join("\n");
    const st = analyseStation(["shibuya"], parseWalkNetwork("jrc_nwd_shibuya", nodes, links));
    expect(st.floorStyle).toBe("building");
    expect(st.elevators).toEqual([
      { floors: [1, 2], hours: undefined, unlisted: true },
      { floors: [2, 3], hours: undefined, unlisted: true },
    ]);
    expect(st.stepFreeToPlatform).toBe(false);
    expect(floorLabel(1, "building")).toBe("1F");
    expect(floorLabel(-1, "building")).toBe("B1");
    expect(analyseStation(["新宿"], parseWalkNetwork("s", stationNodes, withElevators)).floorStyle).toBe("ground0");
  });

  it("takes station names from dataset titles and file names", () => {
    expect(stationNamesOf("station_oedo_shinjuku 都営大江戸線 新宿駅")).toEqual(["新宿", "shinjuku"]);
    expect(stationNamesOf("nwd_oedo_shinjuku-nishiguchi_csv")).toEqual(["shinjuku-nishiguchi"]);
    expect(stationNamesOf("jrc_nwd_takanawagateway")).toEqual(["takanawagateway"]);
    expect(sameStationName("ShinjukuNishiguchi", "shinjuku-nishiguchi")).toBe(true);
    expect(sameStationName("新宿", "新宿西口")).toBe(false);
  });
});

describe("ほこナビ street networks", () => {
  const net = parseWalkNetwork("nwd_test", streetNodes, streetLinks);

  it("compares the shortest walk with the shortest step-free walk", () => {
    const w = streetWalk(net, { lat: 35.69, lon: 139.7 }, { lat: 35.694, lon: 139.704 })!;
    expect(w).toMatchObject({ network: "nwd_test", anyMeters: 350, stepFreeMeters: 680, elevators: 0 });
  });

  it("never reports a 0 m walk between two nearby stations that share snap nodes", () => {
    // Node A is the nearest node to both points (70 m apart): it belongs to the first only, so no walk is claimed.
    expect(streetWalk(net, { lat: 35.69, lon: 139.7 }, { lat: 35.69, lon: 139.70077 })).toBeUndefined();
    // 45 m short of N: the walk A → N (280 m) plus the straight step from N to the point.
    const w = streetWalk(net, { lat: 35.69, lon: 139.7 }, { lat: 35.69, lon: 139.7035 })!;
    expect(w.stepFreeMeters).toBeGreaterThanOrEqual(320);
    expect(w.stepFreeMeters).toBeLessThanOrEqual(330);
  });

  it("does not answer for points the network does not cover", () => {
    expect(streetWalk(net, { lat: 35.69, lon: 139.7 }, { lat: 35.75, lon: 139.8 })).toBeUndefined();
    expect(streetWalk(net, {}, { lat: 35.69, lon: 139.7 })).toBeUndefined();
  });
});

describe("ほこナビ in the built network", () => {
  const station = (id: string, operator: string, railway: string, ja: string, lat: number, lon: number): Station => ({
    id,
    operator,
    railway,
    title: { ja, en: id.slice(id.lastIndexOf(".") + 1) },
    lat,
    lon,
    connectingRailways: [],
    connectingStations: [],
  });
  const oedo = station("odpt.Station:Toei.Oedo.Shinjuku", "odpt.Operator:Toei", "odpt.Railway:Toei.Oedo", "新宿", 35.69, 139.7);
  const other = station("odpt.Station:Keio.Keio.Shinjuku", "odpt.Operator:Keio", "odpt.Railway:Keio.Keio", "新宿", 35.694, 139.704);
  const railway = (id: string, operator: string, s: string): Railway => ({ id, operator, title: { ja: id }, stationOrder: [{ index: 1, station: s }] });
  const base = {
    source: "odpt" as const,
    builtAt: "2026-11-29T00:00:00Z",
    operators: [],
    railways: [railway("odpt.Railway:Toei.Oedo", "odpt.Operator:Toei", oedo.id), railway("odpt.Railway:Keio.Keio", "odpt.Operator:Keio", other.id)],
    stations: [oedo, other],
  };
  const streets = [parseWalkNetwork("nwd_test", streetNodes, streetLinks)];
  const transfer = (n: ReturnType<typeof buildNetwork>) => n.graph.edges.find((e): e is TransferEdge => e.kind === "transfer" && e.from === oedo.id)!;

  it("adds the station's elevators and its step-free exit", () => {
    const hs = { ...analyseStation(["新宿", "shinjuku"], parseWalkNetwork("s", stationNodes, withElevators)), operator: "odpt.Operator:Toei" };
    const n = buildNetwork({ ...base, hokonaviStations: [hs] });
    const g = Object.values(n.facilities.stations)[0]!;
    expect(g.sources).toContain("ほこナビ");
    expect(g.stepFreeExit).toBe(true);
    expect(g.elevators.map((e) => e.place)).toEqual(["新宿 地上⇔B1 05:30–24:00", "新宿 B1⇔B2"]);
  });

  it("marks a street transfer step-free only when both stations' own exits are step-free too", () => {
    const onlyStreet = transfer(buildNetwork({ ...base, walkNetworks: streets }));
    expect(onlyStreet.stepFree).toBe("unknown");
    expect(onlyStreet.evidence).toEqual([{ kind: "link", place: "段差なしの道 約680 m", source: "ほこナビ" }]);
    expect(onlyStreet.minutes).toBe(12); // 680 m at 70 m/min + 2, more than the 6-minute default

    // The Oedo station's own network proves its exit; Keio publishes none, so only one side is confirmed.
    const hs = { ...analyseStation(["新宿"], parseWalkNetwork("s", stationNodes, withElevators)), operator: "odpt.Operator:Toei" };
    const oneSide = transfer(buildNetwork({ ...base, walkNetworks: streets, hokonaviStations: [hs] }));
    expect(oneSide).toMatchObject({ stepFree: "one-side", unconfirmed: [other.id], reason: "no-exit-data" });
    // A Toei station network belongs to the Oedo Line only: another Toei line's 新宿 does not get its exit.
    const shinjukuLine = station("odpt.Station:Toei.Shinjuku.Shinjuku", "odpt.Operator:Toei", "odpt.Railway:Toei.Shinjuku", "新宿", 35.6901, 139.7);
    const n = buildNetwork({ ...base, stations: [...base.stations, shinjukuLine], walkNetworks: streets, hokonaviStations: [hs] });
    expect(n.facilities.exits[oedo.id]?.stepFree).toBe(true);
    expect(n.facilities.exits[shinjukuLine.id]).toBeUndefined();
  });

  it("says the street has steps when no step-free walk exists", () => {
    const stairsStreet = [parseWalkNetwork("nwd_test", streetNodes, [LINK_HEAD, "S1,A,M,210.0,6,6,1,3,1,5,1,,", "S2,M,B,140.0,1,1,1,3,1,1,1,,"].join("\n"))];
    const t = transfer(buildNetwork({ ...base, walkNetworks: stairsStreet }));
    expect(t).toMatchObject({ stepFree: "unknown", evidence: [{ kind: "stairs", place: "地上の道は段差あり 約350 m", source: "ほこナビ" }] });
  });
});
