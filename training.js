export const TECHNIQUES = [
  { id: 'roundhouse', standoff: .80, name: 'Spear Thrust', xp: 12, duration: 0.93, strike: .55, damage: 64, push: 5, clip: 'SpearThrust', text: 'The spear goes out straight from the hip: her basic strike, lands from mid range.',
    mocap: 'roundhouse', mocapTrim: [0.75, 1.35], mocapFollow: 0.18, mocapContact: 'foot_r',
    shot: { off: 1.52, dist: 1.10, pitch: 0.15 } },
  { id: 'spinning', standoff: .90, name: 'Rising Thrust', xp: 20, duration: 0.66, strike: .59, damage: 72, push: 8, clip: 'SpearRise', text: 'The point comes up under the guard and lifts the target off its feet.',
    mocap: 'spinning', mocapTrim: [1.15, 1.92], mocapFollow: 0.30, mocapContact: 'foot_r',
    shot: { off: 1.40, dist: 0.90, pitch: 0.12 } },
  { id: 'cross', standoff: .70, name: 'Overhead Smash', xp: 20, duration: 0.85, strike: .56, damage: 61, push: 4, clip: 'SpearSmash', text: 'The shaft comes over the top and down; it covers ground and catches a retreating foe.',
    mocap: 'cross', mocapTrim: [0.85, 1.15], mocapFollow: 0.12, mocapContact: 'hand_r',
    shot: { off: 1.95, dist: 1.02, pitch: 0.10 } },
  { id: 'knee', standoff: 1.00, name: 'Spear Spin', xp: 20, duration: 0.48, strike: .55, damage: 87, push: 5, clip: 'SpearSpin', text: 'A full turn of the shaft: the heaviest hit, and it clears the ground around her.',
    mocap: 'knee', mocapTrim: [0.20, 0.70], mocapFollow: 0.05, mocapContact: 'foot_l',
    shot: { off: 1.05, dist: 1.02, pitch: 0.17 } },
];
export const BOW_COST = 1800;
export const YARD = .9144;
const points = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

// One XP per landed hit on the dummy, and each technique masters at its own goal
// (12 for the roundhouse, 20 for the rest); standing there earns nothing. XP_SPAN is
// kept only to migrate old time-based saves.
export const XP_SPAN = 18_000;

export function createTrainingProgress(saved) {
  // XP is hits that landed, not seconds spent: one per clean hit on the dummy.
  const hits = Object.fromEntries(TECHNIQUES.map(({id}) => [id, points(saved?.practiceHits?.[id])]));
  TECHNIQUES.forEach(({id}) => {
    if (!hits[id] && saved?.practiceMs?.[id]) hits[id] = Math.floor(points(saved.practiceMs[id]) / XP_SPAN);
  });
  const goalFor = id => (TECHNIQUES.find(move => move.id === id) || {}).xp || 0;
  const data = { score: points(saved?.score), equipped: '', bowOwned: saved?.bowOwned === true || saved?.ballOwned === true };
  function xpFor(id) { return Math.min(goalFor(id), hits[id] || 0); }
  function unlocked(id) { return TECHNIQUES.some(move => move.id === id && xpFor(id) >= move.xp); }
  if (unlocked(saved?.equipped)) data.equipped = saved.equipped;
  return {
    snapshot: () => ({ ...data, practiceHits: { ...hits }, xp: TECHNIQUES.reduce((sum, move) => sum + xpFor(move.id),0) }),
    get equipped() { return data.equipped; },
    xpFor,
    practiceStatus(id) {
      return { xp: xpFor(id), second: 0, unlocked: unlocked(id) };
    },
    unlocked,
    // one landed hit, one XP. Returns the XP the hit actually moved.
    hit(id) {
      if (!Object.prototype.hasOwnProperty.call(hits,id)) return 0;
      const was = unlocked(id);
      const previous = xpFor(id);
      hits[id] = Math.min(goalFor(id), (hits[id] || 0) + 1);
      if (!was && unlocked(id) && !data.equipped) data.equipped = id;
      return xpFor(id)-previous;
    },
    equip(id) {
      if (!unlocked(id)) return false;
      data.equipped = id;
      return true;
    },
    earnScore(score) { data.score = Math.min(Number.MAX_SAFE_INTEGER, data.score + points(score)); },
    buyBow() {
      if (data.bowOwned || data.score < BOW_COST) return false;
      data.score -= BOW_COST;
      data.bowOwned = true;
      return true;
    },
  };
}

export function createDummyDurability() {
  let remaining = 5;
  return {
    get remaining() { return remaining; },
    hit() {
      if (!remaining) return false;
      remaining--;
      return true;
    },
    reset() { remaining = 5; },
  };
}

export function sweepTarget(start, end, target, radius) {
  const dx = end.x - start.x, dy = end.y - start.y, dz = end.z - start.z;
  const span = dx * dx + dy * dy + dz * dz;
  const projection = span ? ((target.x - start.x) * dx + (target.y - start.y) * dy + (target.z - start.z) * dz) / span : 0;
  const t = Math.max(0, Math.min(1, projection));
  return Math.hypot(start.x + dx * t - target.x, start.y + dy * t - target.y, start.z + dz * t - target.z) <= radius;
}
