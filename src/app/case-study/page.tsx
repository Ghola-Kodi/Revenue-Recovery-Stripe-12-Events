import Link from "next/link";
import { DemoNav } from "@/components/demo/demo-nav";

const solutions = [
  ["Duplicate deliveries", "Persist Stripe event IDs under a unique constraint and enqueue only the first accepted event."],
  ["Untrusted webhook bodies", "Verify Stripe signatures against the original raw request body before JSON parsing."],
  ["Slow webhook response", "Separate ingestion from handler execution with a Postgres job queue and worker claim."],
  ["Declines need different actions", "Route soft declines to bounded retries; hard declines to payment-method updates."],
  ["Recovered users still get reminders", "Treat successful payment as an explicit terminal transition and cancel pending sequence steps."],
  ["Numbers drift from event reality", "Compute signal rates from stored outcomes and label each denominator and time window."],
  ["Demo security boundaries", "Use synthetic customer records, no login wall, and never request or expose Stripe keys in this demo."],
  ["Emails coupled to the webhook path", "The home-page sampler validates consent, limits requests, and returns a visible six-step trace. It simulates the Stripe event and hands the selected copy to Klaviyo as event properties so the flow owns delivery and unsubscribe."],
];

const benchmarks = [
  ["insufficient_funds", "38%", "Soft decline; retry near expected cash-in with a reminder."],
  ["generic_decline", "24%", "Mixed issuer behavior; bounded retries plus payment update prompt."],
  ["expired_card", "17%", "Requires a new payment method before another charge can succeed."],
  ["do_not_honor", "12%", "Issuer-specific hard decline; avoid repeated automatic retries."],
];

const stack = [
  { label: "Next.js App Router", mark: "N" },
  { label: "TypeScript", mark: "TS" },
  { label: "Supabase Postgres + RLS", mark: "S" },
  { label: "Stripe Webhooks", mark: "↗" },
  { label: "Klaviyo Events + Profiles API", mark: "K" },
  { label: "Postmark", mark: "P", planned: true },
];

export default function CaseStudyPage() {
  return (
    <main className="demo-shell">
      <DemoNav />
      <article className="content-wrap case-study">
        <p className="eyebrow">BUILD NOTES <span>/</span> CASE STUDY</p>
        <div className="content-heading"><div><h1>Revenue recovery, made inspectable.</h1><p className="subheading">An event-driven Stripe billing demo focused on the operational details behind a payment recovery.</p></div></div>
        <section className="panel case-intro">
          <div><p className="eyebrow">THE PROBLEM</p><p>Failed recurring payments generate noisy events, delayed customer action, and avoidable churn. A production workflow needs to ingest failures safely, decide what to do next, and stop communicating the moment a payment is recovered.</p></div>
          <div><p className="eyebrow">THE APPROACH</p><p>Make the entire lifecycle observable: signature verification, deduplication, async work, decline-aware state transitions, and metrics computed from stored outcomes.</p></div>
        </section>
        <section className="panel stack-panel"><div className="section-title"><div><p className="eyebrow">IMPLEMENTATION</p><h2>Tech stack</h2></div><span className="stack-caption">Core choices</span></div><div className="stack-list">{stack.map((item) => <span className={`stack-chip ${item.planned ? "stack-planned" : ""}`} key={item.label}><i>{item.mark}</i>{item.label}{item.planned && <small>planned adapter</small>}</span>)}</div></section>
        <section className="panel problems-panel"><div className="section-title"><div><p className="eyebrow">ENGINEERING DECISIONS</p><h2>Hard problems, specific solutions</h2></div><span className="count-label">{solutions.length} decisions</span></div><div className="solution-list">{solutions.map(([problem, solution], index) => <div className="solution-row" key={problem}><span className="solution-index">{String(index + 1).padStart(2, "0")}</span><strong>{problem}</strong><p>{solution}</p></div>)}</div></section>
        <section className="panel benchmark-panel"><div className="section-title"><div><p className="eyebrow">SIMULATED COHORT</p><h2>Recovery benchmark by decline</h2></div><span className="benchmark-label">Illustrative · not a customer claim</span></div><div className="benchmark-table"><div className="benchmark-head"><span>Decline code</span><span>Simulated recovery rate</span><span>Rationale</span></div>{benchmarks.map(([code, rate, rationale]) => <div className="benchmark-row" key={code}><code>{code}</code><strong>{rate}</strong><span>{rationale}</span></div>)}</div><p className="benchmark-footnote">These values are synthetic scenario assumptions for explaining branching behavior; they are not measured Stripe-wide benchmarks.</p></section>
        <section className="case-links">
          <div className="panel case-link-card"><span className="link-card-icon">⌘</span><div><h2>Source and setup</h2><p>Browse the repository for the webhook handler, schema, worker, and demo UI. Local setup is documented in README.</p></div><a href="https://github.com/Ghola-Kodi/Revenue-Recovery-Stripe-12-Events" target="_blank" rel="noreferrer">Open GitHub ↗</a></div>
          <div className="panel case-link-card"><span className="link-card-icon">✉</span><div><h2>Try the email sampler</h2><p>Pick one of 12 Stripe events and get the customer email it should trigger through Klaviyo.</p></div><Link href="/">Open the demo →</Link></div>
        </section>
        <p className="case-caveat">This repository contains the demo and backend implementation, including the Klaviyo email sampler. The sampler&apos;s Stripe event is simulated; sending its emails requires a Klaviyo private API key, a verified sender, and a live flow built on the documented metric. Production deployment and managed worker execution are not represented as active here.</p>
      </article>
    </main>
  );
}
