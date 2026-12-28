import { advanceClock, digestDateFor, digestSendTime, immediateSendTime } from "./clock.ts";
import { digestContent, immediateContent } from "./emails.ts";
import {
  STAGES,
  type ItemDigitizedEvent,
  type ItemNeedsAttentionEvent,
  type Order,
  type OrderEvent,
  type ReviewEntry,
  type State,
} from "./types.ts";
import { validateEvent } from "./validate.ts";

/**
 * Runs a whole feed, in arrival order, and returns the final state plus the
 * events someone should review.
 *
 * Example: processFeed([boxReceived, boxReceived]) -> one email (the second is a duplicate)
 */
export function processFeed(rawEvents: unknown[]): { state: State; review: ReviewEntry[] } {
  const state: State = {
    seen_events: new Set(),
    orders: {},
    current_time: null,
    emails_generated: {},
  };
  const review: ReviewEntry[] = [];

  for (const raw of rawEvents) {
    const result = validateEvent(raw);
    const problem = result.ok ? processEvent(state, result.event) : result.reason;
    if (problem) review.push({ reason: problem, event: raw });
  }

  finishLastDay(state);
  return { state, review };
}

/**
 * Handles one valid event. Returns null, or the reason it was ignored and needs
 * review. Duplicates are normal, so they are skipped without a reason.
 *
 * Example: an item from ord_1 with a different customer_id
 *   -> "customer_id does not match the order"
 */
function processEvent(state: State, event: OrderEvent): string | null {
  if (state.seen_events.has(event.event_id)) return null;
  state.seen_events.add(event.event_id);

  const problem = findInconsistency(state.orders[event.order_id], event);
  if (problem) return problem;

  // Digests that are now due go out before this event changes the order.
  moveClock(state, event.occurred_at);

  const order = (state.orders[event.order_id] ??= newOrder(event.customer_id));
  switch (event.type) {
    case "item_digitized":
      recordDigitized(state, order, event);
      break;
    case "item_needs_attention":
      recordNeedsAttention(state, order, event);
      break;
    default:
      recordStage(state, order, event);
  }
  return null;
}

/**
 * Compares an event with what we already know about its order. Returns what
 * doesn't add up, or null if it's fine.
 *
 * Example: a 5th VHS tape when we counted 4 -> "more VHS items than were counted"
 */
function findInconsistency(order: Order | undefined, event: OrderEvent): string | null {
  if (!order) return null;
  if (event.customer_id !== order.customer_id) return "customer_id does not match the order";

  const countsKnown = Object.keys(order.itemsCounted).length > 0;

  switch (event.type) {
    case "items_counted": {
      if (countsKnown) return "order was already counted";
      const formats = Object.values(knownItems(order)).map((item) => item.format);
      const tooMany = formats.find(
        (f) => formats.filter((other) => other === f).length > (event.data.counts[f] ?? 0),
      );
      return tooMany ? `more ${tooMany} items than were counted` : null;
    }

    case "item_digitized":
    case "item_needs_attention": {
      const { item_id, format } = event.data;
      if (event.type === "item_digitized" && order.itemsDigitized[item_id]) {
        return "item was already digitized";
      }
      if (event.type === "item_needs_attention" && order.itemsNeedAttention[item_id]) {
        return "item already has a problem recorded";
      }
      if (!countsKnown) return null;

      const others = Object.entries(knownItems(order)).filter(
        ([id, item]) => id !== item_id && item.format === format,
      );
      return others.length + 1 > (order.itemsCounted[format] ?? 0)
        ? `more ${format} items than were counted`
        : null;
    }

    default:
      return null;
  }
}

/**
 * Handles the five events that move an order forward. Only a later stage than
 * the one we have is news; an earlier one is late and gets no email.
 *
 * Example: box_received arrives after order_ready -> nothing is sent
 */
function recordStage(
  state: State,
  order: Order,
  event: Exclude<OrderEvent, ItemDigitizedEvent | ItemNeedsAttentionEvent>,
): void {
  // Keep the counts even if they're late: digests use them.
  if (event.type === "items_counted") order.itemsCounted = event.data.counts;

  const stage = STAGES[event.type];
  if (order.order_stage !== null && stage <= order.order_stage) return;
  order.order_stage = stage;

  if (event.type === "order_quality_checked") order.qualityCheckPending = true;
  else queueImmediate(state, event);
}

/**
 * Records a finished item for the next digest, and resolves its problem if it
 * had one. A problem email still being held overnight is cancelled, because
 * it's no longer true.
 *
 * Example: tape breaks at 11pm, is digitized at 8am -> no 9am problem email
 */
function recordDigitized(state: State, order: Order, event: ItemDigitizedEvent): void {
  const { item_id, format, label } = event.data;
  order.itemsDigitized[item_id] = { format, label };
  order.pendingDigest.push(item_id);

  const problem = order.itemsNeedAttention[item_id];
  if (!problem) return;
  problem.status = "Resolved";

  const emailId = immediateEmailId(event.order_id, "item_needs_attention", item_id);
  if (state.emails_generated[emailId]?.status === "queued") {
    delete state.emails_generated[emailId];
  }
}

