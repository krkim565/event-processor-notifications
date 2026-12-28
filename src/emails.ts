/**
 * All the words families read. This file never decides whether or when an email
 * goes out; that's the processor's job.
 */
import type { EmailContent, Item, Order, OrderEvent } from "./types.ts";

/**
 * Writes an immediate email.
 *
 * Example: box_received for ord_1042 -> subject "Your box has arrived (order 1042)"
 */
export function immediateContent(event: OrderEvent, order: Order): EmailContent {
  const name = orderName(event.order_id);

  switch (event.type) {
    case "box_received":
      return email(`Your box has arrived (${name})`, [
        "Your box of memories is here with us.",
        "Next, we'll count everything inside and email you the list.",
      ]);

    case "items_counted":
      return email(`We've counted what's in your box (${name})`, [
        `Your box is with us, and we counted ${describeCounts(event.data.counts)}.`,
        "If that doesn't match what you sent, reply to this email and we'll look into it.",
        "We'll send an evening update on days when we finish some of your items. A quiet day just means there's nothing new to share yet.",
      ]);

    case "item_needs_attention":
      return problemContent(event.data, event.data.reason, name);

    case "order_ready":
      return email(`Your memories are ready to watch and share (${name})`, [
        "Your digitized memories are now in your online library.",
        notInLibrary(order),
        "Your originals are still with us. We'll email you when they're on their way home.",
      ]);

    case "box_shipped_back":
      return email(`Your originals are on their way home (${name})`, [
        "Your box has left us, so keep an eye out for it.",
        "Your digitized memories are in your online library whenever you want them.",
      ]);

    // These two only ever appear in a digest.
    case "item_digitized":
    case "order_quality_checked":
      throw new Error(`${event.type} has no immediate email`);
  }
}

/**
 * Writes a daily digest from the news an order has waiting. Repaired items come
 * first, since the family was probably worried about them.
 *
 * Example: 40 items done out of 142 -> subject "40 of 142 items digitized (order 1043)"
 */
export function digestContent(orderId: string, order: Order): EmailContent {
  const name = orderName(orderId);
  const ids = order.pendingDigest;
  const toItems = (list: string[]) => list.map((id) => order.itemsDigitized[id]!);
  const fixed = toItems(ids.filter((id) => order.itemsNeedAttention[id]));
  const others = toItems(ids.filter((id) => !order.itemsNeedAttention[id]));

  const done = Object.keys(order.itemsDigitized).length;
  const total = Object.values(order.itemsCounted).reduce((sum, n) => sum + n, 0);
  // The total is 0 if the counts haven't arrived yet.
  const progress = total > 0 ? `${done} of ${plural(total, "item")}` : plural(done, "item");

  const subject = order.qualityCheckPending
    ? `Your order passed our quality checks (${name})`
    : `${progress} digitized (${name})`;

  return email(subject, [
    ...fixed.map((item) => `Good news about ${itemName(item)}: it needed extra care, and it's now digitized.`),
    others.length > 0 && `We've digitized ${describeItems(others)}${done > others.length ? " since your last update" : ""}.`,
    ids.length > 0 && done === total && "That's everything in your box.",
    ids.length > 0 && done !== total && `So far, that makes ${progress}.`,
    order.qualityCheckPending &&
      "Your whole order has passed our quality checks. Next, we'll add it to your online library.",
  ]);
}

/**
 * Writes the email for an item with a problem. A reason we don't recognize gets
 * honest, general wording instead of a code like "tape_xyz".
 *
 * Example: "Wedding", tape_broken_repairing -> subject "We're repairing “Wedding” (order 1042)"
 */
