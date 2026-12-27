// Sons of the Nile: portal adapter and the rewarded ladder.
//
// index.html loads this file only for a portal edition, and this file is the only
// place in the build that talks to a portal. The itch and stock builds load neither
// this file nor any portal SDK, so their revive, their audio and their shop are
// exactly what they were before this branch.
//
// Editions (PORTAL_EDITION in index.html, stamped by build.mjs):
//   'gamepix'  GamePix HTML5 SDK v3 (https://partners.gamepix.com/sdk/doc/javascript)
//   'playgama' Playgama Bridge v2   (https://wiki.playgama.com/playgama/bridge-sdk/api)
//
// The ladder, per run, in this order:
//   1. the first ad is offered only on the death screen and it is a revive: the wave
//      the player died on, the game's own revive rules, no full heal, no power, no
//      skipped wave, once per run;
//   2. once that revive has been spent, further ads pay ANKH into the Temple;
//   3. three rewarded ads per run at most. A new run resets the count and nothing else.
//
// A reward is granted only on the platform's own completion signal: never on the tap,
// never optimistically, and never twice for one ad.

const CONFIG = {
  // Paid per watched ad once the revive is spent. One Temple upgrade step costs 25
  // ANKH and the next one costs 250, a wave clear pays 10 + 2 per wave, and the
  // in-run Heart Offering costs 45: 30 is worth a tap without buying a shortcut.
  ankhPerAd: 30,
  maxAdsPerRun: 3,
  gamepixSdkUrl: 'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',
  // A portal that is slow, blocked or absent must never hold the game back.
  bootTimeoutMs: 4000,
  // Bridge reports every rewarded ad through a state event. This is only a backstop
  // for a host that goes silent: it shows the plain message and leaves the offer
  // standing, because nothing says the player watched anything.
  silenceMs: 150000
};

const log = [];
function note(line) {
  log.push(String(line));
  if (log.length > 240) log.shift();
}
function warn(e) {
  note('error:' + (e && e.message ? e.message : String(e)));
}

// One run's worth of ladder state. Nothing here survives a new run.
const run = { key: 0, ads: 0, reviveDeclined: false, ankhDeclined: false };

let handlers = null;
let adapter = null;
let ready = false;
let pending = false;
// The interstitial is a pause-screen ad, not part of the rewarded ladder: it pays
// nothing, so it has its own two guards - a run must have started, and each pause
// gets one at most - and its own count so a test can prove both.
let started = false;
let lastPause = null;
let pauses = 0;
let interstitials = 0;

// One pause ad every third wave break, on top of the bridge's own minimum interval.
// A campaign is 30 waves and a wave is often cleared in 60-90 seconds, so the bridge's
// timer alone would put an ad at nearly every break - up to 30 in one campaign, which
// is how a portal game loses the audience the ads were paying for. Third is the
// starting point, not a finding: change this number when the numbers say so.
const INTERSTITIAL_EVERY = 3;

function call(name) {
  if (handlers && typeof handlers[name] === 'function') {
    try { handlers[name](); } catch (e) { warn(e); }
  }
}

// ---------------------------------------------------------------- GamePix SDK v3

function gp() { return window.GamePix || null; }

function loadGamepixSdk() {
  return new Promise(function (resolve) {
    if (gp()) {
      note('gamepix:sdk:present');
      return resolve(true);
    }
    let settled = false;
    function finish(ok) {
      if (settled) return;
      settled = true;
      note('gamepix:sdk:' + (ok ? 'loaded' : 'unavailable'));
      resolve(!!ok);
    }
    const timer = setTimeout(function () { finish(!!gp()); }, CONFIG.bootTimeoutMs);
    // Manual lifecycle: the game reports loading progress, readiness and the start of
    // gameplay itself, which is what makes GamePix's analytics right.
    window.GamePixConfig = { lifecycle: 'manual' };
    const tag = document.createElement('script');
    tag.src = CONFIG.gamepixSdkUrl;
    tag.async = false;
    tag.onload = function () { clearTimeout(timer); finish(!!gp()); };
    tag.onerror = function () { clearTimeout(timer); finish(false); };
    document.head.appendChild(tag);
  });
}

