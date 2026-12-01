"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { openStripePortal } from "@/lib/stripeClient";
import SignInCtaButton from "@/app/components/SignInCtaButton";
import { safeFetchJson } from "@/app/lib/safeFetchJson";
import { useToast } from "@/app/components/ui/toast";

export default function UpgradeClient() {
  const searchParams = useSearchParams();
  const canceled = useMemo(() => searchParams?.get("canceled") === "1", [searchParams]);
  const [loading, setLoading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const { toast } = useToast();

  async function getAccessToken() {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (!token) {
      setErrorMessage("Please sign in first.");
      return null;
    }

    return token;
  }

  async function handleUpgrade() {
    setLoading(true);
    setErrorMessage("");

    const token = await getAccessToken();

    if (!token) {
      setLoading(false);
      return;
    }

    const result = await safeFetchJson("/api/billing/checkout", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!result.ok) {
      const message =
        (result.json as any)?.error?.message ||
        (result.json as any)?.error ||
        "Something went wrong.";
      toast.error(message);
      setLoading(false);
      setErrorMessage(message);
      return;
    }

    if (result.text) {
      toast.error("Something went wrong.");
      setLoading(false);
      setErrorMessage("Something went wrong.");
      return;
    }

    if (!(result.json as any)?.url) {
      toast.error("Stripe did not return a checkout URL.");
      setLoading(false);
      setErrorMessage("Stripe did not return a checkout URL.");
      return;
    }

    window.location.href = String((result.json as any).url);
  }

  async function handleManageBilling() {
    setPortalLoading(true);
    setErrorMessage("");

    const token = await getAccessToken();
    if (!token) {
      setPortalLoading(false);
      return;
    }

    try {
      await openStripePortal(token);
    } catch (err: any) {
      setPortalLoading(false);
      setErrorMessage(err?.message || "Unable to open billing portal.");
    }
  }

  return (
    <>
      <h1 className="large-title pt-3">Go Pro</h1>
      <p className="subhead mt-2">Upgrade when you’re ready to keep GIFTing all year.</p>

      <section className="group mt-6 p-4">
        <div className="headline">GIFTer Pro</div>
        <div className="stat-value mt-1">$9<span className="footnote"> / year</span></div>
        <ul className="subhead mt-4 space-y-2 pl-4" style={{ listStyle: "disc" }}>
          <li>Unlimited gifts</li>
          <li>Save trending ideas from Explore</li>
          <li>Budgets and season history</li>
        </ul>

        <button type="button" onClick={handleUpgrade} disabled={loading} className="btn btn-primary mt-5">
          {loading ? "Opening checkout..." : "Upgrade for $9/year"}
        </button>

        <button type="button" onClick={handleManageBilling} disabled={portalLoading} className="btn btn-secondary mt-2">
          {portalLoading ? "Opening billing portal..." : "Manage billing"}
        </button>

        {canceled && (
          <div style={{ marginTop: 10, fontSize: 12, opacity: 0.8 }}>
            No worries — you can upgrade anytime.
          </div>
        )}

        {errorMessage && (
          <div style={{ marginTop: 10, fontSize: 12, color: "#b91c1c" }}>
            {errorMessage}
          </div>
        )}
        {errorMessage === "Please sign in first." && (
          <SignInCtaButton className="btn btn-secondary mt-3">Go to sign in</SignInCtaButton>
        )}
      </section>
    </>
  );
}
