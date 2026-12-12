// Where an enemy's melee attack can actually land, and what the player is shown.
// One definition, used by the damage test and the ground tell, so the picture
// can never disagree with the hit.

export const TELL = {
  halfAngle: 1.15, // radians either side of the facing
  reachScale: 1.18, // of the attack range
  lockAt: 0.45, // fraction of the wind-up after which the aim is frozen
  strikeFlash: 0.12, // seconds the wedge burns white after the strike
};

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function attackRange(cfg) {
  return cfg.reach + 0.35;
}

// The ground area the attack covers: a sector in front of the enemy. A heavy
// weapon can narrow its own arc: a hammer sweeps a line, and a 132 degree cone on
// a three-metre boss left the player no way around it inside the dodge window.
export function attackVolume(cfg) {
  const arc = cfg && cfg.arc != null ? cfg.arc : TELL.halfAngle;
  return { radius: attackRange(cfg) * TELL.reachScale, halfAngle: arc };
}

// Same convention as the enemy's yaw: atan2(x, z).
export function inVolume(cx, cz, yaw, px, pz, volume) {
  const dx = px - cx;
  const dz = pz - cz;
  if (dx * dx + dz * dz > volume.radius * volume.radius) return false;
  return Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) < volume.halfAngle;
}

// k is the wind-up progress 0..1. Up to lockAt the sector fills as the attack
// charges; after that the aim is frozen and the outline pulses so the player
// can see the attack has committed and step out of it.
export function tellPhase(k) {
  const t = Math.max(0, Math.min(1, k));
  const locked = t >= TELL.lockAt;
  return {
    k: t,
    locked,
    fill: Math.min(1, t / TELL.lockAt),
    pulse: locked ? (t - TELL.lockAt) / (1 - TELL.lockAt) : 0,
  };
}

// Where a ranged shot will land, computed once when the enemy commits so the
// aim does not follow a player who keeps moving.
export function leadAim(tx, tz, vx, vz, dist) {
  const lead = Math.max(0, Math.min(0.8, dist / 16));
  return { x: tx + vx * lead, z: tz + vz * lead };
}
