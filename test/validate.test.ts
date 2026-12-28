import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateEvent } from "../src/validate.ts";

const digitized = {
  event_id: "evt_1",
  order_id: "ord_1",
  customer_id: "cus_1",
  type: "item_digitized",
  occurred_at: "2026-12-02T14:10:00Z",
  data: { item_id: "itm_1", format: "VHS", label: "Christmas 1994" },
};

describe("validateEvent", () => {
  it("accepts every event in events.json", () => {
    const events: unknown[] = JSON.parse(
      readFileSync(new URL("../events.json", import.meta.url), "utf8"),
    );
    expect(events).toHaveLength(134);
    expect(events.filter((e) => !validateEvent(e).ok)).toEqual([]);
  });

  it("accepts a blank label", () => {
    const event = { ...digitized, data: { ...digitized.data, label: "" } };
    expect(validateEvent(event).ok).toBe(true);
  });

  it.each([
    ["a non-object", null, "event is not an object"],
    ["a missing event_id", { ...digitized, event_id: undefined }, "missing or invalid event_id"],
    ["an unknown type", { ...digitized, type: "box_lost" }, "unknown event type: box_lost"],
    ["a built-in property name as type", { ...digitized, type: "toString" }, "unknown event type: toString"],
    ["a non-UTC time", { ...digitized, occurred_at: "2026-12-02T14:10:00-05:00" }, "missing or invalid occurred_at"],
    ["an impossible date", { ...digitized, occurred_at: "2026-02-30T14:10:00Z" }, "missing or invalid occurred_at"],
    ["missing data", { ...digitized, data: undefined }, "missing or invalid data"],
    ["an item without an id", { ...digitized, data: { format: "VHS", label: "" } }, "missing or invalid data.item_id"],
    ["a problem without a reason", { ...digitized, type: "item_needs_attention" }, "missing or invalid data.reason"],
    ["a negative count", { ...digitized, type: "items_counted", data: { counts: { VHS: -1 } } }, "missing or invalid data.counts"],
  ])("rejects %s", (_name, event, reason) => {
    expect(validateEvent(event)).toEqual({ ok: false, reason });
  });
});
