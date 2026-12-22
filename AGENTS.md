# Let Cate Cook | Project handoff

**Last reviewed December 22, 2026.** Start here when joining the project. Update this file in the same change as any meaningful change to behavior, decisions, validation or priorities. Keep it short enough to read in one pass.

**Goal and status:** read `docs/ROADMAP.md` first (the eight steps, where each stands, and what comes next).

## Start here

Zack tests changes on main. Work directly on main, push finished changes to main and check the live preview unless he requests another workflow.

1. Read the latest `AGENTS.md` on the branch you are working on. Check `git status -sb` and `git log -5 --oneline`. Preserve work in progress.
2. Check which version you have below. Verify relevant code and tests before relying on a status claim. Flag discrepancies and correct the handoff.
3. Use the current request to choose the task. If asked to continue without further direction, prioritize the public restaurant experience on main.

## December 22 · main · partner policy

Partner view prioritizes published catering policy clues, quotes linked evidence and adapts outreach. Restrictions or conflicting signals hold outreach. Website rules scan selected HTML only. Practice checker uses pasted text locally. Confirm event-specific eligibility with the venue.

## December 22 · main · sample lanes, own customer list, noise rules

- Sample drop candidates reserve up to 6 spots for recurring office lunch types, one per type (title, law, accounting, finance, health admin, software, architecture, corporate HQ; from pilot reorders), up to 4 for institutions (hospitals, universities, schools), then other strong fits, up to 12. Residential care facilities named like "Healthcare Center" are held unless 100+ staff are reported. No kitchen is boxed into one strategy: a kitchen offering drop-off and full service gets both lanes. With drop-off or boxed service, those office types are eligible without a reported headcount and earn 15 points, matching the institution bonus. See `samplePriority` and `buildStrategy` in `src/strategy.ts`.
- Preschools, daycares and elementary schools, and specialty or long-term care hospitals under 100 reported staff, are held from samples. Entrance labels such as "(Employees Only)" are stripped from listing names (`tidyName` in `src/cook/organizations.ts`).
- Operators can load their own customer list (CSV, e.g. a Toast export) per restaurant in /cook/ screen 3. It is parsed and stored in localStorage only (`src/cook/customers.ts`), never sent to a server. Matches are flagged "Your customer", get a win-back next move, and are excluded from sample candidates and must-win picks. They are not hidden. Team-mode exclusions still hide accounts as before.
- The card shows the sample lane in one line; point math moved under Fit breakdown.
- 101 tests, strict lint and build passed locally. Next: verify on production with a real restaurant and a real customer export.

## December 16 · main · buyer and partner channels

The plan filters buyers and referral partners, supports Both and exports non-held relationships as JSON. RelationshipBoard.tsx is an isolated browser exercise with fictional starting accounts. Use only fictional records there. The separate offline workspace can import the plan. Browser records are local, unsynced and separate from Team. A referral links partner, buyer and event. Unique order IDs and cents prevent duplicate sales. No mail or database changes. Local build, strict lint and 95 tests passed. Next verify private account scoping and history before any shared persistence.

## December 16 V1

- The preview groups likely branches and initials, excludes food vendors, ranks by reach and reported staff, and checks a published contact via Reoon for each eligible organization in the top 25 or 50. Only a sourced named address with both safe flags exports. No guesses are ready to send. Keep public data separate from private history.
- See src/cook/organizations.ts, actions.ts and team.ts. Authenticated users check known orders and contacted pipeline accounts and can insert a new prospect for an onboarded location. Gmail and complete prior-mail checks require the private Cate contract in docs/ROADMAP.md. No database change, no sends. Public preview has no customer history.
- The first live check found one safe email in 25 organizations. Added nested directory and structured staff parsing, campus initials, co-branded hospital and department grouping after that check. The next run found named people at two organizations and one safe address. Resolve abbreviated state spellings before matching university initials. Keep ambiguous schools separate. Explicit @ campus markers take precedence over a building abbreviation. Collapse a school’s city suffix only when its local base name is also listed. Verify production, audit grouped aliases privately and measure named contact yield. Ranking is a heuristic.

## Restaurant preview on main

Start at https://letcatecook.netlify.app/cook/ on the production domain. The original beta remains at the root with a link to this page. Netlify tracks main. On December 15, the first preview push (82262a9) was skipped by Netlify, as were three prior production deploys. Check https://app.netlify.com/projects/letcatecook/deploys for the published revision and open the page to confirm. The new page starts with “Find your next catering customer.”

