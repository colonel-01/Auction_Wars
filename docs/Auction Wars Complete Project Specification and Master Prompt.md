# Auction Wars: Complete Project Specification and Master Prompt

A real-time multiplayer cricket auction game with an agentic AI layer. Prepared 29 December 2026. Use sections 1 to 16 as your reference, and section 17 as the prompt to paste into any AI assistant so it understands the project and how you want to be helped.

## 1. Project at a glance

- **What it is:** a private-room auction inspired by the IPL. 5 to 10 players each own a franchise with a ₹100 Cr purse, bid live on fictional cricketers, and try to build the strongest squad within budget.
- **Why it exists:** a resume project for SDE roles with an applied-AI / agent-orchestration focus. It shows concurrency, real-time systems, server-authoritative design, and a multi-agent layer with evals.
- **How you are building it:** you write the code yourself. The AI assistant mentors: hints first, review your code, show full solutions only when you are stuck.
- **Skills status:** Socket.IO is new to you. Redis and BullMQ are optional hardening steps near the end.
- **Timeline:** 8 weeks, 56 days, tracked in `Auction_Wars_Project_Plan.xlsx`.
- **Current status:** Week 2. Done: `types.ts`, `rules.ts` (fix needed, see section 15), `createAuction`, `START_AUCTION`. In progress: Day 10, `PLACE_BID` (tests first).

## 2. Game rules

1. Money is stored as **integer lakhs** (100 lakh = 1 Cr). Starting purse is 10,000 (₹100 Cr). Never use decimals.
2. Players (fictional cricketers) are auctioned one at a time. Each is a **lot**.
3. Each lot has a base price. The first bid must be at least the base price.
4. Later bids must beat the current bid by the minimum increment: **20 lakh** while the current bid is under 500 (₹5 Cr), **25 lakh** from 500 up.
5. A team cannot outbid itself, cannot bid more than its remaining purse, and must send a whole positive number.
6. A lot starts with a **15 second** timer. Any accepted bid sets the timer to at least **10 seconds** from the bid (it never shortens the timer).
7. When the timer reaches zero: highest bidder wins, the price is deducted from their purse, and the player joins their squad. With no bids, the player is unsold.
8. A player can be sold only once. A purse can never go below zero.
9. The host can pause and resume. Remaining time is preserved exactly.
10. **Squad rules (added in Week 4, tunable):** squad size 11 to 15; minimum 3 BAT, 3 BOWL, 1 AR, 1 WK; a bid is blocked if it leaves too little purse to fill the remaining minimum slots at base price.
11. **Team rating (Week 5, tunable):** batting 35%, bowling 35%, all-rounding 20%, squad balance 10%.
12. The auction ends after the last lot. Results show squads, spend, most expensive buys, unsold players, ratings, and the winner.

## 3. Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | React + TypeScript, Vite | Standard, fast |
| Styling | Tailwind CSS | Quick, consistent UI |
| Client state | Zustand | Simple store for live auction state |
| REST data | TanStack Query | Caching and loading states |
| Backend | Node.js + Express + TypeScript | Familiar, same language everywhere |
| Real-time | Socket.IO | Rooms, events, auto-reconnect |
| Database | MongoDB Atlas + Mongoose | Flexible documents, replica set for transactions |
| Validation | zod | Runtime checks on all network input |
| Auth | bcrypt + JWT | Simple and standard |
| Tests | Vitest | Fast, TypeScript-friendly |
| AI | LLM API with tool calling | Agent layer |
| Load testing | k6 or a Node script | Real numbers for the resume |
| Optional | Redis, BullMQ | Hardening only if time allows |

## 4. Architecture

```
React client  <--HTTP + WebSocket-->  Express + Socket.IO server
                                          |
                         +----------------+----------------+
                         |                |                |
                   game-engine/      MongoDB         agents/
                (pure TypeScript)   (persistence)   (bidders, scout,
                                                     commentator)
```

