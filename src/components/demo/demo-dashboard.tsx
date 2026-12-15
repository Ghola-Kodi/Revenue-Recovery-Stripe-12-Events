"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createBrowserClient } from "@/lib/supabase/client";
import { sanitizePayload } from "@/lib/demo/sanitize-payload";
import { DemoNav } from "./demo-nav";
import { DemoEvent, initialDemoEvents, weeklyActivity } from "./demo-data";

type DemoSignals = {
  authorizationRate: number;
  failureRate: number;
  recoveryRate: number;
  disputeRate: number;
  involuntaryChurnRate: number;
  recoveredMrrCents: number;
};

type MetricDetail = {
  name: string;
  key: keyof DemoSignals;
  fallback: number;
  benchmark: string;
  hint: string;
};

const metricDetails: MetricDetail[] = [
  { name: "Authorization rate", key: "authorizationRate", fallback: 94.2, benchmark: "Demo target ≥95%", hint: "Successful payments ÷ all seeded payment records. Database value is calculated from stored payment outcomes." },
  { name: "Failure rate", key: "failureRate", fallback: 8.1, benchmark: "Demo target <5%", hint: "Failed payment records ÷ all seeded payment records. Database value is calculated from stored payment outcomes." },
  { name: "Recovery rate", key: "recoveryRate", fallback: 37.5, benchmark: "Scenario 30–40%", hint: "Recovered failed invoices ÷ failed and recovered invoices in the seeded cohort." },
  { name: "Dispute rate", key: "disputeRate", fallback: 0.32, benchmark: "Demo target <0.5%", hint: "Seeded charge.dispute.created events ÷ successful seeded payment records." },
  { name: "Involuntary churn", key: "involuntaryChurnRate", fallback: 2.4, benchmark: "Demo target <3%", hint: "Cancelled payment records ÷ failed, recovered, and cancelled records in the seeded cohort." },
  { name: "Recovered MRR", key: "recoveredMrrCents", fallback: 482000, benchmark: "90-day seeded cohort", hint: "Sum of monthly invoice amounts attributed to recovered payments. Stored in cents in Postgres." },
];

