/**
 * All time rules live here. Inputs and outputs are UTC timestamps; the rules
 * are in Eastern time, using the real time zone so daylight saving is handled.
 */

const TIME_ZONE = "America/New_York";
const DIGEST_HOUR = 19; // digests go out at 7pm ET
const MORNING_HOUR = 9; // emails held overnight go out at 9am ET

/**
 * Returns the new current time after an event. Time only moves forward: a late
 * event never turns the clock back.
 *
 * Example: current 2pm, event at 3pm -> 3pm
 * Example: current 2pm, event at 1pm -> 2pm
 */
export function advanceClock(current: string | null, occurredAt: string): string {
  if (current === null) return occurredAt;
  return Date.parse(occurredAt) > Date.parse(current) ? occurredAt : current;
}

/**
 * Returns the Eastern date of the next digest. From 7pm ET on, that's tomorrow's.
 *
 * Example: digestDateFor("2026-12-02T23:59:59Z") -> "2026-12-02" (6:59pm ET)
 * Example: digestDateFor("2026-12-03T00:00:00Z") -> "2026-12-03" (7:00pm ET on Dec 2)
 */
export function digestDateFor(time: string): string {
  const { date, hour } = toEastern(time);
  return hour >= DIGEST_HOUR ? nextDay(date) : date;
}

/**
 * Returns the UTC time a date's digest goes out: 7pm ET that day.
 *
 * Example: digestSendTime("2026-12-02") -> "2026-12-03T00:00:00Z"
 */
export function digestSendTime(date: string): string {
  return easternToUtc(date, DIGEST_HOUR);
}

/**
 * Returns the UTC time an "immediate" email goes out: right away during the day,
 * or the next 9am ET if it's between 7pm and 9am ET.
 *
 * Example: immediateSendTime("2026-12-03T17:30:00Z") -> same time (12:30pm ET)
 * Example: immediateSendTime("2026-12-03T04:12:40Z") -> "2026-12-03T14:00:00Z"
 *          (11:12pm ET on Dec 2, held until 9am ET on Dec 3)
 */
export function immediateSendTime(time: string): string {
  const { date, hour } = toEastern(time);
  if (hour >= DIGEST_HOUR) return easternToUtc(nextDay(date), MORNING_HOUR);
  if (hour < MORNING_HOUR) return easternToUtc(date, MORNING_HOUR);
  return time;
}

// Reads a time as Eastern, on a 24-hour clock. Used by toEastern.
const easternFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

/**
 * Converts a UTC time to its Eastern date and hour (0-23).
 *
 * Example: toEastern("2026-12-03T04:12:40Z") -> { date: "2026-12-02", hour: 23 }
 */
function toEastern(time: string): { date: string; hour: number } {
  const parts = easternFormat.formatToParts(new Date(time));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/**
 * Converts an Eastern date and hour to UTC. Eastern is UTC-5 in winter and UTC-4
 * in summer, so we try winter first and use summer if the hour comes out wrong.
 *
 * Example: easternToUtc("2026-12-02", 19) -> "2026-12-03T00:00:00Z" (winter)
 * Example: easternToUtc("2026-07-02", 19) -> "2026-07-02T23:00:00Z" (summer)
 */
function easternToUtc(date: string, hour: number): string {
  const inUtc = (offset: number) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + (hour + offset) * 3_600_000)
      .toISOString()
      .replace(".000Z", "Z");

  const winter = inUtc(5);
  return toEastern(winter).hour === hour ? winter : inUtc(4);
}

/**
 * Returns the date after the given one.
 *
 * Example: nextDay("2026-12-31") -> "2027-01-01"
 */
function nextDay(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}
