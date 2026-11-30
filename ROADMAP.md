# GIFTer roadmap

Reviewed 2026-11-29 against commit `11f3050` (2026-01-17), the tip of `main`
at the time of the review. Updated 2026-11-30 for step 4. This file is a
snapshot of the repo and a short live check of https://gifter-applocal.vercel.app.
Update it as each item below ships.

## Shipped

- **Steps 1 and 2 (auth and RLS gaps, application layer).** Removed the open
  fetch and the debug routes, and stopped service-role writes from trusting a
  caller-supplied `list_id`. Pro from Checkout is granted only for a completed
  subscription checkout whose `client_reference_id` is that user and whose
  subscription status is `active` or `trialing`. Details are on steps 1 and 2
  below. Auth cookies are unchanged. The second Stripe path was removed in
  step 4.
- **Step 3 (database in git).** `supabase/migrations/20250101_baseline_live_schema.sql`
  records the live public schema and does nothing when those nine tables
  already exist. `20261129_close_profile_and_rls_holes.sql` drops the anon
  dev-list policies, stops signed-in users from writing Pro and Stripe columns
  on `profiles` (name updates stay on the anon client), folds the overlapping
  `owner_id` / `user_id` policies into one policy per action, and locks down
  `handle_new_user`. Gift delete goes through `DELETE /api/gifts/[giftId]`.
  The devices card is gone: `user_devices` is not in the live database.
  Apply order and risks are on step 3 below. The migrations have not been
  applied to the live database.
- **Step 4 (one Stripe path).** Deleted `/api/stripe/checkout` and
  `/api/stripe/portal`. Checkout and the portal are only `/api/billing/*`
  (`STRIPE_PRICE_ID`). `/api/settings` no longer logs Stripe customer or
  subscription ids. The webhook handles the five events in step 4, dedupes on
  `stripe_events`, and turns Pro off on cancellation and expiration. `past_due`
  still counts as Pro. The pricing UI's $9/year matches the only live price.

