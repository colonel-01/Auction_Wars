import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  applyAction,
  createAuction,
  results,
  minimumBid,
  type Action,
} from "../game-engine";
import { pool, shuffle } from "../pool";
import { Analyst } from "../agents/model";
import { tools, offer, value } from "../agents/strategy";
import { personas } from "../contracts";
import { config } from "../config";
import { z } from "zod";
import { checkModel } from "./check";
const n = z.coerce
  .number()
  .int()
  .min(1)
  .max(10000)
  .parse(process.argv[2] ?? 200);
const compare = process.argv.includes("--compare");
if (compare && config.ENABLE_LLM !== "true")
  throw Error("Set ENABLE_LLM=true for paid model comparison");
const dir = compare ? "docs/evals/comparison/" : "docs/evals/";
mkdirSync(dir, { recursive: true });
function seedRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const teams = Array.from({ length: 6 }, (_, i) => ({
  id: String(i),
  name: personas[i % 3],
  ownerId: String(i),
  squad: [],
  purse: 10000,
}));
const totals = new Map<
  string,
  {
    wins: number;
    count: number;
    score: number;
    spend: number;
    eligible: number;
    efficiency: number;
  }
>();
const rows = ["seed,mode,team,persona,rating,spend,eligible,won,ratingPerCr"];
const latency: number[] = [];
let fallbacks = 0,
  cost = 0,
  noWinner = 0,
  tokens = 0;
const log: string[] = [];
async function game(seed: number, model: boolean) {
  const random = seedRandom(seed);
  const analysts = teams.map(() => new Analyst(model));
  let s = createAuction(teams, shuffle(pool.slice(0, 72), random));
  function act(a: Action) {
    const r = applyAction(s, a);
    if (!r.ok) throw Error(r.error);
    s = r.state;
  }
  act({ type: "START_AUCTION", now: 0 });
  const signal = new AbortController().signal;
  while (s.current) {
    const { lotIndex } = s;
    const caps = await Promise.all(
      teams.map(async (t, i) => {
        const input = tools(s, t.id);
        if (!model) return value(input, t.name);
        const v = await analysts[i].assess(input, t.name, signal);
        latency.push(v.latencyMs);
        fallbacks += +v.fallbackUsed;
        cost += v.costUsd;
        tokens += v.tokens;
        log.push(
          JSON.stringify({
            seed,
            lotIndex,
            agent: t.id,
            persona: t.name,
            input,
            ...v,
          }),
        );
        return v.max;
      }),
    );
    for (let turn = 0; turn < 80; turn++) {
      const min = minimumBid(s);
      const next = shuffle(teams, random).find(
        (t) => t.id !== s.current!.highTeamId && caps[+t.id] >= min,
      );
      if (!next) break;
      act({
        type: "PLACE_BID",
        teamId: next.id,
        now: s.current.endsAt - 9000,
        amount: offer(min, caps[+next.id])!,
      });
    }
    act({ type: "TICK", now: s.current.endsAt });
  }
  const { ranking, winnerTeamId } = results(s);
  if (!winnerTeamId) noWinner++;
  const sold = ranking.flatMap((t) => t.players.map((p) => p.id));
  assert.equal(new Set(sold).size, sold.length);
  for (const t of ranking) {
    assert(t.spend <= 10000);
    const won = +(t.id === winnerTeamId),
      eff = t.spend ? (t.rating * 100) / t.spend : 0;
    const mode = model ? "assisted" : "heuristic",
      key = mode + " / " + t.name;
    rows.push(
      [
        seed,
        mode,
        t.id,
        t.name,
        t.rating,
        t.spend,
        t.eligible,
        won,
        eff.toFixed(3),
      ].join(","),
    );
    const x = totals.get(key) ?? {
      wins: 0,
      count: 0,
      score: 0,
      spend: 0,
      eligible: 0,
      efficiency: 0,
    };
    x.count++;
    x.wins += won;
    x.score += t.rating;
    x.spend += t.spend;
    x.eligible += +t.eligible;
    x.efficiency += eff;
    totals.set(key, x);
  }
}
async function run() {
  if (compare) await checkModel();
  for (let i = 1; i <= n; i++) {
    await game(i, false);
    if (compare) {
      await game(i, true);
      if (fallbacks === latency.length)
        throw Error(
          "All valuations fell back to rules; no model comparison was produced. Check quota, permissions and latency.",
        );
    }
  }
  latency.sort((a, b) => a - b);
  const summary = Array.from(totals, ([name, t]) => ({
    name,
    wins: t.wins,
    winPct: +((100 * t.wins) / n).toFixed(2),
    rating: +(t.score / t.count).toFixed(2),
    spendCr: +(t.spend / t.count / 100).toFixed(2),
    eligiblePct: +((100 * t.eligible) / t.count).toFixed(2),
    ratingPerCr: +(t.efficiency / t.count).toFixed(3),
  }));
  const metrics = {
    gamesPerMode: n,
    noWinner,
    summary,
    model: compare
      ? {
          p50: latency[Math.floor(latency.length * 0.5)],
          p95: latency[Math.floor(latency.length * 0.95)],
          fallbackRate: fallbacks / latency.length,
          cost,
          tokens,
        }
      : null,
  };
  console.log(metrics);
  writeFileSync(dir + "games.csv", rows.join("\n") + "\n");
  writeFileSync(dir + "summary.json", JSON.stringify(metrics, null, 2) + "\n");
  if (compare) writeFileSync(dir + "decisions.jsonl", log.join("\n"));
  const chart = summary.map(
    (x, i) =>
      '<g transform="translate(16 ' +
      (50 + i * 40) +
      ')"><text y="17">' +
      x.name +
      '</text><rect x="230" width="' +
      x.winPct * 4 +
      '" height="23" fill="#74c38b"/><text x="' +
      (240 + x.winPct * 4) +
      '" y="17">' +
      x.winPct +
      "%</text></g>",
  );
  writeFileSync(
    dir + "wins.svg",
    '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="' +
      (60 + 40 * summary.length) +
      '" font-family="sans-serif" font-size="15"><rect width="100%" height="100%" fill="white"/><text x="16" y="25">Share of auction wins by persona · ' +
      n +
      " seeds per mode</text>" +
      chart.join("") +
      "</svg>",
  );
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
