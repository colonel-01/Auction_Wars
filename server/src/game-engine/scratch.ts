import { AuctionState } from "./types";
import { createAuction } from "./auction";
import { applyAction } from "./auction";
const state: AuctionState = {
  status: "LOBBY",
  teams: {
    t1: {
      id: "t1",
      name: "Mumbai Strikers",
      ownerId: "u1",
      purse: 10000,
      squad: [],
    },
    // add a second team, t2
    t2: {
      id: "t2",
      name: "Delhi Daredevils",
      ownerId: "u2",
      purse: 10000,
      squad: [],
    },
  },
  lots: [
    // add one Player object. Check which fields the type forces you to write.
    {
      id: "1",
      name: "Mukesh Amit Jain",
      role: "BAT",
      batting: 80,
      bowling: 20,
      basePrice: 200,
      soldPrice: null,
    },
    {
      id: "2",
      name: "Viv Shah",
      role: "AR",
      batting: 70,
      bowling: 75,
      basePrice: 100,
      soldPrice: null,
    },
    {
      id: "3",
      name: "Anil Roy",
      role: "WK",
      batting: 75,
      bowling: 10,
      basePrice: 50,
      soldPrice: null,
    },
  ],
  lotIndex: -1,
  current: null,
  version: 0,
  seq: 0,
};

const auctionState = createAuction(Object.values(state.teams), state.lots);

auctionState.teams["t1"].purse = 1;
auctionState.teams["t1"].squad.push("p1");
console.log(auctionState.teams["t1"].purse, auctionState.teams["t1"].squad);

const res = applyAction(state, { type: "START_AUCTION", now: 1_000_000 });
console.log(state.status); // LOBBY (old state untouched)
if (res.ok) console.log(res.state.status); // BIDDING (new state)// must print 10000 []

function started(): AuctionState {
  const s = createAuction(Object.values(state.teams), state.lots); // your arrays from the top of the file
  const r = applyAction(s, { type: "START_AUCTION", now: 1_000_000 });
  if (!r.ok) throw new Error("setup failed");
  return r.state; // endsAt = 1_015_000
}

const bid = (
  state: AuctionState,
  teamId: string,
  amount: number,
  now: number,
) => applyAction(state, { type: "PLACE_BID", teamId, amount, now });

const r1 = bid(started(), "t1", 200, 1_001_000);
console.log(r1.ok, r1.ok ? r1.state.current?.highBid : r1.error); // true 200
// copy test with its own throwaway input
{
  const input = [
    {
      id: "t9",
      name: "Test",
      ownerId: "u9",
      purse: 10_000,
      squad: [] as string[],
    },
  ];
  const a = createAuction(input, state.lots);
  input[0].purse = 1;
  input[0].squad.push("p1");
  console.log(a.teams["t9"].purse, a.teams["t9"].squad); // must print 10000 []
}
