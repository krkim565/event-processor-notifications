import type { Order, OrderEvent } from "./types.ts";

/**
 * Compares an event with what we already know about its order. Returns what
 * doesn't add up, or null if it's fine.
 *
 * Example: a 5th VHS tape when we counted 4 -> "more VHS items than were counted"
 */
export function findInconsistency(order: Order | undefined, event: OrderEvent): string | null {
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
 * Returns every item we've heard about in an order, by item_id. An item that
 * was both broken and later digitized appears once.
 *
 * Example: itm_3 broken then digitized, itm_4 digitized -> { itm_3, itm_4 }
 */
function knownItems(order: Order): Record<string, { format: string }> {
  return { ...order.itemsNeedAttention, ...order.itemsDigitized };
}
