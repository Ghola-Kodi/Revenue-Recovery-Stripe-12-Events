import { randomUUID } from "crypto";
import type { StripeEventEmail } from "@/lib/emails/stripe-events";

/**
 * Server-only Klaviyo adapter for the event email sampler.
 *
 * Flow:
 *   1. Subscribe the visitor's email to email marketing (explicit consent is
 *      required by the API route and the form).
 *   2. Track a `Stripe Event Email Requested` event whose properties contain
 *      the selected sample's copy.
 *   3. A Klaviyo metric-triggered flow sends the email using the template in
 *      `docs/klaviyo/email-template.html`.
 *
 * No secrets are exposed to the browser: only this module reads the private
 * API key, and it is only imported by server code.
 */

const DEFAULT_API_BASE_URL = "https://a.klaviyo.com/api";
const DEFAULT_API_REVISION = "2026-10-15";
const DEFAULT_METRIC_NAME = "Stripe Event Email Requested";
const REQUEST_TIMEOUT_MS = 10_000;

export const KLAVIYO_CONSENT_SOURCE = "RevEng demo · Stripe event email sampler";

function getKlaviyoApiKey() {
  // `KLAVIYO_API_KEY` is accepted for compatibility with earlier env files.
  return (
    process.env.KLAVIYO_PRIVATE_API_KEY?.trim() ||
    process.env.KLAVIYO_API_KEY?.trim() ||
    ""
  );
}

export function getKlaviyoApiBaseUrl() {
  return (
    process.env.KLAVIYO_API_BASE_URL?.trim().replace(/\/+$/, "") || DEFAULT_API_BASE_URL
  );
}

export function getKlaviyoApiRevision() {
  return process.env.KLAVIYO_API_REVISION?.trim() || DEFAULT_API_REVISION;
}

export function getKlaviyoListId() {
  return process.env.KLAVIYO_LIST_ID?.trim() || null;
}

export function getKlaviyoMetricName() {
  return process.env.KLAVIYO_METRIC_NAME?.trim() || DEFAULT_METRIC_NAME;
}

/** True when the server has enough configuration to call Klaviyo. */
export function isKlaviyoConfigured() {
  return getKlaviyoApiKey().length > 0;
}

export class KlaviyoRequestError extends Error {
  readonly status: number;
  readonly path: string;

  constructor(path: string, status: number, detail?: string) {
    super(
      detail
        ? `Klaviyo ${path} failed with ${status}: ${detail}`
        : `Klaviyo ${path} failed with ${status}`,
    );
    this.name = "KlaviyoRequestError";
    this.status = status;
    this.path = path;
  }
}

type KlaviyoErrorPayload = {
  errors?: Array<{ detail?: string; title?: string; code?: string }>;
};

async function readErrorDetail(response: Response) {
  try {
    const body = (await response.json()) as KlaviyoErrorPayload;
    const first = body.errors?.[0];
    return first?.detail ?? first?.title ?? undefined;
  } catch {
    return undefined;
  }
}

async function klaviyoPost(path: string, body: unknown) {
  const apiKey = getKlaviyoApiKey();
  if (!apiKey) throw new Error("Klaviyo is not configured");

  const response = await fetch(`${getKlaviyoApiBaseUrl()}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Klaviyo-API-Key ${apiKey}`,
      accept: "application/vnd.api+json",
      "content-type": "application/vnd.api+json",
      revision: getKlaviyoApiRevision(),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new KlaviyoRequestError(path, response.status, detail);
  }

  return response;
}

/** Payload for POST /api/profile-subscription-bulk-create-jobs */
export function buildSubscribePayload(email: string, listId: string | null) {
  return {
    data: {
      type: "profile-subscription-bulk-create-job",
      attributes: {
        custom_source: KLAVIYO_CONSENT_SOURCE,
        profiles: {
          data: [
            {
              type: "profile",
              attributes: {
                email,
                subscriptions: {
                  email: {
                    marketing: {
                      consent: "SUBSCRIBED",
                    },
                  },
                },
              },
            },
          ],
        },
      },
      ...(listId
        ? {
            relationships: {
              list: { data: { type: "list", id: listId } },
            },
          }
        : {}),
    },
  };
}

/**
 * Payload for POST /api/events. Event properties become the template
 * variables `{{ event.extra.* }}` in the Klaviyo flow email.
 */
export function buildStripeEventPayload(input: {
  email: string;
  event: StripeEventEmail;
  ctaUrl: string;
  uniqueId?: string;
  metricName?: string;
}) {
  const { email, event, ctaUrl, metricName } = input;

  return {
    data: {
      type: "event",
      attributes: {
        properties: {
          event_key: event.id,
          stripe_event: event.stripeEvent,
          event_title: event.title,
          subject: event.subject,
          preview_text: event.previewText,
          heading: event.heading,
          body_one: event.bodyOne,
          body_two: event.bodyTwo,
          cta_label: event.ctaLabel,
          cta_url: ctaUrl,
          source: "reveng-demo",
        },
        metric: {
          data: {
            type: "metric",
            attributes: { name: metricName ?? getKlaviyoMetricName() },
          },
        },
        profile: {
          data: {
            type: "profile",
            attributes: { email },
          },
        },
        unique_id: input.uniqueId ?? randomUUID(),
      },
    },
  };
}

export type KlaviyoSubscriptionResult = {
  listId: string | null;
};

export type KlaviyoEventResult = {
  /** Event idempotency key, shown in the demo run trace. */
  requestId: string;
};

/** Subscribe the recipient with explicit marketing consent. */
export async function subscribeKlaviyoEmail(email: string): Promise<KlaviyoSubscriptionResult> {
  if (!isKlaviyoConfigured()) {
    throw new Error("Klaviyo is not configured");
  }

  const listId = getKlaviyoListId();
  await klaviyoPost(
    "/profile-subscription-bulk-create-jobs/",
    buildSubscribePayload(email, listId),
  );
  return { listId };
}

/** Track the selected event so the metric-triggered Klaviyo flow can send it. */
export async function trackKlaviyoStripeEvent(input: {
  email: string;
  event: StripeEventEmail;
  ctaUrl: string;
  uniqueId?: string;
}): Promise<KlaviyoEventResult> {
  if (!isKlaviyoConfigured()) {
    throw new Error("Klaviyo is not configured");
  }

  const requestId = input.uniqueId ?? randomUUID();
  await klaviyoPost(
    "/events/",
    buildStripeEventPayload({
      email: input.email,
      event: input.event,
      ctaUrl: input.ctaUrl,
      uniqueId: requestId,
    }),
  );
  return { requestId };
}
