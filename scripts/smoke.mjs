#!/usr/bin/env node
// Headless smoke test of the page against the offline server (fixtures, no AI, no KV).
//   node scripts/smoke.mjs [--base http://localhost:8797] [--out docs/screenshots]
// Without --base it reuses a server already on :8797 or starts `wrangler dev -c wrangler.offline.jsonc`.
// Run `npm run build` first so public/app.js is current (`npm run smoke` does both).
// Checks: the status board shows the fixture suspension; a trip across it yields an alternative;
// the wheelchair profile changes the result; About shows the data-gaps table; at 375 px the footer of
// every view (Now, My trip, Settings, About) shows the sources, the data times, the contact address and
// the disclaimer. Writes screenshots at 1280x800 and 390x844, and footer-375-<view>.png.

import { startServer, stopServer } from "./dev-server.mjs";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
let base = arg("base", "");
const outDir = resolve(arg("out", "docs/screenshots"));
const MARUNOUCHI = "odpt.Railway:TokyoMetro.Marunouchi";

const failures = [];
function check(ok, message) {
  console.log(`${ok ? "ok  " : "FAIL"} ${message}`);
  if (!ok) failures.push(message);
}

async function pickStation(page, key, query) {
  const input = page.locator(`#${key}-input`);
  await input.fill(query);
  await page.locator(`#${key}-list [role=option]:not([aria-disabled])`).first().waitFor();
  await input.press("Enter");
}

async function searchTrip(page, profile) {
  await page.locator(`input[name=trip-profile][value=${profile}]`).check();
  await page.getByRole("button", { name: /find routes/i }).click();
  await page.locator("#results-h").waitFor();
}

const routeSignature = (page) => page.locator(".route-list .route-card").evaluateAll((cards) => cards.map((c) => c.querySelector(".steps")?.textContent ?? "").join("|"));