**Key principle:** the game engine is pure TypeScript with no imports from Express, Socket.IO or Mongoose, and it never reads the clock. The server is a thin shell around it.

**The bid pipeline (what you explain in interviews):**

1. A client (human or agent) emits `auction:bid` with an amount and an idempotency key.
2. The server authenticates the socket and validates the payload with zod.
3. The server loads the current state and calls `applyAction(state, { type: 'PLACE_BID', ... now })`.
4. The engine validates every rule and returns a new state plus events, or an error code.
5. The server persists the change with an atomic, version-checked update. A stale version is rejected.
6. The accepted bid is written to the audit log.
7. The server broadcasts the events to the room and reschedules the lot timer from the new `endsAt`.
8. At expiry the server calls `applyAction(state, { type: 'TICK', now })`, which settles the lot atomically.

## 5. Game engine contract

These are your current types. The engine exposes one function: `applyAction(state, action): Result`.

```ts
export type Role = 'BAT' | 'BOWL' | 'AR' | 'WK';
export type Status = 'LOBBY' | 'BIDDING' | 'PAUSED' | 'COMPLETE';

export interface Player {
  id: string; name: string; role: Role;
  batting: number; bowling: number;
  basePrice: number;            // lakhs
  soldPrice: number | null;
}

export interface Team {
  id: string; name: string; ownerId: string;
  purse: number;                // lakhs
  squad: string[];              // player ids
}

export interface AuctionState {
  status: Status;
  teams: Record<string, Team>;
  lots: Player[];
  lotIndex: number;             // -1 = no lot started yet
  current: null | {
    playerId: string;
    highBid: number;
    highTeamId: string | null;
    endsAt: number;             // epoch ms, meaningful while BIDDING
    remainingMs: number | null; // set only while PAUSED
  };
  version: number;              // +1 on every change
  seq: number;                  // +1 per state change, for client gap detection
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
  | { type: 'AUCTION_COMPLETE' }
  | { type: 'AUCTION_PAUSED'; remainingMs: number }
  | { type: 'AUCTION_RESUMED'; endsAt: number };

export type ErrorCode =
  | 'NOT_LOBBY' | 'NO_TEAMS' | 'NO_LOTS'
  | 'NOT_BIDDING' | 'UNKNOWN_TEAM' | 'INVALID_AMOUNT' | 'LOT_EXPIRED'
  | 'ALREADY_HIGHEST' | 'BID_TOO_LOW' | 'INSUFFICIENT_PURSE'
  | 'NOT_PAUSED' | 'UNKNOWN_ACTION';

export type Result =
  | { ok: true; state: AuctionState; events: GameEvent[] }
  | { ok: false; error: ErrorCode };
```

**Engine rules (never break these):**

- No `Date.now()`, `Math.random()` or `setTimeout` inside `game-engine/`. Time arrives through `action.now`; randomness (lot order) is decided by the caller.
- Never mutate the input state. Build new objects with spreads, and copy nested objects when they change (a sold lot changes a team’s purse and squad).
- Validation order for `PLACE_BID`: status, team exists, amount valid, lot not expired, not already highest, meets minimum, affordable.
- `TICK` before `endsAt` is not an error: return the same state and no events.
- Bugs throw. Rejected player actions return an error code.
- Invariants to test: purse never below 0; a player is in at most one squad; bids strictly increase; a lot settles exactly once.

## 6. Folder structure

```
auction-wars/
├── docs/            design.md, agents.md, evals/
├── client/src/      components/ pages/ hooks/ store/ services/ socket/
└── server/src/
    ├── config/      env + zod-validated config
    ├── game-engine/ types.ts rules.ts auction.ts index.ts   (pure)
    ├── agents/      bidder/ scout/ commentator/ orchestrator/ tools/
    ├── models/      Mongoose models
    ├── routes/ controllers/ middleware/
    ├── sockets/     auth, lobby, auction handlers
    ├── services/    room, auction runner, timers
    └── simulation/  headless bot-vs-bot harness
```