History runs from `e91362a` (2025-12-22, "Initial gift tracker with Supabase
integration") through 146 commits on `main` only. There is no Lovable project
config and no `lovable` string in the tree. The stall shows up as the commit
messages themselves ("add gift stall fix attempt 6", "hopefully this works",
"Paywall fix try 3") and as duplicated or abandoned paths left in the code.

## 1. What the app does today

GIFTer is a signed-in gift tracker. A person has one gift list, split into
seasons (Christmas, birthdays, and so on). Each season has people, gifts with a
cost and an optional tracking number, a budget, a goal date, and a wrapped
state. Free accounts are capped. Pro is a yearly Stripe subscription. Explore
is a mix of a curated Amazon affiliate catalog and an unfinished "trending"
list.

| Flow | Status | What actually happens |
| --- | --- | --- |
| Magic-link sign-in | Partial | Email OTP works. Gender and age are required on the form and then thrown away. `next` is not passed into the email link, so people land on `/` even when they came from somewhere else. |
| Session cookie | Partial | The browser keeps a Supabase session. `AuthSessionSync` copies the access token into an httpOnly `sb-access-token` cookie (30-day `maxAge`). Server pages trust that cookie. Supabase access tokens expire in about an hour, so server pages go "logged out" unless a tab is open to refresh the cookie. A refresh-token cookie is read on `/login` and never written. |
| Home | Complete enough | Signed-out visitors are redirected to `/login`. Signed-in visitors see season summaries from `/api/gifts/summary`. |
| Seasons, gifts, budget, goal date, wrap-up | Mostly complete | Create season, add gift, edit gift, mark wrapped / arrived / in transit, budget pill, goal date, wrap or reopen a person or a whole season. Add and edit go through API routes that check the caller's list. |
| Free vs Pro limits | Partial | Enforced only when creating a gift: 2 people and 6 gifts per season (`lib/entitlements.ts`). `past_due` still counts as Pro. A stale `lib/limits.ts` says 3 gifts and is unused. Deletes do not go through this check. |
| Pro checkout and portal | One path | The UI calls `/api/billing/checkout` (`STRIPE_PRICE_ID`) and `/api/billing/portal`. The unused `/api/stripe/checkout` and `/api/stripe/portal` pair is gone (step 4), so nothing reads `STRIPE_PRICE_ID_YEARLY`. |
| Stripe webhook | Handles five events; live delivery not sent | `/api/stripe/webhook` verifies the signature, dedupes on `stripe_events.event_id`, and records `billing_events` (`stripe_event_id` unique). A duplicate returns 200. A failed profile write returns 500 and leaves the event unmarked so Stripe retries. `checkout.session.completed` grants Pro only for a completed subscription checkout whose `client_reference_id` is that user and whose subscription is `active` or `trialing`. Subscription created, updated, and deleted turn Pro off for `canceled`, `unpaid`, `incomplete`, `incomplete_expired`, and `paused`, and when the subscription is deleted. Pro stays on if another subscription for that customer is still `active`, `trialing`, or `past_due`. `invoice.payment_failed` still sets `past_due` and `is_pro` true, except when the profile is already `canceled` or `incomplete_expired`. |
| Share a person or a list | Partial | The button on `/gifts` posts to `/api/share`, stores a `gift_shares` row, and `/share/[token]` shows gift titles to anyone with the link. The route uses the caller's own list and only a season on that list (step 2). |
| Explore categories (For Him / Her / Them / Home) | Complete as a static catalog | Hardcoded Amazon links (`amzn.to` and `tag=morganjayne-20`) with an affiliate disclosure. This is the affiliate fallback, and it does not call Amazon's API. |
| Explore trending and Popular | Stub | `/explore` reads `gift_stats`. The only writer is `/api/gifts/[giftId]/done`, which no UI calls and which updates columns (`status`, `done_at`, `price`, `category`) the rest of the app does not use. Saving a trending gift omits the recipient, so `/api/gifts` rejects it. `/explore/popular` is copy that says Pro tools are "on the way." |
| Amazon Product Advertising API | Stub | `/api/amazon/products` signs PA-API requests. No page calls it. |
| Tracking sync | Dead | `SyncTrackingButton` posts to `/api/aftership/sync`. That route was deleted. The button is not rendered. |
| Devices | Removed | The live database has no `user_devices` table. The settings card, revoke button, and the account-delete query against that table are gone. |
| Account delete | Partial | Deletes `profiles` and the auth user. Does not delete gifts, seasons, lists, or shares, and does not cancel Stripe. |
| Recipient gender / age | Dead UI | The gifts page can display `gender` and `age_range` from `recipient_wrapups`. The editor (`RecipientDetailsSheet`) and the server action that writes them are unused. |
| Pricing and upgrade pages | Matches the live price | Both start `/api/billing/checkout`. The UI says $9/year (`/pricing` and `/upgrade`). On 2026-11-30 the live account had one product, GIFTer Pro, and one price: $9 USD, billed yearly (`price_1Sk77oRvsbQzlsnqdze9czQq`). Checkout charges `STRIPE_PRICE_ID`, which has to be that price. |

Logged-out `/gifts` renders "logging you in" and `AuthRedirectGate`, which after
700ms navigates to `/gifts` again even when there is no session. A separate
banner does link to `/login`.

## 2. Architecture

App Router only. There is no `pages/` directory and no `middleware.ts`.

| Piece | Version / shape |
| --- | --- |
| Next.js | 16.1.0 (Turbopack). `npm audit` offers 16.4.6. |
| React | 19.2.3 |
| TypeScript | 5, `strict: true` |
| Tailwind | 4, via `@tailwindcss/postcss` |
| Supabase | `@supabase/supabase-js` ^2.89.0, `@supabase/ssr` ^0.8.0 |
| Stripe | `stripe` ^20.1.0, API version `2025-12-15.clover` in `lib/stripe.ts` |
| Lint | ESLint 9, `eslint-config-next` 16.1.0 |

Data access is almost all `lib/supabaseAdmin.ts` (service role, RLS bypassed).
The browser client (`lib/supabase.ts`, anon key) is still used for the session,
saving a profile name, and reading `profiles` / `seasons` on the client.
Gift delete is `DELETE /api/gifts/[giftId]`, which checks the caller's list
the same way `PATCH /api/gifts/[giftId]` does.

### Schema in git

`supabase/migrations/` has three files. Apply them in this order. The live
database's migration history was empty on 2026-11-29, so all three are new to
it even though the objects already exist.

1. `20250101_baseline_live_schema.sql` — the live public schema (tables,
   constraints, indexes, RLS, policies, `handle_new_user`,
   `increment_gift_stat`, and the `on_auth_user_created` trigger). No-op when
   all nine tables already exist.
2. `20250102_add_goal_date_to_seasons.sql` — adds `goal_date` and
   `goal_date_set_at` if they are missing. They are already in the live table
   and in the baseline, so this is a no-op in both cases.
3. `20261129_close_profile_and_rls_holes.sql` — the security fix. This is the
   one that changes the live database. See step 3.

The catalog export did not include `profiles.name` or `profiles.email`. The
settings screen already selects both and saves `name` from the browser. The
security migration adds those two columns as nullable text. `user_devices` is
not in the live database and is not created.

Tables and columns the code expects:

- `profiles` — `id`, `email`, `name`, `tier`, `is_pro`, `subscription_status`, `current_period_end`, `stripe_customer_id`, `stripe_subscription_id`, `pro_expires_at`, `created_at`, `updated_at`. `name` and `email` are added by the security migration; the export did not have them.
- `gift_lists` — `id`, `name`, `owner_id`, `user_id`, `share_token`, `created_at`. The app writes `owner_id` only.
- `seasons` — `id`, `name`, `list_id`, `is_active`, `budget`, `goal_date`, `goal_date_set_at`, `created_at`, `is_wrapped_up`, `wrapped_up_at`. `list_id` has no foreign key.
- `gifts` — `id`, `title`, `recipient_name`, `cost`, `tracking_number`, `shipping_status`, `delivery_eta`, `carrier`, `wrapped`, `list_id`, `season_id`, `created_at` (`timestamp without time zone`). `season_id` has no foreign key.
- `recipient_wrapups` — `season_id`, `list_id`, `recipient_key`, `wrapped_up_at`, `gender`, `age_range` (unique on the first three). `list_id` has no foreign key.
- `gift_shares` — `id`, `list_id`, `season_id`, `scope`, `recipient_key`, `share_token`, `created_at`. RLS is `deny_all`; only the service role is granted.
- `stripe_events` — `event_id` primary key, `created_at`. `deny_all`, service role only.
- `billing_events` — `user_id`, `event_type`, `stripe_event_id`, `payload`, `created_at`. `deny_all`, service role only.
- `gift_stats` — `id`, `title`, `category`, `price_bucket`, `count`, `updated_at`, `created_at`. `deny_all`, service role only.
- RPC `increment_gift_stat(p_title, p_category, p_price_bucket)` — security invoker. Client JWTs cannot write `gift_stats`.

The done-route also reads `gifts.status`, `gifts.done_at`, `gifts.category`, and `gifts.price`. Nothing else does. Treat those as leftover column names, not the real schema.

### Routes

UI: `/`, `/login`, `/auth/callback`, `/gifts`, `/settings`, `/pricing`, `/upgrade`, `/billing/success`, `/explore`, `/explore/popular`, `/explore/for-him`, `/explore/for-her`, `/explore/for-them`, `/explore/for-the-home`, `/share/[token]`.

API that the UI actually calls: `/api/auth/session`, `/api/gifts`, `/api/gifts/[giftId]`, `/api/gifts/summary`, `/api/seasons/new`, `/api/seasons/[seasonId]/budget`, `/api/seasons/[seasonId]/goal-date`, `/api/share`, `/api/billing/checkout`, `/api/billing/portal`, `/api/billing/sync`, `/api/settings`, `/api/account/delete`, `/api/stripe/webhook`.

Present and unused or unfinished: `/api/share/create`, `/api/share/recipient`, `/api/gifts/[giftId]/done`, `/api/explore`, `/api/amazon/products`. `/api/explore` is fetched by the explore page, but the page has no working writer, so it is an empty state in practice. Removed in step 1: `/api/link-preview`, `/api/debug/auth-redirect`, `/api/debug/subscription`. Removed in step 4: `/api/stripe/checkout`, `/api/stripe/portal`.

### Env var names

Never commit values. `.gitignore` ignores `.env*` and `.vercel`.

Required for the core app:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_PRICE_ID` (the price checkout charges; the only live price is `price_1Sk77oRvsbQzlsnqdze9czQq`, $9 USD yearly)
- `STRIPE_WEBHOOK_SECRET`
- `NEXT_PUBLIC_APP_URL`

Also read, not all of them needed:

- `APP_URL` (was only read by the removed debug route; nothing reads it now)
- `STRIPE_PRICE_ID_YEARLY` (nothing reads this after step 4; remove it from Vercel)
- `AMAZON_PAAPI_ACCESS_KEY`, `AMAZON_PAAPI_SECRET_KEY`, `AMAZON_PARTNER_TAG`, `AMAZON_PARTNER_TYPE`, `AMAZON_MARKETPLACE` (only the unused PA-API route)
- `VERCEL_ENV`, `NODE_ENV`

The clients in `lib/supabase.ts` and `lib/supabaseAdmin.ts` are constructed at import time. A build or a server process without `NEXT_PUBLIC_SUPABASE_URL` throws `supabaseUrl is required` while collecting page data.

### Deploy

No `vercel.json`, no Dockerfile, no GitHub Actions. Vercel builds `main`.
`next.config.ts` turns on `productionBrowserSourceMaps` and allows images from
`m.media-amazon.com`.

Two hosts show up. Metadata and `README_DEV.md` use
`https://gifter.skeletonkeysolution.com`. The Vercel alias the owner gave is
`https://gifter-applocal.vercel.app`. On 2026-11-29 the Vercel host returned
307 for `/` (the signed-out redirect) with the GIFTer title, and
`/api/debug/auth-redirect` returned 200 with `is_expected_domain: true`, so
production `NEXT_PUBLIC_APP_URL` is the custom domain. `APP_URL` is unset there.
The canonical production host in code is `https://gifter.skeletonkeysolution.com`
(`metadataBase` and the Open Graph URL in `app/layout.tsx`, and `README_DEV.md`).
On 2026-11-30 a live webhook endpoint already pointed at
`https://gifter.skeletonkeysolution.com/api/stripe/webhook`. Its `api_version`
was unset, so Stripe renders events in the account's default API version. The
handler reads both that shape and `2025-12-15.clover` (the version in `lib/stripe.ts`).

`README.md` is still the create-next-app boilerplate. `README_DEV.md` is the
only real note: gift creates must go through `createGift()`, and it names the
custom domain.

## 3. Health

Checked on Node 22 with a clean `npm ci` (377 packages).

| Check | Result |
| --- | --- |
| `npm ci` | Passed. `npm audit`: 18 advisories (1 critical, 12 high, 4 moderate, 1 low). The critical one is `next` 16.1.0. Audit says the fix is `next@16.4.6`. Do not run `npm audit fix --force` as a drive-by. |
| `npx tsc --noEmit` | Passed. |
| `npm run lint` | Failed. 160 errors and 10 warnings across 48 files. 152 errors are `@typescript-eslint/no-explicit-any`. The rest are 5 `<a>` to `/` on explore pages, one `prefer-const`, one `prefer-as-const`, one `setState` in an effect (`SeasonGoalProgress`), plus warnings for unused vars and hook deps. |
| `npm run build` with no env | Failed. Compiled, then `supabaseUrl is required` while collecting page data for `/api/explore`. |
| `npm run build` with placeholder Supabase URL and keys | Passed. 26 app routes. Static explore pages log `IMG_DEBUG` during the build because `AmazonProductGrid` calls `console.debug` outside the dev-only guard. |

There are no tests and no CI workflow.

### Bugs and leftovers worth knowing

- Checkout and the portal are only `/api/billing/*` (step 4). Nothing reads `STRIPE_PRICE_ID_YEARLY`.
- Webhook handler covers the five events in step 4. Checkout completion still grants Pro only for an `active` or `trialing` subscription tied to that user (step 2). Cancellation and expiration set `is_pro` false. `past_due` still counts as Pro.
- `/api/share` and the gifts-page server actions that write with the service role now use the caller's list (step 2). RLS for the live database is in `supabase/migrations` (step 3) and still has to be applied by hand.
- Profile rename still runs in the browser with the anon client, against `profiles.name`. Gift delete now goes through the API. The devices card is gone.
- Login collects gender and age, then ignores them. `LoginForm` takes `nextPath` and never uses it.
- `AuthRedirectGate` reloads `/gifts` for logged-out people.
- `lib/limits.ts` (`MAX_FREE_GIFTS = 3`) disagrees with the enforced limit of 6.
- AfterShip sync, screenshot share, PA-API route, and the "done gift" stats route are leftover. The link-preview grid was removed in step 1. Screenshot share writes `gift_lists.share_token`; the public share page only looks up `gift_shares.share_token`.
- `/api/settings` no longer logs Stripe customer or subscription ids, and the duplicated fallback error logs are gone (step 4). The JSON profile still returns those ids to the signed-in user.
- The Debug link on `/gifts` (hardcoded personal email, opening `/api/debug/subscription`) was removed in step 1.
- `productionBrowserSourceMaps: true` ships browser source maps in production.

## 4. Security

The GitHub repo is public. `.env` files are gitignored. This review scanned the
current tree and all 146 commits for Stripe secrets (`sk_` / `rk_` / `whsec_`),
Supabase service-role and secret keys (`sb_secret_`, service-role JWTs), AWS
access-key ids, GitHub and Slack tokens, private-key blocks, and database URLs
with passwords. Values are not repeated here.

### Secrets

**Current tree: none.** No `.env` file was ever committed. No Stripe secret
key, no Stripe webhook secret, no Supabase service-role key, no `sb_secret_`
key, no AWS key, and no private key appears in the current tree or anywhere
in git history.

**History: one finding.** A Supabase publishable key and the project URL were
hardcoded in `lib/supabase.ts`, then removed the same day.

| Commit | Date | File | What |
| --- | --- | --- | --- |
| `762161d` | 2025-12-28 | `lib/supabase.ts` | Introduced a hardcoded Supabase project URL and a publishable key (`sb_publishable_...`), in a line that does not even parse (`process.env.<url>`). |
| `09ad959` | 2025-12-28 | `lib/supabase.ts` | Still contains that publishable key (full form on the removed line, suffix on the added line) and the project URL. |
| `0ef6fc0` | 2025-12-28 | `lib/supabase.ts` | Removes the hardcoding and goes back to `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. The deletion is still in history. |

This is the client publishable key, the same class as the anon key. It is not
a service-role key. It is recoverable from this public history. The live export
shows RLS enabled on every public table, so the key being public is the normal
Supabase setup. The hole is the anon dev-list policies, which the security
migration drops. Rotating the publishable key does nothing useful while the
replacement is still shipped as `NEXT_PUBLIC_*`.

The Amazon associate tag `morganjayne-20` is in the explore pages on purpose.
It is not a secret.

### Auth and RLS gaps

RLS for the live database is now in `supabase/migrations` (step 3). It was
exported on 2026-11-29: every public table has RLS on, and none use `FORCE ROW
LEVEL SECURITY`. Most server code uses the service role, which bypasses RLS.
The gaps below are in the application, independent of whatever the dashboard
currently has. The SQL in step 3 has not been applied yet.

1. **`/api/link-preview` was an unauthenticated open fetch.** It GETed any `http(s)` URL the caller supplied and returned Open Graph tags. Nothing in the UI used it. **Shipped:** route and `LinkPreviewGrid` deleted.
2. **`/api/debug/auth-redirect` was unauthenticated and live.** It returned the configured app URL and whether it matched the expected custom domain. Confirmed 200 on the Vercel host during this review. **Shipped:** route deleted.
3. **`/api/debug/subscription` returned billing internals** to any logged-in user: Stripe customer and subscription ids, and the first 7 characters of `STRIPE_SECRET_KEY` (enough to tell test from live). The gifts page linked it for one hardcoded email, but the route itself only checked that some user was logged in. **Shipped:** route and the Debug link deleted.
4. **`/api/share` did not check list ownership.** Any logged-in user who could guess or reuse a `list_id` and `season_id` could rotate that list's share token. The share page then shows gift titles. **Shipped:** the route loads the caller's list with `getOrCreateCurrentList`, ignores `list_id` from the body, and only shares a season on that list.
5. **Service-role server actions trusted ids from the form.** `reopenRecipient` did not check the list at all. `wrapUpSeason`, `reopenSeason`, and `updateRecipientDetails` checked that the season was on the submitted list, not that the list belonged to the caller. Settings' reopen action does check ownership. **Shipped:** those four actions, plus `markRecipientWrappedUp`, ignore the submitted `list_id` and write only when the season is on the caller's list.
6. **`/billing/success` wrote Pro from `session_id` onto the cookie user.** It did not require `client_reference_id` to match, and it did not require `payment_status` paid. The webhook could also mark Pro `active` when the Checkout session had no subscription. **Shipped:** both grant Pro only when the session is a completed subscription checkout, `client_reference_id` is that user, payment status is `paid` or `no_payment_required` (trials and $0 checkouts), and the subscription status is `active` or `trialing`. `past_due` on later subscription events is unchanged (item 10).
7. **Browser writes assume RLS. Shipped in the app; the SQL still has to be applied.** Gift delete is `DELETE /api/gifts/[giftId]` and checks the caller's list. Device revoke is removed with the devices card (`user_devices` is not in the live database). Profile rename still uses the anon client and updates only `name`. The security migration revokes client `UPDATE` on `is_pro`, `tier`, `pro_expires_at`, `subscription_status`, `current_period_end`, `stripe_customer_id`, and `stripe_subscription_id`, and drops the anon dev-list policies. Until that migration is applied, a signed-in user can still write those columns through the Data API.
8. **`/api/explore` is unauthenticated** and reads `gift_stats` with the service role. Low impact if that table is only aggregate titles. Still do not leave a service-role route public without a reason.
9. **Account delete is incomplete**, so a "deleted" user can leave gift rows and a live Stripe subscription behind.
10. **Failed invoices keep Pro.** `invoice.payment_failed` sets `subscription_status` to `past_due` and `is_pro` to true, unless the profile is already `canceled` or `incomplete_expired` (step 4). `isPro()` treats `past_due` as paid. That grace is unchanged. Decide later if it should stay.
11. **Access-token cookie outlives the token**, and there is no middleware. Server rendering and route handlers each reimplement `getAccessToken`. That is how the January auth fixes kept stacking.
12. **Share tokens on the unused routes use `Math.random`.** The live `/api/share` path uses `crypto.randomBytes`, which is fine. Do not revive the other routes as-is.
13. **`/api/settings` logged Stripe customer and subscription ids** in production. **Shipped:** the production log is gone. A non-production debug log remains and does not include the ids. The JSON profile still returns them to that signed-in user.

`/api/billing/sync` lets a signed-in user pull their Stripe subscription onto their profile, matched by email if no customer id is stored. That is a reasonable repair button. It should stay limited to that user's own email.

## 5. Next steps

Each item is one PR. Do them in this order. Do not add features on top of the
auth and data bugs.

1. **Remove the open routes. Shipped.** Deleted `/api/link-preview`, `LinkPreviewGrid`, `/api/debug/auth-redirect`, and `/api/debug/subscription`. Removed the hardcoded email Debug link on `/gifts`. Nothing in the UI called the link-preview route.
2. **Check ownership on every service-role write. Shipped.** `/api/share` and the gifts-page server actions (`reopenRecipient`, `wrapUpSeason`, `reopenSeason`, `updateRecipientDetails`, and `markRecipientWrappedUp`) load the caller's list via `getOrCreateCurrentList` and ignore any other `list_id`. They write only when the season is on that list. On `/billing/success` and in `checkout.session.completed`, Pro is set only when `client_reference_id` is that user and the subscription status is `active` or `trialing`. Other service-role writes already scoped to the signed-in user (gift create and edit, season budget and goal date, settings reopen, billing checkout and portal, billing sync, account delete). Billing sync is still the repair button and still matches Stripe by that user's own email.
3. **Commit the database. Shipped in git; not applied to the live database.** Two new migrations, plus the existing goal-date file. Apply them by hand, in this order, on project `ktytdcsnobuitlailuno`. The live migration history was empty, so the Supabase CLI would try to run all three.

   1. `supabase/migrations/20250101_baseline_live_schema.sql` — records the live schema (9 tables, constraints, indexes, RLS enabled, all 44 policies, `handle_new_user`, `set_updated_at`, `increment_gift_stat`, and `on_auth_user_created`). **No-op on the live database**, because all nine tables already exist. It does not rewrite policies or rows. If only some of the nine tables exist, it aborts instead of creating the rest.
   2. `supabase/migrations/20250102_add_goal_date_to_seasons.sql` — `ADD COLUMN IF NOT EXISTS` for `goal_date` and `goal_date_set_at`. **No-op on the live database**; those columns are already there, and the baseline creates them on an empty database.
   3. `supabase/migrations/20261129_close_profile_and_rls_holes.sql` — **this is the one that changes live data definitions.** It drops every `*_anon_dev_single` policy (anon key could read and change list `bcea95cb-892c-45d7-971c-8fb9be5d5137`). It revokes client `INSERT`/`UPDATE` on `profiles` and grants `INSERT (id, email, name)` and `UPDATE (name)` back, so the settings name save keeps working and only the service role can write `is_pro`, `tier`, subscription, and Stripe columns. It replaces overlapping `owner_id` and `user_id` policies with one policy per action whose predicate is the OR of the old ones (seasons update stays `owner_id` only, because that was the only non-anon update policy). It sets `handle_new_user` to `search_path = ''` and revokes `EXECUTE` from `PUBLIC`, `anon`, and `authenticated`. It adds nullable `profiles.name` and `profiles.email` (the export did not have them; settings already uses them) and non-unique indexes on `gift_lists.owner_id`, `gift_lists.user_id`, and `gifts.list_id`.

   Risks of file 3: logged-out use of that one dev list stops working (the app does not reference the id). A client upsert that sets `is_pro` starts failing; settings now inserts `id` and `email` only, and checkout, the webhook, billing sync, and `/billing/success` use the service role. `handle_new_user` should still fire for new signups (trigger execution does not need `EXECUTE`); the next new account is the check. Adding `name` and `email` does not rewrite existing rows (they stay null; the screen already falls back to the auth email). The new indexes take a brief lock on small tables. Missing foreign keys were left off because an orphan row would make the `ALTER` fail, and the row data was not exported. `user_devices` was not created. GraphQL still lists the tables the anon and authenticated roles can `SELECT`. Leaked-password protection is a dashboard setting, not SQL. Do not re-run the baseline after dropping `public.profiles`; that file would recreate the old policies, including the anon dev-list ones.
4. **Keep one Stripe path. Shipped.** Deleted `/api/stripe/checkout` and `/api/stripe/portal`. Nothing reads `STRIPE_PRICE_ID_YEARLY`. `/api/billing/checkout` and `/api/billing/portal` are the only checkout and portal routes. `/api/settings` no longer logs Stripe customer or subscription ids, and each duplicated fallback error log is one log.

   The webhook needs these events:

   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`

   On 2026-11-30 the live endpoint `we_1UhIK4RvsbQzlsnqnrm0Dqyc` already subscribed to that list and pointed at `https://gifter.skeletonkeysolution.com/api/stripe/webhook`. That host is the canonical one in `app/layout.tsx`. Do not add a second endpoint. Its `api_version` was unset (account default). Pin it to `2025-12-15.clover` so it matches `lib/stripe.ts`. The handler still accepts a pre-Clover payload: period end is read from the subscription item, then from the old subscription field; the invoice's subscription id is read from `parent.subscription_details`, then from `invoice.subscription`.

   Idempotency uses the existing tables. `stripe_events.event_id` is the primary key. A second delivery returns 200 and does not write the profile again. `billing_events.stripe_event_id` is unique; a duplicate insert counts as already recorded. If the profile write throws, the event is left unmarked and the handler returns 500 so Stripe retries.

   Pro turns off when the subscription is deleted or its status is `canceled`, `unpaid`, `incomplete`, `incomplete_expired`, or `paused`. Cancel-at-period-end stays Pro while Stripe still reports `active`, and turns off when Stripe later sends `canceled` or `deleted`. If that customer still has another subscription in `active`, `trialing`, or `past_due`, the profile follows that one. `past_due` still counts as Pro. `invoice.payment_failed` still sets `subscription_status` to `past_due` and `is_pro` to true, and it skips that write when the profile is already `canceled` or `incomplete_expired`.

   `/pricing` and `/upgrade` say $9/year. The only live price is `price_1Sk77oRvsbQzlsnqdze9czQq` on GIFTer Pro: 900 cents, USD, recurring yearly. Checkout charges `STRIPE_PRICE_ID`. Set that var to this price.

   Vercel env vars this path needs: `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` (signing secret of the endpoint above), `NEXT_PUBLIC_APP_URL` (`https://gifter.skeletonkeysolution.com`), plus `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. `STRIPE_PRICE_ID_YEARLY` can be removed.
5. **Fix sign-in before any more auth patches.** Store the Supabase session with `@supabase/ssr` cookies instead of copying a short-lived access token into a 30-day cookie. Drop gender and age from the login form until something saves them. Put a safe `next` on `emailRedirectTo` (the server allowlist is only `/` and `/gifts`; keep it that tight). Send logged-out `/gifts` to `/login` instead of reloading itself.
6. **Delete dead code in one pass.** `SyncTrackingButton`, `ShareScreenshotButton`, `/api/share/create`, `/api/share/recipient`, `/api/amazon/products`, `/api/gifts/[giftId]/done`, unused `openStripeCheckout`, and `lib/limits.ts`. Either render `RecipientDetailsSheet` or delete it and the unused `updateRecipientDetails` action. Fix Explore "save" only if trending is still a goal; otherwise hide the button. Trending stays empty until a real "done" action writes `gift_stats` with the columns the gifts table actually has.
7. **Finish account deletion.** In `/api/account/delete`, cancel the Stripe subscription when there is one, then delete that user's shares, gifts, wrapups, seasons, list, and profile, then the auth user. The devices card is already gone (step 3); `user_devices` does not exist.
8. **Upgrade Next.js off 16.1.0.** Audit's stated fix is 16.4.6. Do it in its own PR and re-run `tsc` and `next build`. The app uses Server Actions, so the Server Action advisories apply.
9. **Add CI for what already passes.** A workflow that runs `npm ci`, `tsc --noEmit`, and `next build` with placeholder Supabase env vars. Leave lint non-blocking until `no-explicit-any` is turned down to a warning or cleaned up. A 160-error lint job will only teach people to ignore CI.
10. **Replace the boilerplate README.** Document the env names above, `npm run dev`, and the two hosts. Turn `productionBrowserSourceMaps` off once the cookie bug in step 5 is fixed and production stack traces are no longer the debugging tool. Pick one canonical host and make Supabase auth redirects and Stripe return URLs match it.

After those, the product work that was started and never finished is: a real trending list, Popular as something other than a teaser, and PA-API only if the static affiliate lists are not enough. The static Amazon grids are the part that already works.

## Checks run for this review

- `git log` / full-history secret scan of all 146 commits (kinds and commits only; no values printed).
- `npm ci`, `npx tsc --noEmit`, `npm run lint`, `npm audit`, `npm run build` with and without placeholder env.
- `GET https://gifter-applocal.vercel.app/` (307) and `GET /api/debug/auth-redirect` (200). No logged-in click-through. Stripe and Supabase were not called with real credentials, so webhook delivery is unverified.
- Step 3: the three migration files were applied on a local Postgres 16 with a stub `auth.users` (empty database, second baseline run, then the security migration, then the baseline again). The second and third baseline runs skipped. Signup still inserted a profile after `EXECUTE` was revoked. An authenticated role could update `name` and could not update `is_pro` or Stripe columns; the service role could. `npx tsc --noEmit` and `npm run build` with placeholder Supabase env passed. The SQL has not been applied to the live project.
- Step 4: `npx tsc --noEmit` passed. `npm run build` with placeholder Supabase env passed. The route list no longer includes `/api/stripe/checkout` or `/api/stripe/portal`. Read-only Stripe check on 2026-11-30: one product (GIFTer Pro), one price ($9/year, `price_1Sk77oRvsbQzlsnqdze9czQq`), one webhook endpoint at the custom-domain URL subscribed to the five events above. No live event was sent.
