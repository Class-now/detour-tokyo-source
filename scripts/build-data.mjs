// Builds data/stations.json, data/graph.json, data/facilities.json and data/bus.json.
//
//   node scripts/build-data.mjs                 live data when ODPT_CONSUMER_KEY is set, else the fixtures
//   node scripts/build-data.mjs --fixtures      always build from fixtures/odpt (synthetic sample data)
//   node scripts/build-data.mjs --live-public   live data from the keyless api-public host only (Toei)
//   node scripts/build-data.mjs --if-missing    keep complete live data; rebuild sample data (cheap) and fill in missing files
//   node scripts/build-data.mjs --strict        fail, leaving data/ unchanged, when an operator with a key cannot be fetched (deploy)
//   node scripts/build-data.mjs --hokonavi-dir=PATH   read ほこナビ zips/CSVs from PATH instead of the catalogue (also HOKONAVI_DIR)
//   node scripts/build-data.mjs --no-hokonavi   skip ほこナビ (faster local builds)
//   node scripts/build-data.mjs --links-file=PATH   read the Project LINKS CSV from PATH instead of G空間情報センター (also LINKS_FILE)
//
// Keys come from the environment or .dev.vars (ODPT_CONSUMER_KEY, ODPT_CHALLENGE_KEY) and are never printed.
// The output is gitignored: Tokyo Metro and challenge data may not be redistributed (docs/data-licenses.md).
// Loads src/*.ts directly, which needs Node 22.18+ (type stripping).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseOperators,
  parseRailways,
  parseStationFacilities,
  parseStations,
  parseTrainTimetables,
} from "../src/odpt-parse.ts";
import { analysePathways, buildBus, buildNetwork } from "../src/network.ts";
import { readGtfs } from "../src/gtfs.ts";
import { loadHokonavi } from "./hokonavi-source.mjs";
import { buildGaps, parseLinksCsv } from "../src/links.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data");
const FIXTURES = join(ROOT, "fixtures", "odpt");
const args = new Set(process.argv.slice(2));

const HOSTS = {
  public: process.env.ODPT_PUBLIC_BASE_URL || "https://api-public.odpt.org/api/v4/",
  standard: process.env.ODPT_BASE_URL || "https://api.odpt.org/api/v4/",
  challenge: process.env.ODPT_CHALLENGE_BASE_URL || "https://api-challenge.odpt.org/api/v4/",
};
/** KEY=value lines of .dev.vars (the file wrangler dev reads), so a deploy uses the same keys without exporting them. */
function devVars() {
  const file = join(ROOT, ".dev.vars");
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"#]*?)"?\s*$/.exec(line);
    if (m && m[2]) out[m[1]] = m[2];
  }
  return out;
}
const VARS = devVars();
const key = (name) => process.env[name] || VARS[name] || undefined;
const KEYS = { public: undefined, standard: key("ODPT_CONSUMER_KEY"), challenge: key("ODPT_CHALLENGE_KEY") };

/** Rail operators in the Tokyo area and their hosts (docs/odpt-api-notes.md §3). */
const OPERATORS = [
  ["odpt.Operator:Toei", "public"],
  ["odpt.Operator:TokyoMetro", "standard"],
  ["odpt.Operator:TWR", "standard"],
  ["odpt.Operator:MIR", "standard"],
  ["odpt.Operator:TamaMonorail", "standard"],
  ["odpt.Operator:Yurikamome", "standard"],
  ["odpt.Operator:JR-East", "challenge"],
  ["odpt.Operator:Tokyu", "challenge"],
  ["odpt.Operator:Keio", "challenge"],
  ["odpt.Operator:Odakyu", "challenge"],
  ["odpt.Operator:Seibu", "challenge"],
  ["odpt.Operator:Tobu", "challenge"],
  ["odpt.Operator:Keikyu", "challenge"],
];

/** Greater Tokyo bounding box: keeps JR East and the private railways to the area we serve. */
const AREA = { minLat: 35.5, maxLat: 35.85, minLon: 139.55, maxLon: 139.95 };

const GTFS_PATHWAYS = [
  ["public", "files/Toei/data/Toei-Train-GTFS-Pathway.zip", "都営"],
  ["challenge", "files/JR-East/data/JR-East-Train-GTFS-Pathway.zip", "JR東日本"],
];
const TOEI_BUS_GTFS = ["public", "files/Toei/data/ToeiBus-GTFS.zip"];

/** Project LINKS 鉄道輸送実績 (transport density per line), for the order of the data-gaps table only. */
const LINKS_PACKAGE = process.env.LINKS_PACKAGE_URL || "https://www.geospatial.jp/ckan/api/3/action/package_show?id=links-tetsudoujigyou-2025";
const LINKS_RESOURCE = "02_tetsudou_unyuseiseki2.csv";
const LINKS_FIXTURE = join(ROOT, "fixtures", "links", LINKS_RESOURCE);

