// Test double for Playgama Bridge v2.
//
// It implements the surface documented at wiki.playgama.com/playgama/bridge-sdk/api that
// portal.js uses: initialize, the loading progress, game_ready, the pause and audio
// events, rewarded ads reported through REWARDED_STATE_CHANGED, and the interstitial
// call the pause screen makes. Test only; it is never shipped.
(function () {
  // ?bridge=rewarded|closed|failed|double picks the outcome for this page load.
  var q = (location.search.match(/[?&]bridge=([a-z]+)/) || [])[1];
  var outcome = q || window.__BRIDGE_OUTCOME || 'rewarded';
  // ?interstitial=fail rejects, ?interstitial=throw throws; anything else resolves.
  var intQ = (location.search.match(/[?&]interstitial=([a-z]+)/) || [])[1];
  var intOutcome = intQ || 'shown';
  var log = [];
  var adSubs = [];
  var platSubs = {};
  var state = 'closed';
  var platform = {
    id: 'test_portal',
    language: 'en',
    isPaused: false,
    isAudioEnabled: true,
    isExternalLinksAllowed: true,
    sendMessage: function (message) { log.push('message:' + message); return Promise.resolve(); },
    on: function (name, cb) {
      (platSubs[name] = platSubs[name] || []).push(cb);
      log.push('platform.on:' + name);
      return function () {};
    }
  };

  function platEmit(name, value) {
    var list = (platSubs[name] || []).slice();
    for (var i = 0; i < list.length; i++) {
      try { list[i](value); } catch (e) { log.push('handler_error:' + name); }
    }
  }

  function setState(next) {
    state = next;
    log.push('rewarded_state:' + next);
    var list = adSubs.slice();
    for (var i = 0; i < list.length; i++) {
      try { list[i](next); } catch (e) { log.push('handler_error:rewarded'); }
    }
  }

  var advertisement = {
    get isRewardedSupported() { return true; },
    get rewardedState() { return state; },
    on: function (name, cb) {
      adSubs.push(cb);
      log.push('advertisement.on:' + name);
      return function () {};
    },
    get isInterstitialSupported() { return true; },
    showInterstitial: function () {
      log.push('showInterstitial');
      if (intOutcome === 'throw') throw new Error('bridge exploded');
      return new Promise(function (resolve, reject) {
        setTimeout(function () {
          if (intOutcome === 'fail') {
            log.push('interstitial_state:failed');
            reject(new Error('no fill'));
            return;
          }
          log.push('interstitial_state:closed');
          resolve({ success: true });
        }, 60);
      });
    },
    showRewarded: function (placement) {
      log.push('showRewarded:' + (placement || ''));
      setState('loading');
      setTimeout(function () {
        setState('opened');
        platform.isPaused = true;
        platEmit('pause_state_changed', true);
        setTimeout(function () {
          if (outcome === 'double') {
            // A host that reports the same ad twice must still pay once.
            setState('rewarded');
            setState('rewarded');
            setState('closed');
          } else if (outcome === 'rewarded') {
            setState('rewarded');
            setState('closed');
          } else if (outcome === 'closed') {
            setState('closed');
          } else {
            setState('failed');
          }
          platform.isPaused = false;
          platEmit('pause_state_changed', false);
        }, 150);
      }, 100);
    }
  };

  window.bridge = {
    EVENT_NAME: {
      INTERSTITIAL_STATE_CHANGED: 'interstitial_state_changed',
      REWARDED_STATE_CHANGED: 'rewarded_state_changed',
      AUDIO_STATE_CHANGED: 'audio_state_changed',
      PAUSE_STATE_CHANGED: 'pause_state_changed',
      VISIBILITY_STATE_CHANGED: 'visibility_state_changed'
    },
    initialize: function () { log.push('initialize'); return Promise.resolve(); },
    setGameLoadingProgress: function (pct) { log.push('progress:' + pct); },
    platform: platform,
    advertisement: advertisement
  };
  window.__BRIDGE = {
    setOutcome: function (o) { outcome = o; log.push('outcome:' + o); },
    setInterstitialOutcome: function (o) { intOutcome = o; log.push('interstitial_outcome:' + o); },
    setAudioEnabled: function (on) { platform.isAudioEnabled = !!on; platEmit('audio_state_changed', !!on); },
    setPaused: function (on) { platform.isPaused = !!on; platEmit('pause_state_changed', !!on); },
    log: log
  };
})();
