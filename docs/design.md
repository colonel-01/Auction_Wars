# Implemented rules and trade-offs

The December specification supersedes the original notes below. Those notes are preserved as a design history.

- One pass, 12 lots per franchise. Unsold players stay unsold. Every 12-player block has four batters, four bowlers, two all-rounders and two keepers.
- Monetary amounts are integer lakhs. Each lot opens for 15 seconds. An accepted bid preserves the greater of the old deadline and bid time plus 10 seconds. Exactly at the deadline is too late. Pause stores milliseconds, not a rounded number of seconds.
- Reserve the pool floor per required slot after a purchase. Remaining slots must accommodate role gaps. This prevents overspending but cannot guarantee that required players will remain available. Incomplete squads are ineligible; no eligible team means no winner.
- Score: mean of six best batting ratings (35%), five best bowling ratings (35%), two best all-rounders by mean skill (20%), and fraction of eight required roles covered (10%). Missing ratings score zero. Break ties by lower spend then stable team ID.
- One auction per room. Embed lobby, bid audit and result in a single MongoDB aggregate so a bid and snapshot cannot diverge. A per-room promise queue serializes actions and version-checked writes reject stale work. Only settlement uses a transaction. Sequence advances once per transition, including lobby changes. Same-transition events share a sequence.
- Clients join with a JWT and code. A bid includes the lot index as well as amount and idempotency key to prevent a delayed request buying the next player. Team identity and time come from the server. Accepted retries from the same team return the original sequence; conflicting key reuse fails.
- Live snapshots include the latest 30 bids. Full history is available via the room bids endpoint. Rejoin and sequence gaps trigger synchronization. A restart reloads bidding rooms and schedules from persisted deadlines. Only the overdue lot settles; the next player receives the full 15 seconds.

## Original working notes (historical)

## RULES

1.There will be N lots of players to be sold.
2.Each player can be sold once only and if no one bids that player reamins unsold and can be used at the end of the N lot . So a player can go for auction again only if it was unsold previously.

3.Each team has a purse of 100 Crores in INR.The purse limit is fixed it cant be increased.
The purse amount cant go below 0;

4.Once the bid starts , there will be a 15s timer for the teams to bid , if the time elapsed is more than 10s add 5s extra to the timer once any new team bids.

5.No team can outbid itself.No team can bid amount more than the leftover purse.

6.The player will be assigned to the team with the maximum placed bid.

7.Each player will have a base price . The team needs to bid same or above that only.


## NOUNS USED  : PLAYERS , TEAM , BID , AUCTION 
## VERBS USED : START , BID , TICK (time passe) ,PAUSE , RESUME

```
 export type Role = 'BAT' | 'BOWL' | 'A-R' | 'W-K'

 export interface Player{
    id: string;
    name : string;
    role : string;
    batting : number;
    bowling : number;
    base price : number;//in lakhs
 }

 export interface Team{
    id:string;
    name : string;
    owner_id : string;
    purse : number;
    squad : string[]
 }

 export type Status = 'LOBBY' | 'BIDDING' | 'PAUSED' | 'COMPLETE';

 export interface AuctionState {
    status : Status;
    teams : Record<string,Team>;
    lots : strings[];
    lostIndex : number;
    current: null | {
    playerId: string;
    highBid: number;
    highTeamId: string | null;
    endsAt: number;             // epoch ms
  };
    version: number;              // increments every change (used in Week 4)
    seq: number;                  // event sequence number

 }

 export type Action =
  | { type: 'START_AUCTION'; now: number }
  | { type: 'PLACE_BID'; teamId: string; amount: number; now: number }
  | { type: 'TICK'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number };

export type GameEvent =
  | { type: 'BID_ACCEPTED'; teamId: string; amount: number; endsAt: number }
  | { type: 'PLAYER_SOLD'; playerId: string; teamId: string; price: number }
  | { type: 'PLAYER_UNSOLD'; playerId: string }
  | { type: 'LOT_STARTED'; playerId: string; endsAt: number }
  | { type: 'AUCTION_COMPLETE' };

export type Result =
  | { ok: true; state: AuctionState; events: GameEvent[] }
  | { ok: false; error: 'NOT_LIVE' | 'BID_TOO_LOW' | 'INSUFFICIENT_PURSE' | 'ALREADY_HIGHEST' | 'LOT_EXPIRED' | 'UNKNOWN_TEAM' };

## INVARIANTS 
No team's purse is ever below 0.
A player appears in at most one squad.
The highest bid never exceeds that team's purse.
Bids on a lot strictly increase.
A lot settles exactly once.


Increment table, for example: under ₹5 Cr is +20 lakh, ₹5 Cr and above is +25 lakh.
Immutability: applyAction returns a new state and never mutates the old one.