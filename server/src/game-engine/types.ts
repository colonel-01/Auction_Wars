export type Role = 'BAT' | 'BOWL' | 'AR' | 'WK'

export interface Player{
    id : string;
    name : string;
    role : Role;
    batting:number;
    bowling : number;
    basePrice : number;
    soldPrice : number|null;
}

export interface Team{
    id: string;
    name : string;
    ownerId: string;
    purse : number;
    squad :string[];               // this is the array of player ids 
}

export type Status = 'LOBBY' | 'BIDDING' | 'PAUSED' | 'COMPLETE';

export interface AuctionState {
  status: Status;
  teams: Record<string, Team>;
  lots: Player[];
  lotIndex: number;
  current: null | {
    playerId: string;
    highBid: number;
    highTeamId: string | null;
    endsAt: number;               // epoch ms, only meaningful while BIDDING
    remainingMs: number | null;   // NEW: only set while PAUSED
  };
  version: number;
  seq: number;
}
         

 export type Action =
  | { type: 'START_AUCTION'; now: number }
  | { type: 'PLACE_BID'; teamId: string; amount: number; now: number }
  | { type: 'TICK'; now: number }
  | { type: 'PAUSE'; now: number ; }
  | { type: 'RESUME'; now: number ; };

export type GameEvent =
  | { type: 'BID_ACCEPTED'; teamId: string; amount: number; endsAt: number }
  | { type: 'PLAYER_SOLD'; playerId: string; teamId: string; price: number }
  | { type: 'PLAYER_UNSOLD'; playerId: string }
  | { type: 'LOT_STARTED'; playerId: string; endsAt: number }
  | { type: 'AUCTION_COMPLETE' }
  | { type: 'AUCTION_PAUSED'; remainingMs: number }
  | { type: 'AUCTION_RESUMED'; endsAt: number };

  export type ErrorCode =
  // START_AUCTION
  | 'NOT_LOBBY'            // auction already started or finished
  | 'NO_TEAMS'
  | 'NO_LOTS'
  // PLACE_BID
  | 'NOT_BIDDING'          // status is not BIDDING (lobby, paused, complete)
  | 'UNKNOWN_TEAM'
  | 'INVALID_AMOUNT'       // NaN, negative, or not an integer
  | 'LOT_EXPIRED'          // now >= endsAt
  | 'ALREADY_HIGHEST'      // can't outbid yourself
  | 'BID_TOO_LOW'          // below base price or highBid + increment
  | 'INSUFFICIENT_PURSE'   // amount > team's purse
  // PAUSE / RESUME
  | 'NOT_PAUSED'           // RESUME when not paused
  // anything else
  | 'UNKNOWN_ACTION';

export type Result =
  | { ok: true; state: AuctionState; events: GameEvent[] }
  | { ok: false; error: ErrorCode };