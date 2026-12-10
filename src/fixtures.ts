// Synthetic sample data (fixtures/odpt/, see its README) used when no ODPT key is configured.
// Everything served from here is labelled "sample data".

import operatorJson from "../fixtures/odpt/operator.json";
import railwayJson from "../fixtures/odpt/railway.json";
import stationJson from "../fixtures/odpt/station.json";
import facilityJson from "../fixtures/odpt/station-facility.json";
import trainInformationJson from "../fixtures/odpt/train-information.json";
import stationTimetableJson from "../fixtures/odpt/station-timetable.json";
import travelTimesJson from "../fixtures/odpt/travel-times.json";
import {
  parseOperators,
  parseRailways,
  parseStationFacilities,
  parseStations,
  parseStationTimetables,
  parseTrainInformation,
  type TrainStatus,
} from "./odpt-parse";
import { buildNetwork, type Network } from "./network";

export const SAMPLE_LABEL = "sample data";

export const fixtureRaw = {
  operators: operatorJson as unknown[],
  railways: railwayJson as unknown[],
  stations: stationJson as unknown[],
  facilities: facilityJson as unknown[],
  trainInformation: trainInformationJson as unknown[],
  stationTimetables: stationTimetableJson as unknown[],
  travelTimes: travelTimesJson as { railway: string; from: string; to: string; minutes: number }[],
};

export function fixtureTrainInformation(): TrainStatus[] {
  return parseTrainInformation(fixtureRaw.trainInformation);
}

export function fixtureStationTimetables() {
  return parseStationTimetables(fixtureRaw.stationTimetables);
}

/** The network built from the fixtures, as scripts/build-data.mjs writes it without keys. */
export function fixtureNetwork(builtAt = "2026-11-10T08:15:00+09:00"): Network {
  return buildNetwork({
    source: "fixtures",
    builtAt,
    operators: parseOperators(fixtureRaw.operators),
    railways: parseRailways(fixtureRaw.railways),
    stations: parseStations(fixtureRaw.stations),
    facilities: parseStationFacilities(fixtureRaw.facilities),
    travelTimes: fixtureRaw.travelTimes,
  });
}
