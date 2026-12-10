// Parsers for ODPT API v4 JSON-LD records (field names per docs/odpt-api-notes.md §2).
// Pure functions without runtime imports, so scripts/build-data.mjs can load this file
// directly with Node's type stripping. Malformed records are dropped, never thrown on.

/** Multilingual text as ODPT returns it: keys like "ja", "en", "ja-Hrkt", "ko", "zh-Hans", "zh-Hant". */
export type Multi = Record<string, string>;

export interface Operator {
  id: string;
  title: Multi;
}

export interface StationOrderEntry {
  index: number;
  station: string;
  title?: Multi;
}

export interface Railway {
  id: string;
  operator: string;
  title: Multi;
  lineCode?: string;
  color?: string;
  stationOrder: StationOrderEntry[];
}

export interface Station {
  id: string;
  operator: string;
  railway: string;
  title: Multi;
  code?: string;
  lat?: number;
  lon?: number;
  connectingRailways: string[];
  connectingStations: string[];
}

export interface StationTimetableDeparture {
  departure?: string;
  arrival?: string;
  destinations: string[];
  train?: string;
  trainType?: string;
}

export interface StationTimetable {
  id: string;
  operator: string;
  railway: string;
  station?: string;
  direction?: string;
  calendar?: string;
  departures: StationTimetableDeparture[];
}

/** One train run from odpt:TrainTimetable, reduced to the stations it stops at, in order. */
export interface TrainRun {
  railway: string;
  stops: { station: string; minutes: number }[];
}

export type FacilityKind = "elevator" | "escalator" | "toilet" | "stairs" | "link" | "other";

export interface BarrierFreeFacility {
  id: string;
  kind: FacilityKind;
  place?: string;
  /** "改札内" (inside the gates) or "改札外" (outside) in the legacy vocabulary. */
  area?: string;
  inside: boolean;
  availableTo: string[];
  assistants: string[];
  hours?: { start: string; end: string };
}

export interface PlatformTransfer {
  fromRailway: string;
  toRailway: string;
  minutes?: number;
  facilities: string[];
}

export interface StationFacility {
  id: string;
  operator: string;
  facilities: BarrierFreeFacility[];
  transfers: PlatformTransfer[];
}

export type LineState = "normal" | "delayed" | "suspended" | "unknown";

export interface TrainStatus {
  id: string;
  operator: string;
  railway?: string;
  state: LineState;
  /** Operator's status label, e.g. {ja: "運転見合わせ", en: "Operation suspended"}. */
  statusLabel?: Multi;
  text: Multi;
  cause?: Multi;
  range?: Multi;
  stationFrom?: string;
  stationTo?: string;
  direction?: string;
  transferRailways: string[];
  resumeEstimate?: string;
  /** Delay reported in the text ("最大15分程度の遅れ"), in minutes. */
  delayMinutes?: number;
  issuedAt?: string;
  date: string;
  validUntil?: string;
}

type Raw = Record<string, unknown>;

