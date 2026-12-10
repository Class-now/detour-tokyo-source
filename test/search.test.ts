import { describe, expect, it } from "vitest";
import { fixtureNetwork } from "../src/fixtures";
import { buildIndex, kanaToRomaji, normalise, searchStations } from "../src/search";

const index = buildIndex(fixtureNetwork().stations.stations);
const top = (q: string) => searchStations(index, q)[0];

describe("station search", () => {
  it.each(["otemachi", "Otemachi", "Ōtemachi", "OHTEMACHI", "大手町", "おおてまち", "オオテマチ", "오테마치", "M18", "m-18", "Ｍ１８"])(
    "finds Otemachi for %s",
    (q) => {
      const hit = top(q);
      expect(hit?.group).toBe("Otemachi");
      expect(hit?.score).toBeGreaterThanOrEqual(90);
    },
  );

  it("finds kana queries when the data has only Japanese and English titles (Toei)", () => {
    const st = (id: string, ja: string, en: string) => ({ id, railway: "R", operator: "Op", name: { ja, en }, group: id });
    const plain = buildIndex([
      st("Otemachi", "大手町", "Otemachi"),
      st("Shimbashi", "新橋", "Shimbashi"),
      st("Hatchobori", "八丁堀", "Hatchobori"),
      st("Jimbocho", "神保町", "Jimbocho"),
      st("ShinjukuNishiguchi", "新宿西口", "Shinjuku-nishiguchi"),
      st("Ryogoku", "両国", "Ryogoku"),
    ]);
    const first = (q: string) => searchStations(plain, q)[0];
    expect(first("おおてまち")).toMatchObject({ group: "Otemachi", score: 90 });
    expect(first("シンバシ")?.group).toBe("Shimbashi");
    expect(first("はっちょうぼり")?.group).toBe("Hatchobori");
    expect(first("じんぼうちょう")?.group).toBe("Jimbocho");
    expect(first("しんじゅくにし")?.group).toBe("ShinjukuNishiguchi");
    expect(first("りょうごく")?.group).toBe("Ryogoku");
    expect(kanaToRomaji("大手町")).toBeUndefined();
  });

  it("groups the Metro and Toei stations of one interchange", () => {
    const ids = top("otemachi")!.stations.map((s) => s.id);
    expect(ids).toContain("odpt.Station:TokyoMetro.Marunouchi.Otemachi");
    expect(ids).toContain("odpt.Station:Toei.Mita.Otemachi");
  });

  it("matches Toei codes with a hyphen, simplified Chinese and bracketed names", () => {
    const e = index.members.get("Shinjuku")!.find((s) => s.railway === "odpt.Railway:Toei.Oedo")!;
    expect(top(e.code!)?.group).toBe("Shinjuku");
    expect(top("东京")?.group).toBe("Tokyo");
    expect(top("原宿")?.name.ja).toBe("明治神宮前〈原宿〉");
    expect(top("harajuku")?.name.ja).toBe("明治神宮前〈原宿〉");
  });

  it("ranks exact matches above prefixes, deterministically", () => {
    const results = searchStations(index, "shinjuku");
    expect(results[0]!.group).toBe("Shinjuku");
    expect(results.map((r) => r.group)).toEqual(expect.arrayContaining(["ShinjukuSanchome", "ShinjukuGyoemmae"]));
    expect(searchStations(index, "shinjuku")).toEqual(results);
  });

  it("handles ヶ/ケ and empty queries", () => {
    expect(top("霞ヶ関")?.group).toBe("Kasumigaseki");
    expect(searchStations(index, "  ")).toEqual([]);
    expect(searchStations(index, "zzzz")).toEqual([]);
  });

  it("normalises romaji long vowels and macrons the same way", () => {
    expect(normalise("Tōkyō")).toBe(normalise("Toukyou"));
    expect(normalise("Kōrakuen")).toBe("korakuen");
  });
});
