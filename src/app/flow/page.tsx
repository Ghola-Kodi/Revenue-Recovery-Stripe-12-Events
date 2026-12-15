import { DemoNav } from "@/components/demo/demo-nav";

const steps = [
  { day: "T+0", title: "Payment fails", description: "Stripe emits invoice.payment_failed. Verify the signed payload, persist the event, and enqueue its ID.", integration: "Stripe webhook", tone: "red" },
  { day: "T+0", title: "Classify decline", description: "Read the decline code and choose a recovery path. Hard declines skip blind retries.", integration: "Signal engine", tone: "purple" },
  { day: "T+1", title: "Customer notification", description: "Explain the issue with a secure link to update payment details.", integration: "Klaviyo flow email", tone: "blue" },
  { day: "T+3", title: "Smart retry", description: "Retry soft declines with backoff; stop retries for expired or invalid cards until updated.", integration: "Stripe Billing", tone: "green" },
  { day: "On success", title: "Exit sequence", description: "invoice.paid or charge.succeeded cancels pending steps and records recovery.", integration: "Orchestrator", tone: "green" },
];

export default function FlowPage() {
  return (
    <main className="demo-shell">
      <DemoNav />
      <div className="content-wrap">
        <p className="eyebrow">RECOVERY AUTOMATION <span>/</span> READ-ONLY DEMO</p>
        <div className="content-heading"><div><h1>Dunning, with an exit condition.</h1><p className="subheading">A decline-aware sequence that stops as soon as payment succeeds.</p></div><span className="status-pill status-good">Example workflow</span></div>
        <div className="flow-layout">
          <section className="panel flow-panel">
            <div className="flow-track">
              {steps.map((step, index) => (
                <article className="flow-step" key={step.title}>
                  <div className={`flow-node node-${step.tone}`}>{index === 0 ? "!" : index === steps.length - 1 ? "✓" : index}</div>
                  <div className="flow-step-content">
                    <div className="flow-step-meta"><span>{step.day}</span><span className={`integration-tag tag-${step.tone}`}>{step.integration}</span></div>
                    <h2>{step.title}</h2><p>{step.description}</p>
                  </div>
                  {index < steps.length - 1 && <div className="flow-connector" />}
                </article>
              ))}
            </div>
          </section>
          <aside className="flow-branches">
            <article className="panel branch-card">
              <p className="eyebrow">BRANCH A <span>/</span> SOFT DECLINE</p>
              <h2>insufficient_funds</h2><p>Wait for the next expected cash-in window, send an update, then retry with bounded backoff.</p>
              <div className="branch-outcome"><span>Retry eligible</span><strong>+ email reminder</strong></div>
            </article>
            <article className="panel branch-card">
              <p className="eyebrow">BRANCH B <span>/</span> HARD DECLINE</p>
              <h2>expired_card</h2><p>Do not repeat a doomed charge. Prompt the customer to replace the payment method before retrying.</p>
              <div className="branch-outcome"><span>Retry paused</span><strong>+ card update link</strong></div>
            </article>
            <div className="note-card"><strong>Why the exit gate matters</strong><p>A successful invoice or charge marks the sequence recovered and suppresses future reminders. The simulated dashboard interaction demonstrates this transition locally.</p></div>
          </aside>
        </div>
      </div>
    </main>
  );
}
