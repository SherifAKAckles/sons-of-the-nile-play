import { createLimbIK } from './combat-pose.js';

// Per-pose beat, turn, lean, lift, attacking limb (forward, height, lateral).
const tracks = {
  spinning: [
    [0,0,0,0,.15,.15,.20], [.20,-.55,.08,-.10,.18,.30,.22],
    [.38,-2.30,-.22,-.04,.28,.62,.18], [.59,-3.45,-.40,.04,1.06,1.10,.05],
    [.72,-4.30,-.24,.02,.60,.70,.04], [.88,-5.66,.02,0,.08,.22,.26], [1,-Math.PI*2,0,0,.10,.13,.20],
  ],
  cross: [
    [0,0,0,0,.10,1.30,.34], [.22,-.18,.06,.02,-.28,1.26,.40],
    [.40,.10,-.10,.30,.30,1.55,.30], [.56,.30,.22,.34,1.02,1.60,.12],
    [.72,.12,.10,.10,.45,1.45,.22], [.88,-.02,.04,.02,.25,1.38,.30], [1,0,0,0,.12,1.37,.31],
  ],
  // lift is 0 here: the knee's vertical travel comes from the clip's own hip height
  knee: [
    [0,0,0,0,.18,.16,.23], [.22,.10,.20,0,.10,.31,.24],
    [.39,.19,-.19,0,.40,.65,.19], [.55,.13,-.27,0,.73,.83,.16],
    [.69,.04,-.16,0,.43,.64,.20], [.86,-.08,.12,0,.20,.25,.23], [1,0,0,0,.18,.16,.23],
  ],
};

// Hip-relative joint tracks baked from the CC0 jumping-knee-strike clip
// (tooling/mocap/knee-strike.json, extractor in tooling/mocap/extract.mjs).
// [t, footDepth, footHeight, footWidth, kneeDepth, kneeUp, kneeWidth] - the clip
// strikes with its left leg, so x is mirrored onto the hero's right leg. Height is
// hip height plus the joint's hip-relative Y, so the foot tucks under a knee that
// leads, instead of the foot being thrown at the target and the knee following.
const mocapKnee = [
  [0,0.056,0.103,-0.373,0.181,-0.492,-0.277,0,-0.108,0.096,0.336,0.093,-0.534,0.227],
  [0.125,0.049,0.104,-0.371,0.194,-0.488,-0.275,-0.01,-0.112,0.101,0.338,0.109,-0.531,0.226],
  [0.25,0.048,0.104,-0.375,0.263,-0.444,-0.286,-0.084,-0.099,0.13,0.337,0.211,-0.494,0.23],
  [0.375,0.022,0.106,-0.391,0.289,-0.407,-0.311,-0.15,-0.119,0.137,0.311,0.244,-0.474,0.233],
  [0.5,-0.067,0.148,-0.419,0.172,-0.488,-0.288,-0.023,-0.236,0.132,0.281,0.074,-0.539,0.235],
  [0.625,0.064,0.513,-0.373,0.355,-0.353,-0.308,0.187,-0.22,0.223,0.22,-0.057,-0.564,0.176],
  [0.75,0.281,0.829,-0.367,0.492,-0.041,-0.305,0.246,-0.122,0.268,0.204,0.018,-0.568,0.19],
  [0.875,0.41,0.873,-0.324,0.493,0.118,-0.262,0.176,-0.021,0.199,0.178,0.094,-0.56,0.199],
  [1,0.453,0.423,-0.314,0.512,-0.202,-0.221,0.045,-0.203,0.106,0.124,-0.003,-0.56,0.196],
];
// Same recipe from the CC0 spinning-back-kick clip (tooling/mocap/spin-back-kick.json):
// the kicking foot sweeps up to hip height and across the body, which is the part the
// old hand-tuned depth/height numbers could never reach.
const mocapSpinning = [
  [0,0.142,0.107,-0.299,0.251,-0.493,-0.171],
  [0.167,0.12,0.104,-0.306,0.235,-0.498,-0.177],
  [0.333,0.052,0.125,-0.301,0.232,-0.503,-0.165],
  [0.5,-0.112,0.142,-0.264,0.142,-0.549,-0.085],
  [0.667,0.302,0.456,0.048,0.032,-0.419,0.381],
  [0.833,0.332,0.996,0.711,-0.087,-0.132,0.575],
  [1,0.45,0.952,0.734,0.021,-0.022,0.595],
];
const sampleMocap = (rows, t) => {
  const i = Math.max(1, rows.findIndex(r => r[0] >= t));
  const a = rows[i-1], b = rows[i] || a;
  const u = b[0] > a[0] ? Math.min(1, Math.max(0, (t-a[0])/(b[0]-a[0]))) : 0;
  return [1,2,3,4,5,6,7,8,9,10,11,12,13].map(k => a[k] + (b[k]-a[k])*u);
};

