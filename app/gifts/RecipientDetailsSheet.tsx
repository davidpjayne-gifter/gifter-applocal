"use client";

import type { FormEvent } from "react";
import { useState, useTransition } from "react";

type Props = {
  recipientKey: string;
  listId: string;
  seasonId: string;
  initialGender: string | null;
  initialAgeRange: string | null;
  onSave: (formData: FormData) => Promise<void>;
};

const genderOptions = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

const ageRangeOptions = [
  { value: "13-17", label: "13–17" },
  { value: "18-24", label: "18–24" },
  { value: "25-34", label: "25–34" },
  { value: "35-44", label: "35–44" },
  { value: "45-54", label: "45–54" },
  { value: "55-64", label: "55–64" },
  { value: "65+", label: "65+" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export default function RecipientDetailsSheet({
  recipientKey,
  listId,
  seasonId,
  initialGender,
  initialAgeRange,
  onSave,
}: Props) {
  const [open, setOpen] = useState(false);
  const [gender, setGender] = useState(initialGender ?? "");
  const [ageRange, setAgeRange] = useState(initialAgeRange ?? "");
  const [isPending, startTransition] = useTransition();

  function handleOpen() {
    setGender(initialGender ?? "");
    setAgeRange(initialAgeRange ?? "");
    setOpen(true);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      await onSave(formData);
      setOpen(false);
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={handleOpen}
        className="text-xs font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900"
      >
        Edit details
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="text-xs font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900"
      >
        Edit details
      </button>
      <button type="button" className="sheet-backdrop" aria-label="Close" onClick={() => setOpen(false)} />
      <div className="sheet">
        <div className="sheet-panel">
          <div className="sheet-grabber" />
          <div className="title-2 text-[20px]">Recipient details</div>
          <div className="footnote mt-1">
            Optional (helps with gift ideas later)
          </div>

          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
            <input type="hidden" name="recipientKey" value={recipientKey} />
            <input type="hidden" name="listId" value={listId} />
            <input type="hidden" name="seasonId" value={seasonId} />

            <label className="field">
              <span className="field-label">Gender (optional)</span>
              <select
                name="gender"
                value={gender}
                onChange={(event) => setGender(event.target.value)}
                className="field-control"
              >
                <option value="">Select…</option>
                {genderOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Age range (optional)</span>
              <select
                name="ageRange"
                value={ageRange}
                onChange={(event) => setAgeRange(event.target.value)}
                className="field-control"
              >
                <option value="">Select…</option>
                {ageRangeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="mt-2 flex gap-3">
              <button
                type="submit"
                disabled={isPending}
                className="btn btn-primary"
              >
                {isPending ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="btn btn-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
