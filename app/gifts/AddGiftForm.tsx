"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { safeFetchJson } from "@/app/lib/safeFetchJson";
import UpgradeSheet from "@/app/components/UpgradeSheet";
import Toast from "@/app/components/Toast";
import SignInCtaButton from "@/app/components/SignInCtaButton";

type Props = {
  listId: string;
  seasonId: string;
  recipientName?: string | null;
  isPro: boolean;
  giftsUsed: number;
  recipientsUsed: number;
  freeGiftLimit: number;
  freeRecipientLimit: number;
  existingRecipientKeys: string[];
  onAdded?: () => void;
  triggerVariant?: "floating" | "inline";
};

function moneyToNumber(input: string) {
  const cleaned = input.replace(/[^0-9.]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isNaN(n) ? null : n;
}

function normalizeRecipientKey(name: string) {
  return name.trim().toLowerCase();
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs = 15000
) {
  const controller = new AbortController();
  const id = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const result = await Promise.race([
      safeFetchJson(input, { ...init, signal: controller.signal }),
      (async () => {
        await sleep(timeoutMs);
        throw new Error("timeout");
      })(),
    ]);

    return result;
  } catch (err: any) {
    if (err?.name === "AbortError") throw new Error("timeout");
    if (err?.message === "timeout") throw err;
    throw err;
  } finally {
    window.clearTimeout(id);
  }
}

