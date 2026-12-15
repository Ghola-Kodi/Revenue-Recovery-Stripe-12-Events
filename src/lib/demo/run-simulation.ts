import { randomUUID } from "crypto";
import type Stripe from "stripe";
import {
  PIPELINE_STEP_IDS,
  type PipelineStepId,
  type PipelineStepMode,
  type PipelineStepResult,
  type PipelineStepStatus,
} from "@/lib/demo/pipeline";
import { buildSimulatedStripeEvent } from "@/lib/demo/simulated-stripe-event";
import type { StripeEventEmail } from "@/lib/emails/stripe-events";
import {
  KlaviyoRequestError,
  getKlaviyoMetricName,
  isKlaviyoConfigured,
  subscribeKlaviyoEmail,
  trackKlaviyoStripeEvent,
} from "@/lib/klaviyo/client";
import { dispatchStripeEvent } from "@/lib/stripe/handlers";
import { createAdminClient, isSupabaseAdminConfigured } from "@/lib/supabase/admin";

/** The public demo tenant present in the migration and seed script. */
const DEMO_TENANT_ID = "00000000-0000-4000-8000-000000000001";

/** Event types that have a dunning/payment transition in the worker handler. */
const HANDLED_EVENT_TYPES = new Set([
  "invoice.payment_failed",
  "invoice.paid",
  "charge.succeeded",
]);

type StepInput = {
  id: PipelineStepId;
  status: PipelineStepStatus;
  mode: PipelineStepMode;
  detail: string;
  startedAt: number;
  durationMs: number;
};

function toStep(input: StepInput): PipelineStepResult {
  return {
    id: input.id,
    status: input.status,
    mode: input.mode,
    detail: input.detail,
    startedAt: new Date(input.startedAt).toISOString(),
    durationMs: Math.max(0, Math.round(input.durationMs)),
  };
}

export type SimulationResult = {
  runId: string;
  delivery: "klaviyo" | "preview";
  eventId: StripeEventEmail["id"];
  stripeEventId: string;
  stripeEventType: string;
  subject: string;
  message: string;
  steps: PipelineStepResult[];
  klaviyoFailed: boolean;
  pipelineFailed: boolean;
};

/**
 * Runs a simulated Stripe event through the demo pipeline and (when configured)
 * sends the matching Klaviyo email.
 *
 * - The Stripe event is always simulated; no Stripe API call is made.
 * - When Supabase is configured, the event and job are stored in the public
 *   demo tenant and the existing worker handler runs against them.
 * - When Klaviyo is configured, the profile subscription and metric event are
 *   real API calls. Otherwise those steps are reported as skipped.
 */
