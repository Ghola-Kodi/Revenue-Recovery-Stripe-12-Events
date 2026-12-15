import type { Metadata } from "next";
import { DemoDashboard } from "@/components/demo/demo-dashboard";

export const metadata: Metadata = {
  title: "System dashboard | RevEng",
  description:
    "Inspect the seeded Stripe payment-recovery dataset, event stream, and computed payment-health metrics.",
};

export default function SystemPage() {
  return <DemoDashboard />;
}
