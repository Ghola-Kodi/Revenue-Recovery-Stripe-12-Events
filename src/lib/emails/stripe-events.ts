/**
 * The 12 Stripe events covered by the email sampler.
 *
 * This catalog is shared by the UI (preview cards) and the server-side Klaviyo
 * adapter (event properties), so the copy a visitor previews is the copy that
 * is sent to Klaviyo. Keep it free of server-only imports.
 */

export type StripeEventTone = "amber" | "red" | "blue" | "green" | "purple" | "slate";

export type StripeEventEmail = {
  /** Stable key used by the API and as the `event_key` Klaviyo property. */
  id: string;
  /** The Stripe webhook event type this email responds to. */
  stripeEvent: string;
  /** Short human label for the event card. */
  title: string;
  /** Group shown on the card, e.g. "Failed payment". */
  category: string;
  tone: StripeEventTone;
  /** When Stripe fires the event and why the customer email matters. */
  trigger: string;
  subject: string;
  previewText: string;
  heading: string;
  bodyOne: string;
  bodyTwo: string;
  ctaLabel: string;
  /** Demo page opened by the call-to-action in the sample email. */
  ctaPath: string;
};

export const STRIPE_EVENT_EMAILS = [
  {
    id: "invoice-upcoming",
    stripeEvent: "invoice.upcoming",
    title: "Upcoming renewal",
    category: "Pre-dunning",
    tone: "amber",
    trigger:
      "Stripe sends this a few days before attempting a subscription invoice. Use it to fix an expiring card before the charge fails.",
    subject: "Your card on file needs a quick update",
    previewText: "Your next renewal is coming up — update your payment method now to avoid a failed charge.",
    heading: "Your next renewal is coming up",
    bodyOne:
      "Hi there, your subscription renews in a few days. The card we have on file is close to expiring, so the upcoming charge may not go through.",
    bodyTwo:
      "Update your payment method now and we'll keep your plan active without any interruption. It takes less than a minute.",
    ctaLabel: "Update payment method",
    ctaPath: "/flow",
  },
  {
    id: "trial-will-end",
    stripeEvent: "customer.subscription.trial_will_end",
    title: "Trial ending",
    category: "Pre-dunning",
    tone: "amber",
    trigger:
      "Stripe fires this three days before a trial ends. Use it to confirm payment details before the first real charge.",
    subject: "Your trial ends in 3 days",
    previewText: "Your free trial is almost over. Confirm your payment details so your plan continues without a pause.",
    heading: "Your trial ends in 3 days",
    bodyOne:
      "Hi there, your trial ends in 3 days. To keep your plan running, make sure a valid payment method is on file before the first charge.",
    bodyTwo:
      "Update your card now and we'll take care of the rest — there's no interruption to your access.",
    ctaLabel: "Keep my plan active",
    ctaPath: "/flow",
  },
  {
    id: "payment-failed",
    stripeEvent: "invoice.payment_failed",
    title: "Failed payment",
    category: "Failed payment",
    tone: "red",
    trigger:
      "Stripe could not collect a subscription invoice. This is the trigger for a decline-aware dunning sequence.",
    subject: "We couldn't process your payment",
    previewText: "Your card was declined. Update your payment details to avoid losing access.",
    heading: "We couldn't process your payment",
    bodyOne:
      "Hi there, we tried to charge the card on file for your subscription, but the payment didn't go through. Your account is still active for now.",
    bodyTwo:
      "Update your payment method and we'll retry the charge. Most declines clear as soon as a working card is on file.",
    ctaLabel: "Update payment method",
    ctaPath: "/flow",
  },
  {
    id: "payment-action-required",
    stripeEvent: "invoice.payment_action_required",
    title: "Bank confirmation needed",
    category: "Authentication",
    tone: "blue",
    trigger:
      "The bank asked the customer to complete 3-D Secure or another authentication step before the payment can succeed.",
    subject: "One more step to finish your payment",
    previewText: "Your bank needs you to confirm your latest payment — it takes about a minute.",
    heading: "Your bank needs a quick confirmation",
    bodyOne:
      "Hi there, your latest payment needs one more step. Your bank asked you to verify the charge before we can complete it.",
    bodyTwo:
      "Tap the button below to confirm the payment. Once it's approved, your subscription stays on track with no further action needed.",
    ctaLabel: "Confirm payment",
    ctaPath: "/flow",
  },
  {
    id: "charge-failed",
    stripeEvent: "charge.failed",
    title: "Charge declined",
    category: "Failed payment",
    tone: "red",
    trigger:
      "Stripe could not complete a direct charge. Use the decline code to decide whether to retry or ask for a new payment method.",
    subject: "We couldn't process your card",
    previewText: "A recent charge was declined. Here's how to update your details and try again.",
    heading: "A recent charge didn't go through",
    bodyOne:
      "Hi there, a recent charge didn't go through. Your bank returned a decline, so the payment was not completed.",
    bodyTwo:
      "Updating your card details usually resolves this right away. We'll retry the charge as soon as a working method is on file.",
    ctaLabel: "Update card details",
    ctaPath: "/flow",
  },
  {
    id: "invoice-paid",
    stripeEvent: "invoice.paid",
    title: "Payment recovered",
    category: "Recovery",
    tone: "green",
    trigger:
      "Stripe marked the invoice as paid, including after retries or out of band. This is the event that should stop every pending dunning step.",
    subject: "Payment received — you're all set",
    previewText: "Thanks, your payment went through. Any payment reminders are now cancelled.",
    heading: "Payment received — you're all set",
    bodyOne:
      "Hi there, your payment went through and your subscription is back on track. No further action is needed.",
    bodyTwo:
      "Because the invoice is paid, we've stopped all pending payment reminders for this account. You won't hear from us about it again.",
    ctaLabel: "See how recoveries work",
    ctaPath: "/flow",
  },
  {
    id: "charge-succeeded",
    stripeEvent: "charge.succeeded",
    title: "Payment confirmed",
    category: "Recovery",
    tone: "green",
    trigger:
      "A charge completed successfully. Treat it as a recovery signal and suppress any remaining failure messaging.",
    subject: "Payment confirmed",
    previewText: "Your payment succeeded — there's nothing else to do.",
    heading: "Payment confirmed",
    bodyOne:
      "Hi there, your payment was processed successfully. Your subscription is active and your billing is up to date.",
    bodyTwo:
      "If you had an open payment task or reminders, they're now closed. Thanks for taking care of it.",
    ctaLabel: "See the recovery flow",
    ctaPath: "/flow",
  },
  {
    id: "subscription-updated",
    stripeEvent: "customer.subscription.updated",
    title: "Subscription status changed",
    category: "Subscription",
    tone: "slate",
    trigger:
      "A subscription's status or plan changed, for example to past_due, paused or active. Use it to tailor the next customer message.",
    subject: "Your subscription status has changed",
    previewText: "We wanted to let you know about a recent change to your subscription.",
    heading: "A quick update about your subscription",
    bodyOne:
      "Hi there, your subscription status changed recently. If your account moved to past due, a payment on the account still needs attention.",
    bodyTwo:
      "You can review your plan and payment details at any time. If everything looks right, there's nothing else to do.",
    ctaLabel: "See your subscription flow",
    ctaPath: "/flow",
  },
  {
    id: "subscription-deleted",
    stripeEvent: "customer.subscription.deleted",
    title: "Subscription cancelled",
    category: "Cancellation",
    tone: "slate",
    trigger:
      "The subscription ended. Send a winback or exit message instead of more payment reminders.",
    subject: "Your subscription has ended",
    previewText: "Sorry to see you go. Your plan is cancelled and you won't be billed again.",
    heading: "Your subscription has ended",
    bodyOne:
      "Hi there, your subscription has been cancelled and your account will not be billed again. You'll keep access until the end of the current period.",
    bodyTwo:
      "If you'd like to come back, we've kept your settings and data ready. You can restart your plan whenever it suits you.",
    ctaLabel: "Restart your plan",
    ctaPath: "/flow",
  },
  {
    id: "dispute-created",
    stripeEvent: "charge.dispute.created",
    title: "Dispute opened",
    category: "Dispute",
    tone: "purple",
    trigger:
      "The customer's bank opened a dispute (chargeback). Alert the team and pause recovery messaging while evidence is collected.",
    subject: "We're looking into a payment dispute",
    previewText: "A payment on your account was disputed. We're reviewing it and will keep you posted.",
    heading: "We're reviewing a payment dispute",
    bodyOne:
      "Hi there, your bank opened a dispute for a recent payment on your account. We're reviewing the details and will share any updates as the case moves forward.",
    bodyTwo:
      "You don't need to do anything right now. If we need more information to resolve it, we'll reach out directly.",
    ctaLabel: "How disputes are handled",
    ctaPath: "/security",
  },
  {
    id: "dispute-closed",
    stripeEvent: "charge.dispute.closed",
    title: "Dispute resolved",
    category: "Dispute",
    tone: "purple",
    trigger:
      "The dispute was closed. The outcome decides the next message: a win closes the loop, a loss may need a follow-up.",
    subject: "Your payment dispute has been resolved",
    previewText: "The dispute on your account is closed. Here's what that means for your billing.",
    heading: "Your dispute is closed",
    bodyOne:
      "Hi there, the dispute opened for a recent payment on your account has been closed. We've updated your billing records to reflect the outcome.",
    bodyTwo:
      "If you have any questions about the decision or your account, just reply to this email and we'll take a look.",
    ctaLabel: "Review how we handle disputes",
    ctaPath: "/security",
  },
  {
    id: "payment-method-updated",
    stripeEvent: "payment_method.automatically_updated",
    title: "Card updated by the network",
    category: "Payment method",
    tone: "slate",
    trigger:
      "The card network's account updater refreshed an expired or reissued card. No customer action is needed, and retries can resume.",
    subject: "Your card details were updated automatically",
    previewText: "Good news — your new card details came through from your bank. Your subscription will continue as normal.",
    heading: "Your card was updated for you",
    bodyOne:
      "Hi there, your bank sent us the new details for the card on file, so your subscription payment will continue without interruption.",
    bodyTwo:
      "No action is needed from you. If the card has changed, you can still review it in your billing settings at any time.",
    ctaLabel: "See the payment flow",
    ctaPath: "/flow",
  },
] as const satisfies readonly StripeEventEmail[];

export type StripeEventId = (typeof STRIPE_EVENT_EMAILS)[number]["id"];

/** Every event key, typed for Zod enums and client validation. */
export const STRIPE_EVENT_IDS = STRIPE_EVENT_EMAILS.map((event) => event.id) as [
  StripeEventId,
  ...StripeEventId[],
];

export function isStripeEventId(value: string): value is StripeEventId {
  return STRIPE_EVENT_EMAILS.some((event) => event.id === value);
}

export function getStripeEventEmail(id: string): StripeEventEmail | undefined {
  return STRIPE_EVENT_EMAILS.find((event) => event.id === id);
}
