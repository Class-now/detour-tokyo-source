import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";
import { stationsData } from "../src/data";
import type { Meta } from "../src/meta";
import { findRoutes } from "../src/route";
import { fixtureNetwork, fixtureTrainInformation } from "../src/fixtures";
import { metaFrom } from "../src/meta";
import { LANGS, LANG_NAMES, TABLES, detectLang, t } from "../src/client/i18n";
import { Names, avoidLabels, linesList, pickName, routeVerdict, staffCard, staffCardText, stationOnLine, stopsLabel, tokyoTime, transfersLabel, unconfirmedStations } from "../src/client/format";

const env = {
  ASSETS: { fetch: async () => new Response("asset") } as unknown as Fetcher,
  CONTACT_EMAIL: "contact@example.com",
  DATA_MODE: "fixtures",
} as unknown as Env;

describe.skipIf(stationsData.source !== "fixtures")("GET /api/meta", () => {
  it("returns names, colours, source and the contact address", async () => {
    const res = await worker.fetch(new Request("https://x/api/meta"), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Meta;
    expect(body.source).toBe("sample");
    expect(body.contactEmail).toBe("contact@example.com");
    expect(body.railways.find((r) => r.id === "odpt.Railway:TokyoMetro.Marunouchi")).toMatchObject({ lineCode: "M", color: "#F62E36" });
    expect(body.stations["odpt.Station:TokyoMetro.Marunouchi.Otemachi"]).toMatchObject({ group: "Otemachi", code: "M18" });
    expect(body.stations.Otemachi?.name.ja).toBe("大手町");
  });
});

describe("client helpers", () => {
  const net = fixtureNetwork();
  const meta = metaFrom(net.stations, net.facilities, env);
  const names = new Names(meta);

  it("picks names in the user's language with fallbacks", () => {
    const m = { ja: "大手町", en: "Otemachi", ko: "오테마치", "zh-Hant": "大手町" };
    expect(pickName(m, "ko")).toBe("오테마치");
    expect(pickName(m, "th")).toBe("Otemachi");
    expect(pickName(m, "ja-easy")).toBe("大手町");
    expect(pickName({ ja: "銀座線" }, "es")).toBe("銀座線");
    expect(names.line("odpt.Railway:TokyoMetro.Marunouchi", "en")).toBe("Marunouchi Line");
    expect(names.station("odpt.Station:Unknown.Line.FooBar", "en")).toBe("Foo Bar");
  });

  it("formats Tokyo times and transfers", () => {
    expect(tokyoTime("2026-11-10T00:30:00Z")).toBe("09:30");
    expect(tokyoTime("nonsense")).toBeUndefined();
    expect(transfersLabel(0, "en")).toBe("No transfers");
    expect(transfersLabel(2, "ko")).toBe("환승 2회");
  });

  it("translates per language and detects the browser language", () => {
    expect(t("th", "staffTitle")).not.toBe(t("en", "staffTitle"));
    expect(t("es", "min", { n: 5 })).toBe("5 min");
    expect(detectLang(["zh-TW", "en"])).toBe("zh-Hant");
    expect(detectLang(["zh-CN"])).toBe("zh-Hans");
    expect(detectLang(["ja-JP"])).toBe("ja");
    expect(detectLang(["ja"])).toBe("ja");
    expect(detectLang(["fr-FR", "ja-JP", "en"])).toBe("ja");
    expect(detectLang(["de-DE", "es-ES"])).toBe("es");
    expect(detectLang(["de"])).toBe("en");
    for (const l of LANGS) expect(t(l, "navNow").length).toBeGreaterThan(0);
  });

  it("offers standard Japanese and keeps やさしい日本語 selectable", () => {
    expect(LANGS).toContain("ja");
    expect(LANGS).toContain("ja-easy");
    expect(LANG_NAMES.ja).toBe("日本語");
    expect(LANG_NAMES["ja-easy"]).toBe("やさしい日本語");
    expect(t("ja", "nowCtaButton")).toBe("段差なしの迂回ルートを探す →");
    expect(t("ja", "oneSideBadge", { station: "東武鉄道 東上線の池袋駅" })).toBe("道は段差なし・東武鉄道 東上線の池袋駅の出口は未確認");
    expect(t("ja", "staffAskExit", { station: "東武鉄道 東上線の池袋駅" })).toBe("東武鉄道 東上線の池袋駅の出口にエレベーターがあるか教えてください。");
  });

  it("writes standard Japanese without spaces next to digits or Latin letters, and without parenthetical notes", () => {
    for (const [k, v] of Object.entries(TABLES.ja)) {
      expect(v, k).not.toMatch(/[぀-ヿ一-鿿][ 　][0-9A-Za-z{]|[0-9A-Za-z}][ 　][぀-ヿ一-鿿]/);
      expect(v, k).not.toMatch(/[（(]/);
    }
  });

  it("has every interface string in every language (no English fallback)", () => {
    const keys = Object.keys(TABLES.en).sort();
    for (const k of ["oneSideBadge", "staffAskExit", "reasonNoStationData", "reasonNoBusStreet"]) expect(keys).toContain(k);
    for (const l of LANGS) {
      expect(Object.keys(TABLES[l]).sort(), l).toEqual(keys);
      for (const k of keys) expect(TABLES[l][k as keyof typeof TABLES.en].trim().length, `${l}.${k}`).toBeGreaterThan(0);
    }
  });

  it("keeps the English interface free of we/us/our (a one-person entry)", () => {
    for (const [k, v] of Object.entries(TABLES.en)) expect(v, k).not.toMatch(/\b(we|us|our)\b/i);
  });

  it("builds a bilingual staff card for a detour", () => {
    const result = findRoutes(
      { stations: net.stations, graph: net.graph, facilities: net.facilities },
      { from: "Ginza", to: "Korakuen", profile: "wheelchair", showAll: true, statuses: fixtureTrainInformation() },
    );
    const card = staffCard(
      { from: result.from, to: result.to, profile: "wheelchair", route: result.routes[0], disruptions: result.disruptions.filter((d) => d.state === "suspended") },
      names,
      "ko",
    );
    expect(card.user[0]).toBe("긴자에서 고라쿠엔까지 가고 싶습니다.");
    expect(card.ja[0]).toBe("銀座から後楽園まで行きたいです。");
    expect(card.ja).toContain("車いすを使っています。エレベーターで行けるルートを教えてください。");
    expect(card.ja).toContain("丸ノ内線は運転見合わせです。");
    expect(card.ja.filter((l) => l.startsWith("・")).length).toBe(result.routes[0]!.legs.length);
    expect(card.ja.join("")).not.toMatch(/[a-z]{3}/i);
    const text = staffCardText(card);
    expect(text.indexOf("銀座から")).toBeGreaterThan(text.indexOf("긴자에서"));
  });

  it("asks staff about each station whose exit is unconfirmed on a one-side transfer", () => {
    const result = findRoutes(
      { stations: net.stations, graph: net.graph, facilities: net.facilities },
      { from: "Ginza", to: "Korakuen", profile: "wheelchair", showAll: true, statuses: fixtureTrainInformation() },
    );
    const base = result.routes[0]!;
    const oneSide = { at: "Otemachi", from: "a", to: "b", minutes: 3, estimated: false, stepFree: "one-side", evidence: [], unconfirmed: ["Otemachi"], reason: "no-exit-data" };
    const route = { ...base, transfers: [...base.transfers, oneSide] } as unknown as typeof base;
    expect(unconfirmedStations(route.transfers)).toEqual(["Otemachi"]);
    const input = { from: result.from, to: result.to, profile: "wheelchair" as const, route, disruptions: [] };
    const card = staffCard(input, names, "en");
    expect(card.user).toContain("Please tell me whether the exit of Otemachi Station has an elevator.");
    expect(card.ja).toContain("大手町駅の出口にエレベーターがあるか教えてください。");
    // Standard Japanese: one block, not the same Japanese twice.
    const jaCard = staffCard(input, names, "ja");
    expect(jaCard.user).toEqual([]);
    expect(staffCardText(jaCard)).toBe(jaCard.ja.join("\n"));
  });

  it("says a route avoids only the disrupted section when it still rides that line", () => {
    const result = findRoutes(
      { stations: net.stations, graph: net.graph, facilities: net.facilities },
      { from: "Ginza", to: "Korakuen", profile: "wheelchair", showAll: true, statuses: fixtureTrainInformation() },
    );
    const ridesMarunouchi = result.routes.find((r) => r.legs.some((l) => l.kind === "ride" && l.railway === "odpt.Railway:TokyoMetro.Marunouchi"));
    expect(ridesMarunouchi).toBeDefined();
    expect(avoidLabels(ridesMarunouchi!, names, "en")).toEqual(["Avoids the disrupted section of Marunouchi Line"]);
    const fake = { ...ridesMarunouchi!, legs: [], avoids: ["odpt.Railway:TokyoMetro.Marunouchi"] };
    expect(avoidLabels(fake, names, "en")).toEqual(["Avoids Marunouchi Line"]);
    expect(stopsLabel(1, "en")).toBe("1 stop");
    expect(stopsLabel(3, "en")).toBe("3 stops");
  });

  it("names an unconfirmed station with its operator and line, so same-named stations are told apart", () => {
    const id = "odpt.Station:TokyoMetro.Marunouchi.Otemachi";
    const op = names.operator("odpt.Operator:TokyoMetro", "ja");
    expect(stationOnLine(id, names, "ja")).toBe(`${op} 丸ノ内線の大手町駅`);
    expect(stationOnLine(id, names, "en")).toBe(`Otemachi Station (${names.operator("odpt.Operator:TokyoMetro", "en")} Marunouchi Line)`);
    expect(stationOnLine("Otemachi", names, "ja")).toBe("大手町駅");
    const route = { legs: [], transfers: [{ at: "Otemachi", from: id, to: "x", minutes: 3, estimated: false, stepFree: "one-side", evidence: [], unconfirmed: [id] }] } as unknown as Parameters<typeof staffCard>[0]["route"];
    const card = staffCard({ from: "Ginza", to: "Korakuen", profile: "wheelchair", route, disruptions: [] }, names, "ja");
    expect(card.ja).toContain(`${op} 丸ノ内線の大手町駅の出口にエレベーターがあるか教えてください。`);
  });

  it("gives a through ride no step-free badge, and says what a step-free route covers", () => {
    expect(routeVerdict({ stepFree: "no-transfer", transfers: [] })).toBeNull();
    expect(routeVerdict({ stepFree: "step-free", transfers: [] } as never)).toBeNull();
    const tr = { at: "Otemachi", from: "a", to: "b", minutes: 3, estimated: false, stepFree: "step-free" as const, evidence: [] };
    expect(routeVerdict({ stepFree: "step-free", transfers: [tr] })).toEqual({ stepFree: "step-free", key: "routeStepFree" });
    expect(routeVerdict({ stepFree: "one-side", transfers: [{ ...tr, stepFree: "one-side" }] })).toEqual({ stepFree: "one-side" });
    expect(t("ja", "routeStepFree")).toBe("乗換えは段差なし");
    expect(t("ja", "stepFreeScope")).toBe("段差の判定は乗換えが対象です。乗る駅・降りる駅の出入口は含みません。");
    // The sample network: a through ride on the Marunouchi Line gets "no-transfer".
    const through = findRoutes({ stations: net.stations, graph: net.graph, facilities: net.facilities }, { from: "Ginza", to: "Otemachi", profile: "wheelchair" });
    const direct = through.routes.find((r) => r.transferCount === 0);
    if (direct) expect(routeVerdict(direct)).toBeNull();
  });

  it("splits the step-free count of the data-gaps intro into both ends and inside one station", () => {
    const text = t("ja", "gapsIntro", { evidenced: "518", stepFree: "80", bothEnds: "20", inStation: "60", pairs: "666" });
    expect(text).toContain("段差なしと確かめたのは80件で、両端の出入口まで確かめたものが20件、駅の中の経路で確かめたものが60件です。");
    expect(text).not.toContain("両端の出入口まで段差なしを確認できたのは80件");
    for (const l of LANGS) {
      const s = t(l, "gapsIntro", { evidenced: "518", stepFree: "80", bothEnds: "20", inStation: "60", pairs: "666" });
      for (const n of ["80", "20", "60"]) expect(s, l).toContain(n);
    }
  });

  it("lists at most three lines in the invitation, then how many more", () => {
    expect(linesList(["副都心線", "有楽町線"], "ja")).toBe("副都心線・有楽町線");
    expect(linesList(["A", "B", "C", "D", "E"], "en")).toBe("A, B, C and 2 more lines");
    expect(t("ja", "nowCtaSuspended", { lines: "東上線" })).toBe("東上線が運転を見合わせています。段差なしで乗り換えられる迂回ルートを探せます。");
    expect(t("ja", "nowCtaNone")).toContain("いま運転を見合わせている路線はありません");
  });
});
