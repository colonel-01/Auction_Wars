import React from "react";
import { type FormEvent } from "react";
import { BookOpen, Gavel, X } from "lucide-react";

export const cr = (amount: number) =>
  "₹" + Number((amount / 100).toFixed(2)) + " Cr";
export const form = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
export function Brand() {
  return (
    <a className="brand" href="#">
      <span>
        <Gavel strokeWidth={2.6} />
      </span>
      Auction <em>Wars</em>
    </a>
  );
}
export function Rules() {
  return (
    <>
      <button
        className="quiet"
        onClick={() => document.querySelector("dialog")?.showModal()}
      >
        <BookOpen /> How to play
      </button>
      <dialog>
        <form method="dialog">
          <button className="float-right" aria-label="Close">
            <X />
          </button>
        </form>
        <h2>How to play</h2>
        <p>
          Host a room or join with its six-character code. Ready up with 5–10
          teams, including any AI rivals.
        </p>
        <p>
          Each team starts with ₹100 Cr. Open at base price or more. Raise by at
          least ₹20 L below ₹5 Cr, then ₹25 L. Each bid keeps at least 10
          seconds on the clock.
        </p>
        <p>
          Build a squad of 11–15 with at least 3 batters, 3 bowlers, 1
          all-rounder and 1 keeper. Save ₹50 L per required slot.
        </p>
        <p>
          Highest eligible score wins: batting 35%, bowling 35%, all-rounders
          20%, balance 10%. Lower spend breaks ties.
        </p>
      </dialog>
    </>
  );
}
