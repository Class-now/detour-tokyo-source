#!/usr/bin/env node
// Writes the single source of the numbers quoted in the entry, deck, video captions, form and hearing
// notes (rework plan C1). Every value says where it came from.
//
//   node scripts/numbers.mjs [--base https://detour-tokyo.shotaro-takakura.workers.dev] \
//     [--out out/numbers.md] \
//     [--tests "114 passed, 3 skipped"] [--deploy "Version abc123, 2026-12-11 10:00 JST, commit 1a2b3c4"] [--offline]
//
// Reads data/*.json (what the deployed Worker bundles, so run it on the build that was deployed) and the
// live /api/meta, /api/status and /api/gaps (skipped when missing or with --offline).

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const base = arg("base", "https://detour-tokyo.shotaro-takakura.workers.dev").replace(/\/$/, "");
const out = arg("out", join(ROOT, "out", "numbers.md"));
const tests = arg("tests", "（未記入: --tests で渡す）");
const deploy = arg("deploy", "（未記入: --deploy で渡す）");
const offline = args.includes("--offline");

const readData = (f) => {
  const p = join(ROOT, "data", f);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : undefined;
};
const stations = readData("stations.json");
const graph = readData("graph.json");
const facilities = readData("facilities.json");
const bus = readData("bus.json");
const gapsFile = readData("gaps.json");
if (!stations || !graph || !facilities || !bus) {
  console.error("data/*.json missing: run the build first");
  process.exit(1);
}

async function live(path) {
  if (offline) return undefined;
  try {
    const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    return await res.json();
  } catch (e) {
    return { error: e.message };
  }
}
const [meta, status, gaps] = await Promise.all([live("/api/meta"), live("/api/status"), live("/api/gaps")]);
const fetchedAt = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Tokyo" }).slice(0, 16) + " JST";

const ja = (m) => m?.ja ?? m?.en ?? "";
const opName = new Map(stations.operators.map((o) => [o.id, ja(o.name)]));
for (const o of meta?.operators ?? []) if (!opName.has(o.id)) opName.set(o.id, ja(o.name));
const railwayById = new Map(stations.railways.map((r) => [r.id, r]));
const stationById = new Map(stations.stations.map((s) => [s.id, s]));
const fmt = (n) => n.toLocaleString("en-US");

// Network: operators with at least one ride edge.
const rides = graph.edges.filter((e) => e.kind === "ride");
const ridden = new Set(rides.map((e) => e.railway));
const netOps = [...new Set([...ridden].map((r) => railwayById.get(r)?.operator).filter(Boolean))];
const listedOps = stations.operators.map((o) => o.id);
const opsWithoutLines = listedOps.filter((o) => !netOps.includes(o));

// Status board: operators of /api/status items.
const statusItems = Array.isArray(status?.items) ? status.items : [];
const statusOps = [...new Set(statusItems.map((s) => s.operator).filter(Boolean))];

// Transfers.
// Only transfers between lines the app routes on (with ride edges), as in src/links.ts buildGaps: odpt:Station
// also lists platforms of lines without ride edges (Shinkansen), and transfers to them never appear in a route.
const servedLines = new Set(graph.edges.flatMap((e) => (e.kind === "ride" ? [e.railway] : [])));
const transfers = graph.edges.filter(
  (e) => e.kind === "transfer" && servedLines.has(stationById.get(e.from)?.railway) && servedLines.has(stationById.get(e.to)?.railway),
);
const isHokonavi = (ev) => ev.source === "ほこナビ";
const withHokonavi = transfers.filter((e) => e.evidence.some(isHokonavi));
const evidenced = transfers.filter((e) => e.evidence.length > 0);
const stepFree = transfers.filter((e) => e.stepFree === "step-free");
const stepFreeHokonavi = withHokonavi.filter((e) => e.stepFree === "step-free");
const unknown = transfers.filter((e) => e.stepFree === "unknown");
const pairKey = (e) => {
  const a = stationById.get(e.from);
  const b = stationById.get(e.to);
  return `${a?.group}|${[a?.railway, b?.railway].sort().join("|")}`;
};
const unknownPairs = new Set(unknown.map(pairKey)).size;

