# GIFTer roadmap

Reviewed 2026-11-29 against commit `11f3050` (2026-01-17), the tip of `main`
at the time of the review. This file is a snapshot of the repo and a short live
check of https://gifter-applocal.vercel.app. Update it as each item below ships.

## Shipped

- **Steps 1 and 2 (auth and RLS gaps, application layer).** Removed the open
  fetch and the debug routes, and stopped service-role writes from trusting a
  caller-supplied `list_id`. Pro from Checkout is granted only for a completed
  subscription checkout whose `client_reference_id` is that user and whose
  subscription status is `active` or `trialing`. Details are on steps 1 and 2
  below. Schema, RLS, auth cookies, and the second Stripe path are unchanged.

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
| Free vs Pro limits | Partial | Enforced only when creating a gift: 2 people and 6 gifts per season (`lib/entitlements.ts`). `past_due` still counts as Pro. A stale `lib/limits.ts` says 3 gifts and is unused. Client-side deletes do not go through this check. |
| Pro checkout and portal | Partial, two copies | The UI calls `/api/billing/checkout` (`STRIPE_PRICE_ID`) and `/api/billing/portal`. A second pair, `/api/stripe/checkout` and `/api/stripe/portal`, uses `STRIPE_PRICE_ID_YEARLY` and a success URL (`/upgrade/success`) that does not exist. Nothing in the UI calls the second pair. |
| Stripe webhook | Written, not proven | `/api/stripe/webhook` verifies the signature, dedupes on `stripe_events`, and updates `profiles`. Those tables are not in the repo, so a missing table makes every event return 500. `checkout.session.completed` and `/billing/success` grant Pro only for a completed subscription checkout whose `client_reference_id` is that user and whose subscription is `active` or `trialing` (step 2). Later subscription events still treat `past_due` as Pro. |
| Share a person or a list | Partial | The button on `/gifts` posts to `/api/share`, stores a `gift_shares` row, and `/share/[token]` shows gift titles to anyone with the link. The route uses the caller's own list and only a season on that list (step 2). |
| Explore categories (For Him / Her / Them / Home) | Complete as a static catalog | Hardcoded Amazon links (`amzn.to` and `tag=morganjayne-20`) with an affiliate disclosure. This is the affiliate fallback, and it does not call Amazon's API. |
| Explore trending and Popular | Stub | `/explore` reads `gift_stats`. The only writer is `/api/gifts/[giftId]/done`, which no UI calls and which updates columns (`status`, `done_at`, `price`, `category`) the rest of the app does not use. Saving a trending gift omits the recipient, so `/api/gifts` rejects it. `/explore/popular` is copy that says Pro tools are "on the way." |
| Amazon Product Advertising API | Stub | `/api/amazon/products` signs PA-API requests. No page calls it. |
| Tracking sync | Dead | `SyncTrackingButton` posts to `/api/aftership/sync`. That route was deleted. The button is not rendered. |
| Devices | Stub | Settings shows "2 max" and a revoke button. Nothing in the app inserts into `user_devices`. |
| Account delete | Partial | Deletes `user_devices`, `profiles`, and the auth user. Does not delete gifts, seasons, lists, or shares, and does not cancel Stripe. |
| Recipient gender / age | Dead UI | The gifts page can display `gender` and `age_range` from `recipient_wrapups`. The editor (`RecipientDetailsSheet`) and the server action that writes them are unused. |
| Pricing and upgrade pages | Complete enough | Both start `/api/billing/checkout`. Price shown in the UI is $9/year. The charged amount is whatever `STRIPE_PRICE_ID` points at. |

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
deleting a gift, saving a profile name, deleting a device, and reading
`profiles` / `seasons` on the client.

### Schema in git

`supabase/migrations/` has one file, `20250102_add_goal_date_to_seasons.sql`,
which adds `goal_date` and `goal_date_set_at` to `public.seasons`. There is no
`CREATE TABLE` and no RLS policy in the repo. The live database was built in
the Supabase dashboard and is not reproducible from this checkout.

Tables and columns the code expects:

