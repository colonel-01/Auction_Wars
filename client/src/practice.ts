import {
  applyAction,
  createAuction,
  minimumBid,
  STARTING_PURSE,
  type AuctionState,
  type Action,
} from "../../server/src/game-engine";
import { pool, shuffle } from "../../server/src/pool";
import { tools, value, offer } from "../../server/src/agents/strategy";
import { personas } from "../../server/src/contracts";

export const practiceTeams = [
  "Your XI",
  "Pune Comets",
  "Surat Sharks",
  "Coastal Kings",
  "Kochi Knights",
].map((name, i) => ({
  id: String(i),
  ownerId: String(i),
  name,
  purse: STARTING_PURSE,
  squad: [] as string[],
}));
function step(s: AuctionState, action: Action) {
  const r = applyAction(s, action);
  if (!r.ok) throw Error(r.error);
  return r.state;
}
export function openPractice(random = Math.random) {
  return step(
    createAuction(practiceTeams, shuffle(pool.slice(0, 60), random)),
    { type: "START_AUCTION", now: 0 },
  );
}
// Virtual time only. A human ceiling of zero means pass; undefined means auto-play.
export function playLot(s: AuctionState, ceiling?: number) {
  if (!s.current) return s;
  const caps = practiceTeams.map((team, i) =>
    i === 0 && ceiling !== undefined
      ? ceiling
      : value(tools(s, team.id), personas[(i + 2) % 3]),
  );
  for (let turn = 0; turn < 80; turn++) {
    const min = minimumBid(s);
    const candidate = practiceTeams
      .map(
        (_, i) => practiceTeams[(i + s.lotIndex + turn) % practiceTeams.length],
      )
      .find((t) => t.id !== s.current!.highTeamId && caps[+t.id] >= min);
    if (!candidate) break;
    const bid = {
      teamId: candidate.id,
      amount: offer(min, caps[+candidate.id])!,
    };
    s = step(s, { type: "PLACE_BID", now: s.current!.endsAt - 9000, ...bid });
  }
  return step(s, { type: "TICK", now: s.current!.endsAt });
}
