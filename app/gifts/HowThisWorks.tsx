"use client";

import { useState } from "react";

export default function HowThisWorks() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-plain min-h-11 px-0 text-[15px]"
      >
        How this works
      </button>

      {open && (
        <>
          <button type="button" onClick={() => setOpen(false)} className="sheet-backdrop" aria-label="Close help" />
          <div className="sheet">
            <div className="sheet-panel">
            <div className="sheet-grabber" />
            <div className="title-2 text-[20px]">How it works</div>
            <div className="subhead mt-3 space-y-3">
              <p className="headline">
                🗓️ Start a season, set a budget, and even set a goal date to wrap your season up.
              </p>
              <p>
                Create a season and set a budget so you can see how much you plan to spend overall
                - and how much is left as you go.
              </p>
              <p className="headline">Add people and gifts</p>
              <p>
                Add the people you’re buying for, then add gifts under each person.
                For every gift, you can track 🎁 what it is, 💵 the cost, and 📦 an optional tracking number.
              </p>
              <p className="headline">See everything at a glance</p>
              <p>GIFTer keeps things organized so you can quickly see:</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>👥 How many people you’re buying for</li>
                <li>💰 How much you’ve spent total</li>
                <li>🎯 How much you’ve spent on each person</li>
              </ul>
              <p className="headline">Track progress</p>
              <p>
                As gifts are wrapped or arrive, update their status so you always know what’s left to do
                - and when you’re done GIFTing.
              </p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="btn btn-primary mt-5">
              Got it
            </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
