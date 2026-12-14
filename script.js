/*
 * VibeLab — generative mood-music synthesizer (WebAudio, zero backend).
 * Pick a mood preset, tune tempo / brightness / space / volume /
 * waveform, and hear chord pads + a random-walk melody synthesized
 * live through a low-pass filter and echo. Vibes can be saved to
 * localStorage and shared as links that encode the full state.
 */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  var PRESETS = {
    calm: {
      label: '😌 Calm', sub: 'slow major pads · gentle melody',
      wave: 'sine', tempo: 78, bright: 1800, space: 35, vol: 80,
      chords: [[261.63, 329.63, 392.00, 493.88], [220.00, 261.63, 329.63, 392.00], [174.61, 220.00, 261.63, 329.63], [196.00, 246.94, 293.66, 329.63]],
      melody: [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50], sparsity: 0.55
    },
    focus: {
      label: '🎯 Focus', sub: 'soft minor pads · steady pulse',
      wave: 'triangle', tempo: 92, bright: 1200, space: 25, vol: 70,
      chords: [[220.00, 261.63, 329.63, 392.00], [174.61, 220.00, 261.63, 329.63], [130.81, 164.81, 196.00, 261.63], [196.00, 246.94, 293.66, 392.00]],
      melody: [440.00, 523.25, 587.33, 659.25, 783.99], sparsity: 0.5
    },
    happy: {
      label: '☀️ Happy', sub: 'bright major bounce · upbeat melody',
      wave: 'triangle', tempo: 112, bright: 3200, space: 20, vol: 85,
      chords: [[261.63, 329.63, 392.00], [196.00, 246.94, 293.66], [220.00, 261.63, 329.63], [174.61, 220.00, 261.63]],
      melody: [523.25, 659.25, 783.99, 1046.50, 1318.50], sparsity: 0.7
    },
    sad: {
      label: '🌧️ Sad', sub: 'slow minor pads · sparse melody',
      wave: 'sine', tempo: 62, bright: 900, space: 55, vol: 75,
      chords: [[220.00, 261.63, 329.63], [174.61, 220.00, 261.63], [261.63, 329.63, 392.00], [196.00, 246.94, 293.66]],
      melody: [440.00, 523.25, 587.33, 659.25, 783.99], sparsity: 0.35
    },
    energy: {
      label: '⚡ Energy', sub: 'fast saw pulses · driving melody',
      wave: 'sawtooth', tempo: 128, bright: 2600, space: 15, vol: 65,
      chords: [[146.83, 220.00, 293.66], [110.00, 164.81, 220.00], [164.81, 246.94, 329.63], [196.00, 293.66, 392.00]],
      melody: [587.33, 659.25, 739.99, 880.00, 1174.66], sparsity: 0.8
    }
  };

  var state = {
    preset: 'calm', tempo: 78, bright: 1800, space: 35, vol: 80, wave: 'sine'
  };

  function clampNum(v, lo, hi, fallback) {
    v = Number(v);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(hi, Math.max(lo, v));
  }

  function sanitizeState(s) {
    if (!s || typeof s !== 'object') return null;
    var preset = PRESETS[s.preset] ? s.preset : 'calm';
    var wave = ['sine', 'triangle', 'square', 'sawtooth'].indexOf(s.wave) >= 0 ? s.wave : PRESETS[preset].wave;
    return {
      preset: preset,
      tempo: Math.round(clampNum(s.tempo, 40, 160, PRESETS[preset].tempo)),
      bright: Math.round(clampNum(s.bright, 300, 8000, PRESETS[preset].bright)),
      space: Math.round(clampNum(s.space, 0, 90, PRESETS[preset].space)),
      vol: Math.round(clampNum(s.vol, 0, 100, PRESETS[preset].vol)),
      wave: wave
    };
  }

  /* ---------------- toast + clipboard ---------------- */

  var toastTimer = null;
  function showToast(message) {
    var toast = $('toast');
    toast.textContent = message;
    toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.hidden = true; }, 3200);
  }

  function copyText(text, message) {
    function done() { showToast(message || 'Copied to clipboard.'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
  }

  /* ---------------- audio engine ---------------- */

  var actx = null, master = null, analyser = null, filter = null;
  var padBus = null, melBus = null, delayNode = null, delayFb = null, delayWet = null;
  var playing = false, chordInt = null, melInt = null;
  var chordIdx = 0, melIdx = 2;

  function beatSec() { return 60 / state.tempo; }
  function barSec() { return beatSec() * 4; }

  function ensureAudio() {
    if (actx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('WebAudio is not supported in this browser.');
    actx = new AC();

    master = actx.createGain();
    master.gain.value = (state.vol / 100) * 0.9;

    var comp = actx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;

    analyser = actx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;

    master.connect(comp);
    comp.connect(analyser);
    analyser.connect(actx.destination);

    filter = actx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = state.bright;
    filter.Q.value = 0.7;
    filter.connect(master);

    padBus = actx.createGain();
    padBus.gain.value = 0.9;
    padBus.connect(filter);

    melBus = actx.createGain();
    melBus.gain.value = 0.55;
    melBus.connect(filter);

    delayNode = actx.createDelay(2.0);
    delayNode.delayTime.value = beatSec() * 0.75;
    delayFb = actx.createGain();
    delayFb.gain.value = (state.space / 100) * 0.45;
    delayWet = actx.createGain();
    delayWet.gain.value = (state.space / 100) * 0.6;
    filter.connect(delayNode);
    delayNode.connect(delayFb);
    delayFb.connect(delayNode);
    delayNode.connect(delayWet);
    delayWet.connect(master);
  }

  function applyLiveParams() {
    if (!actx) return;
    var t = actx.currentTime;
    filter.frequency.setTargetAtTime(state.bright, t, 0.05);
    master.gain.setTargetAtTime((state.vol / 100) * 0.9, t, 0.05);
    delayWet.gain.setTargetAtTime((state.space / 100) * 0.6, t, 0.05);
    delayFb.gain.setTargetAtTime((state.space / 100) * 0.45, t, 0.05);
    delayNode.delayTime.setTargetAtTime(beatSec() * 0.75, t, 0.05);
  }

  function playChord(freqs) {
    if (!actx || !playing) return;
    var preset = PRESETS[state.preset];
    var dur = barSec() * 1.15;
    var level = state.wave === 'sawtooth' ? 0.055 : (state.wave === 'square' ? 0.07 : 0.15);
    var t = actx.currentTime;
    freqs.forEach(function (f) {
      var osc = actx.createOscillator();
      osc.type = state.wave;
      osc.frequency.value = f;
      var g = actx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level, t + 0.4);
      g.gain.setValueAtTime(level, t + Math.max(0.45, dur * 0.55));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(padBus);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    });
    void preset;
  }

  function playMelodyNote() {
    if (!actx || !playing) return;
    var preset = PRESETS[state.preset];
    var step = Math.floor(Math.random() * 5) - 2;
    melIdx = Math.min(preset.melody.length - 1, Math.max(0, melIdx + step));
    var f = preset.melody[melIdx];
    var t = actx.currentTime;
    var osc = actx.createOscillator();
    osc.type = state.wave === 'sawtooth' ? 'triangle' : state.wave;
    osc.frequency.value = f;
    var g = actx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc.connect(g);
    g.connect(melBus);
    osc.start(t);
    osc.stop(t + 0.55);
  }

  function stopSchedulers() {
    if (chordInt) { clearInterval(chordInt); chordInt = null; }
    if (melInt) { clearInterval(melInt); melInt = null; }
  }

  function startSchedulers() {
    stopSchedulers();
    var preset = PRESETS[state.preset];
    playChord(preset.chords[chordIdx % preset.chords.length]);
    chordIdx = (chordIdx + 1) % preset.chords.length;
    chordInt = setInterval(function () {
      playChord(preset.chords[chordIdx % preset.chords.length]);
      chordIdx = (chordIdx + 1) % preset.chords.length;
    }, barSec() * 1000);
    melInt = setInterval(function () {
      if (Math.random() < preset.sparsity) playMelodyNote();
    }, beatSec() * 1000);
  }

  function setPlayUI() {
    var btn = $('playBtn');
    btn.textContent = playing ? '❚❚' : '▶';
    btn.classList.toggle('playing', playing);
    btn.setAttribute('aria-label', playing ? 'Pause the music' : 'Play the music');
  }

  function togglePlay() {
    if (!playing) {
      try {
        ensureAudio();
      } catch (e) {
        showToast('Sorry — WebAudio is not supported in this browser.');
        return;
      }
      var p = actx.resume();
      var begin = function () {
        playing = true;
        applyLiveParams();
        startSchedulers();
        setPlayUI();
      };
      if (p && p.then) p.then(begin).catch(begin);
      else begin();
    } else {
      playing = false;
      stopSchedulers();
      if (actx && actx.suspend) actx.suspend();
      setPlayUI();
    }
  }

  $('playBtn').addEventListener('click', togglePlay);
  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space') return;
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    e.preventDefault();
    togglePlay();
  });

  /* ---------------- visualizer ---------------- */

  var canvas = $('viz');
  var ctx2d = canvas.getContext('2d');
  var freqData = null;

  function fitCanvas() {
    var r = canvas.getBoundingClientRect();
    canvas.width = Math.max(320, Math.floor(r.width * 2));
    canvas.height = Math.max(160, Math.floor(r.height * 2));
  }
  window.addEventListener('resize', fitCanvas);
  fitCanvas();

  function drawLoop(now) {
    requestAnimationFrame(drawLoop);
    var W = canvas.width, H = canvas.height;
    ctx2d.clearRect(0, 0, W, H);
    var bars = 48;
    var grad = ctx2d.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, '#f04b22');
    grad.addColorStop(0.5, '#a855f7');
    grad.addColorStop(1, '#38bdf8');
    ctx2d.fillStyle = grad;

    var useLive = !!(analyser && playing);
    if (useLive) {
      if (!freqData || freqData.length !== analyser.frequencyBinCount) {
        freqData = new Uint8Array(analyser.frequencyBinCount);
      }
      analyser.getByteFrequencyData(freqData);
    }
    var bw = W / bars;
    for (var i = 0; i < bars; i++) {
      var v;
      if (useLive) {
        var idx = Math.floor(Math.pow(i / bars, 1.6) * freqData.length * 0.75);
        v = freqData[idx] / 255;
      } else {
        v = 0.10 + 0.07 * (0.5 + 0.5 * Math.sin(now / 900 + i * 0.65));
      }
      var h = Math.max(3, v * (H - 30));
      ctx2d.globalAlpha = useLive ? 0.95 : 0.55;
      var x = i * bw + bw * 0.18;
      var w = bw * 0.64;
      var y = H - h - 6;
      ctx2d.beginPath();
      if (ctx2d.roundRect) ctx2d.roundRect(x, y, w, h, 5);
      else ctx2d.rect(x, y, w, h);
      ctx2d.fill();
    }
    ctx2d.globalAlpha = 1;
  }
  requestAnimationFrame(drawLoop);

  /* ---------------- state / presets / controls ---------------- */

  function paintLabels() {
    $('tempoVal').textContent = state.tempo + ' BPM';
    $('brightVal').textContent = state.bright + ' Hz';
    $('spaceVal').textContent = state.space + '%';
    $('volVal').textContent = state.vol + '%';
  }

  function syncUiFromState() {
    $('tempo').value = state.tempo;
    $('bright').value = state.bright;
    $('space').value = state.space;
    $('vol').value = state.vol;
    $('wave').value = state.wave;
    paintLabels();
    var preset = PRESETS[state.preset];
    $('nowName').textContent = preset.label;
    $('nowSub').textContent = preset.sub + ' · ' + state.wave + ' waves';
    document.querySelectorAll('.preset[data-preset]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-preset') === state.preset);
    });
  }

  function readControls() {
    state.tempo = Number($('tempo').value);
    state.bright = Number($('bright').value);
    state.space = Number($('space').value);
    state.vol = Number($('vol').value);
    state.wave = $('wave').value;
    paintLabels();
    $('nowSub').textContent = PRESETS[state.preset].sub + ' · ' + state.wave + ' waves';
    applyLiveParams();
  }

  function applyState(newState, restart) {
    var clean = sanitizeState(newState);
    if (!clean) return;
    state = clean;
    syncUiFromState();
    applyLiveParams();
    if (playing && restart !== false) startSchedulers();
  }

  function applyPreset(name) {
    var p = PRESETS[name];
    if (!p) return;
    applyState({
      preset: name, tempo: p.tempo, bright: p.bright,
      space: p.space, vol: p.vol, wave: p.wave
    }, true);
  }

  document.querySelectorAll('.preset[data-preset]').forEach(function (b) {
    b.addEventListener('click', function () { applyPreset(b.getAttribute('data-preset')); });
  });

  $('diceBtn').addEventListener('click', function () {
    var keys = Object.keys(PRESETS).filter(function (k) { return k !== state.preset; });
    applyPreset(keys[Math.floor(Math.random() * keys.length)]);
    showToast('Rolled: ' + PRESETS[state.preset].label);
  });

  ['tempo', 'bright', 'space', 'vol'].forEach(function (id) {
    $(id).addEventListener('input', readControls);
  });
  $('tempo').addEventListener('change', function () {
    if (playing) startSchedulers();
  });
  $('wave').addEventListener('change', readControls);

  /* ---------------- saved vibes + sharing ---------------- */

  var FAV_KEY = 'vibeLabFavs';

  function loadFavs() {
    try {
      var raw = localStorage.getItem(FAV_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveFavs(favs) {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(favs)); } catch (e) { /* private mode */ }
  }

  function renderFavs() {
    var list = $('favList');
    list.innerHTML = '';
    var favs = loadFavs();
    if (!favs.length) {
      var p = document.createElement('p');
      p.className = 'muted';
      p.id = 'favEmpty';
      p.textContent = 'No saved vibes yet — tune something, then save it.';
      list.appendChild(p);
      return;
    }
    favs.forEach(function (fav, idx) {
      var item = document.createElement('div');
      item.className = 'fav-item';

      var main = document.createElement('div');
      main.className = 'fav-main';
      var name = document.createElement('div');
      name.className = 'fav-name';
      name.textContent = fav.name;
      var meta = document.createElement('div');
      meta.className = 'fav-meta';
      var s = sanitizeState(fav.state) || state;
      meta.textContent = PRESETS[s.preset].label + ' · ' + s.tempo + ' BPM · ' + s.wave;
      main.appendChild(name);
      main.appendChild(meta);

      var load = document.createElement('button');
      load.type = 'button';
      load.className = 'mini-btn';
      load.textContent = 'Load';
      load.addEventListener('click', function () {
        applyState(fav.state, true);
        showToast('Loaded "' + fav.name + '".');
      });

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'mini-btn del';
      del.textContent = '✕';
      del.setAttribute('aria-label', 'Delete saved vibe');
      del.addEventListener('click', function () {
        var all = loadFavs();
        all.splice(idx, 1);
        saveFavs(all);
        renderFavs();
        showToast('Deleted "' + fav.name + '".');
      });

      item.appendChild(main);
      item.appendChild(load);
      item.appendChild(del);
      list.appendChild(item);
    });
  }

  $('saveBtn').addEventListener('click', function () {
    var name = $('favName').value.trim() || PRESETS[state.preset].label + ' vibe';
    var favs = loadFavs();
    favs.unshift({ name: name, state: Object.assign({}, state) });
    saveFavs(favs.slice(0, 24));
    renderFavs();
    $('favName').value = '';
    showToast('Saved "' + name + '".');
  });

  function encodeState() {
    return btoa(unescape(encodeURIComponent(JSON.stringify(state))));
  }

  function stateUrl() {
    return window.location.origin + window.location.pathname + '#vibe=' + encodeState();
  }

  $('shareBtn').addEventListener('click', function () {
    var url = stateUrl();
    try { history.replaceState(null, '', '#vibe=' + encodeState()); } catch (e) { /* ignore */ }
    copyText(url, 'Vibe link copied — anyone opening it hears your exact vibe.');
  });

  /* ---------------- init (hash state wins) ---------------- */

  (function initFromHash() {
    var m = window.location.hash.match(/#vibe=([A-Za-z0-9+/=_-]+)/);
    if (m) {
      try {
        var decoded = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
        var clean = sanitizeState(decoded);
        if (clean) {
          state = clean;
          return;
        }
      } catch (e) { /* fall through to default */ }
    }
  })();

  syncUiFromState();
  renderFavs();
  setPlayUI();

  /* Offline support (PWA): register the service worker over http(s). */
  if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline is a bonus, never fatal */ });
    });
  }

  /* Test/automation hook */
  window.VibeLab = {
    getState: function () {
      return {
        state: Object.assign({}, state),
        playing: playing,
        ctxState: actx ? actx.state : null,
        favCount: loadFavs().length
      };
    },
    applyPreset: applyPreset,
    togglePlay: togglePlay
  };
})();
