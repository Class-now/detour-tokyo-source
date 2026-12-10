// GET /api/meta: what the page needs to label ids from the other endpoints (operator, line and
// station names, line colours), plus the data source, the static-data build time and the contact
// address for questions about this app.

import { type Env, usesFixtures } from "./env";
import { facilitiesData, stationsData } from "./data";
import type { FacilitiesFile, StationsFile } from "./network";
import type { Multi } from "./odpt-parse";
import { groupName } from "./search";

export interface Meta {
  source: "sample" | "odpt";
  /** When data/*.json was built (the fetch time of static data, guideline §2.2.1). */
  builtAt: string;
  contactEmail: string;
  operators: { id: string; name: Multi }[];
  railways: { id: string; operator: string; name: Multi; lineCode?: string; color?: string }[];
  /** Station id or interchange group id to name, group and station code. */
  stations: Record<string, { name: Multi; group: string; code?: string; railway?: string }>;
}

export function metaFrom(stations: StationsFile, facilities: FacilitiesFile | undefined, env: Env): Meta {
  const names: Meta["stations"] = {};
  for (const s of stations.stations) {
    names[s.id] = { name: s.name, group: s.group, code: s.code, railway: s.railway };
    names[s.group] ??= { name: s.name, group: s.group };
  }
  for (const [group, f] of Object.entries(facilities?.stations ?? {})) names[group] = { name: f.name, group };
  const members = new Map<string, { name: Multi }[]>();
  for (const s of stations.stations) members.set(s.group, [...(members.get(s.group) ?? []), s]);
  for (const [group, list] of members) if (names[group]) names[group] = { ...names[group]!, name: groupName(list) };
  return {
    source: usesFixtures(env, stations.source) ? "sample" : "odpt",
    builtAt: stations.builtAt,
    contactEmail: env.CONTACT_EMAIL,
    operators: stations.operators,
    railways: stations.railways.map((r) => ({ id: r.id, operator: r.operator, name: r.name, lineCode: r.lineCode, color: r.color })),
    stations: names,
  };
}

export function buildMeta(env: Env): Meta {
  return metaFrom(stationsData, facilitiesData, env);
}