- `profiles` — `id`, `email`, `name`, `is_pro`, `subscription_status`, `current_period_end`, `stripe_customer_id`, `stripe_subscription_id`, `pro_expires_at`
- `gift_lists` — `id`, `owner_id`, `created_at`, `share_token`
- `seasons` — `id`, `name`, `list_id`, `is_active`, `budget`, `goal_date`, `goal_date_set_at`, `created_at`, `is_wrapped_up`, `wrapped_up_at`
- `gifts` — `id`, `title`, `recipient_name`, `cost`, `tracking_number`, `shipping_status`, `delivery_eta`, `wrapped`, `list_id`, `season_id`, `created_at`
- `recipient_wrapups` — `season_id`, `list_id`, `recipient_key`, `wrapped_up_at`, `gender`, `age_range` (unique on the first three)
- `gift_shares` — `id`, `list_id`, `season_id`, `scope`, `recipient_key`, `share_token`, `created_at`
- `user_devices` — `id`, `user_id`, `device_label`, `last_seen_at`, `created_at`
- `stripe_events` — `event_id` (unique)
- `billing_events` — `user_id`, `event_type`, `stripe_event_id`, `payload`
- `gift_stats` — `id`, `title`, `category`, `price_bucket`, `count`, `updated_at`, `created_at`
- RPC `increment_gift_stat(p_title, p_category, p_price_bucket)`

The done-route also reads `gifts.status`, `gifts.done_at`, `gifts.category`, and `gifts.price`. Nothing else does. Treat those as leftover column names, not the real schema.

### Routes

UI: `/`, `/login`, `/auth/callback`, `/gifts`, `/settings`, `/pricing`, `/upgrade`, `/billing/success`, `/explore`, `/explore/popular`, `/explore/for-him`, `/explore/for-her`, `/explore/for-them`, `/explore/for-the-home`, `/share/[token]`.

API that the UI actually calls: `/api/auth/session`, `/api/gifts`, `/api/gifts/[giftId]`, `/api/gifts/summary`, `/api/seasons/new`, `/api/seasons/[seasonId]/budget`, `/api/seasons/[seasonId]/goal-date`, `/api/share`, `/api/billing/checkout`, `/api/billing/portal`, `/api/billing/sync`, `/api/settings`, `/api/account/delete`, `/api/stripe/webhook`.

Present and unused or unfinished: `/api/stripe/checkout`, `/api/stripe/portal`, `/api/share/create`, `/api/share/recipient`, `/api/gifts/[giftId]/done`, `/api/explore`, `/api/amazon/products`. `/api/explore` is fetched by the explore page, but the page has no working writer, so it is an empty state in practice. Removed in step 1: `/api/link-preview`, `/api/debug/auth-redirect`, `/api/debug/subscription`.

### Env var names

Never commit values. `.gitignore` ignores `.env*` and `.vercel`.

