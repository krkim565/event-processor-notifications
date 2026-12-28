# Problem:
### Order progress updates

When a family sends us their box of memories, the box they fill with old tapes and photos and mail to us, they're mailing away things that exist once: the only copy of a wedding, a grandparent's voice, home movies nobody has watched in thirty years. Then they wait weeks while our team digitizes every tape, reel and photo. The wait is when people get nervous.

We want to keep families posted as their order moves through our digitization facility. Your job: build the piece that decides what a family hears and when, and write the one-page brief behind it.

 **events.json** will have 134 events for three orders from two customers, in the order they arrived. It's made up, and it's messy on purpose, the way a real feed is:

- The same event sometimes arrives twice.
- Events arrive out of order, sometimes hours late.
- One order has 142 items, each with its own `item_digitized` event.
- One customer has two orders in progress at once.
- Times are in UTC, and our customers live in every US time zone.

Each event looks like this:
```
{
  "event_id": "evt_0001",
  "order_id": "ord_1042",
  "customer_id": "cus_77",
  "type": "item_digitized",
  "occurred_at": "2026-12-02T14:10:00Z",
  "data": { "item_id": "itm_1", "format": "VHS", "label": "Christmas 1994" }
}
```

```json
{
  "event_id": "evt_0001",
  "order_id": "ord_1042",
  "customer_id": "cus_77",
  "type": "item_digitized",
  "occurred_at": "2026-12-02T14:10:00Z",
  "data": { "item_id": "itm_1", "format": "VHS", "label": "Christmas 1994" }
}
```

| Event type | What happened |
| --- | --- |
| `box_received` | The box arrived at the facility |
| `items_counted` | We counted what's inside (`data.counts` by format) |
| `item_digitized` | One tape, reel or batch of photos is done |
| `item_needs_attention` | Something's wrong with one item, like a broken tape we're repairing or one we can't play (`data.reason`) |
| `order_quality_checked` | The whole order passed our quality checks |
| `order_ready` | The memories are in the family's online library |
| `box_shipped_back` | The originals are on their way home |

The event types numbered:
1. Box is received - user should be notified immediately, so that they can relax knowing their items are safe
2. Items are counted - user should be notified immediately, so that they know all items they sent were received
3. Items are digitized - can be in the daily digest, since we get a notification for each item digitized, we can keep batch the notifications for the daily digest
4. Item needs attention - user should be notified immediately
5. Order quality check - can be in daily digest
6. Order is ready - notified immediately, so that users know to expect a box soon
7. Box is shipped back - notified immediately, so that the users know to be on the lookout for their box


Stretch goals (not a priority):
1. Send smarter emails, meaning if we get a notification that there’s an issue with an item, we could wait about an hour or so before sending it in case the issue is resolved.
2. If users answer that they are okay with receiving emails later than 7pm ET, we can move it up to 9 or 10pm ET.



# Solution:
Note: The following gameplan is assuming our event producer never loses an event

Things to note for this TypeScript + Vitest project:
1. Generate a command to process the events.
2. Each order has the following stages in this order: box_received -> items_counted -> order_quality_checked -> order_ready -> box_shipped_back
3. We will store three things: the events we have processed, the emails we have sent to customers, and each order’s status.
4. Storing the eventIDs will allow us to ignore duplicates.
5. We will create an order using the first status that arrives. So, if we receive an “items_counted” before a “box_received” we will still create the order.
6. In general, each event that is not a duplicate, will be processed.
7. If the event type is 1,2,4,6,7, we will write an email for that notification as long as the incoming event‘s status is at a later stage than the most recent stage we recorded for that order. We will schedule it to be sent immediately.
8. Any other notifications will be batched into that day’s daily digest that will be sent out at 7pm ET/4pm PT since that will mark a new day in UTC. To account for events that arrive after 7pm ET, we will first check if it's not a duplicate and if it is not outdated information, then we will add it to the next day’s daily digest. Choosing to send the daily digest at 7pm ET would be for the first wave since we are not sure if east coast users would want to receive an email later than that time.
9. Once the UTC day is over, we will write the digest
10. If there are any events that are not in the shape we expect it to be or if there is some inconsistency in the data we should ignore them, but should be logged for someone to review. i.e. unknown event types, items not in count. 

Variables we will need:
```
seen_events: Set<string> (will store event_ids),
/// Map of Orders
orders: {order_id: Order},
current_time: string (incoming event's occurred_at will update this field as long as it is greater than the current_time - will dictate what time it actually is and when the current day has passed)
emails_generated: {email_id: Email}
```

Data models:

```
Order{
customer_id: string,
order_stage: (1 | 2 | 3 | 4| 5) Number,
itemsCounted: {"type": count},
itemsDigitized: {"item_id": Item},
itemsNeedAttention: {"item_id": PendingItem},
}
PendingItem {
item_id: string,
format: string,
label: string,
reason: string
status: 'Pending' | 'Resolved'
}
Item {
format: string,
label: string,
}
email_id: "{order_i + type + item (for immediate notifications" | "order + date (for digests)",
Email {
customer_id: string,
order_id: string,
notification_type: "immediate" | "digest"
item_id?: string,
date?: string,
scheduled_time: string,
status: 'queued'|'sent',
content: JSON or string,
}
```


