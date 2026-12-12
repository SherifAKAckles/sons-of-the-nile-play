// How much enemy the game sends at each wave, and how much warning a first-timer gets.
// Wave 1 is a lesson, not a fight: two enemies, and their wind-up is long enough to read.

export const WAVES = {
  firstBudget: 2, // wave 1: two raiders, so the tell can be learned before it kills you
  budgetBase: 2.2,
  budgetPerWave: 1.9,
  budgetPerTwenty: 7,
  maxStep: 1.6, // no wave may add more enemy than this in one go
  firstWaveWindup: 0.85, // seconds; the raider's normal wind-up is 0.58
};

// The opening waves, written out rather than generated: body count climbs by one
// and each new kind gets a wave of its own to be learned in. Wave 2 used to be six
// bodies with two new kinds at once, straight after a two-raider lesson, and two
// separate playtest runs died there.
export const LADDER = {
  1: ["raider", "raider"],
  2: ["raider", "raider", "scout"],
  3: ["raider", "scout", "raider", "archer"],
  4: ["raider", "scout", "archer", "raider", "bomber"],
};

export function ladderFor(w) {
  return LADDER[w] || null;
}

function rawBudget(w) {
  if (w <= 1) return WAVES.firstBudget;
  return WAVES.budgetBase + w * WAVES.budgetPerWave + Math.floor(w / 20) * WAVES.budgetPerTwenty;
}

// The step cap. A budget that jumps by half between two waves is a wall for a
// player who is still learning, and a wall is where people put a game down, so no
// single wave is allowed to add more than maxStep of enemy.
export function waveBudget(w) {
  var b = WAVES.firstBudget;
  for (var i = 2; i <= w; i++) b = Math.min(rawBudget(i), b + WAVES.maxStep);
  return b;
}

// A first-wave melee enemy gets the readable wind-up; everything else keeps its own.
export function windupFor(cfg, wave) {
  if (wave <= 1 && !cfg.ranged) return Math.max(cfg.windup, WAVES.firstWaveWindup);
  return cfg.windup;
}

// A summoner can keep calling, but a wave's live bodies may never climb above the
// bodies the wave itself sent. Two summoners per wave used to refill faster than a
// player could clear, so waves 8 and 9 had no finish line: they stalled at four and
// nine bodies left instead of ending.
export function summonCeiling(waveStartBodies) {
  if (!(waveStartBodies > 0)) return 14;
  return Math.min(14, waveStartBodies);
}
