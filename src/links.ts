// Project LINKS (MLIT) 鉄道輸送実績・財務関連データ: transport density per line, used to order the
// "data gaps" table (src/gaps.ts). Read by scripts/build-data.mjs (Node type stripping, hence .ts imports)
// and by tests on fixtures/links.

import type { GraphFile, StationsFile, TransferEdge } from "./network.ts";
import { orderByWeight, type ExitGap, type GapItem, type GapReason, type GapsFile, type LinksInfo, LINKS_DATASET, LINKS_PACKAGE_URL } from "./gaps.ts";

/**
 * LINKS line names ("会社名_路線名") for the app's railway ids. JR East has only a company total in the
 * file, so its lines have no value. Lines the file does not list separately (西武豊島線, 西武有楽町線) have none.
 * 京王新線 and 東武スカイツリーライン(押上-曳舟) are legally part of 京王線 and 伊勢崎線.
 */
export const LINKS_LINES: Record<string, string> = {
  "odpt.Railway:Toei.Asakusa": "東京都_都営浅草線",
  "odpt.Railway:Toei.Mita": "東京都_都営三田線",
  "odpt.Railway:Toei.Shinjuku": "東京都_都営新宿線",
  "odpt.Railway:Toei.Oedo": "東京都_都営大江戸線",
  "odpt.Railway:Toei.NipporiToneri": "東京都_日暮里・舎人ライナー線",
  "odpt.Railway:Toei.Arakawa": "東京都_三の輪早稲田軌道線",
  "odpt.Railway:TokyoMetro.Ginza": "東京地下鉄_銀座線",
  "odpt.Railway:TokyoMetro.Marunouchi": "東京地下鉄_丸ノ内線",
  "odpt.Railway:TokyoMetro.MarunouchiBranch": "東京地下鉄_丸ノ内線",
  "odpt.Railway:TokyoMetro.Hibiya": "東京地下鉄_日比谷線",
  "odpt.Railway:TokyoMetro.Tozai": "東京地下鉄_東西線",
  "odpt.Railway:TokyoMetro.Chiyoda": "東京地下鉄_千代田線",
  "odpt.Railway:TokyoMetro.Yurakucho": "東京地下鉄_有楽町線",
  "odpt.Railway:TokyoMetro.Hanzomon": "東京地下鉄_半蔵門線",
  "odpt.Railway:TokyoMetro.Namboku": "東京地下鉄_南北線",
  "odpt.Railway:TokyoMetro.Fukutoshin": "東京地下鉄_副都心線",
  "odpt.Railway:TWR.Rinkai": "東京臨海高速鉄道",
  "odpt.Railway:MIR.TsukubaExpress": "首都圏新都市鉄道",
  "odpt.Railway:Yurikamome.Yurikamome": "ゆりかもめ",
  "odpt.Railway:Tokyu.Toyoko": "東京急行電鉄_東横線",
  "odpt.Railway:Tokyu.Meguro": "東京急行電鉄_目黒線",
  "odpt.Railway:Tokyu.TokyuShinYokohama": "東京急行電鉄_東急新横浜線",
  "odpt.Railway:Tokyu.DenEnToshi": "東京急行電鉄_田園都市線",
  "odpt.Railway:Tokyu.Oimachi": "東京急行電鉄_大井町線",
  "odpt.Railway:Tokyu.Ikegami": "東京急行電鉄_池上線",
  "odpt.Railway:Tokyu.TokyuTamagawa": "東京急行電鉄_東急多摩川線",
  "odpt.Railway:Tokyu.Setagaya": "東京急行電鉄_世田谷線",
  "odpt.Railway:Keio.Keio": "京王電鉄_京王線",
  "odpt.Railway:Keio.KeioNew": "京王電鉄_京王線",
  "odpt.Railway:Keio.Inokashira": "京王電鉄_井の頭線",
  "odpt.Railway:Odakyu.Odawara": "小田急電鉄_小田原線・江ノ島線",
  "odpt.Railway:Seibu.Ikebukuro": "西武鉄道_池袋線",
  "odpt.Railway:Seibu.Shinjuku": "西武鉄道_新宿線",
  "odpt.Railway:Tobu.Tojo": "東武鉄道_東上本線",
  "odpt.Railway:Tobu.TobuSkytree": "東武鉄道_伊勢崎線",
  "odpt.Railway:Tobu.TobuSkytreeBranch": "東武鉄道_伊勢崎線",
  "odpt.Railway:Tobu.Kameido": "東武鉄道_亀戸線",
  "odpt.Railway:Tobu.Daishi": "東武鉄道_大師線",
  "odpt.Railway:Keikyu.Main": "京浜急行電鉄_本線",
  "odpt.Railway:Keikyu.Airport": "京浜急行電鉄_空港線",
  "odpt.Railway:Keikyu.Daishi": "京浜急行電鉄_大師線",
};