- Edit `src/cook/main.tsx` for the page, `src/cook/engine.ts` for how the page uses the scoring engine, `src/cook/plan.ts` for profile inference and contact filtering, and `src/cook/style.css` for presentation. Build entries are in `vite.config.ts`.
- **Scoring (restored December 15).** The page uses the original engine: `fitScore` and `prospectBrief` in `src/buyers.ts` and `buildStrategy` in `src/strategy.ts`. Every prospect shows a score out of 100 with its reasons and buyer type (law firm, hospital, title company and so on). Sample drop candidates come from `buildStrategy`. On December 15 the /cook/ shortlist and detail began sharing `samplePriority` in `src/strategy.ts`. The original fit plus 15 possible institution points, 8 for a typically large type, 8 for reported size and 8 for meal evidence is scaled from 139 to 100. Named contacts break ties. These are heuristics. No historical conversion probability is implied.
- Google Places finds a restaurant by US phone or name. Confirm the location and adjust format, price, event capability and radius. Screen 2 lists 11 groups covering 28 buyer types with a fit level and a reason for this restaurant; strong fits are preselected. Screen 3 opens on sample drop candidates, with filters per vertical. Research starts with the top 25 or 50 by fit. Additional website research is opt-in and consumes credits. The “Has a named contact” filter covers researched prospects. Show named people with their sources, published matches and explicitly guessed addresses. Reject ambiguous guesses and mismatched sites. Never show shared or unattached inboxes, including in the original beta. The Published direct email filter requires a named on-site match. One labeled inference requires an unambiguous format demonstrated by another named staff address. server/mailbox.mjs is shared across the interfaces and the verification boundary. Reoon checks a published candidate automatically and supports manual checks and never establishes identity. No sending or private order imports in the preview.
- `src/places.ts` calls `/api/places`. Keys stay on the server. Use Node 22, `npm ci`, `npm run dev` and open /cook/. Run `npm test`, `npm run build` and `npm run lint`. December 15 checkpoint after 8305e40 includes Windows-compatible tests for contacts, collision filtering, sample ranking and eligibility. First checkpoint 28ce0e4 published on Netlify. A live phone search produced ranked buyers but flagged an academic program as an owner. Follow-up requires standalone roles before looking at neighboring names and rejects academic and navigation labels. On December 15 the live university retest removed the false person. The direct-only change passed 74 tests, strict lint and production build locally. Direct email coverage remains limited. Test a sourced staff address in production separately. Check the production deployment separately. Test sample order, a named person, their source and one Reoon result. Next review the price and distance assumptions with the founder before changing fit weights.
- The earlier operator prototype is backed up on GitHub in `feat/relationship-follow-ups` at `b1576ba`. Keep it separate. Do not merge the Sales Desk into the restaurant experience. The older priorities below are historical context for that branch only.

### December 15 main update after 052336d

- Menu cues from the restaurant website are editable. Several price bands can match, with a single price bonus. The fit breakdown includes continuous distance decay and a balanced-menu boost for sports. These are working assumptions.
- See src/cook/engine.ts for up to three distinct must-win picks. Repeat orders favor meal evidence then suitable office lunches, account value favors referral or scale evidence, first order favors reachability. Strong fits fill open slots. Confirm contact authority and local need.
- Sample priority remains separate. Specialty offices need group size or strong meal evidence. Check holds before any food commitment. The location diagram uses coordinates and a separate Google Maps view. The handoff downloads locally.
- Prior order patterns inform the office rule and repeat customer review. No raw Toast data enters the preview. The original team workflow pauses recommendations on history failure. See CATERING-ATTRIBUTION.md before measuring conversion.
- December 15 after d449215. Office searches include dental practices. Group, buyer type, contact status and text filters compose. Website research applies to visible results and follows up to three staff bios. Google search opens externally. Web matches typed by the operator require an official source URL and personal address matching the name and domain. Treat the source as user-provided. Reoon confirms deliverability only. No auto-send.
- Recovered workspace, passed the production build, lint and 82 Node tests including office and contact regressions. Recheck tests and production revision when resuming. No database or billing changes.

## Historical operator context

Let Cate Cook is the catering sales workflow for Cate. One relationship manager should be able to serve many independent restaurants, connecting organizers, kitchens and the ordering platform. A useful result tells the operator **who to work with, why this restaurant fits, what to do next and whether it led to paid business**.

There are two distinct experiences.

- **Restaurant preview.** Find a new restaurant, classify its offer and show relevant local prospects, likely buyers and a practical outreach plan. Demonstrations use fictional history. Never reveal another kitchen's buyer data.
- **Internal sales desk.** Help a Cate operator research prospects, reconcile prior relationships, prepare outreach, coordinate tastings, record outcomes and decide who needs attention today. A human owns promises, exceptions and relationship judgment.

The sales founder owns buyer relationships, tasting coordination and evidence from the pilots. The product founder owns engineering and integrations. Keep the two pilot questions separate.

| Restaurant starting point | What Cate should improve | What to measure |
| --- | --- | --- |
| Established fast-casual kitchen with phone and email orders | Direct website ordering, faster response and repeat orders | Time per order, response time, online adoption and repeat business |
| Full-service kitchen building catering demand | Targeted introductions, tastings and larger events | Distinct paying hosts, attributable food sales, actual cost and repeat orders |

