"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "@/lib/supabase";
import GiftStatusForm from "./GiftStatusForm";
import CopyButton from "./CopyButton";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import { useToast } from "@/app/components/ui/toast";
import { safeFetchJson } from "@/app/lib/safeFetchJson";

type ShippingStatus = "unknown" | "in_transit" | "arrived";

type Gift = {
  id: string;
  title: string;
  tracking_number: string | null;
  cost: number | null;
  shipping_status: ShippingStatus | null;
  wrapped: boolean | null;
};

type Props = {
  gift: Gift;
  updateGiftStatus: (formData: FormData) => void;
  isSeasonWrapped?: boolean;
};

function statusLabel(status: ShippingStatus) {
  if (status === "in_transit") return "In Transit";
  if (status === "arrived") return "Arrived";
  return "Storebought";
}

export default function GiftRow({ gift, updateGiftStatus, isSeasonWrapped = false }: Props) {
  const { toast } = useToast();
  const [removed, setRemoved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(gift.title);
  const [editCost, setEditCost] = useState(gift.cost === null ? "" : String(gift.cost));
  const [editTracking, setEditTracking] = useState(gift.tracking_number ?? "");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [localGift, setLocalGift] = useState(gift);
  const deleteTimerRef = useRef<number | null>(null);

  const undoBar =
    undoOpen && typeof document !== "undefined"
      ? createPortal(
          <div className="toast-pill flex max-w-md items-center justify-between gap-3">
            <div className="flex items-center justify-between gap-3">
              <span>Gift deleted</span>
              <button
                type="button"
                onClick={() => {
                  if (deleteTimerRef.current) {
                    window.clearTimeout(deleteTimerRef.current);
                    deleteTimerRef.current = null;
                  }
                  setRemoved(false);
                  setDeleting(false);
                  setUndoOpen(false);
                }}
                className="btn btn-tint min-h-0 px-3 py-1 text-sm"
              >
                Undo
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  useEffect(() => {
    setLocalGift(gift);
  }, [gift.id, gift.title, gift.cost, gift.tracking_number, gift.shipping_status, gift.wrapped]);

  useEffect(() => {
    function onEdit(event: Event) {
      const custom = event as CustomEvent<{ id: string }>;
      if (custom.detail?.id !== gift.id) {
        setIsEditing(false);
        setSaveError("");
      }
    }

    window.addEventListener("gifter-edit-gift", onEdit as EventListener);
    return () => {
      window.removeEventListener("gifter-edit-gift", onEdit as EventListener);
    };
  }, [gift.id]);

  async function finalizeDelete() {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        toast.error("Please sign in first.");
        setRemoved(false);
        return;
      }

      const result = await safeFetchJson(`/api/gifts/${gift.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!result.ok || result.text) {
        const message =
          (result.json as any)?.error?.message ||
          (result.json as any)?.error ||
          "Could not delete gift. Please try again.";
        toast.error(typeof message === "string" ? message : "Could not delete gift. Please try again.");
        setRemoved(false);
      }
    } catch (err: any) {
      console.error("Failed to delete gift:", err);
      toast.error(err?.message || "Could not delete gift. Please try again.");
      setRemoved(false);
    } finally {
      setDeleting(false);
      setUndoOpen(false);
    }
  }

  function startDelete() {
    if (deleting) return;
    setDeleting(true);
    setRemoved(true);
    setUndoOpen(true);

    deleteTimerRef.current = window.setTimeout(() => {
      void finalizeDelete();
      deleteTimerRef.current = null;
    }, 5000);
  }

  function handleDelete() {
    if (deleting) return;
    if (isSeasonWrapped) return;
    setConfirmDeleteOpen(true);
  }

  async function handleSave() {
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setSaveError("Title is required.");
      return;
    }

    const rawCost = editCost.trim().replace(/[$,]/g, "");
    if (!rawCost) {
      setSaveError("Cost is required.");
      return;
    }
    const parsed = Number(rawCost);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setSaveError("Please enter a valid cost.");
      return;
    }
    const costValue = parsed;

    setSaving(true);
    setSaveError("");

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      toast.error("Please sign in first.");
      setSaving(false);
      return;
    }

    try {
      const result = await safeFetchJson(`/api/gifts/${gift.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: trimmedTitle,
          cost: costValue,
          tracking: editTracking.trim() ? editTracking.trim() : null,
        }),
      });

      if (!result.ok) {
        const message =
          (result.json as any)?.error?.message ||
          (result.json as any)?.error ||
          "Something went wrong.";
        toast.error(message);
        return;
      }

      if (result.text) {
        toast.error("Something went wrong.");
        return;
      }

      if (!(result.json as any)?.gift) {
        const message =
          (result.json as any)?.error?.message ||
          (result.json as any)?.error ||
          "Unable to update gift.";
        throw new Error(message);
      }

      setLocalGift((prev) => ({ ...prev, ...(result.json as any).gift }));
      toast.success("Gift updated.");
      setIsEditing(false);
    } catch (err: any) {
      toast.error(err?.message || "Could not update gift.");
    } finally {
      setSaving(false);
    }
  }

  function handleEditClick() {
    if (isSeasonWrapped) return;
    window.dispatchEvent(new CustomEvent("gifter-edit-gift", { detail: { id: gift.id } }));
    setEditTitle(localGift.title);
    setEditCost(localGift.cost === null ? "" : String(localGift.cost));
    setEditTracking(localGift.tracking_number ?? "");
    setSaveError("");
    setIsEditing(true);
  }

  const shipping = gift.shipping_status ?? "unknown";
  const isWrapped = gift.wrapped === true;
  const deleteTitle = localGift.title.trim();
  const deleteMessage = deleteTitle
    ? `Are you sure you want to delete “${deleteTitle}”?`
    : "Are you sure you want to delete this gift?";

  if (removed) {
    return <>{undoBar}</>;
  }

  return (
    <>
      <li className="py-3" style={{ boxShadow: "inset 0 0.5px 0 var(--separator)" }}>
      <div>
        {!isEditing ? (
          <div className="headline">
            {localGift.title}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-slate-600">Title</label>
            <input
              id={`gift-${gift.id}-title`}
              name="title"
              value={editTitle}
              onChange={(event) => setEditTitle(event.target.value)}
              disabled={saving}
              className="field-control"
              placeholder="Gift title"
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-600">Cost</label>
                <input
                  id={`gift-${gift.id}-cost`}
                  name="cost"
                  value={editCost}
                  onChange={(event) => setEditCost(event.target.value)}
                  disabled={saving}
                  inputMode="decimal"
                  className="field-control"
                  placeholder="e.g. 24.99"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Tracking</label>
                <input
                  id={`gift-${gift.id}-tracking`}
                  name="tracking"
                  value={editTracking}
                  onChange={(event) => setEditTracking(event.target.value)}
                  disabled={saving}
                  className="field-control"
                  placeholder="Tracking number"
                />
              </div>
            </div>

            {saveError && <div className="text-xs font-semibold text-rose-600">{saveError}</div>}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="btn btn-primary w-auto"
              >
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setSaveError("");
                }}
                disabled={saving}
                className="btn btn-secondary w-auto"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!isEditing && (
          <GiftStatusForm
            giftId={gift.id}
            isWrapped={isWrapped}
            shippingStatus={shipping}
            updateGiftStatus={updateGiftStatus}
            disabled={isSeasonWrapped}
            actions={
              <>
                <button
                  type="button"
                  onClick={handleEditClick}
                  disabled={isSeasonWrapped}
                  className="btn btn-tint min-h-8 px-3 py-1 text-sm disabled:opacity-60"
                  title={isSeasonWrapped ? "Reopen season to edit." : "Edit gift"}
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting || isSeasonWrapped}
                  className="btn btn-danger-text min-h-8 px-3 py-1 text-sm disabled:opacity-60"
                  title={isSeasonWrapped ? "Reopen season to edit." : "Delete gift"}
                >
                  {deleting ? "Deleting..." : "Delete"}
                </button>
              </>
            }
          />
        )}

        {!isEditing && (
          <div className="footnote mt-2">
            {isWrapped ? "Wrapped" : statusLabel(shipping)}
            {typeof localGift.cost === "number" ? ` · $${localGift.cost}` : ""}
          </div>
        )}

        {!isEditing && localGift.tracking_number && (
          <div className="footnote mt-2 flex items-center gap-2">
            <span className="truncate">{localGift.tracking_number}</span>
            <CopyButton text={localGift.tracking_number} />
          </div>
        )}

        
      </div>
        {undoBar}
      </li>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete this gift?"
        description={deleteMessage}
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          startDelete();
        }}
      />
    </>
  );
}
