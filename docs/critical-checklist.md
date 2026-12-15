# Let Cate Cook • engineering checklist

Feature branch review • December 15, 2026

This is a working sequence derived from the diagnostic's four critical failures and development priorities. The twelve rows combine related bugs and product work. A passing local test means the specified behavior works against fixtures or a local database. No live system has been changed.

## Current checkpoint

Select **Try two kitchens** and then **Compare both recommendations** to contrast retention and permission review. Open **Sales desk** or use `/#sales-desk`. In Preview, **Load sample restaurant** creates a fictional kitchen and a small history once. Select the overdue tasting to review an editable thank-you, the pending reply to read the request, or **Paused** to see a buyer waiting on a budget decision. Use **Record activity** to log a paid order. Pick a specific completed tasting only when the link is known.

| # | Work | Local behavior | Evidence still needed |
|---|---|---|---|
| 1 | Team research and verification | Research uses the saved Place ID. Email checks use their own quota. An unsafe flag overrides the status label. | Run one approved, budgeted lookup and verification in Team staging. |
| 2 | Persistence | Research and verification stay on the saved prospect. A later search retains checks only for the same address. | Apply pending migrations in staging and reload with a second Team login. |
| 3 | Customer and suppression checks | Missing pages or failed buyer checks stop recommendations. One team can hold one active pitch per Place. A team opt-out covers all copies of the Place. | Check existing collisions and the branch mapping. Confirm the real suppression data and roles. |
| 4 | Buyer identity and attribution | A tasting host, named payer and unique order reference are distinct. A payer seen in a later search goes to review. Multiple exact local accounts require review. | Resolve aliases explicitly with operators. Names alone cannot connect departments or create a universal buyer ID. |
| 5 | Toast history | Reads existing Cate account fields. One order, repeat orders and an explicitly churned account have separate routes. | Verify the imported account coverage and location assignments against a private export. Raw CSV ingestion stays in Cate. |
| 6 | Retention and acquisition | A current kitchen's buyers get reorder or reactivation review. Other kitchens' buyers need internal permission review. | Test buyer preferences and identity across branches. No cross-restaurant promotion is enabled. |
| 7 | Discovery | Eight optional specialty searches add title, production, design, investment, healthcare administration, sports nutrition, software and nonprofit buyers. A standard search stays at 17 requests. | Sample real results for relevance by market. The specialty filters favor precision and can miss brands with generic names. |
| 8 | Fit and tasting priority | One territory plan drives the list and detail view. Service mismatch, negative site evidence and duplicate families affect recommendations. Specialty buyers need meal evidence or reported group size of at least 25 for a tasting. | Compare recommendations with fulfilled orders by restaurant type. Scores are heuristics, not conversion probabilities. |
| 9 | Research automation | Team operators start and stop a filtered batch. Checks run in groups of ten. Save the site research first, then recheck buyer identity before verifying up to one published address per location. | Check live quotas, retry behavior and time per location. Runs are foreground only. No background worker has been deployed. |
| 10 | Approval | Editable templates use the host and kitchen. A published, on-domain address must pass both verifier checks. Team rechecks incoming mail and buyer status before approval. Approval records the draft. Logging an actual contact is separate. | Confirm approvers and sender permissions. Delivery is manual. No outbound transport is configured. |
| 11 | Follow-ups and outcomes | Notes, replies, holds, scheduling, delivered tastings, actual costs and paid orders share a timeline. A read-only check can find incoming Cate threads for operator confirmation. | Verify the mailbox contract with real staging permissions. Establish an order reconciliation and corrections process before using the ledger for reporting. |
| 12 | Portfolio queue | Filter the daily queue by restaurant, work type and name. A portfolio refresh shares one account lookup. Activity totals cover the selected restaurants and stay independent of task filters. | Simulated queues passed at 25, 50 and 100 restaurants with 25 prospects each. Measure real database performance, browser responsiveness and operator workload. |

## How to interpret the pilot

- **An established catering kitchen** has existing transactions. Confirm that known customers leave cold outreach. Measure response time, manual minutes per order, online orders and repeat purchases separately.
- **A kitchen starting catering** needs new business. Track delivered tastings, confirmed referral links, food sales, actual costs and later orders. A scheduled visit has no effect on conversion. A second order from one tasting adds revenue and leaves the converted tasting count unchanged.
- **Conversion** equals distinct delivered tastings with a confirmed paid order divided by all delivered tastings. No deliveries means no measured rate. Orders with unknown attribution count only in overall paid sales. A free menu's list price does not establish tasting cost. Revenue alone cannot establish ROI.
- **Timing defaults** use Central calendar days. A reply surfaces on the day received, a delivered tasting after one day and a logged contact after three days. Operators can set another date. An indefinite hold lasts until review resumes. Another unanswered contact calls for review. These are adjustable workflow assumptions with no automatic sends.
- **Identity limits** apply at every step. A case-insensitive order reference must be unique within the team. Include the location in references if the source recycles IDs. A referral can be logged by its host with a different payer. The system does not merge the accounts.

## Next staging run

1. Check for duplicate active claims with the query in the README. Compare migration history, then apply missing files in chronological order to an isolated staging project. The new customer check reads the history table, so apply its migration before releasing the updated function.
2. Use two test kitchens, two authorized testers and an unrelated account. Confirm that the unrelated account cannot read or write history. Confirm that simultaneous updates reject a stale save and that a closed lead releases only its own claim.
3. Link each test kitchen to its correct Cate location. Verify a past local buyer, another kitchen's buyer, an ambiguous record, a referral payer and a do-not-contact account. Disconnect a lookup and confirm that the queue pauses.
4. Start a small research run with confirmed test credits. Stop it after the first saved result. Verify that retrying reuses that result. Check a published safe recipient, an unsafe one, a guessed address and a domain that resolves to a known customer.
5. Use the signed-in operator's Cate mailbox permissions. Review exact incoming email matches in Cate before recording replies. The check reads up to three addresses and the most recent 30 results per address. Verify that new replies, truncation or an unavailable mailbox pause approval. A missing match does not prove nobody replied. No mailbox content or customer IDs are copied into sales history.
6. Verify that blank payer names fail in the form and database. Log two paid orders against one delivered tasting and a third with no linked tasting. Confirm sales, conversion, unknown costs, duplicate blocking and persistence after sign-out. Compare against the source orders privately. Record any mismatch before proceeding with rollout.

## Reproduction

Run `npm ci`, `npm test`, `npm run build` and `npm run lint -- --max-warnings 0` from the repository root. Use `npm run dev` for the Preview flow. Database tests use PGlite with simulated Supabase authentication. Provider tests use controlled responses. Neither exercises live providers.

Start from `feat/relationship-follow-ups`. This branch includes the Team fixes and replaces the earlier patch files.
