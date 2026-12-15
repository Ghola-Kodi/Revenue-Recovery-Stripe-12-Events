# Stripe Revenue Recovery & Churn Intelligence

## Overview

RevEng is an interactive engineering demo for a Stripe recurring-payment recovery workflow. The landing page is a live email demo: a visitor enters their email, chooses one of 12 Stripe events, and watches a simulated event move through the pipeline before receiving the matching customer email through Klaviyo. The `/system` page is an open dashboard where no account is required to inspect seeded events, view payment-health calculations, or trigger the local failure-to-recovery walkthrough.

## Problem

Payment failures arrive as retried webhooks, but a recovery workflow must preserve event integrity, avoid duplicate side effects, select the right customer action, and stop reminders immediately when payment succeeds. Metrics also need clear denominators rather than unsupported recovery promises.

## Implementation

The Next.js App Router application uses TypeScript and Supabase Postgres. Stripe webhook requests are verified against the raw body before event persistence. A Postgres RPC inserts each event using its Stripe event ID as the idempotency constraint and creates an async job in the same transaction. An authenticated worker claims jobs with `FOR UPDATE SKIP LOCKED`, retries failures with exponential backoff, and processes invoice failure/payment and charge success events.

The dunning state is persisted as a sequence with transition records. An observed invoice payment or successful charge exits an active sequence and stores the recovery outcome. Row Level Security scopes authenticated reads by a server-managed tenant claim. Public anonymous reads are restricted to the synthetic demo tenant's fixture event rows; private payment and webhook records are not publicly readable.

Customer messaging is a separate, server-side adapter. The home-page sampler builds a simulated Stripe event locally, then returns a six-step trace: simulated event, webhook simulation, store/queue, worker, Klaviyo profile/event, and Klaviyo email. When Supabase is configured, the simulated event is stored in the demo tenant and the existing worker handler runs against it; otherwise those stages are labeled simulated. With Klaviyo configured, the server subscribes the recipient and tracks a `Stripe Event Email Requested` event whose properties carry the selected copy. A Klaviyo flow renders that copy into one shared HTML template. Without credentials the page stays in preview mode and never claims an email was sent.

## Product walkthrough

1. On the home page, enter your email, choose one of 12 Stripe events, and request the email it should trigger. The pipeline panel shows each step and its live/simulated status. With Klaviyo configured, the selected sample is sent through a Klaviyo flow; otherwise the page clearly labels itself as preview only.
2. Open `/system` and review the six metrics and weekly failed/recovered activity.
3. Select an event to see its sanitized payload, handler, and signature/idempotency status.
4. Click **Simulate failed payment**. A local synthetic invoice enters the event list and transitions to recovered after the demo delay.
5. Read `/flow`, `/architecture`, and `/security` for the decline branches and backend controls.

The sampler's Stripe event and webhook stages are deliberately labeled as simulated; no Stripe API call, charge, or customer is created. When Supabase is configured, the simulated event is stored in the demo tenant and the existing worker handler runs. The browser-only failure simulation is also labeled and does not claim to call Stripe or execute the server worker.

## Stack

Next.js App Router · TypeScript · Supabase Postgres/RLS/Realtime · Stripe Node SDK · SQL job queue · Klaviyo Events/Profiles APIs. Postmark remains a planned adapter point; no customer messages are sent through it.

## Synthetic benchmark assumptions

The decline-code recovery percentages displayed in the application are scenario assumptions for explaining flow branching. They are generated for this demo and are not Stripe-wide benchmarks or observed customer outcomes.

## Operational status

Local setup, schema, seed data, webhook route, worker endpoint, the simulated-event pipeline, and the Klaviyo email sampler are in the repository. The sampler requires a Klaviyo private API key, a sender domain, and a flow built on the documented metric before it can send; Supabase enables the live store/queue and worker stages for simulated events. A public Vercel deployment, external worker schedule, Stripe test credentials, and Loom recording have not been provisioned. Do not treat the repository or seeded demo as a configured production service.
