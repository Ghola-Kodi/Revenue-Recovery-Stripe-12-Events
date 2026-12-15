export type DemoEventStatus = "processed" | "queued" | "recovered" | "failed";

export type DemoEvent = {
  id: string;
  type: string;
  customer: string;
  amount: number;
  occurredAt: string;
  timeLabel?: string;
  status: DemoEventStatus;
  declineCode?: string;
  handler: string;
  payload: Record<string, unknown>;
  origin: "seeded fixture" | "browser simulation" | "simulated webhook" | "verified Stripe webhook";
  signatureVerified?: boolean;
  idempotencyKey?: string;
};

const now = Date.now();
const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

export const initialDemoEvents: DemoEvent[] = [
  {
    id: "evt_demo_01JBR9K8",
    type: "invoice.payment_failed",
    customer: "morgan.lee@example.test",
    amount: 14900,
    occurredAt: minutesAgo(3),
    timeLabel: "3 min ago",
    status: "processed",
    declineCode: "insufficient_funds",
    handler: "handleInvoicePaymentFailed",
    payload: {
      id: "evt_demo_01JBR9K8",
      type: "invoice.payment_failed",
      livemode: false,
      data: { object: { id: "in_demo_8841", customer: "cus_demo_204", amount_due: 14900, currency: "usd", attempt_count: 1 } },
    },
    origin: "seeded fixture",
  },
  {
    id: "evt_demo_01JBR9J3",
    type: "customer.subscription.updated",
    customer: "jules.carter@example.test",
    amount: 7900,
    occurredAt: minutesAgo(18),
    timeLabel: "18 min ago",
    status: "processed",
    handler: "handleSubscriptionUpdated",
    payload: {
      id: "evt_demo_01JBR9J3",
      type: "customer.subscription.updated",
      livemode: false,
      data: { object: { id: "sub_demo_348", customer: "cus_demo_118", status: "past_due" } },
    },
    origin: "seeded fixture",
  },
  {
    id: "evt_demo_01JBR9GQ",
    type: "charge.succeeded",
    customer: "sam.rivera@example.test",
    amount: 9900,
    occurredAt: minutesAgo(41),
    timeLabel: "41 min ago",
    status: "recovered",
    handler: "handleChargeSucceeded",
    payload: {
      id: "evt_demo_01JBR9GQ",
      type: "charge.succeeded",
      livemode: false,
      data: { object: { id: "ch_demo_922", customer: "cus_demo_337", amount: 9900, currency: "usd", paid: true } },
    },
    origin: "seeded fixture",
  },
  {
    id: "evt_demo_01JBR98A",
    type: "invoice.payment_failed",
    customer: "taylor.park@example.test",
    amount: 4900,
    occurredAt: minutesAgo(76),
    timeLabel: "1 hr ago",
    status: "queued",
    declineCode: "expired_card",
    handler: "handleInvoicePaymentFailed",
    payload: {
      id: "evt_demo_01JBR98A",
      type: "invoice.payment_failed",
      livemode: false,
      data: { object: { id: "in_demo_8790", customer: "cus_demo_099", amount_due: 4900, currency: "usd", attempt_count: 2 } },
    },
    origin: "seeded fixture",
  },
  {
    id: "evt_demo_01JBR91W",
    type: "customer.subscription.updated",
    customer: "alex.kim@example.test",
    amount: 19900,
    occurredAt: minutesAgo(132),
    timeLabel: "2 hr ago",
    status: "processed",
    handler: "handleSubscriptionUpdated",
    payload: {
      id: "evt_demo_01JBR91W",
      type: "customer.subscription.updated",
      livemode: false,
      data: { object: { id: "sub_demo_311", customer: "cus_demo_071", status: "active" } },
    },
    origin: "seeded fixture",
  },
  {
    id: "evt_demo_01JBR8CT",
    type: "invoice.payment_failed",
    customer: "chris.nguyen@example.test",
    amount: 12900,
    occurredAt: minutesAgo(207),
    timeLabel: "3 hr ago",
    status: "processed",
    declineCode: "do_not_honor",
    handler: "handleInvoicePaymentFailed",
    payload: {
      id: "evt_demo_01JBR8CT",
      type: "invoice.payment_failed",
      livemode: false,
      data: { object: { id: "in_demo_8611", customer: "cus_demo_251", amount_due: 12900, currency: "usd", attempt_count: 1 } },
    },
    origin: "seeded fixture",
  },
];

export const weeklyActivity = [
  { week: "8w ago", failed: 18, recovered: 7 },
  { week: "7w ago", failed: 23, recovered: 9 },
  { week: "6w ago", failed: 16, recovered: 6 },
  { week: "5w ago", failed: 27, recovered: 11 },
  { week: "4w ago", failed: 21, recovered: 8 },
  { week: "3w ago", failed: 25, recovered: 10 },
  { week: "2w ago", failed: 19, recovered: 7 },
  { week: "1w ago", failed: 29, recovered: 12 },
  { week: "This wk", failed: 22, recovered: 9 },
];
