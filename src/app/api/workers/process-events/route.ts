import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchStripeEvent } from "@/lib/stripe/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: NextRequest) {
  const secret = process.env.WORKER_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!secret || !provided) return false;
  const expectedBuffer = Buffer.from(secret);
  const providedBuffer = Buffer.from(provided);
  return expectedBuffer.length === providedBuffer.length && timingSafeEqual(expectedBuffer, providedBuffer);
}

export async function POST(request: NextRequest) {
  if (!process.env.WORKER_SECRET) {
    console.error("WORKER_SECRET is required to enable the event worker");
    return NextResponse.json({ error: "Worker is not configured" }, { status: 503 });
  }
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  const { data: jobs, error: claimError } = await supabase.rpc("claim_event_jobs", { p_limit: 10 });
  if (claimError) {
    console.error("Failed to claim Stripe event jobs", claimError);
    return NextResponse.json({ error: "Unable to claim worker jobs" }, { status: 500 });
  }

  let processed = 0;
  let failed = 0;
  for (const job of jobs ?? []) {
    try {
      const { data: storedEvent, error: eventError } = await supabase
        .from("events")
        .select("payload, tenant_id")
        .eq("id", job.event_id)
        .single();
      if (eventError) throw eventError;

      await dispatchStripeEvent(storedEvent.payload as Stripe.Event, supabase, storedEvent.tenant_id);
      const now = new Date().toISOString();
      const { error: finishError } = await supabase.from("event_jobs")
        .update({ finished_at: now, locked_at: null, last_error: null })
        .eq("id", job.id);
      if (finishError) throw finishError;
      const { error: eventUpdateError } = await supabase.from("events")
        .update({ status: "processed", processed_at: now })
        .eq("id", job.event_id);
      if (eventUpdateError) throw eventUpdateError;
      const { error: completeError } = await supabase.from("event_jobs")
        .update({ status: "complete" })
        .eq("id", job.id);
      if (completeError) throw completeError;
      processed += 1;
    } catch (error) {
      console.error(`Failed processing Stripe event job ${job.id}`, error);
      const terminal = job.attempts >= 8;
      const delaySeconds = Math.min(3600, 15 * (2 ** Math.max(0, job.attempts - 1)));
      const { error: retryError } = await supabase.from("event_jobs").update({
        status: terminal ? "failed" : "queued",
        locked_at: null,
        available_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
        last_error: error instanceof Error ? error.message.slice(0, 1000) : "Unknown event processing error",
      }).eq("id", job.id);
      if (retryError) {
        console.error(`Failed updating retry state for event job ${job.id}`, retryError);
      }
      failed += 1;
    }
  }

  return NextResponse.json({ claimed: jobs?.length ?? 0, processed, failed });
}
