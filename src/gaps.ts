// "Data gaps": transfers whose step-free verdict is still unknown, so a wheelchair user cannot be told
// whether the change of lines is passable. Built by scripts/build-data.mjs into data/gaps.json and served
// at GET /api/gaps. Ordered by Project LINKS transport density (passengers per day per km, the smaller of
// the two lines), so the top rows are the transfers where new walking-space network data would help the
// most people. LINKS only orders this table; it never changes route ranking (src/route.ts).

/** Why the step-free verdict is unknown, from what the build can tell. */
export type GapReason =
  /** The two platforms share a building (under 60 m apart) and no station-internal data covers the transfer. */
  | "no-station-data"
  /** The stations are apart but no ほこナビ street network covers the walk between them. */
  | "no-street-network"
  /** A step-free street walk exists, but no data shows a step-free exit at both stations. */
  | "no-exit-data"
  /** The ほこナビ street network has a walk, but only with steps. */
  | "street-steps";

export interface GapItem {
  /** Interchange group id (key of /api/meta stations). */
  group: string;
  /** The two railways (sorted ids). */
  railways: [string, string];
  reason: GapReason;
  /** Directional transfer edges in this pair (usually 2). */
  edges: number;
  /** Transport density of each railway from LINKS (same order as railways); null when LINKS has no per-line value. */
  densities: [number | null, number | null];
  /** Weight: the smaller density of the two, or the only one known. Undefined when neither line has a value. */
  weight?: number;
  /** Unknown transfer pairs at the same interchange group (the order without LINKS). */
  groupGaps: number;
}

export interface LinksInfo {
  /** True when the LINKS CSV was read and at least one railway got a value. */
  used: boolean;
  dataset: string;
  /** Fiscal year of the values used (latest in the file). */
  year?: number;
  url: string;
  /** Railways in the app with a LINKS value. */
  matched: number;
  /** Why LINKS is not used (fetch failed, etc.). */
  error?: string;
}

export interface GapCounts {
  /** Directional transfer edges between lines the app routes on. */
  transfers: number;
  /** Transfers with ほこナビ or station evidence attached. */
  evidenced: number;
  /** Transfers proven step-free. */
  stepFree: number;
  /** Directional transfers whose step-free verdict is unknown. */
  unknown: number;
  /** The same, as station + railway pairs (rows of the table). */
  unknownPairs: number;
  /** Rows with a LINKS weight. */
  weightedPairs: number;
}

export interface GapsFile {
  source: "fixtures" | "odpt";
  builtAt: string;
  links: LinksInfo;
  counts: GapCounts;
  /** Ordered by weight (desc), rows without weight last; ties by groupGaps, then id. */
  items: GapItem[];
}

export const LINKS_DATASET = "鉄道輸送実績・財務関連データ（2025年度）";
export const LINKS_PACKAGE_URL = "https://www.geospatial.jp/ckan/dataset/links-tetsudoujigyou-2025";
export const LINKS_CREDIT = "出典：国土交通省 Project LINKS 鉄道輸送実績・財務関連データ（2025年度）を加工して作成";

/** Order without LINKS: interchanges with the most unknown transfers first. */
export function orderByCount(items: GapItem[]): GapItem[] {
  return [...items].sort((a, b) => b.groupGaps - a.groupGaps || b.edges - a.edges || key(a).localeCompare(key(b)));
}

/** Order with LINKS: weight desc, unweighted rows last (by count). */
export function orderByWeight(items: GapItem[]): GapItem[] {
  return [...items].sort(
    (a, b) =>
      (b.weight ?? -1) - (a.weight ?? -1) || b.groupGaps - a.groupGaps || b.edges - a.edges || key(a).localeCompare(key(b)),
  );
}

function key(g: GapItem): string {
  return `${g.group}|${g.railways.join("|")}`;
}
