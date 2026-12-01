"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  listId: string;
  seasonId: string;
  isWrapped: boolean;
  onWrap: (formData: FormData) => void;
  onReopen: (formData: FormData) => void;
};

export default function WrapUpSeasonSheet({ listId, seasonId, isWrapped, onWrap, onReopen }: Props) {
  const [open, setOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const actionRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!open || !sheetRef.current) return;
    const node = sheetRef.current;
    const raf = window.requestAnimationFrame(() => {
      node.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  const title = isWrapped ? "Reopen this season?" : "Wrap up this season?";
  const body = isWrapped
    ? "This will let you keep adding and updating gifts in this season."
    : "This marks the season as complete. You can still view it, and you can reopen it later.";
  const confirmLabel = isWrapped ? "Reopen Season" : "Wrap Up Season";
  const cancelLabel = isWrapped ? "Keep Wrapped" : "Leave Open";

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {isWrapped && <span className="chip chip-success">Season wrapped</span>}
        <button type="button" onClick={() => setOpen(true)} className="btn btn-secondary">
          {isWrapped ? "Reopen Season" : "Wrap Up Season"}
        </button>
      </div>

      {open && <button type="button" className="sheet-backdrop" aria-label="Close" onClick={() => setOpen(false)} />}

      <div
        className="sheet"
        style={{
          transform: open ? "translateY(0)" : "translateY(110%)",
          transition: "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <div ref={sheetRef} className="sheet-panel">
          <div className="sheet-grabber" />
          <div className="title-2 text-[20px]">{title}</div>
          <div className="subhead mt-2">{body}</div>

          <form
            ref={actionRef}
            action={isWrapped ? onReopen : onWrap}
            className="m-0"
          >
            <input type="hidden" name="seasonId" value={seasonId} />
            <input type="hidden" name="listId" value={listId} />
            <button type="submit" style={{ display: "none" }} />
          </form>

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                actionRef.current?.requestSubmit();
                setOpen(false);
              }}
              className="btn btn-primary"
            >
              {confirmLabel}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="btn btn-secondary">
              {cancelLabel}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
