import { describe, expect, it } from "vitest";
import { digestContent, immediateContent } from "../src/emails.ts";
import type { Order, OrderEvent, PendingItem } from "../src/types.ts";

const vhs = (label = "") => ({ format: "VHS", label });
const problem = (status: PendingItem["status"], label = ""): PendingItem => ({
  item_id: "a", ...vhs(label), reason: "cannot_play_mold", status,
});
const order = (changes: Partial<Order> = {}): Order => ({
  customer_id: "cus_1",
  order_stage: null,
  itemsCounted: {},
  itemsDigitized: {},
  itemsNeedAttention: {},
  pendingDigest: [],
  qualityCheckPending: false,
  ...changes,
});
const event = (type: string, data: object = {}) =>
  ({ event_id: "e", order_id: "ord_1042", customer_id: "cus_1", type, occurred_at: "2026-12-02T15:00:00Z", data }) as OrderEvent;

describe("immediate emails", () => {
  it.each(["box_received", "order_ready", "box_shipped_back"])("names the order: %s", (type) => {
    expect(immediateContent(event(type), order()).subject).toContain("(order 1042)");
  });

  it("lists what was counted, with correct plurals and no zero counts", () => {
    const counts = { VHS: 4, "8mm film": 1, photos: 2, MiniDV: 0, Betamax: 1 };
    expect(immediateContent(event("items_counted", { counts }), order()).body).toContain(
      "4 VHS tapes, 1 reel of 8mm film, 2 batches of photos, and 1 Betamax item.",
    );
  });

  it.each([
    ["tape_broken_repairing", "Wedding", "We're repairing “Wedding” (order 1042)"],
    ["cannot_play_mold", "", "We can't play one of your VHS tapes (order 1042)"],
    ["some_new_code", "Wedding", "An update about “Wedding” (order 1042)"],
  ])("explains %s without showing the code", (reason, label, subject) => {
    const content = immediateContent(event("item_needs_attention", { item_id: "a", ...vhs(label), reason }), order());
    expect(content.subject).toBe(subject);
    expect(content.body).not.toContain(reason);
    expect(content.body).toContain(label ? "your VHS tape “Wedding”" : "one of your VHS tapes");
  });

  it("says which items are missing when the order is ready, unless they were fixed", () => {
    const body = (status: PendingItem["status"]) =>
      immediateContent(event("order_ready"), order({ itemsNeedAttention: { a: problem(status) } })).body;
    expect(body("Pending")).toContain("Not included, because of the problems we found: one of your VHS tapes.");
    expect(body("Resolved")).not.toContain("Not included");
  });
});

describe("digests", () => {
  it("shows progress and labels", () => {
    expect(
      digestContent("ord_1042", order({
        itemsCounted: { VHS: 4 },
        itemsDigitized: { a: vhs("Beach '91"), b: vhs() },
        pendingDigest: ["a", "b"],
      })),
    ).toEqual({
      subject: "2 of 4 items digitized (order 1042)",
      body: "We've digitized 2 VHS tapes, including “Beach '91”.\n\nSo far, that makes 2 of 4 items.",
    });
  });

  it("leads with a fixed item, and says when everything is done", () => {
    expect(
      digestContent("ord_1042", order({
        itemsCounted: { VHS: 2 },
        itemsDigitized: { a: vhs("Wedding"), b: vhs() },
        itemsNeedAttention: { a: problem("Resolved", "Wedding") },
        pendingDigest: ["b", "a"],
      })).body,
    ).toBe(
      "Good news about “Wedding”: it needed extra care, and it's now digitized.\n\n" +
        "We've digitized 1 VHS tape since your last update.\n\nThat's everything in your box.",
    );
  });

  it("can report only a quality check", () => {
    const content = digestContent("ord_1042", order({ qualityCheckPending: true }));
    expect(content.subject).toBe("Your order passed our quality checks (order 1042)");
    expect(content.body).toMatch(/^Your whole order has passed/);
  });
});