export function createTechniquePose(T) {
  const solve = createLimbIK(T);
  const forward = new T.Vector3(), right = new T.Vector3(), point = new T.Vector3(), pole = new T.Vector3();
  const pelvis = new T.Vector3();
  const value = (a,b,u,i) => a[i]+(b[i]-a[i])*u;
  return function pose(holder, action, origin, heading) {
    const { move, elapsed } = action;
    const t = Math.min(1, elapsed/move.duration);
    const track = tracks[move.id];
    const i = Math.max(1,track.findIndex(frame=>frame[0]>=t));
    const a=track[i-1], b=track[i];
    const u=(t-a[0])/(b[0]-a[0]), blend=u*u*(3-2*u);
    const weight=Math.min(1,t/.14,(1-t)/.15);
    forward.set(Math.sin(heading),0,Math.cos(heading));
    right.set(-Math.cos(heading),0,Math.sin(heading));
    const kneeM = move.id==='knee' ? sampleMocap(mocapKnee, t) : null;
    holder.rotation.y += value(a,b,blend,1);
    holder.rotation.x += value(a,b,blend,2);
    holder.position.y += value(a,b,blend,3) + (kneeM ? kneeM[7] : 0);
    holder.updateWorldMatrix(true,true);
    const bone = name => holder.getObjectByName(name);
    const arm = (side, depth, height, width, strength) => {
      point.copy(origin).addScaledVector(forward,depth).addScaledVector(right,width);
      point.y += height;
      pole.copy(right).multiplyScalar(side==='r' ? 1 : -1);
      pole.y = -.75;
      solve(bone('upperarm_'+side),bone('lowerarm_'+side),bone('hand_'+side),point,pole,strength);
    };
    const leg = (side, depth, height, width, strength, bend, kneeDir) => {
      point.copy(origin).addScaledVector(forward,depth).addScaledVector(right,width);
      point.y += height;
      if (kneeDir) {
        pole.copy(forward).multiplyScalar(kneeDir[0]).addScaledVector(right,kneeDir[2]);
        pole.y = kneeDir[1];
        if (pole.lengthSq() < .0001) pole.copy(forward).multiplyScalar(bend);
      } else pole.copy(forward).multiplyScalar(bend).addScaledVector(right,side==='r' ? .26 : -.26);
      solve(bone('thigh_'+side),bone('calf_'+side),bone('foot_'+side),point,pole,strength);
    };
    const depth=value(a,b,blend,4), height=value(a,b,blend,5), width=value(a,b,blend,6);
    const drive=Math.sin(Math.PI*t);
    if (move.id==='spinning') {
      const m = sampleMocap(mocapSpinning, t);
      leg('r',m[0],m[1],m[2],weight,1,[m[3],m[4],m[5]]);
      const left=bone('foot_l');
      if (!action.plant && t>=.34 && left) action.plant=left.getWorldPosition(new T.Vector3());
      if (action.plant) {
        point.copy(action.plant);
        pole.copy(forward).multiplyScalar(Math.cos(value(a,b,blend,1))).addScaledVector(right,Math.sin(value(a,b,blend,1)));
        solve(bone('thigh_l'),bone('calf_l'),left,point,pole,weight);
      }
      arm('l',-.16,1.52,-.51,weight*.74);
    } else if (move.id==='cross') {
      arm('r',depth,height,width,weight);
      arm('l',.26,1.47,-.25,weight*.78);
      leg('r',-.64*drive,.16+.36*drive,.23,weight,1);
      leg('l',-.30*drive,.14+.30*drive,-.22,weight,1);
    } else {
      leg('r',kneeM[0],kneeM[1],kneeM[2],weight,1,[kneeM[3],kneeM[4],kneeM[5]]);
      leg('l',kneeM[8],kneeM[9],kneeM[10],weight,1,[kneeM[11],kneeM[12],kneeM[13]]);
      arm('r',.34,1.52+.22*drive,.27,weight);
      arm('l',.31,1.49+.24*drive,-.29,weight);
    }
    const contact = move.id==='spinning' ? bone('foot_r') : move.id==='knee' ? bone('calf_r') : bone('hand_r');
    if (!contact) return false;
    contact.getWorldPosition(pelvis);
    action.contact.copy(pelvis).addScaledVector(forward,move.id==='spinning' ? .16 : .08);
    return true;
  };
}
