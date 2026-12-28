import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { processFeed } from "../src/processor.ts";

// Times are on Dec 2, 2026 unless a full timestamp is given. 15:00Z is 10am ET.
let nextId = 0;
function event(type: string, time: string, data: object = {}, extra: object = {}) {
  return {
    event_id: `evt_${nextId++}`,
    order_id: "ord_1",
    customer_id: "cus_1",
    type,
    occurred_at: time.includes("T") ? time : `2026-12-02T${time}:00Z`,
    data,
    ...extra,
  };
}
const item = (id: string, format = "VHS") => ({ item_id: id, format, label: "" });
const broken = (id: string) => ({ ...item(id), reason: "tape_broken_repairing" });
const emailIds = (events: unknown[]) => Object.keys(processFeed(events).state.emails_generated);
const reasons = (events: unknown[]) => processFeed(events).review.map((r) => r.reason);

describe("stage events", () => {
  it("emails each stage right away, except the quality check", () => {
    const { state } = processFeed([
      event("box_received", "15:00"),
      event("items_counted", "16:00", { counts: { VHS: 1 } }),
      event("order_quality_checked", "17:00"),
      event("order_ready", "18:00"),
      event("box_shipped_back", "19:00"),
    ]);
    expect(Object.keys(state.emails_generated)).toEqual([
      "ord_1:box_received",
      "ord_1:items_counted",
      "ord_1:order_ready",
      "ord_1:box_shipped_back",
    ]);
    expect(state.emails_generated["ord_1:box_received"]!.scheduled_time).toBe("2026-12-02T15:00:00Z");
  });

  it("ignores duplicates without flagging them", () => {
    const received = event("box_received", "15:00");
    const { state, review } = processFeed([received, received]);
    expect(Object.keys(state.emails_generated)).toEqual(["ord_1:box_received"]);
    expect(review).toEqual([]);
  });

  it("creates an order from any stage and sends nothing for an earlier one arriving late", () => {
    expect(
      emailIds([event("items_counted", "16:00", { counts: { VHS: 1 } }), event("box_received", "15:00")]),
    ).toEqual(["ord_1:items_counted"]);
  });

  it("times a late event's email from now, not from when it happened", () => {
    const { state } = processFeed([
      event("box_received", "18:00", {}, { order_id: "ord_2" }),
      event("box_received", "15:00"),
    ]);
    expect(state.emails_generated["ord_1:box_received"]!.scheduled_time).toBe("2026-12-02T18:00:00Z");
  });

  it("keeps late counts without emailing them", () => {
    const { state } = processFeed([
      event("order_ready", "16:00"),
      event("items_counted", "15:00", { counts: { VHS: 3 } }),
    ]);
    expect(Object.keys(state.emails_generated)).toEqual(["ord_1:order_ready"]);
    expect(state.orders.ord_1!.itemsCounted).toEqual({ VHS: 3 });
  });
});

describe("digests", () => {
  it("batches a day's items into one email at 7pm ET, even on the last day", () => {
    const { state } = processFeed([
      event("item_digitized", "15:00", item("a")),
      event("item_digitized", "16:00", item("b")),
    ]);
    expect(Object.keys(state.emails_generated)).toEqual(["ord_1:digest:2026-12-02"]);
    expect(state.emails_generated["ord_1:digest:2026-12-02"]).toMatchObject({
      scheduled_time: "2026-12-03T00:00:00Z",
      status: "sent",
      content: { subject: "2 items digitized (order 1)" },
    });
  });

  it("puts an item that arrives after its digest went out into the next one", () => {
    const { state } = processFeed([
      event("item_digitized", "15:00", item("a")),
      event("item_digitized", "2026-12-03T15:00:00Z", item("b")), // closes Dec 2
      event("item_digitized", "16:00", item("c")), // happened Dec 2, arrives Dec 3
    ]);
    expect(state.emails_generated["ord_1:digest:2026-12-02"]!.content.body).toContain("1 VHS tape.");
    expect(state.emails_generated["ord_1:digest:2026-12-03"]!.content.body).toBe(
      "We've digitized 2 VHS tapes since your last update.\n\nSo far, that makes 3 items.",
    );
  });

  it("reports a quality check if the order isn't ready by 7pm", () => {
    expect(emailIds([event("order_quality_checked", "15:00")])).toEqual(["ord_1:digest:2026-12-02"]);
  });

  it("drops progress once the order is ready", () => {
    expect(emailIds([event("item_digitized", "15:00", item("a")), event("order_ready", "16:00")])).toEqual([
      "ord_1:order_ready",
    ]);
  });

  it("keeps a customer's two orders apart", () => {
    expect(
      emailIds([
        event("item_digitized", "15:00", item("a")),
        event("item_digitized", "15:00", item("a"), { order_id: "ord_2" }),
      ]),
    ).toEqual(["ord_1:digest:2026-12-02", "ord_2:digest:2026-12-02"]);
  });
});

