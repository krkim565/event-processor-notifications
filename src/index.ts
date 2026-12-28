import { readFileSync } from "node:fs";
import { processFeed } from "./processor.ts";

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

// TODO (step 6): write these to output/ instead of printing them.
for (const email of Object.values(state.emails_generated)) {
  console.log(`--- ${email.scheduled_time} (${email.notification_type}) to ${email.customer_id}`);
  console.log(`${email.content.subject}\n\n${email.content.body}\n`);
}
console.log(`${Object.keys(state.emails_generated).length} emails, ${review.length} for review`);
