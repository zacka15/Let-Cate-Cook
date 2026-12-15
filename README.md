# Let Cate Cook (beta)

**Resuming work?** Start with [AGENTS.md](AGENTS.md) for the product goals, current implementation, evidence and next priorities. Update it in the same change when those move.

Let Cate Cook is a sales workspace for a catering operator covering multiple kitchens. It recommends a next step for each buyer, tracks tastings and ties confirmed orders to revenue. Portfolio capacity still needs validation.

This branch runs separately from the ordering app. Team data lives in `lcc` and `lcc_private`. Use an isolated staging project and existing test logins for Team setup. Preview needs no account.

## Two modes

- **Preview** uses no database. Restaurants and prospects are saved in the tester's browser. Google Places works for anyone with the beta access code, and a counter in Netlify Blobs keeps usage under the free tier. Netlify variables: `GOOGLE_PLACES_API_KEY` and `BETA_ACCESS_CODE`, both **Functions scope only**.
- **Team** is for internal Cate staff with beta access. The server checks saved prospects against Cate accounts, opt-outs and active sales conversations. A matched local buyer may include a broad relationship stage and buyer category. Preview has no live buyer matching.

## What works today

- Sign in (Supabase email and password).
- Add a restaurant by name (Google search) or Place ID. Name, address, phone, website and Google's price level fill in.
- Set Cate's classification: price tier (under $20, $20–45, over $45), Cate offer (Catering partnership $995/mo, Group Dining $199/mo) and who sends (Cate portfolio manager, the restaurant's inbox, or both).
- Find organizations within 10, 20 or 30 miles: offices, medical, schools and community, venues and partners. Results are saved as prospects with distance and segment.
- Rank up to 12 sample candidates and show how the points add up. The operator confirms the host, timing and food budget before making an offer.
- Use Find contacts to research an organization and Verify to check a mailbox with Reoon. A mailbox check cannot confirm who owns the address.
- The [sales desk checklist](docs/critical-checklist.md) covers buyer history, filtered research batches, draft review, incoming mail checks and follow-up timing. Load a sample restaurant in Preview and select **Sales desk** to try the workflow with fictional data.
- Use **Open relationship history** on a prospect to log actual outreach, replies, tastings and paid orders. Closing one opportunity releases its claim. An explicit opt-out stops outreach to that Place for the whole team.
- A website assessment for each researched prospect (rules, no AI yet; `server/assessment.mjs`): research reads up to 4 team/contact pages and 2 events/careers pages, then records evidence that the organization buys food for groups (catering, rep lunches, staff meals, trainings, meetings, events, preferred-caterer lists), evidence against (own kitchen, no outside food, possibly closed), headcount, number of locations and the likely booker, each with the quote and page it came from. The assessment describes the organization only, so it can be reused for every restaurant; `fitScore` in `src/buyers.ts` adds its points (−20 to +16) and shows the evidence first in the reasons. The same output shape is meant for an AI assessment later (`method: 'ai'`).
- A hard monthly cap keeps Google Places inside the free tier (see `docs/google-places-setup.md`).

Draft approval only saves text. An authorized operator handles real email and text delivery.

## Next

Validate the [staging checklist](docs/critical-checklist.md) with the two pilot kitchens. Add an explicit buyer account and preference flow before automating cross-restaurant offers.

## Setup

1. Apply pending files under `supabase/migrations` in chronological order. A new Team install needs `20261208180000_lcc_beta_schema.sql`, `20261214120000_lcc_team_research.sql` and `20261215090000_lcc_sales_history.sql`. First check for active collisions using the query below. Resolve duplicates with the relationship owner before adding the unique index. Apply the history migration before releasing the Team handler because buyer checks now consult confirmed payers. Use the SQL editor in the intended project. Avoid `supabase db push` against Cate's shared project.
2. **Expose the schema:** Supabase dashboard → Project Settings → Data API → Exposed schemas → add `lcc` (keep everything already listed). Don't add `lcc_private`.
3. **Team access:** add existing Cate logins to the beta (nothing in `public` or `auth` changes):
   ```sql
   insert into lcc.orgs (name) values ('Cate') returning id;
   insert into lcc.profiles (org_id, auth_user_id, role, email)
   select '<org id from above>', id, 'owner', email from auth.users where lower(email) = lower('<their Cate login email>');
   ```
4. **Netlify:** create a site from this repo. Environment variables:
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`: Cate project's URL and publishable key (all scopes).
   - Keep `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_PLACES_API_KEY` and `REOON_API_KEY` in **Functions scope only**. Never prefix them with `VITE_`. The optional `REOON_MONTHLY_CAP` defaults to 300. Set it to 0 to disable checks. On Netlify the same site shares a Reoon counter across Preview and Team. Separate sites and local runs have separate counters. If sharing a key, allocate the total budget across sites.
5. **Google Places key:** follow `docs/google-places-setup.md`.
6. **Daily cleanup (optional):** Google allows coordinates to be kept for 30 days. Run `select lcc_private.forget_stale_google_locations();` daily. A restaurant whose location was cleared asks to be re-added before a new territory search.

### Team rollout

Check for competing active conversations before running the second migration.

```sql
select org_id, google_place_id, count(*)
from lcc.sales_prospects
where status in ('queued', 'contacted')
group by org_id, google_place_id having count(*) > 1;
```

During onboarding, an administrator links each verified branch in `lcc_private.cate_location_links`. The `restaurant_id` comes from `lcc.sales_restaurants.id` and `cate_location_id` comes from Cate's `public.locations.id`. The table starts empty. Unresolved account matches wait for review. Never infer a link from the restaurant name.

- A matching organization whose primary location is the linked kitchen goes to reorder review. Order counts and dates are account-level indicators. Confirm the individual organizer and order history.
- A matching organization at another linked kitchen goes to internal review. An imported order grants no cross-restaurant marketing permission. Check buyer preferences before proposing an introduction.
- Account opt-outs take precedence. A location can have only one active pitch per team. This constraint applies only to sales work. It does not limit customer ordering.
- Matching uses organization names, websites and Google place IDs. It cannot establish individual identity or individual consent. The Team handler reads Cate accounts with server credentials. Keep Team roles exclusive to internal staff and use Preview for restaurant demos.

## Develop

```sh
npm ci                 # no environment file needed to load the sample
npm run dev            # /api/places runs locally through Vite
npm test               # handler tests, RLS, and a check that the migration touches nothing outside lcc
npm run build && npm run lint
```

Stack matches Cate: Vite, React, TypeScript, Supabase (row-level security, `private` schema, security-definer functions for service-only work), Netlify Functions, and `node --test`.
