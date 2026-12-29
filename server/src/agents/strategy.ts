import {
  limits,
  needs,
  squad,
  minimumBid,
  type AuctionState,
} from "../game-engine";
import type { Persona } from "../contracts";
export function tools(s: AuctionState, id: string) {
  const t = s.teams[id],
    p = s.lots[s.lotIndex],
    limit = limits(s, t);
  return {
    get_budget: {
      purse: t.purse,
      ceiling: limit.blocked || limit.full ? 0 : Math.max(0, limit.max),
      perSlot: Math.floor(t.purse / Math.max(1, 12 - t.squad.length)),
    },
    get_squad_needs: needs(squad(s, t)),
    get_player_stats: p,
    get_auction_state: {
      lot: s.lotIndex + 1,
      total: s.lots.length,
      minimum: minimumBid(s),
      size: t.squad.length,
    },
  };
}
export type Input = ReturnType<typeof tools>;
export function value(input: Input, persona: Persona) {
  const {
    get_budget: b,
    get_player_stats: p,
    get_squad_needs: g,
    get_auction_state: a,
  } = input;
  const skill =
    p.role === "AR"
      ? (p.batting + p.bowling) / 2
      : Math.max(p.batting, p.bowling);
  const premium =
    persona === "Star chaser"
      ? skill >= 90
        ? 1.6
        : 0.76
      : persona === "Moneyball"
        ? skill < 90 && p.basePrice <= 100
          ? 1.12
          : 0.68
        : 1;
  const need = g[p.role]
    ? persona === "Balanced"
      ? 1.32
      : 1.14
    : Object.values(g).some(Boolean)
      ? 0.72
      : 1;
  const pacing = a.size >= 11 && !Object.values(g).some(Boolean) ? 0.55 : 1;
  return Math.min(
    b.ceiling,
    Math.round(
      Math.min(1200, b.perSlot) * premium * need * pacing * (skill / 85) ** 2,
    ),
  );
}
export function advice(input: Input) {
  const g = input.get_squad_needs,
    p = input.get_player_stats;
  const target = value(input, "Balanced");
  const gaps = Object.entries(g)
    .filter(([, n]) => n)
    .map(([r, n]) => n + " " + r)
    .join(", ");
  return (
    (g[p.role] ? "Fills a gap. " : "") +
    (target < input.get_auction_state.minimum
      ? "Pass at this price."
      : "Target up to ₹" + (target / 100).toFixed(2) + " Cr.") +
    " " +
    (gaps ? "Need " + gaps + "." : "Roles covered.") +
    " ₹" +
    (input.get_budget.perSlot / 100).toFixed(2) +
    " Cr per open slot."
  );
}
// Jump toward the ceiling to avoid spending a whole minute in minimum increments.
export function offer(min: number, max: number) {
  return min > max ? null : min + Math.floor((max - min) * 0.46);
}
