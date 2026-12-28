// ---------- Incoming events ----------

type EventBase = {
  event_id: string;
  order_id: string;
  customer_id: string;
  occurred_at: string; // UTC, e.g. "2026-12-02T14:10:00Z"
};

export type ItemData = { item_id: string; format: string; label: string };

/** The five events that move an order forward, in order. */
export const STAGES = {
  box_received: 1,
  items_counted: 2,
  order_quality_checked: 3,
  order_ready: 4,
  box_shipped_back: 5,
} as const;

export type StageEventType = keyof typeof STAGES;
export type OrderStage = (typeof STAGES)[StageEventType];

/** Stage events that carry no extra details: data is normally just {}. */
export type BasicStageEvent = EventBase & {
  type: "box_received" | "order_quality_checked" | "order_ready" | "box_shipped_back";
  data: Record<string, unknown>;
};

export type ItemsCountedEvent = EventBase & {
  type: "items_counted";
  data: { counts: Record<string, number> }; // e.g. { VHS: 4, photos: 1 }
};

export type ItemDigitizedEvent = EventBase & {
  type: "item_digitized";
  data: ItemData;
};

export type ItemNeedsAttentionEvent = EventBase & {
  type: "item_needs_attention";
  data: ItemData & { reason: string }; // e.g. "tape_broken_repairing"
};

/** Any event in the feed. Checking `type` tells TypeScript what `data` holds. */
export type OrderEvent =
  | BasicStageEvent
  | ItemsCountedEvent
  | ItemDigitizedEvent
  | ItemNeedsAttentionEvent;

/** An event we ignored, kept for someone to look at. */
export type ReviewEntry = { reason: string; event: unknown };

// ---------- What we store ----------

export type Item = { format: string; label: string };

export type PendingItem = ItemData & {
  reason: string;
  status: "Pending" | "Resolved";
};

export type Order = {
  customer_id: string;
  /** null until a stage event arrives (an item event can arrive first). */
  order_stage: OrderStage | null;
  itemsCounted: Record<string, number>; // format -> count
  itemsDigitized: Record<string, Item>; // item_id -> item
  itemsNeedAttention: Record<string, PendingItem>; // item_id -> item
  /** item_ids digitized but not yet included in a digest. */
  pendingDigest: string[];
  /** The quality check passed, but no digest has said so yet. */
  qualityCheckPending: boolean;
};

export type EmailContent = { subject: string; body: string };

export type Email = {
  customer_id: string;
  order_id: string;
  notification_type: "immediate" | "digest";
  item_id?: string;
  date?: string; // digests only: the Eastern date it goes out
  scheduled_time: string; // UTC
  status: "queued" | "sent";
  content: EmailContent;
};

export type State = {
  seen_events: Set<string>;
  orders: Record<string, Order>;
  /** Latest occurred_at seen so far; null before the first event. */
  current_time: string | null;
  emails_generated: Record<string, Email>; // email_id -> email
};
