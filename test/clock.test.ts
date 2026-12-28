import { describe, expect, it } from "vitest";
import { advanceClock, digestDateFor, digestSendTime, immediateSendTime } from "../src/clock.ts";

describe("advanceClock", () => {
  it("starts at the first event, moves forward, and ignores late events", () => {
    expect(advanceClock(null, "2026-12-02T14:00:00Z")).toBe("2026-12-02T14:00:00Z");
    expect(advanceClock("2026-12-02T14:00:00Z", "2026-12-02T15:00:00Z")).toBe("2026-12-02T15:00:00Z");
    expect(advanceClock("2026-12-02T14:00:00Z", "2026-12-01T15:00:00Z")).toBe("2026-12-02T14:00:00Z");
  });
});

describe("daily digest", () => {
  it("switches to the next day's digest at exactly 7pm ET", () => {
    expect(digestDateFor("2026-12-02T23:59:59Z")).toBe("2026-12-02");
    expect(digestDateFor("2026-12-03T00:00:00Z")).toBe("2026-12-03");
  });

  it("rolls over the end of a year", () => {
    expect(digestDateFor("2027-01-01T00:30:00Z")).toBe("2027-01-01");
  });

  it("goes out at 7pm ET in winter and summer", () => {
    expect(digestSendTime("2026-12-02")).toBe("2026-12-03T00:00:00Z");
    expect(digestSendTime("2026-07-02")).toBe("2026-07-02T23:00:00Z");
  });

  it("goes out at 7pm ET on the days the clocks change", () => {
    expect(digestSendTime("2026-03-08")).toBe("2026-03-08T23:00:00Z");
    expect(digestSendTime("2026-11-01")).toBe("2026-11-02T00:00:00Z");
  });
});

describe("immediateSendTime", () => {
  it("sends right away between 9am and 7pm ET", () => {
    expect(immediateSendTime("2026-12-03T14:00:00Z")).toBe("2026-12-03T14:00:00Z");
    expect(immediateSendTime("2026-12-03T23:59:59Z")).toBe("2026-12-03T23:59:59Z");
  });

  it("holds the two late-night problems in events.json until 9am ET", () => {
    expect(immediateSendTime("2026-12-03T04:12:40Z")).toBe("2026-12-03T14:00:00Z"); // 11:12pm ET
    expect(immediateSendTime("2026-12-05T02:31:09Z")).toBe("2026-12-05T14:00:00Z"); // 9:31pm ET
  });

  it("holds early-morning emails until 9am the same day", () => {
    expect(immediateSendTime("2026-12-03T10:00:00Z")).toBe("2026-12-03T14:00:00Z"); // 5am ET
  });
});
