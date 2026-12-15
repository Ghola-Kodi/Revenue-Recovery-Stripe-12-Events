# RevEng — Stripe Revenue Recovery Demo

An interactive, no-login portfolio demo for exploring payment health, webhook processing, decline-aware dunning, and the customer emails each Stripe event should trigger. The landing page is a live demo: enter an email, pick one of 12 Stripe events, watch the simulated event move through the pipeline, and receive the matching customer email through Klaviyo.

## What works in the demo

- The home page (`/`) is the email sampler. A visitor enters their email, chooses one of 12 Stripe events, and sees a six-step pipeline trace: simulated Stripe event, webhook simulation, store/queue, worker, Klaviyo profile/event, and Klaviyo email. With Klaviyo configured, the email is sent through a real Klaviyo flow; without credentials the page runs in clearly labeled preview mode.
- The Stripe event is always simulated (Option A): no Stripe API call, charge, customer, or signature is created. When Supabase is configured, the simulated event and its job are stored in the public demo tenant and processed with the existing worker handler; otherwise those stages are simulated and labeled as such in the trace.
- `/system` is the seeded payment dashboard and local recovery simulation. “Simulate failed payment” adds a local synthetic `invoice.payment_failed`, shows the sequence running, and emits a recovery after 4.2 seconds. It is intentionally not presented as a Stripe delivery.
- Click an event on the system dashboard to inspect the fixture payload, status, handler, and whether a Stripe signature actually applied.
- `/flow`, `/architecture`, `/case-study`, and `/security` explain the sequence and the backend boundaries.
- With Supabase configured, the system dashboard reads seeded events, SQL-computed metrics, and weekly activity through public-demo API routes. Supabase Realtime is enabled for fixture events.

Klaviyo delivery is implemented for the home-page sampler when `KLAVIYO_PRIVATE_API_KEY` is configured; the flow and sender domain must also be set up in Klaviyo as described below. Postmark remains a planned adapter point. A Vercel deployment and Loom recording have not been provisioned.

## Stack

- Next.js App Router, React, TypeScript, Tailwind CSS
- Supabase Postgres, Row Level Security, Realtime
- Stripe Node SDK webhook signature verification
- Postgres job table and authenticated worker endpoint
- Klaviyo Events and Profiles APIs (server-side email sampler)
- Simulated Stripe event builder and pipeline trace returned by the sampler API

## Run locally

Node.js 20–22 is required.

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`. The public demo works without credentials.

## Optional Supabase-backed seeded demo

1. Create a Supabase project and configure `.env.local` from `.env.example`.
2. Apply `supabase/migrations/20261203160000_revenue_recovery.sql` using the Supabase SQL editor.
3. Run `supabase/seed.sql` to generate 90 days of synthetic events and payment outcomes.
4. Enable `pg_cron`, then run `supabase/schedule_signals.sql` for 15-minute signal refreshes and daily 90-day event retention.
5. Add `public.events` to the `supabase_realtime` publication if it was not added by the migration.

The public demo tenant is `00000000-0000-4000-8000-000000000001`. Its public RLS access is limited to rows flagged `is_demo_fixture`; payment tables and non-fixture webhook events are not exposed to anonymous users.

When `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured, simulated events from the home-page sampler are stored as demo fixtures in this tenant and processed by the existing worker handler. They can therefore appear in the system dashboard's event stream. Without those values the sampler marks the store/queue and worker stages as simulated.

## Stripe test-mode webhook and async worker

