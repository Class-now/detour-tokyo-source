#!/usr/bin/env node
// Headless walkthrough of the PUBLIC site with live ODPT data, Japanese + English captions burned in.
//   node scripts/record-demo-live.mjs [base URL] [out dir] [--from1=tokyo --to1=musashi-kosugi]
// Defaults: base https://detour-tokyo.shotaro-takakura.workers.dev, out dir docs/demo.
// Writes <out dir>/detour-tokyo-live.webm (1280x720, no audio). The trip is chosen on the day so that its usual route
// crosses a stopped or delayed line and the wheelchair detours have transfers with step-free evidence (check /api/route first).
// Order: the ほこナビ result, Now board, wheelchair detours with evidence, staff card, languages, data gaps (LINKS), footer.

import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const [baseArg, outArg] = args.filter((a) => !a.startsWith("--"));
const base = baseArg ?? "https://detour-tokyo.shotaro-takakura.workers.dev";
const outDir = resolve(outArg ?? "docs/demo");
const SIZE = { width: 1280, height: 720 };
const DATE_JA = opt("date-ja", "2026年12月10日 夕方");
const DATE_EN = opt("date-en", "10 Dec 2026, evening");

/** Two-line caption (Japanese over English) at the bottom; re-added after navigation. */
async function caption(page, ja, en, ms = 4500) {
  await page.evaluate(
    ([j, e]) => {
      let el = document.getElementById("demo-caption");
      if (!el) {
        el = document.createElement("div");
        el.id = "demo-caption";
        el.setAttribute("aria-hidden", "true");
        Object.assign(el.style, {
          position: "fixed",
          left: "50%",
          bottom: "18px",
          transform: "translateX(-50%)",
          width: "max-content",
          maxWidth: "92%",
          padding: "10px 22px",
          borderRadius: "10px",
          background: "rgba(10,14,20,0.88)",
          color: "#fff",
          textAlign: "center",
          zIndex: "2147483647",
          pointerEvents: "none",
        });
        document.body.appendChild(el);
      }
      el.innerHTML = "";
      const a = document.createElement("div");
      a.textContent = j;
      a.style.font = "700 24px/1.45 'Yu Gothic UI', 'Meiryo', system-ui, sans-serif";
      const b = document.createElement("div");
      b.textContent = e;
      b.style.font = "500 19px/1.4 'Segoe UI', system-ui, sans-serif";
      b.style.opacity = "0.92";
      el.append(a, b);
    },
    [ja, en],
  );
  await page.waitForTimeout(ms);
}

/** Full-screen card (title and end). */
async function card(page, lines, ms) {
  await page.evaluate((ls) => {
    const el = document.createElement("div");
    el.id = "demo-card";
    Object.assign(el.style, {
      position: "fixed",
      inset: "0",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: "14px",
      background: "#0b1f33",
      color: "#fff",
      zIndex: "2147483647",
      textAlign: "center",
      padding: "40px",
    });
    for (const [text, size, weight] of ls) {
      const d = document.createElement("div");
      d.textContent = text;
      d.style.font = `${weight} ${size}px/1.35 'Yu Gothic UI', 'Meiryo', 'Segoe UI', system-ui, sans-serif`;
      el.appendChild(d);
    }
    document.body.appendChild(el);
  }, lines);
  await page.waitForTimeout(ms);
  await page.evaluate(() => document.getElementById("demo-card")?.remove());
}

async function smoothScroll(page, y, ms = 1200) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: "smooth" }), y);
  await page.waitForTimeout(ms);
}

async function setLang(page, lang) {
  await page.goto(`${base}/#settings`);
  await page.locator("#lang").waitFor();
  await page.locator("#lang").selectOption(lang);
  await page.waitForTimeout(800);
}

/** Opens the Now board and waits until the "what is happening" text differs from `before`. */
async function nowSituation(page, before) {
  await page.goto(`${base}/#now`);
  await page.locator(".status-card").first().waitFor({ timeout: 30000 });
  const sit = page.locator(".situation p").first();
  for (let i = 0; i < 120; i++) {
    const text = (await sit.count()) > 0 ? await sit.innerText() : "";
    if (text && text !== before) return text;
    await page.waitForTimeout(500);
  }
  return before;
}

async function typeStation(page, key, query) {
  const input = page.locator(`#${key}-input`);
  await input.click();
  if (await input.inputValue()) {
    await input.press("Control+A");
    await input.press("Backspace");
    await page.waitForTimeout(300);
  }
  await input.pressSequentially(query, { delay: 110 });
  await page.locator(`#${key}-list [role=option]:not([aria-disabled])`).first().waitFor();
  await page.waitForTimeout(700);
  await input.press("Enter");
}

async function findRoutes(page, profile) {
  await page.locator(`input[name=trip-profile][value=${profile}]`).check();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /find routes/i }).click();
  try {
    await page.locator("#results-h").waitFor({ timeout: 30000 });
  } catch (e) {
    await page.screenshot({ path: join(outDir, "record-fail.png") });
    console.error((await page.locator("#app").innerText()).slice(0, 800));
    throw e;
  }
  await page.locator("#results-h").evaluate((el) => el.scrollIntoView({ block: "start", behavior: "smooth" }));
  await page.waitForTimeout(1000);
}

