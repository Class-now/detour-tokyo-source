#!/usr/bin/env node
// Measures one origin-destination pair in Detour Tokyo and Google Maps at the same time, for the
// comparison table of the entry (rework plan A2). Headless only; no Google Maps Platform API (no billing).
//
//   node scripts/compare-capture.mjs --from-name 新宿 --to-name 和光市 --from Shinjuku --to Wakoshi \
//     [--label shinjuku-wakoshi] [--base https://detour-tokyo.shotaro-takakura.workers.dev] [--out DIR] [--no-google]
//
// --from/--to are Detour Tokyo station or interchange group ids (see /api/stations?q=…); --from-name/--to-name
// are typed into Google Maps (「駅」 is appended when missing). Writes <label>.json with the raw data and the
// four counts per side, <label>-detour.jpg and <label>-google.jpg (each under 300 KB).
//
// Counts, the same rule on both sides:
//   1 routes shown  2 of them not riding a suspended or delayed line  3 of them shown as step-free
//   4 of them with per-transfer evidence on screen (which elevator, which exit, how many metres).
// Detour Tokyo: the wheelchair profile (it drops unverified transfers, so 3 and 4 match), plus the default
// profile for reference. Google Maps: logged out, leaving now, route option 車椅子対応 on; every route it
// shows then counts for 3, and 4 is 0 unless the trip text names an elevator or exit (read the JSON to confirm).

import { mkdir, writeFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const has = (name) => args.includes(`--${name}`);

const base = arg("base", "https://detour-tokyo.shotaro-takakura.workers.dev").replace(/\/$/, "");
const from = arg("from");
const to = arg("to");
const fromName = arg("from-name");
const toName = arg("to-name");
const label = arg("label", `${from}-${to}`.toLowerCase());
const outDir = resolve(arg("out", "out/compare"));
if (!from || !to || !fromName || !toName) {
  console.error("usage: --from-name 新宿 --to-name 和光市 --from Shinjuku --to Wakoshi [--label L] [--out DIR] [--no-google]");
  process.exit(2);
}
const MAX_BYTES = 300 * 1024;

async function getJson(path) {
  const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

/** The four counts over Detour Tokyo routes (src/route.ts Route). */
function countDetour(result) {
  const routes = result.routes ?? [];
  const platformTransfers = (r) => r.transfers.filter((t) => !t.street);
  return {
    shown: routes.length,
    avoidsDisruption: routes.filter((r) => r.rides.length === 0).length,
    stepFree: routes.filter((r) => r.stepFree === "step-free").length,
    /** Walk step-free, one station's exit not in the data: shown, but not counted as step-free. */
    oneSide: routes.filter((r) => r.stepFree === "one-side").length,
    evidencePerTransfer: routes.filter((r) => r.transfers.length > 0 && r.transfers.every((t) => t.evidence.length > 0)).length,
    noTransfer: routes.filter((r) => platformTransfers(r).length === 0).length,
  };
}

function summariseDetour(result, names) {
  const n = (id) => names.stations[id]?.name?.ja ?? id;
  const rw = (id) => names.railways.find((r) => r.id === id)?.name?.ja ?? id;
  return (result.routes ?? []).map((r) => ({
    minutes: r.totalMinutes,
    stepFree: r.stepFree,
    lines: r.legs.map((l) => (l.kind === "ride" ? rw(l.railway) : `バス ${l.name}`)),
    rides: r.rides.map(rw),
    transfers: r.transfers.map((t) => ({ at: n(t.at), stepFree: t.stepFree, evidence: t.evidence.map((e) => `${e.place ?? e.kind}（${e.source}）`) })),
  }));
}

/** Saves a JPEG under MAX_BYTES, lowering quality, then clipping height, until it fits. */
async function shot(page, file, fullPage = false) {
  for (const quality of [70, 55, 40, 30]) {
    await page.screenshot({ path: file, type: "jpeg", quality, fullPage });
    if ((await stat(file)).size <= MAX_BYTES) return file;
  }
  const vp = page.viewportSize();
  await page.screenshot({ path: file, type: "jpeg", quality: 30, clip: { x: 0, y: 0, width: vp.width, height: vp.height } });
  return file;
}

async function detourScreen(browser, measuredAt) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, locale: "ja-JP" });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem("detour-tokyo:settings", JSON.stringify({ lang: "en", profile: "wheelchair", large: false })));
  await page.goto(`${base}/#trip`, { waitUntil: "networkidle" });
  const pick = async (key, query) => {
    const input = page.locator(`#${key}-input`);
    await input.waitFor({ timeout: 30000 });
    await input.click();
    await input.fill("");
    await input.pressSequentially(query, { delay: 80 });
    await page.locator(`#${key}-list [role=option]:not([aria-disabled])`).first().waitFor({ timeout: 20000 });
    await input.press("Enter");
  };
  await pick("from", fromName);
  await pick("to", toName);
  await page.locator("input[name=trip-profile][value=wheelchair]").check();
  await page.getByRole("button", { name: /find routes/i }).click();
  await page.locator("#results-h").waitFor({ timeout: 30000 });
  await page.locator("#results-h").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(800);
  const file = await shot(page, join(outDir, `${label}-detour.jpg`));
  const text = (await page.locator("#app").innerText()).slice(0, 4000);
  await context.close();
  return { file, text, shotAt: new Date().toISOString(), measuredAt };
}