Set server-only values in `.env.local`:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_TENANT_ID` — UUID for a separate, non-demo tenant present in `public.tenants`. Do not use the public demo tenant.
- `SUPABASE_SERVICE_ROLE_KEY`
- `WORKER_SECRET` — a long random secret used to authenticate worker requests.

The endpoint is `POST /api/webhooks/stripe`. It verifies the raw request body with Stripe's `constructEvent`, then calls the transactional `enqueue_stripe_event` function. That function stores the event under its unique Stripe event ID and creates a job in the same transaction.

The webhook does not run handlers inline. A scheduler/worker must call `POST /api/workers/process-events` with `Authorization: Bearer <WORKER_SECRET>`. The worker claims jobs with `FOR UPDATE SKIP LOCKED`, processes supported invoice and charge events, records dunning transitions, and retries failures with backoff. Stale running jobs can be reclaimed. Configure a recurring external scheduler for the worker endpoint before expecting queued work to run.

Useful local setup:

```bash
stripe listen --forward-to http://localhost:3000/api/webhooks/stripe
```

Use the signing secret printed by Stripe CLI for `STRIPE_WEBHOOK_SECRET`. Test webhook deliveries using Stripe test mode only.

## Simulated event sampler and Klaviyo delivery (`/`)

The home page lets a visitor enter their email, choose one of 12 Stripe events, and receive the customer email that event should trigger (for example `invoice.payment_failed`, `invoice.upcoming`, `invoice.paid`, or `charge.dispute.created`). The 12 events and their copy live in `src/lib/emails/stripe-events.ts`.

![RevEng Stripe event email demo with 12 event choices, pipeline trace, and email preview](docs/screenshots/events-page.png)

*Preview mode (shown above): the 12-event picker, pipeline trace, and email preview work without Klaviyo credentials.*

How a run works — the same six steps are rendered on the page and returned in the API trace:

1. `stripe-event` — the app builds a Stripe-shaped test event locally. No Stripe API call is made; no real charge or customer exists.
2. `webhook` — the event is treated as if it arrived at the webhook. The production endpoint verifies the `Stripe-Signature` header against the raw body; this simulation skips that check and labels the step as simulated.
3. `queue` — with Supabase configured, the event is stored once under its Stripe event ID and an `event_jobs` row is created. Without Supabase the step is clearly marked simulated.
4. `worker` — with Supabase configured, the job is claimed and the existing `dispatchStripeEvent` handler runs, updating payment/dunning tables for the event types the worker supports. Without Supabase this is simulated too.
5. `klaviyo` — the server subscribes the recipient and tracks a `Stripe Event Email Requested` event using the selected copy as event properties (`event_key`, `stripe_event`, `subject`, `preview_text`, `heading`, `body_one`, `body_two`, `cta_label`, `cta_url`).
6. `email` — the metric-triggered Klaviyo flow renders [`docs/klaviyo/email-template.html`](./docs/klaviyo/email-template.html) and sends the message. Delivery is asynchronous: “Klaviyo accepted” means the request was accepted, not that the email has landed.

The API route is `POST /api/klaviyo/stripe-event`. It validates the email, event and explicit consent, applies best-effort per-IP and per-recipient rate limits when Klaviyo is configured, and returns a run ID plus the six-step trace. It responds `202` when Klaviyo accepts the request, `200` for a preview run when Klaviyo is not configured, and `502` when Klaviyo rejects the request (the trace is still returned so the UI can show the failed step).

Without `KLAVIYO_PRIVATE_API_KEY` the home page is explicitly in preview mode: all 12 emails and the pipeline simulation are shown, but no email is sent.

Environment values (see `.env.example`):

- `KLAVIYO_PRIVATE_API_KEY` — server-only private key with `events:write`, `profiles:write`, `lists:write`, and `subscriptions:write` scopes.
- `KLAVIYO_LIST_ID` — optional list to subscribe recipients to; the list's single or double opt-in setting applies.
- `KLAVIYO_API_REVISION` — optional API revision, default `2026-10-15`.
- `KLAVIYO_METRIC_NAME` — optional metric name, default `Stripe Event Email Requested`.
- `NEXT_PUBLIC_APP_URL` — optional base URL for the call-to-action links in the email; falls back to the request origin.
- `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` — optional; enable the live store/queue and worker stages for simulated events in the demo tenant.

Klaviyo dashboard setup:

1. Set the environment values and restart the app.
2. Submit the form once with an inbox you control and that is not a reserved test address (not `@example.com`, `@test.com`, or a `.test`/`.example` name) so Klaviyo creates the `Stripe Event Email Requested` metric. No email sends yet because no flow exists.
3. In Klaviyo, create a flow triggered by that metric.
4. Add an Email step. Set the subject to `{{ event.extra.subject }}` and the preview text to `{{ event.extra.preview_text }}` (or copy the exact tags from **Preview & test**). Choose the HTML/code editor and paste [`docs/klaviyo/email-template.html`](./docs/klaviyo/email-template.html). Verify a sender domain in Klaviyo and pick the from/reply-to addresses.
5. Keep the flow audience at the default (not suppressed). If you add a "person can receive email marketing" filter, profiles only qualify after opt-in; with a double opt-in list the event is not replayed after confirmation, so use a single opt-in list for the demo.
6. Set the flow live and submit the home page again.

Notes:

- Use an inbox you control (for example, your own Gmail address). Klaviyo silently drops events for `@example.com`, `@test.com`, subdomains of reserved domains, and RFC 2606 names such as `*.test` or `*.example`. The form and API reject those before making any Klaviyo request, so there is no misleading `202` and no missing metric to debug.
- Klaviyo processes events and subscription jobs asynchronously. A `202` response means Klaviyo accepted the request, not that the email has landed.
- The rate limiter is in-memory and per server instance. Replace it with a shared store (or platform edge limits) before exposing the form to real traffic.
- The visitor's email is not written to this application's database. When Supabase is configured, the simulated event payload is stored in the demo tenant, but it contains only synthetic Stripe IDs — never the visitor's address. The address is sent to Klaviyo to deliver the requested sample.
- Simulated sampler events are labeled as demo fixtures and do not have a verified Stripe signature. If you want genuine Stripe test-mode deliveries, use the separate webhook path with the Stripe CLI and your own test tenant.

Quick local check (preview mode when no key is configured):

```bash
curl -s -X POST http://localhost:3000/api/klaviyo/stripe-event \
  -H 'content-type: application/json' \
  -d '{"email":"you@yourdomain.com","eventId":"payment-failed","consent":true}'
```

## Security and operations

- Never put service-role keys, Stripe secrets, worker credentials, or the Klaviyo private API key in `NEXT_PUBLIC_*` variables.
- The public demo API reads a fixed tenant and only returns fixture rows after redacting customer and payment details.
- The email sampler requires explicit consent, rejects reserved test domains, and never stores the submitted email in this application's database. The recipient address is sent to Klaviyo to deliver the requested sample.
- Authenticated tenant reads use the `app_metadata.tenant_id` JWT claim. Keep tenant claims server-managed.
- `public.prune_expired_events()` deletes stored event payloads older than 90 days; configure `pg_cron` as documented above.
- Review RLS, retention, tenant mapping, rate limits, and worker scheduling before using live data.

## Pages

- `/` — 12-event Stripe email demo with visible pipeline trace and Klaviyo delivery
- `/system` — seeded payment dashboard and local recovery simulation
- `/events` — legacy alias that redirects to `/`
- `/flow` — read-only decline-aware dunning sequence
- `/architecture` — webhook, queue, worker, and recovery path
- `/case-study` — implementation notes and explicitly synthetic benchmark assumptions
- `/security` — verification, idempotency, tenant access, and retention notes
- `/login` — retained Supabase Auth entry point for the original signed-in workspace

See [CASE_STUDY.md](./CASE_STUDY.md) for a one-page project summary.
