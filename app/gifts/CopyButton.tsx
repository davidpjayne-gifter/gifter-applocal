"use client";

import { useState } from "react";
import Toast from "@/app/components/Toast";

export default function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 900);
    } catch {
      setToast("Couldn’t copy. Try again.");
    }
  }

  return (
    <>
      <button
        onClick={copy}
        type="button"
        className="btn btn-tint min-h-8 px-3 py-1 text-sm"
      >
        {copied ? "Copied" : "Copy"}
      </button>

      <Toast message={toast} onClose={() => setToast("")} />
    </>
  );
}
