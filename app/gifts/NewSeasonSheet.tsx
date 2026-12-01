"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { safeFetchJson } from "@/app/lib/safeFetchJson";

const PRESETS = [
  { label: "Christmas", example: `Christmas ${new Date().getFullYear()}` },
  { label: "Birthdays", example: `Birthdays ${new Date().getFullYear()}` },
  { label: "Valentine’s", example: `Valentine’s ${new Date().getFullYear()}` },
  { label: "Vacation", example: `Vacation ${new Date().getFullYear()}` },
];

export default function NewSeasonSheet({ listId }: { listId: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [goalDate, setGoalDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!open || !sheetRef.current) return;
    const node = sheetRef.current;
    const raf = window.requestAnimationFrame(() => {
      node.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  const canSubmit = useMemo(() => name.trim().length > 0 && !submitting, [name, submitting]);

  async function startSeason() {
    if (!canSubmit) return;
    setSubmitting(true);

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (!token) {
      setSubmitting(false);
      setToast("Please sign in first.");
      return;
    }

    const result = await safeFetchJson("/api/seasons/new", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        listId,
        name,
        goalDate: goalDate.trim() === "" ? null : goalDate.trim(),
      }),
    });

    setSubmitting(false);

    if (!result.ok) {
      const message =
        (result.json as any)?.error?.message ||
        (result.json as any)?.error ||
        "Something went wrong.";
      setToast(message);
      return;
    }

    if (result.text) {
      setToast("Something went wrong.");
      return;
    }

    setToast("Season started ✅");
    setOpen(false);
    setName("");
    setGoalDate("");

    // Refresh server page after animation
    setTimeout(() => window.location.reload(), 350);
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-secondary" type="button">
        Start new season
      </button>

      {/* Toast */}
      {toast && (
        <div
          style={{
            position: "fixed",
            left: "50%",
            bottom: 90,
            transform: "translateX(-50%)",
            padding: "10px 14px",
            borderRadius: 999,
            background: "rgba(15,23,42,0.95)",
            color: "white",
            fontWeight: 800,
            fontSize: 13,
            boxShadow: "0 10px 30px rgba(0,0,0,0.18)",
            zIndex: 60,
          }}
        >
          {toast}
        </div>
      )}

      {/* Backdrop */}
      {open && (
        <button
          type="button"
          className="sheet-backdrop"
          aria-label="Close"
          onClick={() => (submitting ? null : setOpen(false))}
        />
      )}

      <div
        className="sheet"
        style={{
          transform: open ? "translateY(0)" : "translateY(110%)",
          transition: "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <div className="sheet-panel" ref={sheetRef}>
          <div className="sheet-grabber" />
          <div className="flex items-center justify-between">
            <div className="title-2 text-[20px]">Start a new season</div>
            <button onClick={() => setOpen(false)} disabled={submitting} className="btn btn-plain" type="button">
              Close
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button key={p.label} onClick={() => setName(p.example)} type="button" className="chip min-h-11 px-4">
                {p.label}
              </button>
            ))}
          </div>

          <div className="field mt-4">
            <label className="field-label" htmlFor="new-season-goal-date">
              Goal date
            </label>
            <p className="footnote px-1">When do you want to be all wrapped up? You can change this anytime.</p>
            <input
              type="date"
              id="new-season-goal-date"
              name="goalDate"
              value={goalDate}
              onChange={(e) => setGoalDate(e.target.value)}
              className="field-control"
            />
          </div>

          <div className="field mt-3">
            <label className="field-label" htmlFor="new-season-name">
              Season name
            </label>
            <input
              id="new-season-name"
              name="seasonName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Mom’s Birthday, Valentine’s, Christmas 2026"
              className="field-control"
            />
          </div>

          <button onClick={startSeason} disabled={!canSubmit} className="btn btn-primary mt-4" type="button">
            {submitting ? "Starting…" : "Start season"}
          </button>

          <p className="footnote mt-3 text-center">This will archive your current season and start a fresh one.</p>
        </div>
      </div>
    </>
  );
}