/** LINKS densities, or the reason they are missing. Never stops the build. */
async function loadLinks(fixture) {
  try {
    const fileArg = [...args].find((a) => a.startsWith("--links-file="));
    const file = fileArg ? fileArg.slice("--links-file=".length) : fixture ? LINKS_FIXTURE : key("LINKS_FILE");
    let text;
    if (file) text = readFileSync(file, "utf8");
    else {
      const pkg = await (await fetch(LINKS_PACKAGE, { redirect: "follow", signal: AbortSignal.timeout(60_000) })).json();
      const res = pkg?.result?.resources?.find((r) => r.name === LINKS_RESOURCE || String(r.url).endsWith(LINKS_RESOURCE));
      if (!res) throw new Error(`${LINKS_RESOURCE} not in the package`);
      const got = await fetch(res.url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
      if (!got.ok) throw new Error(`HTTP ${got.status}`);
      text = await got.text();
    }
    const links = parseLinksCsv(text);
    console.log(`Project LINKS: ${links.byLine.size} lines with transport density (FY${links.year})`);
    return { links };
  } catch (err) {
    console.log(`Project LINKS unavailable (${err.message}); data gaps listed without weights`);
    return { linksError: err.message };
  }
}

function write(name, value) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, name), JSON.stringify(value));
}

function writeAll(network, bus, linksResult) {
  write("stations.json", network.stations);
  write("graph.json", network.graph);
  write("facilities.json", network.facilities);
  write("bus.json", bus);
  const gaps = buildGaps({ stations: network.stations, graph: network.graph, reasons: network.gapReasons, ...linksResult });
  write("gaps.json", gaps);
  console.log(
    `data/gaps.json: ${gaps.counts.unknown} transfers (${gaps.counts.unknownPairs} station-line pairs) without a step-free verdict, ` +
      `${gaps.counts.weightedPairs} weighted by LINKS (${gaps.links.matched} railways matched)`,
  );
  const rides = network.graph.edges.filter((e) => e.kind === "ride").length;
  console.log(
    `data/: ${network.stations.stations.length} stations, ${network.stations.railways.length} railways, ` +
      `${rides} ride edges, ${network.graph.edges.length - rides} transfer edges, ` +
      `${Object.keys(network.facilities.stations).length} stations with facility data, ${bus.routes.length} bus routes (source: ${network.stations.source})`,
  );
}

async function buildFromFixtures() {
  const read = (f) => JSON.parse(readFileSync(join(FIXTURES, f), "utf8"));
  const builtAt = "2026-11-10T08:15:00+09:00";
  const network = buildNetwork({
    source: "fixtures",
    builtAt,
    operators: parseOperators(read("operator.json")),
    railways: parseRailways(read("railway.json")),
    stations: parseStations(read("station.json")),
    facilities: parseStationFacilities(read("station-facility.json")),
    travelTimes: read("travel-times.json"),
  });
  writeAll(network, { source: "fixtures", builtAt, routes: [] }, await loadLinks(true));
}