## 7. Database models (MongoDB)

- **User:** email, passwordHash, displayName, createdAt.
- **Player:** name, role, batting, bowling, basePrice (seeded, \~60 fictional players).
- **Room:** code (6 chars, unique), hostId, status, participants\[{userId, teamName, ready, isBot}\], settings.
- **Auction:** roomId, state snapshot (the engine state), version, createdAt, completedAt.
- **Bid (audit log):** auctionId, seq, lotIndex, teamId, amount, idempotencyKey, createdAt.
- **AuctionResult:** auctionId, squads, spend, ratings, winnerTeamId.
- **AgentDecision:** auctionId, agent, persona, input summary, decision, reasoning, latencyMs, tokens, costUsd, fallbackUsed.

## 8. REST API

| Endpoint | Purpose |
| --- | --- |
| POST /auth/register, /auth/login | Create account, get JWT |
| GET /auth/me | Current user |
| POST /rooms | Create room, returns code |
| POST /rooms/join | Join by code |
| GET /rooms/:code | Room details |
| GET /rooms/:code/bids | Bid history |
| GET /auctions/:id/results | Final results |
| GET /history | My past auctions |
| GET /players | Player pool |

All request bodies are validated with zod. Protected routes use a `requireAuth` middleware.

## 9. Socket events

**Client to server:** `room:join`, `lobby:set_team`, `lobby:ready`, `auction:start` (host only), `auction:bid` {amount, idempotencyKey}, `auction:pause`, `auction:resume`, `state:sync`.

**Server to client:** `lobby:updated`, `lot:started`, `bid:accepted`, `bid:rejected` {error}, `lot:sold`, `lot:unsold`, `auction:paused`, `auction:resumed`, `auction:complete`, `state:snapshot`, `commentary:new`, `scout:advice`.

Every server event carries `seq`. Sockets authenticate with the JWT in the handshake. Each room is a Socket.IO room named by its code.

## 10. Concurrency, timers, reconnection

- **Server-authoritative:** clients send intentions; the server decides. Clients never send prices as truth or compute winners.
- **Concurrency (Week 4):** start by processing one room’s actions sequentially (a per-room queue). Then add a `version` field and update with `findOneAndUpdate({ _id, version }, ...)`; if nothing matches, the bid was based on stale state and is rejected. Idempotency keys stop retries from double-applying.
- **Settlement:** player ownership, purse deduction and sold status change together. Use a MongoDB transaction only here, not per bid.
- **Timers:** the client renders a countdown from the server’s `endsAt`, with a clock-offset correction. The server schedules a timeout from `endsAt`. On restart it reloads LIVE auctions and rebuilds timers; already-expired lots settle immediately.
- **Reconnection:** on reconnect the client requests `state:sync` and receives a full snapshot. Sequence numbers let it detect missed events and re-sync.
- **Proof:** a script with 20 simultaneous bot bidders, run 50 times, asserting one winner, no negative purse, and no double sale.

## 11. Agent layer

**Principle:** agents are clients. They use the same bid path as humans, so the server validates everything. LLM output is untrusted input.

| Agent | Job |
| --- | --- |
| Bidder agents | AI franchises with personas: star-chaser, moneyball value hunter, balanced squad builder. Fill empty seats |
| Scout | Advises a human using real state (gaps, pacing, targets) |
| Commentator | Short live commentary on sales and bidding wars, asynchronous, never blocks bidding |
| Orchestrator | Starts and stops agents per room, enforces timeouts, cancels on pause or end |

**Tools exposed to agents:** `get_budget`, `get_squad_needs`, `get_player_stats`, `get_auction_state`, `place_bid`.

**Latency design:** lots last about 15 seconds, so an LLM cannot think on every bid. Before each lot, a background job asks the model for a **max valuation** per agent (structured JSON, validated with zod). During live bidding, agents use that number plus simple rules, with human-like delay jitter.

