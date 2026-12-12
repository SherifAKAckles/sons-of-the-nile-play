// Camera framing rules for a third-person fighter played with a thumb on a stick.
// Pure numbers in, numbers out: no renderer, so the rules are testable.
//
// Game convention: the camera sits at focus + (sin(yaw), cos(yaw)) * dist and
// looks at the focus. So the yaw that puts the camera BEHIND something heading
// on bearing b is b + PI: the camera then sits on the far side of the player
// from wherever they are going, and "forward" on the stick stays away from the lens.

export const PI = Math.PI;
export const TAU = PI * 2;

export function wrapAngle(a) {
  let x = a;
  while (x > PI) x -= TAU;
  while (x < -PI) x += TAU;
  return x;
}

// Shortest-arc damping, frame-rate independent.
export function dampAngle(cur, target, rate, dt) {
  const k = 1 - Math.exp(-rate * Math.max(0, dt));
  return wrapAngle(cur + wrapAngle(target - cur) * k);
}

export function behindYaw(bearing) {
  return wrapAngle(bearing + PI);
}

// How hard to turn toward a lock. Full strength at contact, fading to nothing at
// `range`, so a distant straggler cannot yank the frame away from the fight in
// front of the player.
export function lockWeight(distance, range) {
  if (!(range > 0)) return 0;
  const t = 1 - Math.max(0, Math.min(1, distance / range));
  return t * t;
}

// The one decision the camera makes: turn toward the enemy you are fighting, or
// else swing in behind the way you are running, or else hold still.
// `moving` is separate from heading so standing still never spins the frame.
// `follow` is the game's permission to chase the run: it passes 0 while a foe is
// in play, because chasing the stick during a fight spirals - the player holds a
// diagonal, the camera turns, the diagonal turns with it, and the fight rotates
// out from under them.
export function frameYaw(cur, heading, moving, bearing, lock, follow, dt, opts) {
  const o = opts || {};
  const followRate = o.followRate == null ? 2.0 : o.followRate;
  const lockRate = o.lockRate == null ? 3.4 : o.lockRate;
  const shoulder = o.shoulder == null ? 0.16 : o.shoulder;
  const dead = o.dead == null ? 0.05 : o.dead;
  let target = cur, rate = 0;
  if (lock > 0.02) {
    target = behindYaw(bearing + shoulder);
    rate = lockRate * Math.min(1, lock * 1.6);
  } else if (moving && follow > 0) {
    target = behindYaw(heading);
    rate = followRate * follow;
  } else {
    return cur;
  }
  if (Math.abs(wrapAngle(target - cur)) < dead) return cur;
  return dampAngle(cur, target, rate, dt);
}

// Keep the focus within `max` of the player, so leaning the frame toward a foe
// can never slide the player's own body out of the middle of the screen.
export function clampOffset(px, pz, fx, fz, max) {
  const dx = fx - px, dz = fz - pz;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (!(d > max) || d === 0) return [fx, fz];
  const k = max / d;
  return [px + dx * k, pz + dz * k];
}

// Camera pull-back for a boss fight, capped so the player never shrinks to a dot.
export function bossDistance(base, pull, max) {
  return Math.min(base + pull, max);
}

// Where an off-screen threat marker belongs, given how far off the camera's
// forward direction the attacker is: 0 straight ahead (top centre), +PI/2 to the
// right, PI directly behind (bottom centre). Screen space, 0..1.
export function edgeMarker(rel, inset) {
  const ix = inset && inset.x != null ? inset.x : 0.46;
  const iy = inset && inset.y != null ? inset.y : 0.44;
  const a = wrapAngle(rel);
  return [0.5 + Math.sin(a) * ix, 0.5 - Math.cos(a) * iy];
}
