import { test, expect } from "vitest";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import mongoose from "mongoose";
import { Auction, connect } from "../src/db";
import { applyAction, createAuction } from "../src/game-engine";
import { pool } from "../src/pool";
import { read } from "../src/runner";

test("kill server with high bid, restart after deadline, exactly one settlement", async () => {
  const stop = await connect(undefined, true);
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = (probe.address() as { port: number }).port;
  await new Promise((resolve) => probe.close(resolve));
  const code = "CRASH1";
  const team = {
    id: "abc",
    name: "Crash",
    ownerId: "abc",
    squad: [],
    purse: 10000,
  };
  const start = applyAction(createAuction([team], [pool[0]]), {
    type: "START_AUCTION",
    now: Date.now(),
  });
  if (!start.ok) throw Error();
  const bid = applyAction(start.state, {
    type: "PLACE_BID",
    teamId: "abc",
    amount: 300,
    now: Date.now(),
  });
  if (!bid.ok) throw Error();
  const uri =
    "mongodb://127.0.0.1:" +
    mongoose.connection.port +
    "/" +
    mongoose.connection.name +
    "?replicaSet=testset";
  function launch() {
    return spawn(process.execPath, ["--import", "tsx", "server/src/main.ts"], {
      windowsHide: true,
      env: {
        ...process.env,
        MONGODB_URI: uri,
        PORT: String(port),
        ENABLE_LLM: "false",
      },
    });
  }
  async function ready() {
    await expect
      .poll(
        async () =>
          fetch("http://127.0.0.1:" + port + "/health")
            .then((r) => r.ok)
            .catch(() => false),
        { timeout: 20000 },
      )
      .toBe(true);
  }
  async function kill() {
    if (child.exitCode !== null || child.signalCode) return;
    const exited = once(child, "exit");
    child.kill("SIGKILL");
    await exited;
  }
  let child = launch();
  try {
    await ready();
    // Create a running auction and let a fresh process rebuild its durable timer.
    await kill();
    bid.state.current!.endsAt = Date.now() + 12000;
    await Auction.create({
      code,
      hostId: "abc",
      participants: [],
      state: bid.state,
      version: 2,
      bids: [],
    });
    child = launch();
    await ready();
    expect((await read(code)).state.status).toBe("BIDDING");
    await kill();
    await new Promise((resolve) =>
      setTimeout(
        resolve,
        Math.max(0, bid.state.current!.endsAt - Date.now() + 30),
      ),
    );
    child = launch();
    await ready();
    await expect
      .poll(async () => (await read(code)).state.status, { timeout: 5000 })
      .toBe("COMPLETE");
    const result = await read(code);
    expect(result.state.teams.abc).toMatchObject({
      purse: 9700,
      squad: ["p0"],
    });
    expect(result.version).toBe(3);
  } finally {
    await kill();
    await stop();
  }
}, 90000);
