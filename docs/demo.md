# Auction Wars · demo and interview guide

## A three-minute walkthrough

1. Open [Practice](http://127.0.0.1:3000/#demo). Point out the player's role, base price and scout target. Set a maximum in lakhs, bid on the player, and show that only the winning amount is deducted. Pass on the next lot. Auto-play the rest, expand the winning squad and show its most expensive purchase. This uses the same pure engine but never writes to a live room.
2. Exit practice. Sign in, create a room and share its six-character code with a second manager in another browser profile. Choose three AI opponents with different strategies. Ready up, then have the host start.
3. Bid from both windows. Watch both countdowns use the same deadline. Pause, refresh the second window and resume. Let a lot settle. Show the new owner, remaining purse, commentary and aggregate agent metrics. Use History to reopen the room.
4. For reliability evidence, show the [process restart test](../server/test/restart.test.ts), [load results](evals/load.json) and [strategy comparison](evals/README.md).

## Interview questions

**Can two bids win?** The room queue orders requests; the engine validates against the current leader and deadline. MongoDB compares the stored version in the write filter. A settlement updates the player, purse, squad and next lot together. A retry with the same key returns the accepted sequence; a key reused for a different bid fails.

**Why pass time into the engine?** Tests can submit a bid exactly one millisecond before expiry, or exactly at expiry, with no sleeps. Practice and simulation advance virtual time. Only the server supplies live time.

**What if the server disappears?** The database retains the deadline, not an in-memory countdown. On restart the runner rebuilds live timers and settles expired lots. Paused rooms keep their stored milliseconds. Clients rejoin with a token and receive a fresh snapshot.

**What does the model control?** A proposed ceiling and short explanation, never a purse or a sale. The server clamps output, applies a 1.5-second timeout and uses local strategies on failure. Every real bid goes through the same validated path. Agent activity exposes totals, not competing teams' private valuation data.

**How do you know the agents work?** Over 200 seeded rule-based auctions, Balanced won 117 and fielded eligible squads in every run. This measures the current scoring rules and opponent mix, not human performance. A separate paid comparison checks model-assisted bids. A fallback-only run cannot demonstrate model quality.

**Why one server?** A single process owns timers and Socket.IO broadcasts. To scale out, add distributed timer ownership with fencing, cross-instance message delivery and recovery tests. Redis transport alone would not prevent duplicate timer work.

## Resume wording backed by measurements

- Built a real-time cricket auction app in React and TypeScript with Socket.IO, MongoDB version checks, idempotent bids and crash recovery.
- Tested 20 concurrent bidders across 50 contested lots (1,000 bid requests), observing zero duplicate sales in the local run.
- Compared three bidder strategies over 200 seeded auctions; added structured model valuations, spending limits, fallback handling and per-room telemetry.
