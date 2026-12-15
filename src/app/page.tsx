import type { Metadata } from "next";
import Link from "next/link";
import { DemoNav } from "@/components/demo/demo-nav";
import { EventSampler } from "@/components/sampler/event-sampler";
import { isKlaviyoConfigured } from "@/lib/klaviyo/client";
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "RevEng — Get the email a Stripe event should trigger",
  description:
    "Enter your email, pick one of 12 Stripe events, and receive the customer email it should trigger through Klaviyo.",
};

export default function HomePage() {
  const klaviyoConfigured = isKlaviyoConfigured();
  const supabaseConfigured = isSupabaseAdminConfigured();

  return (
    <main className="demo-shell">
      <DemoNav />
      <div className="sampler-wrap">
        <section className="sampler-hero">
          <p className="eyebrow">STRIPE → KLAVIYO RECOVERY DEMO</p>
          <h1>
            Enter your email. Get the email your <em>Stripe event</em> should trigger.
          </h1>
          <p className="sampler-lede">
            Pick one of 12 Stripe events. We&apos;ll simulate it end-to-end, show every step of the
            pipeline, and send you the matching customer email through Klaviyo.
          </p>
          <div className="sampler-badges">
            <span className="status-pill status-neutral">
              <span className="demo-dot" /> Simulated Stripe event
            </span>
            <span
              className={`status-pill ${klaviyoConfigured ? "status-good" : "status-neutral"}`}
            >
              <span className={klaviyoConfigured ? "live-dot" : "demo-dot"} />
              {klaviyoConfigured ? "Klaviyo delivery live" : "Klaviyo preview mode"}
            </span>
            <span className="status-pill status-neutral">
              <span className={supabaseConfigured ? "live-dot" : "demo-dot"} />
              {supabaseConfigured ? "Event pipeline live" : "Event pipeline simulated"}
            </span>
          </div>
        </section>

        <EventSampler
          klaviyoConfigured={klaviyoConfigured}
          supabaseConfigured={supabaseConfigured}
        />

        <footer className="sampler-footer">
          <p>
            Under the hood: Next.js App Router · Stripe webhook verification · Supabase Postgres job
            queue · Klaviyo Events API.
          </p>
          <nav aria-label="Explore the build">
            <Link href="/architecture">Architecture</Link>
            <Link href="/system">System dashboard</Link>
            <Link href="/case-study">Case study</Link>
            <Link href="/security">Security</Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}
