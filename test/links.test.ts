import { describe, expect, it } from "vitest";
import { buildNetwork } from "../src/network";
import { buildGaps, densityOf, LINKS_LINES, parseLinksCsv, weightOf } from "../src/links";
import { orderByCount, orderByWeight } from "../src/gaps";
import type { Railway, Station } from "../src/odpt-parse";

// The rows of fixtures/links/02_tetsudou_unyuseiseki2.csv (Project LINKS, FY2021–2022), with its BOM and CRLF.
const csv = String.fromCharCode(0xfeff) + [
  "YEAR,CORPORATION_NAME,JURISDICTION,CATEGORY,TOTAL_DAY_KILOMETER_PASSENGER,TOTAL_DAY_KILOMETER_CARGO,PASSENGER_KILOMETER_COMMUTER_PASS_WORKING,PASSENGER_KILOMETER_COMMUTER_PASS_STUDENT,PASSENGER_KILOMETER_NON_COMMUTER_PASS,PASSENGER_KILOMETER_TOTAL,TRANSPORTED_TONNAGE_KILOMETER_CONTAINER,TRANSPORTED_TONNAGE_KILOMETER_CARLOAD_SERVICE,TRANSPORTED_TONNAGE_KILOMETER_TOTAL,AVERAGE_PASSAGE_AMOUNT_PASSENGER,AVERAGE_PASSAGE_AMOUNT_CARGO,AVERAGE_TRANSPORTED_KILOMETER_PASSENGER,AVERAGE_TRANSPORTED_KILOMETER_CARGO",
  "2021,東武鉄道_東上本線,関東運輸局,大手,27375,0,1941701,731715,1178217,3851633,0,0,0,140699,0,13.1,0.0",
  "2021,西武鉄道_池袋線,関東運輸局,大手,30879,584,1746756,425729,1200327,3372812,0,0,0,109227,0,11.2,0.0",
  "2021,京王電鉄_京王線,関東運輸局,大手,26280,0,2433641,641240,1865835,4940716,0,0,0,188003,0,12.5,0.0",
  "2021,東京急行電鉄_東横線,関東運輸局,大手,8833,0,1442730,369735,1336765,3149230,0,0,0,356530,0,9.3,0.0",
  "2021,東京地下鉄,関東運輸局,大手,71175,0,8369751,1158234,6073076,15601061,0,0,0,219193,0,8.2,0.0",
  "2021,東京地下鉄_銀座線,関東運輸局,大手,5183,0,423662,22623,451473,897758,0,0,0,173212,0,3.5,0.0",
  "2021,東京地下鉄_丸ノ内線,関東運輸局,大手,10001,0,912882,105517,748288,1766687,0,0,0,176651,0,5.0,0.0",
  "2021,東京地下鉄_副都心線,関東運輸局,大手,4344,0,461328,111211,373125,945664,0,0,0,217719,0,6.0,0.0",
  "2021,東京都_都営浅草線,関東運輸局,公営,6679,0,565074,51930,399640,1016644,0,0,0,152215,0,5.3,0.0",
  "2021,東京都_都営大江戸線,関東運輸局,公営,14856,0,811008,90102,544357,1445467,0,0,0,97299,0,5.9,0.0",
  "2021,東日本旅客鉄道,JR,JR,2665486,0,45372389,10807004,35071212,91250605,0,0,0,34234,0,19.0,0.0",
  "2022,東武鉄道_東上本線,関東運輸局,大手,27375,0,1998263,855825,1407585,4261673,0,0,0,155678,0,13.3,0.0",
  "2022,西武鉄道_池袋線,関東運輸局,大手,30879,584,1828137,507402,1431793,3767332,0,0,0,122003,0,11.3,0.0",
  "2022,京王電鉄_京王線,関東運輸局,大手,26280,0,2488414,807725,2193362,5489501,0,0,0,208885,0,12.6,0.0",
  "2022,東京急行電鉄_東横線,関東運輸局,大手,8833,0,1485994,459864,1592719,3538577,0,0,0,400609,0,9.5,0.0",
  "2022,東京地下鉄,関東運輸局,大手,71175,0,8865138,1472940,7334606,17672684,0,0,0,248299,0,8.1,0.0",
  "2022,東京地下鉄_銀座線,関東運輸局,大手,5183,0,453602,27061,590562,1071225,0,0,0,206680,0,3.6,0.0",
  "2022,東京地下鉄_丸ノ内線,関東運輸局,大手,10001,0,967912,131632,913913,2013457,0,0,0,201326,0,5.0,0.0",
  "2022,東京地下鉄_副都心線,関東運輸局,大手,4344,0,488004,138030,440020,1066054,0,0,0,245437,0,6.0,0.0",
  "2022,東京都_都営浅草線,関東運輸局,公営,6679,0,587529,62184,503008,1152721,0,0,0,172589,0,5.3,0.0",
  "2022,東京都_都営大江戸線,関東運輸局,公営,14856,0,840158,106205,643286,1589649,0,0,0,107007,0,5.8,0.0",
  "2022,東日本旅客鉄道,JR,JR,2665303,0,46429024,12598459,48450406,107477889,0,0,0,40325,0,20.2,0.0"
].join(String.fromCharCode(13, 10));