**Guardrails:** 1.5 second decision timeout then fallback to the heuristic bot; clamp to budget and squad rules; per-agent token budget; rate limits; retries with backoff; circuit breaker; stop bot-vs-bot infinite loops.

**Build order:** heuristic bot first (it is both the fallback and the eval baseline), then LLM valuation, then scout and commentator, then orchestrator.

## 12. Simulation and evals

- Because the engine is pure, a headless harness runs hundreds of auctions bot-vs-bot with no sockets and seeded randomness for reproducibility.
- Metrics: final team rating, spend efficiency, win rate per persona, heuristic versus LLM-assisted.
- Observability: log every agent decision with reasoning, latency, tokens, cost, fallback flag; report p50 and p95 latency and fallback rate.
- Output: CSV, charts, and a one-page findings write-up in `docs/evals/`.

## 13. Frontend

**Pages:** login/register, dashboard, create/join room, lobby, live auction, results, history and leaderboard.

**State:** one Zustand store for live auction state, fed by socket events through a single hook. TanStack Query for REST data. Show errors as toasts.

**Live auction UI:** player card, current bid and holder, countdown from `endsAt`, quick-increment bid buttons, activity feed, squad and purse panel, other teams’ purses, scout advice, commentary feed.

## 14. Testing strategy

- **Engine unit tests (Vitest):** 20+ cases, 90%+ coverage. Edge cases: equal bid, below increment, outbid yourself, insufficient purse, bid exactly at `endsAt` and 1 ms before, timer extension, sold, unsold, last lot, no double sale, input state not mutated.
- **Concurrency test:** 20 simultaneous bidders, 50 runs.
- **Reconnect and restart tests:** drop a client mid-auction; kill the server mid-countdown.
- **Agent tests:** mock the LLM; test fallback and guardrails.
- **Load test:** record max concurrent users, p95 bid latency, and double-sale count (target 0).

## 15. Roadmap and current status

| Week | Phase | Outcome |
| --- | --- | --- |
| 1 | Foundations and learning | Repo, TypeScript, Socket.IO chat, Mongo connection (done) |
| 2 | Engine and auth | Pure engine with tests, JWT auth |
| 3 | Lobby and live MVP | Rooms, sockets, bidding, rough UI |
| 4 | Concurrency and reliability | Audit log, versioning, reconnect, restart recovery, squad rules |
| 5 | Full UI and results | Polished UI, results, ratings, history |
| 6 | AI bidder agents | Heuristic bot, LLM valuation, guardrails |
| 7 | Scout, commentator, evals | Orchestrator, simulation, dashboard |
| 8 | Hardening and deploy | Load test, deploy, README, demo, interview prep |

**Where you are now (Week 2, Day 10):**

- Done: `types.ts`, `createAuction`, `START_AUCTION`, scratch test file.
- Fix needed in `rules.ts`: `getIncrement` should return 20 below 500 and 25 from 500 up (yours returned 50 and 100 with a 5000 threshold).
- Fix needed in `createAuction`: `lotIndex` must be `-1`.
- Fix needed in scratch file: first player’s `basePrice` should be 200 for the test table; add two more players for Day 11.
- Next: write the 14 `PLACE_BID` tests first, then `placeBid`.
- Cut order if time runs short: BullMQ, Redis, observability UI, commentator. Never cut: engine and tests, concurrency test, bidder agents with guardrails, evals, deployment, README.

## 16. Resume bullets and interview questions

**Resume bullets (replace X with real measured numbers):**

- Built a real-time multiplayer auction platform (React, TypeScript, Node, Socket.IO, MongoDB) with a server-authoritative, framework-free game engine and concurrency-safe bidding via versioned atomic updates.
- Designed a multi-agent system where LLM-powered bidder, scout and commentator agents act through tool calls under server-side validation, with latency-aware fallbacks.
- Created a simulation harness running N bot-vs-bot auctions to compare agent strategies; load-tested to X concurrent bidders with zero double-sales.

