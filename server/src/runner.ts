import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { Auction, Decision } from "./db";
import {
  applyAction,
  createAuction,
  minimumBid,
  results,
  STARTING_PURSE,
  type Action,
  type GameEvent,
} from "./game-engine";
import type { Room, Seat, Snapshot, Bid } from "./contracts";
import { shuffle, pool } from "./pool";
import { Analyst } from "./agents/model";
import { tools, offer, advice } from "./agents/strategy";

export class Failure extends Error {}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Failure(message);
}
export const bidInput = z
  .object({
    amount: z.number().int().positive(),
    idempotencyKey: z.string().trim().min(1).max(80),
    lotIndex: z.number().int().nonnegative(),
  })
  .strict();
export async function read(code: string, userId?: string) {
  const r = await Auction.findOne({ code }).lean<Room>();
  check(r, "ROOM_NOT_FOUND");
  if (userId)
    check(
      r.participants.some((p) => p.userId === userId),
      "NOT_MEMBER",
    );
  return r;
}
export function snapshot(r: Room): Snapshot {
  const { code, participants, hostId, state, version, result, completedAt } = r;
  return {
    code,
    participants,
    hostId,
    state,
    version,
    result,
    completedAt,
    seq: state.seq,
    serverTime: Date.now(),
    bids: r.bids.slice(-30).map(({ idempotencyKey, ...rest }) => rest),
  };
}
const names = {
  BID_ACCEPTED: "bid:accepted",
  PLAYER_SOLD: "lot:sold",
  PLAYER_UNSOLD: "lot:unsold",
  LOT_STARTED: "lot:started",
  AUCTION_PAUSED: "auction:paused",
  AUCTION_RESUMED: "auction:resumed",
  AUCTION_COMPLETE: "auction:complete",
};
type Emit = (room: string, event: string, payload: unknown) => void;
type Runtime = {
  timer?: NodeJS.Timeout;
  controller: AbortController;
  analysts: Map<string, Analyst>;
  caps: Map<string, number>;
  attempts: number;
  latest: Room;
};
export class Runner {
  private queues = new Map<string, Promise<unknown>>();
  private active = new Map<string, Runtime>();
  private stopped = false;
  constructor(private emit: Emit) {}
  private async serial<T>(code: string, fn: (room: Room) => Promise<T>) {
    const prev = this.queues.get(code);
    const current = Promise.resolve(prev)
      .catch(() => {})
      .then(async () => fn(await read(code)));
    this.queues.set(code, current);
    try {
      return await current;
    } finally {
      if (this.queues.get(code) === current) this.queues.delete(code);
    }
  }
  async recover() {
    const rooms = await Auction.find({ "state.status": "BIDDING" }).lean<
      Room[]
    >();
    for (const r of rooms) this.schedule(r, true);
  }
  async close() {
    this.stopped = true;
    for (const rt of this.active.values()) {
      clearTimeout(rt.timer);
      rt.controller.abort();
    }
    await Promise.allSettled(this.queues.values());
  }
  lobby(code: string, mutate: (members: Seat[], host: string) => void) {
    return this.serial(code, async (r) => {
      check(r.state.status === "LOBBY", "NOT_LOBBY");
      mutate(r.participants, r.hostId);
      check(r.participants.length <= 10, "ROOM_FULL");
      check(
        new Set(r.participants.map((p) => p.teamName.toLowerCase())).size ===
          r.participants.length,
        "NAME_TAKEN",
      );
      r.state.seq++;
      r.state.version++;
      await this.save(r);
      this.emit(code, "lobby:updated", snapshot(r));
      return snapshot(r);
    });
  }
  private async save(r: Room, bid?: Bid, settling = false) {
    const update = {
      $set: {
        state: r.state,
        participants: r.participants,
        version: r.state.version,
        ...(r.result ? { result: r.result, completedAt: r.completedAt } : {}),
      },
      ...(bid ? { $push: { bids: bid } } : {}),
    };
    const write = async (session?: mongoose.ClientSession) => {
      const found = await Auction.findOneAndUpdate(
        { code: r.code, version: r.version },
        update,
        { session, projection: { _id: 1 } },
      );
      check(found, "STALE_VERSION");
    };
    if (settling) await mongoose.connection.transaction(write);
    else await write();
    r.version = r.state.version;
    if (bid) r.bids.push(bid);
  }
  bid(code: string, id: string, raw: unknown) {
    const b = bidInput.parse(raw);
    return this.serial(code, async (r) => {
      check(
        r.participants.some((p) => p.userId === id),
        "NOT_MEMBER",
      );
      const prior = r.bids.find(
        (x) => x.teamId === id && x.idempotencyKey === b.idempotencyKey,
      );
      if (prior) {
        check(
          b.amount === prior.amount && b.lotIndex === prior.lotIndex,
          "KEY_REUSED",
        );
        return prior.seq;
      }
      check(r.state.lotIndex === b.lotIndex, "STALE_LOT");
      return this.apply(
        r,
        { type: "PLACE_BID", now: Date.now(), teamId: id, amount: b.amount },
        b.idempotencyKey,
      );
    });
  }
  control(
    code: string,
    id: string,
    type: "START_AUCTION" | "PAUSE" | "RESUME",
  ) {
    return this.serial(code, async (r) => {
      check(r.hostId === id, "HOST_ONLY");
      if (type === "START_AUCTION") {
        check(r.state.status === "LOBBY", "NOT_LOBBY");
        check(
          r.participants.length >= 5 && r.participants.every((p) => p.ready),
          "NEED_FIVE_READY",
        );
        const teams = r.participants.map((p) => ({
          id: p.userId,
          ownerId: p.userId,
          name: p.teamName,
          purse: STARTING_PURSE,
          squad: [],
        }));
        r.state = {
          ...createAuction(teams, shuffle(pool.slice(0, teams.length * 12))),
          version: r.version,
          seq: r.state.seq,
        };
      }
      return this.apply(r, { type, now: Date.now() });
    });
  }
  tick(code: string) {
    return this.serial(code, (r) =>
      this.apply(r, { type: "TICK", now: Date.now() }),
    );
  }
  private async apply(r: Room, a: Action, key?: string) {
    const res = applyAction(r.state, a);
    if (!res.ok) throw new Failure(res.error);
    if (!res.events.length) {
      this.schedule(r, false);
      return r.state.seq;
    }
    r.state = res.state;
    const { seq, lotIndex } = r.state;
    const bid =
      a.type === "PLACE_BID"
        ? {
            seq,
            lotIndex,
            teamId: a.teamId,
            amount: a.amount,
            createdAt: a.now,
            idempotencyKey: key!,
          }
        : undefined;
    if (r.state.status === "COMPLETE") {
      r.result = results(r.state);
      r.completedAt = a.now;
    }
    await this.save(r, bid, a.type === "TICK");
    for (const e of res.events)
      this.emit(r.code, names[e.type], { ...e, seq, code: r.code });
    this.emit(r.code, "state:snapshot", snapshot(r));
    this.schedule(r, a.type !== "PLACE_BID");
    setImmediate(() => this.report(r, res.events));
    return seq;
  }
  private log(r: Room, entry: object) {
    void Decision.create({
      auctionId: r.code,
      tokens: 0,
      costUsd: 0,
      fallbackUsed: false,
      latencyMs: 0,
      ...entry,
    }).catch((e) => console.error("Decision log", e.message));
  }
  private report(r: Room, events: GameEvent[]) {
    const { state: s, code } = r;
    const e = events[0];
    let message = "";
    if (e.type === "PLAYER_SOLD")
      message =
        s.teams[e.teamId].name +
        " secure " +
        s.lots.find((p) => p.id === e.playerId)!.name +
        " for ₹" +
        (e.price / 100).toFixed(2) +
        " Cr.";
    if (e.type === "PLAYER_UNSOLD")
      message =
        "No takers for " + s.lots.find((p) => p.id === e.playerId)!.name + ".";
    if (
      e.type === "BID_ACCEPTED" &&
      r.bids.filter((b) => b.lotIndex === s.lotIndex).length % 4 === 0
    )
      message =
        s.teams[e.teamId].name +
        " take the lead in a bidding war for " +
        s.lots[s.lotIndex].name +
        "!";
    const runtime = this.active.get(code);
    const narrate = async (
      agent: "scout" | "commentator",
      target: string,
      input: object,
      fallback: string,
    ) => {
      const event = agent === "scout" ? "scout:advice" : "commentary:new";
      if (!runtime || runtime.controller.signal.aborted || this.stopped) {
        if (s.status === "COMPLETE")
          this.emit(target, event, { message: fallback, seq: s.seq, code });
        return;
      }
      const key = agent + ":" + target;
      const analyst = runtime.analysts.get(key) ?? new Analyst();
      runtime.analysts.set(key, analyst);
      const result = await analyst.narrate(
        input,
        agent,
        fallback,
        runtime.controller.signal,
      );
      this.log(r, { agent, input, decision: result.reasoning, ...result });
      if (!runtime.controller.signal.aborted)
        this.emit(target, event, {
          message: result.reasoning,
          seq: s.seq,
          code,
        });
    };
    if (message) void narrate("commentator", code, e, message);
    if (s.status === "BIDDING")
      for (const p of r.participants.filter((p) => !p.isBot)) {
        const input = tools(s, p.userId),
          message = advice(input);
        if (e.type === "BID_ACCEPTED") {
          this.emit(code + ":" + p.userId, "scout:advice", {
            message,
            seq: s.seq,
            code,
          });
        } else void narrate("scout", code + ":" + p.userId, input, message);
      }
  }
  private schedule(r: Room, reset: boolean) {
    if (this.stopped) return;
    const { code, state: s } = r;
    let rt = this.active.get(code);
    clearTimeout(rt?.timer);
    if (reset || !rt) {
      rt?.controller.abort();
      rt = {
        controller: new AbortController(),
        analysts: rt?.analysts ?? new Map(),
        caps: new Map(),
        attempts: 0,
        latest: r,
      };
      this.active.set(code, rt);
    }
    if (s.status !== "BIDDING") {
      if (s.status === "COMPLETE") this.active.delete(code);
      return;
    }
    rt.latest = r;
    const runtime = rt;
    const settle = () => {
      if (!this.stopped && !runtime.controller.signal.aborted)
        this.tick(code).catch((err) => {
          if (!this.stopped && !runtime.controller.signal.aborted) {
            console.error("Settlement retry", err.message);
            runtime.timer = setTimeout(settle, 1000);
          }
        });
    };
    rt.timer = setTimeout(settle, Math.max(0, s.current!.endsAt - Date.now()));
    if (s.current!.endsAt <= Date.now()) return;
    for (const p of r.participants.filter((p) => p.isBot)) {
      const id = p.userId;
      if (reset) {
        const analyst = rt.analysts.get(id) ?? new Analyst();
        rt.analysts.set(id, analyst);
        const input = tools(s, id);
        void analyst
          .assess(input, p.persona!, rt.controller.signal)
          .then((result) => {
            if (runtime.controller.signal.aborted) return;
            this.log(r, {
              agent: id,
              persona: p.persona,
              input,
              decision: result.max,
              ...result,
            });
            runtime.caps.set(id, result.max);
            this.react(runtime, p);
          });
      } else this.react(rt, p);
    }
  }
  private react(rt: Runtime, p: Seat) {
    const { state: s, code } = rt.latest,
      id = p.userId,
      cap = rt.caps.get(id);
    if (cap === undefined || s.current!.highTeamId === id || rt.attempts >= 80)
      return;
    const amount = offer(minimumBid(s), cap);
    if (!amount) return;
    const timer = setTimeout(
      () => {
        rt.controller.signal.removeEventListener("abort", cancel);
        if (rt.controller.signal.aborted || rt.latest.state.seq !== s.seq)
          return;
        rt.attempts++;
        this.bid(code, id, {
          amount,
          lotIndex: s.lotIndex,
          idempotencyKey: randomUUID(),
        }).catch((err) => {
          if (!(err instanceof Failure)) console.error(err);
        });
      },
      800 + Math.random() * 1600,
    );
    function cancel() {
      clearTimeout(timer);
    }
    rt.controller.signal.addEventListener("abort", cancel, { once: true });
  }
}