describe("Project LINKS transport density", () => {
  const links = parseLinksCsv(csv);

  it("reads the latest year's density per line", () => {
    expect(links.year).toBe(2022);
    expect(links.byLine.get("東武鉄道_東上本線")).toBe(155678);
    expect(links.byLine.get("京王電鉄_京王線")).toBe(208885);
    expect(links.byLine.get("東京急行電鉄_東横線")).toBe(400609);
    expect(links.byLine.get("東京都_都営大江戸線")).toBe(107007);
  });

  it("maps railway ids to LINKS lines; JR East has no per-line value", () => {
    expect(densityOf("odpt.Railway:Tobu.Tojo", links)).toBe(155678);
    expect(densityOf("odpt.Railway:TokyoMetro.MarunouchiBranch", links)).toBe(densityOf("odpt.Railway:TokyoMetro.Marunouchi", links));
    expect(densityOf("odpt.Railway:JR-East.Yamanote", links)).toBeNull();
    expect(densityOf("odpt.Railway:Unknown.Line", links)).toBeNull();
    expect(densityOf("odpt.Railway:Tobu.Tojo", undefined)).toBeNull();
    expect(Object.keys(LINKS_LINES).some((id) => id.startsWith("odpt.Railway:JR-East"))).toBe(false);
  });

  it("weights a transfer by the smaller density, or the only one known", () => {
    expect(weightOf(155678, 107007)).toBe(107007);
    expect(weightOf(null, 245437)).toBe(245437);
    expect(weightOf(155678, null)).toBe(155678);
    expect(weightOf(null, null)).toBeUndefined();
  });

  it("rejects a file without the density column", () => {
    expect(() => parseLinksCsv("YEAR,CORPORATION_NAME\n2022,x\n")).toThrow(/AVERAGE_PASSAGE_AMOUNT_PASSENGER/);
  });
});