// The SDK calls pause before its ads and player overlays and resume afterwards, and it
// may call either more than once in a row, so the game-side handlers are idempotent.
// soundOff / soundOn are the portal's own mute, kept apart from the player's setting.
function bindGamepixEvents() {
  const g = gp();
  if (!g || !g.events || typeof g.events.on !== 'function') {
    note('gamepix:events:unavailable');
    return;
  }
  const bind = function (name, target) {
    try {
      const off = g.events.on(name, function () {
        note('event:' + name);
        call(target);
      });
      note('on:' + name + ':' + (typeof off === 'function' ? 'accepted' : 'rejected'));
    } catch (e) {
      warn(e);
    }
  };
  bind('pause', 'pause');
  bind('resume', 'resume');
  bind('soundOff', 'soundOff');
  bind('soundOn', 'soundOn');
}

const gamepix = {
  id: 'gamepix',
  start: function () {
    return loadGamepixSdk().then(function (ok) {
      ready = !!ok && !!gp();
      if (ready) bindGamepixEvents();
      return ready;
    });
  },
  supported: function () {
    const g = gp();
    return !!(g && g.ads && typeof g.ads.reward === 'function');
  },
  // The SDK owns the ad, the pause and the outcome. Its promise resolves once with
  // success true only when the player watched to the end; a no-fill, an early close
  // and an error all come back false, and all three count as a refusal for this run.
  show: function () {
    const g = gp();
    if (!g || !g.ads || typeof g.ads.reward !== 'function') {
      return Promise.resolve({ success: false, message: 'sdk_unavailable', retire: false });
    }
    note('gamepix:reward:request');
    return Promise.resolve()
      .then(function () { return g.ads.reward(); })
      .then(function (result) {
        const ok = !!(result && result.success);
        note('gamepix:reward:' + (ok ? 'success' : 'no') + (result && result.message ? ':' + result.message : ''));
        return { success: ok, message: (result && result.message) || null, retire: !ok };
      })
      .catch(function (e) {
        warn(e);
        return { success: false, message: 'error', retire: true };
      });
  },
  loading: function (pct) {
    const g = gp();
    if (!g || !g.lifecycle || typeof g.lifecycle.loading !== 'function') return;
    try { g.lifecycle.loading(Math.max(0, Math.min(100, Math.round(Number(pct) || 0)))); } catch (e) { warn(e); }
  },
  loaded: function () {
    gamepix.loading(100);
    const g = gp();
    if (!g || !g.lifecycle || typeof g.lifecycle.loaded !== 'function') return;
    try {
      const waiting = g.lifecycle.loaded();
      if (waiting && waiting.catch) waiting.catch(function () {});
    } catch (e) { warn(e); }
  },
  gameStart: function () {
    const g = gp();
    if (!g || !g.lifecycle || typeof g.lifecycle.gameStart !== 'function') return;
    try { g.lifecycle.gameStart(); } catch (e) { warn(e); }
  }
};

// ------------------------------------------------------------- Playgama Bridge v2

function br() { return window.bridge || null; }

let bridgeWaiters = [];

function flushBridgeWaiters(result) {
  const list = bridgeWaiters;
  bridgeWaiters = [];
  for (let i = 0; i < list.length; i++) list[i](result);
}

// Bridge reports the ad through states: loading, opened, closed, rewarded, failed.
// Only 'rewarded' pays, which is the platform's own rule as well as ours. 'closed'
// (the player left early) and 'failed' (no fill, error) both count as a refusal.
function onBridgeRewardedState(state) {
  note('playgama:rewarded:' + state);
  if (state === 'rewarded') flushBridgeWaiters({ success: true });
  else if (state === 'closed' || state === 'failed') flushBridgeWaiters({ success: false, message: state, retire: true });
}

