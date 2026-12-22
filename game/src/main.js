// Sunpetal Grand Prix race control: input, the title/countdown/race/finish
// state machine, AI drivers, lap and rank bookkeeping, camera and particles.
// Physics lives in karts.js, items in items.js, drawing in render.js.
(function (SP) {
  'use strict';

  var LAPS = 3;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var view = { w: 1152, h: 810 };
  var sound = new SP.audio.SoundEngine();
  var keys = {};
  var params = new URLSearchParams(window.location.search);
  var shotMode = params.get('shot');
  var autopilot = params.get('auto') === '1';

  window.addEventListener('error', function (event) {
    document.body.dataset.error = String(event.message || 'error');
  });

  function resize() {
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    canvas.width = view.w;
    canvas.height = view.h;
  }
  window.addEventListener('resize', resize);
  resize();

  var track = SP.track.buildTrack();
  var pickups = SP.items.buildPickups(track);
  var worldCanvas = SP.render.buildWorld(track, pickups);
  var rng = SP.track.seededRandom(987654321);

  var state = null;

  function gridPoint(slot) {
    var sample = -7 - Math.floor(slot / 2) * 8;
    var lateral = slot % 2 ? 40 : -40;
    var p = SP.track.pointAt(track, sample, lateral);
    return {
      x: p.x, y: p.y, angle: p.angle,
      sample: ((sample % track.count) + track.count) % track.count,
      progress: sample
    };
  }

  function resetRace(phase) {
    pickups = SP.items.buildPickups(track);
    var karts = SP.karts.RACERS.map(function (_, i) {
      var kart = SP.karts.createKart(i, gridPoint(i));
      kart.aiOffset = [-30, 26, -14, 34, -36, 0, 16, -24][i];
      kart.launchDelay = 0.05 + rng() * 0.3;
      kart.rubberBand = 1;
      return kart;
    });
    state = {
      track: track,
      pickups: pickups,
      worldCanvas: worldCanvas,
      karts: karts,
      player: karts[5],
      standings: karts.slice(),
      shells: [], peels: [], particles: [],
      phase: phase || 'title',
      paused: false,
      countdown: 3,
      countdownBeep: 4,
      raceTime: 0,
      banner: '', bannerTimer: 0,
      wrongWay: false,
      muted: sound.muted,
      throttlePressedAt: -99,
      camera: { x: 420, y: 1420, zoom: 0.84 },
      frozen: false
    };
    updateStandings();
    snapCameraToGrid();
    return state;
  }

  function snapCameraToGrid() {
    var p = SP.track.pointAt(track, -16, 0);
    // Offset east and north so the meadow fills the frame, the grid sits in
    // the lower half under the title, and the grandstand peeks in below.
    state.camera.x = p.x + 255; state.camera.y = p.y - 155; state.camera.zoom = 0.84;
  }

  function showBanner(text, seconds) {
    state.banner = text;
    state.bannerTimer = seconds || 1.8;
  }

  function updateStandings() {
    state.standings = state.karts.slice().sort(function (a, b) {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    state.standings.forEach(function (kart, i) { kart.rank = i + 1; });
  }

  // ---- input -------------------------------------------------------------
  function playerInput() {
    if (autopilot) return aiInput(state.player);
    var throttle = 0, steer = 0;
    if (keys.ArrowUp || keys.KeyW) throttle += 1;
    if (keys.ArrowDown || keys.KeyS) throttle -= 1;
    if (keys.ArrowLeft || keys.KeyA) steer -= 1;
    if (keys.ArrowRight || keys.KeyD) steer += 1;
    return {
      throttle: throttle,
      steer: steer,
      drift: !!(keys.ShiftLeft || keys.ShiftRight || keys.Space)
    };
  }

  function usePlayerItem() {
    if (!state || state.phase !== 'race' || state.paused) return;
    var used = SP.items.useItem(state, state.player);
    if (used) {
      showBanner(SP.items.ITEMS[used].name + '!', 1.4);
      sound.cue(used === 'shell' ? 'shell' : used === 'pepper' || used === 'star' ? 'boost' : 'item');
    }
  }

  function startCountdown() {
    var muted = sound.muted;
    resetRace('countdown');
    state.muted = muted;
    sound.ensure();
  }

  window.addEventListener('keydown', function (event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(event.code) >= 0) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys[event.code] = true;
    sound.ensure();
    if ((event.code === 'ArrowUp' || event.code === 'KeyW') &&
        state.phase === 'countdown') {
      state.throttlePressedAt = state.countdown;
    }
    if (event.code === 'Enter') {
      if (state.phase === 'title') startCountdown();
      else usePlayerItem();
    }
    if (event.code === 'KeyE') usePlayerItem();
    if (event.code === 'KeyP' && (state.phase === 'race' || state.phase === 'countdown')) {
      state.paused = !state.paused;
    }
    if (event.code === 'KeyR') startCountdown();
    if (event.code === 'KeyM') {
      state.muted = sound.toggleMute();
      showBanner(state.muted ? 'Sound off' : 'Sound on', 1);
    }
  });
  window.addEventListener('keyup', function (event) { keys[event.code] = false; });
  canvas.addEventListener('pointerdown', function () {
    sound.ensure();
    if (state.phase === 'title' || state.phase === 'finish') startCountdown();
    else usePlayerItem();
  });

  // ---- AI drivers ----------------------------------------------------------
  function aiInput(kart) {
    var lookahead = 13 + Math.max(0, kart.speed) * 0.05;
    var lateral = kart.aiOffset + Math.sin(state.raceTime * 0.45 + kart.aiWobble) * 17;
    // Sidestep a kart directly ahead instead of rear-ending it forever.
    state.karts.forEach(function (other) {
      if (other === kart) return;
      var gap = other.progress - kart.progress;
      if (gap > 0 && gap < 7 && Math.abs(other.aiOffset - kart.aiOffset) < 30) {
        lateral += kart.aiOffset >= 0 ? 34 : -34;
      }
    });
    if (kart.surface === 'grass') lateral = 0;
    var target = SP.track.pointAt(track, kart.sample + lookahead, lateral);
    var want = Math.atan2(target.y - kart.y, target.x - kart.x);
    var diff = SP.track.wrapAngle(want - kart.angle);
    var steer = Math.max(-1, Math.min(1, diff * 2.3));

    var curve = 0;
    for (var o = 8; o <= 36; o += 4) {
      curve = Math.max(curve, SP.track.sampleAt(track, kart.sample + o).curve);
    }
    var top = SP.karts.TUNING.topSpeed * kart.skill * (kart.rubberBand || 1);
    var cornerSpeed = top * (1 - Math.min(0.5, curve * 0.52));
    var throttle = 1;
    if (kart.speed > cornerSpeed + 55) throttle = -0.55;
    else if (kart.speed > cornerSpeed + 12) throttle = 0;
    if (Math.abs(diff) > 2.2 && kart.speed < 60) throttle = -0.7; // facing backwards: reverse out
    else if (Math.abs(diff) > 1.15 && kart.speed < 120) throttle = 0.55; // pivot back on line

    var drift = curve > 0.72 && kart.speed > 295 && Math.abs(diff) > 0.3 &&
      kart.surface === 'road';
    if (kart.drifting && kart.driftCharge > 1.05 && curve < 0.55) drift = false;

    // Stuck recovery: nosed into a tyre wall or beached on grass for over a
    // second means reverse out and take another run at the corner.
    if (Math.abs(kart.speed) < 42 && state.raceTime > 2) {
      if (!kart.stuckSince) kart.stuckSince = state.raceTime;
      if (state.raceTime - kart.stuckSince > 1.1) {
        kart.reverseUntil = state.raceTime + 0.75;
        kart.stuckSince = 0;
      }
    } else {
      kart.stuckSince = 0;
    }
    if (kart.reverseUntil && state.raceTime < kart.reverseUntil) {
      return { throttle: -1, steer: -steer, drift: false };
    }
    return { throttle: throttle, steer: steer, drift: drift };
  }

  function aiUseItems(dt) {
    state.karts.forEach(function (kart) {
      if (kart.isPlayer && !autopilot) return;
      if (!kart.item || kart.finished) return;
      kart.aiItemDelay -= dt;
      if (kart.aiItemDelay > 0) return;
      var ahead = SP.items.racerAhead(state, kart);
      var gapPx = ahead ? (ahead.progress - kart.progress) * track.spacing : 9999;
      var use = false;
      if (kart.item === 'pepper' || kart.item === 'star') use = kart.surface === 'road';
      else if (kart.item === 'shell') use = gapPx < 1050;
      else if (kart.item === 'peel') use = rng() < dt * 0.25;
      if (use) {
        var used = SP.items.useItem(state, kart);
        if (used === 'shell' && ahead && ahead.isPlayer) showBanner('Comet Shell incoming!', 1.5);
      }
    });
  }

  // ---- per-kart bookkeeping ------------------------------------------------
  function updateProgress(kart) {
    var near = SP.track.nearestIndex(track, kart.x, kart.y, kart.sample);
    var delta = near.index - kart.sample;
    if (delta > track.count / 2) delta -= track.count;
    if (delta < -track.count / 2) delta += track.count;
    if (Math.abs(delta) < 175) kart.progress += delta;
    kart.sample = near.index;
    kart.surface = SP.track.surfaceAt(track, kart.x, kart.y, near.dist);
    kart.offRoad = kart.surface !== 'road';

    while (!kart.finished && kart.progress >= kart.lap * track.count) {
      var lapTime = state.raceTime - kart.lapStart;
      if (kart.lap >= 1 && lapTime > 5) {
        kart.lapTimes.push(lapTime);
        if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
      }
      kart.lap += 1;
      kart.lapStart = state.raceTime;
      if (kart.lap > LAPS) {
        kart.finished = true;
        kart.finishTime = state.raceTime;
        if (kart.isPlayer) finishRace();
      } else if (kart.isPlayer) {
        showBanner(kart.lap === LAPS ? 'FINAL LAP!' : 'LAP ' + kart.lap + '/' + LAPS, 2);
        sound.cue(kart.lap === LAPS ? 'final-lap' : 'lap');
      }
    }
  }

  function finishRace() {
    // Project the rest of the field home so the results table is complete.
    state.karts.forEach(function (kart) {
      if (kart.finished) return;
      var remaining = (LAPS * track.count - kart.progress) * track.spacing;
      kart.finishTime = state.raceTime + remaining / Math.max(210, Math.abs(kart.speed));
      kart.finished = true;
    });
    state.phase = 'finish';
    updateStandings();
    showBanner('', 0);
    sound.cue('finish');
    sound.engine(0, false, false);
  }

  function spawnParticles(kart, dt) {
    var backX = kart.x - Math.cos(kart.angle) * 24;
    var backY = kart.y - Math.sin(kart.angle) * 24;
    function add(colour, size, type, spread, life) {
      if (state.particles.length > 420) return;
      state.particles.push({
        x: backX + (Math.random() - 0.5) * 22,
        y: backY + (Math.random() - 0.5) * 22,
        vx: -kart.vx * 0.22 + (Math.random() - 0.5) * spread,
        vy: -kart.vy * 0.22 + (Math.random() - 0.5) * spread,
        life: life, maxLife: life, colour: colour, size: size, type: type
      });
    }
    if (kart.drifting && kart.speed > 180) {
      add('#e8e4da', 9, 'smoke', 46, 0.65);
      var spark = kart.driftCharge >= SP.karts.TUNING.chargeOrange ? '#ff8c1a' :
        kart.driftCharge >= SP.karts.TUNING.chargeBlue ? '#4ac3ff' : '#ffe9a8';
      if (kart.driftCharge > 0.25) add(spark, 4.5, 'spark', 130, 0.32);
    }
    if (kart.boostTimer > 0) add('#ffb703', 6, 'spark', 70, 0.3);
    if (kart.surface === 'grass' && Math.abs(kart.speed) > 90) add('#4c8a3d', 5, 'spark', 120, 0.45);
    if (kart.surface === 'dirt' && Math.abs(kart.speed) > 110) add('#b07a45', 7, 'smoke', 60, 0.55);
    if (kart.starTimer > 0) add('#ffd23f', 5, 'spark', 90, 0.4);
    if (kart.spinTimer > 0) add('#ffffff', 5, 'spark', 150, 0.35);
    void dt;
  }

  function handleEvents(events) {
    events.forEach(function (event) {
      if (event.type === 'item') {
        event.kart.aiItemDelay = 1.2 + rng() * 2.6;
        if (event.kart.isPlayer) {
          showBanner(SP.items.ITEMS[event.item].name + ' — ' +
            SP.items.ITEMS[event.item].blurb, 1.9);
          sound.cue('item');
        }
      } else if (event.type === 'coin' && event.kart.isPlayer) {
        sound.cue('coin');
      } else if (event.type === 'pad' && event.kart.isPlayer) {
        sound.cue('boost');
      }
    });
  }

  function handleHit(kind, kart) {
    if (kart.isPlayer) {
      showBanner(kind.indexOf('blocked') >= 0 ? 'Sun Star blocks it!' : 'Spun out!', 1.5);
      sound.cue('hit');
    }
  }

  // ---- simulation ------------------------------------------------------------
  function update(dt) {
    if (!state || state.paused || state.frozen) return;
    if (state.bannerTimer > 0) state.bannerTimer -= dt;

    if (state.phase === 'title') {
      updateParticles(dt);
      return;
    }

    if (state.phase === 'countdown') {
      var before = Math.ceil(state.countdown);
      state.countdown -= dt;
      var after = Math.ceil(state.countdown);
      if (after !== before && after >= 1 && after <= 3) sound.cue('count');
      if (state.countdown <= 0 && before >= 1) {
        sound.cue('go');
        launchKarts();
      }
      if (state.countdown <= -0.55) state.phase = 'race';
      if (state.countdown > 0) { updateCamera(dt); return; }
    }

    if (state.phase === 'race' || state.phase === 'countdown') {
      state.raceTime += dt;
      var player = state.player;
      state.karts.forEach(function (kart) {
        // Gentle rubber-banding keeps the pack honest without teleporting.
        if (!kart.isPlayer) {
          var gapPx = (player.progress - kart.progress) * track.spacing;
          kart.rubberBand = 1 + Math.max(-0.032, Math.min(0.05, gapPx / 16000));
        }
        var input;
        if (kart.launchDelay > 0) {
          kart.launchDelay -= dt;
          input = { throttle: 0, steer: 0, drift: false };
        } else if (kart.isPlayer) {
          input = playerInput();
        } else {
          input = aiInput(kart);
        }
        var wasDrifting = kart.drifting;
        var chargeBefore = kart.driftCharge;
        SP.karts.stepKart(kart, input, dt);
        if (kart.isPlayer && wasDrifting && !kart.drifting &&
            chargeBefore >= SP.karts.TUNING.chargeBlue) sound.cue('drift-boost');
        spawnParticles(kart, dt);
      });
      SP.karts.resolveContacts(state.karts);
      state.karts.forEach(updateProgress);
      if (state.phase === 'finish') return;
      handleEvents(SP.items.updatePickups(state, dt, rng));
      SP.items.updateHazards(state, dt, handleHit);
      aiUseItems(dt);
      updateStandings();

      var tangent = track.samples[player.sample];
      var facing = Math.cos(player.angle) * tangent.tx + Math.sin(player.angle) * tangent.ty;
      state.wrongWay = facing < -0.45 && player.speed > 85;
      sound.engine(Math.abs(player.speed) / 640, player.drifting, true);
    }

    updateParticles(dt);
    updateCamera(dt);
  }

  function launchKarts() {
    var player = state.player;
    if (!autopilot) {
      var held = keys.ArrowUp || keys.KeyW;
      var pressedAt = state.throttlePressedAt; // countdown value when pressed
      if (held && pressedAt <= 0.5 && pressedAt > -1) {
        SP.karts.grantBoost(player, 1.25, 2);
        showBanner('LAUNCH BOOST!', 1.5);
      } else if (held && pressedAt > 1.1) {
        player.wheelspin = 0.95;
        showBanner('Wheelspin! Too eager…', 1.6);
      }
    } else {
      SP.karts.grantBoost(player, 1, 1);
    }
    state.karts.forEach(function (kart) {
      if (!kart.isPlayer && rng() > 0.55) SP.karts.grantBoost(kart, 0.8, 1);
    });
  }

  function updateParticles(dt) {
    state.particles = state.particles.filter(function (pt) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92; pt.vy *= 0.92;
      return pt.life > 0;
    });
  }

  function updateCamera(dt) {
    var cam = state.camera;
    var targetX, targetY, targetZoom;
    if (state.phase === 'title' || state.phase === 'countdown') {
      var grid = SP.track.pointAt(track, -16, 0);
      targetX = grid.x + 255; targetY = grid.y - 155; targetZoom = 0.84;
      if (state.phase === 'countdown' && state.countdown < 1) {
        targetX = state.player.x; targetY = state.player.y; targetZoom = 1.0;
      }
    } else {
      var p = state.player;
      targetX = p.x + p.vx * 0.34;
      targetY = p.y + p.vy * 0.34;
      targetZoom = state.phase === 'finish' ? 0.92 :
        1.04 - Math.min(0.16, Math.abs(p.speed) / 4200);
    }
    var blend = Math.min(1, dt * 4.2);
    cam.x += (targetX - cam.x) * blend;
    cam.y += (targetY - cam.y) * blend;
    cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2.4);
    var halfW = view.w / (2 * cam.zoom), halfH = view.h / (2 * cam.zoom);
    cam.x = Math.max(halfW - 160, Math.min(track.world.w - halfW + 160, cam.x));
    cam.y = Math.max(halfH - 160, Math.min(track.world.h - halfH + 160, cam.y));
  }

  // ---- screenshot staging -----------------------------------------------------
  // ?shot=grid|race|item|finish poses the real game in a representative
  // moment (same renderer, same HUD) so screenshots show actual play.
  function placeKart(kart, sample, lateral, progressSamples, speed) {
    var p = SP.track.pointAt(track, sample, lateral);
    kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
    kart.sample = ((Math.round(sample) % track.count) + track.count) % track.count;
    kart.progress = progressSamples;
    kart.lap = Math.min(3, Math.floor(progressSamples / track.count) + 1);
    kart.vx = Math.cos(p.angle) * (speed || 0);
    kart.vy = Math.sin(p.angle) * (speed || 0);
    kart.speed = speed || 0;
    kart.surface = 'road';
  }

  function stageShot(name) {
    resetRace('race');
    state.frozen = true;
    var n = track.count;
    if (name === 'grid') {
      state.phase = 'title';
      snapCameraToGrid();
    } else if (name === 'race') {
      var spots = [168, 161, 155, 141, 134, 148, 126, 118];
      var lats = [-34, 30, -8, 38, -40, -18, 22, -28];
      state.karts.forEach(function (kart, i) {
        placeKart(kart, spots[i], lats[i], n + spots[i], 400 - i * 12);
        kart.coins = 3 + (i % 5);
      });
      var p = state.player;
      p.drifting = true; p.driftDir = 1; p.driftCharge = 1.25;
      p.angle += 0.38; p.steerVisual = 1;
      SP.karts.grantBoost(p, 1, 2);
      p.item = 'pepper'; p.coins = 7; p.bestLap = 39.4;
      state.raceTime = 52.6;
      showBanner('DRIFT BOOST!', 3);
      for (var i = 0; i < 46; i++) spawnParticles(p, 0);
      state.particles.forEach(function (pt) {
        pt.x -= Math.cos(p.angle) * Math.random() * 90;
        pt.y -= Math.sin(p.angle) * Math.random() * 90;
      });
      state.camera.x = p.x + 60; state.camera.y = p.y; state.camera.zoom = 1.0;
    } else if (name === 'item') {
      var spots2 = [176, 169, 163, 142, 136, 150, 128, 120];
      var lats2 = [28, -30, 6, -38, 34, -16, -24, 30];
      state.karts.forEach(function (kart, i) {
        placeKart(kart, spots2[i], lats2[i], n + spots2[i], 390);
      });
      var p2 = state.player;
      p2.item = 'shell'; p2.coins = 5; p2.bestLap = 40.1;
      state.raceTime = 58.2;
      var shellAt = SP.track.pointAt(track, 158, -4);
      state.shells.push({
        x: shellAt.x, y: shellAt.y, angle: shellAt.angle,
        speed: 620, owner: p2.index, target: 2, sample: 158, life: 6
      });
      var peelAt = SP.track.pointAt(track, 143, 26);
      state.peels.push({ x: peelAt.x, y: peelAt.y, owner: 3, age: 4 });
      showBanner('COMET SHELL!', 3);
      state.camera.x = p2.x + 90; state.camera.y = p2.y - 10; state.camera.zoom = 1.0;
    } else if (name === 'finish') {
      state.phase = 'finish';
      var order = [5, 0, 2, 1, 4, 3, 6, 7];
      order.forEach(function (kartIndex, place) {
        var kart = state.karts[kartIndex];
        placeKart(kart, 6 - place * 9, place % 2 ? 38 : -38, 3 * n + 6 - place * 9, 260);
        kart.finished = true;
        kart.finishTime = 118.4 + place * 2.7;
        kart.lap = 3;
      });
      state.player.bestLap = 38.6;
      state.player.coins = 9;
      state.raceTime = 118.4;
      var fp = SP.track.pointAt(track, -8, 0);
      state.camera.x = fp.x + 120; state.camera.y = fp.y - 30; state.camera.zoom = 0.92;
    }
    updateStandings();
  }

  // ---- boot and main loop ------------------------------------------------------
  resetRace('title');
  if (shotMode) stageShot(shotMode);
  if (autopilot) {
    resetRace('countdown');
    state.countdown = 0.01;
  }

  var last = performance.now();
  var accumulator = 0;
  var statusTimer = 0;
  function frame(now) {
    var elapsed = Math.min(0.06, (now - last) / 1000);
    last = now;
    accumulator += elapsed;
    var step = 1 / 60;
    while (accumulator >= step) {
      update(step);
      accumulator -= step;
    }
    SP.render.draw(ctx, state, view, now / 1000);
    statusTimer += elapsed;
    if (statusTimer > 0.5) {
      statusTimer = 0;
      document.body.dataset.phase = state.phase;
      document.body.dataset.lap = String(state.player.lap);
      document.body.dataset.rank = String(state.player.rank);
      document.body.dataset.raceTime = state.raceTime.toFixed(1);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Debug/verification hook: lets automated checks fast-forward a whole
  // autopilot race and confirm the finish is reachable. Harmless in play.
  window.__game = {
    get state() { return state; },
    start: startCountdown,
    setAutopilot: function (on) { autopilot = !!on; },
    step: function (seconds) {
      var steps = Math.round(seconds * 60);
      for (var i = 0; i < steps; i++) update(1 / 60);
      SP.render.draw(ctx, state, view, performance.now() / 1000);
      return {
        phase: state.phase,
        raceTime: state.raceTime,
        playerLap: state.player.lap,
        playerRank: state.player.rank,
        standings: state.standings.map(function (k) {
          return { name: k.name, lap: k.lap, finished: k.finished, time: k.finishTime };
        })
      };
    }
  };
})(window.SP = window.SP || {});
