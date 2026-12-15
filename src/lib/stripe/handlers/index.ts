import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";

function relatedId(value: string | { id: string } | null | undefined) {
  if (typeof value === "string") return value;
  return value?.id ?? null;
}

async function logTransition(
  supabase: SupabaseClient,
  tenantId: string,
  sequenceId: string,
  fromStatus: string | null,
  toStatus: string,
  eventId: string,
  detail: Record<string, unknown> = {},
) {
  const { error } = await supabase.from("dunning_transitions").insert({
    tenant_id: tenantId,
    sequence_id: sequenceId,
    from_status: fromStatus,
    to_status: toStatus,
    event_id: eventId,
    detail,
  });
  if (error) throw error;
}

async function finalizePayment(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  eventId: string,
  amountCents: number,
  currency: string,
  customerId: string | null,
) {
  const { data: current, error: lookupError } = await supabase.from("payments")
    .select("id, amount_cents, status")
    .eq("tenant_id", tenantId)
    .eq("stripe_invoice_id", invoiceId)
    .maybeSingle();
  if (lookupError) throw lookupError;

  if (!current) {
    const { error: insertError } = await supabase.from("payments").insert({
      tenant_id: tenantId,
      stripe_invoice_id: invoiceId,
      stripe_customer_id: customerId,
      amount_cents: amountCents,
      currency,
      status: "paid",
    });
    if (insertError && insertError.code !== "23505") throw insertError;
    return;
  }
  if (current.status === "paid" || current.status === "recovered") return;

  const now = new Date().toISOString();
  const { data: payment, error: paymentError } = await supabase.from("payments")
    .update({ status: "recovered", recovered_at: now })
    .eq("tenant_id", tenantId)
    .eq("id", current.id)
    .eq("status", current.status)
    .select("id, amount_cents")
    .maybeSingle();
  if (paymentError) throw paymentError;
  if (!payment) return;

  const { data: sequence, error: sequenceLookupError } = await supabase.from("dunning_sequences")
    .select("id, status")
    .eq("tenant_id", tenantId)
    .eq("payment_id", payment.id)
    .in("status", ["active", "pending"])
    .maybeSingle();
  if (sequenceLookupError) throw sequenceLookupError;
  if (sequence) {
    const { error: sequenceError } = await supabase.from("dunning_sequences")
      .update({ status: "recovered", exit_event_id: eventId, updated_at: now })
      .eq("id", sequence.id)
      .in("status", ["active", "pending"]);
    if (sequenceError) throw sequenceError;
    await logTransition(supabase, tenantId, sequence.id, sequence.status, "recovered", eventId);
  }

  const { error: outcomeError } = await supabase.from("recovery_outcomes").upsert({
    tenant_id: tenantId,
    payment_id: payment.id,
    recovered: true,
    recovered_amount_cents: payment.amount_cents,
    outcome_at: now,
    source_event_id: eventId,
  }, { onConflict: "payment_id" });
  if (outcomeError) throw outcomeError;
}

export async function dispatchStripeEvent(
  event: Stripe.Event,
  supabase: SupabaseClient,
  tenantId: string,
) {
  if (event.type === "invoice.payment_failed") {
    const invoice = event.data.object;
    const { data: current, error: lookupError } = await supabase.from("payments")
      .select("id, status")
      .eq("tenant_id", tenantId)
      .eq("stripe_invoice_id", invoice.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (current && current.status !== "failed") return;

    const customerId = relatedId(invoice.customer);
    const { data: payment, error } = await supabase.from("payments").upsert({
      tenant_id: tenantId,
      stripe_invoice_id: invoice.id,
      stripe_customer_id: customerId,
      amount_cents: invoice.amount_due,
      currency: invoice.currency,
      status: "failed",
      failed_at: new Date(event.created * 1000).toISOString(),
    }, { onConflict: "tenant_id,stripe_invoice_id" }).select("id").single();
    if (error) throw error;

    const { data: currentSequence, error: sequenceLookupError } = await supabase.from("dunning_sequences")
      .select("id, status")
      .eq("tenant_id", tenantId)
      .eq("payment_id", payment.id)
      .maybeSingle();
    if (sequenceLookupError) throw sequenceLookupError;
    if (currentSequence?.status === "recovered") return;

    const { data: sequence, error: sequenceError } = await supabase.from("dunning_sequences").upsert({
      tenant_id: tenantId,
      payment_id: payment.id,
      status: "active",
      current_step: 0,
      updated_at: new Date().toISOString(),
    }, { onConflict: "payment_id" }).select("id, status").single();
    if (sequenceError) throw sequenceError;
    if (currentSequence?.status !== "active") {
      await logTransition(
        supabase,
        tenantId,
        sequence.id,
        currentSequence?.status ?? null,
        "active",
        event.id,
        { declineCode: invoice.last_finalization_error?.code ?? null },
      );
    }
    return;
  }

  if (event.type === "invoice.paid") {
    const invoice = event.data.object;
    await finalizePayment(
      supabase,
      tenantId,
      invoice.id,
      event.id,
      invoice.amount_paid,
      invoice.currency,
      relatedId(invoice.customer),
    );
    return;
  }

  if (event.type === "charge.succeeded") {
    const charge = event.data.object;
    const invoiceId = relatedId(charge.invoice);
    if (invoiceId) {
      await finalizePayment(
        supabase,
        tenantId,
        invoiceId,
        event.id,
        charge.amount,
        charge.currency,
        relatedId(charge.customer),
      );
    }
  }
}
