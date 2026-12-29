import { test, expect } from "vitest";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { io } from "socket.io-client";
import { existsSync } from "node:fs";
test.skipIf(!existsSync("dist/index.html"))(
  "production entry point serves bundled UI, authenticated API and WebSocket on one port",
  async () => {
    const db = await MongoMemoryReplSet.create({
      binary: { version: "7.0.24" },
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    const probe = createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    const port = (probe.address() as { port: number }).port;
    await new Promise((resolve) => probe.close(resolve));
    const url = "http://127.0.0.1:" + port;
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "server/src/main.ts"],
      {
        windowsHide: true,
        env: {
          ...process.env,
          NODE_ENV: "production",
          PORT: String(port),
          MONGODB_URI: db.getUri("smoke"),
          JWT_SECRET: randomBytes(40).toString("hex"),
          ENABLE_LLM: "false",
          BIND_HOST: "127.0.0.1",
        },
      },
    );
    const socket = io(url, {
      autoConnect: false,
      transports: ["websocket"],
      reconnection: false,
    });
    try {
      await expect
        .poll(
          () =>
            fetch(url + "/health")
              .then((r) => r.ok)
              .catch(() => false),
          { timeout: 30000 },
        )
        .toBe(true);
      const html = await (await fetch(url)).text();
      const bundle = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
      expect(bundle).toBeTruthy();
      expect((await fetch(url + bundle)).status).toBe(200);
      const post = async (path: string, body: object, token = "") => {
        const res = await fetch(url + path, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify(body),
        });
        expect(res.ok).toBe(true);
        return res.json();
      };
      const { token } = await post("/auth/register", {
        email: "smoke@example.test",
        password: randomBytes(16).toString("hex"),
        displayName: "Smoke test",
      });
      const { code } = await post("/rooms", { teamName: "Smoke XI" }, token);
      socket.auth = { token };
      socket.connect();
      expect(
        (await socket.timeout(5000).emitWithAck("room:join", { code })).ok,
      ).toBe(true);
    } finally {
      socket.disconnect();
      if (child.exitCode === null && child.signalCode === null) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
      await db.stop();
    }
  },
  90000,
);