// Shibuya street walks.
const shibuyaWalks = [
  ...new Set(
    transfers
      .filter((e) => stationById.get(e.from)?.group === "Shibuya")
      .flatMap((e) => e.evidence.map((ev) => ev.place ?? ""))
      .filter((p) => p.startsWith("段差なしの道")),
  ),
];

// Elevators with floors. JR East: groups that contain a JR East station and whose elevators come from the
// JR East station networks (source names JR, or ほこナビ before the source was split; see note).
const groupOps = new Map();
for (const s of stations.stations) groupOps.set(s.group, new Set([...(groupOps.get(s.group) ?? []), s.operator]));
const jrRows = [];
const oedoRows = [];
const mixedRows = [];
/** Rows per station name (the first word of the place, e.g. 新宿西口 B1⇔B3), not per interchange group. */
function byStation(els, group) {
  const m = new Map();
  for (const e of els) {
    const name = (e.place ?? "").split(" ")[0] || group;
    const r = m.get(name) ?? { group, name, n: 0, unlisted: 0 };
    r.n++;
    if (/記載なし/.test(e.place ?? "")) r.unlisted++;
    m.set(name, r);
  }
  return [...m.values()];
}
for (const [group, g] of Object.entries(facilities.stations)) {
  const ops = groupOps.get(group) ?? new Set();
  const floorEls = g.elevators.filter((e) => e.source !== "ODPT StationFacility" && e.source !== "sample data");
  if (floorEls.length === 0) continue;
  const jr = floorEls.filter((e) => /JR/.test(e.source));
  const hk = floorEls.filter((e) => e.source === "ほこナビ");
  jrRows.push(...byStation(jr, group));
  if (hk.length) {
    const rows = byStation(hk, group);
    if (ops.has("odpt.Operator:JR-East") && g.sources.some((s) => /JR/.test(s)) && jr.length === 0) mixedRows.push(...rows);
    else oedoRows.push(...rows);
  }
}
const sum = (rows) => rows.reduce((a, r) => a + r.n, 0);

// Languages.
const i18n = readFileSync(join(ROOT, "src/client/i18n.ts"), "utf8");
const langs = (/export const LANGS = \[([^\]]*)\]/.exec(i18n)?.[1] ?? "").match(/"[^"]+"/g)?.map((s) => s.slice(1, -1)) ?? [];

// Gaps.
const g = gaps && !gaps.error ? gaps : gapsFile;
const gapsSource = gaps && !gaps.error ? `公開版 /api/gaps（${fetchedAt} 取得）` : gapsFile ? "data/gaps.json" : undefined;

