// Where a melee enemy stands while it waits, and where it is allowed to swing.
// These two numbers have to agree: an enemy that orbits outside its own attack
// trigger can never attack a player who stands still.

export const ENGAGE = {
  bandInset: 0.05, // the orbit band sits this far inside the reach
  triggerSlack: 0.15, // and the swing fires this far outside it
  breakOff: 2.2, // beyond this the enemy goes back to chasing
};

export function attackRange(cfg) {
  return cfg.reach + 0.35;
}

// The distance a melee enemy holds while it circles, waiting for a token.
export function meleeBand(cfg) {
  return attackRange(cfg) - ENGAGE.bandInset;
}

// The furthest distance a melee swing may start from.
export function attackTrigger(cfg) {
  return attackRange(cfg) + ENGAGE.triggerSlack;
}

export function canStrike(cfg, dist) {
  return dist <= attackTrigger(cfg);
}

export function shouldBreakOff(cfg, dist) {
  return dist > attackRange(cfg) + ENGAGE.breakOff;
}
