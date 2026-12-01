"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { safeFetchJson } from "@/app/lib/safeFetchJson";
import { useToast } from "@/app/components/ui/toast";

export default function PricingPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const features = useMemo(
    () => [
      "Unlimited people per season",
      "Unlimited gifts per season",
      "Pro badge",
      "Priority early access to Explore Gifts",
    ],
    []
  );

  async function handleUpgrade() {
    if (loading) return;
    setLoading(true);
    setErrorMessage("");

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (!token) {
      setLoading(false);
      router.push("/login?next=/pricing");
      return;
    }

    try {
      const result = await safeFetchJson("/api/billing/checkout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!result.ok) {
        const message =
          (result.json as any)?.error?.message ||
          (result.json as any)?.error ||
          "Something went wrong.";
        toast.error(message);
        setErrorMessage(message);
        setLoading(false);
        return;
      }

      if (result.text) {
        toast.error("Something went wrong.");
        setErrorMessage("Something went wrong.");
        setLoading(false);
        return;
      }

      if ((result.json as any)?.url) {
        window.location.href = String((result.json as any).url);
        return;
      }

      toast.error("Stripe did not return a checkout URL.");
      setErrorMessage("Stripe did not return a checkout URL.");
      setLoading(false);
    } catch (err: any) {
      const message = err?.message || "Unable to start checkout.";
      toast.error(message);
      setErrorMessage(message);
      setLoading(false);
    }
  }

  return (
    <main className="app-screen">
      <h1 className="large-title pt-3">Pricing</h1>
      <p className="subhead mt-2">Go Pro to unlock unlimited gifting.</p>

      <div className="mt-6 grid gap-4">
        <section className="group p-5">
          <h2 className="headline">Free</h2>
          <div className="stat-value mt-1">$0</div>
          <p className="subhead mt-3">Free includes up to 2 people and 6 gifts per season.</p>
          <ul className="subhead mt-4 space-y-2">
            <li>Up to 2 people per season</li>
            <li>Up to 6 gifts per season</li>
            <li>Basic tracking and wrapping</li>
          </ul>
        </section>

        <section className="group p-5">
          <h2 className="headline">Pro</h2>
          <div className="stat-value mt-1">
            $9 <span className="footnote">per year</span>
          </div>
          <ul className="subhead mt-4 space-y-2">
            {features.map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>

          <button type="button" onClick={handleUpgrade} disabled={loading} className="btn btn-primary mt-6">
            {loading ? "Opening checkout..." : "Upgrade to Pro"}
          </button>

          {errorMessage && (
            <div className="mt-3 text-sm text-rose-600">{errorMessage}</div>
          )}
        </section>
      </div>
    </main>
  );
}
