import Link from "next/link";
import type { StripeEventEmail } from "@/lib/emails/stripe-events";

export function EmailPreview({
  event,
  recipient,
}: {
  event: StripeEventEmail;
  recipient: string;
}) {
  return (
    <section className="sampler-preview-card" aria-label="Email preview">
      <div className="sampler-section-head">
        <div>
          <p className="eyebrow">THE EMAIL YOU&apos;LL GET</p>
          <h2>{event.title}</h2>
        </div>
        <span className={`tone-chip tone-${event.tone}`}>{event.category}</span>
      </div>

      <p className="sampler-preview-trigger">
        <code>{event.stripeEvent}</code> — {event.trigger}
      </p>

      <div className="mail-preview" aria-live="polite">
        <div className="mail-meta">
          <span className="mail-brand">
            reveng<span>/ recovery</span>
          </span>
          <span className="mail-to">To: {recipient}</span>
        </div>
        <div className="mail-subject">{event.subject}</div>
        <p className="mail-preheader">{event.previewText}</p>
        <div className="mail-body">
          <span className="mail-event">{event.stripeEvent}</span>
          <h3>{event.heading}</h3>
          <p>{event.bodyOne}</p>
          <p>{event.bodyTwo}</p>
          <Link href={event.ctaPath} className="mail-cta">
            {event.ctaLabel} <span aria-hidden="true">→</span>
          </Link>
          <p className="mail-disclaimer">
            This is a sample email from the RevEng Stripe revenue-recovery demo. Links open the
            demo pages, not a live billing portal.
          </p>
        </div>
        <div className="mail-footer">
          <p>
            You asked to see a sample for <strong>{event.title}</strong> ({event.stripeEvent}) on
            the RevEng demo.
          </p>
          <p>Unsubscribe from these samples</p>
        </div>
      </div>

      <p className="sampler-preview-note">
        The subject, heading, body and button copy above are sent to Klaviyo as event properties.
        One Klaviyo flow template renders the selected event into this email.
      </p>
    </section>
  );
}
