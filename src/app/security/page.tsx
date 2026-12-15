import { DemoNav } from "@/components/demo/demo-nav";

const controls = [
  ["Webhook signatures", "The Stripe route reads the raw request body and calls Stripe's constructEvent with the Stripe-Signature header and STRIPE_WEBHOOK_SECRET. Invalid or missing signatures are rejected before writes."],
  ["Idempotency", "The database schema enforces uniqueness on the Stripe event ID. The event and corresponding processing job are inserted through one Postgres RPC transaction; retries do not duplicate work."],
  ["Key storage", "Stripe secrets and the Klaviyo private API key are server-side environment variables only. This public demo never asks visitors for a Stripe key or Klaviyo key and does not persist browser-entered credentials."],
  ["Tenant boundaries", "Row Level Security policies scope authenticated access to the tenant claim. The seeded demo tenant is read-only to anonymous visitors; service-role access is restricted to server code."],
  ["Payload retention", "The included cleanup function deletes stored event payloads older than 90 days. Apply the optional pg_cron schedule or run the function under an authorized operator, and adjust the retention period to meet your legal requirements."],
  ["Email sampler consent", "The home-page form requires an explicit opt-in before sending. The server route rejects reserved test domains, applies best-effort per-IP and per-recipient rate limits when Klaviyo is configured, and never stores the submitted address in this application's database. The recipient's email and selected sample are sent to Klaviyo to deliver the requested message, and Klaviyo's unsubscribe link is included. The sampler's Stripe event is simulated and marked as such in the returned trace."],
];

export default function SecurityPage() {
  return (
    <main className="demo-shell">
      <DemoNav />
      <div className="content-wrap security-page">
        <p className="eyebrow">TRUST CENTER <span>/</span> SECURITY NOTES</p>
        <div className="content-heading"><div><h1>Security is part of the event path.</h1><p className="subheading">What the implementation verifies, what it stores, and what this demo intentionally does not collect.</p></div><span className="status-pill status-neutral">Review notes</span></div>
        <section className="security-list">{controls.map(([title, detail], index) => <article className="panel security-row" key={title}><span className="security-index">0{index + 1}</span><div><h2>{title}</h2><p>{detail}</p></div><span className="security-check">✓</span></article>)}</section>
        <div className="security-warning"><strong>Deployment status matters.</strong><p>Code and schema are not proof of a configured production environment. This demo currently uses synthetic browser data; no real customer data, Stripe credential, or active webhook is exposed here. The email sampler only contacts Klaviyo when a private key is configured and a visitor consents; without those it stays in labeled preview mode. With Supabase configured, simulated sampler events are written to the public demo tenant as demo fixtures and processed by the worker handler; the visitor&apos;s email address is not part of that payload. Configure and review environment secrets, Supabase RLS, retention, and worker authentication before deploying with live events.</p></div>
      </div>
    </main>
  );
}
