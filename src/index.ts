import { readFileSync } from "node:fs";
import type { OrderEvent, ReviewEntry } from "./types.ts";
import { validateEvent } from "./validate.ts";

const path = process.argv[2];
if (!path) {
  console.error("Usage: npm run process -- <events.json>");
  process.exit(1);
}

const rawEvents: unknown = JSON.parse(readFileSync(path, "utf8"));
if (!Array.isArray(rawEvents)) {
  console.error(`${path} should contain a list of events`);
  process.exit(1);
}

const events: OrderEvent[] = [];
const review: ReviewEntry[] = [];
for (const raw of rawEvents) {
  const result = validateEvent(raw);
  if (result.ok) events.push(result.event);
  else review.push({ reason: result.reason, event: raw });
}

// TODO (steps 4-6): process the events and write the output files.
console.log(`${events.length} valid events, ${review.length} for review`);
