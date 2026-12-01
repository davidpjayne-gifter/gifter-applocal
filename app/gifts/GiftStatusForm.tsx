"use client";

import * as React from "react";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";

type ShippingStatus = "unknown" | "in_transit" | "arrived";

type Props = {
  giftId: string;
  isWrapped: boolean;
  shippingStatus: ShippingStatus;
  updateGiftStatus: (formData: FormData) => void; // server action
  actions?: React.ReactNode;
  disabled?: boolean;
};

export default function GiftStatusForm({
  giftId,
  isWrapped,
  shippingStatus,
  updateGiftStatus,
  actions,
  disabled = false,
}: Props) {
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [pendingStatus, setPendingStatus] = React.useState<ShippingStatus | null>(null);
  const [saved, setSaved] = React.useState(false);

  React.useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(false), 1600);
    return () => window.clearTimeout(t);
  }, [saved]);

  function handle(nextStatus: ShippingStatus | "wrapped") {
    if (disabled) return;
    // Confirm only when unwrapping
    if (isWrapped && nextStatus !== "wrapped") {
      setPendingStatus(nextStatus as ShippingStatus);
      setConfirmOpen(true);
      return;
    }

    const fd = new FormData();
    fd.set("giftId", giftId);
    fd.set("status", nextStatus);

    updateGiftStatus(fd);
    setSaved(true);
  }

  function handleConfirmUnwrap() {
    if (disabled) {
      setConfirmOpen(false);
      setPendingStatus(null);
      return;
    }
    if (!pendingStatus) {
      setConfirmOpen(false);
      return;
    }

    const fd = new FormData();
    fd.set("giftId", giftId);
    fd.set("status", pendingStatus);

    updateGiftStatus(fd);
    setSaved(true);
    setConfirmOpen(false);
    setPendingStatus(null);
  }

  return (
    <>
      <div className="segment mt-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => handle("unknown")}
          data-active={!isWrapped && shippingStatus === "unknown"}
        >
          Storebought
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => handle("in_transit")}
          data-active={!isWrapped && shippingStatus === "in_transit"}
        >
          In Transit
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => handle("arrived")}
          data-active={!isWrapped && shippingStatus === "arrived"}
        >
          Arrived
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => handle("wrapped")}
          data-active={isWrapped}
        >
          Wrapped
        </button>
      </div>
      {actions ? <div className="mt-2 flex justify-end gap-2">{actions}</div> : null}
      {saved && <div className="mt-2 text-xs font-semibold text-emerald-700">Saved</div>}

      <ConfirmDialog
        open={confirmOpen}
        title="Mark as not wrapped?"
        description="This will remove the wrapped status for this gift."
        confirmText="Mark not wrapped"
        cancelText="Keep wrapped"
        variant="default"
        onCancel={() => {
          setConfirmOpen(false);
          setPendingStatus(null);
        }}
        onConfirm={handleConfirmUnwrap}
      />
    </>
  );
}
