import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";
import { stationsData } from "../src/data";
import type { Meta } from "../src/meta";
import { findRoutes } from "../src/route";
import { fixtureNetwork, fixtureTrainInformation } from "../src/fixtures";
import { metaFrom } from "../src/meta";
import { LANGS, TABLES, detectLang, t } from "../src/client/i18n";
import { Names, avoidLabels, pickName, staffCard, staffCardText, stopsLabel, tokyoTime, transfersLabel } from "../src/client/format";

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
    expect(detectLang(["ja-JP"])).toBe("ja-easy");
    expect(detectLang(["de-DE", "es-ES"])).toBe("es");
    expect(detectLang(["de"])).toBe("en");
    for (const l of LANGS) expect(t(l, "navNow").length).toBeGreaterThan(0);
  });

  it("has every interface string in every language (no English fallback)", () => {
    const keys = Object.keys(TABLES.en).sort();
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
});
