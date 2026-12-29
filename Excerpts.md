# Excerpts from working with the AI
These are quotes from my Claude Code session using Opus 5.6 (medium). "[...]" marks where I shortened a reply.

## 1. Giving it my gameplan (the first prompt)

**Me:**

> Hi, so I'm building out a project for which the details I wrote in @Gameplan.md . Before coding anything, can you give me your plan to implement the solution I had in mind?

**AI:**

> Your design holds up well against `events.json`. I'd build it as written, with a few gaps to close first and two decisions for you at the end. Nothing is coded yet.
>
> [...]
>
> | Gap | Proposed fix |
> | --- | --- |
> | `item_needs_attention` has no stage, so rule 7 can't decide on it | Email once per item, unless that item is already digitized or the order is ready |
> | The Dec 6 digest never sends, because no later event moves the clock past 7pm | Close the last open day when the feed ends |
> | 7pm ET is midnight UTC only in winter | Calculate 7pm using the `America/New_York` time zone |
>
> [...]
>
> **Expected result:** 17 emails: 5 for `ord_2001`, 6 for `ord_1042` and 6 for `ord_1043`. We can check the finished code against that number.
>
> [...]
>
> 1. **Should problem emails go out at night?** Both happen late: the broken Wedding tape at 11:12pm ET and the moldy tape at 9:31pm ET. Your plan says to send immediately, but also avoids emailing after 7pm. I recommend holding immediate emails that fall between 7pm and 9am ET until 9am. In this feed, that affects only those two.
> 2. **Should digests be per order or per customer?** Your plan says per order, and I'd keep that. [...]
>
> If you're happy with both recommendations, say "go" and I'll start with steps 1–3 so you can review before I write the main logic.

**Me:**

> go, start with steps 1–3

## 2. Asking for a clearer type in `types.ts`

**Me:**

> Can we make OrderEvent easier to read. Also for each helper function, can we add a comment blurb explaining its function and also include an example if possible.

The type before:

```ts
export type OrderEvent = EventBase &
  (
    | { type: Exclude<StageEventType, "items_counted">; data: Record<string, unknown> }
    | { type: "items_counted"; data: { counts: Record<string, number> } }
    | { type: "item_digitized"; data: ItemData }
    | { type: "item_needs_attention"; data: ItemData & { reason: string } }
  );
```

**AI:**

> Both are done, and nothing about how the code behaves has changed. All 20 tests pass, the type check is clean, and all 134 events are still accepted.
>
> **`OrderEvent`:** in src/types.ts, each kind of event now has its own named type, and `OrderEvent` is just the list of them:
>
> ```ts
> export type OrderEvent =
>   | BasicStageEvent
>   | ItemsCountedEvent
>   | ItemDigitizedEvent
>   | ItemNeedsAttentionEvent;
> ```
>
> `BasicStageEvent` covers the four events that carry no extra details: box received, quality checked, order ready and box shipped back. Once the code checks an event's `type`, TypeScript knows what's in its `data`.
>
> [...]
