#!/usr/bin/env node
// Headless walkthrough recording (1280x720 webm) with caption overlay, for the submission video.
//   node scripts/record-demo.mjs [base URL] [out dir]
// Defaults: base http://localhost:8797 (started with `wrangler dev -c wrangler.offline.jsonc` when
// nothing answers there), out dir docs/demo. Run `npm run build` first so public/app.js is current.
// Writes <out dir>/detour-tokyo-demo.webm. No audio is recorded.

import { startServer, stopServer } from "./dev-server.mjs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const [baseArg, outArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const outDir = resolve(outArg ?? "docs/demo");
const SIZE = { width: 1280, height: 720 };


/** Shows a caption bar at the bottom of the page (re-added after navigation). */
async function caption(page, text, ms = 2500) {
  await page.evaluate((t) => {
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      el.setAttribute("aria-hidden", "true");
      Object.assign(el.style, {
        position: "fixed",
        left: "50%",
        bottom: "24px",
        transform: "translateX(-50%)",
        maxWidth: "88%",
        padding: "12px 20px",
        borderRadius: "10px",
        background: "rgba(10,14,20,0.86)",
        color: "#fff",
        font: "600 22px/1.4 system-ui, sans-serif",
        textAlign: "center",
        zIndex: "2147483647",
        pointerEvents: "none",
      });
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
  await page.waitForTimeout(ms);
}

async function typeStation(page, key, query) {
  const input = page.locator(`#${key}-input`);
  await input.click();
  await input.pressSequentially(query, { delay: 90 });
  await page.locator(`#${key}-list [role=option]:not([aria-disabled])`).first().waitFor();
  await page.waitForTimeout(600);
  await input.press("Enter");
}

async function findRoutes(page, profile) {
  await page.locator(`input[name=trip-profile][value=${profile}]`).check();
  await page.getByRole("button", { name: /find routes/i }).click();
  await page.locator("#results-h").waitFor();
  await page.locator("#results-h").evaluate((el) => el.scrollIntoView({ block: "start", behavior: "smooth" }));
  await page.waitForTimeout(800);
}

async function walkthrough(page, base) {
  await page.goto(`${base}/#now`);
  await page.locator(".status-card").first().waitFor();
  await caption(page, "Detour Tokyo: help when your Tokyo train stops", 3000);
  await caption(page, "Now: live line status from ODPT, disrupted lines first (sample data here)", 3500);
  await caption(page, "Each status is explained in your language; the Japanese original stays visible", 3500);

  await page.locator("#nav").getByRole("link", { name: "My trip" }).click();
  await caption(page, "My trip: search stations in any language: romaji, kanji, codes", 2500);
  await typeStation(page, "from", "ginza");
  await typeStation(page, "to", "後楽園");
  await findRoutes(page, "none");
  await caption(page, "The usual route crosses the suspended Marunouchi Line, so we show alternatives", 3500);
  await page.mouse.wheel(0, 300);
  await caption(page, "Every transfer gets a step-free verdict with its evidence (elevator, exit)", 3500);

  await page.locator(".route-list .route-card").first().getByRole("button", { name: "Show to staff" }).click();
  await page.locator("dialog.staff").waitFor();
  await caption(page, "Show to staff: a bilingual card to show at the station", 3500);
  await page.locator("dialog.staff").getByRole("button", { name: "Close" }).click();

  await findRoutes(page, "wheelchair");
  await caption(page, "Wheelchair profile: routes with stairs-only or unknown transfers are held back", 3500);
  const showAll = page.getByRole("button", { name: "Show all routes" });
  if (await showAll.isVisible()) {
    await showAll.click();
    await page.locator(".route-list .route-card").first().waitFor();
    await caption(page, "\"Show all routes\" lists them anyway, with their access verdicts", 3000);
  }

  await page.locator("#nav").getByRole("link", { name: "About" }).click();
  await caption(page, "About: data sources, licences and our contact (not the operators')", 3500);
  await caption(page, "Detour Tokyo: ODPT Challenge 2026", 2500);
}

let exitCode = 0;
try {
  await mkdir(outDir, { recursive: true });
  const base = baseArg || (await startServer());
  const tmp = join(outDir, ".video-tmp");
  await rm(tmp, { recursive: true, force: true });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: SIZE,
      locale: "en-US",
      colorScheme: "light",
      recordVideo: { dir: tmp, size: SIZE },
    });
    const page = await context.newPage();
    await walkthrough(page, base);
    await context.close(); // flushes the video
  } finally {
    await browser.close();
  }
  const [video] = (await readdir(tmp)).filter((f) => f.endsWith(".webm"));
  if (!video) throw new Error("no video was written");
  const out = join(outDir, "detour-tokyo-demo.webm");
  await rename(join(tmp, video), out);
  await rm(tmp, { recursive: true, force: true });
  console.log(`record-demo: wrote ${out}`);
} catch (e) {
  console.error(e);
  exitCode = 1;
} finally {
  stopServer();
}
process.exit(exitCode);
