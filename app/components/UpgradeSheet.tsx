"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import SignInCtaButton from "@/app/components/SignInCtaButton";
import { safeFetchJson } from "@/app/lib/safeFetchJson";

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function UpgradeSheet({ open, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [syncLoading, setSyncLoading] = useState(false);

  async function handleUpgrade() {
    if (loading) return;
    setLoading(true);
    setErrorMessage("");

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (!token) {
      setLoading(false);
      setErrorMessage("Please sign in first.");
      return;
    }

    const result = await safeFetchJson("/api/billing/checkout", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!result.ok) {
      setLoading(false);
      setErrorMessage(
        (result.json as any)?.error?.message ||
          (result.json as any)?.error ||
          "Something went wrong."
      );
      return;
    }

    if (result.text) {
      setLoading(false);
      setErrorMessage("Something went wrong.");
      return;
    }

    if (!(result.json as any)?.url) {
      setLoading(false);
      setErrorMessage("Stripe did not return a checkout URL.");
      return;
    }

    window.location.href = String((result.json as any).url);
  }

  async function handleSyncAccess() {
    if (syncLoading) return;
    setSyncLoading(true);
    setErrorMessage("");

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (!token) {
      setSyncLoading(false);
      setErrorMessage("Please sign in first.");
      return;
    }

    const result = await safeFetchJson("/api/billing/sync", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!result.ok || !(result.json as any)?.ok) {
      setSyncLoading(false);
      setErrorMessage(
        (result.json as any)?.error?.message ||
          (result.json as any)?.error ||
          "Something went wrong."
      );
      return;
    }

    if (result.text) {
      setSyncLoading(false);
      setErrorMessage("Something went wrong.");
      return;
    }

    window.location.reload();
  }

  if (!open) return null;

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="Close" onClick={onClose} />
      <div className="sheet">
        <div className="sheet-panel">
          <div className="sheet-grabber" />
          <div className="title-2 text-[22px]">Continue GIFTing stress-free</div>
          <div className="subhead mt-2">
            Pro keeps all your people and gifts in one place so you never have to juggle limits.
          </div>
          <div className="subhead mt-2">
            Add more people, track more gifts, and finish every season with confidence.
          </div>
          <div className="footnote mt-2">Simple yearly plan. Cancel anytime.</div>

          <button type="button" onClick={handleUpgrade} disabled={loading} className="btn btn-primary mt-5">
            {loading ? "Opening checkout..." : "Go Pro"}
          </button>

          <button type="button" onClick={handleSyncAccess} disabled={syncLoading} className="btn btn-secondary mt-2">
            {syncLoading ? "Syncing access..." : "I already paid — Sync Access"}
          </button>

          <button type="button" onClick={onClose} className="btn btn-plain w-full">
            Not now
          </button>

          {errorMessage && (
            <div className="mt-2.5 text-xs text-rose-700 dark:text-rose-300">
              {errorMessage}
            </div>
          )}
          {errorMessage === "Please sign in first." && (
            <SignInCtaButton className="btn btn-secondary mt-2">Go to sign in</SignInCtaButton>
          )}
        </div>
      </div>
    </>
  );
}
