/*
 * RealSheet + - Support hors ligne complet (PWA & file://).
 * 1. Repli audio WebAudio polyphonique si les SoundFonts distants (paulrosen.github.io)
 *    sont inaccessibles hors ligne ou non encore mis en cache.
 * 2. Indicateur discret "Hors ligne" / "Offline" et message clair pour les actions réseau.
 * 3. Demande de stockage persistant (navigator.storage.persist) pour protéger IndexedDB.
 */
(function () {
  'use strict';

  function isFrenchUi() {
    var lang = '';
    try {
      lang = localStorage.getItem('RealSheetLang') || document.documentElement.lang || navigator.language || '';
    } catch (e) {
      lang = navigator.language || '';
    }
    return /^fr/i.test(String(lang));
  }

  // --- 1. Stockage persistant pour préserver les tunebooks IndexedDB ----------
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(function () {});
    }
  } catch (e) {}

  // --- 2. Synthétiseur WebAudio de secours (100 % hors ligne) -----------------
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function installOfflineSynthFallback() {
    if (!window.ABCJS || !window.ABCJS.synth || !window.ABCJS.synth.CreateSynth) return;
    if (window.ABCJS.synth.CreateSynth.__rsOfflineWrapped) return;

    var OriginalCreateSynth = window.ABCJS.synth.CreateSynth;

    var WrappedCreateSynth = function () {
      var realSynth = new OriginalCreateSynth();
      var useFallback = false;
      var fallbackVisual = null;
      var fallbackOptions = {};
      var ac = null;
      var masterGain = null;
      var activeNodes = [];
      var scheduleTimers = [];
      var running = false;

      function clearFallbackAudio() {
        running = false;
        for (var i = 0; i < scheduleTimers.length; i++) {
          clearTimeout(scheduleTimers[i]);
        }
        scheduleTimers = [];
        for (var j = 0; j < activeNodes.length; j++) {
          try { activeNodes[j].stop(); } catch (e) {}
          try { activeNodes[j].disconnect(); } catch (e) {}
        }
        activeNodes = [];
        if (masterGain) {
          try { masterGain.disconnect(); } catch (e) {}
          masterGain = null;
        }
      }

      function scheduleNote(ctx, dest, startSec, durSec, midiPitch, velocity) {
        if (!running || durSec <= 0) return;
        var freq = midiToFreq(midiPitch);
        var vel = Math.max(0.05, Math.min(1, (velocity || 90) / 127));
        var peak = 0.12 * vel;

        var osc1 = ctx.createOscillator();
        var osc2 = ctx.createOscillator();
        var filter = ctx.createBiquadFilter();
        var gain = ctx.createGain();

        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, startSec);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq, startSec);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(4000, Math.max(900, freq * 5)), startSec);
        filter.frequency.exponentialRampToValueAtTime(Math.min(1800, Math.max(450, freq * 2)), startSec + durSec);

        var osc2Gain = ctx.createGain();
        osc2Gain.gain.setValueAtTime(0.45, startSec);

        var attack = Math.min(0.012, durSec * 0.15);
        var release = Math.min(0.12, durSec * 0.4);
        var sustainAt = Math.max(startSec + attack, startSec + durSec - release);

        gain.gain.setValueAtTime(0.0001, startSec);
        gain.gain.linearRampToValueAtTime(peak, startSec + attack);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.55), sustainAt);
        gain.gain.exponentialRampToValueAtTime(0.0001, startSec + durSec);

        osc1.connect(filter);
        osc2.connect(osc2Gain);
        osc2Gain.connect(filter);
        filter.connect(gain);
        gain.connect(dest);

        osc1.start(startSec);
        osc2.start(startSec);
        osc1.stop(startSec + durSec + 0.03);
        osc2.stop(startSec + durSec + 0.03);

        activeNodes.push(osc1, osc2);
      }

      function playFallback() {
        if (!fallbackVisual || typeof fallbackVisual.setUpAudio !== 'function') {
          return Promise.reject(new Error('No visualObj for offline synth'));
        }
        var AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return Promise.reject(new Error('AudioContext not supported'));

        if (!ac || ac.state === 'closed') {
          ac = new AudioCtx();
        }
        var resumePromise = ac.state === 'suspended' ? ac.resume() : Promise.resolve();

        return resumePromise.then(function () {
          clearFallbackAudio();
          running = true;
          masterGain = ac.createGain();
          masterGain.gain.setValueAtTime(0.85, ac.currentTime);
          masterGain.connect(ac.destination);

          var flattened = fallbackVisual.setUpAudio(fallbackOptions);
          var msPerMeasure = (typeof fallbackVisual.millisecondsPerMeasure === 'function')
            ? fallbackVisual.millisecondsPerMeasure(flattened.tempo)
            : 1000;
          var secPerMeasure = msPerMeasure / 1000;
          var baseTime = ac.currentTime + 0.04;

          var tracks = flattened.tracks || [];
          var notes = [];
          for (var ti = 0; ti < tracks.length; ti++) {
            var tr = tracks[ti];
            for (var ei = 0; ei < tr.length; ei++) {
              var ev = tr[ei];
              if (ev && ev.cmd === 'note' && typeof ev.pitch === 'number') {
                notes.push({
                  startSec: (ev.start || 0) * secPerMeasure,
                  durSec: Math.max(0.04, (ev.duration || 0.25) * secPerMeasure),
                  pitch: ev.pitch,
                  volume: ev.volume
                });
              }
            }
          }

          // Trier chronologiquement toutes les pistes (mélodie + accords d'accompagnement)
          notes.sort(function (a, b) { return a.startSec - b.startSec; });

          // Planification par fenêtres pour éviter de saturer WebAudio sur les longs morceaux
          var LOOKAHEAD_SEC = 4.0;
          var nextIdx = 0;

          function pump() {
            if (!running || !ac || !masterGain) return;
            var elapsed = ac.currentTime - baseTime;
            var horizon = elapsed + LOOKAHEAD_SEC;
            while (nextIdx < notes.length && notes[nextIdx].startSec <= horizon) {
              var n = notes[nextIdx++];
              if (n.startSec + n.durSec >= elapsed - 0.05) {
                var st = Math.max(ac.currentTime, baseTime + n.startSec);
                scheduleNote(ac, masterGain, st, n.durSec, n.pitch, n.volume);
              }
            }
            if (nextIdx < notes.length) {
              scheduleTimers.push(setTimeout(pump, 1000));
            }
          }

          pump();
        });
      }

      this.init = function (opts) {
        opts = opts || {};
        fallbackVisual = opts.visualObj || null;
        if ((location.protocol === 'http:' || location.protocol === 'https:') && (!opts.options || !opts.options.soundFontUrl)) {
          opts = Object.assign({}, opts, {
            options: Object.assign({ soundFontUrl: 'soundfont/', soundFontVolumeMultiplier: 3 }, opts.options || {})
          });
        }
        fallbackOptions = opts.options || {};
        useFallback = false;

        return realSynth.init(opts).catch(function (err) {
          if (fallbackVisual && typeof fallbackVisual.setUpAudio === 'function') {
            useFallback = true;
            return { status: 'offline-fallback', originalError: err };
          }
          throw err;
        });
      };

      this.prime = function () {
        if (useFallback) return Promise.resolve({ status: 'offline-fallback' });
        return realSynth.prime().catch(function (err) {
          if (fallbackVisual && typeof fallbackVisual.setUpAudio === 'function') {
            useFallback = true;
            return { status: 'offline-fallback', originalError: err };
          }
          throw err;
        });
      };

      this.start = function () {
        if (useFallback) return playFallback();
        return realSynth.start();
      };

      this.stop = function () {
        if (useFallback) {
          clearFallbackAudio();
          return;
        }
        return realSynth.stop();
      };

      this.pause = function () {
        if (!useFallback && typeof realSynth.pause === 'function') return realSynth.pause();
      };

      this.resume = function () {
        if (!useFallback && typeof realSynth.resume === 'function') return realSynth.resume();
      };

      this.seek = function (pct, units) {
        if (!useFallback && typeof realSynth.seek === 'function') return realSynth.seek(pct, units);
      };
    };

    WrappedCreateSynth.__rsOfflineWrapped = true;
    window.ABCJS.synth.CreateSynth = WrappedCreateSynth;
  }

  // --- 3. Indicateur visuel "Hors ligne" & garde-fou forum -------------------
  var badgeEl = null;

  function updateOfflineBadge() {
    if (!document.body) return;
    if (!badgeEl) {
      badgeEl = document.createElement('div');
      badgeEl.id = 'rsOfflineBadge';
      badgeEl.className = 'rs-offline-badge';
      badgeEl.setAttribute('role', 'status');
      badgeEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(badgeEl);
    }
    var offline = navigator.onLine === false;
    badgeEl.textContent = isFrenchUi() ? 'Hors ligne' : 'Offline';
    badgeEl.style.display = offline ? 'inline-flex' : 'none';
  }

  function guardOfflineForumClicks() {
    document.addEventListener('click', function (ev) {
      if (navigator.onLine !== false) return;
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href*="forum"]') : null;
      if (!a) return;
      ev.preventDefault();
      ev.stopPropagation();
      var msg = isFrenchUi()
        ? 'Connexion Internet requise pour parcourir le forum en ligne.\n\nVos recueils déjà importés, favoris, notes et l’import de fichiers locaux (.abc / .abct / .txt) restent disponibles hors ligne.'
        : 'An internet connection is required to browse the online forum.\n\nYour already imported tunebooks, favorites, notes, and local file imports (.abc / .abct / .txt) remain available offline.';
      window.alert(msg);
    }, true);
  }

  function hookSystemUpdateButton() {
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('#systemUpdateButton') : null;
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();

      if (navigator.onLine === false) {
        window.alert(isFrenchUi()
          ? 'Connexion Internet requise pour mettre à jour l’application.'
          : 'An internet connection is required to update the app.');
        return;
      }

      var origHtml = btn.innerHTML;
      btn.innerHTML = '<u>' + (isFrenchUi() ? 'Mise à jour en cours…' : 'Updating…') + '</u>';

      var tasks = [];
      try {
        if ('caches' in window && caches.keys) {
          tasks.push(caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (k) {
              // Conserver les SoundFonts déjà téléchargés, purger tous les caches de l'app
              if (k.indexOf('soundfonts') !== -1) return Promise.resolve();
              return caches.delete(k);
            }));
          }));
        }
      } catch (e) {}

      try {
        if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
          tasks.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
            return Promise.all(regs.map(function (r) { return r.unregister(); }));
          }));
        }
      } catch (e) {}

      Promise.all(tasks).catch(function () {}).then(function () {
        var cleanUrl = location.href.split('#')[0].split('?')[0];
        window.location.replace(cleanUrl + '?rs_upd=' + Date.now());
      });

      setTimeout(function () { btn.innerHTML = origHtml; }, 8000);
    }, true);
  }

  function init() {
    installOfflineSynthFallback();
    updateOfflineBadge();
    guardOfflineForumClicks();
    hookSystemUpdateButton();
    window.addEventListener('online', updateOfflineBadge);
    window.addEventListener('offline', updateOfflineBadge);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
