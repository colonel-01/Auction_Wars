import { checkModel } from "./check";
import { Analyst } from "../agents/model";
import { tools } from "../agents/strategy";
import { createAuction, applyAction } from "../game-engine";
import { pool } from "../pool";

async function run() {
  await checkModel();
  if (!process.argv.includes("--live")) return;
  const started = applyAction(
    createAuction(
      [{ id: "test", name: "Test", ownerId: "test", purse: 10000, squad: [] }],
      pool.slice(0, 60),
    ),
    { type: "START_AUCTION", now: 0 },
  );
  if (!started.ok) throw Error(started.error);
  const decision = await new Analyst(true).assess(
    tools(started.state, "test"),
    "Balanced",
    new AbortController().signal,
  );
  if (decision.fallbackUsed)
    throw Error(
      "Groq valuation fell back to local rules. Check quota, tool support and the 1.5 second deadline.",
    );
  console.log("Groq valuation verified", {
    lakhs: decision.max,
    tokens: decision.tokens,
    latencyMs: decision.latencyMs,
    estimatedUsd: decision.costUsd,
  });
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
