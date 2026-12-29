import type {
  Action,
  AuctionState,
  Result,
  Team,
  Player,
  GameEvent,
} from "./types";
import { LOT_DURATION_MS, BID_EXTENSION_MS, minimumBid, limits } from "./rules";

export function createAuction(teams: Team[], lotOrder: Player[]): AuctionState {
  if (
    new Set(lotOrder.map((p) => p.id)).size !== lotOrder.length ||
    lotOrder.some(
      (p) => p.soldPrice !== null || teams.some((t) => t.squad.includes(p.id)),
    )
  )
    throw Error("Duplicate or sold lot");
  return {
    status: "LOBBY",
    teams: Object.fromEntries(
      teams.map((t) => [t.id, { ...t, squad: [...t.squad] }]),
    ),
    lots: lotOrder.map((p) => ({ ...p })),
    lotIndex: -1,
    current: null,
    version: 0,
    seq: 0,
  };
}
export function applyAction(s: AuctionState, a: Action): Result {
  const { now } = a;
  const c = s.current;
  function change(
    patch: Partial<AuctionState>,
    ...events: GameEvent[]
  ): Result {
    return {
      ok: true,
      state: { ...s, ...patch, version: s.version + 1, seq: s.seq + 1 },
      events,
    };
  }
  function advance(
    teams = s.teams,
    lots = s.lots,
    events: GameEvent[] = [],
  ): Result {
    const lotIndex = s.lotIndex + 1;
    if (lotIndex === lots.length)
      return change(
        { teams, lots, status: "COMPLETE", current: null },
        ...events,
        { type: "AUCTION_COMPLETE" },
      );
    const playerId = lots[lotIndex].id,
      endsAt = now + LOT_DURATION_MS;
    return change(
      {
        teams,
        lots,
        lotIndex,
        status: "BIDDING",
        current: {
          playerId,
          endsAt,
          highBid: 0,
          highTeamId: null,
          remainingMs: null,
        },
      },
      ...events,
      { type: "LOT_STARTED", playerId, endsAt },
    );
  }
  switch (a.type) {
    case "START_AUCTION":
      if (s.status !== "LOBBY") return { ok: false, error: "NOT_LOBBY" };
      if (!Object.keys(s.teams).length) return { ok: false, error: "NO_TEAMS" };
      if (!s.lots.length) return { ok: false, error: "NO_LOTS" };
      return advance();
    case "RESUME": {
      if (s.status !== "PAUSED" || !c)
        return { ok: false, error: "NOT_PAUSED" };
      const endsAt = now + c.remainingMs!;
      return change(
        { status: "BIDDING", current: { ...c, endsAt, remainingMs: null } },
        { type: "AUCTION_RESUMED", endsAt },
      );
    }
    case "PLACE_BID": {
      if (s.status !== "BIDDING" || !c)
        return { ok: false, error: "NOT_BIDDING" };
      const { amount, teamId } = a;
      if (!Object.hasOwn(s.teams, teamId))
        return { ok: false, error: "UNKNOWN_TEAM" };
      if (!Number.isSafeInteger(amount) || amount <= 0)
        return { ok: false, error: "INVALID_AMOUNT" };
      if (now >= c.endsAt) return { ok: false, error: "LOT_EXPIRED" };
      if (c.highTeamId === teamId)
        return { ok: false, error: "ALREADY_HIGHEST" };
      if (amount < minimumBid(s)) return { ok: false, error: "BID_TOO_LOW" };
      const team = s.teams[teamId];
      if (amount > team.purse)
        return { ok: false, error: "INSUFFICIENT_PURSE" };
      const limit = limits(s, team);
      if (limit.full) return { ok: false, error: "SQUAD_FULL" };
      if (limit.blocked) return { ok: false, error: "ROLE_REQUIRED" };
      if (amount > limit.max) return { ok: false, error: "PURSE_RESERVE" };
      const endsAt = Math.max(c.endsAt, now + BID_EXTENSION_MS);
      return change(
        { current: { ...c, highBid: amount, highTeamId: teamId, endsAt } },
        { type: "BID_ACCEPTED", amount, teamId, endsAt },
      );
    }
    case "PAUSE": {
      if (s.status !== "BIDDING" || !c)
        return { ok: false, error: "NOT_BIDDING" };
      const remainingMs = c.endsAt - now;
      if (remainingMs <= 0) return { ok: false, error: "LOT_EXPIRED" };
      return change(
        { status: "PAUSED", current: { ...c, remainingMs } },
        { type: "AUCTION_PAUSED", remainingMs },
      );
    }
    case "TICK": {
      if (s.status !== "BIDDING" || !c)
        return { ok: false, error: "NOT_BIDDING" };
      if (now < c.endsAt) return { ok: true, state: s, events: [] };
      const { playerId, highTeamId: teamId, highBid: price } = c;
      if (!teamId)
        return advance(s.teams, s.lots, [{ type: "PLAYER_UNSOLD", playerId }]);
      const t = s.teams[teamId];
      const teams = {
        ...s.teams,
        [teamId]: {
          ...t,
          purse: t.purse - price,
          squad: [...t.squad, playerId],
        },
      };
      const lots = s.lots.map((p) =>
        p.id === playerId ? { ...p, soldPrice: price } : p,
      );
      return advance(teams, lots, [
        { type: "PLAYER_SOLD", playerId, teamId, price },
      ]);
    }
    default:
      return { ok: false, error: "UNKNOWN_ACTION" };
  }
}
