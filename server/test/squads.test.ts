import { expect, test } from "vitest";
import { applyAction, createAuction, results } from "../src/game-engine";
import { pool } from "../src/pool";
function room(count: number, balanced: boolean) {
  const team = {
    id: "a",
    ownerId: "a",
    name: "Alpha",
    purse: 8000,
    squad: [] as string[],
  };
  const s = createAuction([team], pool.slice(0, 20));
  s.teams.a.squad = s.lots.slice(0, count).map((p) => {
    if (!balanced) p.role = "BAT";
    p.soldPrice = 100;
    return p.id;
  });
  s.status = "BIDDING";
  s.lotIndex = count;
  s.current = {
    playerId: s.lots[count].id,
    highBid: 0,
    highTeamId: null,
    remainingMs: null,
    endsAt: 15000,
  };
  return s;
}
const bid = { type: "PLACE_BID", teamId: "a", amount: 500, now: 0 } as const;
test("full squad", () =>
  expect(applyAction(room(15, true), bid)).toEqual({
    ok: false,
    error: "SQUAD_FULL",
  }));
test("reserve role slots", () =>
  expect(applyAction(room(14, false), bid)).toEqual({
    ok: false,
    error: "ROLE_REQUIRED",
  }));
test("eligible winner", () => {
  const s = room(11, true);
  const r = results(s);
  expect(r.winnerTeamId).toBe("a");
  expect(r.ranking[0].rating).toBeGreaterThan(50);
  expect(results(room(10, true)).winnerTeamId).toBeNull();
});
test("pause outside live state", () =>
  expect(applyAction(createAuction([], []), { type: "PAUSE", now: 0 })).toEqual(
    { ok: false, error: "NOT_BIDDING" },
  ));
