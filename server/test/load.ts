import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { io } from "socket.io-client";
import { once } from "node:events";
import { writeFileSync, mkdirSync } from "node:fs";
import { createApp } from "../src/app";
import { connect, Auction } from "../src/db";
import { config } from "../src/config";
import { createAuction, applyAction } from "../src/game-engine";
import { read } from "../src/runner";
import { pool } from "../src/pool";
async function run() {
  config.ENABLE_LLM = "false";
  const stop = await connect(undefined, true),
    app = createApp();
  app.http.listen(0, "127.0.0.1");
  await once(app.http, "listening");
  const url = "http://127.0.0.1:" + (app.http.address() as any).port;
  const ids = Array.from({ length: 20 }, () => randomBytes(12).toString("hex"));
  const clients = ids.map((id) =>
    io(url, {
      autoConnect: false,
      auth: {
        token: jwt.sign({ sub: id }, config.JWT_SECRET, { expiresIn: "1h" }),
      },
    }),
  );
  try {
    await Promise.all(
      clients.map((c) => {
        const ready = once(c as any, "connect");
        c.connect();
        return ready;
      }),
    );
    const times: number[] = [];
    let doubleSales = 0;
    for (let i = 0; i < 50; i++) {
      const code = "TEST" + String(i).padStart(2, "0");
      const teams = ids.map((id) => ({
        id,
        name: id,
        ownerId: id,
        purse: 10000,
        squad: [],
      }));
      const start = applyAction(createAuction(teams, [pool[0]]), {
        type: "START_AUCTION",
        now: Date.now(),
      });
      assert(start.ok);
      await Auction.create({
        code,
        hostId: ids[0],
        version: 1,
        state: start.state,
        bids: [],
        participants: ids.map((userId) => ({
          userId,
          teamName: userId,
          ready: true,
          isBot: false,
        })),
      });
      await Promise.all(
        clients.map(async (c) =>
          assert((await c.timeout(5000).emitWithAck("room:join", { code })).ok),
        ),
      );
      const replies = await Promise.all(
        clients.map(async (c, j) => {
          const t = performance.now();
          const reply = await c.timeout(10000).emitWithAck("auction:bid", {
            amount: 200 + j * 25,
            lotIndex: 0,
            idempotencyKey: "race",
          });
          times.push(performance.now() - t);
          return reply;
        }),
      );
      assert(replies.some((r) => r.ok));
      assert(replies.every((r) => r.ok || r.error === "BID_TOO_LOW"));
      // Fast-forward the stored deadline; race two real settlement handlers.
      await Auction.updateOne(
        { code },
        { $set: { "state.current.endsAt": Date.now() - 1 } },
      );
      await Promise.allSettled([app.runner.tick(code), app.runner.tick(code)]);
      const r = await read(code),
        t = Object.values(r.state.teams);
      assert.equal(r.state.status, "COMPLETE");
      assert.equal(r.state.teams[ids[19]].purse, 9325);
      assert(t.every((team) => team.purse >= 0));
      assert(r.bids.every((b, k) => !k || b.amount > r.bids[k - 1].amount));
      const count = t.flatMap((team) => team.squad).length;
      if (count > 1) doubleSales++;
      assert.equal(count, 1);
    }
    const report = {
      concurrent: 20,
      runs: 50,
      bids: times.length,
      p95ms: +times.sort((a, b) => a - b)[949].toFixed(2),
      doubleSales,
    };
    mkdirSync("docs/evals", { recursive: true });
    writeFileSync(
      "docs/evals/load.json",
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(report);
  } finally {
    clients.forEach((c) => c.disconnect());
    await app.close();
    await stop();
  }
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});
