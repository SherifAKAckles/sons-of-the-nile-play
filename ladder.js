// The difficulty ladder: what a wave is allowed to be. One table, so a tuning pass
// is a change of numbers rather than a change of code, and so the shape of the
// whole climb can be read in one place.
//
// Two knobs only, both of them things a player feels directly:
//   tokens  how many enemies may be mid-attack at once. This is the real difficulty
//           dial in a brawler: six bodies that take turns is a fair fight, two that
//           swing together is not.
//   windup  a multiplier on every attack's warning. Held at 1.0 for now, because
//           the telegraphs were just rebuilt around these exact durations and
//           shortening them is a separate, measured decision.
export const TIERS = [
  { from: 1, tokens: 2, windup: 1.0 }, // teaching: two attackers, full warning
  { from: 9, tokens: 3, windup: 1.0 }, // three may commit at once
  { from: 17, tokens: 3, windup: 1.0 }, // more bodies, same warning
  { from: 25, tokens: 4, windup: 1.0 }, // the ceiling: four at once
];

export const TOKEN_CAP = 4;

export function difficultyFor(wave) {
  const w = Math.max(1, Math.floor(wave) || 1);
  let tier = TIERS[0];
  for (const t of TIERS) if (w >= t.from) tier = t;
  return { wave: w, tokens: Math.min(TOKEN_CAP, tier.tokens), windupScale: tier.windup };
}

// Every attack's warning, scaled for the wave. Never returns less than 85% of the
// authored wind-up, so no tier can quietly make a telegraph unreadable.
export function scaledWindup(base, wave) {
  const s = difficultyFor(wave).windupScale;
  return Math.max(base * 0.85, base * s);
}

// The assist toggle. A first-time player loses to the warning, not to the enemy:
// every reference game in the category is marked down for telegraphs a player could
// not read in time. Assist buys 35% more warning on every attack and changes
// nothing else. The shipped default stays at 1.0, so a run with assist off is
// bit-for-bit the run that was measured.
export const ASSIST_WINDUP = 1.35;

export function assistWindup(base, on) {
  return on ? base * ASSIST_WINDUP : base;
}
