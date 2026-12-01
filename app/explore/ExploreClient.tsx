"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import UpgradeSheet from "@/app/components/UpgradeSheet";
import { safeFetchJson } from "@/app/lib/safeFetchJson";

type Item = {
  id: string;
  title: string;
  category: string | null;
  price_bucket: string | null;
  count: number;
  updated_at?: string;
  created_at?: string;
};

function amazonSearchUrl(title: string) {
  return `https://www.amazon.com/s?k=${encodeURIComponent(title)}`;
}

export default function ExploreClient({ items, listId }: { items: Item[]; listId: string | null }) {
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [isPro, setIsPro] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function loadProfile() {
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user?.id;

      if (!userId) {
        if (mounted) {
          setIsPro(false);
          setProfileChecked(true);
        }
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("is_pro,subscription_status")
        .eq("id", userId)
        .maybeSingle();

      if (!mounted) return;
      const pro =
        profile?.subscription_status === "active" ||
        profile?.subscription_status === "trialing" ||
        profile?.subscription_status === "past_due" ||
        Boolean(profile?.is_pro);
      setIsPro(pro);
      setProfileChecked(true);
    }

    loadProfile();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  async function loadActiveSeason() {
    if (!listId) return null;

    const { data, error } = await supabase
      .from("seasons")
      .select("id,list_id")
      .eq("is_active", true)
      .eq("list_id", listId)
      .single();

    if (error || !data?.id || !data?.list_id) return null;
    return { id: String(data.id), list_id: String(data.list_id) };
  }

  async function handleSave(item: Item) {
    if (!profileChecked || savingId) return;

    if (!isPro) {
      setShowUpgrade(true);
      return;
    }

    if (!listId) {
      setToast("Please sign in first.");
      return;
    }

    setSavingId(item.id);

    const season = await loadActiveSeason();
    if (!season) {
      setSavingId(null);
      setToast("No active season yet.");
      return;
    }

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      setSavingId(null);
      setToast("Please sign in first.");
      return;
    }

    const result = await safeFetchJson("/api/gifts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: item.title,
        recipient_name: null,
        list_id: season.list_id,
        season_id: season.id,
      }),
    });

    if (!result.ok || !(result.json as any)?.ok) {
      setSavingId(null);
      if ((result.json as any)?.code === "LIMIT_REACHED") {
        setShowUpgrade(true);
        return;
      }
      if (result.text) {
        setToast("Something went wrong.");
        return;
      }
      setToast((result.json as any)?.message || "Something went wrong.");
      return;
    }

    setSavingId(null);
    setToast("Saved to My GIFTs.");
  }

  return (
    <div className="app-screen">
      <h1 className="large-title pt-3">Explore Gifts</h1>

      <p className="subhead mt-2">
        Trending gifts based on what people are <b>done GIFTing</b>.
      </p>

      {items.length === 0 ? (
        <div className="group empty mt-6">
          <div className="headline">No trending gifts yet</div>
          <div className="subhead mt-1">
            Mark a gift as done GIFTing to start populating Explore.
          </div>
        </div>
      ) : (
        <div className="group mt-6">
          {items.map((it, idx) => (
            <div key={it.id} className="row items-start">
              <div className="min-w-0 flex-1">
                <div className="headline">
                  {idx + 1}. {it.title}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {it.category && <span className="chip">{it.category}</span>}
                  {it.price_bucket && <span className="chip">{it.price_bucket}</span>}
                  <span className="footnote">{it.count} done GIFTing</span>
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleSave(it)}
                    disabled={savingId === it.id}
                    className="btn btn-primary w-auto px-4"
                  >
                    {savingId === it.id ? "Saving..." : "Save"}
                  </button>
                  <a href={amazonSearchUrl(it.title)} target="_blank" rel="noreferrer" className="btn btn-secondary w-auto px-4">
                    View
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {toast && (
        <div className="toast-pill">
          {toast}
        </div>
      )}

      <UpgradeSheet open={showUpgrade} onClose={() => setShowUpgrade(false)} />
    </div>
  );
}