export default function AddGiftForm({
  listId,
  seasonId,
  recipientName = null,
  isPro,
  giftsUsed,
  recipientsUsed,
  freeGiftLimit,
  freeRecipientLimit,
  existingRecipientKeys,
  onAdded,
  triggerVariant = "floating",
}: Props) {
  const [open, setOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const [title, setTitle] = useState("");
  const [recipient, setRecipient] = useState(recipientName ?? "");
  const [cost, setCost] = useState("");
  const [tracking, setTracking] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [costError, setCostError] = useState("");
  const [lastRequestId, setLastRequestId] = useState<string | null>(null);

  // iOS toast
  const [toast, setToast] = useState<string | null>(null);

  // Upgrade sheet
  const [showUpgrade, setShowUpgrade] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    if (!recipient) {
      setRecipient(recipientName ?? "");
    }
    if (!sheetRef.current) return;
    const node = sheetRef.current;
    const raf = window.requestAnimationFrame(() => {
      node.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, recipientName]);

  useEffect(() => {
    if (!open || !submitting) return;
    const t = window.setTimeout(() => {
      setSubmitting(false);
      setSubmitError("That took too long. Please try again.");
    }, 16000);
    return () => window.clearTimeout(t);
  }, [open, submitting]);

  function handleClose() {
    setSubmitting(false);
    setSubmitError("");
    setCostError("");
    setOpen(false);
  }

  const parsedCost = useMemo(() => {
    const raw = cost.trim().replace(/[^0-9.]/g, "");
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : NaN;
  }, [cost]);

  const costIsValid = useMemo(() => {
    return typeof parsedCost === "number" && Number.isFinite(parsedCost) && parsedCost >= 0;
  }, [parsedCost]);

  const recipientKey = normalizeRecipientKey(recipient);
  const willAddNewRecipient =
    recipientKey.length > 0 &&
    recipientKey !== "unassigned" &&
    !existingRecipientKeys.includes(recipientKey);

  const hitsGiftLimit = !isPro && giftsUsed >= freeGiftLimit;
  const hitsRecipientLimit = !isPro && willAddNewRecipient && recipientsUsed >= freeRecipientLimit;

  const canSubmit = useMemo(
    () =>
      title.trim().length > 0 &&
      recipient.trim().length > 0 &&
      costIsValid &&
      !submitting &&
      !(hitsGiftLimit || hitsRecipientLimit),
    [title, recipient, costIsValid, submitting, hitsGiftLimit, hitsRecipientLimit]
  );

  async function handleSubmit() {
    if (submitting || !canSubmit) return;

    setSubmitError("");
    setCostError("");

    const costRaw = cost.trim().replace(/[^0-9.]/g, "");
    const costNumber = Number(costRaw);
    if (!costRaw) {
      setCostError("Cost is required.");
      return;
    }
    if (!Number.isFinite(costNumber) || costNumber < 0) {
      setCostError("Enter a valid cost.");
      return;
    }

    const requestId = crypto.randomUUID();
    setLastRequestId(requestId);
    setSubmitting(true);

    try {
      if (!isPro && (hitsGiftLimit || hitsRecipientLimit)) {
        setShowUpgrade(true);
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;

      if (!token) {
        setSubmitError("Please sign in first.");
        return;
      }

      const payload = {
        requestId,
        title: title.trim(),
        recipient_name: recipient.trim(),
        recipient_key: recipient.trim().toLowerCase(),
        cost: costNumber,
        list_id: listId,
        season_id: seasonId,
        listId,
        seasonId,
        tracking: tracking.trim() ? tracking.trim() : null,
      };

      console.log("[AddGift] request", requestId, {
        recipient: payload.recipient_name,
        title: payload.title,
        cost: payload.cost,
        listId: payload.list_id,
        seasonId: payload.season_id,
      });

      const result = await fetchJsonWithTimeout(
        "/api/gifts",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-request-id": requestId,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        },
        15000
      );

      if (!result.ok || !(result.json as any)?.ok) {
        if ((result.json as any)?.code === "LIMIT_REACHED") {
          setShowUpgrade(true);
          return;
        }
        if (result.text) {
          setSubmitError("Something went wrong. Please try again.");
          return;
        }
        const serverMessage =
          (result.json as any)?.error?.message ||
          (result.json as any)?.error ||
          (result.json as any)?.message ||
          "Couldn’t add gift.";
        const serverId = (result.json as any)?.requestId || requestId;
        setSubmitError(`${serverMessage} (ID: ${serverId})`);
        return;
      }

      setTitle("");
      setRecipient("");
      setCost("");
      setTracking("");
      setOpen(false);
      setLastRequestId(null);

      setToast("Added 🎁");

      setTimeout(() => {
        if (onAdded) {
          onAdded();
          return;
        }
        router.refresh();
      }, 300);
    } catch (err) {
      if (err instanceof Error && err.message === "timeout") {
        setSubmitError(`That took too long. Please try again. (ID: ${requestId})`);
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Couldn’t add gift. Please try again.";
      setSubmitError(`${message} (ID: ${requestId})`);
    } finally {
      setSubmitting(false);
    }
  }

  const showUpgradeCta =
    !isPro && (hitsGiftLimit || hitsRecipientLimit || submitError.includes("Free includes"));
  const needsSignIn = submitError === "Please sign in first.";

  return (
    <>
      {triggerVariant === "floating" ? (
        <button onClick={() => setOpen(true)} className="fab" aria-label="Add gift">
          +
        </button>
      ) : (
        <button onClick={() => setOpen(true)} className="btn btn-tint">
          Add Gift
        </button>
      )}

      {/* Toast */}
      <Toast message={toast ?? ""} onClose={() => setToast(null)} variant="success" />

      {/* Backdrop */}
      {open && <button type="button" className="sheet-backdrop" aria-label="Close" onClick={handleClose} />}

      <div
        className="sheet"
        style={{
          transform: open ? "translateY(0)" : "translateY(110%)",
          transition: "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <div ref={sheetRef} className="sheet-panel">
          <div className="sheet-grabber" />
          <div className="flex items-center justify-between">
            <div className="title-2 text-[20px]">Add a gift</div>
            <button onClick={handleClose} className="btn btn-plain" type="button">
              Close
            </button>
          </div>

          <div className="mt-3 flex flex-col gap-3">
            <label className="field">
              <span className="field-label">Person</span>
              <input
                id="add-gift-recipient"
                name="recipient"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="e.g., Emma"
                className="field-control"
              />
            </label>

            <label className="field">
              <span className="field-label">Gift</span>
              <input
                id="add-gift-title"
                name="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., AirPods case"
                className="field-control"
              />
            </label>

            <label className="field">
              <span className="field-label">Cost</span>
              <input
                id="add-gift-cost"
                name="cost"
                value={cost}
                onChange={(e) => {
                  setCost(e.target.value);
                  setCostError("");
                }}
                autoFocus
                placeholder="$25"
                inputMode="decimal"
                pattern="[0-9]*"
                required
                className="field-control"
              />
              <p className="footnote">Required</p>
              {costError && (
                <span className="text-xs font-semibold text-rose-600">{costError}</span>
              )}
            </label>

            <label className="field">
              <span className="field-label">Tracking (optional)</span>
              <input
                id="add-gift-tracking"
                name="tracking"
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                placeholder="Tracking number"
                inputMode="text"
                autoCapitalize="off"
                autoCorrect="off"
                className="field-control"
              />
            </label>

            <button onClick={handleSubmit} disabled={!canSubmit} className="btn btn-primary mt-1">
              {submitting ? "Adding…" : "Add gift"}
            </button>

            <button type="button" onClick={handleClose} className="btn btn-secondary">
              Cancel
            </button>

            {submitError && (
              <div className="mt-2 flex flex-col gap-2">
                <p className="text-sm text-rose-700">{submitError}</p>
                {lastRequestId && (
                  <button
                    type="button"
                    onClick={async () => {
                      const debugInfo = [
                        `requestId=${lastRequestId}`,
                        `recipient=${recipient.trim()}`,
                        `title=${title.trim()}`,
                        `cost=${cost.trim()}`,
                        `timestamp=${new Date().toISOString()}`,
                      ].join("\n");
                      try {
                        await navigator.clipboard.writeText(debugInfo);
                        setToast("Debug info copied");
                      } catch {
                        setToast("Unable to copy debug info");
                      }
                    }}
                    className="text-left text-xs font-semibold text-slate-600 underline underline-offset-2"
                  >
                    Copy debug info
                  </button>
                )}
                {!submitting && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleSubmit}
                      className="flex-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800"
                    >
                      Try again
                    </button>
                    <button
                      type="button"
                      onClick={handleClose}
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                    >
                      Close
                    </button>
                  </div>
                )}
              </div>
            )}
            {needsSignIn && (
              <SignInCtaButton className="btn btn-secondary">Go to sign in</SignInCtaButton>
            )}

            {isPro ? (
              <div className="mt-1 text-center">
              <div className="flex items-center justify-center gap-1 text-sm font-semibold text-green-600 dark:text-emerald-300">
                <span>You’re GIFTing stress-free 🎉</span>
                <span>✅</span>
              </div>
              <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Unlimited people and gifts for every season.
              </div>
            </div>
          ) : (
            <p className="mt-1 text-center text-sm text-slate-600 dark:text-slate-300">
              Free includes up to <span className="font-semibold">2 people</span> and{" "}
              <span className="font-semibold">6 gifts</span> per season.
            </p>
          )}

            {showUpgradeCta && (
              <button type="button" onClick={() => router.push("/pricing")} className="btn btn-primary">
                Go Pro
              </button>
            )}
          </div>
        </div>
      </div>

      <UpgradeSheet open={showUpgrade} onClose={() => setShowUpgrade(false)} />
    </>
  );
}
