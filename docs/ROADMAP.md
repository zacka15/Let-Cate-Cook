# Let Cate Cook: the goal and where we are

**Last updated December 15, 2026.** Live at https://letcatecook.netlify.app/cook/ (commit `3435ecd` on `main`).

## The goal

Let Cate Cook is Cate's sales engine. It does the catering sales work for each restaurant, so Cate can grow sales across many restaurants without adding a salesperson for each one.

It has two uses:
- **Restaurant owners:** a free preview of what Cate would do for them. It's what gets a new restaurant to sign up.
- **The Cate team:** the tool we use every day to run sales for our restaurants.

It decides who to sell to and why. **Cate does the rest:** sending emails, booking orders, sample drops, getting orders to the kitchen and payment.

## The eight steps

| # | Step | What "done" looks like |
|---|---|---|
| 1 | **Diagnose the restaurant** | From a phone number: cuisine, style, price per person, what it can cater, delivery radius, how many sample drops a week it can handle, and its past customers from Toast |
| 2 | **Build the strategy** | Which buyer types fit this kitchen, what to offer each one, which accounts to go after first, and whether to win back old customers or find new ones |
| 3 | **Find prospects** | Every likely buyer within the radius, sorted by specific type, scored for this kitchen, on a real map |
| 4 | **Find the contact** | A named person who books food, their title, a verified email and a direct phone number |
| 5 | **Write the outreach** | A drafted email for each buyer type and occasion, approved in batches, sent from a real mailbox, with follow-ups and opt-outs |
| 6 | **Turn replies into leads** | Replies, calls, tastings and quotes tracked to a paid order |
| 7 | **Coordinate with the restaurant** | Sample drops and orders reach the kitchen through Cate, with no surprises for the chef |
| 8 | **Learn and adjust** | Results feed back into scoring and strategy for every restaurant |

## Where we are today

**In short: steps 1–3 work well enough to demo. Step 4 is half done. Steps 5–8 haven't been built in Let Cate Cook.** Some of that work already exists in Cate itself. Today it's a strong research and strategy tool, not yet a sales engine.

| # | Step | Status | What works | What's missing |
|---|---|---|---|---|
| 1 | Diagnose | 🟡 Partial | Finds the restaurant by phone number or name through Google. Reads its website and catering page for price, minimum order, radius and event service. The owner can correct anything. | Toast history isn't connected. Sample drop capacity is typed in by hand. Not tested on a restaurant we don't know. |
| 2 | Strategy | 🟡 Partial | Fit by buyer group with a reason for each. "Must-win" accounts. Sample drop picks with reasons. Opening move for each buyer type. | Not based on real results yet. No win-back or reorder plan, because that needs Toast data. Seasonal timing is generic. |
| 3 | Prospects | 🟢 Works | 28 buyer types in 11 groups, with a type filter on each group (law, title, dental, insurance and more). Scores with reasons. | The "map" is dots on a blank board, not a real street map. The scores haven't been checked against real orders. |
| 4 | Contact | 🟡 Half | Reads the prospect's website, including staff bio pages. Finds named people and their titles. Guesses emails from the company's pattern. Checks one address at a time with Reoon. Blocks generic inboxes like info@. | **No real web search:** the "search" is a Google link and a form you fill in by hand. No automatic "try the guesses until one verifies." Many prospects come back with no named person. |
| 5 | Outreach | 🔴 Draft only | One suggested email per prospect that you copy and paste. | Templates per buyer type, batch approval, sending, follow-up sequences, opt-outs, daily send limits. **Cate already has Gmail sending and a send queue, so connect to them instead of rebuilding.** |
| 6 | Convert | 🔴 Missing | | Prospect statuses (contacted, replied, sample, quote, won, lost), reply tracking, call notes. Nothing is saved yet: close the tab and the work is gone. |
| 7 | Coordinate | 🔴 Missing here | Cate has $0 sample drop orders and the kitchen workflow. "Have Cate run this" drafts an onboarding summary for the owner. | Booking a sample drop from here into Cate. The kitchen-visibility fix so the chef sees drops (spec already sent). |
| 8 | Learn | 🔴 Missing | | Recording outcomes and feeding them back into scoring. The sample drop conversions Cate misses because the tasting and the order sit on different customer profiles (spec still needed). |

## What it takes to cover all eight steps

### Next (makes steps 3–5 real)
1. **Contact finder.** A web search on the server that finds named people from LinkedIn, news and directories. For each person, try the guessed emails through Reoon until one verifies. One "Find contact" button. *Needs a search service key from Zack (Brave Search or Serper).*
2. **Real map.** A street map with pins colored by type, a radius circle and click-a-pin-opens-the-card.
3. **Save the work.** Prospects, contacts, statuses and opt-outs saved and shared between us. *Decision for Ben: put Let Cate Cook's tables in Cate's database, or give it its own?*
4. **Raise usage limits.** The code won't let Google and Reoon limits go above the free amounts, even if we pay. Make them settings.

### Then (steps 5–7, connected to Cate)
5. **Templates and batch approval.** Templates per buyer type, filled in with the contact's details. Approve a batch, then hand it to Cate's send queue to go out from a real mailbox.
6. **Follow-ups:** an email, a follow-up, then a call task. Any reply or opt-out stops it. One opt-out list across all restaurants.
7. **Statuses and a daily list.** One list across all restaurants: emails to approve, calls to make, drops to schedule, replies to answer.
8. **Book sample drops into Cate.** A sample becomes a $0 order the kitchen sees.

### Later (scaling across restaurants)
9. **Toast import on day one.** Win back quiet repeat buyers, flag accounts due to reorder, find lookalikes of the best customers. GReKo customers with 2+ orders were about 11× more likely to order again.
10. **One record per organization across all restaurants.** One owner and one conversation, so nobody gets emailed by five kitchens. Introductions between Cate restaurants stay internal: one restaurant never sees another's customers.
11. **Learning.** Outcomes adjust the scoring, the sample drop picks and the timing for each restaurant type.
12. **AI follow-ups.** An AI writes and answers routine replies, with a person approving.
13. **Cost per restaurant.** Google, Reoon, search and sample costs for each restaurant, against the revenue it brings in.

## Decisions for Ben
- **Database:** add Let Cate Cook's tables to Cate's database, or give it a separate one?
- **Sending:** which mailbox or domain sends outreach? (Use a separate domain from Cate's main email, to protect Cate's main email.)
- **Where it lives:** does Let Cate Cook stay its own app that hands off to Cate, or move inside Cate eventually?
- **Sales Desk branch** (`feat/relationship-follow-ups`): merge it in, or keep it separate?

## How to read the code
- `AGENTS.md`: handoff for engineers and AI models.
- `src/cook/`: the restaurant page: screens, scoring hookup, map.
- `src/buyers.ts`: playbooks for each buyer type, and the fit score.
- `src/strategy.ts`: sample drop picks.
- `server/`: Google search, website reading, contact extraction, Reoon.