function isObject(v: unknown): v is Raw {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function multi(v: unknown): Multi | undefined {
  if (!isObject(v)) return undefined;
  const out: Multi = {};
  for (const [k, x] of Object.entries(v)) if (typeof x === "string" && x.length > 0) out[k] = x;
  return Object.keys(out).length > 0 ? out : undefined;
}

function records(input: unknown, type: string): Raw[] {
  if (!Array.isArray(input)) return [];
  return input.filter((r): r is Raw => isObject(r) && (r["@type"] === undefined || r["@type"] === type));
}

/** Multilingual title, falling back to dc:title as Japanese. */
function title(r: Raw, key: string): Multi {
  const t = multi(r[key]) ?? {};
  const dc = str(r["dc:title"]);
  if (!t.ja && dc) t.ja = dc;
  return t;
}

export function parseOperators(input: unknown): Operator[] {
  return records(input, "odpt:Operator").flatMap((r) => {
    const id = str(r["owl:sameAs"]);
    return id ? [{ id, title: title(r, "odpt:operatorTitle") }] : [];
  });
}

export function parseRailways(input: unknown): Railway[] {
  return records(input, "odpt:Railway").flatMap((r) => {
    const id = str(r["owl:sameAs"]);
    const operator = str(r["odpt:operator"]);
    if (!id || !operator || !Array.isArray(r["odpt:stationOrder"])) return [];
    const stationOrder = (r["odpt:stationOrder"] as unknown[])
      .flatMap((o): StationOrderEntry[] => {
        if (!isObject(o)) return [];
        const index = num(o["odpt:index"]);
        const station = str(o["odpt:station"]);
        return index !== undefined && station ? [{ index, station, title: multi(o["odpt:stationTitle"]) }] : [];
      })
      .sort((a, b) => a.index - b.index);
    return [{
      id,
      operator,
      title: title(r, "odpt:railwayTitle"),
      lineCode: str(r["odpt:lineCode"]),
      color: str(r["odpt:color"]),
      stationOrder,
    }];
  });
}

export function parseStations(input: unknown): Station[] {
  return records(input, "odpt:Station").flatMap((r) => {
    const id = str(r["owl:sameAs"]);
    const operator = str(r["odpt:operator"]);
    const railway = str(r["odpt:railway"]);
    if (!id || !operator || !railway) return [];
    return [{
      id,
      operator,
      railway,
      title: title(r, "odpt:stationTitle"),
      code: str(r["odpt:stationCode"]),
      lat: num(r["geo:lat"]),
      lon: num(r["geo:long"]),
      connectingRailways: strings(r["odpt:connectingRailway"]),
      connectingStations: strings(r["odpt:connectingStation"]),
    }];
  });
}

export function parseStationTimetables(input: unknown): StationTimetable[] {
  return records(input, "odpt:StationTimetable").flatMap((r) => {
    const id = str(r["owl:sameAs"]);
    const operator = str(r["odpt:operator"]);
    const railway = str(r["odpt:railway"]);
    if (!id || !operator || !railway || !Array.isArray(r["odpt:stationTimetableObject"])) return [];
    const departures = (r["odpt:stationTimetableObject"] as unknown[]).flatMap((o): StationTimetableDeparture[] =>
      isObject(o)
        ? [{
            departure: str(o["odpt:departureTime"]),
            arrival: str(o["odpt:arrivalTime"]),
            destinations: strings(o["odpt:destinationStation"]),
            train: str(o["odpt:train"]),
            trainType: str(o["odpt:trainType"]),
          }]
        : [],
    );
    return [{
      id,
      operator,
      railway,
      station: str(r["odpt:station"]),
      direction: str(r["odpt:railDirection"]),
      calendar: str(r["odpt:calendar"]),
      departures,
    }];
  });
}

function clockMinutes(time: string | undefined): number | undefined {
  const m = time ? /^(\d{2}):(\d{2})$/.exec(time) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

/** odpt:TrainTimetable -> stop sequences with minutes after midnight (rolled over past 24:00). */
export function parseTrainTimetables(input: unknown): TrainRun[] {
  return records(input, "odpt:TrainTimetable").flatMap((r) => {
    const railway = str(r["odpt:railway"]);
    if (!railway || !Array.isArray(r["odpt:trainTimetableObject"])) return [];
    const stops: TrainRun["stops"] = [];
    let last = -1;
    for (const o of r["odpt:trainTimetableObject"] as unknown[]) {
      if (!isObject(o)) continue;
      const station = str(o["odpt:departureStation"]) ?? str(o["odpt:arrivalStation"]);
      let minutes = clockMinutes(str(o["odpt:departureTime"]) ?? str(o["odpt:arrivalTime"]));
      if (!station || minutes === undefined) continue;
      while (minutes < last) minutes += 24 * 60;
      last = minutes;
      stops.push({ station, minutes });
    }
    return stops.length >= 2 ? [{ railway, stops }] : [];
  });
}

const FACILITY_KINDS: Record<string, FacilityKind> = {
  "ug:Elevator": "elevator",
  "ug:Escalator": "escalator",
  "ug:Toilet": "toilet",
  "ug:Stairs": "stairs",
  "ug:Link": "link",
};

/** Legacy odpt:StationFacility (not in API v4; docs/odpt-api-notes.md §2.5). */
export function parseStationFacilities(input: unknown): StationFacility[] {
  return records(input, "odpt:StationFacility").flatMap((r) => {
    const id = str(r["owl:sameAs"]);
    const operator = str(r["odpt:operator"]);
    if (!id || !operator) return [];
    const facilities = (Array.isArray(r["odpt:barrierfreeFacility"]) ? (r["odpt:barrierfreeFacility"] as unknown[]) : [])
      .flatMap((f): BarrierFreeFacility[] => {
        if (!isObject(f)) return [];
        const fid = str(f["owl:sameAs"]);
        if (!fid) return [];
        const area = str(f["odpt:locatedAreaName"]);
        const detail = Array.isArray(f["odpt:serviceDetail"]) ? (f["odpt:serviceDetail"] as unknown[]).find(isObject) : undefined;
        const start = detail && str(detail["odpt:serviceStartTime"]);
        const end = detail && str(detail["odpt:serviceEndTime"]);
        return [{
          id: fid,
          kind: FACILITY_KINDS[str(f["@type"]) ?? ""] ?? "other",
          place: str(f["odpt:placeName"]),
          area,
          inside: area === "改札内" || fid.includes(".Inside."),
          availableTo: strings(f["spac:isAvailableTo"]),
          assistants: strings(f["spac:hasAssistant"]),
          hours: start && end ? { start, end } : undefined,
        }];
      });
    const transfers = (Array.isArray(r["odpt:platformInformation"]) ? (r["odpt:platformInformation"] as unknown[]) : [])
      .flatMap((p): PlatformTransfer[] => {
        if (!isObject(p)) return [];
        const fromRailway = str(p["odpt:railway"]);
        if (!fromRailway || !Array.isArray(p["odpt:transferInformation"])) return [];
        const facilityIds = strings(p["odpt:barrierfreeFacility"]);
        return (p["odpt:transferInformation"] as unknown[]).flatMap((t): PlatformTransfer[] => {
          if (!isObject(t)) return [];
          const toRailway = str(t["odpt:railway"]);
          return toRailway ? [{ fromRailway, toRailway, minutes: num(t["odpt:necessaryTime"]), facilities: facilityIds }] : [];
        });
      });
    return [{ id, operator, facilities, transfers }];
  });
}

/** NFKC turns full-width digits (Toei: "１５分") into ASCII. */
function plain(text: string): string {
  return text.normalize("NFKC");
}

const SUSPENDED = /運転を?見合わせ|運休|不通|運転を?中止|suspend/i;
/** Through services stopped, or only some trains cancelled ("直通運転を中止", "一部の列車に遅れと運休"). */
const NOT_THE_LINE =
  /直通運転を?(?:中止|見合わせ)|一部(?:の)?(?:列車|電車)(?:に|が|で|は)?[^。]{0,20}?運休|through[- ]services?[^.]*?suspend\w*|some trains[^.]*?cancel\w*/gi;
/** "運転を再開し…" (resumed), but not "運転再開は9時頃の見込み" (still stopped). */
const RESUMED = /再開し(?:、|まし|てい|ており)|(?:has|have) resumed|resumed (?:operation|service)/i;
const NORMAL = /平常|(?:遅延|遅れ)は(?:ありません|ございません)|operating normally|on schedule|normal/i;
const DELAYED = /遅れ|遅延|ダイヤ(?:が|の)?乱れ|delay/i;

/** Classifies a line from its status label and text. Toei sends no status label, only Japanese text. */
export function classifyState(label: Multi | undefined, text: Multi): LineState {
  const all = plain([label?.ja, label?.en, text.ja, text.en].filter(Boolean).join(" "));
  if (!all.trim()) return "unknown";
  // The line itself still runs in these cases, so they must not cut it out of the routing.
  const rest = all.replace(NOT_THE_LINE, " ");
  const running = rest !== all || RESUMED.test(rest);
  if (!RESUMED.test(rest) && SUSPENDED.test(rest)) return "suspended";
  if (running) return "delayed";
  if (NORMAL.test(all)) return "normal";
  if (DELAYED.test(all)) return "delayed";
  return "unknown";
}

/** Largest delay in minutes mentioned in the text ("最大15分程度の遅れ", "delays of up to 20 minutes"). */
export function parseDelayMinutes(text: Multi): number | undefined {
  const found: number[] = [];
  const ja = plain(text.ja ?? "");
  for (const m of ja.matchAll(/(\d+)\s*分(?:程度|前後|以上|ほど)?の?(?:遅れ|遅延)/g)) found.push(Number(m[1]));
  const en = plain(text.en ?? "");
  for (const m of en.matchAll(/(\d+)\s*(?:min(?:ute)?s?)\b[^.]*?delay|delays? of (?:up to |about )?(\d+)\s*min/gi)) {
    found.push(Number(m[1] ?? m[2]));
  }
  return found.length > 0 ? Math.max(...found) : undefined;
}

export function parseTrainInformation(input: unknown): TrainStatus[] {
  return records(input, "odpt:TrainInformation").flatMap((r) => {
    const id = str(r["owl:sameAs"]);
    const operator = str(r["odpt:operator"]);
    const text = multi(r["odpt:trainInformationText"]);
    const date = str(r["dc:date"]);
    if (!id || !operator || !text || !date) return [];
    const statusLabel = multi(r["odpt:trainInformationStatus"]);
    const state = classifyState(statusLabel, text);
    return [{
      id,
      operator,
      railway: str(r["odpt:railway"]),
      state,
      statusLabel,
      text,
      cause: multi(r["odpt:trainInformationCause"]),
      range: multi(r["odpt:trainInformationRange"]),
      stationFrom: str(r["odpt:stationFrom"]),
      stationTo: str(r["odpt:stationTo"]),
      direction: str(r["odpt:railDirection"]),
      transferRailways: strings(r["odpt:transferRailways"]),
      resumeEstimate: str(r["odpt:resumeEstimate"]),
      delayMinutes: state === "delayed" ? parseDelayMinutes(text) : undefined,
      issuedAt: str(r["odpt:timeOfOrigin"]),
      date,
      validUntil: str(r["dct:valid"]),
    }];
  });
}
