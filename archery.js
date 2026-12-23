import { createLimbIK } from './combat-pose.js';

const gravity = 8.5;
const speed = 34;   // flatter arc: the far range target is reachable without lobbing

export function aimVelocity(origin, target) {
  const dx=target.x-origin.x, dy=target.y-origin.y, dz=target.z-origin.z;
  const seconds=Math.max(.04,Math.hypot(dx,dz)/speed);
  return { x: dx/seconds, y: dy/seconds+gravity*seconds*.5, z: dz/seconds, seconds };
}

// One-finger aim: a drag moves the aim point across the screen instead of
// pointing at it, so the finger can stay on the shoot button while the dot
// line shows where the arrow will land. The gain is gentle on purpose: the
// draw starts centred on the target, so a 10 px drag is a nudge, not a miss.
export function dragAim(screen, dx, dy, width, height) {
  const nx = 2 / Math.max(1, width * .8), ny = 2 / Math.max(1, height * .8);
  screen.x = Math.max(-1, Math.min(1, screen.x + dx * nx));
  screen.y = Math.max(-1, Math.min(1, screen.y - dy * ny));
  return screen;
}

// Where a missed arrow landed relative to the target face: short (fell in
// front), long (sailed past), wide (off the line), or hit.
export function classifyShot(landing, center, radius) {
  const dx = landing.x - center.x, dz = landing.z - center.z;
  if (Math.hypot(dx, dz) <= radius) return 'hit';
  if (dz > radius) return 'short';
  if (dz < -radius) return 'long';
  return 'wide';
}

