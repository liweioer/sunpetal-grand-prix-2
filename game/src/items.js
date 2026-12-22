// Pickups and weapons: item boxes, coins, boost pads, and the four original
// Sunpetal items. Roll odds lean toward comebacks: leaders mostly draw peels,
// tail-enders draw stars and peppers.
(function (SP) {
  'use strict';

  var ITEMS = {
    pepper: { id: 'pepper', name: 'Turbo Pepper', colour: '#e63b2e', blurb: 'Instant fiery boost' },
    shell:  { id: 'shell',  name: 'Comet Shell',  colour: '#19b5a6', blurb: 'Homes on the kart ahead' },
    peel:   { id: 'peel',   name: 'Slip Peel',    colour: '#ffd23f', blurb: 'Dropped hazard, spins rivals' },
    star:   { id: 'star',   name: 'Sun Star',     colour: '#ffb703', blurb: 'Invincible, and faster' }
  };

  // Weighted roll by race position (1 = leading). Comebacks stay possible,
  // runaway leaders stop being handed rockets.
  function rollItem(rank, rng) {
    var table;
    if (rank <= 2) table = [['peel', 46], ['pepper', 30], ['shell', 24], ['star', 0]];
    else if (rank <= 5) table = [['pepper', 34], ['shell', 34], ['peel', 22], ['star', 10]];
    else table = [['pepper', 30], ['shell', 26], ['star', 30], ['peel', 14]];
    var roll = rng() * 100, acc = 0;
    for (var i = 0; i < table.length; i++) {
      acc += table[i][1];
      if (roll < acc) return table[i][0];
    }
    return 'pepper';
  }

  // Fixed furniture: rows of item boxes, coin arcs and corner-exit boost
  // pads, all addressed by centreline sample + lateral offset.
  function buildPickups(track) {
    var boxes = [], coins = [], pads = [];
    var boxRows = [42, 158, 292, 470];            // sample indices around the lap
    boxRows.forEach(function (sample) {
      [-58, -20, 20, 58].forEach(function (lat) {
        var p = SP.track.pointAt(track, sample, lat);
        boxes.push({ x: p.x, y: p.y, angle: p.angle, sample: sample, timer: 0, spin: Math.random() * 6 });
      });
    });
    var coinArcs = [96, 226, 352, 520];
    coinArcs.forEach(function (sample, arc) {
      for (var i = 0; i < 6; i++) {
        var lat = Math.sin(i / 5 * Math.PI) * 52 * (arc % 2 ? -1 : 1);
        var p = SP.track.pointAt(track, sample + i * 4, lat);
        coins.push({ x: p.x, y: p.y, timer: 0, phase: i * 0.7 });
      }
    });
    var padSamples = [138, 218, 414, 506];        // just past each corner exit
    padSamples.forEach(function (sample) {
      [-34, 34].forEach(function (lat) {
        var p = SP.track.pointAt(track, sample, lat);
        pads.push({ x: p.x, y: p.y, angle: p.angle, sample: sample });
      });
    });
    return { boxes: boxes, coins: coins, pads: pads };
  }

  function useItem(state, kart) {
    if (!kart.item || kart.spinTimer > 0) return null;
    var id = kart.item;
    kart.item = null;
    if (id === 'pepper') {
      SP.karts.grantBoost(kart, 1.5, 2);
    } else if (id === 'star') {
      kart.starTimer = 6.5;
    } else if (id === 'peel') {
      state.peels.push({
        x: kart.x - Math.cos(kart.angle) * 40,
        y: kart.y - Math.sin(kart.angle) * 40,
        owner: kart.index, age: 0
      });
    } else if (id === 'shell') {
      var target = racerAhead(state, kart);
      state.shells.push({
        x: kart.x + Math.cos(kart.angle) * 42,
        y: kart.y + Math.sin(kart.angle) * 42,
        angle: kart.angle, speed: 560,
        owner: kart.index,
        target: target ? target.index : -1,
        sample: kart.sample, life: 7
      });
    }
    return id;
  }

  function racerAhead(state, kart) {
    var best = null;
    state.karts.forEach(function (other) {
      if (other === kart || other.finished) return;
      if (other.progress > kart.progress &&
          (!best || other.progress < best.progress)) best = other;
    });
    return best;
  }

  // Shells steer toward their target with a capped turn rate, so a sharp
  // hairpin or a well-timed drift can still shake one off. Peels just wait.
  function updateHazards(state, dt, onHit) {
    var track = state.track;
    state.shells = state.shells.filter(function (shell) {
      shell.life -= dt;
      if (shell.life <= 0) return false;
      var target = state.karts[shell.target];
      if (target && !target.finished) {
        var want = Math.atan2(target.y - shell.y, target.x - shell.x);
        var turn = SP.track.wrapAngle(want - shell.angle);
        shell.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, turn));
      } else {
        var near = SP.track.nearestIndex(track, shell.x, shell.y, shell.sample);
        shell.sample = near.index;
        var ahead = SP.track.pointAt(track, shell.sample + 14, 0);
        var wantRoad = Math.atan2(ahead.y - shell.y, ahead.x - shell.x);
        shell.angle += Math.max(-2.2 * dt, Math.min(2.2 * dt,
          SP.track.wrapAngle(wantRoad - shell.angle)));
      }
      shell.speed = Math.min(680, shell.speed + 260 * dt);
      shell.x += Math.cos(shell.angle) * shell.speed * dt;
      shell.y += Math.sin(shell.angle) * shell.speed * dt;
      for (var i = 0; i < state.karts.length; i++) {
        var kart = state.karts[i];
        if (kart.index === shell.owner && shell.life > 6.4) continue;
        if (Math.hypot(kart.x - shell.x, kart.y - shell.y) < 36) {
          if (kart.starTimer > 0) { onHit('shell-blocked', kart, shell); return false; }
          if (SP.karts.spinOut(kart)) onHit('shell-hit', kart, shell);
          return false;
        }
      }
      return true;
    });

    state.peels = state.peels.filter(function (peel) {
      peel.age += dt;
      if (peel.age > 45) return false;
      for (var i = 0; i < state.karts.length; i++) {
        var kart = state.karts[i];
        if (kart.index === peel.owner && peel.age < 1.2) continue;
        if (Math.hypot(kart.x - peel.x, kart.y - peel.y) < 34) {
          if (kart.starTimer > 0) { onHit('peel-blocked', kart, peel); return false; }
          if (SP.karts.spinOut(kart)) { onHit('peel-hit', kart, peel); return false; }
        }
      }
      return true;
    });
  }

  // Box, coin and pad contact for every kart. Returns events for sound/HUD.
  function updatePickups(state, dt, rng) {
    var events = [];
    state.pickups.boxes.forEach(function (box) {
      if (box.timer > 0) box.timer -= dt;
    });
    state.pickups.coins.forEach(function (coin) {
      if (coin.timer > 0) coin.timer -= dt;
    });
    state.karts.forEach(function (kart) {
      if (kart.finished) return;
      state.pickups.boxes.forEach(function (box) {
        if (box.timer > 0 || kart.item) return;
        if (Math.hypot(kart.x - box.x, kart.y - box.y) < 40) {
          box.timer = 6;
          kart.item = rollItem(kart.rank, rng);
          events.push({ type: 'item', kart: kart, item: kart.item });
        }
      });
      state.pickups.coins.forEach(function (coin) {
        if (coin.timer > 0) return;
        if (Math.hypot(kart.x - coin.x, kart.y - coin.y) < 36) {
          coin.timer = 14;
          if (kart.coins < SP.karts.TUNING.coinCap) kart.coins += 1;
          events.push({ type: 'coin', kart: kart });
        }
      });
      state.pickups.pads.forEach(function (pad) {
        if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 44 &&
            kart.boostTimer < 0.55) {
          SP.karts.grantBoost(kart, 0.85, 1);
          events.push({ type: 'pad', kart: kart });
        }
      });
    });
    return events;
  }

  SP.items = {
    ITEMS: ITEMS,
    rollItem: rollItem,
    buildPickups: buildPickups,
    useItem: useItem,
    racerAhead: racerAhead,
    updateHazards: updateHazards,
    updatePickups: updatePickups
  };
})(window.SP = window.SP || {});