export interface LinksDensity {
  year: number;
  /** LINKS line name to AVERAGE_PASSAGE_AMOUNT_PASSENGER (passengers per day per km). */
  byLine: Map<string, number>;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/** Latest year's transport density per line from 02_tetsudou_unyuseiseki2.csv. Throws when the columns are missing. */
export function parseLinksCsv(text: string): LinksDensity {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const header = splitCsvLine(lines[0] ?? "");
  const iYear = header.indexOf("YEAR");
  const iName = header.indexOf("CORPORATION_NAME");
  const iDensity = header.indexOf("AVERAGE_PASSAGE_AMOUNT_PASSENGER");
  if (iYear < 0 || iName < 0 || iDensity < 0) throw new Error("LINKS CSV: YEAR, CORPORATION_NAME or AVERAGE_PASSAGE_AMOUNT_PASSENGER column missing");
  const rows = lines.slice(1).map(splitCsvLine);
  const year = Math.max(...rows.map((r) => Number(r[iYear])).filter(Number.isFinite));
  if (!Number.isFinite(year)) throw new Error("LINKS CSV: no year");
  const byLine = new Map<string, number>();
  for (const r of rows) {
    if (Number(r[iYear]) !== year) continue;
    const v = Number(r[iDensity]);
    if (r[iName] && Number.isFinite(v) && v > 0) byLine.set(r[iName]!, v);
  }
  return { year, byLine };
}

/** Density for a railway id, or null when LINKS has no per-line value for it. */
export function densityOf(railway: string, links: LinksDensity | undefined): number | null {
  const line = LINKS_LINES[railway];
  return (line && links?.byLine.get(line)) || null;
}

/** The smaller of two densities, or the only one known; undefined when neither is known. */
export function weightOf(a: number | null, b: number | null): number | undefined {
  if (a !== null && b !== null) return Math.min(a, b);
  return a ?? b ?? undefined;
}

export interface GapsInput {
  stations: StationsFile;
  graph: GraphFile;
  /** Reasons by "from|to" for transfers left unknown (Network.gapReasons). */
  reasons: Map<string, GapReason>;
  links?: LinksDensity;
  linksError?: string;
}

/** Builds data/gaps.json: unknown transfers as station + railway pairs, ordered by LINKS weight. */
export function buildGaps(input: GapsInput): GapsFile {
  const byId = new Map(input.stations.stations.map((s) => [s.id, s]));
  // Only lines the app routes on: odpt:Station also lists platforms of lines without ride edges
  // (Shinkansen at Tokyo, Ueno, Omiya), and a transfer to those is never part of a route.
  const served = new Set(input.graph.edges.flatMap((e) => (e.kind === "ride" ? [e.railway] : [])));
  const transfers = input.graph.edges.filter(
    (e): e is TransferEdge => e.kind === "transfer" && served.has(byId.get(e.from)?.railway ?? "") && served.has(byId.get(e.to)?.railway ?? ""),
  );
  const pairs = new Map<string, GapItem>();
  const exitGaps = new Map<string, ExitGap>();
  for (const e of transfers) {
    if (e.stepFree !== "unknown" && e.stepFree !== "one-side") continue;
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) continue;
    if (e.unconfirmed && e.unconfirmed.length > 0) {
      const ops = new Set(e.unconfirmed.map((id) => byId.get(id)?.operator ?? ""));
      for (const op of ops) {
        const g = exitGaps.get(op) ?? { operator: op, unlock: 0, involved: 0 };
        g.involved++;
        if (ops.size === 1) g.unlock++;
        exitGaps.set(op, g);
      }
    }
    const railways = [a.railway, b.railway].sort() as [string, string];
    const k = `${a.group}|${railways.join("|")}`;
    const reason = e.reason ?? input.reasons.get(`${e.from}|${e.to}`) ?? "no-station-data";
    const cur = pairs.get(k);
    if (cur) {
      cur.edges++;
      // Report the most specific reason: steps found > exit missing > no street network > no station data.
      if (RANK[reason] > RANK[cur.reason]) cur.reason = reason;
      continue;
    }
    const densities: [number | null, number | null] = [densityOf(railways[0], input.links), densityOf(railways[1], input.links)];
    pairs.set(k, { group: a.group, railways, reason, edges: 1, densities, weight: weightOf(...densities), groupGaps: 0 });
  }
  const items = [...pairs.values()];
  const perGroup = new Map<string, number>();
  for (const g of items) perGroup.set(g.group, (perGroup.get(g.group) ?? 0) + 1);
  for (const g of items) g.groupGaps = perGroup.get(g.group)!;
  const usedRailways = new Set(input.stations.railways.map((r) => r.id));
  const matched = [...usedRailways].filter((r) => densityOf(r, input.links) !== null).length;
  const links: LinksInfo = {
    used: !!input.links && matched > 0,
    dataset: LINKS_DATASET,
    year: input.links?.year,
    url: LINKS_PACKAGE_URL,
    matched,
    error: input.linksError ?? (input.links && matched === 0 ? "no railway matched a LINKS line" : undefined),
  };
  if (!links.used) for (const g of items) delete g.weight;
  return {
    source: input.stations.source,
    builtAt: input.stations.builtAt,
    links,
    counts: {
      transfers: transfers.length,
      evidenced: transfers.filter((e) => e.evidence.length > 0).length,
      streetStepFree: transfers.filter((e) => e.evidence.some((x) => x.kind === "link" && x.source === "ほこナビ")).length,
      stepFree: transfers.filter((e) => e.stepFree === "step-free").length,
      bothEnds: transfers.filter((e) => e.stepFree === "step-free" && e.basis === "both-ends").length,
      inStation: transfers.filter((e) => e.stepFree === "step-free" && e.basis !== "both-ends").length,
      oneSide: transfers.filter((e) => e.stepFree === "one-side").length,
      unknown: transfers.filter((e) => e.stepFree === "unknown").length,
      unknownPairs: items.length,
      weightedPairs: items.filter((g) => g.weight !== undefined).length,
    },
    exitGaps: [...exitGaps.values()].sort((x, y) => y.unlock - x.unlock || y.involved - x.involved || x.operator.localeCompare(y.operator)),
    items: orderByWeight(items),
  };
}

const RANK: Record<GapReason, number> = { "no-station-data": 0, "no-street-network": 1, "no-exit-data": 2, "street-steps": 3 };
