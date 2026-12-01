"use client";

import { useEffect, useMemo, useRef } from "react";

type Variant = "danger" | "default" | "success";

type Props = {
  open: boolean;
  title: string;
  description?: string;
  confirmText: string;
  cancelText?: string;
  variant?: Variant;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

function confirmButtonClass(variant: Variant) {
  if (variant === "danger") return "btn btn-danger";
  if (variant === "success") return "btn btn-primary";
  return "btn btn-primary";
}

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmText,
  cancelText = "Cancel",
  variant = "danger",
  loading = false,
  onConfirm,
  onCancel,
}: Props) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);

  const focusable = useMemo(() => [confirmRef, cancelRef], []);

  useEffect(() => {
    if (!open) return;
    const timeout = window.setTimeout(() => {
      cancelRef.current?.focus();
    }, 0);

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }

      if (event.key !== "Tab") return;

      const focusables = focusable
        .map((ref) => ref.current)
        .filter((el): el is HTMLButtonElement => Boolean(el));
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onCancel, focusable]);

  if (!open) return null;

  return (
    <>
      <button type="button" onClick={onCancel} className="sheet-backdrop" aria-label="Close dialog" />
      <div className="sheet">
        <div className="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
          <div className="sheet-grabber" />
          <h2 id="confirm-dialog-title" className="title-2 text-[20px]">
            {title}
          </h2>
          {description && <p className="subhead mt-2 whitespace-pre-line">{description}</p>}

          <div className="mt-5 flex flex-col gap-2">
            <button
              ref={confirmRef}
              type="button"
              onClick={onConfirm}
              disabled={loading}
              className={confirmButtonClass(variant)}
            >
              {loading ? "Working..." : confirmText}
            </button>
            <button ref={cancelRef} type="button" onClick={onCancel} disabled={loading} className="btn btn-secondary">
              {cancelText}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
