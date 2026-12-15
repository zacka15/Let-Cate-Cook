# Let Cate Cook | Project handoff

**Last reviewed December 15, 2026.** Start here when joining the project. Update this file in the same change as any meaningful change to behavior, decisions, validation or priorities. Keep it short enough to read in one pass.

## Start here

1. Read the latest `AGENTS.md` on the branch you are working on. Check `git status -sb` and `git log -5 --oneline`. Preserve work in progress.
2. Check which version you have below. Verify relevant code and tests before relying on a status claim. Flag discrepancies and correct the handoff.
3. Use the current request to choose the task. If asked to continue without further direction, start with the first unverified step under **Next work**.

## What we are building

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

## Which version is here?

| Checkpoint | Evidence |
| --- | --- |
| `main` at `760992f` | Contains PR #2 and the original handoff. Use the feature branch for the sales desk. |
| `feat/relationship-follow-ups` | The full working version. Includes PR #2, the sales desk, history, research and approval controls. No patch needs to be applied. |
| Local verification | 110 tests passed using fixtures, mocked providers and PGlite. TypeScript, the Vite build, strict lint and Netlify function bundling passed. The two-kitchen demo passed at desktop and mobile widths through approval, paid order attribution and reload. |
| Release | Review branch only. Team staging, real provider calls, mailbox access and portfolio capacity are still unverified. |
| Review link | Netlify branch deploy of `feat/relationship-follow-ups`: https://feat-relationship-follow-ups--letcatecook.netlify.app (Preview mode, fictional demo data). `main` and letcatecook.netlify.app are unchanged. No pull request yet. |

For a fresh checkout run `git clone --branch feat/relationship-follow-ups https://github.com/zacka15/Let-Cate-Cook.git`. If you already have a clone, fetch it and switch to the feature branch after preserving any local changes. Check for `src/SalesDesk.tsx` and three migrations. The earlier cumulative patch predates PR #2.

## How decisions work

1. **Classify the kitchen.** Current lookup accepts a name or Google Place ID. Confirm branch, service style, price tier, delivery radius and capacity. Phone-only lookup is a goal. An office lunch and a formal event need different buyer profiles.
2. **Use purchase history.** Cate handles Toast onboarding. This app reads account summaries. One-time, repeat and explicitly churned buyers need different follow-ups. Review ambiguous names, aliases and departments without merging them automatically.
3. **Discover local buyers.** Search 10, 20 or 30 miles. The standard search uses 17 requests. Eight specialty categories are optional. Score restaurant fit separately from tasting priority. Favor evidence of meal buying, a relevant organizer, feasible delivery and an appropriate occasion. A fit score is a ranking aid.
4. **Route before outreach.** An opt-out stops contact. An active claim protects the same Place across the team. Local customers go to reorder review. Other kitchens' customers require internal permission review. Incomplete checks pause recommendations. Closing a lead releases one kitchen's claim. An explicit opt-out covers the whole team at that Place.
5. **Research and approve.** An operator can start or stop a foreground batch of up to 100 locations. Check buyers in groups of ten, save website research, recheck matches and verify at most one published address per location. Draft approval requires a published, on-domain address with Reoon status `safe` and its safety flag true. Never infer buyer identity from deliverability. Team approval checks the inbox and portfolio again. A partial mailbox or an unreviewed reply pauses approval. Approval saves a draft. Sending remains manual.
6. **Follow up.** Incoming mail checks are read-only and require operator confirmation. Review replies the same day, delivered tastings after one day and logged contacts after three days by default, in Central time. Respect explicit dates and holds. These are working defaults.
7. **Measure outcomes.** Keep the tasting host, paying organizer and order ID separate. Link a paid order to a completed tasting only on confirmed evidence. Conversion equals distinct converted deliveries divided by completed deliveries. A second order adds revenue once without another conversion. Exclude scheduled visits. Keep unknown costs blank. Menu price is a poor proxy for actual cost.

## The 12 priorities

| Priority | Progress on the feature branch |
| --- | --- |
| 1. Team research, 2. persistence, 3. customer and opt-out checks | Tested locally. Verify with two staging logins. |
| 4. Buyer identity, 5. Toast history, 6. retention versus acquisition | Initial matching and routing work locally. Reconcile real accounts and referrals privately. |
| 7. Buyer categories, 8. tasting priority | Implemented. Validate recommendations against real ordering patterns. |
| 9. Batch research, 10. draft approval, 11. follow-ups and outcomes | Exercised with test data. Live provider and mail checks remain open. |
| 12. Portfolio sales desk | Two sample kitchens share the Team routing rules. The queue passed synthetic 25, 50 and 100 kitchen runs with 25 prospects each. Live capacity remains unproven. |

## Where to work

| Responsibility | Files |
| --- | --- |
| Restaurant setup, ranking and recommendations | `src/App.tsx`, `src/buyers.ts`, `src/strategy.ts` |
| Discovery, website evidence and matching | `server/google-places-http.mjs`, `server/research.mjs`, `server/assessment.mjs`, `server/customer-keys.mjs` |
| Sales desk, tasks, research batches and mail | `src/SalesDesk.tsx`, `src/sales.ts`, `src/deskData.ts`, `src/demo.ts`, `server/buyer-inbox.mjs` |
| Persistence and tests | `src/store.ts`, `supabase/migrations/`, `tests/` |

Use Node 22 or newer. Run `npm ci` on a fresh checkout, then `npm run dev`. Select **Try two kitchens** and **Compare both recommendations**. The README includes the full demo. Run `npm test`, `npm run build` and `npm run lint -- --max-warnings 0` to verify changes.

## Next work

1. **Verify Team staging first.** Check active claims and branch mappings. Compare migration history with the three ordered migrations in the feature branch. The history table must exist before the updated buyer handler runs. Use isolated staging and existing test logins. Verify two kitchens, two authorized operators, an unrelated user, a stale save and an opt-out.
2. **Reconcile the pilots privately.** Compare imported accounts and known paid orders against the source records. Test a referral with different host and payer, an unknown cost, a repeat order and an ambiguous match. Verify the mailbox contract and a budgeted provider call with authorization.
3. **Measure capacity.** Test 25, 50 and 100 restaurants. Track operator minutes, provider credits, missed replies, duplicate touches and paid outcomes. The research batch test uses 25 simulated prospects. The separate 2,500-prospect queue test stubs the portfolio response.

## Keep this handoff current

- Edit the relevant section in place. Record the date, branch or last verified code revision, changes, tests actually run, open risks and next action. Keep technical setup in the README and detailed testing procedures in the checklist.
- Separate proposed, implemented, locally tested, deployed and verified-in-use claims. If you cannot write to the repository, return a short proposed edit for the maintainer.
- Keep customer names, exports, inbox content, commercial terms, credentials and private links out of this public repository. Preserve the beta's separate `lcc` and `lcc_private` schemas. Permission to edit code does not authorize sending outreach or changing a live database.