/** Stops map drawing: the CPU-rendered WebGL map stalled the whole PC on 12/10. Only the list is read. */
function stopMapDrawing() {
  const noop = () => {};
  for (const proto of [globalThis.WebGLRenderingContext?.prototype, globalThis.WebGL2RenderingContext?.prototype]) {
    if (!proto) continue;
    for (const m of ["drawArrays", "drawElements", "clear", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) if (m in proto) proto[m] = noop;
  }
  window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 100);
  window.cancelAnimationFrame = (id) => clearTimeout(id);
}

async function googleScreen(browser) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1, locale: "ja-JP", timezoneId: "Asia/Tokyo" });
  const page = await context.newPage();
  await page.addInitScript(stopMapDrawing);
  const station = (s) => (s.endsWith("駅") ? s : `${s}駅`);
  const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(station(fromName))}&destination=${encodeURIComponent(station(toName))}&travelmode=transit&hl=ja`;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  const out = { url, wheelchair: false, notes: [], trips: [], openedAt: new Date().toISOString() };
  // One block per trip: the smallest ancestor of a "16:59 - 17:38" line that holds no other time range.
  const readTrips = () =>
    page.evaluate(() => {
      const range = /^\s*\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\s*$/;
      const leaves = [...document.querySelectorAll("body *")].filter((e) => e.childElementCount === 0 && range.test(e.textContent ?? ""));
      const blocks = [];
      for (const leaf of leaves) {
        let block = leaf;
        for (let a = leaf.parentElement; a && a !== document.body; a = a.parentElement) {
          const n = [...a.querySelectorAll("*")].filter((e) => e.childElementCount === 0 && range.test(e.textContent ?? "")).length;
          if (n > 1) break;
          block = a;
        }
        if (!blocks.includes(block)) blocks.push(block);
      }
      return blocks.map((b) => b.innerText);
    });
  const waitTrips = async (ms) => {
    for (let t = 0; t < ms; t += 1000) {
      const found = await readTrips();
      if (found.length > 0) return found;
      await page.waitForTimeout(1000);
    }
    return [];
  };
  if ((await waitTrips(45000)).length === 0) {
    out.notes.push("no trip list appeared");
    out.pageText = (await page.locator("body").innerText()).slice(0, 2000);
    out.file = await shot(page, join(outDir, `${label}-google.jpg`));
    await context.close();
    return out;
  }
  // Route options → 車椅子対応 (a radio under 経路オプション > ルート).
  try {
    await page.getByRole("button", { name: /オプション/ }).first().click({ timeout: 15000 });
    const wheel = page.getByText("車椅子対応", { exact: true }).first();
    await wheel.waitFor({ timeout: 10000 });
    await wheel.click();
    await page.waitForTimeout(4000);
    out.checkedOptions = await page.evaluate(() =>
      [...document.querySelectorAll('input[type="radio"]:checked, [role="radio"][aria-checked="true"]')].map((e) =>
        (e.getAttribute("aria-label") || e.closest("label")?.innerText || e.parentElement?.innerText || "").trim(),
      ),
    );
    out.wheelchair = out.checkedOptions.some((t) => t.includes("車椅子"));
    if (!out.wheelchair) out.notes.push("clicked 車椅子対応 but could not read it back as selected; check the screenshot");
  } catch (e) {
    out.notes.push(`could not set 車椅子対応: ${e.message.split(/\r?\n/)[0]}`);
  }
  for (const raw of await waitTrips(30000)) {
    const t = raw.replace(/[ \t]+\n/g, "\n").replace(/\n{2,}/g, "\n").trim();
    out.trips.push({
      text: t.slice(0, 800),
      minutes: (() => {
        const m = t.match(/(?:(\d+)\s*時間\s*)?(\d+)\s*分/);
        return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : undefined;
      })(),
      wheelchairMark: /車椅子/.test(t),
      elevatorOrExit: /エレベーター|出口|改札/.test(t),
      delayOrSuspension: /遅延|運転見合わせ|運休|見合わせ|遅れ/.test(t),
    });
  }
  out.shotAt = new Date().toISOString();
  out.file = await shot(page, join(outDir, `${label}-google.jpg`));
  await context.close();
  return out;
}

/**
 * Count 2 uses the same disruptions as Detour Tokyo (ODPT at the same minute): a Google trip rides a disrupted
 * line when its line row names it (東武東上線 contains 東上線). 新宿線 matches both Toei and Seibu; check by hand.
 */
function countGoogle(g, disruptedNames) {
  const trips = g.trips ?? [];
  for (const t of trips) {
    const lineRows = t.text.split(/\n/).filter((l) => !/駅から|円|分|詳細|:/.test(l)).join(" ");
    t.ridesDisrupted = disruptedNames.filter((n) => lineRows.includes(n));
  }
  return {
    shown: trips.length,
    avoidsDisruption: trips.filter((t) => !t.delayOrSuspension && t.ridesDisrupted.length === 0).length,
    stepFree: g.wheelchair ? trips.length : trips.filter((t) => t.wheelchairMark).length,
    evidencePerTransfer: trips.filter((t) => t.elevatorOrExit).length,
  };
}

await mkdir(outDir, { recursive: true });
const measuredAt = new Date().toISOString();
const [meta, status, wheel, none] = await Promise.all([
  getJson("/api/meta"),
  getJson("/api/status"),
  getJson(`/api/route?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&profile=wheelchair`),
  getJson(`/api/route?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&profile=none`),
]);
const browser = await chromium.launch({ headless: true, args: ["--disable-gpu", "--mute-audio"] });
let detourShot, google;
try {
  detourShot = await detourScreen(browser, measuredAt);
  google = has("no-google") ? undefined : await googleScreen(browser);
} finally {
  await browser.close();
}

const rwName = (id) => meta.railways.find((r) => r.id === id)?.name?.ja ?? id;
const record = {
  label,
  measuredAt,
  base,
  builtAt: meta.builtAt,
  query: { from, to, fromName, toName },
  disruptions: (wheel.disruptions ?? []).map((d) => ({ ...d, name: rwName(d.railway) })),
  statusLabel: status.label,
  detour: {
    wheelchair: { counts: countDetour(wheel), routes: summariseDetour(wheel, meta), affected: wheel.affected },
    none: { counts: countDetour(none), routes: summariseDetour(none, meta) },
    screenshot: detourShot,
  },
  google: google && { counts: countGoogle(google, [...new Set((wheel.disruptions ?? []).map((d) => rwName(d.railway)))]), ...google },
};
const out = join(outDir, `${label}.json`);
await writeFile(out, JSON.stringify(record, null, 2));
console.log(`wrote ${out}`);
console.log(`disruptions: ${record.disruptions.map((d) => `${d.name} ${d.state}${d.delayMinutes ? ` ${d.delayMinutes}分` : ""}`).join("、") || "なし"}`);
console.log(`Detour Tokyo (wheelchair): ${JSON.stringify(record.detour.wheelchair.counts)}`);
console.log(`Detour Tokyo (none):       ${JSON.stringify(record.detour.none.counts)}`);
if (google) console.log(`Google Maps (車椅子対応 ${google.wheelchair ? "on" : "NOT CONFIRMED"}): ${JSON.stringify(record.google.counts)} ${google.notes.join("; ")}`);
