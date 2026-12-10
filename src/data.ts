// Runtime access to the data layer: the network files built by scripts/build-data.mjs
// (data/*.json including the data-gaps table, gitignored, rebuilt by `npm run build`) and train status from ODPT or fixtures.

import stationsJson from "../data/stations.json";
import graphJson from "../data/graph.json";
import facilitiesJson from "../data/facilities.json";
import busJson from "../data/bus.json";
import gapsJson from "../data/gaps.json";
import { type Env, usesFixtures } from "./env";
import { cacheFor } from "./cache";
import { OdptClient, type OdptClientOptions } from "./odpt";
import { fixtureTrainInformation, SAMPLE_LABEL } from "./fixtures";
import type { BusFile, FacilitiesFile, GraphFile, StationsFile } from "./network";
import type { GapsFile } from "./gaps";
import type { TrainStatus } from "./odpt-parse";
import { buildIndex, type StationIndex } from "./search";

export const stationsData = stationsJson as unknown as StationsFile;
export const graphData = graphJson as unknown as GraphFile;
export const facilitiesData = facilitiesJson as unknown as FacilitiesFile;
export const busData = busJson as unknown as BusFile;
export const gapsData = gapsJson as unknown as GapsFile;

let index: StationIndex | undefined;
export function stationIndex(): StationIndex {
  index ??= buildIndex(stationsData.stations);
  return index;
}

export interface StatusResult {
  source: "sample" | "odpt";
  label?: string;
  items: TrainStatus[];
  skipped: { operator: string; reason: string }[];
}

/** Train status: live from ODPT when a key is configured, otherwise the labelled fixtures. */
export async function loadTrainStatus(env: Env, options: OdptClientOptions = {}, dataSource: string = stationsData.source): Promise<StatusResult> {
  if (usesFixtures(env, dataSource)) return { source: "sample", label: SAMPLE_LABEL, items: fixtureTrainInformation(), skipped: [] };
  const client = new OdptClient(env, { cache: cacheFor(env), ...options });
  const { items, skipped } = await client.trainInformation();
  return { source: "odpt", items: servedStatuses(items, servedRailways()), skipped };
}

let served: Set<string> | undefined;
function servedRailways(): Set<string> {
  served ??= new Set(graphData.edges.flatMap((e) => (e.kind === "ride" ? [e.railway] : [])));
  return served;
}

/**
 * Keeps the lines this app routes on. JR East publishes its whole network (磐越西線, 五能線 …), which would
 * otherwise top the Tokyo board; its train information also names the operator "jre-is", shown as JR East.
 * Items without a railway (operator-wide notices) stay.
 */
export function servedStatuses(items: TrainStatus[], railways: Set<string>): TrainStatus[] {
  return items
    .filter((s) => !s.railway || railways.size === 0 || railways.has(s.railway))
    .map((s) => (s.operator === "odpt.Operator:jre-is" ? { ...s, operator: "odpt.Operator:JR-East" } : s));
}
