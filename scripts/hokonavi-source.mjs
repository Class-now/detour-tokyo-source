// Loads ほこナビ walking networks for scripts/build-data.mjs (docs/odpt-api-notes.md §5).
//
// Sources, in order:
//   1. a local folder (HOKONAVI_DIR in the environment or .dev.vars, or --hokonavi-dir=PATH): every *.zip and every
//      folder holding node*.csv + link*.csv. Use this when the catalogue cannot be reached; the files are the ones
//      the dataset pages offer for download.
//   2. the ckan.hokonavi.go.jp catalogue (no key): Toei Oedo station networks and the street networks around stations.
//   3. JR East station networks on api-challenge (challenge key), when the key is set.
// Every failure is logged and skipped: the app then shows "unknown" where ほこナビ would have answered.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { unzip } from "../src/gtfs.ts";
import { analyseStation, decodeCsv, parseWalkNetwork, stationNamesOf } from "../src/hokonavi.ts";

const CKAN = process.env.HOKONAVI_CKAN_URL || "https://ckan.hokonavi.go.jp/api/3/action/";
const JR_EAST_STATIONS = ["tokyo", "shinjuku", "ikebukuro", "shibuya", "shinagawa", "takanawagateway"];

/** node/link CSV text from a zip's files or a folder's files (by base name). */
function pickCsv(files) {
  const find = (re) => [...files.entries()].find(([name]) => re.test(basename(name)))?.[1];
  const node = find(/node[^/]*\.csv$/i);
  const link = find(/link[^/]*\.csv$/i);
  return node && link ? { node: decodeCsv(node), link: decodeCsv(link) } : undefined;
}

function isStationLabel(label) {
  return /oedo|大江戸|jrc_nwd|station_/i.test(label);
}

function classify(label, csv, out, operator) {
  const net = parseWalkNetwork(label, csv.node, csv.link);
  if (net.nodes.size === 0) return;
  if (isStationLabel(label)) {
    out.stations.push({ ...analyseStation(stationNamesOf(label), net), operator: operator ?? (/jrc/i.test(label) ? "odpt.Operator:JR-East" : "odpt.Operator:Toei") });
  } else {
    out.streets.push(net);
  }
}

async function fromDir(dir, out, log) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    try {
      if (statSync(path).isDirectory()) {
        const files = new Map(readdirSync(path).map((f) => [f, readFileSync(join(path, f))]));
        const csv = pickCsv(files);
        if (csv) classify(entry, csv, out);
      } else if (/\.zip$/i.test(entry)) {
        const csv = pickCsv(await unzip(new Uint8Array(readFileSync(path))));
        if (csv) classify(entry.replace(/\.zip$/i, ""), csv, out);
        else log(`  ${entry}: no node*.csv/link*.csv inside`);
      }
    } catch (err) {
      log(`  skip ${entry}: ${err.message}`);
    }
  }
}

async function fetchBytes(url) {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Datasets of the catalogue that hold walking networks in or near our area. */
async function fromCatalogue(out, log, inArea) {
  const res = await fetch(`${CKAN}package_search?rows=1000`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`catalogue HTTP ${res.status}`);
  const body = await res.json();
  const packages = body?.result?.results ?? [];
  for (const p of packages) {
    const label = `${p.name ?? ""} ${p.title ?? ""}`;
    if (!/nwd|network|ネットワーク|oedo|大江戸/i.test(label) || /府中|fuchu|toilet|トイレ/i.test(label)) continue;
    const resources = p.resources ?? [];
    try {
      const zip = resources.find((r) => /\.zip$/i.test(r.url ?? "") && /csv/i.test(`${r.url} ${r.format ?? ""} ${r.name ?? ""}`));
      let csv;
      if (zip) csv = pickCsv(await unzip(await fetchBytes(zip.url)));
      else {
        const node = resources.find((r) => /node[^/]*\.csv$/i.test(r.url ?? ""));
        const link = resources.find((r) => /link[^/]*\.csv$/i.test(r.url ?? ""));
        if (node && link) csv = { node: decodeCsv(await fetchBytes(node.url)), link: decodeCsv(await fetchBytes(link.url)) };
      }
      if (!csv) continue;
      const before = out.streets.length;
      classify(isStationLabel(label) ? label : p.name, csv, out);
      // Street networks outside the served area (府中 etc.) only cost time at lookup.
      if (out.streets.length > before && !inArea(out.streets.at(-1))) out.streets.pop();
    } catch (err) {
      log(`  skip ${p.name}: ${err.message}`);
    }
  }
}

/**
 * @param {{ dir?: string, challenge?: (path: string) => Promise<Response>, log: (s: string) => void, area: {minLat:number,maxLat:number,minLon:number,maxLon:number} }} opts
 * @returns {Promise<{ stations: object[], streets: object[] }>}
 */
export async function loadHokonavi({ dir, challenge, log, area }) {
  const out = { stations: [], streets: [] };
  const inArea = (net) => {
    for (const n of net.nodes.values()) if (n.lat >= area.minLat && n.lat <= area.maxLat && n.lon >= area.minLon && n.lon <= area.maxLon) return true;
    return false;
  };
  if (dir) {
    if (existsSync(dir)) await fromDir(dir, out, log);
    else log(`HOKONAVI_DIR ${dir} does not exist`);
  }
  if (out.stations.length === 0 && out.streets.length === 0) {
    try {
      await fromCatalogue(out, log, inArea);
    } catch (err) {
      log(`skip ほこナビ catalogue: ${err.message}`);
    }
  }
  if (challenge && !out.stations.some((s) => s.operator === "odpt.Operator:JR-East")) {
    for (const name of JR_EAST_STATIONS) {
      try {
        const csv = pickCsv(await unzip(new Uint8Array(await (await challenge(`files/JR-East/data/jrc_nwd_${name}_csv.zip`)).arrayBuffer())));
        if (csv) classify(`jrc_nwd_${name}`, csv, out, "odpt.Operator:JR-East");
      } catch (err) {
        log(`  skip JR East ${name} station network: ${err.message}`);
      }
    }
  }
  log(`ほこナビ: ${out.stations.length} station networks, ${out.streets.length} street networks`);
  return out;
}
