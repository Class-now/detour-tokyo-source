// Detour Tokyo page: Now (status board), My trip (routes with step-free verdicts), Settings, About.
// Vanilla DOM; every data string goes in through textContent, never innerHTML.

import type { Meta } from "../meta";
import type { TrainStatus } from "../odpt-parse";
import type { ExplainResult, StatusTranslation } from "../explain";
import type { Profile, Route, RouteResult, TransferStep, Leg } from "../route";
import type { StationMatch } from "../search";
import type { Evidence, StepFree } from "../network";
import { LANGS, LANG_NAMES, LANG_TAGS, detectLang, isLang, joinStations, t, type Key, type Lang } from "./i18n";
import { Names, STATE_ICONS, avoidLabels, linesList, pickName, routeVerdict, stationOnLine, stopsLabel, staffCard, staffCardText, tokyoDateTime, tokyoTime, transfersLabel, unconfirmedStations, type State } from "./format";
import { LINKS_CREDIT, LINKS_PACKAGE_URL, orderByCount, orderByWeight, type GapItem, type GapReason, type GapsFile } from "../gaps";

// ---------- state ----------

interface Settings {
  lang: Lang;
  profile: Profile;
  large: boolean;
}

interface StatusPayload {
  source: "sample" | "odpt";
  label?: string;
  items: TrainStatus[];
}

interface TripState {
  from?: StationMatch;
  to?: StationMatch;
  profile: Profile;
  showAll: boolean;
  result?: RouteResult;
  error?: string;
  loading?: boolean;
}

const SETTINGS_KEY = "detour-tokyo:settings";
const REFRESH_MS = 60_000;
const PROFILES: Profile[] = ["none", "stroller", "wheelchair"];
const STATE_ORDER: Record<State, number> = { suspended: 0, delayed: 1, unknown: 2, normal: 3 };
/** The repository is private for now, so the link would 404. Set to true once it is public. */
const SHOW_SOURCE_LINK = false;
const SOURCE_URL = "https://github.com/Class-now/detour-tokyo-source";
const GAPS_TOP = 10;

function loadSettings(): Settings {
  const fallback: Settings = { lang: detectLang(navigator.languages ?? [navigator.language]), profile: "none", large: false };
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<Settings>;
    return {
      lang: isLang(s.lang) ? s.lang : fallback.lang,
      profile: PROFILES.includes(s.profile as Profile) ? (s.profile as Profile) : "none",
      large: s.large === true,
    };
  } catch {
    return fallback;
  }
}

const settings = loadSettings();
let meta: Meta | undefined;
let names: Names | undefined;
let status: StatusPayload | undefined;
let statusError = false;
/** When /api/status last answered (ISO), shown in the footer. */
let statusFetchedAt: string | undefined;
type GapsPayload = GapsFile & { order?: "links" | "count" };
let gaps: GapsPayload | "loading" | "error" | undefined;
let explained: ExplainResult | undefined;
let operatorFilter = "";
let previousStates = new Map<string, State>();
const trip: TripState = { profile: settings.profile, showAll: false };
const routeExplanations = new Map<number, ExplainResult["explanation"] | "loading" | "error">();

function saveSettings(): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // private mode: settings last for this visit only
  }
}

const L = (key: Key, vars?: Record<string, string | number>) => t(settings.lang, key, vars);

// ---------- DOM helpers ----------

type Child = Node | string | false | null | undefined;
type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === "function") el.addEventListener(k.replace(/^on/, ""), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  add(el, ...children);
  return el;
}