describe("items needing attention", () => {
  const problemId = "ord_1:item_needs_attention:a";

  it("emails during the day and resolves once digitized", () => {
    const { state } = processFeed([
      event("item_needs_attention", "15:00", broken("a")),
      event("item_digitized", "17:00", item("a")),
    ]);
    expect(Object.keys(state.emails_generated)).toEqual([problemId, "ord_1:digest:2026-12-02"]);
    expect(state.orders.ord_1!.itemsNeedAttention.a!.status).toBe("Resolved");
  });

  it("cancels an email held overnight if the item is fixed before 9am ET", () => {
    expect(
      emailIds([
        event("item_needs_attention", "2026-12-03T04:00:00Z", broken("a")), // 11pm ET
        event("item_digitized", "2026-12-03T13:00:00Z", item("a")), // 8am ET
      ]),
    ).toEqual(["ord_1:digest:2026-12-03"]);
  });

  it("sends nothing if the item is already digitized or the order is ready", () => {
    expect(
      emailIds([event("item_digitized", "16:00", item("a")), event("item_needs_attention", "15:00", broken("a"))]),
    ).toEqual(["ord_1:digest:2026-12-02"]);
    expect(
      emailIds([event("order_ready", "16:00"), event("item_needs_attention", "15:00", broken("a"))]),
    ).toEqual(["ord_1:order_ready"]);
  });
});

describe("events for review", () => {
  const counted = (counts: object) => event("items_counted", "15:00", { counts });

  it.each([
    ["bad shape", [event("box_lost", "15:00")], "unknown event type: box_lost"],
    ["wrong customer", [event("box_received", "15:00"), event("order_ready", "16:00", {}, { customer_id: "cus_2" })], "customer_id does not match the order"],
    ["uncounted format", [counted({ VHS: 1 }), event("item_digitized", "16:00", item("a", "MiniDV"))], "more MiniDV items than were counted"],
    ["too many of a format", [counted({ VHS: 1 }), event("item_digitized", "16:00", item("a")), event("item_digitized", "16:00", item("b"))], "more VHS items than were counted"],
    ["late counts that are too low", [event("item_digitized", "16:00", item("a")), counted({ VHS: 0 })], "more VHS items than were counted"],
    ["second count", [counted({ VHS: 1 }), counted({ VHS: 2 })], "order was already counted"],
    ["item digitized twice", [event("item_digitized", "15:00", item("a")), event("item_digitized", "16:00", item("a"))], "item was already digitized"],
    ["second problem", [event("item_needs_attention", "15:00", broken("a")), event("item_needs_attention", "16:00", broken("a"))], "item already has a problem recorded"],
  ])("flags: %s", (_name, events, reason) => {
    expect(reasons(events)).toEqual([reason]);
  });

  it("counts a broken-then-digitized item once", () => {
    expect(
      reasons([
        counted({ VHS: 1 }),
        event("item_needs_attention", "16:00", broken("a")),
        event("item_digitized", "17:00", item("a")),
      ]),
    ).toEqual([]);
  });
});

describe("events.json", () => {
  it("produces exactly the 17 emails we planned", () => {
    const events: unknown[] = JSON.parse(readFileSync(new URL("../events.json", import.meta.url), "utf8"));
    const { state, review } = processFeed(events);

    expect(review).toEqual([]);
    expect(state.seen_events.size).toBe(126);
    expect(Object.keys(state.orders.ord_1043!.itemsDigitized)).toHaveLength(96);
    expect(Object.values(state.emails_generated).every((e) => e.status === "sent")).toBe(true);
    expect(Object.keys(state.emails_generated).sort()).toEqual([
      "ord_1042:digest:2026-12-02",
      "ord_1042:digest:2026-12-03",
      "ord_1042:box_shipped_back",
      "ord_1042:item_needs_attention:itm_3",
      "ord_1042:items_counted",
      "ord_1042:order_ready",
      "ord_1043:box_received",
      "ord_1043:digest:2026-12-04",
      "ord_1043:digest:2026-12-05",
      "ord_1043:digest:2026-12-06",
      "ord_1043:item_needs_attention:itm_88",
      "ord_1043:items_counted",
      "ord_2001:box_received",
      "ord_2001:box_shipped_back",
      "ord_2001:digest:2026-12-01",
      "ord_2001:items_counted",
      "ord_2001:order_ready",
    ].sort());
  });
});
