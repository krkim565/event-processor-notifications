# What I built
A command that reads the order events and decides what each family hears and when. The one-page brief behind it is in [Brief.md](Brief.md), and my original spec is in [Gameplan.md](Gameplan.md).

To run it (needs Node 24 or newer):
```
npm install
npm run process -- events.json
npm test
```

It saves the emails to [output/emails.json](output/emails.json) and any events a person should look at to [output/review.json](output/review.json). The 134 events (126 without duplicates) become 17 emails.

The rules:
- **Sent right away:** box received, items counted, item needs attention, order ready, box shipped back. Between 7pm and 9am ET, these wait until 9am ET.
- **Daily digest at 7pm ET:** items digitized and the quality check, so 142 items don't become 142 emails. Each order gets its own digest.
- **Never sent:** duplicates, news that a later stage has replaced, and digests with nothing new or for an order that is already ready.
- **Set aside for review:** events with an unexpected shape, or that don't match the order, such as more tapes than we counted.

Where to look: `src/processor.ts` decides what gets sent, `src/clock.ts` has the time rules, and `src/emails.ts` has the wording.

# What I cut
- **Actually sending emails.** "Sent" means the simulated clock passed the scheduled time.
- **HTML emails.** Each email is a plain-text subject and body, with no design or link to the online library. An HTML version would also need to escape the labels families write on their tapes, so they can't break the page.
- **Saving state between runs.** Each run starts from scratch.
- **Customer time zones.** The events don't include one, so everyone is on Eastern time. 9am ET is 6am Pacific.
- **Waiting an hour before a problem email**, in case the problem gets fixed. The one repair in this data took about 16 hours, so it wouldn't have helped here.
- **Letting customers choose a later digest time.**
- **A second problem email for the same item.** It goes to review instead, so a person has to follow up with the family.
- **More tests.** I ran out of time here. There are 54, covering each rule and the full `events.json` run. Next I would test:
  - the same events arriving in many different orders, to check that families never get outdated news
  - several emails for one order held overnight, which would all go out together at 9am ET
  - the command itself, such as a missing or broken input file
  - a much larger feed, so the slowdown described below gets caught automatically

# What breaks first at 100 times the volume
Opus ran the processor on a feed 100 times the size (13,400 events).
1. **Speed.** It took about 3.6 seconds, and 300 times the size took about 37. The code rechecks every email ever created each time the clock moves. The fix is to track only the emails still waiting to go out.
2. **State.** Memory was fine (about 31 MB), but everything is lost if the program stops. We would need an actual database to store our state, which would also let several workers share the load without sending an email twice.
3. **The clock.** Time only moves when an event arrives, so a live system would need a real scheduler to send the 7pm digests on quiet days.

# How I checked the AI's work (excerpt included)
First and foremost I wrote a Gameplan.md to give AI the methodology I had in mind to solve this problem and told it to write a plan first. It was able to ask me any questions it had before building the plan. Then I went step by step for 2 hours. At each step I took time to validate that:
- A. it didn't veer away from my spec
- B. the code was not unnecessarily complicated
- C. it didn't miss any logic that I included in my Gameplan.md

The plan predicted 17 emails before any code was written, and a test checks that `events.json` produces exactly those 17.

Excerpt, from after the main logic was written:

> **Me:** Is there any way to shorten `processor.ts`? Let me know [...] what you had in mind before changing anything.
>
> **AI:** Yes. The file is 310 lines, but only 186 are code [...] **What I'd do: move the "does this add up?" checks into their own file.** [...] This makes the file shorter but not the project, because the code only moves. To reduce the total, we'd have to drop something [...]
>
> **Me:** Yeah just move `findInconsistency` and `knownItems`.

Two more excerpts are in [Excerpts.md](Excerpts.md): my first prompt with the gameplan, and asking for a clearer type in `types.ts`.

# One idea of my own for making the wait easier on a family
Show the same updates in the existing app, so a family can check on their order whenever they start to worry instead of waiting for our next email. If an item needs attention, they could also choose what to do about it right there.

# How many hours it took
It took the full 4 hours.
- 1 hr one-page brief
- 1 hr writing Gameplan.md
- 2 hrs vibe coding