// Presentation and flight for the in-game composite bow.
export function createArchery(T, scene) {
  const rig = new T.Group();
  const stave = new T.Mesh(
    new T.TubeGeometry(new T.CatmullRomCurve3([
      new T.Vector3(0,-.58,-.13),new T.Vector3(0,-.43,.07),new T.Vector3(0,-.22,.15),
      new T.Vector3(0,0,0),new T.Vector3(0,.22,.15),new T.Vector3(0,.43,.07),new T.Vector3(0,.58,-.13)
    ]),24,.028,6,false),
    new T.MeshLambertMaterial({color:0x7d491f}),
  );
  rig.add(stave);
  const grip = new T.Mesh(new T.CylinderGeometry(.037,.037,.18,8),new T.MeshLambertMaterial({color:0xa8885d}));
  rig.add(grip);
  const stringGeometry = new T.BufferGeometry();
  const coords = new T.BufferAttribute(new Float32Array(9),3);
  stringGeometry.setAttribute('position',coords);
  const string = new T.Line(stringGeometry,new T.LineBasicMaterial({color:0xa89a7c}));
  string.frustumCulled=false;
  rig.add(string);
  rig.visible=false;
  scene.add(rig);

  const arrow = new T.Group();
  const shaft = new T.Mesh(new T.CylinderGeometry(.013,.013,.62,6),new T.MeshLambertMaterial({color:0x7a5c39}));
  shaft.position.y=-.35;
  arrow.add(shaft);
  const head = new T.Mesh(new T.ConeGeometry(.035,.13,5),new T.MeshLambertMaterial({color:0x6d7a7b}));
  head.position.y=-.065;
  arrow.add(head);
  const feather = new T.Mesh(new T.BoxGeometry(.02,.12,.069),new T.MeshLambertMaterial({color:0x8c8268}));
  feather.position.y=-.60;
  arrow.add(feather);
  arrow.visible=false;
  scene.add(arrow);

  // Dotted flight line shown while drawing: the last dot is where it lands.
  const ARC_POINTS = 40, DOT_SPACING = .45;
  const arcCoords = new T.BufferAttribute(new Float32Array(ARC_POINTS*3),3);
  const arcGeometry = new T.BufferGeometry();
  arcGeometry.setAttribute('position',arcCoords);
  const arc = new T.Points(arcGeometry,new T.PointsMaterial({color:0xffd75e,size:.17,sizeAttenuation:true,transparent:true,opacity:.95,depthWrite:false,depthTest:false}));
  arc.frustumCulled=false;
  arc.renderOrder=4;
  arc.visible=false;
  scene.add(arc);
  // The landing ring: the arc's last dot and the ring are the same point, so
  // "where it will land" is one thing on screen, not a guess at the end of a line.
  const mark = new T.Mesh(
    new T.RingGeometry(.26,.34,24),
    new T.MeshBasicMaterial({color:0xffd75e,transparent:true,opacity:.9,side:T.DoubleSide,depthWrite:false,depthTest:false}),
  );
  mark.rotation.x=-Math.PI/2;
  mark.renderOrder=4;
  mark.visible=false;
  scene.add(mark);
  function renderArc(origin, target) {
    const shot=aimVelocity(origin,target);
    const horizon=Math.min(shot.seconds,1.4);
    // Space the dots in world units so they stay separate at any range.
    const hspeed=Math.hypot(shot.x,shot.z)||1;
    let used=0;
    for (let k=0;k<ARC_POINTS;k++) {
      const tt=k*DOT_SPACING/hspeed;
      if (tt>horizon) break;
      arcCoords.setXYZ(k,origin.x+shot.x*tt,origin.y+shot.y*tt-gravity*tt*tt*.5,origin.z+shot.z*tt);
      used++;
    }
    arcCoords.needsUpdate=true;
    arcGeometry.setDrawRange(0,used);
    arc.visible=used>0;
    mark.position.copy(target);
    mark.position.y=Math.max(.05,target.y);
    mark.visible=true;
  }

  const hand = new T.Vector3(), goal = new T.Vector3(), pole = new T.Vector3();
  const forward = new T.Vector3(), right = new T.Vector3(), shaftAxis = new T.Vector3();
  const eye = new T.Vector3(), socket = new T.Vector3(), launch = new T.Vector3(), last = new T.Vector3();
  const vector = new T.Vector3(), velocity = new T.Vector3(), up = new T.Vector3(0,1,0);
  const aimBasis = new T.Matrix4(), gripUp = new T.Vector3();
  const handBasis = new T.Matrix4(), handTurn = new T.Quaternion(), handRollQ = new T.Quaternion(), handInverse = new T.Quaternion();
  const handY = new T.Vector3(), handZ = new T.Vector3(), handX = new T.Vector3(), wristTarget = new T.Vector3();
  // The bow used to be pinned at the wrist joint: the stave grew out of the
  // forearm and the hand hung open beside it. The grip now rides in the palm -
  // the wrist is IK'd a palm's depth behind the grip and the hand is turned
  // onto the shot line, so the stave sits in the fist instead of at the joint.
  const PALM_DEPTH = .062;   // wrist joint -> palm centre, along the shot line
  const PALM_DROP = -.014;   // the grip sits a little low in the palm
  const HAND_ROLL = 0;       // degrees, rolled about the shot line
  const solve = createLimbIK(T);
  let age=0, lodged=0, live=false, CLEAN=false;
  // Two rigs hold this bow: the hero's, whose bones are named upperarm_l/hand_l,
  // and the heroine's, which is a Mixamo skeleton (mixamorigLeftArm/LeftHand). The
  // old lookup only knew the hero's names, so on her the IK silently did nothing and
  // the bow hung where the arm happened to be. Resolve either naming.
  const BONES = {
    l: { arm: ['upperarm_l','mixamorigLeftArm'], fore: ['lowerarm_l','mixamorigLeftForeArm'], hand: ['hand_l','mixamorigLeftHand'] },
    r: { arm: ['upperarm_r','mixamorigRightArm'], fore: ['lowerarm_r','mixamorigRightForeArm'], hand: ['hand_r','mixamorigRightHand'] },
  };
  function boneOf(holder, side, part) {
    const names = (BONES[side] || {})[part] || [];
    for (let i=0;i<names.length;i++) { const b = holder.getObjectByName(names[i]); if (b) return b; }
    return null;
  }
  function placeHand(holder, side, desired, poleOffset) {
    const arm=boneOf(holder,side,'arm'), fore=boneOf(holder,side,'fore'), wrist=boneOf(holder,side,'hand');
    if (!arm || !fore || !wrist) return false;
    pole.copy(right).multiplyScalar(poleOffset);
    pole.y=-.65;
    solve(arm,fore,wrist,desired,pole);
    wrist.getWorldPosition(hand);
    return true;
  }
  // Turn the hand bone onto the grip: its own axis runs down the shot line and
  // its up axis follows the bow, so the palm wraps the riser instead of hanging
  // open. Rolled about the shot line by HAND_ROLL for the last few degrees.
  function seatHand(wrist, yDir, zHint) {
    if (!wrist) return false;
    handY.copy(yDir).normalize();
    handZ.copy(zHint).addScaledVector(handY, -zHint.dot(handY));
    if (handZ.lengthSq() < 1e-6) { handZ.set(0,1,0).addScaledVector(handY, -handY.y); if (handZ.lengthSq() < 1e-6) handZ.set(1,0,0); }
    handZ.normalize();
    handX.crossVectors(handY, handZ).normalize();
    handBasis.makeBasis(handX, handY, handZ);
    handTurn.setFromRotationMatrix(handBasis);
    if (HAND_ROLL) handTurn.multiply(handRollQ.setFromAxisAngle(handY, HAND_ROLL * Math.PI / 180));
    if (wrist.parent) {
      wrist.parent.getWorldQuaternion(handInverse).invert();
      wrist.quaternion.copy(handInverse.multiply(handTurn));
    } else wrist.quaternion.copy(handTurn);
    wrist.updateWorldMatrix(true, true);
    return true;
  }
  function renderArrow(point, axis) {
    arrow.visible=true;
    arrow.position.copy(point);
    arrow.quaternion.setFromUnitVectors(up,axis.normalize());
  }
  return {
    pose(holder, origin, yaw, draw, follow, target) {
      rig.visible=true;
      forward.set(Math.sin(yaw),0,Math.cos(yaw));
      right.set(-Math.cos(yaw),0,Math.sin(yaw));
      const active=draw>0 || follow>0;
      const extension=Math.max(draw,follow);
      if (holder) {
        holder.updateWorldMatrix(true,true);
        const chest=holder.getObjectByName('spine_03');
        if (chest) chest.getWorldPosition(eye);
        else eye.copy(origin).addScaledVector(up,1.3);
      } else eye.copy(origin).addScaledVector(up,1.3);
      // The bow hand is anchored to the shoulder, not to the chest bone. The chest
      // anchor was tuned on the hero and put the grip above the heroine's head: the
      // same offsets are a hand's width higher on a shorter fighter. From the shoulder
      // the grip lands in the same place on either rig.
      socket.copy(eye);
      if (holder) {
        const shoulder = boneOf(holder,'l','arm');
        if (shoulder) { shoulder.getWorldPosition(socket); socket.addScaledVector(up, .02); }
      }
      socket.addScaledVector(forward,.34+.16*extension).addScaledVector(right,-.06+.03*extension);
      socket.y += -.10+.07*Math.min(1,extension*3)+.05*extension;
      shaftAxis.copy(forward);
      if (active && target && target.distanceToSquared(socket)>.04) {
        shaftAxis.copy(target).sub(socket).normalize();
        shaftAxis.y += .05;
        shaftAxis.normalize();
      }
      gripUp.crossVectors(right,shaftAxis).normalize();
      // Wrist behind the grip, not at it: the palm, not the joint, takes the bow.
      if (holder) {
        wristTarget.copy(socket).addScaledVector(shaftAxis, -PALM_DEPTH);
        wristTarget.y += PALM_DROP;
        if (placeHand(holder,'l',wristTarget,-1)) seatHand(boneOf(holder,'l','hand'), shaftAxis, gripUp);
      }
      aimBasis.makeBasis(vector.crossVectors(gripUp,shaftAxis).normalize(),gripUp,shaftAxis);
      rig.position.copy(socket);
      rig.quaternion.setFromRotationMatrix(aimBasis);
      rig.rotateX(.45*(1-Math.min(1,extension*4)));
      const drawLength=.12+.40*draw;
      if (active && holder) {
        goal.copy(socket).addScaledVector(shaftAxis,-drawLength-.46*follow);
        placeHand(holder,'r',goal,1);
      }
      const recoil=follow>0 ? Math.sin(follow*44)*follow*.019 : 0;
      coords.setXYZ(0,0,-.58,-.13);
      coords.setXYZ(1,0,0,-drawLength+recoil);
      coords.setXYZ(2,0,.58,-.13);
      coords.needsUpdate=true;
      if (!live && draw > 0) {
        renderArrow(vector.copy(socket).addScaledVector(shaftAxis,.64-drawLength),shaftAxis);
        if (draw > .15 && target) renderArc(arrow.position,target); else { arc.visible=false; mark.visible=false; }
      }
      else if (!live && lodged<=0) { arrow.visible=false; arc.visible=false; mark.visible=false; }
      // QA only: hold the pose but drop the aiming furniture (dotted arc, landing ring,
      // the arrow itself), so a screenshot shows the fighter and the bow and nothing else.
      if (CLEAN) { arc.visible=false; mark.visible=false; arrow.visible=false; }
    },
    get ready() { return !live; },
    release(yaw,target) {
      if (live) return false;
      arc.visible=false;
      mark.visible=false;
      launch.copy(arrow.position);
      if (target) {
        const shot=aimVelocity(launch,target);
        velocity.set(shot.x,shot.y,shot.z);
      } else velocity.set(Math.sin(yaw)*speed,2.3,Math.cos(yaw)*speed);
      live=true; age=0; lodged=0;
      renderArrow(launch,vector.copy(velocity));
      return true;
    },
    update(dt, hit, miss) {
      if (!live) { lodged=Math.max(0,lodged-dt); return; }
      // fly in sub-steps so the arrow you see and the point that decides the hit
      // are the same point: a single 60fps step can jump a whole disc width
      const steps=Math.max(1,Math.min(6,Math.ceil(dt*120)));
      let landed=false;
      for (let s=0;s<steps && !landed;s++) {
        last.copy(arrow.position);
        age+=dt/steps;
        goal.copy(launch).addScaledVector(velocity,age);
        goal.y-=gravity*age*age*.5;
        vector.copy(velocity); vector.y-=gravity*age;
        landed=hit(last,goal);
      }
      if (landed || goal.y<.07 || age>1.45) {
        live=false; lodged=.46;
        if (!landed && miss) miss(goal);
      }
      renderArrow(goal,vector);
    },
    clean(on) { CLEAN = !!on; return CLEAN; },
    // Measurement only: what the sight line is doing this frame.
    debug() { return { arcVisible: arc.visible, dots: arcGeometry.drawRange.count,
      markVisible: mark.visible, mark: mark.position.toArray().map(function(v) { return +v.toFixed(2); }),
      arrow: arrow.position.toArray().map(function(v) { return +v.toFixed(2); }), live: live }; },
    reset() { rig.visible=arrow.visible=arc.visible=mark.visible=false; live=false; age=lodged=0; },
  };
}
