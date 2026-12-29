import type { AuctionState, results } from "./game-engine";
export const personas = ["Star chaser", "Moneyball", "Balanced"] as const;
export type Persona = (typeof personas)[number];
export type Seat = {
  userId: string;
  teamName: string;
  ready: boolean;
  isBot: boolean;
  persona?: Persona;
};
export type Bid = {
  teamId: string;
  amount: number;
  lotIndex: number;
  seq: number;
  idempotencyKey: string;
  createdAt: number;
};
export type Room = {
  code: string;
  hostId: string;
  participants: Seat[];
  state: AuctionState;
  version: number;
  bids: Bid[];
  result?: ReturnType<typeof results>;
  completedAt?: number;
};
export type Snapshot = Omit<Room, "bids"> & {
  bids: Omit<Bid, "idempotencyKey">[];
  seq: number;
  serverTime: number;
};