describe("data gaps", () => {
  const station = (id: string, operator: string, railway: string, ja: string, lat: number, lon: number): Station => ({
    id,
    operator,
    railway,
    title: { ja, en: ja },
    lat,
    lon,
    connectingRailways: [],
    connectingStations: [],
  });
  const railway = (id: string, operator: string, stations: string[]): Railway => ({
    id,
    operator,
    title: { ja: id },
    stationOrder: stations.map((s, i) => ({ index: i + 1, station: s })),
  });
  // Ikebukuro: Tojo + Fukutoshin + JR (three lines); Wako: Tojo only; Shinjuku: Oedo + Keio.
  const stations = [
    station("odpt.Station:Tobu.Tojo.Ikebukuro", "odpt.Operator:Tobu", "odpt.Railway:Tobu.Tojo", "池袋", 35.729, 139.711),
    station("odpt.Station:TokyoMetro.Fukutoshin.Ikebukuro", "odpt.Operator:TokyoMetro", "odpt.Railway:TokyoMetro.Fukutoshin", "池袋", 35.7291, 139.7111),
    station("odpt.Station:JR-East.Yamanote.Ikebukuro", "odpt.Operator:JR-East", "odpt.Railway:JR-East.Yamanote", "池袋", 35.7292, 139.7109),
    station("odpt.Station:Toei.Oedo.Shinjuku", "odpt.Operator:Toei", "odpt.Railway:Toei.Oedo", "新宿", 35.69, 139.7),
    station("odpt.Station:Keio.Keio.Shinjuku", "odpt.Operator:Keio", "odpt.Railway:Keio.Keio", "新宿", 35.694, 139.704),
  ];
  // A second, lone station per line gives each line a ride edge (gaps only count lines the app routes on).
  const ends = stations.map((st, i) => station(`${st.id}End`, st.operator, st.railway, `終点${i}`, 35.5 + i * 0.01, 139.6));
  const network = buildNetwork({
    source: "odpt",
    builtAt: "2026-12-10T00:00:00Z",
    operators: [
      { id: "odpt.Operator:Tobu", title: { ja: "東武鉄道" } },
      { id: "odpt.Operator:TamaMonorail", title: { ja: "多摩モノレール" } },
    ],
    railways: [
      railway("odpt.Railway:Tobu.Tojo", "odpt.Operator:Tobu", [stations[0]!.id, ends[0]!.id]),
      railway("odpt.Railway:TokyoMetro.Fukutoshin", "odpt.Operator:TokyoMetro", [stations[1]!.id, ends[1]!.id]),
      railway("odpt.Railway:JR-East.Yamanote", "odpt.Operator:JR-East", [stations[2]!.id, ends[2]!.id]),
      railway("odpt.Railway:Toei.Oedo", "odpt.Operator:Toei", [stations[3]!.id, ends[3]!.id]),
      railway("odpt.Railway:Keio.Keio", "odpt.Operator:Keio", [stations[4]!.id, ends[4]!.id]),
    ],
    stations: [...stations, ...ends],
  });

  it("keeps only operators with a railway in the network", () => {
    expect(network.stations.operators.map((o) => o.id)).toEqual(["odpt.Operator:Tobu"]);
  });

  it("lists unknown transfers once per station and line pair, with a reason", () => {
    const gaps = buildGaps({ stations: network.stations, graph: network.graph, reasons: network.gapReasons, links: parseLinksCsv(csv) });
    expect(gaps.counts.unknown).toBe(8); // 3 pairs at Ikebukuro + 1 at Shinjuku, both directions
    expect(gaps.counts.unknownPairs).toBe(4);
    expect(gaps.items.every((g) => g.edges === 2)).toBe(true);
    const shinjuku = gaps.items.find((g) => g.railways.includes("odpt.Railway:Toei.Oedo"))!;
    expect(shinjuku.reason).toBe("no-street-network"); // about 570 m apart, no street network given
    const tojoFukutoshin = gaps.items.find((g) => g.railways.includes("odpt.Railway:Tobu.Tojo") && g.railways.includes("odpt.Railway:TokyoMetro.Fukutoshin"))!;
    expect(tojoFukutoshin.reason).toBe("no-station-data");
    expect(tojoFukutoshin.weight).toBe(155678);
    expect(tojoFukutoshin.groupGaps).toBe(3);
  });

  it("orders by LINKS weight, and LINKS changes the order against the count-only order", () => {
    const gaps = buildGaps({ stations: network.stations, graph: network.graph, reasons: network.gapReasons, links: parseLinksCsv(csv) });
    const ids = (list: typeof gaps.items) => list.map((g) => g.railways.join("+"));
    const weighted = orderByWeight(gaps.items);
    // JR-Fukutoshin takes Fukutoshin's 245,437 and moves to the top; count-only puts JR-Tojo first (alphabetical tie).
    expect(weighted[0]!.railways).toEqual(["odpt.Railway:JR-East.Yamanote", "odpt.Railway:TokyoMetro.Fukutoshin"]);
    expect(orderByCount(gaps.items)[0]!.railways).toEqual(["odpt.Railway:JR-East.Yamanote", "odpt.Railway:Tobu.Tojo"]);
    // JR East has no per-line value, so the Yamanote pairs take the other line's value and are marked one-sided.
    const jr = weighted.find((g) => g.railways.includes("odpt.Railway:JR-East.Yamanote") && g.railways.includes("odpt.Railway:Tobu.Tojo"))!;
    expect(jr.densities).toContain(null);
    expect(jr.weight).toBe(155678);
    expect(ids(weighted)).not.toEqual(ids(orderByCount(gaps.items)));
    // Shinjuku has one gap, so it is last without LINKS; with LINKS its weight is min(107,007, 208,885).
    expect(weighted.find((g) => g.group === shinjukuGroup(gaps.items))!.weight).toBe(107007);
    expect(orderByCount(gaps.items).at(-1)!.group).toBe(shinjukuGroup(gaps.items));
  });

  it("skips platforms of lines the app does not route on (no ride edge)", () => {
    const shinkansen = station("odpt.Station:JR-East.TohokuShinkansen.Ikebukuro", "odpt.Operator:JR-East", "odpt.Railway:JR-East.TohokuShinkansen", "池袋", 35.7291, 139.711);
    const withPlatform = buildNetwork({
      source: "odpt",
      builtAt: "2026-12-10T00:00:00Z",
      operators: [],
      railways: network.stations.railways.map((r) => ({ id: r.id, operator: r.operator, title: r.name, stationOrder: r.stations.map((st, i) => ({ index: i + 1, station: st })) })),
      stations: [...stations, ...ends, shinkansen],
    });
    const gaps = buildGaps({ stations: withPlatform.stations, graph: withPlatform.graph, reasons: withPlatform.gapReasons });
    expect(gaps.counts.unknownPairs).toBe(4);
    expect(gaps.items.some((g) => g.railways.includes(shinkansen.railway))).toBe(false);
  });

  it("still lists the gaps, without weights, when LINKS could not be fetched", () => {
    const gaps = buildGaps({ stations: network.stations, graph: network.graph, reasons: network.gapReasons, linksError: "network error" });
    expect(gaps.links).toMatchObject({ used: false, matched: 0, error: "network error" });
    expect(gaps.counts.unknownPairs).toBe(4);
    expect(gaps.items.every((g) => g.weight === undefined)).toBe(true);
  });

  function shinjukuGroup(items: { group: string; railways: string[] }[]): string {
    return items.find((g) => g.railways.includes("odpt.Railway:Toei.Oedo"))!.group;
  }
});
