import type { AuctionState, Player, Team, Role } from "./types";
export const STARTING_PURSE = 10000,
  LOT_DURATION_MS = 15000,
  BID_EXTENSION_MS = 10000;
export const getIncrement = (currentBid: number) =>
  currentBid < 500 ? 20 : 25;
export const minimums: Record<Role, number> = { BAT: 3, BOWL: 3, AR: 1, WK: 1 };
export function needs(players: Player[]) {
  const gaps = { ...minimums };
  for (const p of players) gaps[p.role] = Math.max(0, gaps[p.role] - 1);
  return gaps;
}
export function squad(state: AuctionState, t: Team) {
  return state.lots.filter((p) => t.squad.includes(p.id));
}
export function minimumBid(s: AuctionState) {
  const high = s.current!.highBid;
  return high ? high + getIncrement(high) : s.lots[s.lotIndex].basePrice;
}
// Reserve at the pool floor. Future availability isn't guaranteed in a competitive auction.
export function limits(s: AuctionState, t: Team) {
  const after = [...squad(s, t), s.lots[s.lotIndex]];
  const missing = Object.values(needs(after)).reduce((a, b) => a + b, 0);
  const reserve =
    Math.max(11 - after.length, missing) *
    Math.min(...s.lots.map((p) => p.basePrice));
  return {
    full: t.squad.length >= 15,
    blocked: after.length + missing > 15,
    max: t.purse - reserve,
  };
}
export function results(s: AuctionState) {
  const ranking = Object.values(s.teams)
    .map((t) => {
      const players = squad(s, t).sort((a, b) => b.soldPrice! - a.soldPrice!);
      const missing = Object.values(needs(players)).reduce((a, b) => a + b, 0);
      const best = (values: number[], count: number) =>
        values
          .sort((a, b) => b - a)
          .slice(0, count)
          .reduce((a, b) => a + b, 0) / count;
      const bat = best(
        players.map((p) => p.batting),
        6,
      );
      const bowl = best(
        players.map((p) => p.bowling),
        5,
      );
      const ar = best(
        players
          .filter((p) => p.role === "AR")
          .map((p) => (p.batting + p.bowling) / 2),
        2,
      );
      const rating =
        Math.round(
          (bat * 0.35 + bowl * 0.35 + ar * 0.2 + (10 * (8 - missing)) / 8) *
            100,
        ) / 100;
      return {
        id: t.id,
        name: t.name,
        players,
        eligible: players.length >= 11 && !missing,
        rating,
        spend: STARTING_PURSE - t.purse,
      };
    })
    .sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        b.rating - a.rating ||
        a.spend - b.spend ||
        a.id.localeCompare(b.id),
    );
  return {
    ranking,
    winnerTeamId: ranking.find((t) => t.eligible)?.id ?? null,
    unsold: s.lots.filter((p) => p.soldPrice === null),
  };
}
