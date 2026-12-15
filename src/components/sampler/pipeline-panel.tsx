import {
  PIPELINE_STEPS,
  type PipelineStepDefinition,
  type PipelineStepResult,
} from "@/lib/demo/pipeline";

type BadgeVariant = "live" | "simulated" | "preview" | "skipped" | "failed" | "pending";

type PanelProps = {
  klaviyoConfigured: boolean;
  supabaseConfigured: boolean;
  running: boolean;
  steps?: PipelineStepResult[];
  errorMessage?: string | null;
  delivery?: "klaviyo" | "preview" | null;
  recipient?: string;
  subject?: string;
  runId?: string;
};

type PipelineBadge = {
  label: string;
  variant: BadgeVariant;
};

type Banner = {
  tone: "success" | "warning" | "preview" | "error" | "running";
  title: string;
  body: string;
};

function idleBadge(
  step: PipelineStepDefinition,
  klaviyoConfigured: boolean,
  supabaseConfigured: boolean,
): PipelineBadge {
  if (step.source === "simulated") return { label: "Simulated", variant: "simulated" };
  if (step.source === "infrastructure") {
    return supabaseConfigured
      ? { label: "Live", variant: "live" }
      : { label: "Simulated", variant: "simulated" };
  }
  return klaviyoConfigured
    ? { label: "Live", variant: "live" }
    : { label: "Preview", variant: "preview" };
}

function resultBadge(step: PipelineStepResult): PipelineBadge {
  if (step.status === "failed") return { label: "Failed", variant: "failed" };
  if (step.status === "skipped") return { label: "Skipped", variant: "skipped" };
  return step.mode === "live"
    ? { label: "Live", variant: "live" }
    : { label: "Simulated", variant: "simulated" };
}

function statusIcon(step?: PipelineStepResult) {
  if (!step) return "pending";
  if (step.status === "failed") return "failed";
  if (step.status === "skipped") return "skipped";
  return step.mode === "live" ? "complete-live" : "complete-simulated";
}

function buildBanner(input: {
  errorMessage?: string | null;
  running: boolean;
  steps?: PipelineStepResult[];
  delivery?: "klaviyo" | "preview" | null;
  recipient?: string;
  subject?: string;
}): Banner | null {
  const { errorMessage, running, steps, delivery, recipient, subject } = input;

  if (errorMessage) {
    return { tone: "error", title: "Run failed", body: errorMessage };
  }
  if (running) {
    return {
      tone: "running",
      title: "Running your event through the pipeline…",
      body: "Building the event, storing it, running the handler, and tracking the Klaviyo request.",
    };
  }
  if (!steps) return null;

  const failures = steps.filter((step) => step.status === "failed");
  const preview = delivery === "preview";

  if (preview) {
    return {
      tone: failures.length ? "warning" : "preview",
      title: failures.length ? "Preview run — pipeline warning" : "Preview run complete",
      body: failures.length
        ? "Klaviyo isn't configured, so no email was sent, and one of the upstream steps reported a problem. Open the failed step for details."
        : "Klaviyo isn't configured in this deployment, so no email was sent. The trace shows how the pipeline ran.",
    };
  }

  if (failures.length) {
    return {
      tone: "warning",
      title: "Email requested — pipeline warning",
      body: `Klaviyo accepted the request${subject ? ` for "${subject}"` : ""}, but one or more upstream steps reported a problem. See the failed step below.`,
    };
  }

  return {
    tone: "success",
    title: "Run complete — Klaviyo accepted the request",
    body: `Klaviyo accepted the event${subject ? ` for "${subject}"` : ""}${recipient ? ` at ${recipient}` : ""}. If your flow is live, check the inbox; delivery can take a minute.`,
  };
}

export function PipelinePanel({
  klaviyoConfigured,
  supabaseConfigured,
  running,
  steps,
  errorMessage,
  delivery,
  recipient,
  subject,
  runId,
}: PanelProps) {
  const resultById = new Map((steps ?? []).map((step) => [step.id, step]));
  const banner = buildBanner({ errorMessage, running, steps, delivery, recipient, subject });
  const executed = steps?.filter((step) => step.status !== "skipped").length ?? 0;

  return (
    <section className="pipeline-card" aria-label="How the pipeline works">
      <div className="pipeline-head">
        <div>
          <p className="eyebrow">THE PIPELINE</p>
          <h2>How it works</h2>
        </div>
        <span className="pipeline-count">{PIPELINE_STEPS.length} steps</span>
      </div>
      <p className="pipeline-lede">
        Each run follows the same path: a simulated Stripe event, the ingest and worker stages, then a
        live Klaviyo event that triggers the customer email.
      </p>

      {banner && (
        <div
          className={`pipeline-banner pipeline-banner-${banner.tone}`}
          role={banner.tone === "error" || banner.tone === "warning" ? "alert" : "status"}
        >
          {banner.tone === "running" && <span className="pipeline-spinner" aria-hidden="true" />}
          <div>
            <strong>{banner.title}</strong>
            <p>{banner.body}</p>
          </div>
        </div>
      )}

      <ol className="pipeline-list">
        {PIPELINE_STEPS.map((definition, index) => {
          const result = resultById.get(definition.id);
          const badge = result
            ? resultBadge(result)
            : idleBadge(definition, klaviyoConfigured, supabaseConfigured);
          const status = statusIcon(result);
          const detail = result?.detail ?? definition.description;
          const duration = result && result.durationMs > 0 ? `${result.durationMs} ms` : null;

          return (
            <li
              className={`pipeline-step ${result ? `is-${result.status} is-${result.mode}` : "is-pending"} ${running && !result ? "is-running" : ""}`}
              key={definition.id}
            >
              <span className={`pipeline-node pipeline-node-${status}`} aria-hidden="true">
                {result?.status === "failed"
                  ? "×"
                  : result?.status === "skipped"
                    ? "–"
                    : result
                      ? "✓"
                      : running
                        ? <span className="pipeline-pulse" />
                        : String(index + 1).padStart(2, "0")}
              </span>
              <div className="pipeline-step-content">
                <div className="pipeline-step-top">
                  <strong className="pipeline-step-title">{definition.title}</strong>
                  <span className={`pipeline-badge pipeline-badge-${badge.variant}`}>{badge.label}</span>
                </div>
                <p className="pipeline-step-detail">{detail}</p>
                {duration && <p className="pipeline-step-meta">Completed in {duration}</p>}
              </div>
            </li>
          );
        })}
      </ol>

      {steps && runId && (
        <div className="pipeline-run-meta">
          <span title={runId}>Run {runId.slice(0, 8)}</span>
          <span>
            {executed} of {steps.length} steps executed
          </span>
        </div>
      )}
    </section>
  );
}
