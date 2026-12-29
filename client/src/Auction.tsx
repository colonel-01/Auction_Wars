import React from "react";
import { useEffect, useState } from "react";
import { Radio, Sparkles, Trophy, Timer } from "lucide-react";
import { send, useLive } from "./store";
import { type Snapshot } from "../../server/src/contracts";
import {
  minimumBid,
  limits,
  squad,
  type Player,
} from "../../server/src/game-engine";
import { cr, form } from "./shared";
import { Metrics } from "./Metrics";

export function Players({ list }: { list: Player[] }) {
  return (
    <>
      {list.map((p) => (
        <div className="line" key={p.id}>
          <small>{p.role}</small>
          <span className="grow">{p.name}</span>
          {cr(p.soldPrice ?? p.basePrice)}
        </div>
      ))}
    </>
  );
}
export function Results({
  result,
}: {
  result: NonNullable<Snapshot["result"]>;
}) {
  const { ranking, unsold, winnerTeamId } = result;
  return (
    <>
      <section className="hero">
        <div className="tag">
          <Trophy /> Auction complete
        </div>
        <h2>
          {winnerTeamId ? ranking[0].name + " win!" : "No qualifying squad"}
        </h2>
        <p>11–15 players · 3 BAT · 3 BOWL · 1 AR · 1 WK required</p>
      </section>
      {ranking.map((t, i) => (
        <details className="panel" key={t.id}>
          <summary>
            #{i + 1}　{t.name}　·　{t.rating} pts{" "}
            {!t.eligible && " · Ineligible"}
            <small>
              {t.players.length} players · {cr(t.spend)} spent · Top buy:{" "}
              {t.players.length
                ? t.players[0].name + " " + cr(t.players[0].soldPrice!)
                : "None"}
            </small>
          </summary>
          <Players list={t.players} />
        </details>
      ))}
      <details className="panel">
        <summary>Unsold ({unsold.length})</summary>
        <Players list={unsold} />
      </details>
    </>
  );
}
export function Live({ r, id }: { r: Snapshot; id: string }) {
  const { state: s } = r,
    c = s.current!,
    p = s.lots[s.lotIndex],
    me = s.teams[id],
    min = minimumBid(s),
    cap = limits(s, me);
  const { scout, offset, commentary, online } = useLive(),
    [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  const seconds = Math.ceil(
      Math.max(0, c.remainingMs ?? c.endsAt - now - offset) / 1000,
    ),
    paused = s.status === "PAUSED";
  function bid(amount: number) {
    send("auction:bid", {
      amount,
      lotIndex: s.lotIndex,
      idempotencyKey: crypto.randomUUID(),
    });
  }
  const reason = !online
    ? "Reconnecting"
    : paused
      ? "Paused"
      : !seconds
        ? "Settling…"
        : c.highTeamId === id
          ? "You’re leading"
          : cap.full
            ? "Squad full"
            : cap.blocked
              ? "Save slots for required roles"
              : min > cap.max
                ? "Not enough available purse"
                : "";
  return (
    <div className="cols">
      <div className="stack">
        <section className="panel stack lot">
          <div className="row">
            <div className="tag">
              <Radio /> Lot {s.lotIndex + 1} / {s.lots.length}
            </div>
            <b className="tag">
              <Timer />
              {paused ? "Paused · " : ""}
              {seconds}s
            </b>
          </div>
          <progress max="15" value={seconds} />
          <div>
            <small>
              {p.role} · Base {cr(p.basePrice)}
            </small>
            <h2>{p.name}</h2>
            <p>
              Batting {p.batting}　/　Bowling {p.bowling}
            </p>
          </div>
          <div className="row">
            <div>
              <small>{c.highBid ? "Highest bid" : "Opening price"}</small>
              <h3>{cr(c.highBid || min)}</h3>
            </div>
            <b>{c.highTeamId ? s.teams[c.highTeamId].name : "No bids yet"}</b>
          </div>
          <div className="flex gap-2 flex-wrap">
            <button
              className="primary grow"
              disabled={!!reason}
              onClick={() => bid(min)}
            >
              {reason || "Bid " + cr(min)}
            </button>
            {[50, 100].map((n) => (
              <button
                key={n}
                disabled={!!reason || min + n > cap.max}
                onClick={() => bid(min + n)}
              >
                {cr(min + n)}
              </button>
            ))}
          </div>
          <form
            className="row"
            key={p.id}
            onSubmit={(e) => {
              const data = form(e);
              bid(Number(data.amount));
            }}
          >
            <input
              aria-label="Custom amount in lakhs"
              type="number"
              name="amount"
              placeholder="Amount in lakhs"
              required
              min={min}
              max={cap.max}
            />
            <button disabled={!!reason}>Place bid</button>
          </form>
          {r.hostId === id && (
            <button
              onClick={() => send(paused ? "auction:resume" : "auction:pause")}
            >
              {paused ? "Resume" : "Pause"} auction
            </button>
          )}
        </section>
        <section className="panel">
          <h3>Bid activity</h3>
          {[...r.bids]
            .reverse()
            .slice(0, 10)
            .map((b) => (
              <div key={b.seq} className="line">
                <small>#{b.lotIndex + 1}</small>
                <span className="grow">{s.teams[b.teamId].name}</span>
                {cr(b.amount)}
              </div>
            ))}
        </section>
      </div>
      <aside className="stack">
        <section className="panel scout">
          <div className="tag">
            <Sparkles /> Scout
          </div>
          <p>{scout || "Reviewing squad…"}</p>
        </section>
        <section className="panel">
          <h3>{me.name}</h3>
          <p>
            {cr(me.purse)} left · {me.squad.length} / 15 players
          </p>
          <Players list={squad(s, me)} />
        </section>
        <section className="panel">
          <h3>Rival purses</h3>
          {Object.values(s.teams)
            .filter((t) => t.id !== id)
            .map((t) => (
              <details key={t.id}>
                <summary className="py-2">
                  {t.name} · {cr(t.purse)} ({t.squad.length})
                </summary>
                <Players list={squad(s, t)} />
              </details>
            ))}
        </section>
        <section className="panel">
          <h3>Commentary</h3>
          {commentary.length ? (
            commentary.map((m, i) => <p key={i}>{m}</p>)
          ) : (
            <p>Waiting for the action…</p>
          )}
        </section>
        <Metrics code={r.code} live />
      </aside>
    </div>
  );
}
