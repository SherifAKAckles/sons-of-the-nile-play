export const TECHNIQUES = [
  { id: 'roundhouse', standoff: .80, name: 'Roundhouse Kick', xp: 12, duration: 0.78, strike: 0.5217, rate: 1.45, damage: 64, push: 5, text: 'The basic kick: fast, wide, lands from mid range.',
    mocap: 'roundhouse', mocapTrim: [0.51, 1.1], mocapFollow: 0.52, mocapContact: 'foot_r',
    shot: { off: 1.52, dist: 1.10, pitch: 0.15 } },
  { id: 'spinning', standoff: .90, name: 'Spinning Back Kick', xp: 20, duration: 1.41, strike: 0.58156, damage: 72, push: 8, text: 'Breaks a frontal guard and sends the target back.',
    mocap: 'spinning', mocapTrim: [1.07, 1.89], mocapFollow: 0.59, mocapContact: 'foot_r',
    shot: { off: 1.40, dist: 0.90, pitch: 0.12 } },
  { id: 'cross', standoff: .70, name: 'Cross Punch', xp: 20, duration: 0.87, strike: 0.51724, damage: 61, push: 4, text: 'Covers the most ground to catch a retreating foe.',
    mocap: 'cross', mocapTrim: [0.68, 1.13], mocapFollow: 0.42, mocapContact: 'hand_r',
    shot: { off: 1.95, dist: 1.02, pitch: 0.10 } },
  { id: 'knee', standoff: 1.00, name: 'Flying Kick', xp: 20, duration: 1.05, strike: 0.37143, damage: 87, push: 5, text: 'Deals the most damage when you close to short range.',
    mocap: 'knee', mocapTrim: [0, 0.39], mocapFollow: 0.66, mocapContact: 'foot_l',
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

// A melee swing only reaches what is in front of her. MELEE_ARC is the half-width of
// that forward arc, in radians: 1.4 rad (80 degrees) still catches an enemy beside her
// shoulder, and nothing behind her back can take the hit. Tune it here.
export const MELEE_ARC = 1.4;

// True when the target sits inside the forward arc of whatever is facing `yaw`.
// Anything standing on top of her counts: that is not a facing question.
export function inMeleeArc(x, z, yaw, target, arc) {
  const ox = target.x - x, oz = target.z - z;
  const reach = Math.hypot(ox, oz);
  if (reach < 0.4) return true;
  const limit = Math.cos(arc === undefined ? MELEE_ARC : arc);
  return (ox * Math.sin(yaw) + oz * Math.cos(yaw)) / reach >= limit;
}

export function sweepTarget(start, end, target, radius, facing) {
  const dx = end.x - start.x, dy = end.y - start.y, dz = end.z - start.z;
  const span = dx * dx + dy * dy + dz * dz;
  const projection = span ? ((target.x - start.x) * dx + (target.y - start.y) * dy + (target.z - start.z) * dz) / span : 0;
  const t = Math.max(0, Math.min(1, projection));
  const inside = Math.hypot(start.x + dx * t - target.x, start.y + dy * t - target.y, start.z + dz * t - target.z) <= radius;
  if (!inside) return false;
  // No facing given (arrows, props): keep the old geometric answer.
  if (!facing) return true;
  return inMeleeArc(facing.x, facing.z, facing.yaw, target, facing.arc);
}