export async function runEventSimulation(input: {
  email: string;
  event: StripeEventEmail;
  ctaUrl: string;
}): Promise<SimulationResult> {
  const runId = randomUUID();
  const steps: PipelineStepResult[] = [];

  const eventStartedAt = Date.now();
  const stripeEvent = buildSimulatedStripeEvent(input.event);
  steps.push(
    toStep({
      id: "stripe-event",
      status: "complete",
      mode: "simulated",
      detail: `Built ${stripeEvent.id} (${stripeEvent.type}) in test mode. No real charge or customer was created.`,
      startedAt: eventStartedAt,
      durationMs: Date.now() - eventStartedAt,
    }),
  );

  const webhookStartedAt = Date.now();
  steps.push(
    toStep({
      id: "webhook",
      status: "complete",
      mode: "simulated",
      detail:
        "Simulation mode. No Stripe signature was checked and no Stripe charge was created; production receives this from Stripe's signed webhook.",
      startedAt: webhookStartedAt,
      durationMs: Date.now() - webhookStartedAt,
    }),
  );

  if (isSupabaseAdminConfigured()) {
    try {
      await runDatabasePipeline({ stripeEvent, steps });
    } catch (error) {
      console.error("Simulated event database pipeline failed", error);
      if (!steps.some((step) => step.id === "queue")) {
        steps.push(
          toStep({
            id: "queue",
            status: "failed",
            mode: "live",
            detail:
              "Supabase is configured, but the simulated event pipeline could not start. Check the database URL and service-role key.",
            startedAt: Date.now(),
            durationMs: 0,
          }),
        );
      }
      if (!steps.some((step) => step.id === "worker")) {
        steps.push(
          toStep({
            id: "worker",
            status: "skipped",
            mode: "live",
            detail: "Not run because the queue step failed to start.",
            startedAt: Date.now(),
            durationMs: 0,
          }),
        );
      }
    }
  } else {
    steps.push(
      toStep({
        id: "queue",
        status: "complete",
        mode: "simulated",
        detail:
          "Supabase is not configured in this deployment, so the event and job were simulated. Nothing was persisted.",
        startedAt: Date.now(),
        durationMs: 0,
      }),
      toStep({
        id: "worker",
        status: "complete",
        mode: "simulated",
        detail:
          "The worker and dunning handler were simulated. Configure Supabase to store the event and run the real handler.",
        startedAt: Date.now(),
        durationMs: 0,
      }),
    );
  }

  if (!isKlaviyoConfigured()) {
    steps.push(
      toStep({
        id: "klaviyo",
        status: "skipped",
        mode: "live",
        detail:
          "Klaviyo is not configured in this deployment, so no profile subscription or metric event was sent.",
        startedAt: Date.now(),
        durationMs: 0,
      }),
      toStep({
        id: "email",
        status: "skipped",
        mode: "live",
        detail: "No email was sent because Klaviyo is not configured.",
        startedAt: Date.now(),
        durationMs: 0,
      }),
    );

    return {
      runId,
      delivery: "preview",
      eventId: input.event.id,
      stripeEventId: stripeEvent.id,
      stripeEventType: stripeEvent.type,
      subject: input.event.subject,
      message:
        "Preview run complete. Klaviyo isn't configured in this deployment, so no email was sent.",
      steps: orderSteps(steps),
      klaviyoFailed: false,
      pipelineFailed: hasFailure(steps),
    };
  }

  const klaviyoStartedAt = Date.now();
  let subscribed = false;
  try {
    const { listId } = await subscribeKlaviyoEmail(input.email);
    subscribed = true;
    const { requestId } = await trackKlaviyoStripeEvent({
      email: input.email,
      event: input.event,
      ctaUrl: input.ctaUrl,
      uniqueId: runId,
    });

    steps.push(
      toStep({
        id: "klaviyo",
        status: "complete",
        mode: "live",
        detail: `Subscribed the recipient${listId ? ` to list ${listId}` : ""} and tracked "${getKlaviyoMetricName()}" (event ${requestId.slice(0, 8)}…).`,
        startedAt: klaviyoStartedAt,
        durationMs: Date.now() - klaviyoStartedAt,
      }),
      toStep({
        id: "email",
        status: "complete",
        mode: "live",
        detail:
          "Klaviyo accepted the event. A live flow on this metric will send the email; delivery is asynchronous and can take a minute.",
        startedAt: Date.now(),
        durationMs: 0,
      }),
    );

    return {
      runId,
      delivery: "klaviyo",
      eventId: input.event.id,
      stripeEventId: stripeEvent.id,
      stripeEventType: stripeEvent.type,
      subject: input.event.subject,
      message: `Klaviyo accepted the request. If the flow is live, look for "${input.event.subject}" in ${input.email}.`,
      steps: orderSteps(steps),
      klaviyoFailed: false,
      pipelineFailed: hasFailure(steps),
    };
  } catch (error) {
    if (error instanceof KlaviyoRequestError) {
      // Log endpoint + status only; recipient addresses stay out of logs.
      console.error("Klaviyo rejected a simulated event request", {
        path: error.path,
        status: error.status,
      });
    } else {
      console.error("Klaviyo simulated event request failed", error);
    }

    const statusSuffix =
      error instanceof KlaviyoRequestError ? ` (HTTP ${error.status})` : "";
    steps.push(
      toStep({
        id: "klaviyo",
        status: "failed",
        mode: "live",
        detail: subscribed
          ? `The recipient was subscribed, but Klaviyo rejected the event request${statusSuffix}.`
          : `Klaviyo rejected the profile subscription${statusSuffix}. Check the private API key and scopes.`,
        startedAt: klaviyoStartedAt,
        durationMs: Date.now() - klaviyoStartedAt,
      }),
      toStep({
        id: "email",
        status: "failed",
        mode: "live",
        detail: "No email was requested because the Klaviyo step failed.",
        startedAt: Date.now(),
        durationMs: 0,
      }),
    );

    return {
      runId,
      delivery: "klaviyo",
      eventId: input.event.id,
      stripeEventId: stripeEvent.id,
      stripeEventType: stripeEvent.type,
      subject: input.event.subject,
      message: "Klaviyo couldn't accept this request right now.",
      steps: orderSteps(steps),
      klaviyoFailed: true,
      pipelineFailed: true,
    };
  }
}

