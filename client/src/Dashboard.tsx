import React from "react";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Plus,
  Radio,
  Shield,
  X,
  KeyRound,
} from "lucide-react";
import { api } from "./store";
import { type Room } from "../../server/src/contracts";
import { form } from "./shared";

type HistoryItem = Pick<
  Room,
  "code" | "participants" | "state" | "completedAt" | "result"
>;
export function Dashboard({ page, id }: { page: string; id: string }) {
  const [mode, setMode] = useState("");
  const {
    data = [],
    isPending,
    error,
  } = useQuery({
    queryKey: ["history"],
    queryFn: () => api<HistoryItem[]>("history"),
  });
  const create = useMutation({
    mutationFn: (body: object) =>
      api<{ code: string }>(mode === "Join" ? "rooms/join" : "rooms", body),
    onSuccess: (r) => {
      location.hash = r.code;
    },
  });
  const board = data
    .flatMap(
      (r) =>
        r.result?.ranking
          .filter((t) => t.eligible)
          .map((t) => ({ ...t, code: r.code })) ?? [],
    )
    .sort((a, b) => b.rating - a.rating);
  return (
    <>
      {!page && (
        <section className="hero">
          <div className="tag">
            <Radio /> Private cricket auctions
          </div>
          <h1>
            Your team.
            <br />
            <em>Your call.</em>
          </h1>
          <div className="flex gap-3 flex-wrap">
            <button className="primary" onClick={() => setMode("Create")}>
              <Plus /> Create room
            </button>
            <button onClick={() => setMode("Join")}>
              <KeyRound /> Join room
            </button>
          </div>
        </section>
      )}
      {mode && !page && (
        <form className="panel stack" onSubmit={(e) => create.mutate(form(e))}>
          <div className="row">
            <h2>{mode} room</h2>
            <button
              type="button"
              aria-label="Cancel"
              onClick={() => setMode("")}
            >
              <X />
            </button>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <label className="grow">
              Franchise name
              <input
                autoFocus
                required
                name="teamName"
                minLength={2}
                maxLength={24}
                placeholder="e.g. Mumbai Mavericks"
              />
            </label>
            {mode === "Join" && (
              <label>
                Room code
                <input
                  required
                  name="code"
                  pattern="[A-Za-z0-9]{6}"
                  placeholder="ABC123"
                />
              </label>
            )}
            <button className="primary" disabled={create.isPending}>
              {mode} <ArrowRight />
            </button>
          </div>
        </form>
      )}
      <div className="row">
        <h2>
          {page === "board"
            ? "Leaderboard"
            : page
              ? "Auction history"
              : "My rooms"}
        </h2>
        {!page && (
          <a href="#history">
            View all <ArrowUpRight />
          </a>
        )}
      </div>
      {error ? (
        <p>{error.message}</p>
      ) : isPending ? (
        <p>Loading…</p>
      ) : page === "board" ? (
        <section className="panel">
          <p>Best eligible squads across your completed rooms</p>
          {!board.length && <p>No qualifying results yet.</p>}
          {board.map((t, i) => (
            <a className="line" key={t.code + t.id} href={"#" + t.code}>
              <strong>
                #{i + 1}　{t.name}
              </strong>
              <small>{t.code}</small>
              <em>{t.rating}</em>
            </a>
          ))}
        </section>
      ) : !data.length ? (
        <div className="empty">
          <Shield /> No auctions yet. Create or join a room to get started.
        </div>
      ) : (
        data.slice(0, page ? undefined : 5).map((r) => (
          <a key={r.code} className="panel row" href={"#" + r.code}>
            <span>
              <strong>
                {r.participants.find((p) => p.userId === id)?.teamName}
              </strong>
              <small>
                {r.code} · {r.participants.length} teams{" "}
                {r.completedAt
                  ? " · " + new Date(r.completedAt).toLocaleDateString()
                  : ""}
              </small>
            </span>
            <span className="tag">
              {r.state.status} <ChevronRight />
            </span>
          </a>
        ))
      )}
    </>
  );
}
