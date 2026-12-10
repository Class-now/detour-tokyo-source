#!/usr/bin/env node
// docs/submission/deck.html → PDF (1280x720 pages), headless Chromium.
//   node scripts/deck-pdf.mjs [out.pdf]   (default docs/submission/detour-tokyo-intro.pdf)
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const out = resolve(process.argv[2] ?? "docs/submission/detour-tokyo-intro.pdf");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(pathToFileURL(resolve("docs/submission/deck.html")).href);
await page.waitForLoadState("networkidle");
await page.pdf({ path: out, width: "1280px", height: "720px", printBackground: true, preferCSSPageSize: true });
await browser.close();
console.log(`deck-pdf: wrote ${out}`);
