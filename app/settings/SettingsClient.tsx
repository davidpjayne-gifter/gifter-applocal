"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { supabase } from "@/lib/supabase";
import SignInCtaButton from "@/app/components/SignInCtaButton";
import { openStripePortal } from "@/lib/stripeClient";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import { useToast } from "@/app/components/ui/toast";
import { safeFetchJson } from "@/app/lib/safeFetchJson";

type Profile = {
  id: string;
  email: string | null;
  name: string | null;
  is_pro: boolean | null;
  subscription_status: string | null;
  current_period_end: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
};

type Season = {
  id: string;
  name: string;
  list_id: string;
  is_active: boolean;
  created_at: string | null;
  is_wrapped_up: boolean | null;
  wrapped_up_at: string | null;
  peopleCount: number;
  giftsCount: number;
};

type Props = {
  initialProfile: Profile | null;
  initialPastSeasons: Season[];
  listId: string;
  onReopenSeason: (formData: FormData) => void;
};

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function SettingsClient({
  initialProfile,
  initialPastSeasons,
  listId,
  onReopenSeason,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [profile, setProfile] = useState<Profile | null>(initialProfile);
  const [pastSeasons] = useState<Season[]>(initialPastSeasons);
  const [name, setName] = useState(initialProfile?.name ?? "");
  const [initialLoading, setInitialLoading] = useState(!initialProfile);
  const [checkedSession, setCheckedSession] = useState(Boolean(initialProfile));

  const [accountLoading, setAccountLoading] = useState(false);
  const [billingLoading, setBillingLoading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [accountError, setAccountError] = useState("");
  const [billingError, setBillingError] = useState("");
  const [dangerError, setDangerError] = useState("");

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const isPro = useMemo(() => {
    if (!profile) return false;
    return (
      profile.subscription_status === "active" ||
      profile.subscription_status === "trialing" ||
      profile.subscription_status === "past_due" ||
      profile.is_pro === true
    );
  }, [profile]);

  const planLabel = useMemo(() => {
    if (!profile) return "Free";
    if (isPro) return "Pro";
    if (profile?.subscription_status === "canceled") return "Canceled";
    return "Free";
  }, [isPro, profile]);

  const showManageBilling = isPro;

  useEffect(() => {
    let active = true;

    async function loadInitialData() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const result = await safeFetchJson("/api/settings", {
        headers: session?.access_token
          ? { Authorization: `Bearer ${session.access_token}` }
          : undefined,
      });

      if (!active) return;

      if (!result.ok || !(result.json as any)?.profile) {
        if (process.env.NODE_ENV !== "production") {
          console.warn("[settings] fallback to free tier");
        }
        setCheckedSession(true);
        setInitialLoading(false);
        return;
      }

      if (result.text) {
        if (process.env.NODE_ENV !== "production") {
          console.warn("[settings] non-json response");
        }
        setCheckedSession(true);
        setInitialLoading(false);
        return;
      }

      setProfile((result.json as any).profile);
      setName((result.json as any).profile.name ?? "");
      setCheckedSession(true);
      setInitialLoading(false);
    }

    loadInitialData();

    return () => {
      active = false;
    };
  }, []);

  async function getAccessToken(onError: (message: string) => void) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      onError("Please sign in first.");
      return null;
    }
    return token;
  }

  async function handleSaveName() {
    if (!profile) return;
    setAccountLoading(true);
    setAccountError("");

    const { error } = await supabase
      .from("profiles")
      .update({ name })
      .eq("id", profile.id);

    if (error) {
      setAccountLoading(false);
      setAccountError(error.message || "Unable to save name.");
      return;
    }

    setProfile({ ...profile, name });
    setAccountLoading(false);
  }

  async function handleUpgrade() {
    setBillingLoading(true);
    setBillingError("");

    const token = await getAccessToken(setBillingError);
    if (!token) {
      setBillingLoading(false);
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
        setBillingError(message);
        setBillingLoading(false);
        return;
      }

      if (result.text) {
        toast.error("Something went wrong.");
        setBillingError("Something went wrong.");
        setBillingLoading(false);
        return;
      }

      if ((result.json as any)?.url) {
        window.location.href = String((result.json as any).url);
        return;
      }

      toast.error("Stripe did not return a checkout URL.");
      setBillingError("Stripe did not return a checkout URL.");
      setBillingLoading(false);
    } catch (err: any) {
      const message = err?.message || "Unable to start checkout.";
      toast.error(message);
      setBillingError(message);
      setBillingLoading(false);
    }
  }

  async function handleManageBilling() {
    setPortalLoading(true);
    setBillingError("");

    const token = await getAccessToken(setBillingError);
    if (!token) {
      setPortalLoading(false);
      return;
    }

    try {
      await openStripePortal(token);
    } catch (err: any) {
      setBillingError(err?.message || "Unable to open billing portal.");
      setPortalLoading(false);
    }
  }

  async function handleSignOut() {
    setDangerError("");
    await supabase.auth.signOut();
    const result = await safeFetchJson("/api/auth/session", { method: "DELETE" });
    if (!result.ok) {
      const message =
        (result.json as any)?.error?.message ||
        (result.json as any)?.error ||
        "Something went wrong.";
      toast.error(message);
    } else if (result.text) {
      toast.error("Something went wrong.");
    }
    router.push("/");
    router.refresh();
  }

  async function handleDeleteAccount() {
    setDeleteLoading(true);
    setDangerError("");

    const token = await getAccessToken(setDangerError);
    if (!token) {
      setDeleteLoading(false);
      return;
    }

    const result = await safeFetchJson("/api/account/delete", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!result.ok) {
      const message =
        (result.json as any)?.error?.message ||
        (result.json as any)?.error ||
        "Something went wrong.";
      toast.error(message);
      setDangerError(message);
      setDeleteLoading(false);
      return;
    }

    if (result.text) {
      toast.error("Something went wrong.");
      setDangerError("Something went wrong.");
      setDeleteLoading(false);
      return;
    }

    await supabase.auth.signOut();
    const signOutResult = await safeFetchJson("/api/auth/session", { method: "DELETE" });
    if (!signOutResult.ok) {
      const message =
        (signOutResult.json as any)?.error?.message ||
        (signOutResult.json as any)?.error ||
        "Something went wrong.";
      toast.error(message);
    } else if (signOutResult.text) {
      toast.error("Something went wrong.");
    }
    router.push("/");
    router.refresh();
  }

  if (initialLoading) {
    return (
      <div className="app-screen">
        <h1 className="large-title pt-3">Settings</h1>
        <div className="group mt-6 p-4">
          <div className="skeleton h-4 w-40" />
          <div className="skeleton mt-3 h-4 w-full" />
          <div className="skeleton mt-3 h-11 w-full" />
        </div>
      </div>
    );
  }

  if (!profile && checkedSession) {
    return (
      <div className="app-screen">
        <h1 className="large-title pt-3">Settings</h1>
        <div className="group empty mt-6">
          <p className="subhead">Please sign in to view your settings.</p>
          <SignInCtaButton className="btn btn-primary mt-5">Go to sign in</SignInCtaButton>
        </div>
      </div>
    );
  }

  return (
    <div className="app-screen">
      <h1 className="large-title pt-3">Settings</h1>
      <p className="subhead mt-1">Manage your account and billing.</p>

      <div className="mt-8 grid gap-6">
        {showManageBilling && (
          <section className="group p-5">
            <div className="text-lg font-bold text-slate-900 dark:text-slate-50">
              🎉 You’re Pro!
            </div>
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
              Enjoy stress-free GIFTing with all features unlocked.
            </p>

            <div className="mt-4 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <span>💎</span>
              <span>Pro Member</span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active subscription
              </span>
            </div>

            <div className="mt-4 grid gap-2 text-sm text-slate-700 dark:text-slate-300">
              <div>🎁 Unlimited gifts</div>
              <div>📦 Tracking & gift details</div>
              <div>📊 Full season insights</div>
            </div>
          </section>
        )}

        <section className="group p-5">
          <div className="flex items-center justify-between">
            <h2 className="headline">Account</h2>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="field-label">
              Email
              <input
                id="settings-email"
                name="email"
                value={profile?.email ?? ""}
                readOnly
                autoComplete="email"
                className="field-control"
              />
            </label>

            <label className="field-label">
              Name
              <input
                id="settings-name"
                name="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                className="field-control"
                placeholder="Your name"
              />
            </label>
          </div>

          {accountError && (
            <div className="mt-3 text-sm text-rose-600">{accountError}</div>
          )}

          <button
            type="button"
            onClick={handleSaveName}
            disabled={accountLoading}
            className="btn btn-primary mt-5"
          >
            {accountLoading ? "Saving..." : "Save"}
          </button>
        </section>

        <section className="group p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="headline">Plan & Billing</h2>
            <span className="chip">
              {planLabel}
            </span>
          </div>

          <div className="subhead mt-4">
            Renewal date: <span className="font-semibold">{formatDate(profile?.current_period_end)}</span>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            {!showManageBilling && (
              <button
                type="button"
                onClick={handleUpgrade}
                disabled={billingLoading}
                className="btn btn-primary"
              >
                {billingLoading ? "Opening checkout..." : "Upgrade to Pro"}
              </button>
            )}

            {showManageBilling && (
              <button
                type="button"
                onClick={handleManageBilling}
                disabled={portalLoading}
                className="btn btn-secondary w-auto"
              >
                {portalLoading ? "Opening portal..." : "Manage Billing"}
              </button>
            )}
          </div>

          {billingError && (
            <div className="mt-3 text-sm text-rose-600">{billingError}</div>
          )}

          <div className="mt-4 text-xs text-slate-500">
            Billing powered by Stripe.
          </div>
        </section>

        <section
          id="past-seasons"
          className="group p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="headline">Past Seasons</h2>
            <span className="text-xs font-semibold text-slate-600">
              {pastSeasons.length}
            </span>
          </div>

          <p className="subhead mt-2">View previous seasons.</p>

          <div className="mt-4 divide-y divide-slate-200 dark:divide-zinc-800">
            {pastSeasons.length === 0 && (
              <div className="py-3 text-sm text-slate-500">No past seasons yet.</div>
            )}

            {pastSeasons.map((season) => (
              <div key={season.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="headline">{season.name}</div>
                  <div className="footnote mt-1">
                    Wrapped ✅ • People {season.peopleCount} • Gifts {season.giftsCount}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/gifts?seasonId=${season.id}`}
                    className="btn btn-tint min-h-11 px-4 text-[15px]"
                  >
                    View
                  </Link>
                  <form action={onReopenSeason}>
                    <input type="hidden" name="seasonId" value={season.id} />
                    <input type="hidden" name="listId" value={listId} />
                    <button
                      type="submit"
                      className="btn btn-secondary min-h-11 w-auto px-4 text-[15px]"
                    >
                      Reopen
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="group p-5">
          <h2 className="headline" style={{ color: "var(--danger)" }}>Danger Zone</h2>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleSignOut}
              className="btn btn-secondary w-auto"
            >
              Sign out
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="btn btn-danger w-auto"
            >
              Delete account
            </button>
          </div>

          {dangerError && (
            <div className="mt-3 text-sm text-rose-600">{dangerError}</div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete your account?"
        description="This permanently deletes your profile and access. This action can’t be undone."
        confirmText="Delete account"
        cancelText="Cancel"
        variant="danger"
        loading={deleteLoading}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteAccount}
      />
    </div>
  );
}