function problemContent(item: Item, reason: string, name: string): EmailContent {
  const which = itemName(item);
  // Say what the item is, so we don't write "“Wedding” is broken".
  const inFull = item.label.trim() ? `your ${formatNames(item.format)[0]} ${which}` : which;

  switch (reason) {
    case "tape_broken_repairing":
      return email(`We're repairing ${which} (${name})`, [
        `We found that ${inFull} is broken, and we're repairing it.`,
        "There's nothing you need to do. We'll email you once it's digitized.",
      ]);

    case "cannot_play_mold":
      return email(`We can't play ${which} (${name})`, [
        `We're sorry to share this: we found mold on ${inFull}, and we can't play it.`,
        "If you have questions about it, reply to this email.",
      ]);

    default:
      return email(`An update about ${which} (${name})`, [
        `We ran into a problem with ${inFull}, and our team is looking at it.`,
        "If you have questions about it, reply to this email.",
      ]);
  }
}

/**
 * Names the items still unresolved when an order is ready, so nobody has to
 * discover the gap themselves. Returns false if there are none.
 *
 * Example: one moldy, unlabeled tape
 *   -> "Not included, because of the problems we found: one of your VHS tapes."
 */
function notInLibrary(order: Order): string | false {
  const missing = Object.values(order.itemsNeedAttention).filter((i) => i.status === "Pending");
  return (
    missing.length > 0 &&
    `Not included, because of the problems we found: ${joinList(missing.map(itemName))}.`
  );
}

/** How each format reads for one item and for several. */
const FORMAT_NAMES: Record<string, [one: string, many: string]> = {
  VHS: ["VHS tape", "VHS tapes"],
  MiniDV: ["MiniDV tape", "MiniDV tapes"],
  "8mm film": ["reel of 8mm film", "reels of 8mm film"],
  photos: ["batch of photos", "batches of photos"],
};

/**
 * Returns a format's one and many names. An unknown format uses its own name.
 *
 * Example: formatNames("Betamax") -> ["Betamax item", "Betamax items"]
 */
function formatNames(format: string): [one: string, many: string] {
  return FORMAT_NAMES[format] ?? [`${format} item`, `${format} items`];
}

/**
 * Describes counts by format.
 *
 * Example: { VHS: 4, photos: 1 } -> "4 VHS tapes and 1 batch of photos"
 */
function describeCounts(counts: Record<string, number>): string {
  const present = Object.entries(counts).filter(([, n]) => n > 0);
  if (present.length === 0) return "0 items";
  return joinList(present.map(([format, n]) => plural(n, ...formatNames(format))));
}

/**
 * Describes items by format, then names up to 5 that have labels.
 *
 * Example: 2 tapes, one labeled -> "2 VHS tapes, including “Beach '91”"
 */
function describeItems(items: Item[]): string {
  const counts: Record<string, number> = {};
  for (const { format } of items) counts[format] = (counts[format] ?? 0) + 1;

  const labeled = items.filter((item) => item.label.trim() !== "").slice(0, 5);
  const including = labeled.length > 0 ? `, including ${joinList(labeled.map(itemName))}` : "";
  return describeCounts(counts) + including;
}

/**
 * Names one item: its label if the family wrote one, otherwise its format.
 *
 * Example: label "Wedding" -> "“Wedding”", blank VHS label -> "one of your VHS tapes"
 */
function itemName(item: Item): string {
  const label = item.label.trim();
  return label ? `“${label}”` : `one of your ${formatNames(item.format)[1]}`;
}

/**
 * Turns an order id into something a family can read.
 *
 * Example: orderName("ord_1042") -> "order 1042"
 */
function orderName(orderId: string): string {
  return `order ${orderId.replace(/^ord_/, "")}`;
}

/**
 * Puts a number with the right form of a word.
 *
 * Example: plural(1, "item") -> "1 item", plural(3, "item") -> "3 items"
 */
function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Joins words the way you'd say them.
 *
 * Example: joinList(["a", "b", "c"]) -> "a, b, and c"
 */
function joinList(words: string[]): string {
  return new Intl.ListFormat("en-US").format(words);
}

/**
 * Builds the email, leaving out any paragraph that is false.
 *
 * Example: email("Hi", ["One.", false, "Two."]) -> { subject: "Hi", body: "One.\n\nTwo." }
 */
function email(subject: string, paragraphs: (string | false)[]): EmailContent {
  return { subject, body: paragraphs.filter((p) => p !== false).join("\n\n") };
}