Required for the core app:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_PRICE_ID` (the price the live checkout uses)
- `STRIPE_WEBHOOK_SECRET`
- `NEXT_PUBLIC_APP_URL`

Also read, not all of them needed:

- `APP_URL` (was only read by the removed debug route; nothing reads it now)
- `STRIPE_PRICE_ID_YEARLY` (only the unused `/api/stripe/checkout`)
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

- Two Stripe checkout implementations and two price env vars. Only `/api/billing/*` is wired to the buttons.
- Webhook handler exists and is not a stub. Checkout completion no longer grants Pro without an `active` or `trialing` subscription, and the success page no longer attaches a session to a different user (step 2). `past_due` still counts as Pro on later subscription events.
- `/api/share` and the gifts-page server actions that write with the service role now use the caller's list (step 2). RLS is still not in the repo, so browser writes are unchanged.
- Gift delete, profile rename, and device revoke run in the browser with the anon key. Whether that is safe depends on RLS that is not in the repo.
- Login collects gender and age, then ignores them. `LoginForm` takes `nextPath` and never uses it.
- `AuthRedirectGate` reloads `/gifts` for logged-out people.
- `lib/limits.ts` (`MAX_FREE_GIFTS = 3`) disagrees with the enforced limit of 6.
- AfterShip sync, screenshot share, PA-API route, and the "done gift" stats route are leftover. The link-preview grid was removed in step 1. Screenshot share writes `gift_lists.share_token`; the public share page only looks up `gift_shares.share_token`.
- `/api/settings` has repeated fallback blocks that log the same error twice, and it logs Stripe customer ids on every request, including production.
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
a service-role key. Publishable keys are meant to be public only when Row Level
Security is on. It is recoverable from this public history. Rotating it does
nothing useful if the replacement is still shipped as `NEXT_PUBLIC_*` and RLS
is off. Confirm whether the live anon key is this same value, then fix RLS
(next section) before deciding to rotate.

The Amazon associate tag `morganjayne-20` is in the explore pages on purpose.
It is not a secret.

### Auth and RLS gaps

RLS cannot be audited from this repo. There are zero policies in git. Most
server code uses the service role, which bypasses RLS. The gaps below are in
the application, independent of whatever the dashboard currently has.

1. **`/api/link-preview` was an unauthenticated open fetch.** It GETed any `http(s)` URL the caller supplied and returned Open Graph tags. Nothing in the UI used it. **Shipped:** route and `LinkPreviewGrid` deleted.
2. **`/api/debug/auth-redirect` was unauthenticated and live.** It returned the configured app URL and whether it matched the expected custom domain. Confirmed 200 on the Vercel host during this review. **Shipped:** route deleted.
3. **`/api/debug/subscription` returned billing internals** to any logged-in user: Stripe customer and subscription ids, and the first 7 characters of `STRIPE_SECRET_KEY` (enough to tell test from live). The gifts page linked it for one hardcoded email, but the route itself only checked that some user was logged in. **Shipped:** route and the Debug link deleted.
4. **`/api/share` did not check list ownership.** Any logged-in user who could guess or reuse a `list_id` and `season_id` could rotate that list's share token. The share page then shows gift titles. **Shipped:** the route loads the caller's list with `getOrCreateCurrentList`, ignores `list_id` from the body, and only shares a season on that list.
5. **Service-role server actions trusted ids from the form.** `reopenRecipient` did not check the list at all. `wrapUpSeason`, `reopenSeason`, and `updateRecipientDetails` checked that the season was on the submitted list, not that the list belonged to the caller. Settings' reopen action does check ownership. **Shipped:** those four actions, plus `markRecipientWrappedUp`, ignore the submitted `list_id` and write only when the season is on the caller's list.
6. **`/billing/success` wrote Pro from `session_id` onto the cookie user.** It did not require `client_reference_id` to match, and it did not require `payment_status` paid. The webhook could also mark Pro `active` when the Checkout session had no subscription. **Shipped:** both grant Pro only when the session is a completed subscription checkout, `client_reference_id` is that user, payment status is `paid` or `no_payment_required` (trials and $0 checkouts), and the subscription status is `active` or `trialing`. `past_due` on later subscription events is unchanged (item 10).
7. **Browser writes assume RLS.** Deleting a gift, renaming the profile, and revoking a device use the anon client. If those tables were created without RLS, the public anon key is enough to read and write them. Export the policies and move deletes behind the same list check as `PATCH /api/gifts/[giftId]`.
8. **`/api/explore` is unauthenticated** and reads `gift_stats` with the service role. Low impact if that table is only aggregate titles. Still do not leave a service-role route public without a reason.
9. **Account delete is incomplete**, so a "deleted" user can leave gift rows and a live Stripe subscription behind.
10. **Failed invoices keep Pro.** `invoice.payment_failed` sets `subscription_status` to `past_due` and `is_pro` to true. `isPro()` treats `past_due` as paid. Decide if that grace is intentional.
11. **Access-token cookie outlives the token**, and there is no middleware. Server rendering and route handlers each reimplement `getAccessToken`. That is how the January auth fixes kept stacking.
12. **Share tokens on the unused routes use `Math.random`.** The live `/api/share` path uses `crypto.randomBytes`, which is fine. Do not revive the other routes as-is.
13. **`/api/settings` logs Stripe customer and subscription ids** in production.

`/api/billing/sync` lets a signed-in user pull their Stripe subscription onto their profile, matched by email if no customer id is stored. That is a reasonable repair button. It should stay limited to that user's own email.

## 5. Next steps

Each item is one PR. Do them in this order. Do not add features on top of the
auth and data bugs.

1. **Remove the open routes. Shipped.** Deleted `/api/link-preview`, `LinkPreviewGrid`, `/api/debug/auth-redirect`, and `/api/debug/subscription`. Removed the hardcoded email Debug link on `/gifts`. Nothing in the UI called the link-preview route.
2. **Check ownership on every service-role write. Shipped.** `/api/share` and the gifts-page server actions (`reopenRecipient`, `wrapUpSeason`, `reopenSeason`, `updateRecipientDetails`, and `markRecipientWrappedUp`) load the caller's list via `getOrCreateCurrentList` and ignore any other `list_id`. They write only when the season is on that list. On `/billing/success` and in `checkout.session.completed`, Pro is set only when `client_reference_id` is that user and the subscription status is `active` or `trialing`. Other service-role writes already scoped to the signed-in user (gift create and edit, season budget and goal date, settings reopen, billing checkout and portal, billing sync, account delete). Billing sync is still the repair button and still matches Stripe by that user's own email.
3. **Commit the database.** Export the live tables, the `increment_gift_stat` function, and the RLS policies into `supabase/migrations`. Turn RLS on for every table the browser can touch. Move gift delete to an API route that checks `list_id`, same as edit. Until that export exists, do not assume the historical publishable key is harmless.
4. **Keep one Stripe path.** Delete `/api/stripe/checkout` and `/api/stripe/portal` so `STRIPE_PRICE_ID_YEARLY` cannot drift from `STRIPE_PRICE_ID`. Confirm `stripe_events` and `billing_events` exist (part of step 3) so the webhook is not failing closed. Stop the settings route from logging Stripe ids. In the Stripe dashboard, point the webhook at `/api/stripe/webhook` and subscribe to `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed`.
5. **Fix sign-in before any more auth patches.** Store the Supabase session with `@supabase/ssr` cookies instead of copying a short-lived access token into a 30-day cookie. Drop gender and age from the login form until something saves them. Put a safe `next` on `emailRedirectTo` (the server allowlist is only `/` and `/gifts`; keep it that tight). Send logged-out `/gifts` to `/login` instead of reloading itself.
6. **Delete dead code in one pass.** `SyncTrackingButton`, `ShareScreenshotButton`, `/api/share/create`, `/api/share/recipient`, `/api/amazon/products`, `/api/gifts/[giftId]/done`, unused `openStripeCheckout`, and `lib/limits.ts`. Either render `RecipientDetailsSheet` or delete it and the unused `updateRecipientDetails` action. Fix Explore "save" only if trending is still a goal; otherwise hide the button. Trending stays empty until a real "done" action writes `gift_stats` with the columns the gifts table actually has.
7. **Finish account deletion.** In `/api/account/delete`, cancel the Stripe subscription when there is one, then delete that user's shares, gifts, wrapups, seasons, list, and profile, then the auth user. Either implement device registration or remove the devices card so it does not imply a limit the app never enforces.
8. **Upgrade Next.js off 16.1.0.** Audit's stated fix is 16.4.6. Do it in its own PR and re-run `tsc` and `next build`. The app uses Server Actions, so the Server Action advisories apply.
9. **Add CI for what already passes.** A workflow that runs `npm ci`, `tsc --noEmit`, and `next build` with placeholder Supabase env vars. Leave lint non-blocking until `no-explicit-any` is turned down to a warning or cleaned up. A 160-error lint job will only teach people to ignore CI.
10. **Replace the boilerplate README.** Document the env names above, `npm run dev`, and the two hosts. Turn `productionBrowserSourceMaps` off once the cookie bug in step 5 is fixed and production stack traces are no longer the debugging tool. Pick one canonical host and make Supabase auth redirects and Stripe return URLs match it.

After those, the product work that was started and never finished is: a real trending list, Popular as something other than a teaser, and PA-API only if the static affiliate lists are not enough. The static Amazon grids are the part that already works.

## Checks run for this review

- `git log` / full-history secret scan of all 146 commits (kinds and commits only; no values printed).
- `npm ci`, `npx tsc --noEmit`, `npm run lint`, `npm audit`, `npm run build` with and without placeholder env.
- `GET https://gifter-applocal.vercel.app/` (307) and `GET /api/debug/auth-redirect` (200). No logged-in click-through. Stripe and Supabase were not called with real credentials, so webhook delivery and live RLS are unverified. Step 3 is how to close that.