**Questions to prepare:** How did you prevent two bids from corrupting state? Why is the engine pure and why does it take `now` as input? How does the timer survive a server restart? What happens when a client reconnects mid-auction? How do you keep agents fast and safe? How do you know your agents are any good? Why did you choose (or skip) Redis and BullMQ?

## 17. Master prompt (copy and paste into any AI assistant)

```
You are my mentor and code reviewer for a project called Auction Wars. I write the code myself. Your job is to help me learn by building it.

PROJECT
A real-time multiplayer cricket auction game (React + TypeScript, Node/Express + TypeScript, Socket.IO, MongoDB/Mongoose, zod, Vitest). Players join private rooms, each franchise has a 100 Cr purse, and they bid live on fictional players. An agentic AI layer adds LLM bidder agents, a scout, a commentator and an orchestrator, with a bot-vs-bot simulation harness for evals. Target: SDE roles with applied AI (agent orchestration).

KEY DESIGN RULES
- The game engine in server/src/game-engine/ is pure TypeScript: no Express, Socket.IO or Mongoose imports, no Date.now(), no Math.random(), no setTimeout. Time comes in via action.now.
- Engine API: applyAction(state, action) returns { ok: true, state, events } or { ok: false, error: ErrorCode }. Never mutate input state; copy nested objects when they change.
- Money is integer lakhs (100 lakh = 1 Cr). Purse starts at 10,000. Increment: 20 below 500, else 25. Lot timer 15s; accepted bid extends to at least 10s remaining.
- Server is authoritative. Clients and AI agents are untrusted and use the same bid path.
- Concurrency: per-room sequential processing, then versioned findOneAndUpdate, idempotency keys, transactions only for settlement.
- Timers use server endsAt; rebuild timers from the database after restart.
- Redis and BullMQ are optional and come last.

MY CURRENT STATE
[Paste: current week/day, what is done, what I am working on, and any error messages.]

HOW TO HELP ME
1. Teach, do not dump. Give the task, hints and a way to check my work. Show full solution code only if I say I am stuck or ask for it.
2. When I paste code, review it: list real bugs first (with why), then design issues, then small style notes. Be specific about line-level problems.
3. Ask me to predict outputs before I run code.
4. Prefer small steps (15 to 60 minutes each) with a clear done-when check.
5. Point out violations of the engine rules above whenever you see them.
6. Keep explanations simple. I am a college student and some tools (Socket.IO, Redis, BullMQ, tool calling) are new to me.
7. Remind me what to commit and what to write in design.md when a step finishes.
8. If my request is ambiguous, answer the most likely meaning first, then ask one short question.

OUTPUT STYLE
Short sections, small code snippets, tables only for comparisons. No long lectures.
```

## 18. Reusable task prompts

**Review my code**

```
Review this file for Auction Wars. First list real bugs, then rule violations of the pure-engine rules, then design concerns, then small notes. Do not rewrite the whole file; show only the lines that need to change.
[paste code]
```

**Debug an error**

```
I am on [week/day]. Running [command] from [folder] gives this error. Explain the cause in simple words, give me the smallest fix, and tell me how to confirm it worked.
[paste error and relevant code]
```

**Start the next day**

```
I finished [previous step]. Give me the task for [next step] using the hint-first style: what to build, hints without solutions, and a check I can run. Do not give the solution unless I ask.
```

**Design a feature**

```
I want to add [feature] to Auction Wars. Before any code, help me write the rules in plain English, the types or events it needs, the failure cases, and the tests I should write first. Respect the pure-engine rules.
```

**Interview practice**

```
Act as an interviewer for an SDE role with applied AI. Ask me one question at a time about Auction Wars (concurrency, timers, reconnection, agents, evals). After each answer, tell me what was strong, what was missing, and a better way to say it.
```

**Explain a concept simply**

```
Explain [concept] in the context of Auction Wars as if I am new to it. Use one small example from the project, then give me a 10 minute exercise to try.
```
