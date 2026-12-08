# Google Places setup

Cate uses Google Places API (New) for two things:

| Use | Endpoint | Google SKU | Free each month | Cate's cap |
| --- | --- | --- | --- | --- |
| Look up a restaurant by its Place ID (name, address, phone, website, hours, price range) | Place Details | Place Details Enterprise | 1,000 | 900 |
| Find organizations near a restaurant (offices, medical, schools and community, venues) | Nearby Search | Nearby Search Pro | 5,000 | 4,500 |

Free amounts and field tiers were checked on December 8, 2026 against Google's [pricing list](https://developers.google.cn/maps/billing-and-pricing/pricing) and [place data fields](https://developers.google.com/maps/documentation/places/web-service/data-fields). Nearby Search asks only for Pro fields, so it never moves into the Enterprise SKU.

## How the cap works

Before every Google call, `/api/places` reserves one unit in `private.google_places_usage` through `reserve_google_places_call`. If the month's cap is used up, the reservation is refused and Google is not called. The caller gets "This month's free-tier limit … is used up." Months follow Pacific time, as Google Cloud billing does. A failed call still counts, which errs on the side of staying free. The database refuses any cap above the free tier.

Each territory search makes one Nearby Search request per segment (four by default). Each request returns at most 20 places, nearest first. So 4,500 calls cover about 1,100 territory searches a month.

## Create the key (one time)

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project named `cate-places` (or pick an existing Cate project).
2. Link a billing account to the project. Google requires one even when usage stays inside the free amounts.
3. Go to **APIs & Services → Library**, search for **Places API (New)** and click **Enable**. The older "Places API" is a different product; it is not needed.
4. Go to **APIs & Services → Credentials → Create credentials → API key**.
5. Edit the new key:
   - **Name:** `cate-places-server`
   - **API restrictions:** Restrict key, then select only **Places API (New)**.
   - **Application restrictions:** None. Netlify Functions do not have fixed IP addresses, so the key stays server-side instead and is never sent to the browser.
6. Optional extra safety: in **IAM & Admin → Quotas & System Limits**, filter for Places API (New). If per-day limits are offered for Nearby Search and Get Place, set them to 145 and 29 (the monthly caps divided by 31). Also add a budget alert at $1 under **Billing → Budgets & alerts**. Alerts only notify you; they do not stop usage.

## Where the key goes

In Netlify, open the Let Cate Cook site → **Site configuration → Environment variables → Add a variable**:

- Key: `GOOGLE_PLACES_API_KEY`
- Value: the key from step 4
- Scopes: **Functions** only
- Then trigger a new deploy so the function reads it.

Never put the key in a `VITE_` variable, the repository, or chat. Locally, put it in `.env` (ignored by git) only if you need to test against Google.

## Before first use

Apply the migration `supabase/migrations/20261208170100_google_places_usage_cap.sql`. Without it, the usage check fails and the endpoint refuses to call Google.

## Calling it

`POST /api/places` with a signed-in beta team member's bearer token (roles owner, admin or member):

```json
{"action":"restaurant","placeId":"ChIJ..."}
{"action":"nearby","latitude":36.17,"longitude":-86.68,"radiusMiles":10,"segments":["office","medical","school","partner"]}
```

`radiusMiles` is 30 at most (Nearby Search allows 50 km). The browser cannot choose place types, field masks or caps.

## Storing results

Google's terms allow Place IDs to be stored. Latitude and longitude may be cached for up to 30 days, then must be refreshed ([service terms](https://cloud.google.com/archive/maps-platform/terms/maps-service-terms-20260610)). When prospect results are saved, keep the Place ID as the lasting key and refresh coordinates after 30 days.
