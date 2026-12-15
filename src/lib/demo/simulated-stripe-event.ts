import { randomUUID } from "crypto";
import type Stripe from "stripe";
import type { StripeEventEmail } from "@/lib/emails/stripe-events";

/**
 * Builds a Stripe-shaped test event for the public demo.
 *
 * These events never touch Stripe: they are constructed locally with synthetic
 * object IDs so the UI can show exactly what the selected event type looks
 * like. No visitor email address is written into the event payload.
 */

const AMOUNT_CENTS = 9900;
const CURRENCY = "usd";

export function buildSimulatedStripeEvent(event: StripeEventEmail): Stripe.Event {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 16);
  const created = Math.floor(Date.now() / 1000);
  const customer = `cus_sim_${suffix.slice(0, 10)}`;
  const invoiceId = `in_sim_${suffix}`;
  const chargeId = `ch_sim_${suffix}`;
  const subscriptionId = `sub_sim_${suffix}`;
  const disputeId = `dp_sim_${suffix}`;
  const paymentMethodId = `pm_sim_${suffix}`;

  let object: Record<string, unknown>;

  switch (event.stripeEvent) {
    case "invoice.upcoming":
      object = {
        id: invoiceId,
        object: "invoice",
        customer,
        amount_due: AMOUNT_CENTS,
        amount_remaining: AMOUNT_CENTS,
        currency: CURRENCY,
        status: "draft",
        subscription: subscriptionId,
        billing_reason: "upcoming",
        attempt_count: 0,
      };
      break;

    case "customer.subscription.trial_will_end":
      object = {
        id: subscriptionId,
        object: "subscription",
        customer,
        status: "trialing",
        trial_start: created - 11 * 86400,
        trial_end: created + 3 * 86400,
        current_period_end: created + 3 * 86400,
      };
      break;

    case "invoice.payment_failed":
      object = {
        id: invoiceId,
        object: "invoice",
        customer,
        amount_due: AMOUNT_CENTS,
        amount_remaining: AMOUNT_CENTS,
        currency: CURRENCY,
        status: "open",
        subscription: subscriptionId,
        attempt_count: 1,
        last_finalization_error: {
          type: "card_error",
          code: "card_declined",
          decline_code: "insufficient_funds",
          message: "Your card has insufficient funds.",
        },
        last_payment_error: {
          type: "card_error",
          code: "card_declined",
          decline_code: "insufficient_funds",
          message: "Your card was declined.",
        },
      };
      break;

    case "invoice.payment_action_required":
      object = {
        id: invoiceId,
        object: "invoice",
        customer,
        amount_due: AMOUNT_CENTS,
        amount_remaining: AMOUNT_CENTS,
        currency: CURRENCY,
        status: "open",
        subscription: subscriptionId,
        attempt_count: 1,
        last_payment_error: {
          type: "card_error",
          code: "authentication_required",
          message: "Your card requires authentication.",
        },
      };
      break;

    case "charge.failed":
      object = {
        id: chargeId,
        object: "charge",
        customer,
        amount: AMOUNT_CENTS,
        amount_captured: 0,
        currency: CURRENCY,
        paid: false,
        status: "failed",
        invoice: invoiceId,
        failure_code: "card_declined",
        failure_message: "Your card was declined.",
      };
      break;

    case "invoice.paid":
      object = {
        id: invoiceId,
        object: "invoice",
        customer,
        amount_due: AMOUNT_CENTS,
        amount_paid: AMOUNT_CENTS,
        amount_remaining: 0,
        currency: CURRENCY,
        status: "paid",
        paid: true,
        subscription: subscriptionId,
        attempt_count: 2,
      };
      break;

    case "charge.succeeded":
      object = {
        id: chargeId,
        object: "charge",
        customer,
        amount: AMOUNT_CENTS,
        amount_captured: AMOUNT_CENTS,
        currency: CURRENCY,
        paid: true,
        status: "succeeded",
        invoice: invoiceId,
      };
      break;

    case "customer.subscription.updated":
      object = {
        id: subscriptionId,
        object: "subscription",
        customer,
        status: "past_due",
        current_period_start: created - 5 * 86400,
        current_period_end: created + 25 * 86400,
      };
      break;

    case "customer.subscription.deleted":
      object = {
        id: subscriptionId,
        object: "subscription",
        customer,
        status: "canceled",
        canceled_at: created,
        current_period_end: created,
      };
      break;

    case "charge.dispute.created":
    case "charge.dispute.closed":
      object = {
        id: disputeId,
        object: "dispute",
        charge: chargeId,
        customer,
        amount: AMOUNT_CENTS,
        currency: CURRENCY,
        reason: "general",
        status: event.stripeEvent === "charge.dispute.created" ? "needs_response" : "won",
        created,
      };
      break;

    case "payment_method.automatically_updated":
      object = {
        id: paymentMethodId,
        object: "payment_method",
        type: "card",
        customer,
        card: {
          brand: "visa",
          last4: "4242",
          exp_month: 12,
          exp_year: 2030,
          country: "US",
          funding: "credit",
        },
      };
      break;

    default:
      throw new Error(`No simulated Stripe object is defined for ${event.stripeEvent}`);
  }

  return {
    id: `evt_sim_${suffix}`,
    object: "event",
    api_version: "2023-10-16",
    created,
    data: { object },
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type: event.stripeEvent,
    // Extra public-demo marker used by the system dashboard to label the source.
    simulated: true,
  } as unknown as Stripe.Event;
}
