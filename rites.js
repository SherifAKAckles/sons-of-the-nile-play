// The daily rite: one modifier per calendar day, live from wave 2.
//
// The numbers live here once, in RITE_EFFECTS, and every string the player can
// read is built from them. That is the point of this file: the game used to
// promise "+15% damage" for Night of the Duat and apply nothing, and promise
// 12 HP for River Blessing when every wave start already heals to full. A rite
// whose text and code disagree is worse than a rite that does nothing, so the
// text cannot be written by hand any more - a test fails if it drifts.

// build-preview.sh copies this file into dist/ beside game.js. Without that
// copy the import 404s and the whole app never mounts - a blank page, not a
// broken rite - so the copy lives in the build script, not in a note somewhere.
export const RITE_EFFECTS = {
  calm: { kind: "none", amount: 0 },
  storm: { kind: "shove", amount: 1.5 },
  locusts: { kind: "stillDps", amount: 3.5 },
  sun: { kind: "foeSpeed", amount: 0.12 },
  night: { kind: "foeDamage", amount: 0.15 },
  river: { kind: "maxHp", amount: 0.2 },
  swift: { kind: "heroSpeed", amount: 0.1 },
  gold: { kind: "coin", amount: 2 },
  stone: { kind: "foeHp", amount: 0.2 }
};

// Every kind above is applied somewhere in game.ts. A rite that claims an
// effect of a kind nobody applies is the bug this list exists to catch.
export const IMPLEMENTED_KINDS = ["none", "shove", "stillDps", "foeSpeed", "foeDamage", "maxHp", "heroSpeed", "coin", "foeHp"];

export function pct(x) {
  return Math.round(x * 100) + "%";
}

// desc: the title-screen sentence. toast: what the player is told once, when
// the rite first applies in a run, in their terms rather than the rite's name.
function build(id, name, text) {
  const effect = RITE_EFFECTS[id];
  const t = text(effect);
  return { id, name, effect, desc: t.desc, toast: t.toast };
}

export const RITES = [
  build("calm", "A Calm Dawn", () => ({
    desc: "The river is still. No modifier.",
    toast: "A calm dawn: no modifier today."
  })),
  build("storm", "Sandstorm", (e) => ({
    desc: "Wind shoves everyone; the fog thickens.",
    toast: "Sandstorm: the wind shoves you and the fog is thick."
  })),
  build("locusts", "Locust Swarm", (e) => ({
    desc: "Swarms bite: standing still costs " + e.amount + " health a second.",
    toast: "Locust swarm: stand still and it bites, " + e.amount + " a second."
  })),
  build("sun", "Scorching Sun", (e) => ({
    desc: "Foes move " + pct(e.amount) + " faster under the blaze.",
    toast: "Scorching sun: foes move " + pct(e.amount) + " faster."
  })),
  build("night", "Night of the Duat", (e) => ({
    desc: "Darkness falls. Foes hit " + pct(e.amount) + " harder.",
    toast: "Night of the Duat: darkness, and foes hit " + pct(e.amount) + " harder."
  })),
  build("river", "River Blessing", (e) => ({
    desc: "The river swells you: " + pct(e.amount) + " more health this run.",
    toast: "River blessing: " + pct(e.amount) + " more health this run."
  })),
  build("swift", "Swift Winds", (e) => ({
    desc: "You move " + pct(e.amount) + " faster.",
    toast: "Swift winds: you move " + pct(e.amount) + " faster."
  })),
  build("gold", "Golden Hour", (e) => ({
    desc: "Coins from kills are multiplied by " + e.amount + ".",
    toast: "Golden hour: coins from kills are multiplied by " + e.amount + "."
  })),
  build("stone", "Stone Skin", (e) => ({
    desc: "Foes have " + pct(e.amount) + " more health.",
    toast: "Stone skin: foes have " + pct(e.amount) + " more health."
  }))
];

export function riteById(id) {
  for (let i = 0; i < RITES.length; i++) if (RITES[i].id === id) return RITES[i];
  return RITES[0];
}

export function riteToast(id) {
  return riteById(id).toast;
}

// Same hash and generator the game has always used, so the day's rite does not
// change under a player who is mid-session.
export function strSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h * 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 1831565813) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function riteForToday(dateKey) {
  const rng = mulberry(strSeed("nile-rite-" + dateKey));
  return RITES[Math.floor(rng() * RITES.length)];
}

// No rite effect applies on wave 1: the first minute is the lesson, and it must
// not depend on which day the player happened to open the game.
export function riteLive(wave) {
  return wave >= 2;
}
