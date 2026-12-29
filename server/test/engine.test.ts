import { expect, test } from "vitest";
import {
  applyAction,
  createAuction,
  getIncrement,
  results,
  type AuctionState,
  type Action,
  type Player,
} from "../src/game-engine";
const teams = ["a", "b"].map((id) => ({
  id,
  name: id,
  ownerId: id,
  purse: 10000,
  squad: [],
}));
const lots: Player[] = ["x", "y"].map((id) => ({
  id,
  name: id,
  role: "BAT",
  batting: 85,
  bowling: 15,
  basePrice: 200,
  soldPrice: null,
}));
const lobby = createAuction(teams, lots);
function run(s: AuctionState, a: Action) {
  const before = structuredClone(s);
  const r = applyAction(s, a);
  expect(s).toEqual(before);
  if (!r.ok) throw Error(r.error);
  return r;
}
const start = { type: "START_AUCTION", now: 0 } as const;
const live = run(lobby, start).state;
const bid = (amount: number, teamId = "a", now = 1): Action => ({
  type: "PLACE_BID",
  amount,
  teamId,
  now,
});
const high = run(live, bid(500)).state;
test.each([0, -1, Infinity, NaN, 1.5])("invalid %s", (amount) =>
  expect(applyAction(live, bid(amount))).toEqual({
    ok: false,
    error: "INVALID_AMOUNT",
  }),
);
const cases: [AuctionState, Action, string][] = [
  [createAuction([], lots), start, "NO_TEAMS"],
  [createAuction(teams, []), start, "NO_LOTS"],
  [live, start, "NOT_LOBBY"],
  [lobby, bid(200), "NOT_BIDDING"],
  [live, bid(0, "constructor"), "UNKNOWN_TEAM"],
  [live, bid(199), "BID_TOO_LOW"],
  [high, bid(500, "b"), "BID_TOO_LOW"],
  [high, bid(524, "b"), "BID_TOO_LOW"],
  [high, bid(525), "ALREADY_HIGHEST"],
  [live, bid(200, "a", 15000), "LOT_EXPIRED"],
  [live, bid(10001), "INSUFFICIENT_PURSE"],
  [live, bid(9999), "PURSE_RESERVE"],
  [live, { type: "PAUSE", now: 15000 }, "LOT_EXPIRED"],
  [live, { type: "RESUME", now: 10 }, "NOT_PAUSED"],
  [live, { type: "BAD", now: 0 } as unknown as Action, "UNKNOWN_ACTION"],
];
test.each(cases)("reject %# %s", (s, a, error) =>
  expect(applyAction(s, a)).toEqual({ ok: false, error }),
);
test("integer increments", () =>
  expect([499, 500].map(getIncrement)).toEqual([20, 25]));
test("base price and no shortening", () =>
  expect(run(live, bid(200)).state.current?.endsAt).toBe(15000));
test("last ms extension", () =>
  expect(run(high, bid(525, "b", 14999)).state.current?.endsAt).toBe(24999));
test("early tick", () =>
  expect(run(high, { type: "TICK", now: 14999 }).state).toBe(high));
test("pause preserves milliseconds", () => {
  const p = run(high, { type: "PAUSE", now: 14999 }).state;
  expect(applyAction(p, bid(600, "b")).ok).toBe(false);
  expect(run(p, { type: "RESUME", now: 50000 }).state.current?.endsAt).toBe(
    50001,
  );
});
test("sell exactly once then unsold and complete", () => {
  const tick = { type: "TICK", now: 15000 } as const;
  const sold = run(high, tick);
  expect(sold.events.map((e) => e.type)).toEqual([
    "PLAYER_SOLD",
    "LOT_STARTED",
  ]);
  expect(sold.state.teams.a).toMatchObject({ purse: 9500, squad: ["x"] });
  expect(run(sold.state, tick).events).toEqual([]);
  const end = run(sold.state, { ...tick, now: 30000 });
  expect(end.events.map((e) => e.type)).toEqual([
    "PLAYER_UNSOLD",
    "AUCTION_COMPLETE",
  ]);
  expect(end.state).toMatchObject({
    seq: 4,
    version: 4,
    current: null,
    status: "COMPLETE",
  });
  expect(applyAction(end.state, tick).ok).toBe(false);
  expect(results(end.state).unsold).toEqual([lots[1]]);
});
test("reject duplicate lots", () =>
  expect(() => createAuction(teams, [lots[0], lots[0]])).toThrow());
