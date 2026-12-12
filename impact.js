// How much the world acknowledges a landed blow. One place, so every hit path
// (light, heavy, crit, lethal) gets a consistent, scaled response.

// First pass was polite: 45ms of hitstop and a 0.8 degree kick are under the
// threshold where a player reads weight. These are the magnitudes that register,
// on the evidence of what the playtest could and could not see.
export const IMPACT = {
  hitstop: [0.05, 0.075, 0.13, 0.15], // seconds the world stops, by weight
  trauma: [0, 0, 0.12, 0.18], // camera shake: big blows only, by the owner's rule
  kick: [2, 3, 6, 8], // degrees of fov punch on every hit, so the camera answers
  stagger: 0.55, // how long an interrupted enemy is held
  hurtPose: 0.34, // how long a struck enemy holds the flinch, so it can be read
};

export function hitWeight(hit) {
  if (hit.crit || hit.lethal) return 3;
  if (hit.kb >= 8) return 2;
  if (hit.kb >= 4) return 1;
  return 0;
}

export function impactFor(hit) {
  const weight = hitWeight(hit);
  return {
    weight,
    hitstop: IMPACT.hitstop[weight],
    trauma: IMPACT.trauma[weight],
    kick: IMPACT.kick[weight],
  };
}

// A blow that lands while the enemy is committing interrupts the attack, but only
// a blow that commits the player too: a crit, a finisher, or a lethal one.
// Interrupting on every hit meant constant slashing cancelled every enemy wind-up,
// so a player who never stopped swinging locked the whole ladder out of attacking.
// Anything lighter now lets the enemy's attack through and the player has to move.
export function interrupts(enemy, hit) {
  const swinging = enemy.state === "windup" || enemy.state === "strike";
  if (!swinging) return false;
  return !!hit.crit || !!hit.lethal || !!hit.finisher;
}

// The two cues a screen cannot give. On a phone the hand is part of the feedback
// chain and the chest is part of the mix: a landed blow should be felt before it is
// understood. Both scale with the same weight the hitstop uses, so a jab and a
// finisher never feel the same.
export function hapticPattern(weight) {
  if (weight >= 3) return [0, 22, 12, 26];
  if (weight === 2) return [0, 16];
  if (weight === 1) return [0, 10];
  return [0, 6];
}

// How far the mix drops for a beat after the blow, so the sub-bass thump is the
// loudest thing in the room. 0 means no duck.
export function duckDepth(weight) {
  if (weight >= 3) return 0.45;
  if (weight === 2) return 0.3;
  return 0;
}
