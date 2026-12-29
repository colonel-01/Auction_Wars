# Evaluation findings

![Share of wins](wins.svg)

## Strategy baseline

200 deterministic seeds, six agents per game (two of each persona), 72 shuffled lots, ₹100 Cr per agent. A seeded random order selects the next willing bidder; time is advanced directly through the pure engine. All games produced an eligible winner. Win share counts the winning persona once per game; eligibility and ratings average over 400 team finishes per persona.

| Persona | Wins | Mean rating | Eligible | Mean spend |
| --- | ---: | ---: | ---: | ---: |
| Balanced | 117 | 80.84 | 100% | ₹96.26 Cr |
| Moneyball | 56 | 79.82 | 99.75% | ₹96.64 Cr |
| Star chaser | 27 | 70.65 | 17.25% | ₹86.59 Cr |

Balanced won 58.5% of games. Star chasers frequently failed squad eligibility despite spending less overall. A useful next experiment is to scale down the elite premium as remaining required slots rise. This baseline compares rule-based agents, not model quality or human play. The paid comparison is opt-in; no model performance is inferred from mocked responses.

## Contention

The [load run](load.json) uses 20 authenticated local Socket.IO clients in a synthetic room larger than the normal lobby cap. Across 50 single-lot auctions it measured 1,000 acknowledgements including rejected bids, with p95 910.2 ms and zero double sales. The test advances the stored deadline and races two settlement calls, asserting the highest bidder, purse bounds and ownership. This is a measured concurrency level, not a saturation limit or an internet latency guarantee.

[Per-team data](games.csv) · [Metrics and spend efficiency](summary.json) · [Method and optional model comparison](../agents.md)