async function runDatabasePipeline(input: {
  stripeEvent: Stripe.Event;
  steps: PipelineStepResult[];
}) {
  const { stripeEvent, steps } = input;
  const supabase = createAdminClient();
  let eventRowId: string | null = null;
  let jobId: string | null = null;

  const queueStartedAt = Date.now();
  try {
    const { data: eventRow, error: eventError } = await supabase
      .from("events")
      .insert({
        tenant_id: DEMO_TENANT_ID,
        stripe_event_id: stripeEvent.id,
        event_type: stripeEvent.type,
        livemode: false,
        payload: stripeEvent,
        signature_verified: false,
        is_demo_fixture: true,
        status: "queued",
      })
      .select("id")
      .single();
    if (eventError) throw eventError;
    if (!eventRow) throw new Error("Storing the simulated event returned no row");
    eventRowId = eventRow.id;

    // Insert the job already in the running state. This request processes it
    // inline, so the external worker must not claim it in the gap between
    // insert and handler execution. A crash still leaves it reclaimable after
    // the worker's five-minute stale-run timeout.
    const { data: jobRow, error: jobError } = await supabase
      .from("event_jobs")
      .insert({
        tenant_id: DEMO_TENANT_ID,
        event_id: eventRow.id,
        status: "running",
        attempts: 1,
        locked_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (jobError) throw jobError;
    if (!jobRow) throw new Error("Queueing the simulated event job returned no row");
    jobId = jobRow.id;

    steps.push(
      toStep({
        id: "queue",
        status: "complete",
        mode: "live",
        detail: `Stored event ${eventRow.id} and created job ${jobRow.id} in the demo tenant.`,
        startedAt: queueStartedAt,
        durationMs: Date.now() - queueStartedAt,
      }),
    );
  } catch (error) {
    console.error("Simulated event queue step failed", error);

    // Best effort: leave the partially-created event visibly failed instead of queued.
    if (eventRowId) {
      await supabase
        .from("events")
        .update({ status: "failed" })
        .eq("id", eventRowId)
        .then(undefined, () => undefined);
    }

    steps.push(
      toStep({
        id: "queue",
        status: "failed",
        mode: "live",
        detail:
          "Supabase is configured, but the simulated event could not be stored or queued. Check the migration and service-role key.",
        startedAt: queueStartedAt,
        durationMs: Date.now() - queueStartedAt,
      }),
      toStep({
        id: "worker",
        status: "skipped",
        mode: "live",
        detail: "Not run because the event was not queued.",
        startedAt: Date.now(),
        durationMs: 0,
      }),
    );
    return;
  }

  const workerStartedAt = Date.now();
  const handled = HANDLED_EVENT_TYPES.has(stripeEvent.type);
  try {
    const { error: claimError } = await supabase
      .from("event_jobs")
      .update({
        status: "running",
        attempts: 1,
        locked_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    if (claimError) throw claimError;

    await dispatchStripeEvent(stripeEvent, supabase, DEMO_TENANT_ID);

    const now = new Date().toISOString();
    const { error: finishError } = await supabase
      .from("event_jobs")
      .update({ status: "complete", finished_at: now, locked_at: null, last_error: null })
      .eq("id", jobId);
    if (finishError) throw finishError;

    const { error: processedError } = await supabase
      .from("events")
      .update({ status: "processed", processed_at: now })
      .eq("id", eventRowId);
    if (processedError) throw processedError;

    steps.push(
      toStep({
        id: "worker",
        status: "complete",
        mode: "live",
        detail: handled
          ? `Job processed with the event handler. Payment/dunning state was updated for ${stripeEvent.type}.`
          : `Job processed. No dunning transition is defined for ${stripeEvent.type}, so the event is recorded only.`,
        startedAt: workerStartedAt,
        durationMs: Date.now() - workerStartedAt,
      }),
    );
  } catch (error) {
    console.error("Simulated event worker step failed", error);

    // Best effort: mark the job terminal so the real worker does not retry it.
    await supabase
      .from("event_jobs")
      .update({
        status: "failed",
        locked_at: null,
        last_error: "Simulated event handler failed",
      })
      .eq("id", jobId)
      .then(undefined, () => undefined);
    await supabase
      .from("events")
      .update({ status: "failed" })
      .eq("id", eventRowId)
      .then(undefined, () => undefined);

    steps.push(
      toStep({
        id: "worker",
        status: "failed",
        mode: "live",
        detail:
          "The worker handler threw while processing the simulated event. The event is marked failed and the rest of the run continues.",
        startedAt: workerStartedAt,
        durationMs: Date.now() - workerStartedAt,
      }),
    );
  }
}

function hasFailure(steps: PipelineStepResult[]) {
  return steps.some((step) => step.status === "failed");
}

/** Always return the pipeline in its documented display order. */
function orderSteps(steps: PipelineStepResult[]) {
  const ordered: PipelineStepResult[] = [];
  for (const id of PIPELINE_STEP_IDS) {
    const found = steps.find((step) => step.id === id);
    ordered.push(
      found ?? {
        id,
        status: "failed",
        mode: "simulated",
        detail: "This pipeline step did not report a result.",
        startedAt: new Date().toISOString(),
        durationMs: 0,
      },
    );
  }
  return ordered;
}
