/**
 * Shared pipeline definitions for the public "simulate an event" demo.
 * Keep this file free of server-only imports: the client renders the same
 * steps that the API route returns results for.
 */

export type PipelineStepId =
  | "stripe-event"
  | "webhook"
  | "queue"
  | "worker"
  | "klaviyo"
  | "email";

export type PipelineStepMode = "live" | "simulated";
export type PipelineStepStatus = "complete" | "skipped" | "failed";
export type PipelineStepSource = "simulated" | "infrastructure" | "klaviyo";

export type PipelineStepResult = {
  id: PipelineStepId;
  status: PipelineStepStatus;
  mode: PipelineStepMode;
  detail: string;
  startedAt: string;
  durationMs: number;
};

export type PipelineStepDefinition = {
  id: PipelineStepId;
  title: string;
  description: string;
  source: PipelineStepSource;
};

export const PIPELINE_STEPS: readonly PipelineStepDefinition[] = [
  {
    id: "stripe-event",
    title: "Simulated Stripe event",
    description:
      "A test-mode event is built for the Stripe type you picked. No real charge or customer is created.",
    source: "simulated",
  },
  {
    id: "webhook",
    title: "Webhook simulation",
    description:
      "Where the signed Stripe webhook enters in production. This demo simulates the delivery and skips the signature check.",
    source: "simulated",
  },
  {
    id: "queue",
    title: "Store + queue",
    description:
      "The event is stored under its Stripe event ID and a processing job is written in the same step.",
    source: "infrastructure",
  },
  {
    id: "worker",
    title: "Worker + dunning logic",
    description:
      "The job is claimed, the handler runs, and matching dunning state is updated.",
    source: "infrastructure",
  },
  {
    id: "klaviyo",
    title: "Klaviyo profile + event",
    description:
      "The recipient is subscribed and the Stripe Event Email Requested metric is tracked with the selected email's copy.",
    source: "klaviyo",
  },
  {
    id: "email",
    title: "Klaviyo flow email",
    description:
      "A metric-triggered Klaviyo flow delivers the matching customer email to the inbox.",
    source: "klaviyo",
  },
];

const STEP_IDS = PIPELINE_STEPS.map((step) => step.id);

/** Ordered step ids used by the server to build a complete trace. */
export const PIPELINE_STEP_IDS = STEP_IDS;

export function getPipelineStepDefinition(id: PipelineStepId) {
  return PIPELINE_STEPS.find((step) => step.id === id);
}
