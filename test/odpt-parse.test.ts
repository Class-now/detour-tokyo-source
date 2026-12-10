import { describe, expect, it } from "vitest";
import {
  classifyState,
  parseDelayMinutes,
  parseOperators,
  parseRailways,
  parseStationFacilities,
  parseStations,
  parseStationTimetables,
  parseTrainInformation,
  parseTrainTimetables,
} from "../src/odpt-parse";
import { fixtureRaw } from "../src/fixtures";

describe("ODPT parsers on the fixtures", () => {
  it("parse operators", () => {
    const ops = parseOperators(fixtureRaw.operators);
    expect(ops.map((o) => o.id)).toEqual(["odpt.Operator:TokyoMetro", "odpt.Operator:Toei"]);
    expect(ops[0]!.title.en).toBe("Tokyo Metro");
  });

  it("parse railways with station order sorted by index", () => {
    const rws = parseRailways(fixtureRaw.railways);
    expect(rws).toHaveLength(8);
    const m = rws.find((r) => r.id === "odpt.Railway:TokyoMetro.Marunouchi")!;
    expect(m).toMatchObject({ operator: "odpt.Operator:TokyoMetro", lineCode: "M", color: "#F62E36" });
    expect(m.title).toEqual({ ja: "丸ノ内線", en: "Marunouchi Line" });
    expect(m.stationOrder[0]!.station).toBe("odpt.Station:TokyoMetro.Marunouchi.Shinjuku");
    expect(m.stationOrder.map((o) => o.index)).toEqual([...m.stationOrder.map((o) => o.index)].sort((a, b) => a - b));
  });

  it("parse stations with multilingual titles, code and coordinates", () => {
    const sts = parseStations(fixtureRaw.stations);
    expect(sts).toHaveLength(90);
    const otemachi = sts.find((s) => s.id === "odpt.Station:TokyoMetro.Marunouchi.Otemachi")!;
    expect(otemachi.code).toBe("M18");
    expect(otemachi.title).toMatchObject({ ja: "大手町", en: "Otemachi", "ja-Hrkt": "おおてまち", ko: "오테마치" });
    expect(otemachi.lat).toBeCloseTo(35.686, 2);
    expect(otemachi.connectingRailways.length).toBeGreaterThan(0);
  });

  it("parse legacy station facilities and platform transfers", () => {
    const fs = parseStationFacilities(fixtureRaw.facilities);
    const otemachi = fs.find((f) => f.id === "odpt.StationFacility:TokyoMetro.Otemachi")!;
    const outside = otemachi.facilities.find((f) => f.place === "C13b出入口付近")!;
    expect(outside).toMatchObject({ kind: "elevator", inside: false, hours: { start: "05:00", end: "24:00" } });
    expect(outside.availableTo).toContain("spac:Wheelchair");
    expect(otemachi.transfers[0]).toMatchObject({ fromRailway: "odpt.Railway:TokyoMetro.Marunouchi", toRailway: "odpt.Railway:TokyoMetro.Chiyoda", minutes: 6 });
    const kudanshita = fs.find((f) => f.id === "odpt.StationFacility:TokyoMetro.Kudanshita")!;
    expect(kudanshita.facilities[0]!.kind).toBe("stairs");
  });

  it("parse station timetables", () => {
    const [tt] = parseStationTimetables(fixtureRaw.stationTimetables);
    expect(tt).toMatchObject({ station: "odpt.Station:TokyoMetro.Marunouchi.Otemachi", calendar: "odpt.Calendar:Weekday" });
    expect(tt!.departures[0]).toMatchObject({ departure: "08:00", destinations: ["odpt.Station:TokyoMetro.Marunouchi.Ogikubo"] });
  });

  it("parse train information: Metro suspension with resume estimate", () => {
    const items = parseTrainInformation(fixtureRaw.trainInformation);
    expect(items).toHaveLength(8);
    const m = items.find((t) => t.railway === "odpt.Railway:TokyoMetro.Marunouchi")!;
    expect(m).toMatchObject({
      state: "suspended",
      stationFrom: "odpt.Station:TokyoMetro.Marunouchi.Ginza",
      stationTo: "odpt.Station:TokyoMetro.Marunouchi.Ochanomizu",
      resumeEstimate: "2026-11-10T09:30:00+09:00",
      validUntil: "2026-11-10T08:20:00+09:00",
    });
    expect(m.cause?.en).toBe("Vehicle malfunction");
    expect(m.transferRailways).toContain("odpt.Railway:Toei.Mita");
  });

  it("parse train information: Toei delay from Japanese-only text with full-width digits", () => {
    const items = parseTrainInformation(fixtureRaw.trainInformation);
    const mita = items.find((t) => t.railway === "odpt.Railway:Toei.Mita")!;
    expect(mita.state).toBe("delayed");
    expect(mita.delayMinutes).toBe(15);
    expect(mita.statusLabel).toBeUndefined();
    // "現在、１５分以上の遅延はありません。" is Toei's normal-service wording.
    expect(items.find((t) => t.railway === "odpt.Railway:Toei.Oedo")!.state).toBe("normal");
    expect(items.filter((t) => t.state === "normal")).toHaveLength(6);
  });

  it("drop malformed records instead of throwing", () => {
    expect(parseTrainInformation({ not: "an array" })).toEqual([]);
    expect(parseTrainInformation([null, 3, { "@type": "odpt:TrainInformation" }])).toEqual([]);
    expect(parseStations([{ "@type": "odpt:Railway", "owl:sameAs": "x" }])).toEqual([]);
  });
});

