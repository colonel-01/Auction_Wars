import { expect, test } from "vitest";
import { openPractice, playLot } from "../../client/src/practice";
import { results } from "../src/game-engine";
import { metrics } from "../src/agents/metrics";
test("practice lets you pass, bid up to your limit, then reach real results", () => {
  let s = openPractice(() => 0.35);
  s = playLot(s, 0);
  expect(s.teams["0"].squad).toHaveLength(0);
  s = playLot(s, 5000);
  expect(s.teams["0"].squad).toHaveLength(1);
  expect(s.teams["0"].purse).toBeGreaterThanOrEqual(5000);
  while (s.current) s = playLot(s);
  const r = results(s);
  expect(s.status).toBe("COMPLETE");
  expect(r.ranking.flatMap((t) => t.players).length + r.unsold.length).toBe(60);
  expect(r.winnerTeamId).not.toBeNull();
});
test("agent metrics are aggregated, including nearest-rank latency and fallbacks", () => {
  expect(metrics([]).fallbackRate).toBe(0);
  const m = metrics([
    { latencyMs: 80, tokens: 99, costUsd: 0.015 },
    { latencyMs: 1500, fallbackUsed: true },
    { latencyMs: 2 },
    { latencyMs: 9 },
  ]);
  expect(m).toEqual({
    decisions: 4,
    tokens: 99,
    costUsd: 0.015,
    p50: 9,
    p95: 1500,
    fallbackRate: 0.25,
    fallbacks: 1,
  });
});
