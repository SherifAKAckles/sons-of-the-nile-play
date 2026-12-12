// Converts Mesh2Motion bone rotations from its bind axes to the Medjay's bind axes.
// Keep the target's bone lengths; AirMotion independently owns translation and collision.
export function retargetBackflip(T, clip, sourceRig, heroRig) {
  sourceRig.updateMatrixWorld(true);
  heroRig.updateMatrixWorld(true);
  const names = /^(pelvis|spine_0[1-3]|neck_01|head|(?:clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball)_[lr])$/;
  const tracks = [];
  for (const track of clip.tracks) {
    const name = track.name.replace(/\.quaternion$/, '');
    if (name === track.name || !names.test(name)) continue;
    const source = sourceRig.getObjectByName(name);
    const hero = heroRig.getObjectByName(name);
    if (!source || !hero) continue;
    const basis = hero.getWorldQuaternion(new T.Quaternion()).invert()
      .multiply(source.getWorldQuaternion(new T.Quaternion()));
    const inverseBasis = basis.clone().invert();
    const sourceInverse = source.quaternion.clone().invert();
    const values = new Float32Array(track.values.length);
    const animated = new T.Quaternion(), last = new T.Quaternion();
    for (let i = 0; i < values.length; i += 4) {
      animated.fromArray(track.values, i).normalize().premultiply(sourceInverse);
      animated.premultiply(basis).multiply(inverseBasis).premultiply(hero.quaternion).normalize();
      if (i && last.dot(animated) < 0) animated.set(-animated.x, -animated.y, -animated.z, -animated.w);
      animated.toArray(values, i);
      last.copy(animated);
    }
    tracks.push(new T.QuaternionKeyframeTrack(track.name, track.times.slice(), values));
  }
  if (!tracks.some(track => track.name === 'pelvis.quaternion')) return null;
  return new T.AnimationClip('Medjay combat backflip', clip.duration, tracks);
}

export function createSwordContact(T) {
  const shoulder = new T.Vector3(), elbow = new T.Vector3(), hand = new T.Vector3();
  const desired = new T.Vector3(), direction = new T.Vector3(), forward = new T.Vector3(), right = new T.Vector3();
  const pole = new T.Vector3(), bend = new T.Vector3(), tip = new T.Vector3(), localTip = new T.Vector3(.276, 0, .537);
  const wristToTip = new T.Vector3(), from = new T.Vector3(), to = new T.Vector3();
  const delta = new T.Quaternion(), parent = new T.Quaternion(), world = new T.Quaternion();
  function rotate(bone, fromDirection, toDirection, weight = 1) {
    delta.setFromUnitVectors(fromDirection.normalize(), toDirection.normalize());
    bone.getWorldQuaternion(world).premultiply(delta);
    bone.parent.getWorldQuaternion(parent).invert();
    bone.quaternion.slerp(world.premultiply(parent), weight);
    bone.updateWorldMatrix(true, true);
  }
  return function solve(arm, forearm, wrist, blade, origin, yaw, progress) {
    if (!arm || !forearm || !wrist || !blade) return null;
    const t = Math.max(0, Math.min(1, progress));
    const weight = t * t * (3 - 2 * t);
    forward.set(Math.sin(yaw), 0, Math.cos(yaw));
    right.set(-Math.cos(yaw), 0, Math.sin(yaw));
    blade.localToWorld(tip.copy(localTip));
    wrist.getWorldPosition(hand);
    wristToTip.copy(tip).sub(hand);
    const reach = wristToTip.length();
    direction.copy(forward).multiplyScalar(.32).addScaledVector(right, .06);
    direction.y = -1;
    direction.normalize();
    desired.copy(origin).addScaledVector(forward, .76).addScaledVector(right, .34);
    desired.y = .038 + (1 - t) * (1 - t) * 2.7 + origin.y;
    desired.addScaledVector(direction, -reach);
    arm.getWorldPosition(shoulder);
    forearm.getWorldPosition(elbow);
    const a = shoulder.distanceTo(elbow), b = elbow.distanceTo(hand);
    const distance = Math.max(Math.abs(a - b) + .01, Math.min(a + b - .01, desired.distanceTo(shoulder)));
    to.copy(desired).sub(shoulder).normalize();
    pole.copy(elbow).sub(shoulder);
    pole.addScaledVector(to, -pole.dot(to));
    if (pole.lengthSq() < .001) pole.copy(right).addScaledVector(to, -right.dot(to));
    pole.normalize();
    const along = (a * a + distance * distance - b * b) / (2 * distance);
    bend.copy(shoulder).addScaledVector(to, along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
    desired.copy(shoulder).addScaledVector(to, distance);
    rotate(arm, from.copy(elbow).sub(shoulder), to.copy(bend).sub(shoulder), weight);
    forearm.getWorldPosition(elbow);
    wrist.getWorldPosition(hand);
    rotate(forearm, from.copy(hand).sub(elbow), to.copy(desired).sub(elbow), weight);
    wrist.getWorldPosition(hand);
    blade.localToWorld(tip.copy(localTip));
    rotate(wrist, from.copy(tip).sub(hand), to.copy(direction), weight);
    return blade.localToWorld(tip.copy(localTip));
  };
}

// Move a tracked wrist or ankle within the reach of its two bones.
export function createLimbIK(T) {
  const start = new T.Vector3(), joint = new T.Vector3(), tip = new T.Vector3();
  const axis = new T.Vector3(), bend = new T.Vector3(), pole = new T.Vector3(), end = new T.Vector3();
  const from = new T.Vector3(), to = new T.Vector3();
  const turn = new T.Quaternion(), world = new T.Quaternion(), inverse = new T.Quaternion();
  function rotate(bone, before, after, weight) {
    turn.setFromUnitVectors(before.normalize(), after.normalize());
    bone.getWorldQuaternion(world).premultiply(turn);
    bone.parent.getWorldQuaternion(inverse).invert();
    bone.quaternion.slerp(world.premultiply(inverse), weight);
    bone.updateWorldMatrix(true, true);
  }
  return function solve(upper, lower, child, target, bendDirection, weight = 1) {
    if (!upper || !lower || !child || weight <= 0) return;
    upper.getWorldPosition(start);
    lower.getWorldPosition(joint);
    child.getWorldPosition(tip);
    const a = start.distanceTo(joint), b = joint.distanceTo(tip);
    if (a < .01 || b < .01) return;
    axis.copy(target).sub(start);
    if (axis.lengthSq() < 1e-6) return;
    const distance = Math.max(Math.abs(a-b)+.005, Math.min(a+b-.005, axis.length()));
    axis.normalize();
    pole.copy(bendDirection).addScaledVector(axis, -bendDirection.dot(axis));
    if (pole.lengthSq() < .0001) {
      pole.copy(joint).sub(start);
      pole.addScaledVector(axis, -pole.dot(axis));
    }
    pole.normalize();
    const along = (a*a + distance*distance - b*b) / (2*distance);
    bend.copy(start).addScaledVector(axis, along).addScaledVector(pole, Math.sqrt(Math.max(0, a*a-along*along)));
    end.copy(start).addScaledVector(axis, distance);
    rotate(upper, from.copy(joint).sub(start), to.copy(bend).sub(start), weight);
    lower.getWorldPosition(joint);
    child.getWorldPosition(tip);
    rotate(lower, from.copy(tip).sub(joint), to.copy(end).sub(joint), weight);
  };
}
