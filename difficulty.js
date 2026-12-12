// Difficulty tiers. One table, so the fight can be retuned without touching the
// wave builder, and so EASY can be proven to be the shipped game rather than
// something that merely looks like it.
//
// EASY is all ones on purpose. Every knob here multiplies what the build already
// does, so a tier of 1 leaves the run bit-for-bit the run that was tuned and
// played. The test in tests/difficulty.test.mjs asserts that, which is what stops
// easy drifting the next time normal is tuned.
//
// Difficulty changes the fight, never the grind: nothing here touches technique
// XP, practice progress or unlocks.
export const TIERS = {
  easy: {
    id: "easy", name: "EASY",
    budget: 1,     // enemy per wave, a multiplier on the wave's own budget
    tokens: 0,     // extra foes allowed to swing at once
    spawn: 1,      // spawn interval multiplier
    live: 0,       // extra bodies allowed alive at once
    hp: 1, dmg: 1, windup: 1,
    blurb: "The fight as it is today.",
  },
  normal: {
    id: "normal", name: "NORMAL",
    budget: 1.35, tokens: 1, spawn: 0.8, live: 3,
    hp: 1.1, dmg: 1.15, windup: 0.92,
    blurb: "More of them, and one more swinging at a time.",
  },
  brutal: {
    id: "brutal", name: "BRUTAL",
    budget: 1.9, tokens: 2, spawn: 0.62, live: 6,
    hp: 1.3, dmg: 1.35, windup: 0.85,
    blurb: "A crowd that does not wait its turn.",
  },
};

export const DEFAULT_TIER = "normal";
export const TOKEN_CAP_TIER = 6;

export function tierFor(id) {
  return TIERS[id] || TIERS[DEFAULT_TIER];
}

export function budgetFor(base, id) {
  return base * tierFor(id).budget;
}

export function tokensFor(baseTokens, id) {
  return Math.min(TOKEN_CAP_TIER, baseTokens + tierFor(id).tokens);
}

export function spawnGap(base, id) {
  return base * tierFor(id).spawn;
}

export function liveCapFor(base, id) {
  return base + tierFor(id).live;
}

export function hpFor(base, id) {
  return Math.round(base * tierFor(id).hp);
}

export function dmgFor(base, id) {
  return base * tierFor(id).dmg;
}

export function windupForTier(base, id) {
  // The floor is the same one the ladder already refuses to go under: no tier may
  // make a telegraph unreadable.
  return Math.max(base * 0.85, base * tierFor(id).windup);
}
