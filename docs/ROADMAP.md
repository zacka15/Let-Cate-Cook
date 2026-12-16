# Let Cate Cook: the goal and where we are

**Last updated December 16, 2026.** Production target https://letcatecook.netlify.app/cook/ on main.

### Current V1 integration

Start with 25 or 50 organizations by fit, grouped by probable parent and acronym. Check reported staff, reachability and site ownership. One automatic Reoon check per organization with a published person. Manual Google fallback. CSV exports only safe, published matches. Size, identity and branches still need field validation.

Team mode uses existing Supabase permissions, Toast-linked buyers and sales_prospects history. The preview has no pipeline or private data. Gmail is not connected.

**Proposed private contract for Ben.** Leave VITE_CATE_COOK_HANDOFF unset until Cate deploys an authenticated cook-handoff Supabase function. Verify operator and location on every request. The exclusions action returns ok, complete and accounts with key and domain, including prior orders, mail and opt-outs. For pipeline and gmail_draft, deduplicate by key, recheck eligibility and buyer verification, return ok, id and historyChecked. For Gmail resolve the sender, menu PDF and signature by location on the server. Create a draft without sending and confirm menuAttached, signatureAdded and senderMatched. See src/cook/team.ts. Never expose credentials in the browser.

## The goal

Let Cate Cook is Cate's sales engine. It does the catering sales work for each restaurant, so Cate can grow sales across many restaurants without adding a salesperson for each one.

It has two uses:
- **Restaurant owners:** a free preview of what Cate would do for them. It's what gets a new restaurant to sign up.
- **The Cate team:** the tool we use every day to run sales for our restaurants.

It decides who to sell to and why. **Cate does the rest:** sending emails, booking orders, sample drops, getting orders to the kitchen and payment.

## The eight steps

Each step uses specific data, makes specific decisions, and produces a number we track. Step 8 uses those numbers to adjust steps 1–7.

### 1. Diagnose the restaurant
- **Data:**
  - Google listing (category, price level, hours, location)
  - the restaurant's website, menu and catering page
  - Toast order history: buyers, order sizes, frequency, lead times, distance delivered
  - the owner's answers on capacity
- **Decides:**
  - kitchen type: drop-off lunch, buffet, full-service events or group dining
  - realistic price per person and minimum order
  - delivery radius, based on how far past orders went, not a guess
  - how many sample drops a week the kitchen can handle
- **Output:** a kitchen profile the owner confirms in one tap.
- **Measure:** how often the owner corrects the profile. Fewer corrections means a better diagnosis.

### 2. Build the strategy
- **Data:**
  - the kitchen profile
  - this restaurant's past buyers: who reorders, who went quiet, who spent big once
  - results from Cate restaurants of the same type
  - the season
- **Decides:**
  - how to split effort between keeping current buyers (reorders and win-backs) and winning new ones
  - which buyer types to target, and what to offer each: occasion, format, price
  - how much sample drop budget to spend and where
- **Output:** a plan with a target number of orders and revenue for the first 30, 60 and 90 days.
- **Measure:** plan targets vs. actual results.

### 3. Find prospects
- **Data:**
  - Google search for each buyer type within the radius
  - each prospect's website: meals, events, staff size, number of locations, outside-food rules
  - lookalikes of this restaurant's best repeat buyers
- **Decides:**
  - kitchen fit (can we serve them?)
  - account value (how much could they spend a year?)
  - sample drop case (is free food the right way in?)

  Each of these is its own score, with its reasons.
- **Output:** a ranked territory on a map, filtered by specific buyer type.
- **Measure:** what share of the top-ranked prospects go on to order, compared with the rest.

### 4. Find the contact
- **Data:**
  - the prospect's website and staff bios
  - web search (LinkedIn, news, directories)
  - the company's email pattern
  - Reoon results
- **Decides:** who books food there (by title), which email is real, and whether to email, call or do a drop-in.
- **Output:** a named person, their title, a verified email or "can't confirm," and a direct phone number, each labeled with where it came from.
- **Measure:**
  - how often a named person turns up, by buyer type
  - how often their email verifies
  - how many emails bounce
  - Reoon cost per usable contact

### 5. Write the outreach
- **Data:** buyer type, the contact's title, likely occasion, season, kitchen profile, and which templates have worked before.
- **Decides:**
  - which template and offer to use
  - which mailbox sends it (the restaurant's or Cate's)
  - when to send, and the follow-up spacing
  - daily send limits
- **Output:** batches you approve, sent through Cate's send queue, with follow-ups and opt-outs handled.
- **Measure:** reply rate, positive reply rate, opt-out rate and bounce rate, for each template, buyer type and sender.

### 6. Turn replies into leads
- **Data:** replies, call notes, tasting feedback and quotes.
- **Decides:**
  - who gets a sample drop
  - who gets a quote now
  - who gets "check back next season"
  - when a person needs to step in
- **Output:** every prospect has a status: contacted, replied, tasting, quote, won, lost (with a reason) or later.
- **Measure:**
  - conversion at each stage
  - days from first contact to first order
  - sample drop → paid order within 30, 60 and 90 days
  - revenue per sample drop dollar

