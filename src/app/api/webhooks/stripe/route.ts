import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe/client";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const signature = req.headers.get("stripe-signature");
  const signingSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const tenantId = process.env.STRIPE_TENANT_ID;
  if (!signature) return NextResponse.json({ error: "Missing Stripe-Signature header" }, { status: 400 });
  if (!signingSecret || !tenantId) {
    console.error("Stripe webhook is not configured: STRIPE_WEBHOOK_SECRET and STRIPE_TENANT_ID are required");
    return NextResponse.json({ error: "Webhook endpoint is not configured" }, { status: 503 });
  }

  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, signingSecret);
  } catch (error) {
    console.warn("Rejected Stripe webhook with invalid signature", error);
    return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 400 });
  }

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc("enqueue_stripe_event", {
      p_tenant_id: tenantId,
      p_event: event,
    });
    if (error) {
      console.error("Failed to persist Stripe event and enqueue worker job", error);
      return NextResponse.json({ error: "Unable to enqueue Stripe event" }, { status: 500 });
    }

    return NextResponse.json({ received: true, duplicate: data?.[0]?.inserted === false });
  } catch (error) {
    console.error("Stripe webhook ingestion failed", error);
    return NextResponse.json({ error: "Unable to ingest Stripe event" }, { status: 500 });
  }
}