/** Appends children. (Element.append is typed by @cloudflare/workers-types' HTMLRewriter Element here.) */
function add(parent: Node, ...children: Child[]): void {
  for (const c of children) {
    if (c === false || c === null || c === undefined) continue;
    parent.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
}

function announce(text: string): void {
  const el = document.getElementById("announcer");
  if (!el) return;
  el.textContent = "";
  window.setTimeout(() => (el.textContent = text), 50);
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status}`);
  return (await res.json()) as T;
}

// ---------- shared pieces ----------

function stateBadge(state: State): HTMLElement {
  return h("span", { class: `badge state-${state}` }, h("span", { "aria-hidden": "true", class: "icon" }, STATE_ICONS[state]), " ", L(state));
}

const ACCESS_ICONS: Record<StepFree, string> = { "step-free": "♿", "one-side": "◐", stairs: "⚠", unknown: "?" };
const ACCESS_KEYS: Record<StepFree, Key> = { "step-free": "stepFree", "one-side": "oneSideBadge", stairs: "stairs", unknown: "unknownAccess" };

/** Verdict badge. "one-side" names the stations whose exit is unconfirmed, with operator and line (池袋 of JR or of 東武). */
function accessBadge(v: StepFree, unconfirmed: readonly string[] = [], key?: Key): HTMLElement {
  const known = (ACCESS_KEYS as Record<string, Key | undefined>)[v] ? v : "unknown";
  let label: string;
  if (known === "one-side") {
    const stations = unconfirmed.map((id) => (names ? stationOnLine(id, names, settings.lang) : id));
    label = stations.length > 0 ? L("oneSideBadge", { station: joinStations(stations) }) : L("unknownAccess");
  } else {
    label = L(key ?? ACCESS_KEYS[known]);
  }
  return h("span", { class: `badge access-${known}` }, h("span", { "aria-hidden": "true", class: "icon" }, ACCESS_ICONS[known]), " ", label);
}

/**
 * A route's verdict covers its transfers only: "乗換えは段差なし" when every transfer is proven, and no
 * verdict at all for a through ride (the boarding and alighting stations are not checked).
 */
function routeBadge(route: Route): HTMLElement | null {
  const v = routeVerdict(route);
  return v ? accessBadge(v.stepFree, unconfirmedStations(route.transfers), v.key) : null;
}

/** Why a transfer is not confirmed step-free, when the route says so. */
const ACCESS_REASON_KEYS: Record<string, Key> = {
  "no-station-data": "reasonNoStationData",
  "no-bus-street": "reasonNoBusStreet",
  "no-street-network": "gapNoStreetNetwork",
  "no-exit-data": "gapNoExitData",
  "street-steps": "gapStreetSteps",
};

function accessReason(tr: TransferStep): HTMLElement | null {
  const reason = (tr as { reason?: unknown }).reason;
  if (tr.stepFree === "step-free" || typeof reason !== "string") return null;
  const key = ACCESS_REASON_KEYS[reason];
  return key ? h("p", { class: "access-reason" }, L(key)) : null;
}

function lineChip(railwayId: string): HTMLElement {
  const r = names?.railway(railwayId);
  const color = r?.color && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : "#777777";
  return h("span", { class: "line-chip", style: `--line:${color}`, "aria-hidden": "true" }, r?.lineCode ?? "");
}

function byLabel(by: "ai" | "template" | "operator"): HTMLElement {
  if (by === "ai") return h("p", { class: "ai-label" }, h("span", { "aria-hidden": "true" }, "🤖 "), L("aiLabel"));
  if (by === "operator") return h("p", { class: "src-label" }, L("operatorEn"));
  return h("p", { class: "src-label" }, L("templateLabel"));
}

function sampleBanner(): HTMLElement | null {
  if (meta?.source !== "sample" && status?.source !== "sample") return null;
  return h("p", { class: "sample", role: "note" }, h("strong", {}, "SAMPLE"), " ", L("sample"));
}

// ---------- Now ----------

async function loadStatus(): Promise<void> {
  try {
    status = await getJson<StatusPayload>("/api/status");
    statusError = false;
    statusFetchedAt = new Date().toISOString();
    renderFooter();
  } catch {
    statusError = true;
  }
  const changes: string[] = [];
  const next = new Map<string, State>();
  for (const s of status?.items ?? []) {
    next.set(s.id, s.state);
    const before = previousStates.get(s.id);
    if (before && before !== s.state && s.railway) changes.push(L("statusChanged", { line: names?.line(s.railway, settings.lang) ?? s.id, state: L(s.state) }));
  }
  previousStates = next;
  if (changes.length > 0) announce(changes.join(". "));
  // The board shows as soon as the status is in; the AI explanation (several seconds) is added when it arrives.
  void loadExplanation().then(() => {
    if (currentView() === "now") render();
  });
}

async function loadExplanation(): Promise<void> {
  try {
    explained = await getJson<ExplainResult>("/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lineIds: [], language: settings.lang, profile: settings.profile }),
    });
  } catch {
    explained = undefined;
  }
}

function lastUpdated(items: TrainStatus[]): string | undefined {
  const times = items.map((s) => Date.parse(s.date)).filter((n) => !Number.isNaN(n));
  if (times.length === 0) return undefined;
  return tokyoTime(new Date(Math.max(...times)).toISOString());
}

function statusCard(s: TrainStatus, tr: StatusTranslation | undefined): HTMLElement {
  const lineId = s.railway ?? s.id;
  // Operator-wide notices (西武's "池袋線・西武有楽町線…" has no single railway) are titled with the operator.
  const lineName = s.railway && names ? names.line(s.railway, settings.lang) : names ? names.operator(s.operator, settings.lang) : tr ? pickName(tr.line, settings.lang) : s.id;
  const lineJa = s.railway && names ? names.lineJa(s.railway) : (tr?.line.ja ?? "");
  const details: Child[] = [];
  if (s.delayMinutes !== undefined) details.push(h("li", {}, L("delayUpTo", { n: s.delayMinutes })));
  const resume = tokyoTime(s.resumeEstimate);
  if (resume) details.push(h("li", {}, L("resumeAround", { time: resume })));
  const translated =
    tr?.translated && tr.translated.text !== s.text.ja
      ? h("div", { class: "translated", lang: LANG_TAGS[tr.translated.language] }, h("p", {}, tr.translated.text), byLabel(tr.translated.by))
      : settings.lang === "en" && s.text.en
        ? h("div", { class: "translated", lang: "en" }, h("p", {}, s.text.en), byLabel("operator"))
        : null;
  const updated = tokyoTime(s.date);
  return h(
    "li",
    { class: `status-card state-${s.state}`, "data-line": lineId, "data-state": s.state },
    h("div", { class: "status-head" }, lineChip(lineId), h("h3", {}, lineName, lineJa && lineJa !== lineName ? h("span", { class: "ja", lang: "ja" }, ` ${lineJa}`) : null), stateBadge(s.state)),
    details.length > 0 ? h("ul", { class: "details" }, ...details) : null,
    translated,
    h("div", { class: "original" }, h("p", { class: "original-label" }, L("original")), h("p", { lang: "ja" }, s.text.ja ?? s.text.en ?? "")),
    updated ? h("p", { class: "meta-line" }, h("time", { datetime: s.date }, L("updated", { time: updated })), " · ", names?.operator(s.operator, settings.lang) ?? "") : null,
  );
}

/** Lines in a state, by name (operator-wide notices by operator), without repeats. */
function linesIn(state: State): string[] {
  const out: string[] = [];
  for (const s of status?.items ?? []) {
    if (s.state !== state) continue;
    const name = s.railway ? (names?.line(s.railway, settings.lang) ?? s.railway) : (names?.operator(s.operator, settings.lang) ?? s.operator);
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

/** The invitation above the board: which lines are suspended (or only delayed), stated from the status. */
function nowCtaText(): string {
  if (!status || statusError) return L("nowCta");
  const suspended = linesIn("suspended");
  if (suspended.length > 0) return L("nowCtaSuspended", { lines: linesList(suspended, settings.lang) });
  const delayed = linesIn("delayed");
  if (delayed.length > 0) return L("nowCtaDelayed", { lines: linesList(delayed, settings.lang) });
  return L("nowCtaNone");
}

function renderNow(root: HTMLElement): void {
  add(root, h("h2", { tabindex: "-1" }, L("navNow")));
  // The first action, before the board: find a step-free detour (the trip view), said from the live status.
  add(root, h("div", { class: "now-cta" }, h("p", {}, nowCtaText()), h("a", { class: "cta", href: "#trip" }, L("nowCtaButton"))));
  if (!status) {
    add(root, h("p", { role: "status" }, statusError ? L("error") : L("loading")));
    return;
  }
  const operators = [...new Set(status.items.map((s) => s.operator))];
  const select = h(
    "select",
    {
      id: "operator",
      onchange: (e: Event) => {
        operatorFilter = (e.target as HTMLSelectElement).value;
        render();
      },
    },
    h("option", { value: "" }, L("allOperators")),
    ...operators.map((o) => h("option", { value: o, selected: o === operatorFilter }, names?.operator(o, settings.lang) ?? o)),
  );
  const updated = lastUpdated(status.items);
  add(root, 
    h(
      "div",
      { class: "toolbar" },
      h("label", { for: "operator" }, L("operator")),
      select,
      h(
        "button",
        {
          type: "button",
          onclick: async () => {
            await loadStatus();
            render();
            const time = lastUpdated(status?.items ?? []);
            if (time) announce(L("updated", { time }));
          },
        },
        L("refresh"),
      ),
      updated ? h("span", { class: "updated" }, L("updated", { time: updated })) : null,
    ),
  );
  if (statusError) add(root, h("p", { class: "error", role: "alert" }, L("error")));

  if (explained) {
    add(root, 
      h(
        "section",
        { class: "situation", "aria-labelledby": "situation-h" },
        h("h3", { id: "situation-h" }, L("situation")),
        h("p", { lang: LANG_TAGS[explained.explanation.language] }, explained.explanation.text),
        byLabel(explained.explanation.by),
      ),
    );
  }

  const translations = new Map((explained?.statuses ?? []).map((s) => [s.id, s]));
  const items = status.items
    .filter((s) => !operatorFilter || s.operator === operatorFilter)
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || (a.railway ?? a.id).localeCompare(b.railway ?? b.id));
  if (items.every((s) => s.state === "normal")) add(root, h("p", {}, L("allNormal")));
  add(root, h("ul", { class: "status-list", "aria-label": L("navNow") }, ...items.map((s) => statusCard(s, translations.get(s.id)))));
}

// ---------- My trip ----------

function stationLabel(m: StationMatch): string {
  const codes = m.stations.map((s) => s.code).filter(Boolean).join(" ");
  const name = pickName(m.name, settings.lang);
  const ja = m.name.ja && m.name.ja !== name ? ` ${m.name.ja}` : "";
  return `${name}${ja}${codes ? ` (${codes})` : ""}`;
}

/** Accessible combobox (ARIA 1.2 list autocomplete) backed by /api/stations. */
function stationCombo(key: "from" | "to"): HTMLElement {
  const id = `${key}-input`;
  const listId = `${key}-list`;
  const hintId = `${key}-hint`;
  let options: StationMatch[] = [];
  let active = -1;
  let timer: number | undefined;
  let seq = 0;
  const input = h("input", {
    id,
    type: "text",
    role: "combobox",
    autocomplete: "off",
    spellcheck: "false",
    "aria-autocomplete": "list",
    "aria-expanded": "false",
    "aria-controls": listId,
    "aria-describedby": hintId,
    value: trip[key] ? stationLabel(trip[key]!) : "",
  });
  const list = h("ul", { id: listId, role: "listbox", class: "listbox", hidden: true, "aria-label": L(key) });

  const close = () => {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  };
  const choose = (m: StationMatch) => {
    trip[key] = m;
    input.value = stationLabel(m);
    close();
  };
  const paint = () => {
    list.replaceChildren(
      ...(options.length === 0
        ? [h("li", { class: "no-match", role: "option", "aria-disabled": "true" }, L("noMatch"))]
        : options.map((m, i) =>
            h(
              "li",
              {
                id: `${listId}-${i}`,
                role: "option",
                "aria-selected": i === active ? "true" : "false",
                class: i === active ? "active" : "",
                onmousedown: (e: Event) => {
                  e.preventDefault();
                  choose(m);
                },
              },
              stationLabel(m),
            ),
          )),
    );
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (active >= 0) input.setAttribute("aria-activedescendant", `${listId}-${active}`);
    else input.removeAttribute("aria-activedescendant");
  };
  input.addEventListener("input", () => {
    trip[key] = undefined;
    window.clearTimeout(timer);
    const q = input.value.trim();
    if (!q) {
      close();
      return;
    }
    timer = window.setTimeout(async () => {
      const mine = ++seq;
      try {
        const res = await getJson<{ results: StationMatch[] }>(`/api/stations?q=${encodeURIComponent(q)}`);
        if (mine !== seq) return;
        options = res.results;
        active = options.length > 0 ? 0 : -1;
        paint();
      } catch {
        close();
      }
    }, 150);
  });
  input.addEventListener("keydown", (e) => {
    if (list.hidden && e.key === "ArrowDown" && options.length > 0) {
      paint();
      return;
    }
    if (list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (options.length === 0) return;
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      paint();
    } else if (e.key === "Enter") {
      if (active >= 0 && options[active]) {
        e.preventDefault();
        choose(options[active]!);
      }
    } else if (e.key === "Escape") {
      close();
    }
  });
  input.addEventListener("blur", () => window.setTimeout(close, 100));

  return h(
    "div",
    { class: "combo" },
    h("label", { for: id }, L(key)),
    input,
    h("p", { id: hintId, class: "hint" }, L("stationHint")),
    list,
  );
}

async function searchRoutes(): Promise<void> {
  if (!trip.from || !trip.to) {
    trip.error = L("pickStations");
    trip.result = undefined;
    render();
    document.getElementById("trip-error")?.focus();
    return;
  }
  trip.loading = true;
  trip.error = undefined;
  routeExplanations.clear();
  render();
  const q = new URLSearchParams({ from: trip.from.group, to: trip.to.group, profile: trip.profile });
  if (trip.showAll) q.set("showAll", "1");
  try {
    trip.result = await getJson<RouteResult>(`/api/route?${q}`);
  } catch {
    trip.result = undefined;
    trip.error = L("error");
  }
  trip.loading = false;
  render();
  document.getElementById("results-h")?.focus();
}

function evidenceText(e: Evidence, owner?: string): string {
  const kind: Record<Evidence["kind"], Key> = { elevator: "elevator", escalator: "escalator", toilet: "toilet", stairs: "stairsEv", link: "link", other: "other" };
  // A station's own data on a step-free entrance (written as "<station> 段差なしの出入口 <entrances>").
  // The operator goes first so 池袋 of JR and 池袋 of 東武 are not confused.
  const exit = e.place?.match(/^(.*?) 段差なしの出入口 (.*)$/);
  if (exit) {
    const railway = owner ? names?.railwayOf(owner) : undefined;
    const op = railway ? names?.operatorOf(railway) : undefined;
    const opName = op ? `${names!.operator(op, settings.lang)} ` : "";
    return `${L("exitEv")}: ${opName}${exit[1]} ${exit[2]}`;
  }
  return `${L(kind[e.kind] ?? "other")}${e.place ? `: ${e.place}` : ""}`;
}

function legItem(leg: Leg): HTMLElement {
  if (!names) return h("li", {});
  if (leg.kind === "bus") {
    return h(
      "li",
      { class: "leg bus" },
      h("span", { class: "line-chip bus-chip", "aria-hidden": "true" }, "🚌"),
      h("div", {}, h("p", { class: "leg-line" }, L("bus", { name: leg.name }), h("span", { class: "ja", lang: "ja" }, ` → ${leg.headsign}`)), h("p", {}, `${names.station(leg.fromGroup, settings.lang)} → ${names.station(leg.toGroup, settings.lang)} · ${L("min", { n: leg.minutes })}`)),
    );
  }
  const stops = leg.stations.length - 1;
  return h(
    "li",
    { class: "leg" },
    lineChip(leg.railway),
    h(
      "div",
      {},
      h("p", { class: "leg-line" }, names.line(leg.railway, settings.lang), h("span", { class: "ja", lang: "ja" }, ` ${names.lineJa(leg.railway)}`)),
      h("p", {}, `${names.station(leg.from, settings.lang)} → ${names.station(leg.to, settings.lang)}`),
      h("p", { class: "meta-line" }, `${stopsLabel(stops, settings.lang)} · ${L("min", { n: leg.minutes })}`, leg.delayMinutes ? ` (${L("delayedLeg", { n: leg.delayMinutes })})` : ""),
    ),
  );
}

/**
 * Which station each step-free-entrance evidence belongs to. The data lists them in transfer order
 * (from, then to) and only for stations whose exit is proven, i.e. not the unconfirmed one.
 */
function exitOwners(tr: TransferStep): (string | undefined)[] {
  const isExit = (e: Evidence) => / 段差なしの出入口 /.test(e.place ?? "");
  if (tr.street) return tr.evidence.map(() => undefined);
  const proven = [tr.from, tr.to].filter((id) => !(tr.unconfirmed ?? []).includes(id));
  const exits = tr.evidence.filter(isExit).length;
  let i = 0;
  return tr.evidence.map((e) => (isExit(e) && exits === proven.length ? proven[i++] : undefined));
}

function transferItem(tr: TransferStep): HTMLElement {
  const at = names?.station(tr.at, settings.lang) ?? tr.at;
  const owners = exitOwners(tr);
  return h(
    "li",
    { class: `transfer access-${tr.stepFree}` },
    h("span", { class: "transfer-icon", "aria-hidden": "true" }, "⇄"),
    h(
      "div",
      {},
      h("p", {}, L(tr.street ? "streetAt" : "changeAt", { station: at }), ` · ${L("min", { n: tr.minutes })}`, tr.estimated ? ` (${L("estimate")})` : ""),
      accessBadge(tr.stepFree, unconfirmedStations([tr])),
      accessReason(tr),
      tr.evidence.length > 0 ? h("ul", { class: "evidence" }, ...tr.evidence.map((e, k) => h("li", { lang: /[぀-ヿ一-鿿]/.test(e.place ?? "") ? "ja" : undefined }, evidenceText(e, owners[k])))) : null,
    ),
  );
}

function routeSteps(route: Route): HTMLElement {
  const steps: HTMLElement[] = [];
  route.legs.forEach((leg, i) => {
    steps.push(legItem(leg));
    const tr = route.transfers[i];
    if (tr && i < route.legs.length - 1) steps.push(transferItem(tr));
  });
  for (const tr of route.transfers.slice(Math.max(0, route.legs.length - 1))) steps.push(transferItem(tr));
  return h("ol", { class: "steps" }, ...steps);
}

function routeCard(route: Route, i: number, result: RouteResult): HTMLElement {
  const exp = routeExplanations.get(i);
  const avoid = names ? avoidLabels(route, names, settings.lang) : [];
  const badge = routeBadge(route);
  return h(
    "li",
    { class: "route-card", "data-stepfree": route.stepFree },
    h(
      "div",
      { class: "route-head" },
      h("h4", {}, L("routeN", { n: i + 1 }), " · ", L("min", { n: route.totalMinutes }), h("span", { class: "muted" }, ` (${L("estimate")})`)),
      h("p", {}, transfersLabel(route.transferCount, settings.lang), badge ? " · " : null, badge),
      ...avoid.map((text) => h("p", { class: "avoids" }, h("span", { "aria-hidden": "true" }, "✓ "), text)),
    ),
    routeSteps(route),
    h(
      "div",
      { class: "actions" },
      h("button", { type: "button", class: "primary", onclick: () => openStaff(route, result) }, L("staff")),
      h("button", { type: "button", onclick: () => explainRoute(route, i) }, L("explain")),
    ),
    exp === "loading"
      ? h("p", { role: "status" }, L("loading"))
      : exp === "error"
        ? h("p", { class: "error", role: "alert" }, L("error"))
        : exp
          ? h("div", { class: "explanation", role: "status" }, h("p", { lang: LANG_TAGS[exp.language] }, exp.text), byLabel(exp.by))
          : null,
  );
}

async function explainRoute(route: Route, i: number): Promise<void> {
  routeExplanations.set(i, "loading");
  render();
  try {
    const res = await getJson<ExplainResult>("/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lineIds: [], route, language: settings.lang, profile: trip.profile }),
    });
    routeExplanations.set(i, res.explanation);
  } catch {
    routeExplanations.set(i, "error");
  }
  render();
}

/** Disruptions on the usual route (the ones staff need to hear about). */
function relevantDisruptions(result: RouteResult) {
  const onNormal = new Set(result.normal?.legs.flatMap((l) => (l.kind === "ride" ? [l.railway] : [])) ?? []);
  return result.disruptions.filter((d) => onNormal.has(d.railway));
}

function openStaff(route: Route | undefined, result: RouteResult): void {
  if (!names) return;
  const card = staffCard({ from: result.from, to: result.to, profile: result.profile, route, disruptions: relevantDisruptions(result) }, names, settings.lang);
  const copyBtn = h("button", { type: "button" }, L("copy"));
  const dialog = h(
    "dialog",
    { class: "staff", "aria-labelledby": "staff-h" },
    h("h2", { id: "staff-h" }, L("staffTitle"), settings.lang === "ja" ? null : h("span", { lang: "ja" }, " / 駅係員の方へ")),
    card.user.length > 0 ? h("div", { class: "card-user", lang: LANG_TAGS[settings.lang] }, ...card.user.map((l) => h("p", {}, l))) : null,
    h("div", { class: "card-ja", lang: "ja" }, ...card.ja.map((l) => h("p", {}, l))),
    h("div", { class: "actions" }, copyBtn, h("button", { type: "button", class: "primary", onclick: () => dialog.close() }, L("close"))),
  );
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(staffCardText(card));
      copyBtn.textContent = L("copied");
      announce(L("copied"));
    } catch {
      // clipboard blocked: the text stays on screen to show
    }
  });
  dialog.addEventListener("close", () => dialog.remove());
  add(document.body, dialog);
  dialog.showModal();
}

function renderResults(): HTMLElement | null {
  if (trip.loading) return h("p", { role: "status" }, L("loading"));
  if (trip.error) return h("p", { id: "trip-error", class: "error", role: "alert", tabindex: "-1" }, trip.error);
  const r = trip.result;
  if (!r || !names) return null;
  const section = h("section", { class: "results", "aria-labelledby": "results-h" }, h("h3", { id: "results-h", tabindex: "-1" }, `${names.station(r.from, settings.lang)} → ${names.station(r.to, settings.lang)}`));
  if (r.normal) {
    const affectedLines = relevantDisruptions(r).map((d) => `${names!.line(d.railway, settings.lang)} (${L(d.state)})`);
    add(section, 
      h(
        "div",
        { class: `usual ${r.affected ? "affected" : "fine"}` },
        h("p", { class: "usual-title" }, h("strong", {}, L("usual")), " · ", L("min", { n: r.normal.totalMinutes }), " · ", r.normal.legs.map((l) => (l.kind === "ride" ? names!.line(l.railway, settings.lang) : L("bus", { name: l.name }))).join(" → ")),
        h("p", {}, r.affected ? h("span", { "aria-hidden": "true" }, "⚠ ") : h("span", { "aria-hidden": "true" }, "✓ "), r.affected ? L("usualAffected", { lines: affectedLines.join(", ") }) : L("usualFine")),
      ),
    );
  }
  // "迂回ルート" only when the usual route is hit; otherwise these are just routes.
  add(section, h("h3", {}, L(r.affected ? "alternatives" : "routesHeading")));
  if (r.routes.length === 0) {
    const wheelchairHidden = r.profile === "wheelchair" && !trip.showAll;
    add(section, h("p", { class: "no-routes" }, wheelchairHidden ? L("noStepFree") : L("noRoutes")));
    if (wheelchairHidden) {
      add(section, 
        h(
          "button",
          {
            type: "button",
            onclick: () => {
              trip.showAll = true;
              void searchRoutes();
            },
          },
          L("showAllRoutes"),
        ),
      );
    }
    add(section, h("div", { class: "actions" }, h("button", { type: "button", class: "primary", onclick: () => openStaff(undefined, r) }, L("staff"))));
  } else {
    add(section, h("ol", { class: "route-list" }, ...r.routes.map((route, i) => routeCard(route, i, r))));
  }
  add(section, h("p", { class: "hint scope" }, L("stepFreeScope")));
  return section;
}

function profileFieldset(name: string, value: Profile, onChange: (p: Profile) => void): HTMLElement {
  const labels: Record<Profile, Key> = { none: "profileNone", stroller: "profileStroller", wheelchair: "profileWheelchair" };
  const icons: Record<Profile, string> = { none: "🚶", stroller: "👶", wheelchair: "♿" };
  return h(
    "fieldset",
    { class: "profile" },
    h("legend", {}, L("profile")),
    ...PROFILES.map((p) =>
      h(
        "label",
        { class: "radio" },
        h("input", { type: "radio", name, value: p, checked: p === value, onchange: () => onChange(p) }),
        h("span", { "aria-hidden": "true" }, `${icons[p]} `),
        L(labels[p]),
      ),
    ),
  );
}

function renderTrip(root: HTMLElement): void {
  add(root, h("h2", { tabindex: "-1" }, L("navTrip")));
  const form = h(
    "form",
    {
      class: "trip-form",
      onsubmit: (e: Event) => {
        e.preventDefault();
        void searchRoutes();
      },
    },
    h(
      "div",
      { class: "stations" },
      stationCombo("from"),
      h(
        "button",
        {
          type: "button",
          class: "swap",
          "aria-label": L("swap"),
          title: L("swap"),
          onclick: () => {
            [trip.from, trip.to] = [trip.to, trip.from];
            render();
          },
        },
        "⇅",
      ),
      stationCombo("to"),
    ),
    profileFieldset("trip-profile", trip.profile, (p) => {
      trip.profile = p;
    }),
    h(
      "label",
      { class: "check" },
      h("input", {
        type: "checkbox",
        id: "show-all",
        checked: trip.showAll,
        onchange: (e: Event) => {
          trip.showAll = (e.target as HTMLInputElement).checked;
        },
      }),
      " ",
      L("showAll"),
    ),
    h("button", { type: "submit", class: "primary big" }, L("search")),
  );
  add(root, form);
  const results = renderResults();
  if (results) add(root, results);
}

// ---------- Settings ----------

function renderSettings(root: HTMLElement): void {
  add(root, 
    h("h2", { tabindex: "-1" }, L("navSettings")),
    h(
      "div",
      { class: "field" },
      h("label", { for: "lang" }, L("language"), " / Language"),
      h(
        "select",
        {
          id: "lang",
          onchange: async (e: Event) => {
            const v = (e.target as HTMLSelectElement).value;
            if (!isLang(v)) return;
            settings.lang = v;
            saveSettings();
            applySettings();
            explained = undefined; // never show the previous language's explanation under the new language's headings
            render();
            await loadExplanation();
            render();
            document.getElementById("lang")?.focus();
          },
        },
        ...LANGS.map((l) => h("option", { value: l, selected: l === settings.lang, lang: LANG_TAGS[l] }, LANG_NAMES[l])),
      ),
    ),
    profileFieldset("settings-profile", settings.profile, (p) => {
      settings.profile = p;
      trip.profile = p;
      saveSettings();
    }),
    h(
      "label",
      { class: "check" },
      h("input", {
        type: "checkbox",
        id: "large",
        checked: settings.large,
        onchange: (e: Event) => {
          settings.large = (e.target as HTMLInputElement).checked;
          saveSettings();
          applySettings();
        },
      }),
      " ",
      L("largeText"),
    ),
    h("p", { class: "hint" }, L("saved")),
  );
}

// ---------- About ----------

function renderAbout(root: HTMLElement): void {
  const email = meta?.contactEmail ?? "";
  const builtDate = tokyoDateTime(meta?.builtAt) ?? "";
  const operators = (meta?.operators ?? []).map((o) => o.name.ja ?? o.name.en ?? o.id);
  add(root,
    h("h2", { tabindex: "-1" }, L("aboutTitle")),
    h("p", {}, L("aboutWhat")),
    h("p", {}, L("stepFreeScope")),
    h("p", { class: "notice" }, L("aboutNotOfficial")),
    h("p", {}, L("aboutAi")),
    h("h3", {}, L("aboutContact")),
    h("p", {}, L("aboutContactNote"), " ", email ? h("a", { href: `mailto:${email}` }, email) : null),
    h(
      "p",
      { lang: "ja", class: "odpt-notice" },
      "本アプリケーションが利用する公共交通データは、公共交通オープンデータセンターにおいて提供されるものです。公共交通事業者により提供されたデータを元にしていますが、必ずしも正確・完全なものとは限りません。本アプリケーションの表示内容について、公共交通事業者への直接の問合せは行わないでください。本アプリケーションに関するお問い合わせは、以下のメールアドレスにお願いします。",
      h("br", {}),
      email ? h("a", { href: `mailto:${email}` }, email) : null,
    ),
    renderGaps(),
    h("h3", {}, L("aboutData")),
    h(
      "ul",
      { class: "credits" },
      h("li", {}, "Data: 公共交通オープンデータセンター / ODPT (", h("a", { href: "https://www.odpt.org/" }, "odpt.org"), ") — train information, stations, railways, timetables."),
      h("li", { lang: "ja" }, "このアプリは、以下の著作物を改変して利用しています。東京都交通局、運行情報・駅情報・時刻表・バス関連情報、クリエイティブ・コモンズ・ライセンス 表示4.0国際（", h("a", { href: "https://creativecommons.org/licenses/by/4.0/deed.ja" }, "https://creativecommons.org/licenses/by/4.0/deed.ja"), "）"),
      h("li", {}, "東京地下鉄株式会社（東京メトロ） — 公共交通オープンデータ基本ライセンス"),
      h("li", { lang: "ja" }, "出典：歩行空間ナビゲーションデータプラットフォームオープンデータサイト（", h("a", { href: "https://ckan.hokonavi.go.jp/" }, "https://ckan.hokonavi.go.jp/"), "）を Detour Tokyo が加工して作成（都営大江戸線の駅と駅周辺の歩行空間ネットワークデータ）"),
      h("li", { lang: "ja" }, "JR東日本 駅構内ネットワークデータ（歩行空間ネットワークデータの仕様、公共交通オープンデータチャレンジ限定ライセンス）を Detour Tokyo が加工して作成（駅のエレベーターが結ぶ階）"),
      h("li", { lang: "ja" }, LINKS_CREDIT, "（", h("a", { href: LINKS_PACKAGE_URL }, LINKS_PACKAGE_URL), "）"),
      operators.length > 0 ? h("li", {}, `${L("aboutOperators")}: `, h("span", { lang: "ja" }, operators.join("・"))) : null,
      meta?.source === "sample" ? h("li", {}, L("aboutSampleBuilt", { time: builtDate })) : h("li", {}, L("aboutBuilt", { time: builtDate })),
    ),
    SHOW_SOURCE_LINK ? h("p", {}, h("a", { href: SOURCE_URL }, L("aboutSource"))) : null,
  );
}

// ---------- Data gaps (About) ----------

const GAP_REASON_KEYS: Record<GapReason, Key> = {
  "no-station-data": "gapNoStationData",
  "no-street-network": "gapNoStreetNetwork",
  "no-exit-data": "gapNoExitData",
  "street-steps": "gapStreetSteps",
};

async function loadGaps(): Promise<void> {
  gaps = "loading";
  try {
    gaps = await getJson<GapsPayload>("/api/gaps");
  } catch {
    gaps = "error";
  }
  if (currentView() === "about") render();
}

function gapLines(g: GapItem): HTMLElement {
  return h(
    "span",
    { class: "gap-lines" },
    lineChip(g.railways[0]),
    " ",
    names?.line(g.railways[0], settings.lang) ?? g.railways[0],
    " ⇄ ",
    lineChip(g.railways[1]),
    " ",
    names?.line(g.railways[1], settings.lang) ?? g.railways[1],
  );
}

function gapDensity(g: GapItem, fmt: Intl.NumberFormat): HTMLElement {
  const cell = h("td", { class: "num" }, g.weight !== undefined ? fmt.format(g.weight) : "—");
  const missing = g.railways.filter((_, i) => g.densities[i] === null);
  if (g.weight !== undefined && missing.length === 1) {
    const op = names?.railway(missing[0]!)?.operator;
    const opName = op ? (names?.operator(op, settings.lang) ?? op) : missing[0]!;
    add(cell, h("br", {}), h("small", { class: "gap-note" }, L("gapsNoLineValue", { operator: opName })));
  }
  return cell;
}

function renderGaps(): HTMLElement {
  const section = h("section", { class: "gaps", "aria-labelledby": "gaps-title" }, h("h3", { id: "gaps-title" }, L("gapsTitle")));
  if (gaps === undefined) void loadGaps();
  if (gaps === undefined || gaps === "loading") {
    add(section, h("p", {}, L("loading")));
    return section;
  }
  if (gaps === "error") {
    add(section, h("p", {}, L("error")));
    return section;
  }
  const g = gaps;
  const fmt = new Intl.NumberFormat(LANG_TAGS[settings.lang]);
  const weighted = g.links.used;
  const ordered = weighted ? orderByWeight(g.items) : orderByCount(g.items);
  const rows = ordered.slice(0, GAPS_TOP);
  add(
    section,
    h("p", {}, L("gapsIntro", {
        evidenced: fmt.format(g.counts.evidenced),
        stepFree: fmt.format(g.counts.stepFree),
        bothEnds: fmt.format(g.counts.bothEnds),
        inStation: fmt.format(g.counts.inStation),
        pairs: fmt.format(g.counts.unknownPairs),
      })),
    h("p", { class: "hint" }, L(weighted ? "gapsOrderLinks" : "gapsOrderCount")),
    h(
      "div",
      { class: "table-wrap" },
      h(
        "table",
        { class: "gaps-table" },
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", { scope: "col" }, "#"),
            h("th", { scope: "col" }, L("gapsStation")),
            h("th", { scope: "col" }, L("gapsLines")),
            weighted ? h("th", { scope: "col" }, L("gapsDensity")) : null,
            h("th", { scope: "col" }, L("gapsReason")),
          ),
        ),
        h(
          "tbody",
          {},
          ...rows.map((r, i) =>
            h(
              "tr",
              {},
              h("td", { class: "num" }, String(i + 1)),
              h("td", {}, names?.station(r.group, settings.lang) ?? r.group),
              h("td", {}, gapLines(r)),
              weighted ? gapDensity(r, fmt) : null,
              h("td", {}, L(GAP_REASON_KEYS[r.reason])),
            ),
          ),
        ),
      ),
    ),
    weighted && g.counts.unknownPairs > g.counts.weightedPairs
      ? h("p", { class: "hint" }, L("gapsNoWeight", { n: fmt.format(g.counts.unknownPairs - g.counts.weightedPairs) }))
      : null,
    (g.exitGaps ?? []).some((x) => x.unlock > 0)
      ? h(
          "div",
          { class: "gaps-exits" },
          h("p", {}, L("gapsExits")),
          h("ul", {}, ...(g.exitGaps ?? []).filter((x) => x.unlock > 0).map((x) => h("li", {}, `${names?.operator(x.operator, settings.lang) ?? x.operator}: ${fmt.format(x.unlock)}`))),
        )
      : null,
    h("p", { class: "hint" }, L("gapsFull", { top: rows.length, n: fmt.format(g.items.length) }), " ", h("a", { href: "/api/gaps" }, "/api/gaps")),
    weighted ? h("p", { class: "hint", lang: "ja" }, LINKS_CREDIT) : null,
  );
  return section;
}

// ---------- shell ----------

type View = "now" | "trip" | "settings" | "about";
const VIEWS: View[] = ["now", "trip", "settings", "about"];
const VIEW_KEYS: Record<View, Key> = { now: "navNow", trip: "navTrip", settings: "navSettings", about: "navAbout" };

function currentView(): View {
  const v = location.hash.replace(/^#\/?/, "");
  return (VIEWS as string[]).includes(v) ? (v as View) : "now";
}

function applySettings(): void {
  document.documentElement.lang = LANG_TAGS[settings.lang];
  document.documentElement.classList.toggle("large", settings.large);
}

function renderShell(): void {
  const tagline = document.getElementById("tagline");
  if (tagline) tagline.textContent = L("tagline");
  const nav = document.getElementById("nav");
  if (nav) {
    const view = currentView();
    nav.replaceChildren(
      h("ul", {}, ...VIEWS.map((v) => h("li", {}, h("a", { href: `#${v}`, "aria-current": v === view ? "page" : undefined }, L(VIEW_KEYS[v]))))),
    );
  }
  const banner = document.getElementById("banner");
  if (banner) banner.replaceChildren(...[sampleBanner()].filter((x): x is HTMLElement => x !== null));
  renderFooter();
}

