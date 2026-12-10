// Multilingual station search over data/stations.json: romaji with or without macrons,
// kana, kanji, Chinese and Korean titles from ODPT, and station codes such as "M18" or "E-21".

import type { Multi } from "./odpt-parse";
import type { StationRecord } from "./network";

export interface StationMatch {
  group: string;
  name: Multi;
  stations: { id: string; railway: string; code?: string }[];
  score: number;
}

/**
 * Name of an interchange group: the distinct member names joined ("春日・後楽園", "Kasuga / Korakuen"), so a
 * user who typed 後楽園 sees 後楽園 in the list, the trip title and the staff card.
 */
export function groupName(members: { name: Multi }[]): Multi {
  const out: Multi = {};
  const langs = new Set(members.flatMap((m) => Object.keys(m.name)));
  for (const lang of langs) {
    const names = [...new Set(members.map((m) => m.name[lang]).filter((n): n is string => !!n))].slice(0, 3);
    if (names.length > 0) out[lang] = names.join(lang === "ja" || lang.startsWith("zh") ? "・" : " / ");
  }
  return out;
}

interface IndexEntry {
  group: string;
  keys: string[];
  codes: string[];
}

export interface StationIndex {
  entries: IndexEntry[];
  members: Map<string, StationRecord[]>;
}

/** Katakana to hiragana. */
function toHiragana(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/**
 * Normalises a name or query: NFKC (full-width to ASCII), lower case, macrons and accents removed,
 * katakana to hiragana, ヶ/ケ unified, punctuation and spaces dropped, and long Latin vowels folded
 * so "Ōtemachi", "Ohtemachi", "Ootemachi" and "otemachi" all become "otemachi".
 */
export function normalise(text: string): string {
  let s = text.normalize("NFKC").toLowerCase();
  s = s.normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");
  s = toHiragana(s).replace(/[ヶヵ]/g, "け").replace(/[ゖ]/g, "け");
  s = s.replace(/[\s\-‐‑–—_・･.,'"’()（）〈〉<>[\]【】「」/]/g, "");
  s = s.replace(/([aeiou])h(?![aeiou])/g, "$1").replace(/oo|ou/g, "o").replace(/uu/g, "u");
  return s;
}

const KANA: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko", が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so", ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to", だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho", ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo", や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro", わ: "wa", を: "o", ん: "n",
};
const SMALL_Y: Record<string, string> = { ゃ: "a", ゅ: "u", ょ: "o" };

/**
 * Hepburn romaji for a query written only in kana, else undefined. Some operators (Toei) publish
 * station titles in Japanese and English only, so a kana query is matched through the English name.
 */
export function kanaToRomaji(text: string): string | undefined {
  const s = toHiragana(text.normalize("NFKC")).replace(/[\sー・]/g, "");
  if (!s || !/^[ぁ-ゖ]+$/.test(s)) return undefined;
  let out = "";
  let double = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "っ") {
      double = true;
      continue;
    }
    let r = KANA[c];
    if (r === undefined) return undefined;
    const y = SMALL_Y[s[i + 1] ?? ""];
    if (y) {
      // きゃ → kya, しゃ → sha, ちゅ → chu, じょ → jo
      r = /^(?:sh|ch|j)i$/.test(r) ? r.slice(0, -1) + y : r.slice(0, -1) + "y" + y;
      i++;
    }
    if (double) r = (r.startsWith("ch") ? "t" : r[0]!) + r;
    double = false;
    out += r;
  }
  // Station names write ん as m before b, m and p (Shimbashi, Nihombashi).
  return out.replace(/n(?=[bmp])/g, "m");
}

function codeKey(code: string): string {
  return code.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function buildIndex(stations: StationRecord[]): StationIndex {
  const members = new Map<string, StationRecord[]>();
  for (const s of stations) members.set(s.group, [...(members.get(s.group) ?? []), s]);
  const entries: IndexEntry[] = [];
  for (const [group, list] of [...members.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const keys = new Set<string>();
    for (const s of list) {
      for (const value of Object.values(s.name)) {
        keys.add(normalise(value));
        // "明治神宮前〈原宿〉" is also found as "原宿".
        const bracket = /[〈<(（]([^〉>)）]+)[〉>)）]/.exec(value);
        if (bracket) keys.add(normalise(bracket[1]!));
      }
    }
    keys.delete("");
    entries.push({ group, keys: [...keys], codes: list.flatMap((s) => (s.code ? [codeKey(s.code)] : [])) });
  }
  return { entries, members };
}

/** Best matches first: exact name or code, then prefix, then substring. Ties sort by group id. */
export function searchStations(index: StationIndex, query: string, limit = 10): StationMatch[] {
  const q = normalise(query);
  const qc = codeKey(query);
  if (!q && !qc) return [];
  const romaji = kanaToRomaji(query);
  const queries = romaji ? [q, normalise(romaji)] : [q];
  const scored: { entry: IndexEntry; score: number }[] = [];
  for (const entry of index.entries) {
    let score = 0;
    if (qc && /\d/.test(qc) && entry.codes.includes(qc)) score = 100;
    for (const k of entry.keys) {
      for (const want of queries) {
        if (k === want) score = Math.max(score, 90);
        else if (want.length > 0 && k.startsWith(want)) score = Math.max(score, 70 - Math.min(20, k.length - want.length));
        else if (want.length > 1 && k.includes(want)) score = Math.max(score, 40);
      }
    }
    if (score > 0) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score || a.entry.group.localeCompare(b.entry.group));
  return scored.slice(0, limit).map(({ entry, score }) => {
    const list = index.members.get(entry.group)!;
    return {
      group: entry.group,
      name: groupName(list),
      stations: list.map((s) => ({ id: s.id, railway: s.railway, code: s.code })),
      score,
    };
  });
}
