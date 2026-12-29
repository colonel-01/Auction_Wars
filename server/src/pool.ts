import type { Player, Role } from "./game-engine";
const first =
  "Aarav Rishi Jai Parth Arjun Kunal Ishaan Vivaan Rohan Neil Samar Kabir".split(
    " ",
  );
const last =
  "Rao Sen Kapoor Joshi Malik Das Bose Shah Gill Patel Rana Sethi".split(" ");
const roles: Role[] = [
  "BAT",
  "BOWL",
  "WK",
  "AR",
  "BAT",
  "BOWL",
  "BAT",
  "BOWL",
  "AR",
  "WK",
  "BAT",
  "BOWL",
];
export const pool: Player[] = Array.from({ length: 120 }, (_, i) => {
  const role = roles[i % 12],
    power = 61 + ((i * 23 + Math.floor(i / 12) * 7) % 38);
  return {
    id: "p" + i,
    name: first[i % 12] + " " + last[(Math.floor(i / 12) + i) % 12],
    role,
    batting: role === "BOWL" ? 12 + ((i * 11) % 38) : power,
    bowling:
      role === "AR"
        ? 60 + ((i * 17) % 36)
        : role === "BOWL"
          ? power
          : 8 + ((i * 7) % 28),
    basePrice: power >= 90 ? 200 : power >= 75 ? 100 : 50,
    soldPrice: null,
  };
});
export function shuffle<T>(input: T[], random = Math.random) {
  const copy = input.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
