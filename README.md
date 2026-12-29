# Auction Wars

Private, real-time cricket auctions for 5–10 franchises. Use friends, bots, or both. Each manager starts with ₹100 Cr. The server owns the auction clock, price and settlement.

![Auction Wars](client/public/stadium.png)

## Play locally

Quick tour: [play a practice auction](http://127.0.0.1:3000/#demo) after starting the app. No registration or API key is needed. Try a maximum bid, pass a lot, or auto-play straight to results. [Demo script and interview notes](docs/demo.md).

Use Node 22.13+ (tested with 22.23.4) and npm. From the repository root:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. The first start downloads a MongoDB 7.0.24 binary (roughly 600 MB on Windows) unless you configure a replica set. The development server binds to loopback. It builds the UI once on startup; restart after changes. Local data and a random signing key persist under the ignored .data directory. Keep port 27381 free for MongoDB. No API key required.

1. Register, create a room and choose a franchise name. Share the six-character code with signed-in friends on the same deployment. For local multiplayer, open additional browser profiles.
2. Add bots in the lobby to fill remaining seats. Mark every human ready. Only the host can start, pause or resume.
3. Bid via the displayed prices or enter a custom amount **in lakhs**. Watch the leader, timer, squad gaps and rival budgets. Close and reopen a room from Dashboard to resync.
4. Results rank complete squads first. Expand each team to see every purchase. History includes open rooms; Leaderboard compares eligible finishes across your rooms.

## Checks and experiments

| Command | What it does |
| --- | --- |
| npm run build | Strict TypeScript check and Vite production build |
| npm start | Serve the existing build, HTTP API and Socket.IO together |
| npm run smoke | Build and check production startup, assets, registration, room creation and WebSocket join against a disposable replica set |
| npm run model:check | Check Groq model availability without requesting a completion |
| npm run model:live | Test one GPT-OSS 120B valuation on Groq (may incur charges) |
| npm test | Vitest engine, agents, authenticated network and restart tests |
| npm run coverage | V8 engine coverage excluding the scratch exercise |
| npm run load | 20 simultaneous socket clients × 50 rounds on an isolated replica set |
| npm run simulate | Reproduce 200 seeded six-team auctions and write [evals](docs/evals/README.md) |

Tests and load runs create temporary replica sets, never reset the configured database. See [design](docs/design.md) for rule decisions, [agents](docs/agents.md) for optional paid valuation and [the original specification](docs/Auction%20Wars%20Complete%20Project%20Specification%20and%20Master%20Prompt.md) for project goals.

## Deploy

Push to a Git host and connect [render.yaml](render.yaml) as a Render Blueprint. Provide MONGODB_URI for a MongoDB Atlas database with a database name, dedicated read/write user and network access from the service. Keep secrets in environment settings, not Git. The blueprint generates a persistent JWT secret and serves the client and sockets on one origin. Use a single always-on instance: idle sleep delays settlement until recovery. Confirm /health, register two accounts in separate profiles, join by code, add three bots, bid and refresh during the countdown.

Alternatively set NODE_ENV=production, JWT_SECRET (at least 32 random characters), MONGODB_URI (replica set) and PORT, then run npm ci --include=dev, npm run build and npm start. Terminate HTTPS at a WebSocket-capable proxy. Rate limits are per source IP; configure trusted proxy hops for your actual topology before public traffic. See [.env.example](.env.example). Do not enable paid agents on an unrestricted public server without provider spending limits.

The readiness endpoint returns HTTP 503 if MongoDB is disconnected. The authenticated room metrics endpoint reports decision counts, p50/p95 latency, fallbacks, tokens and estimated spend. The live room refreshes the panel every 15 seconds; members never receive raw model prompts or private ceilings.

No Redis or BullMQ required. Multiple active application replicas need distributed timer ownership and a Socket.IO adapter; database version checks alone do not deliver events between replicas.
