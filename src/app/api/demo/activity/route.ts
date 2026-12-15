import { NextResponse } from "next/server";
import { weeklyActivity } from "@/components/demo/demo-data";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const DEMO_TENANT_ID = "00000000-0000-4000-8000-000000000001";

function recentWeekStarts() {
  const now = new Date();
  const current = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  current.setUTCDate(current.getUTCDate() - ((current.getUTCDay() + 6) % 7));
  return Array.from({ length: 9 }, (_, index) => {
    const start = new Date(current);
    start.setUTCDate(current.getUTCDate() - (8 - index) * 7);
    return start;
  });
}

export async function GET() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ source: "browser-fixtures", weeks: weeklyActivity });
  }

  try {
    const starts = recentWeekStarts();
    const supabase = createAdminClient();
    const { data, error } = await supabase.from("events")
      .select("event_type, received_at")
      .eq("tenant_id", DEMO_TENANT_ID)
      .eq("is_demo_fixture", true)
      .gte("received_at", starts[0].toISOString())
      .order("received_at", { ascending: true });
    if (error) throw error;

    const labels = starts.map((start, index) => ({
      week: index === starts.length - 1
        ? "This wk"
        : new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(start),
      failed: 0,
      recovered: 0,
    }));

    for (const event of data ?? []) {
      const receivedAt = new Date(event.received_at);
      const index = starts.findIndex((start, position) => {
        const next = starts[position + 1];
        return receivedAt >= start && (!next || receivedAt < next);
      });
      if (index < 0) continue;
      if (event.event_type === "invoice.payment_failed") labels[index].failed += 1;
      if (event.event_type === "invoice.paid" || event.event_type === "charge.succeeded") labels[index].recovered += 1;
    }

    return NextResponse.json({ source: "supabase", weeks: labels });
  } catch (error) {
    console.error("Unable to load payment outcome chart data", error);
    return NextResponse.json({ error: "Unable to load payment activity" }, { status: 500 });
  }
}
