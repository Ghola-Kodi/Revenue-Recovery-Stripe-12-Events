import { DemoNav } from "@/components/demo/demo-nav";

const architectureSteps = [
  { title: "Stripe", detail: "Signed webhook delivery", number: "01" },
  { title: "Verify", detail: "Raw-body HMAC check", number: "02" },
  { title: "Postgres", detail: "Unique event ID + job row", number: "03" },
  { title: "Worker", detail: "Claim and process async", number: "04" },
  { title: "Signals", detail: "Metrics + decline routing", number: "05" },
  { title: "Orchestrator", detail: "Dunning state machine", number: "06" },
  { title: "Klaviyo", detail: "Metric-triggered email flow", number: "07" },
];

export default function ArchitecturePage() {
  return (
    <main className="demo-shell">
      <DemoNav />
      <div className="content-wrap architecture-wrap">
        <p className="eyebrow">SYSTEM DESIGN <span>/</span> EVENT-DRIVEN RECOVERY</p>
        <div className="content-heading"><div><h1>From webhook to recovered revenue.</h1><p className="subheading">The event path is designed around verified input, idempotent storage, and asynchronous side effects.</p></div></div>
        <section className="panel architecture-panel">
          <div className="architecture-flow">
            {architectureSteps.map((step, index) => (
              <div className="architecture-cell" key={step.number}>
                <div className={`architecture-node arch-${index}` }><span>{step.number}</span><strong>{step.title}</strong><small>{step.detail}</small></div>
                {index < architectureSteps.length - 1 && <div className="architecture-arrow" aria-hidden="true">→</div>}
              </div>
            ))}
          </div>
          <div className="architecture-dashboard-link"><span className="realtime-pulse" /> <strong>Dashboard</strong><span>Next.js App Router · Supabase Realtime subscription</span></div>
        </section>
        <section className="architecture-notes">
          <article className="panel architecture-note"><span className="note-number">A</span><h2>Idempotency</h2><p>Stripe event IDs have a unique constraint. A duplicate delivery conflicts at insert and never creates a second processing job.</p><code>UNIQUE (stripe_event_id)</code></article>
          <article className="panel architecture-note"><span className="note-number">B</span><h2>Signature verification</h2><p>Verify the exact request body with Stripe&apos;s signing secret before parsing or persisting event data.</p><code>constructEvent(rawBody, signature, secret)</code></article>
          <article className="panel architecture-note"><span className="note-number">C</span><h2>Async + retries</h2><p>Webhook ingestion enqueues work; a separate worker claims jobs, retries failures with backoff, and records the outcome.</p><code>event_jobs → worker → processed_at</code></article>
          <article className="panel architecture-note"><span className="note-number">D</span><h2>Recovery exit</h2><p>invoice.paid / charge.succeeded transitions the active sequence to recovered and cancels pending dunning steps.</p><code>active → recovered · pending jobs cancelled</code></article>
          <article className="panel architecture-note"><span className="note-number">E</span><h2>Rate limiting</h2><p>The worker claim function caps each batch at 50 jobs. The email sampler adds best-effort per-IP and per-recipient windows on its server route; Klaviyo timeouts and errors are handled there, not in the webhook path.</p><code>bounded worker batch · server-side Klaviyo adapter</code></article>
          <article className="panel architecture-note"><span className="note-number">F</span><h2>Email sampler</h2><p>The home page asks for an email and one of 12 Stripe events. The server route builds a simulated event, returns a six-step trace, stores and processes it in the demo tenant when Supabase is configured, and tracks Stripe Event Email Requested in Klaviyo with the selected copy.</p><code>POST /api/klaviyo/stripe-event → six-step trace · Klaviyo event</code></article>
        </section>
        <p className="architecture-disclaimer">Supabase schema and processing paths are provided in the repository. They require a configured Supabase project and deployed worker to run against real Stripe deliveries; this public demo view uses fixtures. The home-page sampler simulates the Stripe event, previews without Klaviyo credentials, and sends only after consent, a configured API key, and a live Klaviyo flow.</p>
      </div>
    </main>
  );
}