Online orders can replace existing calls. Measure incremental business separately. A future buyer account could enable introductions across kitchens with permission. A prior order alone grants no such permission.

## How decisions work on the separate feature branch

1. **Classify the kitchen.** Current lookup accepts a name or Google Place ID. Confirm branch, service style, price tier, delivery radius and capacity. Phone-only lookup is a goal. An office lunch and a formal event need different buyer profiles.
2. **Use purchase history.** Cate handles Toast onboarding. This app reads account summaries. One-time, repeat and explicitly churned buyers need different follow-ups. Review ambiguous names, aliases and departments without merging them automatically.
3. **Discover local buyers.** Search 10, 20 or 30 miles. The standard search uses 17 requests. Eight specialty categories are optional. Score restaurant fit separately from tasting priority. Favor evidence of meal buying, a relevant organizer, feasible delivery and an appropriate occasion. A fit score is a ranking aid.
4. **Route before outreach.** An opt-out stops contact. An active claim protects the same Place across the team. Local customers go to reorder review. Other kitchens' customers require internal permission review. Incomplete checks pause recommendations. Closing a lead releases one kitchen's claim. An explicit opt-out covers the whole team at that Place.
5. **Research and approve.** An operator can start or stop a foreground batch of up to 100 locations. Check buyers in groups of ten, save website research, recheck matches and verify at most one published address per location. Draft approval requires a published, on-domain address with Reoon status `safe` and its safety flag true. Never infer buyer identity from deliverability. Approval saves a draft. Sending remains manual.
6. **Follow up.** Incoming mail checks are read-only and require operator confirmation. Review replies the same day, delivered tastings after one day and logged contacts after three days by default, in Central time. Respect explicit dates and holds. These are working defaults.
7. **Measure outcomes.** Keep the tasting host, paying organizer and order ID separate. Link a paid order to a completed tasting only on confirmed evidence. Conversion equals distinct converted deliveries divided by completed deliveries. A second order adds revenue once without another conversion. Exclude scheduled visits. Keep unknown costs blank. Menu price is a poor proxy for actual cost.

## The 12 priorities

| Priority | Progress on the feature branch |
| --- | --- |
| 1. Team research, 2. persistence, 3. customer and opt-out checks | Tested locally. Verify with two staging logins. |
| 4. Buyer identity, 5. Toast history, 6. retention versus acquisition | Initial matching and routing work locally. Reconcile real accounts and referrals privately. |
| 7. Buyer categories, 8. tasting priority | Implemented. Validate recommendations against real ordering patterns. |
| 9. Batch research, 10. draft approval, 11. follow-ups and outcomes | Exercised with test data. Live provider and mail checks remain open. |
| 12. Portfolio sales desk | Local preview works. Capacity at scale is unproven. |

## Where to work

| Responsibility | Files |
| --- | --- |
| Restaurant setup, ranking and recommendations | `src/App.tsx`, `src/buyers.ts`, `src/strategy.ts` |
| Discovery, website evidence and matching | `server/google-places-http.mjs`, `server/research.mjs`, `server/assessment.mjs`, `server/customer-keys.mjs` |
| Sales desk, tasks, research batches and mail | `src/SalesDesk.tsx`, `src/sales.ts`, `src/deskData.ts`, `server/buyer-inbox.mjs` |
| Persistence and tests | `src/store.ts`, `supabase/migrations/`, `tests/` |

Use Node 22 or newer. Run `npm ci` on a fresh checkout, then `npm run dev`. Load the sample restaurant and select **Sales desk** on the feature branch. Run `npm test`, `npm run build` and `npm run lint -- --max-warnings 0` to verify changes.

## Deferred work for the operator branch

1. **Verify Team staging first.** Check active claims and branch mappings. Compare migration history with the three ordered migrations in the feature branch. The history table must exist before the updated buyer handler runs. Use isolated staging and existing test logins. Verify two kitchens, two authorized operators, an unrelated user, a stale save and an opt-out.
2. **Reconcile the pilots privately.** Compare imported accounts and known paid orders against the source records. Test a referral with different host and payer, an unknown cost, a repeat order and an ambiguous match. Verify the mailbox contract and a budgeted provider call with authorization.
3. **Measure capacity.** Test 25, 50 and 100 restaurants. Track operator minutes, provider credits, missed replies, duplicate touches and paid outcomes. The existing batch test used 25 simulated prospects.

## Keep this handoff current

- Edit the relevant section in place. Record the date, branch or last verified code revision, changes, tests actually run, open risks and next action. Keep technical setup in the README and detailed testing procedures in the checklist.
- Separate proposed, implemented, locally tested, deployed and verified-in-use claims. If you cannot write to the repository, return a short proposed edit for the maintainer.
- Keep customer names, exports, inbox content, commercial terms, credentials and private links out of this public repository. Preserve the beta's separate `lcc` and `lcc_private` schemas. Permission to edit code does not authorize sending outreach or changing a live database.
