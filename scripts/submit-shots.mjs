#!/usr/bin/env node
// Five screenshots of the PUBLIC site for the entry form's "photos / screenshots" field (PNG, 1280 px wide),
// in the standard Japanese UI (browser locale ja-JP).
//   node scripts/submit-shots.mjs <out dir> [--base=URL] [--from=池袋 --to=東新宿] [--sfrom=新宿 --sto=和光市] [--only=1,2,3,4,5]
// Writes <out dir>/screenshot-1.png … screenshot-5.png:
//   1 first screen (service status)        2 detour results (wheelchair, Shinjuku JR ⇔ Oedo Line)
//   3 transfer evidence (walk and exits)   4 card to show station staff      5 data gaps (/api/gaps table)
// 2 and 3 need a trip with a transfer verified at both ends (the deck's example: 池袋 → 東新宿 while the Fukutoshin Line is delayed).
// The viewport is 640 CSS px at 2x, so the image is 1280 px wide and the text stays readable when the form shrinks it.
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const outArg = args.find((a) => !a.startsWith("--"));
if (!outArg) {
  console.error("usage: node scripts/submit-shots.mjs <out dir> [--base=URL] [--from=池袋 --to=東新宿] [--sfrom=新宿 --sto=和光市] [--only=1,2,3,4,5]");
  process.exit(2);
}
const outDir = resolve(outArg);
const base = opt("base", "https://detour-tokyo.shotaro-takakura.workers.dev");
const only = opt("only", "1,2,3,4,5").split(",");
const width = Number(opt("width", "640"));
const height = Number(opt("height", "800"));
await mkdir(outDir, { recursive: true });
const out = (n) => join(outDir, `screenshot-${n}.png`);

async function typeStation(page, key, query) {
  const input = page.locator(`#${key}-input`);
  await input.click();
  if (await input.inputValue()) {
    // A second search on the same page: clear the previous station first.
    await input.press("Control+A");
    await input.press("Backspace");
    await page.waitForTimeout(300);
  }
  await input.pressSequentially(query, { delay: 40 });
  const option = page.locator(`#${key}-list [role=option]:not([aria-disabled])`).filter({ hasText: new RegExp(`^${query}`) }).first();
  await option.waitFor({ timeout: 60000 });
  await option.click();
}

async function trip(page, from, to) {
  await page.goto(`${base}/#trip`);
  await page.locator("#from-input").waitFor();
  await typeStation(page, "from", from);
  await typeStation(page, "to", to);
  await page.locator("input[name=trip-profile][value=wheelchair]").check();
  await page.locator(".trip-form button[type=submit]").click();
  await page.locator("#results-h").waitFor({ timeout: 60000 });
  await page.waitForTimeout(800);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: "ja-JP", colorScheme: "light" });
const page = await context.newPage();
try {
  if (only.includes("1")) {
    await page.goto(`${base}/#now`);
    await page.locator(".status-card").first().waitFor({ timeout: 30000 });
    // Wait for the AI explanation (or its fallback) so the first screen is complete.
    await page.locator(".situation p").first().waitFor({ timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: out(1) });
    console.log("1:", (await page.locator("#app").innerText()).replace(/\s+/g, " ").slice(0, 400));
  }

  if (only.some((k) => ["2", "3"].includes(k))) {
    await trip(page, opt("from", "池袋"), opt("to", "東新宿"));
    const step = page.locator(".route-list .transfer.access-step-free").first();
    await step.waitFor({ timeout: 10000 });
    const card = step.locator("xpath=ancestor::*[contains(@class,'route-card')][1]");
    if (only.includes("2")) {
      // The search form (stations, wheelchair setting) with the top of the results.
      await page.locator(".trip-form").evaluate((el) => el.scrollIntoView({ block: "start" }));
      await page.evaluate(() => window.scrollBy(0, -12));
      await page.waitForTimeout(300);
      await page.screenshot({ path: out(2) });
      console.log("2:", (await page.locator("#results-h").innerText()).replace(/\s+/g, " "));
    }
    if (only.includes("3")) {
      // One route card: the transfer with its evidence (step-free walk, step-free exits at both stations).
      await card.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await page.evaluate(() => window.scrollBy(0, -12));
      await page.waitForTimeout(300);
      await page.screenshot({ path: out(3) });
      console.log("3:", (await step.innerText()).replace(/\s+/g, " ").slice(0, 600));
    }
  }

  if (only.includes("4")) {
    // A route whose transfer is verified on one side only: the card adds a question about the unconfirmed exit.
    await trip(page, opt("sfrom", "新宿"), opt("sto", "和光市"));
    const oneSide = page.locator(".route-list .transfer.access-one-side").first();
    const card =
      (await oneSide.count()) > 0
        ? oneSide.locator("xpath=ancestor::*[contains(@class,'route-card')][1]")
        : page.locator(".route-list .route-card").first();
    await card.evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.evaluate(() => window.scrollBy(0, -12));
    await card.locator("button.primary").click();
    await page.locator("dialog.staff").waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: out(4) });
    console.log("4:", (await page.locator("dialog.staff").innerText()).replace(/\s+/g, " ").slice(0, 600));
    await page.locator("dialog.staff").evaluate((el) => el.close());
  }

  if (only.includes("5")) {
    const gapsPage = await context.newPage();
    await gapsPage.goto(`${base}/#about`);
    await gapsPage.locator(".gaps-table").waitFor({ timeout: 30000 });
    // The view re-renders when names and gaps arrive, which resets the scroll: scroll until the section stays at the top.
    for (let i = 0; i < 10; i++) {
      await gapsPage.waitForTimeout(700);
      const top = await gapsPage.locator(".gaps").evaluate((el) => el.getBoundingClientRect().top);
      if (Math.abs(top - 12) < 2) break;
      await gapsPage.locator(".gaps").evaluate((el) => el.scrollIntoView({ block: "start" }));
      await gapsPage.evaluate(() => window.scrollBy(0, -12));
    }
    await gapsPage.screenshot({ path: out(5) });
    console.log("5:", (await gapsPage.locator(".gaps").innerText()).replace(/\s+/g, " ").slice(0, 400));
  }
} finally {
  await browser.close();
}