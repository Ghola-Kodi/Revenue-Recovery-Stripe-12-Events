import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runEventSimulation } from "@/lib/demo/run-simulation";
import { getStripeEventEmail } from "@/lib/emails/stripe-events";
import {
  MAX_EMAIL_LENGTH,
  RESERVED_EMAIL_MESSAGE,
  isReservedEmailDomain,
  normalizeEmail,
} from "@/lib/emails/validate";
import { isKlaviyoConfigured } from "@/lib/klaviyo/client";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MINUTE_MS = 60_000;
const IP_LIMIT = 6;
const EMAIL_LIMIT = 3;
const WINDOW_MS = 10 * MINUTE_MS;

const requestSchema = z.object({
  email: z.string().max(320),
  eventId: z.string().max(100),
  consent: z.boolean().optional(),
  // Honeypot: real visitors never fill this hidden field.
  company: z.string().max(200).optional(),
});

const emailSchema = z.string().email().max(MAX_EMAIL_LENGTH);

function clientKey(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

function tooManyRequests(resetAt: number) {
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  return NextResponse.json(
    { ok: false, error: "Too many requests. Please try again in a few minutes." },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}

export async function POST(request: NextRequest) {
  let parsedBody: z.infer<typeof requestSchema>;
  try {
    parsedBody = requestSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }

  // A bot filled the hidden field. Pretend everything worked without running.
  if (parsedBody.company) {
    return NextResponse.json({
      ok: true,
      delivery: "preview",
      message: "Request received.",
    });
  }

  const email = normalizeEmail(parsedBody.email);
  if (!emailSchema.safeParse(email).success) {
    return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
  }
  if (isReservedEmailDomain(email)) {
    return NextResponse.json({ ok: false, error: RESERVED_EMAIL_MESSAGE }, { status: 400 });
  }

  const event = getStripeEventEmail(parsedBody.eventId);
  if (!event) {
    return NextResponse.json(
      { ok: false, error: "Choose one of the 12 Stripe events." },
      { status: 400 },
    );
  }

  if (parsedBody.consent !== true) {
    return NextResponse.json(
      { ok: false, error: "Please confirm you want to receive this sample email." },
      { status: 400 },
    );
  }

  // Rate limit only when a real message could be sent; preview runs are free.
  if (isKlaviyoConfigured()) {
    const ipLimit = checkRateLimit(
      `stripe-event-email:ip:${clientKey(request)}`,
      IP_LIMIT,
      WINDOW_MS,
    );
    if (!ipLimit.allowed) return tooManyRequests(ipLimit.resetAt);

    const emailLimit = checkRateLimit(`stripe-event-email:email:${email}`, EMAIL_LIMIT, WINDOW_MS);
    if (!emailLimit.allowed) return tooManyRequests(emailLimit.resetAt);
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") || request.nextUrl.origin;
  const ctaUrl = new URL(event.ctaPath, appUrl).toString();

  try {
    const result = await runEventSimulation({ email, event, ctaUrl });

    if (result.klaviyoFailed) {
      return NextResponse.json(
        {
          ok: false,
          delivery: result.delivery,
          runId: result.runId,
          eventId: result.eventId,
          stripeEventId: result.stripeEventId,
          stripeEventType: result.stripeEventType,
          subject: result.subject,
          error: "Klaviyo couldn't accept this request right now. Please try again in a minute.",
          steps: result.steps,
        },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        delivery: result.delivery,
        runId: result.runId,
        eventId: result.eventId,
        stripeEventId: result.stripeEventId,
        stripeEventType: result.stripeEventType,
        subject: result.subject,
        message: result.message,
        pipelineFailed: result.pipelineFailed,
        steps: result.steps,
      },
      { status: result.delivery === "klaviyo" ? 202 : 200 },
    );
  } catch (error) {
    console.error("Simulated event run failed", error);
    return NextResponse.json(
      {
        ok: false,
        error: "We couldn't run the simulated event right now. Please try again in a minute.",
      },
      { status: 500 },
    );
  }
}
