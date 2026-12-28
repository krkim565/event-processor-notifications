import { STAGES, type OrderEvent } from "./types.ts";

export type ValidationResult =
  | { ok: true; event: OrderEvent }
  | { ok: false; reason: string };

/**
 * Checks the shape of one raw event. Checks that depend on the rest of the
 * order (e.g. "more items than we counted") belong in the processor.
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

function bad(reason: string): ValidationResult {
  return { ok: false, reason };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isCounts(value: unknown): value is Record<string, number> {
  if (!isObject(value)) return false;
  const counts = Object.values(value);
  return counts.length > 0 && counts.every((n) => Number.isInteger(n) && (n as number) >= 0);
}

function isUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value)) return false;
  const date = new Date(value);
  // Round-trip so impossible dates like Feb 30 don't quietly become Mar 2.
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 19) === value.slice(0, 19);
}
