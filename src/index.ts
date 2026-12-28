import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { processFeed } from "./processor.ts";

const OUTPUT_DIR = "output";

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

const { state, review } = processFeed(rawEvents);

const emails = state.emails_generated;
saveJson("emails.json", emails);
saveJson("review.json", review);
console.log(`${Object.keys(emails).length} emails, ${review.length} for review. Saved to ${OUTPUT_DIR}/`);

/**
 * Saves data as readable JSON in the output folder, replacing the last run's file.
 *
 * Example: saveJson("review.json", []) -> output/review.json containing []
 */
function saveJson(fileName: string, data: unknown): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(`${OUTPUT_DIR}/${fileName}`, JSON.stringify(data, null, 2) + "\n");
}
