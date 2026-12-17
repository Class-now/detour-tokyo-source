#!/usr/bin/env node
// Screenshots for docs/submission/deck.html from the PUBLIC site, in the standard Japanese UI (browser locale ja-JP).
//   node scripts/deck-shots.mjs [--base=URL] [--from=新宿 --to=和光市] [--efrom=中野 --eto=六本木]  (Japanese names: the UI is ja) [--only=evidence,phone]
// Writes docs/submission/deck/{phone,now,wheelchair,staff,evidence}.png.
// now / wheelchair / staff / phone are narrow (phone-width) shots so their text stays readable at the deck's column width.
// evidence is the first wheelchair route card from efrom to eto that has a transfer verified step-free at both ends.
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const base = opt("base", "https://detour-tokyo.shotaro-takakura.workers.dev");
const only = opt("only", "phone,now,wheelchair,staff,evidence").split(",");
const outDir = resolve("docs/submission/deck");
await mkdir(outDir, { recursive: true });

async function typeStation(page, key, query) {
  const input = page.locator(`#${key}-input`);
  await input.click();
  await input.pressSequentially(query, { delay: 40 });
  // Pick the option whose (Japanese) name starts with the query, not whatever is first.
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
  try {
    await page.locator("#results-h").waitFor({ timeout: 60000 });
  } catch (e) {
    console.error((await page.locator("#app").innerText()).slice(0, 1200));
    throw e;
  }
  await page.waitForTimeout(800);
}

const browser = await chromium.launch();
const narrow = { viewport: { width: 420, height: 760 }, deviceScaleFactor: 2, locale: "ja-JP" };
const wide = { viewport: { width: 1100, height: 760 }, deviceScaleFactor: 2, locale: "ja-JP" };

if (only.includes("now")) {
  const page = await (await browser.newContext(narrow)).newPage();
  await page.goto(`${base}/#now`);
  await page.locator(".status-card").first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(4000); // AI explanation
  await page.screenshot({ path: join(outDir, "now.png") });
  console.log("now.png");
}

if (only.some((k) => ["phone", "wheelchair", "staff"].includes(k))) {
  const page = await (await browser.newContext(narrow)).newPage();
  await trip(page, opt("from", "新宿"), opt("to", "和光市"));
  await page.locator("#results-h").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(300);
  if (only.includes("phone")) await page.screenshot({ path: join(outDir, "phone.png") });
  if (only.includes("wheelchair")) await page.screenshot({ path: join(outDir, "wheelchair.png") });
  if (only.includes("staff")) {
    const card = page.locator(".route-list .route-card").first();
    await card.locator("button.primary").click();
    await page.locator("dialog.staff").waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(outDir, "staff.png") });
  }
  console.log("phone / wheelchair / staff");
}

if (only.includes("evidence")) {
  const page = await (await browser.newContext(wide)).newPage();
  await trip(page, opt("efrom", "中野"), opt("eto", "六本木"));
  const step = page.locator(".route-list .transfer.access-step-free").first();
  await step.waitFor({ timeout: 10000 });
  const card = step.locator("xpath=ancestor::*[contains(@class,'route-card')][1]");
  await card.screenshot({ path: join(outDir, "evidence.png") });
  console.log("evidence.png:", (await step.innerText()).replace(/\s+/g, " ").slice(0, 300));
}

await browser.close();
