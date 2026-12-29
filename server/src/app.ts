import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createServer } from "node:http";
import { randomInt, randomUUID } from "node:crypto";
import { Server } from "socket.io";
import { z } from "zod";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "./config";
import { Auction, Decision, PlayerModel, User } from "./db";
import { metrics } from "./agents/metrics";
import mongoose from "mongoose";
import { check, Failure, read, Runner, snapshot } from "./runner";
import { createAuction } from "./game-engine";
import { personas, type Seat } from "./contracts";
import { advice, tools } from "./agents/strategy";

const name = z.string().trim().min(2).max(24);
const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z
    .string()
    .min(8)
    .max(72)
    .refine((p) => Buffer.byteLength(p) <= 72),
});
const roomCode = z
  .string()
  .toUpperCase()
  .regex(/^[A-Z0-9]{6}$/);
const team = z.object({ teamName: name });
const join = z.object({ code: roomCode });
function auth(token: unknown) {
  try {
    return z
      .object({ sub: z.string().regex(/^[a-f0-9]{24}$/), exp: z.number() })
      .parse(
        jwt.verify(z.string().parse(token), config.JWT_SECRET, {
          algorithms: ["HS256"],
        }),
      );
  } catch {
    throw new Failure("UNAUTHORIZED");
  }
}
const requireAuth: RequestHandler = (req, res, next) => {
  res.locals.id = auth(req.headers.authorization?.replace(/^Bearer /, "")).sub;
  next();
};
function errorCode(e: unknown) {
  if (e instanceof Failure) return e.message;
  if (e instanceof z.ZodError) return "INVALID_INPUT";
  if ((e as any)?.code === 11000) return "ALREADY_EXISTS";
  if ((e as any)?.status === 400) return "INVALID_JSON";
  console.error(e);
  return "SERVER_ERROR";
}
const seat = (userId: string, teamName: string): Seat => ({
  userId,
  teamName,
  isBot: false,
  ready: false,
});
export function createApp() {
  const app = express(),
    http = createServer(app),
    io = new Server(http, { maxHttpBufferSize: 8192 });
  const runner = new Runner((room, name, payload) => {
    if (name === "state:snapshot" || name === "lobby:updated") {
      for (const sid of io.sockets.adapter.rooms.get(room) ?? []) {
        const member = io.sockets.sockets.get(sid);
        if (member) member.data.seq = (payload as { seq: number }).seq;
      }
    }
    io.to(room).emit(name, payload);
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { "upgrade-insecure-requests": null },
      },
    }),
    express.json({ limit: "8kb" }),
  );
  app.get("/health", (_, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok });
  });
  app.use(express.static("dist"));
  const throttle = rateLimit({
    windowMs: 60000,
    limit: 60,
    message: { error: "RATE_LIMIT" },
  });
  for (const register of [true, false]) {
    app.post(
      register ? "/auth/register" : "/auth/login",
      throttle,
      async (req, res) => {
        const { email, password } = credentials.parse(req.body);
        const user = register
          ? await User.create({
              email,
              displayName: name.parse(req.body.displayName),
              passwordHash: await bcrypt.hash(password, 11),
            })
          : await User.findOne({ email });
        check(
          user &&
            (register || (await bcrypt.compare(password, user.passwordHash))),
          "INVALID_CREDENTIALS",
        );
        res.json({
          token: jwt.sign({}, config.JWT_SECRET, {
            subject: String(user._id),
            expiresIn: "7d",
          }),
        });
      },
    );
  }
  app.use(requireAuth);
  app.get("/auth/me", async (_, res) => {
    const user = await User.findById(res.locals.id).select("email displayName");
    check(user, "UNAUTHORIZED");
    res.json(user);
  });
  app.get("/players", async (_, res) => {
    res.json(await PlayerModel.find().select("-_id -__v"));
  });
  app.post("/rooms", throttle, async (req, res) => {
    const { teamName } = team.parse(req.body),
      hostId = res.locals.id;
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const code = Array.from(
      { length: 6 },
      () => chars[randomInt(chars.length)],
    ).join("");
    await Auction.create({
      code,
      hostId,
      participants: [seat(hostId, teamName)],
      version: 0,
      state: createAuction([], []),
      bids: [],
    });
    res.json({ code });
  });
  app.post("/rooms/join", throttle, async (req, res) => {
    const { code, teamName } = join.merge(team).parse(req.body);
    const r = await read(code);
    if (!r.participants.some((p) => p.userId === res.locals.id))
      await runner.lobby(code, (m) => {
        if (!m.some((p) => p.userId === res.locals.id))
          m.push(seat(res.locals.id, teamName));
      });
    res.json({ code });
  });
  app.get("/rooms/:code", async (req, res) => {
    res.json(
      snapshot(await read(roomCode.parse(req.params.code), res.locals.id)),
    );
  });
  app.get("/rooms/:code/metrics", async (req, res) => {
    const code = roomCode.parse(req.params.code);
    check(
      await Auction.exists({ code, "participants.userId": res.locals.id }),
      "NOT_MEMBER",
    );
    const rows = await Decision.find({ auctionId: code })
      .select("latencyMs tokens costUsd fallbackUsed -_id")
      .lean();
    res.json(metrics(rows));
  });
  app.get("/rooms/:code/bids", async (req, res) => {
    const r = await read(roomCode.parse(req.params.code), res.locals.id);
    res.json(r.bids.map(({ idempotencyKey, ...rest }) => rest));
  });
  app.get("/auctions/:id/results", async (req, res) => {
    const r = await read(roomCode.parse(req.params.id), res.locals.id);
    check(r.result, "NOT_COMPLETE");
    res.json(r.result);
  });
  app.get("/history", async (_, res) => {
    const rows = await Auction.find({ "participants.userId": res.locals.id })
      .sort({ updatedAt: -1 })
      .select(
        "code state.status participants completedAt result.winnerTeamId result.ranking.id result.ranking.name result.ranking.rating result.ranking.eligible",
      )
      .lean();
    res.json(rows);
  });
  const errors: ErrorRequestHandler = (e, req, res, next) => {
    const error = errorCode(e);
    res
      .status(
        error === "UNAUTHORIZED"
          ? 401
          : error === "SERVER_ERROR"
            ? 500
            : error === "NOT_MEMBER"
              ? 403
              : 400,
      )
      .json({ error });
  };
  app.use(errors);
  io.use((socket, next) => {
    try {
      socket.data.user = auth(socket.handshake.auth.token);
      next();
    } catch {
      next(Error("UNAUTHORIZED"));
    }
  });
  io.on("connection", (socket) => {
    const { sub: id, exp } = socket.data.user;
    let code = "",
      period = 0,
      count = 0;
    function handle(name: string, fn: (data: unknown) => Promise<unknown>) {
      socket.on(name, async (data, ack) => {
        try {
          check(Date.now() < exp * 1000, "UNAUTHORIZED");
          if (Date.now() > period) {
            period = Date.now() + 1000;
            count = 0;
          }
          check(++count <= 15, "RATE_LIMIT");
          check(code || name === "room:join", "JOIN_FIRST");
          const result = await fn(data);
          if (typeof ack === "function") ack({ ok: true, result });
        } catch (e) {
          const error = errorCode(e);
          if (name === "auction:bid")
            socket.emit("bid:rejected", {
              code,
              error,
              seq: socket.data.seq ?? 0,
            });
          if (typeof ack === "function") ack({ ok: false, error });
        }
      });
    }
    async function sync() {
      const r = await read(code, id);
      socket.data.seq = r.state.seq;
      socket.emit("state:snapshot", snapshot(r));
      if (r.state.current)
        socket.emit("scout:advice", {
          message: advice(tools(r.state, id)),
          seq: r.state.seq,
          code,
        });
    }
    handle("room:join", async (raw) => {
      const target = join.parse(raw).code;
      await read(target, id);
      if (code) {
        await socket.leave(code);
        await socket.leave(code + ":" + id);
      }
      code = target;
      await socket.join([code, code + ":" + id]);
      await sync();
    });
    handle("state:sync", sync);
    handle("lobby:set_team", (raw) =>
      runner.lobby(code, (m) => {
        m.find((p) => p.userId === id)!.teamName = team.parse(raw).teamName;
      }),
    );
    handle("lobby:ready", (raw) =>
      runner.lobby(code, (m) => {
        m.find((p) => p.userId === id)!.ready = z
          .object({ ready: z.boolean() })
          .parse(raw).ready;
      }),
    );
    handle("lobby:bot", (raw) =>
      runner.lobby(code, (m, host) => {
        check(id === host, "HOST_ONLY");
        const data = z
          .union([
            z.object({ remove: z.string() }),
            z.object({ persona: z.enum(personas) }),
          ])
          .parse(raw);
        if ("remove" in data) {
          const index = m.findIndex((p) => p.isBot && p.userId === data.remove);
          check(index >= 0, "UNKNOWN_TEAM");
          m.splice(index, 1);
        } else {
          const names = [
            "Bengal Tigers",
            "Pune Comets",
            "Coastal Kings",
            "Jaipur Foxes",
            "Deccan Hawks",
            "Delhi Storm",
            "Surat Sharks",
            "Kochi Knights",
            "Mumbai Heat",
            "Hyderabad Sun",
            "Chennai Stars",
          ];
          m.push({
            userId: randomUUID(),
            teamName: names.find(
              (n) =>
                !m.some((p) => p.teamName.toLowerCase() === n.toLowerCase()),
            )!,
            ready: true,
            isBot: true,
            persona: data.persona,
          });
        }
      }),
    );
    handle("auction:bid", (raw) => runner.bid(code, id, raw));
    handle("auction:start", () => runner.control(code, id, "START_AUCTION"));
    handle("auction:pause", () => runner.control(code, id, "PAUSE"));
    handle("auction:resume", () => runner.control(code, id, "RESUME"));
  });
  return {
    app,
    http,
    io,
    runner,
    async close() {
      await runner.close();
      await io.close();
    },
  };
}
