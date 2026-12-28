import { STAGES, type OrderEvent } from "./types.ts";

export type ValidationResult =
  | { ok: true; event: OrderEvent }
  | { ok: false; reason: string };

/**
 * Checks the shape of one raw event. Checks that depend on the rest of the
 * order (e.g. "more items than we counted") belong in the processor.
 *
 * Example: an event with type "box_lost"
 *   -> { ok: false, reason: "unknown event type: box_lost" }
 */
export function validateEvent(raw: unknown): ValidationResult {
  if (!isObject(raw)) return bad("event is not an object");

  for (const field of ["event_id", "order_id", "customer_id", "type"]) {
    if (!isNonEmptyString(raw[field])) return bad(`missing or invalid ${field}`);
  }
  if (!isUtcTimestamp(raw.occurred_at)) return bad("missing or invalid occurred_at");
  if (!isObject(raw.data)) return bad("missing or invalid data");

  const type = raw.type as string;
  const problem = findDataProblem(type, raw.data);
  if (problem) return bad(problem);

  return { ok: true, event: raw as OrderEvent };
}

/**
 * Checks that `data` has the fields its event type needs. Returns what's wrong,
 * or null if it's fine. Unknown event types are caught here too.
 *
 * Example: findDataProblem("items_counted", {}) -> "missing or invalid data.counts"
 * Example: findDataProblem("box_received", {})  -> null
 */
function findDataProblem(type: string, data: Record<string, unknown>): string | null {
  switch (type) {
    case "items_counted":
      return isCounts(data.counts) ? null : "missing or invalid data.counts";

    case "item_digitized":
    case "item_needs_attention":
      if (!isNonEmptyString(data.item_id)) return "missing or invalid data.item_id";
      if (!isNonEmptyString(data.format)) return "missing or invalid data.format";
      // Labels are often blank in the real feed, so an empty string is fine.
      if (typeof data.label !== "string") return "missing or invalid data.label";
      if (type === "item_needs_attention" && !isNonEmptyString(data.reason)) {
        return "missing or invalid data.reason";
      }
      return null;

    default:
      return Object.hasOwn(STAGES, type) ? null : `unknown event type: ${type}`;
  }
}

/**
 * Builds a failed result, to keep the checks above to one line each.
 *
 * Example: bad("missing data") -> { ok: false, reason: "missing data" }
 */
function bad(reason: string): ValidationResult {
  return { ok: false, reason };
}

/**
 * True for plain objects. JavaScript also calls null and arrays "object", so
 * those are ruled out.
 *
 * Example: isObject({ a: 1 }) -> true, isObject([1]) -> false, isObject(null) -> false
 */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * True for text with at least one non-space character.
 *
 * Example: isNonEmptyString("VHS") -> true, isNonEmptyString("  ") -> false
 */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * True for a non-empty set of format counts, all whole numbers of 0 or more.
 *
 * Example: isCounts({ VHS: 8, MiniDV: 2 }) -> true, isCounts({ VHS: -1 }) -> false
 */
function isCounts(value: unknown): value is Record<string, number> {
  if (!isObject(value)) return false;
  const counts = Object.values(value);
  return counts.length > 0 && counts.every((n) => Number.isInteger(n) && (n as number) >= 0);
}

/**
 * True for a real date and time in UTC, which must end in "Z".
 *
 * Example: isUtcTimestamp("2026-12-02T14:10:00Z")      -> true
 * Example: isUtcTimestamp("2026-12-02T14:10:00-05:00") -> false (not UTC)
 * Example: isUtcTimestamp("2026-02-30T14:10:00Z")      -> false (no Feb 30)
 */
function isUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value)) return false;
  const date = new Date(value);
  // Round-trip so impossible dates like Feb 30 don't quietly become Mar 2.
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 19) === value.slice(0, 19);
}