### 7. Coordinate with the restaurant
- **Data:** kitchen capacity and schedule, confirmed sample drops and orders, and the kitchen's feedback after each order.
- **Decides:**
  - when sample drops can be booked without overloading the kitchen
  - what to tell the chef and when
  - which orders need special handling
- **Output:** sample drops and orders appear in Cate's kitchen views automatically, with no surprises for the chef.
- **Measure:**
  - missed or late notices to the kitchen
  - fulfillment problems
  - share of the kitchen's capacity used
  - the owner's satisfaction

### 8. Learn and adjust (the data loop)

Every result gets recorded against the prospect, buyer type, template, offer, sender, distance, season and restaurant type. Every month, those results change the system.

| What we track | What it changes |
|---|---|
| Order rate by buyer type, for each restaurant type | The buyer-type points in the fit score. Types that order move up; types that don't move down. Start from the current weights and only move them once there's enough data, so a few results can't swing it. |
| Whether the top-ranked prospects actually order more | Whether the ranking works at all. Today it's a coin flip (49.9% on the GReKo test), and repeat-order history scored 76%. The score has to beat that before we trust it. |
| Sample drop → order rate, and revenue per sample dollar, by buyer type, size and distance | The sample drop picks and budget. Spend more where drops pay back, stop where they don't. Salento's first drops converted about 20%. |
| Drops vs. no drops for similar prospects | How many orders the drop actually *caused*, not just who would have ordered anyway. Hold back a small, similar group each month for comparison. |
| Reply rate and positive reply rate by template, subject line and send time | Which templates stay. Test two subject lines at once and keep the winner. Retire templates that keep underperforming. |
| Contact found rate and email verify rate, by buyer type | Where to spend search and Reoon credits, and when to call instead of email. |
| Distance of real orders vs. the radius we searched | The search radius for each restaurant type. |
| Booking lead times and seasonal timing from Toast history | When each buyer type gets contacted (for example, holiday parties pitched in October). |
| 90-day reorder rate and spend per new customer | What a customer is worth. That sets how much we can spend to win one (credits, samples, time). |
| Cost per won customer, per restaurant | Whether each territory is profitable, and where a person's time should go. |
| Wins in one restaurant that came from a buyer already ordering from another Cate restaurant | How strong the network effect is. It should grow with every restaurant added. |

**Rules for the loop**
- Change one thing at a time where possible, so we know what moved the numbers.
- Write down every scoring or template change with its date and the data behind it.
- Report the numbers monthly per restaurant and across all of them.

## Where we are today

**In short: steps 1–3 work well enough to demo. Step 4 is half done. Steps 5–8 haven't been built in Let Cate Cook.** Some of that work already exists in Cate itself. Today it's a strong research and strategy tool, not yet a sales engine.

| # | Step | Status | What works | What's missing |
|---|---|---|---|---|
| 1 | Diagnose | 🟡 Partial | Finds the restaurant by phone number or name through Google. Reads its website and catering page for price, minimum order, radius and event service. The owner can correct anything. | Toast history isn't connected. Sample drop capacity is typed in by hand. Not tested on a restaurant we don't know. |
| 2 | Strategy | 🟡 Partial | Fit by buyer group with a reason for each. "Must-win" accounts. Sample drop picks with reasons. Opening move for each buyer type. | Not based on real results yet. No win-back or reorder plan, because that needs Toast data. Seasonal timing is generic. |
| 3 | Prospects | 🟢 Works | 28 buyer types in 11 groups, with a type filter on each group (law, title, dental, insurance and more). Scores with reasons. | The "map" is dots on a blank board, not a real street map. The scores haven't been checked against real orders. |
| 4 | Contact | Partial | Staff research and one automatic Reoon check per eligible organization. | Increase named buyer coverage. |
| 5 | Outreach | Partial | Buyer-specific copy, CSV, next steps and team pipeline insertion. | Connect authenticated Gmail, history and attachment mapping. |
| 6 | Convert | 🔴 Missing | | Prospect statuses (contacted, replied, sample, quote, won, lost), reply tracking, call notes. Nothing is saved yet: close the tab and the work is gone. |
| 7 | Coordinate | 🔴 Missing here | Cate has $0 sample drop orders and the kitchen workflow. "Have Cate run this" drafts an onboarding summary for the owner. | Booking a sample drop from here into Cate. The kitchen-visibility fix so the chef sees drops (spec already sent). |
| 8 | Learn | 🔴 Missing | One manual check exists: the GReKo test of whether the score predicts reorders. | Recording outcomes (needs saved statuses from step 6), a monthly metrics report, comparison groups for sample drops, and a log of scoring changes. Fix the sample drop conversions Cate misses because the tasting and the order sit on different customer profiles (spec still needed). |

## What it takes to cover all eight steps

### Next (makes steps 3–5 real)
1. **Contact finder.** A web search on the server that finds named people from LinkedIn, news and directories. Prioritize published named addresses. Never promote guesses to ready-to-send. One "Find contact" button. *Needs a search service key from Zack (Brave Search or Serper).*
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
11. **The data loop (step 8).** A monthly metrics report, then score weights learned from results, sample drop comparison groups, template tests and a change log.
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
