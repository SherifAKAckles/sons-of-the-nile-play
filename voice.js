// Character voices: effort, hit, pain, death, one set per character.
//
// The rest of the sound layer is procedural (see Snd in game.ts) and ships no
// voice samples at all, because a cheap sampled grunt is worse than no grunt.
// So a voice here is a plan, not a recording: a glottal source, three formant
// bands and a breath band, with the numbers chosen per character so a woman
// does not sound like the man and the Jackal Lord does not sound like a raider.
//
// This module is pure: it returns numbers. game.ts turns a plan into WebAudio
// nodes. That split is what lets the voices be tested without a speaker, and it
// is what stops a character from silently falling back to somebody else's voice.

// f0: resting pitch. formants: the three vocal-tract resonances (F1-F3).
// breath: noise share, which is most of what separates a shout from a whisper.
// rough: pitch jitter, which is what makes a beast sound like a beast.
export const VOICES = {
  // The hero: chest voice, a fighter's grunt rather than a shout.
  hero: { f0: 118, formants: [520, 1180, 2550], q: [6, 8, 10], gains: [1, 0.55, 0.28], breath: 0.18, rough: 0.10, gain: 0.5 },
  // Her: higher and brighter, with more breath so she reads female at 390px
  // through a phone speaker, which is where most of this game is played.
  heroine: { f0: 212, formants: [680, 1760, 2920], q: [7, 9, 11], gains: [1, 0.6, 0.34], breath: 0.30, rough: 0.07, gain: 0.46 },
  // Human raiders.
  raider: { f0: 98, formants: [470, 1040, 2350], q: [6, 8, 10], gains: [1, 0.5, 0.24], breath: 0.22, rough: 0.26, gain: 0.46 },
  brute: { f0: 78, formants: [400, 900, 2200], q: [5, 7, 9], gains: [1, 0.5, 0.22], breath: 0.26, rough: 0.40, gain: 0.52 },
  shield: { f0: 92, formants: [450, 1000, 2280], q: [6, 8, 10], gains: [1, 0.48, 0.22], breath: 0.20, rough: 0.22, gain: 0.44 },
  // The jackal: high, thin and unstable.
  jackal: { f0: 296, formants: [720, 1880, 3200], q: [8, 10, 12], gains: [1, 0.6, 0.3], breath: 0.34, rough: 0.55, gain: 0.30 },
  // Casters: airy, with the pitch held steady.
  priest: { f0: 168, formants: [600, 1500, 2700], q: [9, 11, 13], gains: [1, 0.5, 0.26], breath: 0.46, rough: 0.08, gain: 0.34 },
  summoner: { f0: 152, formants: [580, 1450, 2650], q: [9, 11, 13], gains: [1, 0.5, 0.26], breath: 0.42, rough: 0.12, gain: 0.34 },
  // Pyramid enemies: an electrical edge on the voice, not a human throat.
  stormcaller: { f0: 238, formants: [900, 2100, 3400], q: [12, 14, 16], gains: [1, 0.55, 0.3], breath: 0.30, rough: 0.18, gain: 0.30, ring: 47 },
  arcbomber: { f0: 214, formants: [860, 2000, 3300], q: [11, 13, 15], gains: [1, 0.55, 0.3], breath: 0.28, rough: 0.20, gain: 0.30, ring: 61 },
  bomber: { f0: 126, formants: [520, 1200, 2500], q: [6, 8, 10], gains: [1, 0.5, 0.24], breath: 0.24, rough: 0.24, gain: 0.42 },
  // The boss: below every other voice, and long.
  boss: { f0: 62, formants: [360, 780, 2000], q: [5, 7, 9], gains: [1, 0.55, 0.26], breath: 0.30, rough: 0.50, gain: 0.6 }
};

// The four things every character has to be able to do.
export const VOICE_EVENTS = ["effort", "hit", "pain", "death"];

// Shape of each event, as multipliers on the character's own voice.
// effort: a push, pitch lifts then settles.
// hit: cut short, pitch drops fast - this is a grunt, not a word.
// pain: longer and falling, more breath than an effort.
// death: the longest, pitch collapsing, almost all breath by the end.
const SHAPES = {
  effort: { dur: [0.16, 0.24], glide: 1.18, fall: 0.86, breath: 0.9, gain: 1.0, attack: 0.02, vibrato: 5.5 },
  hit: { dur: [0.10, 0.16], glide: 0.82, fall: 0.62, breath: 1.3, gain: 0.9, attack: 0.006, vibrato: 9 },
  pain: { dur: [0.30, 0.44], glide: 1.06, fall: 0.58, breath: 1.6, gain: 0.95, attack: 0.03, vibrato: 4 },
  death: { dur: [0.60, 0.92], glide: 1.10, fall: 0.40, breath: 2.1, gain: 1.0, attack: 0.05, vibrato: 3 }
};

export function voiceById(id) {
  return VOICES[id] || VOICES.raider;
}

// A plan is everything the renderer needs and nothing it has to guess.
export function voicePlan(charId, event, rng) {
  const v = voiceById(charId);
  const shape = SHAPES[event] || SHAPES.effort;
  const r = typeof rng === "function" ? rng : Math.random;
  const jitter = 1 + (r() * 0.06 - 0.03);
  const dur = shape.dur[0] + r() * (shape.dur[1] - shape.dur[0]);
  const f0 = v.f0 * jitter;
  return {
    char: voiceById(charId) === v && VOICES[charId] ? charId : "raider",
    event: SHAPES[event] ? event : "effort",
    f0,
    f0Peak: f0 * shape.glide,
    f0End: f0 * shape.fall,
    formants: v.formants.slice(),
    q: v.q.slice(),
    gains: v.gains.slice(),
    breath: Math.min(0.9, v.breath * shape.breath),
    rough: v.rough,
    ring: v.ring || 0,
    dur,
    attack: Math.min(shape.attack, dur * 0.4),
    gain: v.gain * shape.gain,
    vibrato: shape.vibrato
  };
}

// For a test or a capture: a stable signature a character can be recognised by.
export function voiceSignature(charId) {
  const v = voiceById(charId);
  return [v.f0, v.formants[0], v.formants[1], v.formants[2], Math.round(v.breath * 100)].join(":");
}
