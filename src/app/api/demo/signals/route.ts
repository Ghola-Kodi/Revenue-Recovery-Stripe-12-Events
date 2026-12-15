import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const DEMO_TENANT_ID = "00000000-0000-4000-8000-000000000001";

const browserFixture = {
  authorizationRate: 94.2,
  failureRate: 8.1,
  recoveryRate: 37.5,
  disputeRate: 0.32,
  involuntaryChurnRate: 2.4,
  recoveredMrrCents: 482000,
};

export async function GET() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ source: "browser-fixtures", signals: browserFixture });
  }

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.from("recovery_signals")
      .select("authorization_rate, failure_rate, recovery_rate, dispute_rate, involuntary_churn_rate, recovered_mrr_cents, computed_at")
      .eq("tenant_id", DEMO_TENANT_ID)
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Seed the demo tenant before loading its metrics" }, { status: 503 });

    return NextResponse.json({
      source: "supabase",
      computedAt: data.computed_at,
      signals: {
        authorizationRate: Number(data.authorization_rate),
        failureRate: Number(data.failure_rate),
        recoveryRate: Number(data.recovery_rate),
        disputeRate: Number(data.dispute_rate),
        involuntaryChurnRate: Number(data.involuntary_churn_rate),
        recoveredMrrCents: Number(data.recovered_mrr_cents),
      },
    });
  } catch (error) {
    console.error("Unable to load payment health metrics", error);
    return NextResponse.json({ error: "Unable to load payment health metrics" }, { status: 500 });
  }
}
