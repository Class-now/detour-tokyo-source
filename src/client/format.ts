// Pure helpers for the page: names in the user's language, times in Tokyo, and the bilingual
// "show to staff" card. No DOM here so vitest can cover it.

import type { Meta } from "../meta";
import type { Multi } from "../odpt-parse";
import type { Disruption, Leg, Profile, Route } from "../route";
import type { StepFree } from "../network";
import { JA_STAFF, fill, t, type Key, type Lang } from "./i18n";

const NAME_KEYS: Record<Lang, string[]> = {
  en: ["en"],
  ja: ["ja"],
  "zh-Hans": ["zh-Hans", "en"],
  "zh-Hant": ["zh-Hant", "en"],
  ko: ["ko", "en"],
  vi: ["en"],
  th: ["en"],
  es: ["en"],
  "ja-easy": ["ja"],
};

/** A name in the user's language, falling back to English, then Japanese. */
export function pickName(m: Multi | undefined, lang: Lang): string {
  if (!m) return "";
  for (const k of [...NAME_KEYS[lang], "en", "ja"]) if (m[k]) return m[k];
  return Object.values(m)[0] ?? "";
}

export function jaName(m: Multi | undefined): string {
  return m?.ja ?? m?.en ?? "";
}

/** "HH:MM" in Japan time; undefined for missing or invalid input. */
export function tokyoTime(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return undefined;
  const d = new Date(ms + 9 * 3600_000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** "YYYY-MM-DD HH:MM JST" in Japan time; undefined for missing or invalid input. */
export function tokyoDateTime(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return undefined;
  const d = new Date(ms + 9 * 3600_000).toISOString();
  return `${d.slice(0, 10)} ${d.slice(11, 16)} JST`;
}

export type State = "normal" | "delayed" | "suspended" | "unknown";

export const STATE_ICONS: Record<State, string> = { normal: "●", delayed: "▲", suspended: "✕", unknown: "?" };

export function stateKey(state: State): Key {
  return state;
}

export class Names {
  private readonly railways = new Map<string, Meta["railways"][number]>();
  constructor(private readonly meta: Meta) {
    for (const r of meta.railways) this.railways.set(r.id, r);
  }

  railway(id: string) {
    return this.railways.get(id);
  }

  line(id: string, lang: Lang): string {
    return pickName(this.railway(id)?.name, lang) || lastSegment(id);
  }

  lineJa(id: string): string {
    return jaName(this.railway(id)?.name) || lastSegment(id);
  }

  station(id: string, lang: Lang): string {
    return pickName(this.meta.stations[id]?.name, lang) || lastSegment(id);
  }

  stationJa(id: string): string {
    return jaName(this.meta.stations[id]?.name) || lastSegment(id);
  }

  code(id: string): string | undefined {
    return this.meta.stations[id]?.code;
  }

  /** The railway of a station id (undefined for interchange groups). */
  railwayOf(id: string): string | undefined {
    return this.meta.stations[id]?.railway;
  }

  /** Operator id of a railway. */
  operatorOf(railwayId: string): string | undefined {
    return this.railway(railwayId)?.operator;
  }

  operator(id: string, lang: Lang): string {
    return pickName(this.meta.operators.find((o) => o.id === id)?.name, lang) || lastSegment(id);
  }
}

export function lastSegment(id: string): string {
  const s = id.split(/[:.]/).pop() ?? id;
  return s.replace(/([a-z])([A-Z])/g, "$1 $2");
}

/**
 * A station named with its operator and line ("東武鉄道 東上線の池袋駅"), so stations that share a name
 * (池袋 of JR and of 東武) are told apart. Interchange groups and unknown ids get the plain name.
 */
export function stationOnLine(id: string, names: Names, lang: Lang): string {
  const station = names.station(id, lang);
  const railway = names.railwayOf(id);
  const op = railway ? names.operatorOf(railway) : undefined;
  if (!railway || !op) return t(lang, "stationName", { station });
  return t(lang, "stationOnLine", { station, operator: names.operator(op, lang), line: names.line(railway, lang) });
}

/** Up to three line names, then "and N more". */
export function linesList(lines: readonly string[], lang: Lang, max = 3): string {
  const sep = lang === "ja" || lang === "ja-easy" || lang === "zh-Hans" || lang === "zh-Hant" ? "・" : ", ";
  const shown = lines.slice(0, max).join(sep);
  return lines.length > max ? `${shown}${t(lang, "moreLines", { n: lines.length - max })}` : shown;
}

export function transfersLabel(n: number, lang: Lang): string {
  if (n === 0) return t(lang, "transfers0");
  if (n === 1) return t(lang, "transfers1");
  return t(lang, "transfersN", { n });
}

export function stopsLabel(n: number, lang: Lang): string {
  return n === 1 ? t(lang, "stops1") : t(lang, "stopsN", { n });
}

/** "Avoids X" for lines the route never boards; "Avoids the disrupted section of X" for lines it still rides elsewhere. */
export function avoidLabels(route: Route, names: Names, lang: Lang): string[] {
  const ridden = new Set(route.legs.flatMap((l) => (l.kind === "ride" ? [l.railway] : [])));
  const whole = route.avoids.filter((a) => !ridden.has(a)).map((a) => names.line(a, lang));
  const section = route.avoids.filter((a) => ridden.has(a)).map((a) => names.line(a, lang));
  const out: string[] = [];
  if (whole.length > 0) out.push(t(lang, "avoids", { lines: whole.join(", ") }));
  if (section.length > 0) out.push(t(lang, "avoidsSection", { lines: section.join(", ") }));
  return out;
}

/**
 * The badge a route card shows. Only transfers are checked, so a through ride (no transfer) gets no
 * step-free verdict, and an all-proven route says "乗換えは段差なし" rather than a bare "段差なし".
 */
export function routeVerdict(route: Pick<Route, "stepFree" | "transfers">): { stepFree: StepFree; key?: Key } | null {
  if (route.stepFree === "no-transfer" || route.transfers.length === 0) return null;
  return route.stepFree === "step-free" ? { stepFree: "step-free", key: "routeStepFree" } : { stepFree: route.stepFree };
}

/** Station ids whose exit is not confirmed on "one-side" transfers (written against the route's optional field). */
export function unconfirmedStations(transfers: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const tr of transfers) {
    const t = tr as { stepFree?: string; unconfirmed?: unknown };
    if (t.stepFree !== "one-side" || !Array.isArray(t.unconfirmed)) continue;
    for (const id of t.unconfirmed) if (typeof id === "string" && !out.includes(id)) out.push(id);
  }
  return out;
}

function legText(leg: Leg, names: Names, lang: Lang): string {
  if (lang === "ja") {
    if (leg.kind === "bus") return `都営バス ${leg.name}：${names.stationJa(leg.fromGroup)} → ${names.stationJa(leg.toGroup)}`;
    return `${names.lineJa(leg.railway)}：${names.stationJa(leg.from)} → ${names.stationJa(leg.to)}`;
  }
  if (leg.kind === "bus") return `${t(lang, "bus", { name: leg.name })}: ${names.station(leg.fromGroup, lang)} → ${names.station(leg.toGroup, lang)}`;
  return `${names.line(leg.railway, lang)}: ${names.station(leg.from, lang)} → ${names.station(leg.to, lang)}`;
}

export interface StaffCard {
  user: string[];
  ja: string[];
}

/** The bilingual card: user's language first, then standard Japanese for station staff. */
export function staffCard(
  input: { from: string; to: string; profile: Profile; route?: Route; disruptions: Disruption[] },
  names: Names,
  lang: Lang,
): StaffCard {
  const user: string[] = [t(lang, "wantGo", { from: names.station(input.from, lang), to: names.station(input.to, lang) })];
  const ja: string[] = [fill(JA_STAFF.wantGo, { from: names.stationJa(input.from), to: names.stationJa(input.to) })];
  if (input.profile === "wheelchair") {
    user.push(t(lang, "needWheelchair"));
    ja.push(JA_STAFF.needWheelchair);
  } else if (input.profile === "stroller") {
    user.push(t(lang, "needStroller"));
    ja.push(JA_STAFF.needStroller);
  }
  for (const d of input.disruptions) {
    user.push(t(lang, "lineDisrupted", { line: names.line(d.railway, lang), state: t(lang, d.state) }));
    ja.push(fill(JA_STAFF.lineDisrupted, { line: names.lineJa(d.railway), state: JA_STAFF[d.state] }));
  }
  if (input.route) {
    user.push(t(lang, "planned"));
    ja.push(JA_STAFF.planned);
    for (const leg of input.route.legs) {
      user.push(`・${legText(leg, names, lang)}`);
      ja.push(`・${legText(leg, names, "ja")}`);
    }
    // One line per station whose step-free exit the data could not confirm: staff can answer it.
    for (const id of unconfirmedStations(input.route.transfers)) {
      user.push(t(lang, "staffAskExit", { station: stationOnLine(id, names, lang) }));
      ja.push(fill(JA_STAFF.staffAskExit, { station: stationOnLine(id, names, "ja") }));
    }
  }
  // Standard Japanese users read the staff half directly: no duplicate block.
  return { user: lang === "ja" ? [] : user, ja };
}

/** Plain text of the card for the clipboard. */
export function staffCardText(card: StaffCard): string {
  return (card.user.length > 0 ? [...card.user, "", ...card.ja] : card.ja).join("\n");
}
