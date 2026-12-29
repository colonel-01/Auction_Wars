import React from "react";
import { useState } from "react";
import { Check, Plus, Shield, X, Zap } from "lucide-react";
import { send } from "./store";
import { personas, type Snapshot } from "../../server/src/contracts";
import { form } from "./shared";

export function Lobby({ r, id }: { r: Snapshot; id: string }) {
  const host = r.hostId === id,
    me = r.participants.find((p) => p.userId === id)!;
  const [persona, set] = useState<string>(personas[0]);
  return (
    <div className="cols">
      <section className="panel">
        <div className="row">
          <h2>Franchises</h2>
          <small>{r.participants.length} / 10</small>
        </div>
        {r.participants.map((p) => (
          <div key={p.userId} className="line">
            <Shield />
            <div className="grow">
              <b>
                {p.teamName} {id === p.userId ? "· You" : ""}
              </b>
              <small>
                {p.persona || (p.userId === r.hostId ? "Host" : "Manager")}
              </small>
            </div>
            {p.ready ? <em>Ready</em> : "Waiting"}
            {host && p.isBot && (
              <button
                aria-label="Remove bot"
                onClick={() => send("lobby:bot", { remove: p.userId })}
              >
                <X />
              </button>
            )}
          </div>
        ))}
        {host && r.participants.length < 10 && (
          <div className="row mt-5">
            <select
              aria-label="AI strategy"
              value={persona}
              onChange={(e) => set(e.target.value)}
            >
              {personas.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <button onClick={() => send("lobby:bot", { persona })}>
              <Plus /> Add bot
            </button>
          </div>
        )}
      </section>
      <aside className="panel stack">
        <h2>Team setup</h2>
        <form className="row" onSubmit={(e) => send("lobby:set_team", form(e))}>
          <input
            aria-label="Team name"
            name="teamName"
            required
            minLength={2}
            maxLength={24}
            defaultValue={me.teamName}
          />
          <button>Save</button>
        </form>
        <button
          className={me.ready ? "" : "primary"}
          onClick={() => send("lobby:ready", { ready: !me.ready })}
        >
          <Check />
          {me.ready ? "Ready · Undo" : "Ready up"}
        </button>
        <p>
          Invite managers with the room code. All teams must be ready. The host
          can fill open seats with bots.
        </p>
        {host && (
          <button
            className="primary"
            disabled={
              r.participants.length < 5 || !r.participants.every((p) => p.ready)
            }
            onClick={() => send("auction:start")}
          >
            Start auction <Zap />
          </button>
        )}
      </aside>
    </div>
  );
}