function bindBridgeEvents(b) {
  const names = b.EVENT_NAME || {};
  const platform = b.platform;
  if (!platform || typeof platform.on !== 'function') {
    note('playgama:platform:unavailable');
    return;
  }
  // The host fires these for its own overlays, tab switches and ads. The payload is
  // not trusted: the current property is read inside the handler instead.
  if (names.PAUSE_STATE_CHANGED) {
    platform.on(names.PAUSE_STATE_CHANGED, function () {
      let paused = true;
      try { paused = !!platform.isPaused; } catch (e) { warn(e); }
      note('event:pause_state:' + paused);
      call(paused ? 'pause' : 'resume');
    });
  }
  if (names.AUDIO_STATE_CHANGED) {
    platform.on(names.AUDIO_STATE_CHANGED, function () {
      let enabled = true;
      try { enabled = !!platform.isAudioEnabled; } catch (e) { warn(e); }
      note('event:audio_state:' + enabled);
      call(enabled ? 'soundOn' : 'soundOff');
    });
  }
  if (b.advertisement && typeof b.advertisement.on === 'function' && names.REWARDED_STATE_CHANGED) {
    b.advertisement.on(names.REWARDED_STATE_CHANGED, onBridgeRewardedState);
    note('on:rewarded_state_changed:accepted');
  }
}

// Playgama requires player data to travel through the Bridge Storage module so it can
// reach cloud saves, and it is one of the required SDK steps. The game's own store is a
// synchronous localStorage read taken before the first frame, and turning it async would
// reach into every screen that reads it. So the cloud copy is pulled in BEFORE the game
// bundle loads - bootPortal is awaited ahead of it - and every write of the profile key
// is mirrored back to Bridge. localStorage stays the single source the game reads, so
// there is still one code path and a mock or absent platform cannot break a save.
const SAVE_KEY = 'nile_profile_v2';
let saveMirror = false;

function saveRevision(json) {
  try { return JSON.parse(json || '{}').revision || 0; } catch (e) { return 0; }
}

function hydrateSave(b) {
  if (!b || !b.storage || typeof b.storage.get !== 'function') return Promise.resolve(false);
  return Promise.resolve()
    .then(function () { return b.storage.get([SAVE_KEY]); })
    .then(function (data) {
      const remote = data && data[0];
      if (typeof remote !== 'string' || !remote) return false;
      let local = null;
      try { local = localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
      // The newer revision wins, so a player who progressed on this device is never
      // rolled back by a stale cloud copy.
      if (saveRevision(remote) < saveRevision(local)) return false;
      try { localStorage.setItem(SAVE_KEY, remote); } catch (e) { return false; }
      note('playgama:storage:hydrated:' + saveRevision(remote));
      return true;
    })
    .catch(function (e) { warn(e); return false; });
}

function mirrorSave(b) {
  if (saveMirror || !b || !b.storage || typeof b.storage.set !== 'function') return;
  let proto;
  try { proto = Object.getPrototypeOf(window.localStorage); } catch (e) { return; }
  const original = proto && proto.setItem;
  if (typeof original !== 'function') return;
  proto.setItem = function (key, value) {
    const result = original.apply(this, arguments);
    if (key === SAVE_KEY) {
      try {
        const p = b.storage.set(key, String(value));
        if (p && typeof p.catch === 'function') p.catch(warn);
      } catch (e) { warn(e); }
    }
    return result;
  };
  saveMirror = true;
  note('playgama:storage:mirror');
}

const playgama = {
  id: 'playgama',
  start: function () {
    const b = br();
    if (!b) {
      note('playgama:sdk:missing');
      ready = false;
      return Promise.resolve(false);
    }
    // index.html puts the Bridge script in <head>, and bootPortal is awaited before the
    // game bundle loads, which is the startup order Playgama requires.
    return Promise.resolve()
      .then(function () { return typeof b.initialize === 'function' ? b.initialize() : true; })
      .then(function () {
        ready = true;
        let id = null;
        try { id = b.platform && b.platform.id; } catch (e) { warn(e); }
        note('playgama:initialized:' + (id || 'unknown'));
        bindBridgeEvents(b);
        // Saves go through the Bridge before the game reads its own store.
        return hydrateSave(b).then(function () { mirrorSave(b); return true; });
      })
      .catch(function (e) {
        warn(e);
        ready = false;
        return false;
      });
  },
  supported: function () {
    const b = br();
    try { return !!(b && b.advertisement && b.advertisement.isRewardedSupported); } catch (e) { return false; }
  },
  show: function () {
    const b = br();
    if (!b || !b.advertisement || typeof b.advertisement.showRewarded !== 'function') {
      return Promise.resolve({ success: false, message: 'sdk_unavailable', retire: false });
    }
    return new Promise(function (resolve) {
      let done = false;
      const timer = setTimeout(function () { finish({ success: false, message: 'timeout', retire: false }); }, CONFIG.silenceMs);
      function finish(result) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(result);
      }
      bridgeWaiters.push(finish);
      note('playgama:reward:request');
      try {
        b.advertisement.showRewarded();
      } catch (e) {
        warn(e);
        finish({ success: false, message: 'error', retire: true });
      }
    });
  },
  loading: function (pct) {
    const b = br();
    if (!b || typeof b.setGameLoadingProgress !== 'function') return;
    try { b.setGameLoadingProgress(Math.max(0, Math.min(100, Math.round(Number(pct) || 0)))); } catch (e) { warn(e); }
  },
  loaded: function () {
    playgama.loading(100);
    const b = br();
    if (!b || !b.platform || typeof b.platform.sendMessage !== 'function') return;
    try {
      b.platform.sendMessage('game_ready');
      note('playgama:game_ready');
    } catch (e) { warn(e); }
  },
  gameStart: function () {},
  // A full-screen ad at a natural pause. Nothing is granted for it, so it is fire and
  // forget: a missing method, a rejection or a throw is swallowed and play carries on.
  interstitial: function () {
    const b = br();
    if (!b || !b.advertisement || typeof b.advertisement.showInterstitial !== 'function') return false;
    try {
      const p = b.advertisement.showInterstitial();
      if (p && typeof p.catch === 'function') p.catch(warn);
    } catch (e) { warn(e); return false; }
    return true;
  },
};