async function walkthrough(page) {
  await page.goto(`${base}/#now`);
  await page.locator(".status-card").first().waitFor({ timeout: 30000 });
  // The first 10 seconds: the result ほこナビ made possible.
  await card(
    page,
    [
      ["Detour Tokyo", 54, 800],
      ["電車が止まったとき、段差なしで別の路線へ", 34, 700],
      ["ほこナビの歩行空間ネットワークで、乗換え578本に道のりの根拠。うち436本は出口まで段差なし", 24, 600],
      ["578 transfers backed by MLIT ほこナビ walking data; 436 step-free to both exits", 21, 500],
    ],
    6500,
  );
  await caption(page, `「いま」：止まった・遅れている路線が先頭に（${DATE_JA}、10事業者の運行情報）`, `Now: stopped and delayed lines first (${DATE_EN}, status from 10 operators)`, 4500);
  await page.getByRole("link", { name: /step-free detour/i }).click();
  await page.locator("#from-input").waitFor();
  await caption(page, "ボタンひとつで「旅程」へ。駅はローマ字・かな・漢字・駅番号で探せます", "One tap to My trip. Stations by romaji, kana, kanji or code", 2500);
  await typeStation(page, "from", opt("from1", "tokyo"));
  await typeStation(page, "to", opt("to1", "musashi-kosugi"));
  await findRoutes(page, "wheelchair");
  await caption(page, "車いすの設定：乗換えの段差を確かめた迂回だけを最大3本出します", "Wheelchair: up to 3 detours, every transfer checked for steps", 5000);
  const ev = page.locator(".route-list .route-card .evidence").first();
  if ((await ev.count()) > 0) {
    await ev.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
    await page.waitForTimeout(1200);
    const text = (await ev.innerText()).split("\n")[0].replace(/^[^:：]+[:：]\s*/, "");
    await caption(page, `乗換えの根拠「${text}」：ほこナビの歩行空間ネットワーク（国土交通省）`, "Evidence for the transfer, from the ほこナビ walking-space network (MLIT)", 5500);
    await caption(page, "階段・エスカレーター・5cmを超える段差・急な坂を避けた道のりです", "The walk avoids stairs, escalators, steps over 5 cm and steep slopes", 4000);
  }
  await page.locator(".route-list .route-card").first().getByRole("button", { name: "Show to staff" }).click();
  await page.locator("dialog.staff").waitFor();
  await caption(page, "駅員に見せるカード：利用者の言語と日本語を並べて表示", "Show to staff: the user's language and Japanese side by side", 4500);
  await page.locator("dialog.staff").getByRole("button", { name: "Close" }).click();
  await page.waitForTimeout(400);

  const en = await page.goto(`${base}/#now`).then(() => page.locator(".situation p").first().innerText().catch(() => ""));
  await setLang(page, "zh-Hans");
  const zh = await nowSituation(page, en);
  await page.locator(".situation").first().evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" })).catch(() => {});
  await caption(page, "運行情報は8言語で説明。中国語（簡体字）では…", "Status explained in 8 languages. Simplified Chinese…", 4000);
  await setLang(page, "ja-easy");
  await nowSituation(page, zh);
  await page.locator(".situation").first().evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" })).catch(() => {});
  await caption(page, "やさしい日本語でも。AIの文には印を付け、事業者の原文を必ず並べます", "…and easy Japanese. AI text is labelled; the operator's original is always shown", 4500);
  await setLang(page, "en");

  await page.goto(`${base}/#about`);
  await page.locator(".gaps-table").waitFor({ timeout: 30000 });
  await page.locator(".gaps").evaluate((el) => el.scrollIntoView({ block: "start", behavior: "smooth" }));
  await page.waitForTimeout(1200);
  await caption(page, "「データの空白」：段差を確かめられない乗換え508組を、Project LINKSの輸送密度で並べます", "Data gaps: 508 unverified transfers, ordered by Project LINKS transport density", 5500);
  await caption(page, "次に歩行空間データを整えると多くの人に効く乗換えの一覧。迂回の順位には使いません", "Where new walking data would help the most people. It never changes route ranking", 5000);
  await smoothScroll(page, await page.evaluate(() => document.body.scrollHeight), 1500);
  await caption(page, "どの画面も下に、出典・データの時点・問い合わせ先・注意書き", "Every view ends with sources, data time, contact and disclaimer", 4500);
  await card(
    page,
    [
      ["Detour Tokyo", 50, 800],
      ["detour-tokyo.shotaro-takakura.workers.dev", 28, 600],
      ["無料・登録不要・スマートフォン対応 / Free, no sign-up, works on phones", 22, 500],
    ],
    4000,
  );
}

let exitCode = 0;
try {
  await mkdir(outDir, { recursive: true });
  const tmp = join(outDir, ".video-tmp-live");
  await rm(tmp, { recursive: true, force: true });
  // Warm the explanation cache for the languages shown, so the film has no dead time while the model writes.
  for (const language of ["en", "zh-Hans", "ja-easy"]) {
    const res = await fetch(`${base}/api/explain`, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "detour-tokyo-demo" },
      body: JSON.stringify({ lineIds: [], language, profile: "none" }),
      signal: AbortSignal.timeout(120_000),
    }).catch((e) => ({ ok: false, status: String(e) }));
    console.log(`warm ${language}: ${res.ok ? "ok" : res.status}`);
  }
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: SIZE, locale: "en-US", colorScheme: "light", recordVideo: { dir: tmp, size: SIZE } });
    const page = await context.newPage();
    await walkthrough(page);
    await context.close();
  } finally {
    await browser.close();
  }
  const [video] = (await readdir(tmp)).filter((f) => f.endsWith(".webm"));
  if (!video) throw new Error("no video was written");
  const out = join(outDir, "detour-tokyo-live.webm");
  await rename(join(tmp, video), out);
  await rm(tmp, { recursive: true, force: true });
  console.log(`record-demo-live: wrote ${out}`);
} catch (e) {
  console.error(e);
  exitCode = 1;
}
process.exit(exitCode);