const names = (ids) => ids.map((id) => opName.get(id) ?? id).join("・");
const L = [];
L.push(`# 数字の正本（0111-odpt-challenge / Detour Tokyo）`);
L.push("");
L.push(`作成: ${fetchedAt}、\`scripts/numbers.mjs\`（detour-tokyo）。応募文・資料・動画の字幕・フォーム原稿・面談メモの数字はここに合わせる。`);
L.push("");
L.push(`- 静的データの作成日時（builtAt）: ${stations.builtAt}（data/stations.json${meta?.builtAt ? `、公開版 /api/meta は ${meta.builtAt}${meta.builtAt === stations.builtAt ? "＝一致" : "＝**不一致**"}` : ""}）`);
L.push(`- デプロイ: ${deploy}`);
L.push(`- テスト: ${tests}`);
L.push("");
L.push("| 項目 | 値 | どこから |");
L.push("|---|---|---|");
L.push(`| 駅 | ${fmt(stations.stations.length)} | data/stations.json の stations |`);
L.push(`| 路線 | ${fmt(stations.railways.length)}（うち乗れる区間のある路線 ${ridden.size}） | data/stations.json の railways、graph.json の ride edge |`);
L.push(`| 都営バスの系統（向きごと） | ${fmt(bus.routes.length)} | data/bus.json の routes |`);
L.push(`| 網に路線のある事業者（駅・路線） | ${netOps.length}: ${names(netOps)} | graph.json の ride edge の路線の事業者 |`);
if (opsWithoutLines.length) L.push(`| 一覧にあるが網に路線の無い事業者 | ${opsWithoutLines.length}: ${names(opsWithoutLines)} | data/stations.json の operators − 上の行 |`);
L.push(
  status && !status.error
    ? `| いま画面に運行情報の出る事業者 | ${statusOps.length}: ${names(statusOps)}（items ${statusItems.length} 件、skipped ${(status.skipped ?? []).length}） | 公開版 /api/status（${fetchedAt} 取得） |`
    : `| いま画面に運行情報の出る事業者 | （取得できず: ${status?.error ?? "offline"}） | 公開版 /api/status |`,
);
L.push(`| 乗換え（向きごと、路線の組） | ${fmt(transfers.length)} | graph.json の transfer edge |`);
L.push(`| ほこナビの道のりの根拠が付いた乗換え | ${fmt(withHokonavi.length)} | transfer edge のうち evidence の source が「ほこナビ」 |`);
L.push(`| うち両端の出口まで段差なし | ${fmt(stepFreeHokonavi.length)} | 上のうち stepFree が step-free |`);
L.push(`| 根拠の付いた乗換え（どの出どころでも） | ${fmt(evidenced.length)}（段差なし ${fmt(stepFree.length)}） | evidence が 1 件以上の transfer edge |`);
L.push(`| 段差の判定が不明の乗換え | ${fmt(unknown.length)}（駅＋路線の組で ${fmt(unknownPairs)}） | stepFree が unknown の transfer edge |`);
L.push(`| 渋谷の段差なしの道（乗換えごと） | ${shibuyaWalks.map((p) => p.replace(/^段差なしの道 約/, "").replace(/ m.*$/, "")).map(Number).sort((a, b) => a - b).map((m) => `${m}`).join("・") + " m" || "なし"} | 渋谷のまとまりの transfer edge の evidence |`);
L.push(`| JR東日本の駅でエレベーターの階を出す駅 | ${jrRows.length} 駅 ${sum(jrRows)} 組: ${jrRows.map((r) => `${r.name} ${r.n}`).join("・") || "なし"}（うち「記載なし」${jrRows.reduce((a, r) => a + r.unlisted, 0)}） | facilities.json の elevators で source に JR を含む |`);
if (mixedRows.length)
  L.push(`| 要確認: JR東日本の駅構内データもあるまとまりで source が「ほこナビ」のエレベーター | ${mixedRows.map((r) => `${r.name} ${r.n}`).join("・")} | 大江戸線と JR が同じまとまり。JR の分の出どころ名を分けるまで、JR の駅数・組数はこの行も足して確かめる |`);
L.push(`| ほこナビ（大江戸線ほか）でエレベーターの階を出す駅 | ${oedoRows.length} 駅 ${sum(oedoRows)} 組: ${oedoRows.map((r) => `${r.name} ${r.n}`).join("・")}（うち「記載なし」${oedoRows.reduce((a, r) => a + r.unlisted, 0)}） | facilities.json の elevators で source が「ほこナビ」 |`);
L.push(`| 画面の言語 | ${langs.length + 1}（日本語＋${langs.length}: ${langs.join("・")}） | src/client/i18n.ts の LANGS ＋日本語 |`);
if (g) {
  const c = g.counts ?? {};
  L.push(`| データの空白: 不明の組 | ${fmt(c.unknownPairs ?? (g.items ?? []).length)}（うち LINKS の重みあり ${fmt(c.weightedPairs ?? 0)}） | ${gapsSource} |`);
  L.push(`| LINKS | ${g.links?.used ? `使用（${g.links.dataset}、${g.links.year} 年度、値のある路線 ${g.links.matched}）` : `不使用（${g.links?.error ?? "—"}）`} | ${gapsSource} の links |`);
  const gName = (id) => ja(meta?.stations?.[id]?.name) || ja(facilities.stations[id]?.name) || ja(stations.stations.find((x) => x.group === id)?.name) || id;
  const top = (g.items ?? []).slice(0, 3).map((i) => `${gName(i.group)}（${i.railways.map((r) => ja(railwayById.get(r)?.name) || r).join("⇔")}、重み ${i.weight ?? "なし"}）`);
  if (top.length) L.push(`| データの空白の上位 3（LINKS の順） | ${top.join("・")} | ${gapsSource} |`);
} else {
  L.push(`| データの空白 | （まだ無い: /api/gaps・data/gaps.json とも無し） | — |`);
}
L.push("");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, L.join("\n"));
console.log(L.join("\n"));
console.log(`\nwrote ${out}`);
