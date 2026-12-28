import type { Order, OrderEvent } from "./types.ts";

// TODO (step 5): replace these stand-ins with the real wording.

/**
 * Writes the text of an immediate email.
 *
 * Example: a box_received event for ord_1 -> "[ord_1] box_received"
 */
export function immediateContent(event: OrderEvent): string {
  return `[${event.order_id}] ${event.type}`;
}

/**
 * Writes the text of a daily digest from the news the order has waiting.
 *
 * Example: 2 new items, 5 digitized so far -> "[ord_1] 2 new, 5 so far"
 */
export function digestContent(orderId: string, order: Order): string {
  const soFar = Object.keys(order.itemsDigitized).length;
  return `[${orderId}] ${order.pendingDigest.length} new, ${soFar} so far`;
}
