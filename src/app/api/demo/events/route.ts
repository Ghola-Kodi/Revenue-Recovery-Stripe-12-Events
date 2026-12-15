import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sanitizePayload } from "@/lib/demo/sanitize-payload";

export const dynamic = "force-dynamic";
const DEMO_TENANT_ID = "00000000-0000-4000-8000-000000000001";

export async function GET() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ source: "browser-fixtures", events: [] });
  }

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.from("events")
      .select("stripe_event_id, event_type, payload, signature_verified, status, received_at")
      .eq("tenant_id", DEMO_TENANT_ID)
      .eq("is_demo_fixture", true)
      .order("received_at", { ascending: false })
      .limit(12);
    if (error) throw error;

    const events = (data ?? []).map((row) => {
      const rawPayload =
        row.payload && typeof row.payload === "object"
          ? (row.payload as Record<string, unknown>)
          : {};
      const simulated = rawPayload.simulated === true;
      const payload = row.payload && typeof row.payload === "object"
        ? sanitizePayload(rawPayload)
        : {};
      const dataObject = payload.data && typeof payload.data === "object"
        ? (payload.data as Record<string, unknown>).object
        : null;
      const eventObject = dataObject && typeof dataObject === "object"
        ? dataObject as Record<string, unknown>
        : {};
      const amount = typeof eventObject.amount_due === "number"
        ? eventObject.amount_due
        : typeof eventObject.amount === "number" ? eventObject.amount : 0;

      return {
        id: row.stripe_event_id,
        type: row.event_type,
        customer: "Demo customer",
        amount,
        occurredAt: row.received_at,
        status: row.status === "processed" ? "processed" : row.status === "failed" ? "queued" : "queued",
        handler: simulated ? "simulatedStripeEventHandler" : "asyncStripeEventWorker",
        origin: row.signature_verified
          ? "verified Stripe webhook"
          : simulated
            ? "simulated webhook"
            : "seeded fixture",
        signatureVerified: row.signature_verified,
        idempotencyKey: row.stripe_event_id,
        payload,
      };
    });

    return NextResponse.json({ source: "supabase", events });
  } catch (error) {
    console.error("Unable to load public demo event fixtures", error);
    return NextResponse.json({ error: "Unable to load demo events" }, { status: 500 });
  }
}
