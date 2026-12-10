import { describe, expect, it } from "vitest";
import { servedStatuses } from "../src/data";
import type { TrainStatus } from "../src/odpt-parse";

const item = (railway: string | undefined, operator: string): TrainStatus =>
  ({ id: `odpt.TrainInformation:${railway ?? operator}`, operator, railway, state: "suspended", text: { ja: "見合わせ" }, date: "2026-12-10T09:00:00+09:00", transferRailways: [] }) as unknown as TrainStatus;

describe("train status on the Tokyo board", () => {
  it("drops lines the app does not route on and names jre-is as JR East", () => {
    const out = servedStatuses(
      [item("odpt.Railway:JR-East.Yamanote", "odpt.Operator:jre-is"), item("odpt.Railway:JR-East.BanetsuWest", "odpt.Operator:jre-is"), item(undefined, "odpt.Operator:Tokyu")],
      new Set(["odpt.Railway:JR-East.Yamanote"]),
    );
    expect(out.map((s) => s.railway)).toEqual(["odpt.Railway:JR-East.Yamanote", undefined]);
    expect(out[0]!.operator).toBe("odpt.Operator:JR-East");
  });
});
