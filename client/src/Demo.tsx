import React, { useState } from "react";
import { Gavel, FastForward, RotateCcw, Sparkles } from "lucide-react";
import { results, squad } from "../../server/src/game-engine";
import { tools, advice, value } from "../../server/src/agents/strategy";
import { openPractice, playLot } from "./practice";
import { Brand, cr, form } from "./shared";
import { Players, Results } from "./Auction";
export function Demo() {
  const [s, set] = useState(() => openPractice());
  const me = s.teams["0"],
    p = s.lots[s.lotIndex],
    current = !!s.current;
  const input = current ? tools(s, "0") : null;
  const limit = input?.get_budget.ceiling ?? 0;
  const previous = s.lots[s.lotIndex - 1];
  const winner =
    previous &&
    Object.values(s.teams).find((t) => t.squad.includes(previous.id));
  function finish() {
    let next = s;
    while (next.current) next = playLot(next);
    set(next);
  }
  return (
    <>
      <header>
        <Brand />
        <a className="ml-auto" href="#">
          Exit practice →
        </a>
      </header>
      <main>
        <div className="row">
          <h2>Practice auction</h2>
          <button onClick={() => set(openPractice())}>
            <RotateCcw /> Reset
          </button>
        </div>
        {!input ? (
          <Results result={results(s)} />
        ) : (
          <>
            <p>
              Play at your own pace against four bots. Set your maximum bid in
              lakhs. Your manager bids up to that limit, never above it.
              Practice won’t affect your history.
            </p>
            {previous && (
              <section role="status" className="panel scout">
                {previous.name}{" "}
                {winner
                  ? "sold to " + winner.name + " for " + cr(previous.soldPrice!)
                  : "went unsold"}
                .
              </section>
            )}
            <div className="cols">
              <section className="panel stack lot">
                <div className="tag">
                  <Gavel />
                  Lot {s.lotIndex + 1} / {s.lots.length}
                </div>
                <progress value={s.lotIndex} max={s.lots.length} />
                <div>
                  <small>
                    {p.role} · Base {cr(p.basePrice)}
                  </small>
                  <h2>{p.name}</h2>
                  <p>
                    Batting {p.batting}　/　Bowling {p.bowling}
                  </p>
                </div>
                <section className="panel scout">
                  <div className="tag">
                    <Sparkles />
                    Scout
                  </div>
                  <p>{advice(input)}</p>
                </section>
                {limit >= p.basePrice ? (
                  <form
                    key={p.id}
                    className="stack"
                    onSubmit={(e) => set(playLot(s, Number(form(e).amount)))}
                  >
                    <label>
                      Maximum bid (lakhs)
                      <input
                        name="amount"
                        required
                        type="number"
                        min={p.basePrice}
                        max={limit}
                        defaultValue={Math.max(
                          p.basePrice,
                          value(input, "Balanced"),
                        )}
                      />
                    </label>
                    <button className="primary">Bid and settle</button>
                  </form>
                ) : (
                  <p>Squad or budget rules prevent a bid on this player.</p>
                )}
                <button onClick={() => set(playLot(s, 0))}>
                  Pass this lot
                </button>
                <button onClick={finish}>
                  <FastForward /> Auto-play to results
                </button>
              </section>
              <aside className="stack">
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
                    .slice(1)
                    .map((t) => (
                      <div key={t.id} className="line">
                        {t.name}
                        <span>{cr(t.purse)}</span>
                      </div>
                    ))}
                </section>
              </aside>
            </div>
          </>
        )}
      </main>
    </>
  );
}
