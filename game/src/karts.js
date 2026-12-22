// The eight racers and the kart handling model: velocity-vector physics with
// lateral grip, so drifting is a real slide you charge and release, not a
// steering multiplier. Surfaces cap speed; coins raise the cap a little.
(function (SP) {
  'use strict';

  // Original Sunpetal paddock: flower-and-herb names, one loud colour each.
  var RACERS = [
    { name: 'Marigold', body: '#f5a623', trim: '#7a4a00', helmet: '#fff3d6', skill: 0.995 },
    { name: 'Basil',    body: '#2fa84f', trim: '#14532d', helmet: '#eaffea', skill: 0.985 },
    { name: 'Poppy',    body: '#e63b4e', trim: '#7f1d2d', helmet: '#ffe9ec', skill: 0.978 },
    { name: 'Aster',    body: '#7b5cd6', trim: '#3b2a6e', helmet: '#efe9ff', skill: 0.972 },
    { name: 'Clover',   body: '#19b5a6', trim: '#0b5a52', helmet: '#e6fffb', skill: 0.966 },
    { name: 'Pip',      body: '#ffcf3f', trim: '#8a5a00', helmet: '#2b6cb0', skill: 1.0, player: true },
    { name: 'Fern',     body: '#4a90d9', trim: '#1d4e79', helmet: '#e8f4ff', skill: 0.958 },
    { name: 'Rowan',    body: '#ef7d54', trim: '#8a3b1e', helmet: '#fff0e8', skill: 0.95 }
  ];

  var TUNING = {
    topSpeed: 438,        // px/s on asphalt, before coin bonus
    coinBonus: 3.2,       // extra top speed per coin held
    coinCap: 10,
    accel: 300,
    brake: 460,
    reverseTop: 130,
    drag: 0.55,           // 1/s velocity bleed when coasting
    grip: 9.5,            // lateral velocity kill rate, normal driving
    driftGrip: 2.1,       // ...while drifting: the slide survives
    steerRate: 2.55,      // rad/s at full lock, scaled by speed
    driftSteer: 3.35,
    driftMinSpeed: 190,
    chargeBlue: 0.75,     // seconds of drift for a mini-turbo
    chargeOrange: 1.55,   // ...and for the big one
    boostSpeed: 618,
    boostAccel: 720,
    dirtCap: 0.58,        // shortcut speed cap as a fraction of top speed
    grassCap: 0.34,       // meadow is a wall of treacle
    radius: 24
  };

  function createKart(index, gridPoint) {
    var spec = RACERS[index];
    return {
      index: index,
      name: spec.name,
      body: spec.body, trim: spec.trim, helmet: spec.helmet,
      skill: spec.skill,
      isPlayer: !!spec.player,
      x: gridPoint.x, y: gridPoint.y, angle: gridPoint.angle,
      vx: 0, vy: 0, speed: 0,
      sample: gridPoint.sample,
      progress: gridPoint.progress,   // unwrapped centreline samples travelled
      lap: 1, rank: index + 1,
      coins: 0, item: null, itemTimer: 0,
      boostTimer: 0, boostTier: 0,
      driftDir: 0, driftCharge: 0, drifting: false,
      spinTimer: 0, spinAngle: 0, starTimer: 0, wheelspin: 0,
      surface: 'road', offRoad: false,
      finished: false, finishTime: 0, lapStart: 0, lapTimes: [], bestLap: 0,
      aiOffset: 0, aiWobble: Math.random() * Math.PI * 2, aiItemDelay: 0,
      steerVisual: 0, throttleVisual: 0
    };
  }

  function topSpeedFor(kart) {
    var top = TUNING.topSpeed + Math.min(kart.coins, TUNING.coinCap) * TUNING.coinBonus;
    if (kart.boostTimer > 0) top = Math.max(top, TUNING.boostSpeed + kart.boostTier * 36);
    if (kart.starTimer > 0) top = Math.max(top, TUNING.topSpeed * 1.12);
    if (kart.surface === 'dirt' && kart.boostTimer <= 0) top *= TUNING.dirtCap;
    if (kart.surface === 'grass' && kart.boostTimer <= 0) top *= TUNING.grassCap;
    return top;
  }

  // input: {throttle:-1..1, steer:-1..1, drift:boolean}
  function stepKart(kart, input, dt) {
    var fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
    var forward = kart.vx * fx + kart.vy * fy;
    var lateral = -kart.vx * fy + kart.vy * fx;
    kart.speed = forward;
    kart.steerVisual = input.steer;
    kart.throttleVisual = input.throttle;

    if (kart.spinTimer > 0) {
      kart.spinTimer -= dt;
      kart.spinAngle += dt * 11;
      kart.vx *= Math.max(0, 1 - 3.2 * dt);
      kart.vy *= Math.max(0, 1 - 3.2 * dt);
      kart.x += kart.vx * dt; kart.y += kart.vy * dt;
      kart.drifting = false; kart.driftCharge = 0;
      return;
    }
    kart.spinAngle = 0;
    if (kart.boostTimer > 0) kart.boostTimer -= dt;
    if (kart.starTimer > 0) kart.starTimer -= dt;
    if (kart.wheelspin > 0) kart.wheelspin -= dt;

    // Drift state: hold drift while steering at speed to start the slide;
    // releasing the button (or straightening out) cashes the charge in.
    var wantsDrift = input.drift && Math.abs(input.steer) > 0.15 &&
      forward > TUNING.driftMinSpeed && kart.surface !== 'grass';
    if (wantsDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = input.steer > 0 ? 1 : -1;
      kart.driftCharge = 0;
    }
    if (kart.drifting) {
      if (!input.drift || forward < 120) {
        if (kart.driftCharge >= TUNING.chargeOrange) grantBoost(kart, 1.15, 2);
        else if (kart.driftCharge >= TUNING.chargeBlue) grantBoost(kart, 0.7, 1);
        kart.drifting = false; kart.driftCharge = 0; kart.driftDir = 0;
      } else {
        kart.driftCharge += dt * (kart.surface === 'dirt' ? 0.7 : 1);
      }
    }

    // Steering bites harder mid-drift; a kart can still pivot slowly at a
    // standstill, which is how you recover from a spin or a grass beaching.
    var speedFactor = 0.28 + 0.72 * Math.min(1, Math.abs(forward) / 150);
    var rate = kart.drifting ? TUNING.driftSteer : TUNING.steerRate;
    var steer = input.steer;
    if (kart.drifting) steer = kart.driftDir * (0.55 + 0.45 * Math.abs(input.steer)) *
      (Math.sign(input.steer) === kart.driftDir || input.steer === 0 ? 1 : 0.35);
    kart.angle += steer * rate * speedFactor * dt * (forward < 0 ? -1 : 1);
    fx = Math.cos(kart.angle); fy = Math.sin(kart.angle);

    // Engine, brake and reverse along the nose.
    var top = topSpeedFor(kart) * (kart.isPlayer ? 1 : kart.skill * (kart.rubberBand || 1));
    if (kart.wheelspin > 0) top = Math.min(top, 90);
    if (kart.boostTimer > 0) {
      kart.vx += fx * TUNING.boostAccel * dt;
      kart.vy += fy * TUNING.boostAccel * dt;
    } else if (input.throttle > 0) {
      var pull = TUNING.accel * (1 - Math.max(0, forward) / (top * 1.25));
      kart.vx += fx * pull * input.throttle * dt;
      kart.vy += fy * pull * input.throttle * dt;
    } else if (input.throttle < 0) {
      if (forward > 24) {
        kart.vx -= fx * TUNING.brake * dt;
        kart.vy -= fy * TUNING.brake * dt;
      } else if (forward > -TUNING.reverseTop) {
        kart.vx += fx * TUNING.accel * 0.55 * input.throttle * dt;
        kart.vy += fy * TUNING.accel * 0.55 * input.throttle * dt;
      }
    }

    // Re-decompose after forces: kill lateral slide by grip, cap forward.
    forward = kart.vx * fx + kart.vy * fy;
    lateral = -kart.vx * fy + kart.vy * fx;
    var grip = kart.drifting ? TUNING.driftGrip : TUNING.grip;
    if (kart.surface === 'grass') grip *= 0.55;
    lateral *= Math.exp(-grip * dt);
    if (forward > top) forward += (top - forward) * Math.min(1, 2.6 * dt);
    var coast = input.throttle === 0 && kart.boostTimer <= 0;
    if (coast) forward *= Math.exp(-TUNING.drag * dt);
    if (kart.surface === 'grass' && kart.boostTimer <= 0) {
      forward *= Math.exp(-1.15 * dt);
    }
    kart.vx = fx * forward - fy * lateral;
    kart.vy = fy * forward + fx * lateral;
    kart.speed = forward;
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
  }

  function grantBoost(kart, seconds, tier) {
    kart.boostTimer = Math.max(kart.boostTimer, seconds);
    kart.boostTier = Math.max(kart.boostTier, tier || 1);
    if (kart.boostTimer <= seconds) kart.boostTier = tier || 1;
  }

  function spinOut(kart) {
    if (kart.starTimer > 0 || kart.spinTimer > 0) return false;
    kart.spinTimer = 1.25;
    kart.spinAngle = 0;
    kart.boostTimer = 0;
    kart.drifting = false;
    kart.driftCharge = 0;
    if (kart.coins > 0) kart.coins -= 1;
    return true;
  }

  // Soft kart-to-kart contact: push apart, trade a little momentum, and let
  // a starred kart shove rivals aside instead of bouncing off them.
  function resolveContacts(karts) {
    for (var i = 0; i < karts.length; i++) {
      for (var j = i + 1; j < karts.length; j++) {
        var a = karts[i], b = karts[j];
        var dx = b.x - a.x, dy = b.y - a.y;
        var d = Math.hypot(dx, dy);
        var min = TUNING.radius * 1.72;
        if (d === 0 || d >= min) continue;
        var nx = dx / d, ny = dy / d, push = (min - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        var rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          var impulse = -rel * 0.42;
          a.vx -= nx * impulse; a.vy -= ny * impulse;
          b.vx += nx * impulse; b.vy += ny * impulse;
        }
        if (a.starTimer > 0 && b.starTimer <= 0) spinOut(b);
        if (b.starTimer > 0 && a.starTimer <= 0) spinOut(a);
      }
    }
  }

  SP.karts = {
    RACERS: RACERS,
    TUNING: TUNING,
    createKart: createKart,
    stepKart: stepKart,
    grantBoost: grantBoost,
    spinOut: spinOut,
    resolveContacts: resolveContacts,
    topSpeedFor: topSpeedFor
  };
})(window.SP = window.SP || {});
