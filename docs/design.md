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