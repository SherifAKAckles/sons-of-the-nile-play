// What a run is, and what is being asked of the player while it lasts.
//
// The campaign is the ladder as authored: three chapters of ten waves, a boss at
// every fifth, and an ending at wave 30 so a run has a finish line and a board
// entry rather than a door. The Long Night is the same fight with no ending, so a
// run is a score instead of a completion.
//
// A trial is a boss modifier a player can choose to take on. The weekly modifier
// the game has always had is one of these, picked by the calendar; a paid build
// lets the player pick any of them, and each carries its own board so a score
// says which rules it was set under.

export const MODES = {
  campaign: { id: "campaign", name: "The Ladder", endsAt: 30 },
  longnight: { id: "longnight", name: "The Long Night", endsAt: 0 },
};

export const TRIALS = [
  { id: "ironhide", name: "Ironhide", desc: "The Jackal Lord has 40% more health.", bossHp: 1.4, bossSpeed: 1, bossAdds: 0 },
  { id: "fury", name: "Fury", desc: "The Jackal Lord moves 20% faster.", bossHp: 1, bossSpeed: 1.2, bossAdds: 0 },
  { id: "swarm", name: "Swarm", desc: "The Jackal Lord brings an extra raider.", bossHp: 1, bossSpeed: 1, bossAdds: 1 },
];

export function modeById(id) {
  return MODES[id] || MODES.campaign;
}

export function trialById(id) {
  return TRIALS.find((t) => t.id === id) || null;
}

// How a trial is written wherever a run's rules are shown: the title card and
// the end card use the same wording, so the card a player reads after a run says
// the same thing the one before it did.
export function trialLabel(trial) {
  return trial ? `${trial.name}: ${trial.desc}` : 'no trial';
}

// The calendar's pick, which is what the free build has always used. Kept as a
// function of the week index rather than the clock so it can be tested.
export function weeklyTrialId(weekIndex) {
  const n = Math.floor(Number(weekIndex) || 0);
  return TRIALS[((n % TRIALS.length) + TRIALS.length) % TRIALS.length].id;
}

export function bossHpScale(trialId) {
  const t = trialById(trialId);
  return t ? t.bossHp : 1;
}

export function bossSpeedScale(trialId) {
  const t = trialById(trialId);
  return t ? t.bossSpeed : 1;
}

export function bossExtraAdds(trialId) {
  const t = trialById(trialId);
  return t ? t.bossAdds : 0;
}

// True when clearing this wave finishes the run. An endless mode never finishes.
export function endsAfter(modeId, wave) {
  const m = modeById(modeId);
  return m.endsAt > 0 && Math.floor(wave) >= m.endsAt;
}

// One board per set of rules, so an endless score and a campaign score are never
// compared as if they were the same achievement.
export function boardKey(modeId, trialId) {
  return trialId ? modeById(modeId).id + ":" + trialId : modeById(modeId).id;
}

// Boards. One per set of rules, so an endless score is never ranked against a
// campaign clear and a score under one trial is never compared with another.
// The bookkeeping lives here, not in the game loop, so it can be tested.
export const BOARD_SIZE = 5;

export function rankRuns(entries, limit) {
  return entries
    .slice()
    .sort((a, b) => b.s - a.s)
    .slice(0, limit || BOARD_SIZE);
}

export function boardFor(boards, key) {
  if (!Array.isArray(boards[key])) boards[key] = [];
  return boards[key];
}

// An old save kept one flat board, scored under whatever the calendar's trial was
// that week. It becomes the campaign's untrialed board rather than being thrown
// away or ranked under a trial the player never chose.
export function migrateBoard(boards, legacy, key, limit) {
  if (!Array.isArray(legacy) || !legacy.length) return boards;
  boards[key] = rankRuns((boards[key] || []).concat(legacy), limit);
  return boards;
}

// Record a finished run on its own board and say where it landed. Re-recording the
// same run (a revive, then dying again) replaces its entry instead of adding a
// second one. Returns the entry's key and its index in the kept board, or -1.
export function recordRun(boards, key, entry, runKey, limit) {
  const board = boardFor(boards, key).slice();
  const id = runKey || String(Date.now());
  const at = board.findIndex((x) => x.key === id);
  if (at >= 0) board.splice(at, 1);
  entry.key = id;
  board.push(entry);
  const kept = rankRuns(board, limit);
  boards[key] = kept;
  return { key: id, index: kept.indexOf(entry) };
}
