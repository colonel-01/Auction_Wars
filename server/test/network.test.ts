import { test, expect } from "vitest";
import { once } from "node:events";
import { io } from "socket.io-client";
import { createApp } from "../src/app";
import { connect, Auction } from "../src/db";
import { read } from "../src/runner";

test("private lobby, authentication, duplicate bids, reconnect, runner restart and history", async () => {
  const stop = await connect(undefined, true);
  let app = createApp();
  app.http.listen(0, "127.0.0.1");
  await once(app.http, "listening");
  const url = "http://127.0.0.1:" + (app.http.address() as any).port;
  const api = async (path: string, token = "", data?: object) => {
    const res = await fetch(url + path, {
      method: data ? "POST" : "GET",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
    });
    return res.json() as Promise<any>;
  };
  const socket = io(url, { autoConnect: false });
  try {
    const login = {
      displayName: "Host",
      email: "host@example.org",
      password: "example-123",
    };
    const { token } = await api("/auth/register", "", login);
    expect((await api("/auth/login", "", login)).token).toBeTruthy();
    const { _id: id } = await api("/auth/me", token);
    const { code } = await api("/rooms", token, { teamName: "Home" });
    const guest = (
      await api("/auth/register", "", { ...login, email: "guest@example.org" })
    ).token;
    expect((await api("/rooms/" + code, guest)).error).toBe("NOT_MEMBER");
    expect((await api("/rooms/" + code + "/metrics", guest)).error).toBe(
      "NOT_MEMBER",
    );
    await api("/rooms/join", guest, { code, teamName: "Guest" });
    const guestId = (await api("/auth/me", guest))._id;
    await expect(
      app.runner.control(code, guestId, "START_AUCTION"),
    ).rejects.toThrow("HOST_ONLY");
    await app.runner.lobby(code, (m) => {
      m[1].ready = true;
    });
    async function join() {
      socket.auth = { token };
      socket.connect();
      const snap = once(socket as any, "state:snapshot");
      expect(
        (await socket.timeout(4000).emitWithAck("room:join", { code })).ok,
      ).toBe(true);
      return (await snap)[0];
    }
    await join();
    const send = (event: string, payload = {}) =>
      socket.timeout(4000).emitWithAck(event, payload);
    for (let i = 0; i < 3; i++)
      expect((await send("lobby:bot", { persona: "Balanced" })).ok).toBe(true);
    await send("lobby:ready", { ready: true });
    expect((await send("auction:start")).ok).toBe(true);
    const bid = { lotIndex: 0, amount: 250, idempotencyKey: "once" };
    const a = await send("auction:bid", bid);
    expect(a.ok).toBe(true);
    expect(await send("auction:bid", bid)).toEqual(a);
    expect((await send("auction:bid", { ...bid, amount: 300 })).error).toBe(
      "KEY_REUSED",
    );
    await send("auction:pause");
    const metrics = await api("/rooms/" + code + "/metrics", token);
    expect(metrics.decisions).toBeGreaterThan(0);
    expect(metrics).not.toHaveProperty("input");
    expect(metrics).not.toHaveProperty("reasoning");
    socket.disconnect();
    const snap = await join();
    expect(snap.state.status).toBe("PAUSED");
    expect(snap.bids).toHaveLength(1);
    expect(snap.bids[0].idempotencyKey).toBeUndefined();
    await send("auction:resume");
    socket.disconnect();
    await app.close();
    const r = await read(code);
    r.state.lots = r.state.lots.slice(0, 1);
    r.state.current!.endsAt = Date.now() - 100;
    await Auction.updateOne({ code }, { $set: { state: r.state } });
    app = createApp();
    await app.runner.recover();
    await expect
      .poll(async () => (await read(code)).state.status)
      .toBe("COMPLETE");
    const end = await read(code);
    expect(end.state.teams[id].purse).toBe(9750);
    expect(end.result?.ranking[0].players).toHaveLength(1);
  } finally {
    socket.disconnect();
    await app.close();
    await stop();
  }
});