describe("status classification", () => {
  it("covers labels and texts", () => {
    expect(classifyState({ ja: "運転見合わせ" }, { ja: "…" })).toBe("suspended");
    expect(classifyState(undefined, { ja: "強風の影響で運休しています。" })).toBe("suspended");
    expect(classifyState({ ja: "遅延" }, { ja: "一部列車に遅れが出ています。" })).toBe("delayed");
    expect(classifyState(undefined, { en: "Trains are operating normally." })).toBe("normal");
    expect(classifyState(undefined, { ja: "お知らせ" })).toBe("unknown");
  });

  it("keeps a running line in the routing", () => {
    expect(classifyState({ ja: "直通運転中止" }, { ja: "東西線は、JR中央線・総武線との直通運転を中止しています。" })).toBe("delayed");
    expect(classifyState({ ja: "ダイヤ乱れ" }, { ja: "運転を見合わせていましたが、8時40分頃に運転を再開し、ダイヤが乱れています。" })).toBe("delayed");
    expect(classifyState(undefined, { ja: "一部の列車に遅れと運休が発生しています。" })).toBe("delayed");
    expect(classifyState(undefined, { en: "Through service to the Chuo Line is suspended." })).toBe("delayed");
    expect(classifyState({ ja: "運転見合わせ" }, { ja: "人身事故の影響で、運転を見合わせています。運転再開は9時頃の見込みです。" })).toBe("suspended");
    expect(classifyState(undefined, { ja: "直通運転を中止しています。また、中野〜高田馬場駅間で運転を見合わせています。" })).toBe("suspended");
    expect(classifyState(undefined, { ja: "一部区間で運転を見合わせています。" })).toBe("suspended");
  });

  it("reads the largest delay", () => {
    expect(parseDelayMinutes({ ja: "最大１５分程度の遅れ、一部で５分の遅れ" })).toBe(15);
    expect(parseDelayMinutes({ en: "Delays of up to 20 min." })).toBe(20);
    expect(parseDelayMinutes({ ja: "遅れが出ています" })).toBeUndefined();
  });
});

describe("train timetables", () => {
  it("roll over midnight", () => {
    const [run] = parseTrainTimetables([
      {
        "@type": "odpt:TrainTimetable",
        "odpt:railway": "odpt.Railway:Toei.Oedo",
        "odpt:trainTimetableObject": [
          { "odpt:departureTime": "23:58", "odpt:departureStation": "a" },
          { "odpt:departureTime": "00:01", "odpt:departureStation": "b" },
          { "odpt:arrivalTime": "00:03", "odpt:arrivalStation": "c" },
        ],
      },
    ]);
    expect(run!.stops.map((s) => s.minutes)).toEqual([1438, 1441, 1443]);
  });
});
