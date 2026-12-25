// Test double for the GamePix SDK v3.
//
// It implements exactly the surface documented at partners.gamepix.com/sdk/doc/javascript
// that portal.js uses, and nothing else. Test only: it is never shipped, and build.mjs
// keeps tests/ out of every archive. The outcome of an ad is set by the page before the
// game boots, so one stub covers a completed ad, a no-fill and an early close.
(function () {
  // ?gpx=success|nofill|closed|error|slow picks the outcome for this page load.
  var q = (location.search.match(/[?&]gpx=([a-z]+)/) || [])[1];
  var outcome = q || window.__GPX_OUTCOME || 'success';
  var log = [];
  var events = {};
  window.__GPX_LOG = log;

  function emit(name) {
    var list = (events[name] || []).slice();
    for (var i = 0; i < list.length; i++) {
      try { list[i](); } catch (e) { log.push('handler_error:' + name); }
    }
  }

  var api = {
    events: {
      on: function (name, cb) {
        (events[name] = events[name] || []).push(cb);
        log.push('on:' + name);
        return function () {};
      }
    },
    lifecycle: {
      loading: function (pct) { log.push('loading:' + pct); return Promise.resolve(); },
      loaded: function () { log.push('loaded'); return Promise.resolve(); },
      gameStart: function () { log.push('gameStart'); }
    },
    ads: {
      interstitial: function () { log.push('interstitial:request'); return Promise.resolve({ success: true }); },
      // The real SDK pauses the game before the ad and resumes it just before the
      // promise resolves; the stub does the same so the wiring is exercised.
      reward: function () {
        log.push('reward:request');
        return new Promise(function (resolve) {
          if (outcome === 'slow') {
            // Resolves long after the tap, so a run can end while the ad is in flight.
            setTimeout(function () { resolve({ success: true }); }, 6000);
            return;
          }
          setTimeout(function () {
            emit('pause');
            setTimeout(function () {
              emit('resume');
              if (outcome === 'success') resolve({ success: true });
              else if (outcome === 'nofill') resolve({ success: false, message: 'Rewarded ad no-fill' });
              else if (outcome === 'closed') resolve({ success: false, message: 'Reward ad closed by the player' });
              else resolve({ success: false, message: 'Rewarded ad error' });
            }, 150);
          }, 120);
        });
      }
    },
    lang: function () { return 'en'; }
  };

  window.GamePix = api;
  window.__GPX = {
    setOutcome: function (o) { outcome = o; log.push('outcome:' + o); },
    emit: emit,
    log: log
  };
})();
