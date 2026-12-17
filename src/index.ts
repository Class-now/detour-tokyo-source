import { type Env, usesFixtures } from "./env";
import { busData, facilitiesData, gapsData, graphData, loadTrainStatus, stationIndex, stationsData } from "./data";
import { orderByCount, orderByWeight } from "./gaps";
import { searchStations } from "./search";
import { findRoutes, RouteError, type Profile } from "./route";
import { explain, isLanguage, type AiRunner } from "./explain";
import { cacheFor } from "./cache";
import { buildMeta } from "./meta";

const PROFILES: Profile[] = ["none", "stroller", "wheelchair"];

/** "2026-12-10 09:38" in Japan time. */
function jst(iso: string): string {
  const d = new Date(Date.parse(iso) + 9 * 3600_000);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 16).replace("T", " ");
}

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { "content-type": "application/json; charset=utf-8", ...init.headers },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({ ok: true, source: usesFixtures(env, stationsData.source) ? "sample" : "odpt" });
    }

    if (url.pathname === "/api/meta") {
      return json(buildMeta(env), { headers: { "cache-control": "public, max-age=300" } });
    }

    if (url.pathname === "/api/gaps") {
      // Transfers without a step-free verdict. Default order: Project LINKS transport density; ?links=off: by count only.
      const off = url.searchParams.get("links") === "off" || !gapsData.links.used;
      const items = off ? orderByCount(gapsData.items).map(({ weight: _w, ...g }) => g) : orderByWeight(gapsData.items);
      return json({ ...gapsData, order: off ? "count" : "links", items }, { headers: { "cache-control": "public, max-age=300" } });
    }

    if (url.pathname === "/api/status") {
      return json(await loadTrainStatus(env));
    }

    if (url.pathname === "/api/stations") {
      const q = (url.searchParams.get("q") ?? "").slice(0, 64);
      return json({ source: stationsData.source, builtAt: stationsData.builtAt, results: searchStations(stationIndex(), q) });
    }

    if (url.pathname === "/api/route") {
      const from = url.searchParams.get("from") ?? "";
      const to = url.searchParams.get("to") ?? "";
      const profile = url.searchParams.get("profile") ?? "none";
      if (!from || !to || !PROFILES.includes(profile as Profile)) {
        return json({ error: "from, to and profile (none, stroller, wheelchair) are required" }, { status: 400 });
      }
      const status = await loadTrainStatus(env);
      try {
        const result = findRoutes(
          { stations: stationsData, graph: graphData, facilities: facilitiesData, bus: busData },
          { from, to, profile: profile as Profile, showAll: url.searchParams.get("showAll") === "1", statuses: status.items },
        );
        return json({ source: status.source, label: status.label, ...result });
      } catch (e) {
        if (e instanceof RouteError) return json({ error: e.message }, { status: 404 });
        throw e;
      }
    }

    if (url.pathname === "/api/explain") {
      if (request.method !== "POST") return json({ error: "use POST" }, { status: 405, headers: { allow: "POST" } });
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid JSON" }, { status: 400 });
      }
      const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
      const lineIds = b.lineIds ?? [];
      const profile = b.profile ?? "none";
      if (
        !Array.isArray(lineIds) ||
        lineIds.length > 50 ||
        !lineIds.every((id) => typeof id === "string" && id.length <= 128) ||
        !isLanguage(b.language) ||
        !PROFILES.includes(profile as Profile)
      ) {
        return json(
          { error: "lineIds (string array), language (en, ja, ja-easy, zh-Hans, zh-Hant, ko, vi, th, es) and profile are required" },
          { status: 400 },
        );
      }
      const status = await loadTrainStatus(env);
      const result = await explain(
        { lineIds: lineIds as string[], route: b.route, language: b.language, profile: profile as Profile },
        {
          statuses: status.items,
          stations: stationsData,
          facilities: facilitiesData,
          ai: env.AI as unknown as AiRunner | undefined,
          cache: cacheFor(env),
        },
      );
      return json({ source: status.source, label: status.label, ...result });
    }

    if (url.pathname.startsWith("/api/")) {
      return json({ error: "not found" }, { status: 404 });
    }

    const page = await env.ASSETS.fetch(request);
    // The footer's data time is in the static HTML too, so it reads without JavaScript (the client refreshes it).
    if (!(page.headers.get("content-type") ?? "").includes("text/html")) return page;
    return new HTMLRewriter()
      .on("#foot-built", { element: (el) => void el.setInnerContent(`データの時点：駅・路線のデータ ${jst(stationsData.builtAt)}（日本時間）作成。運行情報は画面を開いた時に取得します。`) })
      .transform(page);
  },
} satisfies ExportedHandler<Env>;