/** GET with the key appended; errors name the path only, never the URL with the key. */
async function get(host, path, params = {}) {
  const url = new URL(`./${path}`, HOSTS[host]);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (KEYS[host]) url.searchParams.set("acl:consumerKey", KEYS[host]);
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
      if (res.ok) return res;
      if (attempt > 0 || (res.status < 500 && res.status !== 429)) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      const reason = err instanceof Error && /^HTTP \d+$/.test(err.message) ? err.message : "network error or timeout";
      if (attempt > 0 || reason.startsWith("HTTP 4")) throw new Error(`${host}: ${path} failed (${reason})`);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function getJson(host, path, params) {
  const body = await (await get(host, path, params)).json();
  if (!Array.isArray(body)) throw new Error(`${host}: ${path} did not return an array`);
  return body;
}

function inArea(s) {
  return s.lat === undefined || (s.lat >= AREA.minLat && s.lat <= AREA.maxLat && s.lon >= AREA.minLon && s.lon <= AREA.maxLon);
}

async function buildLive(publicOnly) {
  const usable = (host) => host === "public" || (!publicOnly && KEYS[host]);
  const operatorsWanted = OPERATORS.filter(([, host]) => usable(host));
  for (const [op, host] of OPERATORS) if (!usable(host)) console.log(`skip ${op}: no access token for the ${host} host`);

  const operators = [];
  const railways = [];
  const stations = [];
  const trainRuns = [];
  const failed = [];
  for (const [operator, host] of operatorsWanted) {
    try {
      const params = { "odpt:operator": operator };
      const ops = parseOperators(await getJson(host, "odpt:Operator", { "owl:sameAs": operator }));
      const rws = parseRailways(await getJson(host, "odpt:Railway", params));
      const sts = parseStations(await getJson(host, "odpt:Station", params)).filter(inArea);
      const keep = new Set(sts.map((s) => s.id));
      const kept = rws.filter((r) => r.stationOrder.some((o) => keep.has(o.station)));
      operators.push(...ops);
      railways.push(...kept);
      stations.push(...sts);
      for (const r of kept) {
        try {
          const runs = parseTrainTimetables(await getJson(host, "odpt:TrainTimetable", { "odpt:railway": r.id, "odpt:calendar": "odpt.Calendar:Weekday" }));
          trainRuns.push(...runs);
        } catch (err) {
          console.log(`  ${r.id}: no train timetable (${err.message}); travel minutes estimated from distance`);
        }
      }
      console.log(`${operator}: ${kept.length} railways, ${sts.length} stations`);
    } catch (err) {
      console.log(`skip ${operator}: ${err.message}`);
      failed.push(operator);
    }
  }
  if (failed.length > 0 && args.has("--strict")) {
    console.error(`Could not fetch ${failed.join(", ")}; data/ left unchanged (--strict). Run again, or without --strict to build without them.`);
    process.exit(1);
  }

  let facilities = [];
  if (usable("standard")) {
    try {
      facilities = parseStationFacilities(await getJson("standard", "odpt:StationFacility"));
    } catch (err) {
      console.log(`odpt:StationFacility unavailable (${err.message}); expected, it is not in API v4`);
    }
  }

  const pathways = [];
  for (const [host, path, publisher] of GTFS_PATHWAYS) {
    if (!usable(host)) continue;
    try {
      const gtfs = await readGtfs(new Uint8Array(await (await get(host, path)).arrayBuffer()), ["stops", "pathways"]);
      const found = analysePathways(gtfs.stops, gtfs.pathways, publisher);
      pathways.push(...found);
      const codes = found.reduce((n, p) => n + Object.keys(p.exitsByCode ?? {}).length, 0);
      const pairs = found.reduce((n, p) => n + (p.stepFreePairs ?? []).length, 0);
      console.log(`${path}: ${found.length} stations with pathways, ${codes} platform codes with a step-free exit, ${pairs} step-free platform pairs`);
    } catch (err) {
      console.log(`skip ${path}: ${err.message}`);
    }
  }

  if (stations.length === 0) {
    console.error("No stations could be fetched; data/ left unchanged.");
    process.exit(1);
  }

  let hokonavi = { stations: [], streets: [] };
  if (!args.has("--no-hokonavi")) {
    const dirArg = [...args].find((a) => a.startsWith("--hokonavi-dir="));
    hokonavi = await loadHokonavi({
      dir: dirArg ? dirArg.slice("--hokonavi-dir=".length) : key("HOKONAVI_DIR"),
      challenge: usable("challenge") ? (path) => get("challenge", path) : undefined,
      log: (s) => console.log(s),
      area: AREA,
    });
  }

  const builtAt = new Date().toISOString();
  const network = buildNetwork({
    source: "odpt",
    builtAt,
    operators,
    railways,
    stations,
    facilities,
    trainRuns,
    pathways,
    hokonaviStations: hokonavi.stations,
    walkNetworks: hokonavi.streets,
  });
  const walked = network.graph.edges.filter((e) => e.kind === "transfer" && e.evidence.some((x) => x.source === "ほこナビ")).length;
  console.log(`ほこナビ evidence on ${walked} transfer edges`);
  const tally = {};
  for (const e of network.graph.edges) if (e.kind === "transfer") tally[e.basis ?? e.stepFree] = (tally[e.basis ?? e.stepFree] ?? 0) + 1;
  console.log(`transfer verdicts: ${JSON.stringify(tally)}; ${Object.values(network.facilities.exits).filter((x) => x.stepFree).length} stations with a step-free exit of their own`);

  let bus = { source: "odpt", builtAt, routes: [] };
  try {
    const [host, path] = TOEI_BUS_GTFS;
    const gtfs = await readGtfs(new Uint8Array(await (await get(host, path)).arrayBuffer()), ["stops", "routes", "trips", "stop_times"]);
    bus = buildBus(gtfs, network.stations.stations, { source: "odpt", builtAt });
  } catch (err) {
    console.log(`skip Toei Bus GTFS: ${err.message}`);
  }
  writeAll(network, bus, await loadLinks(false));
}

/** Source of a complete data/ ("odpt" or "fixtures"), undefined when a file is missing or unreadable. */
function currentSource() {
  try {
    const sources = ["stations.json", "graph.json", "facilities.json", "bus.json", "gaps.json"].map((f) => JSON.parse(readFileSync(join(OUT, f), "utf8")).source);
    return sources.every((s) => s === sources[0]) ? sources[0] : undefined;
  } catch {
    return undefined;
  }
}

if (args.has("--if-missing")) {
  const source = currentSource();
  // Live data takes minutes to fetch, so it is kept. Sample data is rebuilt so it follows fixtures/ and src/.
  if (source !== undefined && source !== "fixtures") process.exit(0);
  if (source === "fixtures") {
    await buildFromFixtures();
    process.exit(0);
  }
}

if (args.has("--fixtures")) {
  await buildFromFixtures();
} else if (args.has("--live-public")) {
  await buildLive(true);
} else if (KEYS.standard) {
  await buildLive(false);
} else {
  console.log("ODPT_CONSUMER_KEY is not set (environment or .dev.vars): building data/ from the synthetic fixtures. The app labels everything as sample data.");
  await buildFromFixtures();
}
