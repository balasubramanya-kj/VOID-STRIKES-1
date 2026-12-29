/* VOID STRIKES X — fully synthesized audio (WebAudio). No audio files,
   no copyrighted material. Starts only after a user interaction. */
(function () {
  'use strict';
  var ctx = null, musicGain = null, sfxGain = null, musicTimer = null, step = 0;
  var windSrc = null, windGain = null, windFilter = null;
  var engineOsc = null, engineGain = null, engineFilter = null;
  var rainSrc = null, rainGain = null, rainFilter = null;
  var settings = { music: 35, sfx: 80, mute: false };

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    musicGain = ctx.createGain(); musicGain.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.connect(ctx.destination);
    applyVolumes();
    return true;
  }
  function applyVolumes() {
    if (!ctx) return;
    musicGain.gain.value = settings.mute ? 0 : (settings.music / 100) * 0.5;
    sfxGain.gain.value = settings.mute ? 0 : (settings.sfx / 100);
  }
  function noiseBuffer(dur) {
    var buf = ctx.createBuffer(1, Math.max(1, ctx.sampleRate * dur), ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    return buf;
  }
  function burst(dur, freq, gain, type) {
    if (!ensure()) return;
    var src = ctx.createBufferSource(); src.buffer = noiseBuffer(dur);
    var f = ctx.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq;
    var g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(f); f.connect(g); g.connect(sfxGain); src.start();
  }
  function tone(freq, dur, gain, type, slideTo, dest) {
    if (!ensure()) return;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(dest || sfxGain); o.start(); o.stop(ctx.currentTime + dur);
  }

  window.VSAudio = {
    unlock: function () { ensure(); },
    setSettings: function (s) {
      if (typeof s.music === 'number') settings.music = s.music;
      if (typeof s.sfx === 'number') settings.sfx = s.sfx;
      if (typeof s.mute === 'boolean') settings.mute = s.mute;
      applyVolumes();
    },
    shoot: function (weapon) {
      if (weapon === 'sniper') { burst(0.35, 900, 0.9); tone(140, 0.25, 0.5, 'triangle', 45); }
      else if (weapon === 'shotgun') { burst(0.30, 650, 1.0); tone(95, 0.30, 0.65, 'triangle', 40);
        setTimeout(function () { burst(0.07, 1800, 0.30, 'bandpass'); }, 260); } // pump rack
      else if (weapon === 'dmr') { burst(0.20, 1300, 0.75); tone(165, 0.18, 0.45, 'triangle', 55); }
      else if (weapon === 'smg') { burst(0.09, 2600, 0.45); }
      else { burst(0.14, 1800, 0.6); tone(180, 0.08, 0.25, 'triangle', 70); }
    },
    enemyShoot: function () { burst(0.1, 1100, 0.16); },
    reload: function (weapon) {
      if (weapon === 'shotgun') { // shell-by-shell + pump
        [0, 320, 640, 960].forEach(function (t) {
          setTimeout(function () { tone(420, 0.05, 0.2, 'square'); }, t);
        });
        setTimeout(function () { burst(0.08, 1600, 0.35, 'bandpass'); }, 1500);
        return;
      }
      tone(320, 0.06, 0.2, 'square'); setTimeout(function () { tone(210, 0.06, 0.22, 'square'); }, 180);
      setTimeout(function () { tone(520, 0.07, 0.25, 'square'); }, 420);
    },
    hit: function () { tone(1250, 0.07, 0.22, 'sine'); },
    kill: function () { tone(660, 0.12, 0.3, 'square'); setTimeout(function () { tone(990, 0.18, 0.3, 'square'); }, 110); },
    hurt: function () { tone(120, 0.16, 0.4, 'sawtooth', 60); },
    jump: function () { burst(0.08, 500, 0.12, 'bandpass'); tone(240, 0.12, 0.06, 'sine', 380); },
    land: function (hard) { burst(hard ? 0.16 : 0.09, 300, hard ? 0.35 : 0.16, 'lowpass');
      if (hard) tone(90, 0.14, 0.25, 'sine', 50); },
    slide: function () { burst(0.35, 900, 0.14, 'bandpass'); },
    headshot: function () { tone(1900, 0.09, 0.28, 'sine'); setTimeout(function () { tone(2500, 0.12, 0.22, 'sine'); }, 45); },
    grenadeThrow: function () { burst(0.18, 1400, 0.12, 'bandpass'); tone(500, 0.15, 0.08, 'sine', 900); },
    grenadeWarn: function () { tone(1560, 0.07, 0.18, 'square'); },
    pickup: function () { tone(740, 0.1, 0.22, 'triangle'); setTimeout(function () { tone(1180, 0.16, 0.22, 'triangle'); }, 80); },
    uiConfirm: function () { tone(880, 0.08, 0.18, 'triangle'); setTimeout(function () { tone(1320, 0.12, 0.16, 'triangle'); }, 70); },
    /* Phase 8 radio quick-chat: double squelch beep (synthesized) */
    radio: function () { tone(1560, 0.05, 0.14, 'square'); setTimeout(function () { tone(1560, 0.05, 0.14, 'square'); }, 80); },
    wind: function (level) {
      if (level <= 0.01) {
        if (windGain && ctx) windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
        return;
      }
      if (!ensure()) return;
      if (!windSrc) {
        var buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        windSrc = ctx.createBufferSource(); windSrc.buffer = buf; windSrc.loop = true;
        windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass';
        windFilter.frequency.value = 700; windFilter.Q.value = 0.55;
        windGain = ctx.createGain(); windGain.gain.value = 0;
        windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(sfxGain);
        windSrc.start();
      }
      var lv = settings.mute ? 0 : Math.min(0.34, level * 0.34);
      windGain.gain.setTargetAtTime(lv, ctx.currentTime, 0.09);
      windFilter.frequency.setTargetAtTime(420 + level * 900, ctx.currentTime, 0.12);
    },
    /* Phase 2: buggy engine (pitch follows speed), horn, crash, heal */
    engine: function (level) {
      if (level <= 0.01) {
        if (engineGain && ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        return;
      }
      if (!ensure()) return;
      if (!engineOsc) {
        engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
        engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 520;
        engineGain = ctx.createGain(); engineGain.gain.value = 0;
        engineOsc.connect(engineFilter); engineFilter.connect(engineGain);
        engineGain.connect(sfxGain); engineOsc.start();
      }
      var lv = settings.mute ? 0 : 0.035 + level * 0.11;
      engineOsc.frequency.setTargetAtTime(52 + level * 168, ctx.currentTime, 0.07);
      engineFilter.frequency.setTargetAtTime(420 + level * 900, ctx.currentTime, 0.09);
      engineGain.gain.setTargetAtTime(lv, ctx.currentTime, 0.07);
    },
    /* Phase 5 weather: looping filtered rain noise (level 0..1) */
    rain: function (level) {
      if (level <= 0.01) {
        if (rainGain && ctx) rainGain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
        return;
      }
      if (!ensure()) return;
      if (!rainSrc) {
        var buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        var d = buf.getChannelData(0), last = 0;
        for (var i = 0; i < d.length; i++) {
          var white = Math.random() * 2 - 1;
          last = last * 0.72 + white * 0.28; d[i] = last * 1.8;
        }
        rainSrc = ctx.createBufferSource(); rainSrc.buffer = buf; rainSrc.loop = true;
        rainFilter = ctx.createBiquadFilter(); rainFilter.type = 'lowpass';
        rainFilter.frequency.value = 2400;
        rainGain = ctx.createGain(); rainGain.gain.value = 0;
        rainSrc.connect(rainFilter); rainFilter.connect(rainGain); rainGain.connect(sfxGain);
        rainSrc.start();
      }
      rainGain.gain.setTargetAtTime(settings.mute ? 0 : Math.min(0.16, level * 0.16),
        ctx.currentTime, 0.3);
    },
    thunder: function () { burst(1.4, 180, 0.5); tone(52, 1.1, 0.35, 'sine', 34); },
    horn: function () {
      tone(370, 0.38, 0.30, 'square'); tone(466, 0.38, 0.24, 'square');
    },
    crash: function () { burst(0.28, 700, 0.55); tone(95, 0.3, 0.4, 'triangle', 45); },
    heal: function () {
      tone(520, 0.18, 0.16, 'sine', 780);
      setTimeout(function () { tone(780, 0.22, 0.16, 'sine', 1040); }, 160);
    },
    airdrop: function () {
      [880, 880, 1174].forEach(function (f, i) {
        setTimeout(function () { tone(f, 0.16, 0.2, 'square'); }, i * 190);
      });
    },
    deploy: function () { burst(0.28, 1600, 0.28, 'bandpass'); tone(300, 0.2, 0.12, 'triangle', 520); },
    revive: function () { tone(620, 0.12, 0.2, 'triangle'); setTimeout(function(){tone(930,0.18,0.22,'triangle');},110); },
    downed: function () { tone(220, 0.3, 0.32, 'sawtooth', 90); },
    footstep: function () { burst(0.06, 420, 0.07, 'lowpass'); },
    explosion: function () { burst(0.8, 320, 1.0); tone(70, 0.7, 0.7, 'sine', 32); },
    zombie: function () { tone(85, 0.4, 0.25, 'sawtooth', 55); },
    click: function () { tone(800, 0.05, 0.15, 'square'); },
    ability: function () { tone(440, 0.16, 0.28, 'sawtooth', 880); setTimeout(function () { tone(880, 0.22, 0.24, 'triangle', 1320); }, 90); },
    emote: function () { [660, 880, 1100].forEach(function (f, i) { setTimeout(function () { tone(f, 0.14, 0.2, 'triangle'); }, i * 90); }); },
    win: function () { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { tone(f, 0.35, 0.3, 'triangle'); }, i * 160); }); },
    lose: function () { [392, 330, 262, 196].forEach(function (f, i) { setTimeout(function () { tone(f, 0.4, 0.3, 'triangle'); }, i * 200); }); },
    startMusic: function () {
      if (!ensure() || musicTimer) return;
      var bass = [55, 55, 65.4, 55, 49, 49, 73.4, 82.4]; // A1 pattern, dark pulse
      musicTimer = setInterval(function () {
        if (!ctx || settings.mute || settings.music === 0) { step++; return; }
        var f = bass[step % bass.length];
        tone(f, 0.42, 0.5, 'sawtooth', null, musicGain);
        if (step % 4 === 0) tone(f * 4, 0.9, 0.10, 'triangle', null, musicGain);
        if (step % 2 === 1) { // soft hat
          var src = ctx.createBufferSource(); src.buffer = noiseBuffer(0.04);
          var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6000;
          var g = ctx.createGain(); g.gain.value = 0.10;
          src.connect(hp); hp.connect(g); g.connect(musicGain); src.start();
        }
        step++;
      }, 300);
    },
    stopMusic: function () { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }
  };
})();