function shortTime(iso: string) {
  return new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

function money(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
}

function chartPath(values: number[], width: number, height: number, max: number) {
  return values.map((value, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = height - (value / max) * height;
    return `${index === 0 ? "M" : "L"} ${x} ${y}`;
  }).join(" ");
}

export function DemoDashboard() {
  const [events, setEvents] = useState(initialDemoEvents);
  const [selected, setSelected] = useState<DemoEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [notice, setNotice] = useState("");
  const [recoveredCount, setRecoveredCount] = useState(0);
  const [simulatedFailures, setSimulatedFailures] = useState(0);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [signals, setSignals] = useState<DemoSignals>({
    authorizationRate: 94.2,
    failureRate: 8.1,
    recoveryRate: 37.5,
    disputeRate: 0.32,
    involuntaryChurnRate: 2.4,
    recoveredMrrCents: 482000,
  });
  const [activity, setActivity] = useState(weeklyActivity);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timeout.current) clearTimeout(timeout.current);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/demo/signals")
      .then(async (response) => {
        if (!response.ok) throw new Error(`Payment metrics request failed (${response.status})`);
        return response.json() as Promise<{ signals?: DemoSignals }>;
      })
      .then((result) => {
        if (active && result.signals) setSignals(result.signals);
      })
      .catch((error: unknown) => console.error("Unable to load payment health metrics", error));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/demo/events")
      .then(async (response) => {
        if (!response.ok) throw new Error(`Demo events request failed (${response.status})`);
        return response.json() as Promise<{ events?: DemoEvent[] }>;
      })
      .then((result) => {
        if (active && result.events?.length) setEvents(result.events);
      })
      .catch((error: unknown) => {
        console.error("Unable to load seeded demo events", error);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/demo/activity")
      .then(async (response) => {
        if (!response.ok) throw new Error(`Payment activity request failed (${response.status})`);
        return response.json() as Promise<{ weeks?: typeof weeklyActivity }>;
      })
      .then((result) => {
        if (active && result.weeks?.length) setActivity(result.weeks);
      })
      .catch((error: unknown) => console.error("Unable to load payment activity", error));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return;
    const supabase = createBrowserClient();
    const channel = supabase.channel("public-demo-events")
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "events",
        filter: "tenant_id=eq.00000000-0000-4000-8000-000000000001",
      }, (change: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (change.eventType === "DELETE") return;
        const row = change.new;
        if (typeof row.stripe_event_id !== "string" || typeof row.event_type !== "string") return;
        if (change.eventType === "UPDATE") {
          setEvents((current) => current.map((item) => item.id === row.stripe_event_id
            ? { ...item, status: row.status === "processed" ? "processed" : row.status === "failed" ? "failed" : "queued" }
            : item));
          return;
        }

        const raw = row.payload && typeof row.payload === "object" ? row.payload as Record<string, unknown> : {};
        const simulated = raw.simulated === true;
        const data = raw.data && typeof raw.data === "object" ? raw.data as Record<string, unknown> : {};
        const object = data.object && typeof data.object === "object" ? data.object as Record<string, unknown> : {};
        const event: DemoEvent = {
          id: row.stripe_event_id,
          type: row.event_type,
          customer: "Demo customer",
          amount: typeof object.amount_due === "number" ? object.amount_due : typeof object.amount === "number" ? object.amount : 0,
          occurredAt: typeof row.received_at === "string" ? row.received_at : new Date().toISOString(),
          status: row.status === "processed" ? "processed" : row.status === "failed" ? "failed" : "queued",
          handler: simulated ? "simulatedStripeEventHandler" : "asyncStripeEventWorker",
          origin: row.signature_verified === true ? "verified Stripe webhook" : simulated ? "simulated webhook" : "seeded fixture",
          signatureVerified: row.signature_verified === true,
          idempotencyKey: row.stripe_event_id,
          payload: sanitizePayload(raw),
        };
        setEvents((current) => [event, ...current.filter((item) => item.id !== event.id)]);
      })
      .subscribe((status) => setRealtimeConnected(status === "SUBSCRIBED"));
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  function simulateFailure() {
    if (simulating) return;
    setSimulating(true);
    setSimulatedFailures((value) => value + 1);
    setNotice("Synthetic invoice failed · dunning sequence started");
    const id = `evt_sim_${Date.now().toString(36)}`;
    const event: DemoEvent = {
      id,
      type: "invoice.payment_failed",
      customer: "demo.customer@example.test",
      amount: 9900,
      occurredAt: new Date().toISOString(),
      timeLabel: "Just now",
      status: "queued",
      declineCode: "insufficient_funds",
      handler: "demoDunningOrchestrator",
      origin: "browser simulation",
      payload: {
        id,
        type: "invoice.payment_failed",
        livemode: false,
        data: { object: { id: `in_${id}`, customer: "cus_demo_simulated", amount_due: 9900, currency: "usd", attempt_count: 1, last_payment_error: { decline_code: "insufficient_funds" } } },
      },
    };
    setEvents((current) => [event, ...current]);

    timeout.current = setTimeout(() => {
      const recovered: DemoEvent = {
        ...event,
        id: `evt_sim_recovered_${Date.now().toString(36)}`,
        type: "charge.succeeded",
        occurredAt: new Date().toISOString(),
        timeLabel: "Just now",
        status: "recovered",
        handler: "exitDunningOnPaymentSuccess",
        payload: {
          id: `evt_sim_recovered_${Date.now().toString(36)}`,
          type: "charge.succeeded",
          livemode: false,
          data: { object: { id: `ch_${id}`, customer: "cus_demo_simulated", amount: 9900, currency: "usd", paid: true } },
        },
      };
      setEvents((current) => [recovered, ...current.map((item) => item.id === id ? { ...item, status: "recovered" as const } : item)]);
      setRecoveredCount((value) => value + 1);
      setNotice("Payment recovered · dunning sequence exited on success");
      setSimulating(false);
      timeout.current = null;
    }, 4200);
  }

  const chartFailed = activity.map((item, index) => item.failed + (index === activity.length - 1 ? simulatedFailures : 0));
  const chartRecovered = activity.map((item, index) => item.recovered + (index === activity.length - 1 ? recoveredCount : 0));
  const chartScale = Math.max(10, Math.ceil(Math.max(...chartFailed, ...chartRecovered) / 10) * 10);
  const healthScore = Math.max(0, Math.min(100, Math.round(
    signals.authorizationRate * 0.25
    + signals.recoveryRate * 0.25
    + (100 - signals.failureRate) * 0.2
    + (100 - Math.min(signals.disputeRate * 20, 100)) * 0.15
    + (100 - Math.min(signals.involuntaryChurnRate * 10, 100)) * 0.15,
  )));
  const healthLabel = healthScore >= 80 ? "Healthy" : healthScore >= 60 ? "Needs attention" : "At risk";
  const selectedIsSim = selected?.origin === "browser simulation";
  const selectedIsSimulatedWebhook = selected?.origin === "simulated webhook";

  return (
    <main className="demo-shell">
      <DemoNav />
      <div className="dashboard-wrap">
        {!dismissed && (
          <div className="demo-banner">
            <span><strong>Seeded demo environment.</strong> Data is synthetic; click any event to inspect its sanitized fixture payload, then trigger a local payment simulation.</span>
            <button type="button" className="icon-button" onClick={() => setDismissed(true)} aria-label="Dismiss demo notice">×</button>
          </div>
        )}

        <section className="page-heading">
          <div>
            <p className="eyebrow">PAYMENT OPERATIONS <span>/</span> DEMO TENANT</p>
            <h1>Revenue recovery</h1>
            <p className="subheading">A live, interactive walkthrough of payment health and decline-aware dunning.</p>
          </div>
          <button type="button" className="button-primary" onClick={simulateFailure} disabled={simulating}>
            <span className={simulating ? "spinner" : "plus-mark"}>{simulating ? "" : "+"}</span>
            {simulating ? "Running dunning flow…" : "Simulate failed payment"}
          </button>
        </section>

        {notice && <div className={`simulation-notice ${simulating ? "notice-running" : "notice-done"}`} role="status">{simulating && <span className="live-dot" />}{notice}</div>}

        <section className="top-grid" aria-label="Revenue health and payment metrics">
          <article className="panel health-panel">
            <div className="panel-heading">
              <div><p className="eyebrow">REVENUE HEALTH</p><h2>Overall score</h2></div>
              <span className={`status-pill ${healthScore >= 60 ? "status-good" : "status-neutral"}`}><span className={healthScore >= 60 ? "live-dot" : "demo-dot"} /> {healthLabel}</span>
            </div>
            <div className="health-content">
              <div className="score-gauge" role="img" aria-label={`Revenue health score ${healthScore} out of 100`}>
                <svg viewBox="0 0 180 110" aria-hidden="true">
                  <path d="M 20 95 A 70 70 0 0 1 160 95" className="gauge-track" />
                  <path d="M 20 95 A 70 70 0 0 1 160 95" className="gauge-value" pathLength="100" style={{ strokeDasharray: `${healthScore} 100` }} />
                </svg>
                <div className="score-value"><strong>{healthScore}</strong><span>/ 100</span></div>
              </div>
              <div className="health-copy">
                <strong>Room to improve</strong>
                <p>Recovery and authorization are weighted against failure, disputes, and churn.</p>
                <button type="button" className="text-button" onClick={() => setSelected({
                  id: "score-method",
                  type: "health.score_calculated",
                  customer: "Demo tenant",
                  amount: 0,
                  occurredAt: new Date().toISOString(),
                  status: "processed",
                  handler: "calculateDemoHealthScore",
                  origin: "seeded fixture",
                  payload: { method: "Weighted demo score", weights: { authorization: 0.25, recovery: 0.25, failure: 0.2, disputes: 0.15, involuntaryChurn: 0.15 }, inputs: signals, result: healthScore, note: "Risk metrics are capped at 100 before their weighted contribution." },
                })}>View score inputs <span>→</span></button>
              </div>
            </div>
            <div className="health-footer"><span>90-day window</span><span>Updated just now</span></div>
          </article>

          <article className="panel chart-panel">
            <div className="panel-heading">
              <div><p className="eyebrow">PAYMENT OUTCOMES</p><h2>Failed vs recovered</h2></div>
              <span className="chart-window">Last 9 weeks</span>
            </div>
            <div className="chart-legend"><span><i className="legend-failed" />Failed</span><span><i className="legend-recovered" />Recovered</span><span className="legend-unit">Invoices / week</span></div>
            <div className="chart-container">
              <div className="y-labels"><span>{chartScale}</span><span>{Math.round(chartScale * 2 / 3)}</span><span>{Math.round(chartScale / 3)}</span><span>0</span></div>
              <svg className="activity-chart" viewBox="0 0 440 150" preserveAspectRatio="none" role="img" aria-label="Weekly failed and recovered invoices chart">
                <defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff5a1f" /><stop offset="1" stopColor="#ff5a1f" stopOpacity="0" /></linearGradient></defs>
                {[0, 1, 2, 3].map((line) => <line key={line} x1="0" x2="440" y1={line * 48 + 4} y2={line * 48 + 4} className="chart-grid-line" />)}
                <path d={chartPath(chartFailed, 440, 140, chartScale)} className="chart-line-failed" />
                <path d={chartPath(chartRecovered, 440, 140, chartScale)} className="chart-line-recovered" />
                <path d={chartPath(chartFailed, 440, 140, chartScale) + " L 440 150 L 0 150 Z"} className="chart-area" />
              </svg>
            </div>
            <div className="x-labels">{activity.map((item) => <span key={item.week}>{item.week}</span>)}</div>
          </article>
        </section>

        <section className="metrics-grid" aria-label="Payment health metrics">
          {metricDetails.map((metric, index) => (
            <article className="panel metric-card" key={metric.name} title={metric.hint}>
              <div className="metric-topline"><span>{metric.name}</span><span className="info-dot" aria-label={metric.hint}>i</span></div>
              <strong className="metric-value">{metric.key === "recoveredMrrCents"
                ? `$${Math.round((signals.recoveredMrrCents + recoveredCount * 9900) / 100).toLocaleString()}`
                : `${signals[metric.key].toFixed(1)}%`}</strong>
              <div className="metric-foot"><span className="metric-change">{metric.benchmark}</span></div>
              <span className={`metric-accent accent-${index}`} />
            </article>
          ))}
        </section>

        <section className="panel event-panel">
          <div className="panel-heading event-heading">
            <div><p className="eyebrow">STRIPE WEBHOOKS <span>/</span> DEMO FIXTURES</p><h2>Event stream <span className="event-count">{events.length}</span></h2></div>
            <span className="event-refresh"><span className={realtimeConnected ? "live-dot" : "demo-dot"} /> {realtimeConnected ? "Supabase Realtime" : "Demo event feed"}</span>
          </div>
          <div className="event-table">
            <div className="event-table-head"><span>Event</span><span>Customer</span><span>Amount</span><span>Received</span><span>Processing</span><span /></div>
            {events.slice(0, 7).map((event) => (
              <button type="button" className="event-row" key={event.id} onClick={() => setSelected(event)}>
                <span className="event-type"><span className={`event-icon ${event.type === "charge.succeeded" ? "icon-success" : event.type === "invoice.payment_failed" ? "icon-failed" : "icon-update"}`}>{event.type === "charge.succeeded" ? "✓" : event.type === "invoice.payment_failed" ? "!" : "↻"}</span><span><strong>{event.type}</strong><small>{event.id}</small></span></span>
                <span className="event-customer">{event.customer}</span>
                <span className="event-amount">{money(event.amount)}</span>
                <span className="event-time">{event.timeLabel ?? shortTime(event.occurredAt)}</span>
                <span><ProcessingBadge status={event.status} /></span>
                <span className="row-arrow">↗</span>
              </button>
            ))}
          </div>
          <div className="event-footnote">These rows are seeded or browser-simulated fixtures, not a live Stripe connection. Real webhook ingestion verifies the raw-body Stripe signature on the backend.</div>
        </section>

        <section className="panel email-cta-panel">
          <div>
            <p className="eyebrow">KLAVIYO EMAIL DEMO</p>
            <h2>Send yourself an email from a simulated Stripe event.</h2>
            <p>Pick one of 12 events on the demo page, enter your email, and watch the event move through the pipeline to Klaviyo.</p>
          </div>
          <Link href="/" className="button-primary">Open the email demo <span aria-hidden="true">→</span></Link>
        </section>

        <footer className="dashboard-footer"><span>RevEng recovery console <span className="footer-divider">·</span> Demo dataset, generated for exploration</span><span>Amounts and metrics are illustrative</span></footer>
      </div>

      {selected && (
        <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
          <aside className="event-drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
            <div className="drawer-header"><div><p className="eyebrow">EVENT INSPECTOR</p><h2 id="drawer-title">{selected.type}</h2></div><button type="button" className="icon-button drawer-close" onClick={() => setSelected(null)} aria-label="Close event details">×</button></div>
            <div className="drawer-summary"><ProcessingBadge status={selected.status} /><span className="event-source">{selected.origin}</span></div>
            <dl className="detail-list">
              <div><dt>Event ID</dt><dd className="mono">{selected.id}</dd></div>
              <div><dt>Received</dt><dd>{new Date(selected.occurredAt).toLocaleString()}</dd></div>
              <div><dt>Amount</dt><dd>{money(selected.amount)}</dd></div>
              <div><dt>Customer</dt><dd>{selected.customer}</dd></div>
              <div><dt>Decline code</dt><dd>{selected.declineCode ?? "—"}</dd></div>
              <div><dt>Handler</dt><dd className="mono">{selected.handler}</dd></div>
            </dl>
            <div className="proof-card">
              <div><span className="proof-icon">{selected.signatureVerified ? "✓" : "i"}</span><span><strong>Signature verification</strong><small>{selected.signatureVerified ? "Verified server-side with Stripe signing secret" : selectedIsSim ? "Not applicable · browser simulation" : selectedIsSimulatedWebhook ? "Not applicable · simulated webhook" : "Not applicable · seeded fixture"}</small></span></div>
              <div><span className="proof-icon">#</span><span><strong>Idempotency key</strong><small className="mono">{selected.idempotencyKey ?? selected.id} <em>{selected.signatureVerified ? "unique event ID" : "fixture key"}</em></small></span></div>
            </div>
            <p className="drawer-note">{selected.signatureVerified ? "This webhook was verified before insertion. Idempotency is enforced by the unique Stripe event ID in Postgres." : selectedIsSimulatedWebhook ? "This event was simulated by the email demo: it is stored with a unique event ID but has no Stripe signature. The production webhook endpoint verifies the raw-body signature." : "Fixture rows do not represent verified Stripe signatures. The backend webhook endpoint uses Stripe's raw-body signature verification; see architecture and security."} <a href="/architecture">Architecture</a> · <a href="/security">Security</a>.</p>
            <div className="payload-heading"><strong>Sanitized payload</strong><span>JSON</span></div>
            <pre className="payload-code">{JSON.stringify(selected.payload, null, 2)}</pre>
          </aside>
        </div>
      )}
    </main>
  );
}

function ProcessingBadge({ status }: { status: DemoEvent["status"] }) {
  const label = status === "recovered" ? "Recovered" : status === "queued" ? "Queued" : status === "failed" ? "Failed" : "Processed";
  return <span className={`processing-badge badge-${status}`}><span />{label}</span>;
}