async function run(browser, viewport, tag) {
  const context = await browser.newContext({ viewport, locale: "en-US", colorScheme: "light" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // Now: the fixture suspension is on the board, with the Japanese original and the sample label.
  await page.goto(`${base}/#now`);
  const suspended = page.locator(`.status-card[data-line="${MARUNOUCHI}"][data-state="suspended"]`);
  await suspended.waitFor();
  check(await suspended.isVisible(), `${tag}: status board shows the Marunouchi suspension`);
  check((await suspended.textContent()).includes("運転を見合わせています"), `${tag}: Japanese original is shown`);
  check(await page.locator(".sample").isVisible(), `${tag}: sample data is labelled`);
  check((await page.locator(".status-list > li").first().getAttribute("data-state")) === "suspended", `${tag}: disrupted lines come first`);
  await page.screenshot({ path: `${outDir}/now-${viewport.width}x${viewport.height}.png` });

  // My trip: Ginza -> Korakuen crosses the suspended section.
  await page.locator("#nav").getByRole("link", { name: "My trip" }).click();
  await pickStation(page, "from", "ginza");
  await pickStation(page, "to", "後楽園");
  await searchTrip(page, "none");
  check(await page.locator(".usual.affected").isVisible(), `${tag}: usual route is marked as affected`);
  const cards = page.locator(".route-list .route-card");
  const n = await cards.count();
  check(n > 0, `${tag}: a trip across the suspension yields ${n} alternative(s)`);
  check((await cards.first().locator(".avoids").allTextContents()).some((x) => x.includes("Marunouchi Line")), `${tag}: the first alternative avoids the suspended line`);
  const noneSignature = await routeSignature(page);
  await page.locator("#results-h").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: `${outDir}/trip-${viewport.width}x${viewport.height}.png` });

  // Show to staff: bilingual card.
  await cards.first().getByRole("button", { name: "Show to staff" }).click();
  const dialog = page.locator("dialog.staff");
  await dialog.waitFor();
  check((await dialog.locator(".card-ja").textContent()).includes("後楽園まで行きたいです。"), `${tag}: staff card has the Japanese request`);
  await page.screenshot({ path: `${outDir}/staff-${viewport.width}x${viewport.height}.png` });
  await dialog.getByRole("button", { name: "Close" }).click();

  // Wheelchair: the stairs/unknown transfers are dropped, so the result changes.
  await searchTrip(page, "wheelchair");
  const wcSignature = await routeSignature(page);
  check(wcSignature !== noneSignature, `${tag}: wheelchair profile changes the result`);
  const noStepFree = page.locator(".no-routes");
  if (await noStepFree.isVisible()) {
    check((await noStepFree.textContent()).includes("step-free"), `${tag}: wheelchair explains that no step-free route was found`);
    await page.getByRole("button", { name: "Show all routes" }).click();
    await page.locator(".route-list .route-card").first().waitFor();
    check((await page.locator(".route-list .route-card").count()) > 0, `${tag}: "Show all routes" lists routes with their access verdicts`);
  }
  await page.locator("#results-h").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: `${outDir}/trip-wheelchair-${viewport.width}x${viewport.height}.png` });

  // About: contact and the ODPT notice.
  await page.locator("#nav").getByRole("link", { name: "About" }).click();
  check((await page.locator(".odpt-notice").textContent()).includes("公共交通事業者への直接の問合せは行わないでください"), `${tag}: About shows the ODPT notice`);
  check(await page.locator('a[href^="mailto:"]').first().isVisible(), `${tag}: About shows a contact address`);
  const gapsSection = page.locator("section.gaps");
  check(await gapsSection.isVisible(), `${tag}: About shows the data-gaps section`);
  await page.locator(".gaps-table, section.gaps p").first().waitFor();
  const gapRows = await page.locator(".gaps-table tbody tr").count();
  check(gapRows > 0 && gapRows <= 10, `${tag}: data-gaps table lists ${gapRows} row(s) (top 10 at most)`);

  check(errors.length === 0, `${tag}: no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
  await context.close();
}

/** At 375 px, the footer at the end of each view carries the four required points and is not fixed over the page. */
async function footerRun(browser) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: "en-US", colorScheme: "light" });
  const page = await context.newPage();
  await page.goto(`${base}/#now`);
  await page.locator(".status-list, .status-card").first().waitFor();
  await page.waitForFunction(() => (document.getElementById("foot-fetched")?.textContent ?? "").length > 0);
  for (const view of ["now", "trip", "settings", "about"]) {
    await page.goto(`${base}/#${view}`);
    await page.locator("#app h2").first().waitFor();
    if (view === "about") await page.locator(".gaps-table, section.gaps p").first().waitFor();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const footer = page.locator("#footer");
    const text = (await footer.textContent()) ?? "";
    const tag = `footer 375 ${view}`;
    check(["ODPT", "東京都交通局", "ほこナビ", "LINKS"].every((s) => text.includes(s)), `${tag}: sources (ODPT, 東京都交通局, ほこナビ, LINKS)`);
    check(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} JST/.test((await page.locator("#foot-built").textContent()) ?? ""), `${tag}: static data build time`);
    check(/\d{2}:\d{2} JST/.test((await page.locator("#foot-fetched").textContent()) ?? ""), `${tag}: train information fetch time`);
    check(await page.locator('#foot-email[href^="mailto:"]').isVisible(), `${tag}: contact address`);
    check(/not an official service/i.test((await page.locator("#foot-disclaimer").textContent()) ?? ""), `${tag}: disclaimer`);
    check((await footer.evaluate((el) => getComputedStyle(el).position)) === "static", `${tag}: not fixed over the page`);
    const box = await footer.boundingBox();
    check(box !== null && box.y + box.height <= 812 + 1, `${tag}: footer is fully on screen at the end of the page`);
    await page.screenshot({ path: `${outDir}/footer-375-${view}.png` });
  }
  await context.close();
}

try {
  await mkdir(outDir, { recursive: true });
  base ||= await startServer();
  const browser = await chromium.launch();
  try {
    await run(browser, { width: 1280, height: 800 }, "desktop");
    await run(browser, { width: 390, height: 844 }, "mobile");
    await footerRun(browser);
  } finally {
    await browser.close();
  }
} catch (e) {
  failures.push(String(e?.stack ?? e));
  console.error(e);
} finally {
  stopServer();
}

if (failures.length > 0) {
  console.error(`\nsmoke: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log(`\nsmoke: all checks passed; screenshots in ${outDir}`);
