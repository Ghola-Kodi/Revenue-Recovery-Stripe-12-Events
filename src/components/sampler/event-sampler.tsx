"use client";

import { useRef, useState } from "react";
import {
  STRIPE_EVENT_EMAILS,
  getStripeEventEmail,
  isStripeEventId,
  type StripeEventId,
} from "@/lib/emails/stripe-events";
import {
  MAX_EMAIL_LENGTH,
  RESERVED_EMAIL_MESSAGE,
  isReservedEmailDomain,
  normalizeEmail,
} from "@/lib/emails/validate";
import type { PipelineStepResult } from "@/lib/demo/pipeline";
import { EmailPreview } from "./email-preview";
import { PipelinePanel } from "./pipeline-panel";

type DeliveryMode = "klaviyo" | "preview";

type ApiResponse = {
  ok?: boolean;
  delivery?: DeliveryMode;
  runId?: string;
  eventId?: string;
  stripeEventId?: string;
  stripeEventType?: string;
  subject?: string;
  message?: string;
  error?: string;
  steps?: PipelineStepResult[];
};

type RunState =
  | { status: "idle" }
  | { status: "running" }
  | {
      status: "done";
      delivery: DeliveryMode;
      runId: string;
      steps: PipelineStepResult[];
      subject: string;
      eventId: StripeEventId;
      email: string;
      message: string;
    }
  | {
      status: "error";
      message: string;
      steps?: PipelineStepResult[];
      delivery?: DeliveryMode;
      runId?: string;
      subject?: string;
    };

type EventSamplerProps = {
  klaviyoConfigured: boolean;
  supabaseConfigured: boolean;
};

const DEFAULT_EVENT_ID: StripeEventId = "payment-failed";