// ------------------------------------------------------------------ the ladder

const lifecycle = {
  loading: function (pct) {
    if (adapter && adapter.loading) adapter.loading(pct);
  },
  // The title panel is laid out and can take a press.
  loaded: function () {
    if (adapter && adapter.loaded) adapter.loaded();
    note('lifecycle:loaded');
  },
  // Real gameplay starts.
  gameStart: function () {
    started = true;
    if (adapter && adapter.gameStart) adapter.gameStart();
    note('lifecycle:gameStart');
  }
};

function reviveUsed() {
  return !!(handlers && typeof handlers.reviveUsed === 'function' && handlers.reviveUsed());
}

function canOffer(kind) {
  if (!NilePortal.enabled) return { ok: false, reason: 'no_portal' };
  if (!ready || !adapter || !adapter.supported()) return { ok: false, reason: 'sdk_unavailable' };
  if (run.ads >= CONFIG.maxAdsPerRun) return { ok: false, reason: 'capped' };
  if (kind === 'revive') {
    if (reviveUsed()) return { ok: false, reason: 'used' };
    if (run.reviveDeclined) return { ok: false, reason: 'declined' };
    return { ok: true };
  }
  if (kind === 'ankh') {
    // The revive comes first. Currency is only on the table once that revive has been
    // spent, so the ladder can never start anywhere but the death screen.
    if (!reviveUsed()) return { ok: false, reason: 'revive_first' };
    if (run.ankhDeclined) return { ok: false, reason: 'declined' };
    return { ok: true };
  }
  return { ok: false, reason: 'unknown' };
}

function grant(kind) {
  if (handlers && typeof handlers.grant === 'function') {
    try { handlers.grant(kind); } catch (e) { warn(e); }
  }
}

function refresh() {
  if (handlers && typeof handlers.refreshOffers === 'function') {
    try { handlers.refreshOffers(); } catch (e) { warn(e); }
  }
}

function requestReward(kind) {
  if (pending) {
    note('reward:busy');
    return Promise.resolve({ success: false, message: 'busy', retire: false, quiet: true });
  }
  const offer = canOffer(kind);
  if (!offer.ok) {
    note('reward:closed:' + kind + ':' + offer.reason);
    return Promise.resolve({ success: false, message: offer.reason, retire: false, quiet: true });
  }
  const key = run.key;
  pending = true;
  note('reward:request:' + kind);
  return adapter.show()
    .then(function (result) {
      pending = false;
      const out = result || { success: false, retire: false };
      // A run that ended while the ad was up cannot be paid: the reward would land on
      // a fresh run that never watched anything. Drop it, count nothing, say nothing.
      if (key !== run.key) {
        note('reward:dropped:run_changed');
        return { success: false, message: 'run_changed', retire: false, quiet: true };
      }
      if (out.success) {
        run.ads += 1;
        note('reward:granted:' + kind + ':ads=' + run.ads);
        grant(kind);
        refresh();
        return out;
      }
      if (out.retire) {
        if (kind === 'revive') run.reviveDeclined = true;
        else run.ankhDeclined = true;
        note('reward:no:' + kind + ':' + (out.message || 'failed'));
        if (handlers && typeof handlers.offerFailed === 'function') handlers.offerFailed(kind);
      }
      refresh();
      return out;
    })
    .catch(function (e) {
      pending = false;
      warn(e);
      if (handlers && typeof handlers.offerFailed === 'function') handlers.offerFailed(kind);
      refresh();
      return { success: false, message: 'error', retire: false };
    });
}

