// Bind transforms for hy_hero_rig -> guardian-v31. For each local rotation,
// inverse(target parent bind) * source parent bind, then inverse(source bind) * target bind.
const bind =
{"pelvis": ["mixamorigHips", [-0.7071068, 0.0, 0.0, 0.7071068], [0.0, 0.0, 0.0, 1.0]],
"spine_01": ["mixamorigSpine", [0.0, 0.0, 0.0, 1.0], [-0.0631456, 0.0, 0.0, 0.9980043]],
"spine_02": ["mixamorigSpine1", [0.0631456, 0.0, 0.0, 0.9980043], [-0.0631457, -0.0, 0.0, 0.9980043]],
"spine_03": ["mixamorigSpine2", [0.0631457, 0.0, -0.0, 0.9980043], [-0.0631457, 0.0, -0.0, 0.9980043]],
"neck_01": ["mixamorigNeck", [0.0631457, -0.0, 0.0, 0.9980043], [0.0, -0.0, -0.0, 1.0]],
"head": ["mixamorigHead", [-0.0, 0.0, 0.0, 1.0], [0.0, -0.0, -0.0, 1.0]],
"clavicle_l": ["mixamorigLeftShoulder", [0.0631457, -0.0, 0.0, 0.9980043], [-0.0226416, 0.0655446, 0.0015267, -0.9975916]],
"upperarm_l": ["mixamorigLeftArm", [0.0226416, -0.0655446, -0.0015267, -0.9975916], [0.0573248, 0.0596832, 0.062798, -0.9945895]],
"lowerarm_l": ["mixamorigLeftForeArm", [-0.0573248, -0.0596832, -0.062798, -0.9945895], [0.0431651, 0.0488224, 0.1097326, -0.9918225]],
"hand_l": ["mixamorigLeftHand", [-0.0431651, -0.0488224, -0.1097326, -0.9918225], [0.4162919, 0.5946399, -0.3017737, -0.6180915]],
"thigh_l": ["mixamorigLeftUpLeg", [0.0, 0.0, 0.0, 1.0], [-0.0301093, 0.0020899, -0.0043074, -0.9995351]],
"calf_l": ["mixamorigLeftLeg", [0.0301093, -0.0020899, 0.0043074, -0.9995351], [0.0375914, -0.0007068, -0.0422543, -0.9983992]],
"foot_l": ["mixamorigLeftFoot", [-0.0375914, 0.0007068, 0.0422543, -0.9983992], [0.0641966, -0.0322686, -0.0317262, -0.9969107]],
"ball_l": ["mixamorigLeftToeBase", [-0.0641966, 0.0322686, 0.0317262, -0.9969107], [0.0114697, -0.0422642, -0.0154671, -0.9989209]],
"clavicle_r": ["mixamorigRightShoulder", [0.0631457, -0.0, 0.0, 0.9980043], [0.0225413, 0.0658041, 0.0026242, 0.9975745]],
"upperarm_r": ["mixamorigRightArm", [-0.0225413, -0.0658041, -0.0026242, 0.9975745], [-0.057096, 0.0598681, 0.0617047, 0.9946599]],
"lowerarm_r": ["mixamorigRightForeArm", [0.057096, -0.0598681, -0.0617047, 0.9946599], [-0.0425777, 0.0492285, 0.1066751, 0.9921613]],
"hand_r": ["mixamorigRightHand", [0.0425777, -0.0492285, -0.1066751, 0.9921613], [-0.4681702, 0.534345, -0.583154, 0.3939842]],
"thigh_r": ["mixamorigRightUpLeg", [0.0, 0.0, 0.0, 1.0], [0.0279153, 0.0019388, -0.0042882, 0.9995992]],
"calf_r": ["mixamorigRightLeg", [-0.0279153, -0.0019388, 0.0042882, 0.9995992], [-0.0349127, -0.0007419, -0.0422791, 0.9984954]],
"foot_r": ["mixamorigRightFoot", [0.0349127, 0.0007419, 0.0422791, 0.9984954], [-0.0643849, -0.0319281, -0.0318802, 0.9969046]],
"ball_r": ["mixamorigRightToeBase", [0.0643849, 0.0319281, 0.0318802, 0.9969046], [-0.0115483, -0.0428872, -0.0152067, 0.9988974]]};
export function retargetGuardian(T, clip) {
  const q = new T.Quaternion();
  for (const track of clip.tracks) {
    const [bone, channel] = track.name.split('.');
    const [target, before, after] = bind[bone];
    track.name = target + '.' + channel;
    const values = track.values;
    if (channel === 'position') {
      // Armature is in centimetres with -Z up. Preserve vertical travel only.
      for(let i=0;i<values.length;i+=3) {
        values[i+2] = -105.279 - (values[i+1]-.841)*100;
        values[i] = -.802;
        values[i+1] = 2.698;
      }
    } else {
      const left = new T.Quaternion().fromArray(before);
      const right = new T.Quaternion().fromArray(after);
      for(let i=0;i<values.length;i+=4)
        q.fromArray(values,i).premultiply(left).multiply(right).normalize().toArray(values,i);
    }
  }
  return clip;
}
export function guardianContact(bone) { return bind[bone][0]; }
