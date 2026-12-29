import mongoose, { Schema, model } from "mongoose";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pool } from "./pool";
import type { Room } from "./contracts";
const mixed = Schema.Types.Mixed;
export const User = model(
  "User",
  new Schema(
    {
      email: { type: String, required: true, unique: true },
      passwordHash: { type: String, required: true },
      displayName: { type: String, required: true },
    },
    { timestamps: true },
  ),
);
export const PlayerModel = model(
  "Player",
  new Schema(
    {
      id: { type: String, unique: true },
      name: String,
      role: String,
      batting: Number,
      bowling: Number,
      basePrice: Number,
      soldPrice: Number,
    },
    { id: false },
  ),
);
// One auction per room: keep the bid audit and snapshot in the same atomic write.
const bidSchema = new Schema(
  {
    teamId: String,
    amount: Number,
    lotIndex: Number,
    seq: Number,
    idempotencyKey: String,
    createdAt: Number,
  },
  { _id: false },
);
export const Auction = model<Room>(
  "Auction",
  new Schema<Room>(
    {
      code: { type: String, unique: true },
      hostId: String,
      participants: [mixed],
      state: mixed,
      version: Number,
      bids: [bidSchema],
      result: mixed,
      completedAt: Number,
    },
    { timestamps: true, versionKey: false },
  )
    .index({ "participants.userId": 1, completedAt: -1 })
    .index({ "state.status": 1 }),
);
export const Decision = model(
  "AgentDecision",
  new Schema(
    {
      auctionId: { type: String, index: true },
      agent: String,
      persona: String,
      input: mixed,
      decision: mixed,
      reasoning: String,
      latencyMs: Number,
      tokens: Number,
      costUsd: Number,
      fallbackUsed: Boolean,
    },
    { timestamps: true },
  ),
);
export async function connect(uri?: string, temporary = false) {
  let stop = async () => {};
  if (!uri) {
    if (process.env.NODE_ENV === "production")
      throw Error("MONGODB_URI required");
    const { MongoMemoryReplSet } = await import("mongodb-memory-server-core");
    const dbPath = resolve(".data/mongo");
    if (!temporary) mkdirSync(dbPath, { recursive: true });
    const repl = await MongoMemoryReplSet.create({
      binary: { version: "7.0.24" },
      instanceOpts: temporary ? [] : [{ dbPath, port: 27381 }],
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    uri = repl.getUri("auctionwars");
    stop = async () => {
      await repl.stop({ doCleanup: temporary, force: false });
    };
  }
  await mongoose.connect(uri);
  await Promise.all([
    User.init(),
    Auction.init(),
    PlayerModel.init(),
    Decision.init(),
  ]);
  await PlayerModel.bulkWrite(
    pool.map((p) => ({
      updateOne: {
        filter: { id: p.id },
        update: { $setOnInsert: p },
        upsert: true,
      },
    })),
  );
  return async () => {
    await mongoose.disconnect();
    await stop();
  };
}