const NilePortal = {
  // Flipped on by bootPortal. The game only wires itself up when this is true.
  enabled: false,
  edition: null,
  config: CONFIG,
  log: log,
  lifecycle: lifecycle,
  // The two lifecycle calls the game itself makes, at the two moments that matter.
  loaded: function () { lifecycle.loaded(); },
  gameStart: function () { lifecycle.gameStart(); },
  canOffer: canOffer,
  // True only when a portal SDK is up and can show a rewarded ad at all. A player who
  // refuses an offer, or an ad that does not fill, is not this: that is a decision the
  // player made or the platform failed to keep, and the free revive does not come back
  // for it.
  adsUsable: function () { return !!(ready && adapter && adapter.supported()); },
  requestReward: requestReward,
  // The game's death screen and Temple ask for a redraw whenever their state changes.
  refreshOffers: function () { refresh(); },
  ankhOfferOpen: function () { return canOffer('ankh').ok; },
  // The game's natural pause: the between-wave Temple. An interstitial may be shown
  // here, once per pause and only every INTERSTITIAL_EVERY pauses, and nowhere else -
  // never before the first run has started, never on the death screen while the revive
  // offer is up. Only the Playgama edition carries one; GamePix keeps running exactly
  // as its live listing does.
  templeOpened: function (info) {
    info = info || {};
    if (!NilePortal.enabled || !adapter || adapter.id !== 'playgama') return false;
    if (!ready || !started) return false;
    if (!info.betweenWaves || info.deathScreen) return false;
    const key = run.key + ':' + (info.wave || 0);
    if (key === lastPause) return false;
    lastPause = key;
    pauses += 1;
    if (pauses % INTERSTITIAL_EVERY !== 0) return false;
    const shown = adapter.interstitial();
    if (shown) {
      interstitials += 1;
      note('interstitial:request:' + key);
    }
    return shown;
  },
  // A new run is the only thing that resets the ladder.
  newRun: function () {
    run.key += 1;
    run.ads = 0;
    run.reviveDeclined = false;
    run.ankhDeclined = false;
    note('run:new:' + run.key);
    refresh();
    return run.key;
  },
  // Called once by game.js at boot with the game's own pause, mute, revive and shop.
  attach: function (api) {
    handlers = api;
    note('game:attached');
    if (adapter && adapter.id === 'playgama') {
      // Playgama requires the starting audio state to be applied, not only the events.
      let enabled = true;
      try {
        const b = br();
        enabled = !!(b && b.platform && b.platform.isAudioEnabled);
      } catch (e) { warn(e); }
      note('playgama:audio_enabled:' + enabled);
      if (!enabled) call('soundOff');
    }
    refresh();
    lifecycle.loading(10);
  },
  state: function () {
    return {
      edition: NilePortal.edition,
      enabled: NilePortal.enabled,
      ready: ready,
      supported: !!(adapter && adapter.supported()),
      pending: pending,
      run: { key: run.key, ads: run.ads, reviveDeclined: run.reviveDeclined, ankhDeclined: run.ankhDeclined },
      canRevive: canOffer('revive'),
      canAnkh: canOffer('ankh'),
      pauses: pauses,
      interstitials: interstitials,
      log: log.slice(-40)
    };
  }
};

window.NilePortal = NilePortal;

export async function bootPortal(edition) {
  if (edition !== 'gamepix' && edition !== 'playgama') {
    note('boot:no_portal');
    return false;
  }
  adapter = edition === 'playgama' ? playgama : gamepix;
  NilePortal.edition = edition;
  NilePortal.enabled = true;
  const ok = await adapter.start();
  if (!ok) note('boot:sdk_unavailable');
  return ok;
}