export function EventSampler({ klaviyoConfigured, supabaseConfigured }: EventSamplerProps) {
  const [selectedId, setSelectedId] = useState<StripeEventId>(DEFAULT_EVENT_ID);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [company, setCompany] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [state, setState] = useState<RunState>({ status: "idle" });
  const emailInput = useRef<HTMLInputElement>(null);
  const pipelineRef = useRef<HTMLDivElement>(null);

  const selected = getStripeEventEmail(selectedId) ?? STRIPE_EVENT_EMAILS[0];
  const running = state.status === "running";
  const typedRecipient = normalizeEmail(email) || "you@company.com";
  const resultSteps = state.status === "done" || state.status === "error" ? state.steps : undefined;
  const recipient = state.status === "done" ? state.email : typedRecipient;
  const subject = state.status === "done" ? state.subject : selected.subject;
  const runId = state.status === "done" ? state.runId : state.status === "error" ? state.runId : undefined;
  const delivery =
    state.status === "done" ? state.delivery : state.status === "error" ? state.delivery : null;
  const errorMessage = state.status === "error" ? state.message : null;

  function clearFinishedRun() {
    if (state.status === "done" || state.status === "error") setState({ status: "idle" });
  }

  function chooseEvent(id: StripeEventId) {
    setSelectedId(id);
    setFieldError(null);
    clearFinishedRun();
  }

  function chooseEmail(value: string) {
    setEmail(value);
    setFieldError(null);
    clearFinishedRun();
  }

  function chooseConsent(value: boolean) {
    setConsent(value);
    setFieldError(null);
  }

  function scrollToPipelineOnMobile() {
    if (typeof window === "undefined") return;
    if (!window.matchMedia("(max-width: 900px)").matches) return;
    requestAnimationFrame(() => {
      pipelineRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running) return;

    setFieldError(null);
    const normalizedEmail = normalizeEmail(email);

    if (!emailInput.current?.checkValidity() || !normalizedEmail) {
      emailInput.current?.reportValidity();
      setFieldError("Enter a valid email address.");
      return;
    }
    if (isReservedEmailDomain(normalizedEmail)) {
      setFieldError(RESERVED_EMAIL_MESSAGE);
      return;
    }
    if (!consent) {
      setFieldError("Please confirm you want to receive this sample email.");
      return;
    }

    setState({ status: "running" });
    scrollToPipelineOnMobile();

    try {
      const response = await fetch("/api/klaviyo/stripe-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizedEmail,
          eventId: selectedId,
          consent,
          company,
        }),
      });
      const result = (await response.json().catch(() => null)) as ApiResponse | null;

      if (!response.ok || !result?.ok) {
        setState({
          status: "error",
          message: result?.error ?? "Something went wrong. Please try again.",
          steps: Array.isArray(result?.steps) ? result.steps : undefined,
          delivery: result?.delivery,
          runId: result?.runId,
          subject: result?.subject,
        });
        scrollToPipelineOnMobile();
        return;
      }

      const resultEventId: StripeEventId =
        result.eventId && isStripeEventId(result.eventId) ? result.eventId : selectedId;

      setState({
        status: "done",
        delivery: result.delivery === "klaviyo" ? "klaviyo" : "preview",
        runId: result.runId ?? "run",
        steps: Array.isArray(result.steps) ? result.steps : [],
        subject: result.subject ?? selected.subject,
        eventId: resultEventId,
        email: normalizedEmail,
        message: result.message ?? "Run complete.",
      });
      scrollToPipelineOnMobile();
    } catch {
      setState({
        status: "error",
        message: "Network error — check your connection and try again.",
      });
      scrollToPipelineOnMobile();
    }
  }

  return (
    <>
      <div className="sampler-grid">
        <form className="sampler-form-card" onSubmit={handleSubmit} noValidate aria-busy={running}>
          {!klaviyoConfigured && (
            <p className="sampler-callout">
              <strong>Preview mode.</strong> Klaviyo isn&apos;t connected in this deployment, so
              the pipeline runs as a simulation and no email is sent. Connect Klaviyo to deliver
              the real message.
            </p>
          )}

          <div className="sampler-form-head">
            <div>
              <p className="eyebrow">TRY IT NOW</p>
              <h2>Send yourself the email</h2>
            </div>
            <span className="sampler-time-chip">No login</span>
          </div>

          <label className="sampler-label" htmlFor="sampler-email">
            1. Your email
          </label>
          <input
            ref={emailInput}
            id="sampler-email"
            name="email"
            className="sampler-input"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@company.com"
            maxLength={MAX_EMAIL_LENGTH}
            required
            value={email}
            disabled={running}
            onChange={(event) => chooseEmail(event.target.value)}
            aria-describedby="sampler-email-hint"
          />
          <p className="sampler-hint" id="sampler-email-hint">
            Use a real inbox you control — Klaviyo silently drops test addresses such as
            @example.com, @test.com, and reserved .test/.example domains.
          </p>

          <div className="hp-field" aria-hidden="true">
            <label htmlFor="sampler-company">Company</label>
            <input
              id="sampler-company"
              name="company"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={company}
              onChange={(event) => setCompany(event.target.value)}
            />
          </div>

          <fieldset className="choice-fieldset">
            <legend className="sampler-label">2. Pick the Stripe event</legend>
            <div className="choice-grid">
              {STRIPE_EVENT_EMAILS.map((option) => {
                const active = option.id === selectedId;
                return (
                  <label
                    key={option.id}
                    className={`choice-card ${active ? "is-selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="stripe-event"
                      value={option.id}
                      checked={active}
                      disabled={running}
                      onChange={() => chooseEvent(option.id)}
                      className="choice-radio"
                    />
                    <span className="choice-content">
                      <span className="choice-top">
                        <strong className="choice-title">{option.title}</strong>
                        <span className={`tone-chip tone-${option.tone}`}>{option.category}</span>
                      </span>
                      <code className="choice-code" title={option.stripeEvent}>
                        {option.stripeEvent}
                      </code>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label className="sampler-consent">
            <input
              type="checkbox"
              checked={consent}
              disabled={running}
              onChange={(event) => chooseConsent(event.target.checked)}
            />
            <span>
              Email me this sample through Klaviyo. I understand I can unsubscribe at any time.
            </span>
          </label>

          {fieldError && (
            <p className="sampler-error" role="alert">
              {fieldError}
            </p>
          )}

          <button type="submit" className="sampler-submit" disabled={running}>
            {running ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Sending the event…
              </>
            ) : (
              <>
                {klaviyoConfigured ? "Send me this email" : "Run the preview"}
                <span aria-hidden="true">→</span>
              </>
            )}
          </button>
          <p className="sampler-form-foot">
            {klaviyoConfigured
              ? "One sample email per request. The Stripe event is simulated; the Klaviyo step is the real integration."
              : "Preview mode only — no email is sent. The pipeline trace still shows how the real run works."}
          </p>
        </form>

        <div className="sampler-pipeline-wrap" id="run-pipeline" ref={pipelineRef}>
          <PipelinePanel
            klaviyoConfigured={klaviyoConfigured}
            supabaseConfigured={supabaseConfigured}
            running={running}
            steps={resultSteps}
            errorMessage={errorMessage}
            delivery={delivery}
            recipient={recipient}
            subject={subject}
            runId={runId}
          />
        </div>
      </div>

      <div className="sampler-preview-wrap">
        <EmailPreview event={selected} recipient={recipient} />
      </div>
    </>
  );
}
