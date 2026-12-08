# Let Cate Cook (beta)

Sales automation beta for Cate: one city manager running catering sales for 20+ restaurants.

**This is separate from the live Cate app.** It has its own Supabase project, its own Netlify site and no connection to `bengraves8/cate` or its data. Tables copy Cate's shapes (`orgs`, `profiles`, `accounts`, `locations`, `contacts`) so the work can be merged into Cate later.

## What works today

- Sign in (Supabase email and password).
- Add a restaurant by Google Place ID. Name, address, phone, website and Google's price level fill in.
- Set Cate's classification: price tier (under $20, $20–45, over $45), Cate offer (Catering partnership $995/mo, Group Dining $199/mo) and who sends (Cate portfolio manager, the restaurant's inbox, or both).
- Find organizations within 10, 20 or 30 miles: offices, medical, schools and community, venues and partners. Results are saved as prospects with distance and segment.
- A hard monthly cap keeps Google Places inside the free tier (see `docs/google-places-setup.md`).

Nothing in this beta sends email or texts. Real outreach needs Zack's and Ben's approval first.

## Next

Contact finding and Reoon verification, per-restaurant strategy (repeat buyers, sample drops, big relationships), the outreach queue with approval, and the city console from the prototype.

## Setup

1. **Supabase:** create a new project for the beta (not Cate's). Apply the migrations in `supabase/migrations/` in order (`supabase db push`, or paste them into the SQL editor).
2. **First user:** in Supabase Auth, add a user with a password. Then in the SQL editor:
   ```sql
   insert into public.orgs (name) values ('Cate') returning id;
   insert into public.profiles (org_id, auth_user_id, role, email)
   values ('<org id from above>', '<auth user id>', 'owner', '<their email>');
   ```
3. **Netlify:** create a site from this repo. Environment variables:
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`: from the beta's Supabase project (all scopes).
   - `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_PLACES_API_KEY`: **Functions scope only**. Never prefix these with `VITE_`.
4. **Google Places key:** follow `docs/google-places-setup.md`.
5. **Daily cleanup (optional):** Google allows coordinates to be kept for 30 days. Schedule `select private.forget_stale_google_locations();` daily with pg_cron. A restaurant whose location was cleared asks to be re-added before a new territory search.

## Develop

```sh
npm install
cp .env.example .env   # fill in the beta project's values
npm run dev            # /api/places runs locally through Vite
npm test               # handler tests plus migrations in an in-memory Postgres
npm run build && npm run lint
```

Stack matches Cate: Vite, React, TypeScript, Supabase (row-level security, `private` schema, security-definer functions for service-only work), Netlify Functions, and `node --test`.
