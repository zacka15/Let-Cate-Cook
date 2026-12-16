# Let Cate Cook (beta)

Sales automation beta for Cate: one city manager running catering sales for 20+ restaurants.

**[Roadmap: where this is going and where it stands →](docs/ROADMAP.md)** · **[Try it live →](https://letcatecook.netlify.app/cook/)**

**This is separate from the live Cate app.** It has its own repo and Netlify site, and no code in `bengraves8/cate`. Its data lives in Cate's Supabase project, but only in two schemas of its own, `lcc` and `lcc_private`. The migration creates nothing outside them and changes nothing that already exists (a test proves this against a Cate-like database). Logins are shared with Cate: sign in with an existing Cate login, and don't create new users for the beta, because Cate's sign-up triggers would run. Tables copy Cate's shapes (`orgs`, `profiles`, `accounts`, `locations`, `contacts`) so the work can be merged into Cate later.

## Two modes

- **Preview (now):** no database. Restaurants and prospects are saved in the tester's browser. Google Places works for anyone with the beta access code, and a counter in Netlify Blobs keeps usage under the free tier. Netlify variables: `GOOGLE_PLACES_API_KEY` and `BETA_ACCESS_CODE`, both **Functions scope only**.
- **Team (later):** set the Supabase variables below and the app switches to sign-in with Cate logins and the shared `lcc` schema.

## What works today

- Sign in (Supabase email and password).
- Add a restaurant by name (Google search) or Place ID. Name, address, phone, website and Google's price level fill in.
- Set Cate's classification: price tier (under $20, $20–45, over $45), Cate offer (Catering partnership $995/mo, Group Dining $199/mo) and who sends (Cate portfolio manager, the restaurant's inbox, or both).
- Find organizations within 10, 20 or 30 miles: offices, medical, schools and community, venues and partners. Results are saved as prospects with distance and segment.
- A first strategy per restaurant: sample drops (up to 4 a month), repeat buyers to work, and big relationships.
- Prospect status from New to Won or Not a fit.
- A website assessment for each researched prospect (rules, no AI yet; `server/assessment.mjs`): research reads up to 4 team/contact pages and 2 events/careers pages, then records evidence that the organization buys food for groups (catering, rep lunches, staff meals, trainings, meetings, events, preferred-caterer lists), evidence against (own kitchen, no outside food, possibly closed), headcount, number of locations and the likely booker, each with the quote and page it came from. The assessment describes the organization only, so it can be reused for every restaurant; `fitScore` in `src/buyers.ts` adds its points (−20 to +16) and shows the evidence first in the reasons. The same output shape is meant for an AI assessment later (`method: 'ai'`).
- A hard monthly cap keeps Google Places inside the free tier (see `docs/google-places-setup.md`).

Nothing in this beta sends email or texts. Real outreach needs Zack's and Ben's approval first.

## Next

Contact finding and Reoon verification, per-restaurant strategy (repeat buyers, sample drops, big relationships), the outreach queue with approval, and the city console from the prototype.

## Setup

1. **Database:** run `supabase/migrations/20261208180000_lcc_beta_schema.sql` once in Cate's Supabase SQL editor. Do not run `supabase db push` from this repo against Cate's project: it would add to Cate's migration history.
2. **Expose the schema:** Supabase dashboard → Project Settings → Data API → Exposed schemas → add `lcc` (keep everything already listed). Don't add `lcc_private`.
3. **Team access:** add existing Cate logins to the beta (nothing in `public` or `auth` changes):
   ```sql
   insert into lcc.orgs (name) values ('Cate') returning id;
   insert into lcc.profiles (org_id, auth_user_id, role, email)
   select '<org id from above>', id, 'owner', email from auth.users where lower(email) = lower('<their Cate login email>');
   ```
4. **Netlify:** create a site from this repo. Environment variables:
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`: Cate project's URL and publishable key (all scopes).
   - `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_PLACES_API_KEY`: **Functions scope only**. Never prefix these with `VITE_`.
5. **Google Places key:** follow `docs/google-places-setup.md`.
6. **Daily cleanup (optional):** Google allows coordinates to be kept for 30 days. Run `select lcc_private.forget_stale_google_locations();` daily. A restaurant whose location was cleared asks to be re-added before a new territory search.

## Develop

```sh
npm install
cp .env.example .env   # fill in the beta project's values
npm run dev            # /api/places runs locally through Vite
npm test               # handler tests, RLS, and a check that the migration touches nothing outside lcc
npm run build && npm run lint
```

Stack matches Cate: Vite, React, TypeScript, Supabase (row-level security, `private` schema, security-definer functions for service-only work), Netlify Functions, and `node --test`.