function setText(id: string, text: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

/** The footer is static HTML (readable without JS); this fills in the language, the times and the contact address. */
function renderFooter(): void {
  const footer = document.getElementById("footer");
  if (!footer) return;
  footer.setAttribute("lang", LANG_TAGS[settings.lang]);
  setText("foot-sources-label", L("footSources"));
  const built = tokyoDateTime(meta?.builtAt);
  if (built) setText("foot-built", L("footBuilt", { time: built }));
  const fetched = tokyoDateTime(statusFetchedAt);
  setText("foot-fetched", fetched ? L("footFetched", { time: fetched }) : "");
  setText("foot-contact-label", L("footContact"));
  const email = meta?.contactEmail;
  const link = document.getElementById("foot-email");
  if (email && link) {
    link.setAttribute("href", `mailto:${email}`);
    link.textContent = email;
  }
  setText("foot-disclaimer", L("footDisclaimer"));
  const about = document.querySelector("#foot-about a");
  if (about) about.textContent = L("aboutTitle");
}

function render(): void {
  renderShell();
  const root = document.getElementById("app");
  if (!root) return;
  const focused = document.activeElement?.id;
  root.replaceChildren();
  const view = currentView();
  if (view === "now") renderNow(root);
  else if (view === "trip") renderTrip(root);
  else if (view === "settings") renderSettings(root);
  else renderAbout(root);
  if (focused) document.getElementById(focused)?.focus();
}

async function main(): Promise<void> {
  applySettings();
  render();
  window.addEventListener("hashchange", () => {
    render();
    document.querySelector<HTMLElement>("#app h2")?.focus();
  });
  try {
    meta = await getJson<Meta>("/api/meta");
    names = new Names(meta);
  } catch {
    // names fall back to ids
  }
  await loadStatus();
  render();
  window.setInterval(async () => {
    if (document.hidden) return;
    await loadStatus();
    if (currentView() === "now") render();
  }, REFRESH_MS);
}

void main();