/**
 * Records a problem with an item and emails the family, unless the news is out
 * of date: the item is already digitized, or the whole order is ready.
 *
 * Example: "tape broken" arrives after that tape was digitized -> no email
 */
function recordNeedsAttention(state: State, order: Order, event: ItemNeedsAttentionEvent): void {
  const { item_id } = event.data;
  const digitized = order.itemsDigitized[item_id] !== undefined;
  order.itemsNeedAttention[item_id] = {
    ...event.data,
    status: digitized ? "Resolved" : "Pending",
  };
  if (!digitized && !isReady(order)) queueImmediate(state, event);
}

/**
 * Queues an immediate email. It's timed from the current time, not from when
 * the event happened, because a late event can't be emailed in the past.
 *
 * Example: order_ready at 9:30am ET -> scheduled for 9:30am ET
 */
function queueImmediate(state: State, event: OrderEvent): void {
  const itemId = event.type === "item_needs_attention" ? event.data.item_id : undefined;
  state.emails_generated[immediateEmailId(event.order_id, event.type, itemId)] = {
    customer_id: event.customer_id,
    order_id: event.order_id,
    notification_type: "immediate",
    ...(itemId !== undefined && { item_id: itemId }),
    scheduled_time: immediateSendTime(state.current_time!),
    status: "queued",
    content: immediateContent(event),
  };
  markSent(state);
}

/**
 * Queues one order's digest and clears its waiting news. Nothing is sent if
 * there's no news, or if the order is ready and progress no longer matters.
 *
 * Example: 3 items waiting, order not ready -> one digest covering all 3
 */
function queueDigest(state: State, orderId: string, order: Order, date: string): void {
  const hasNews = order.pendingDigest.length > 0 || order.qualityCheckPending;
  if (hasNews && !isReady(order)) {
    state.emails_generated[`${orderId}:digest:${date}`] = {
      customer_id: order.customer_id,
      order_id: orderId,
      notification_type: "digest",
      date,
      scheduled_time: digestSendTime(date),
      status: "queued",
      content: digestContent(orderId, order),
    };
  }
  order.pendingDigest = [];
  order.qualityCheckPending = false;
}

/**
 * Moves the clock to an event's time (never backwards). If that passes 7pm ET,
 * the day is over, so its digests are written.
 *
 * Example: clock at 6pm ET, event at 8pm ET -> today's digests go out
 */
function moveClock(state: State, time: string): void {
  const previous = state.current_time;
  state.current_time = advanceClock(previous, time);

  if (previous !== null) {
    const openDate = digestDateFor(previous);
    if (digestDateFor(state.current_time) !== openDate) {
      for (const [orderId, order] of Object.entries(state.orders)) {
        queueDigest(state, orderId, order, openDate);
      }
    }
  }
  markSent(state);
}

/**
 * Closes the last day. No later event arrives to do it, so we move the clock to
 * that day's 7pm ET ourselves.
 *
 * Example: last event at 11am ET -> that day's digests still go out at 7pm ET
 */
function finishLastDay(state: State): void {
  if (state.current_time === null) return;
  moveClock(state, digestSendTime(digestDateFor(state.current_time)));
}

/**
 * Marks queued emails as sent once the clock reaches their scheduled time.
 *
 * Example: email held until 9am ET, clock now 9:05am ET -> "sent"
 */
function markSent(state: State): void {
  const now = Date.parse(state.current_time!);
  for (const email of Object.values(state.emails_generated)) {
    if (Date.parse(email.scheduled_time) <= now) email.status = "sent";
  }
}

/**
 * Returns an empty order. Any event can create one, since the first to arrive
 * may not be box_received.
 *
 * Example: newOrder("cus_77") -> { customer_id: "cus_77", order_stage: null, ... }
 */
function newOrder(customerId: string): Order {
  return {
    customer_id: customerId,
    order_stage: null,
    itemsCounted: {},
    itemsDigitized: {},
    itemsNeedAttention: {},
    pendingDigest: [],
    qualityCheckPending: false,
  };
}

/**
 * Returns every item we've heard about in an order, by item_id. An item that
 * was both broken and later digitized appears once.
 *
 * Example: itm_3 broken then digitized, itm_4 digitized -> { itm_3, itm_4 }
 */
function knownItems(order: Order): Record<string, { format: string }> {
  return { ...order.itemsNeedAttention, ...order.itemsDigitized };
}

/**
 * True once the memories are in the family's online library, or later.
 *
 * Example: stage 4 (order_ready) -> true, stage 3 (order_quality_checked) -> false
 */
function isReady(order: Order): boolean {
  return order.order_stage !== null && order.order_stage >= STAGES.order_ready;
}

/**
 * Builds the id of an immediate email, so the same news can't be queued twice.
 *
 * Example: immediateEmailId("ord_1", "order_ready") -> "ord_1:order_ready"
 * Example: immediateEmailId("ord_1", "item_needs_attention", "itm_3")
 *   -> "ord_1:item_needs_attention:itm_3"
 */
function immediateEmailId(orderId: string, type: string, itemId?: string): string {
  return itemId === undefined ? `${orderId}:${type}` : `${orderId}:${type}:${itemId}`;
}
