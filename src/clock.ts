/**
 * All time rules live here. Inputs and outputs are UTC timestamps; the rules
 * are in Eastern time, using the real time zone so daylight saving is handled.
 */

const TIME_ZONE = "America/New_York";
const DIGEST_HOUR = 19; // digests go out at 7pm ET
const MORNING_HOUR = 9; // emails held overnight go out at 9am ET

/** Time only moves forward: a late event never turns the clock back. */
export function advanceClock(current: string | null, occurredAt: string): string {
  if (current === null) return occurredAt;
  return Date.parse(occurredAt) > Date.parse(current) ? occurredAt : current;
}

/** The Eastern date of the next digest. From 7pm ET on, that's tomorrow's. */
export function digestDateFor(time: string): string {
  const { date, hour } = toEastern(time);
  return hour >= DIGEST_HOUR ? nextDay(date) : date;
}

/** When the digest for an Eastern date goes out. */
export function digestSendTime(date: string): string {
  return easternToUtc(date, DIGEST_HOUR);
}

/** When an "immediate" email goes out: now, or 9am ET if it's 7pm-9am ET. */
export function immediateSendTime(time: string): string {
  const { date, hour } = toEastern(time);
  if (hour >= DIGEST_HOUR) return easternToUtc(nextDay(date), MORNING_HOUR);
  if (hour < MORNING_HOUR) return easternToUtc(date, MORNING_HOUR);
  return time;
}

const easternFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

function toEastern(time: string): { date: string; hour: number } {
  const parts = easternFormat.formatToParts(new Date(time));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/** Eastern is UTC-5 in winter and UTC-4 in summer: try winter, else summer. */
function easternToUtc(date: string, hour: number): string {
  const inUtc = (offset: number) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + (hour + offset) * 3_600_000)
      .toISOString()
      .replace(".000Z", "Z");

  const winter = inUtc(5);
  return toEastern(winter).hour === hour ? winter : inUtc(4);
}

function nextDay(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}
