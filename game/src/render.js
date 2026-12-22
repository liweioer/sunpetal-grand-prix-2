// All drawing: the meadow circuit is pre-rendered once to an offscreen
// canvas (grass, kerbs, grandstand, trees), then each frame blits the
// camera window and draws karts, items, particles and the HUD on top.
(function (SP) {
  'use strict';

  var FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function formatTime(seconds) {
    if (!seconds && seconds !== 0) return '--:--.-';
    var m = Math.floor(seconds / 60);
    var s = seconds - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function trackPath(ctx, track) {
    ctx.beginPath();
    track.samples.forEach(function (s, i) {
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
  }

  function clearOfTrack(track, x, y, margin) {
    for (var i = 0; i < track.count; i += 3) {
      var s = track.samples[i];
      var dx = s.x - x, dy = s.y - y;
      if (dx * dx + dy * dy < margin * margin) return false;
    }
    var sc = track.shortcut;
    return SP.track.distToSegment(x, y, sc.ax, sc.ay, sc.bx, sc.by) > margin * 0.75;
  }

  function buildWorld(track, pickups) {
    var world = track.world;
    var canvas = document.createElement('canvas');
    canvas.width = world.w; canvas.height = world.h;
    var ctx = canvas.getContext('2d');
    var rng = SP.track.seededRandom(20261223);

    // Meadow with mowing stripes and soft colour patches.
    ctx.fillStyle = '#57a047';
    ctx.fillRect(0, 0, world.w, world.h);
    ctx.save();
    ctx.translate(world.w / 2, world.h / 2);
    ctx.rotate(-0.32);
    for (var stripe = -16; stripe < 16; stripe++) {
      if (stripe % 2 === 0) continue;
      ctx.fillStyle = '#5da84c';
      ctx.fillRect(stripe * 170, -world.h, 170, world.h * 2);
    }
    ctx.restore();
    for (var p = 0; p < 6; p++) {
      ctx.fillStyle = p % 2 ? '#4f9643' : '#63b053';
      ctx.beginPath();
      ctx.ellipse(rng() * world.w, rng() * world.h, 90 + rng() * 220, 50 + rng() * 110, rng() * 3, 0, 7);
      ctx.fill();
    }

    // Infield pond and a sunpetal flower bed.
    ctx.fillStyle = '#3f9db8';
    ctx.beginPath(); ctx.ellipse(1130, 1030, 205, 118, -0.25, 0, 7); ctx.fill();
    ctx.fillStyle = '#67c3d8';
    ctx.beginPath(); ctx.ellipse(1080, 1000, 150, 76, -0.25, 0, 7); ctx.fill();
    ctx.strokeStyle = '#a8dcea'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(1130, 1030, 205, 118, -0.25, 0, 7); ctx.stroke();

    // Dirt shortcut first, so the asphalt overlaps its two mouths.
    var sc = track.shortcut;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = track.dirtHalf * 2 + 14;
    ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by); ctx.stroke();
    ctx.strokeStyle = '#b07a45'; ctx.lineWidth = track.dirtHalf * 2;
    ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by); ctx.stroke();
    ctx.strokeStyle = '#7c4f28'; ctx.lineWidth = 7;
    ctx.setLineDash([16, 22]);
    ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by); ctx.stroke();
    ctx.setLineDash([]);
    for (var stone = 0; stone < 26; stone++) {
      var t = rng();
      ctx.fillStyle = stone % 2 ? '#96683c' : '#c48d55';
      ctx.beginPath();
      ctx.arc(sc.ax + (sc.bx - sc.ax) * t + (rng() - 0.5) * 62,
        sc.ay + (sc.by - sc.ay) * t + (rng() - 0.5) * 62, 4 + rng() * 7, 0, 7);
      ctx.fill();
    }

    // Kerbs: white bed, red dashes, then the asphalt itself.
    ctx.lineJoin = 'round';
    trackPath(ctx, track);
    ctx.strokeStyle = '#f4f1e6'; ctx.lineWidth = track.roadHalf * 2 + 22; ctx.stroke();
    trackPath(ctx, track);
    ctx.strokeStyle = '#d63a35'; ctx.lineWidth = track.roadHalf * 2 + 22;
    ctx.setLineDash([34, 34]); ctx.stroke(); ctx.setLineDash([]);
    trackPath(ctx, track);
    ctx.strokeStyle = '#454a52'; ctx.lineWidth = track.roadHalf * 2; ctx.stroke();
    trackPath(ctx, track);
    ctx.strokeStyle = '#4d525b'; ctx.lineWidth = track.roadHalf * 2 - 30; ctx.stroke();
    trackPath(ctx, track);
    ctx.strokeStyle = '#e8dfc0'; ctx.lineWidth = 5;
    ctx.setLineDash([30, 38]); ctx.stroke(); ctx.setLineDash([]);

    // Start line chequers and painted grid slots.
    var start = track.samples[0];
    ctx.save();
    ctx.translate(start.x, start.y); ctx.rotate(start.angle);
    for (var row = 0; row < 3; row++) {
      for (var col = 0; col < 12; col++) {
        ctx.fillStyle = (row + col) % 2 ? '#20242a' : '#ffffff';
        ctx.fillRect(-13 + row * 13, -track.roadHalf + col * (track.roadHalf * 2 / 12),
          13, track.roadHalf * 2 / 12);
      }
    }
    ctx.restore();
    for (var slot = 0; slot < 8; slot++) {
      var gp = SP.track.pointAt(track, -7 - Math.floor(slot / 2) * 8, slot % 2 ? 40 : -40);
      ctx.save();
      ctx.translate(gp.x, gp.y); ctx.rotate(gp.angle);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4;
      ctx.strokeRect(-30, -24, 60, 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(slot + 1), 0, 1);
      ctx.restore();
    }

    // Boost pads: amber chevrons painted on the asphalt.
    pickups.pads.forEach(function (pad) {
      ctx.save();
      ctx.translate(pad.x, pad.y); ctx.rotate(pad.angle);
      ctx.fillStyle = '#ff8c1a';
      rr(ctx, -34, -30, 68, 60, 10); ctx.fill();
      ctx.fillStyle = '#ffd23f';
      [-16, 4].forEach(function (off) {
        ctx.beginPath();
        ctx.moveTo(off - 8, -19); ctx.lineTo(off + 13, 0); ctx.lineTo(off - 8, 19);
        ctx.lineTo(off - 2, 0); ctx.closePath(); ctx.fill();
      });
      ctx.restore();
    });

    // Shortcut sign where the dirt leaves the hairpin entry.
    ctx.save();
    ctx.translate(sc.ax + 74, sc.ay + 58); ctx.rotate(-0.5);
    ctx.fillStyle = '#6b4423'; ctx.fillRect(-4, 0, 8, 42);
    ctx.fillStyle = '#a06a35'; rr(ctx, -78, -34, 156, 40, 7); ctx.fill();
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3; rr(ctx, -78, -34, 156, 40, 7); ctx.stroke();
    ctx.fillStyle = '#fff6dd'; ctx.font = 'bold 21px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('SHORTCUT →', 0, -13);
    ctx.restore();

    // Grandstand south of the start straight, full of petal-coloured fans.
    ctx.save();
    ctx.translate(300, 1692);
    ctx.fillStyle = '#7a4a2b'; rr(ctx, -16, 78, 620, 26, 8); ctx.fill();
    for (var tier = 0; tier < 4; tier++) {
      ctx.fillStyle = ['#e8e2d2', '#ddd3ba', '#e8e2d2', '#ddd3ba'][tier];
      ctx.fillRect(0, tier * 21, 588, 21);
      for (var fan = 0; fan < 34; fan++) {
        ctx.fillStyle = ['#e63b4e', '#ffcf3f', '#4a90d9', '#2fa84f', '#ef7d54', '#7b5cd6'][(fan + tier * 3) % 6];
        ctx.beginPath();
        ctx.arc(14 + fan * 16.8 + (tier % 2) * 6, tier * 21 + 11, 6, 0, 7);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(-26, 2); ctx.lineTo(614, 2); ctx.lineTo(566, -42); ctx.lineTo(22, -42);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 27px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('SUNPETAL GRAND PRIX', 294, -19);
    ctx.restore();

    // Tyre walls on the outside of the fast corners.
    [118, 196, 268, 428].forEach(function (sampleIdx) {
      var s = track.samples[sampleIdx % track.count];
      var outX = s.x - 1300, outY = s.y - 900;
      var side = (s.nx * outX + s.ny * outY) > 0 ? 1 : -1;
      for (var tyre = -4; tyre <= 4; tyre++) {
        var tp = SP.track.pointAt(track, sampleIdx + tyre * 3, side * (track.roadHalf + 34));
        ctx.fillStyle = tyre % 2 ? '#2b2f36' : '#f0ead8';
        ctx.beginPath(); ctx.arc(tp.x, tp.y, 17, 0, 7); ctx.fill();
        ctx.fillStyle = tyre % 2 ? '#454a52' : '#cfc7ae';
        ctx.beginPath(); ctx.arc(tp.x, tp.y, 8, 0, 7); ctx.fill();
      }
    });

    // Trees, bushes and wildflowers, kept clear of the racing surface.
    var placed = 0, guard = 0;
    while (placed < 62 && guard++ < 2600) {
      var x = 40 + rng() * (world.w - 80), y = 40 + rng() * (world.h - 80);
      if (!clearOfTrack(track, x, y, 158)) continue;
      if (x > 240 && x < 960 && y > 1600) continue;      // grandstand
      if (Math.hypot(x - 1130, y - 1030) < 250) continue; // pond
      var r = 24 + rng() * 30;
      ctx.fillStyle = '#4a8f3e';
      ctx.beginPath(); ctx.ellipse(x + 9, y + 12, r, r * 0.72, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(x - 4, y - 2, 8, 16);
      ['#2e7d3a', '#37934a', '#45a857'].forEach(function (green, i) {
        ctx.fillStyle = green;
        ctx.beginPath();
        ctx.arc(x + (i - 1) * r * 0.42, y - r * 0.34 + (i % 2) * 7, r * (0.72 - i * 0.09), 0, 7);
        ctx.fill();
      });
      if (rng() > 0.55) {
        ctx.fillStyle = '#ffd23f';
        for (var blossom = 0; blossom < 5; blossom++) {
          ctx.beginPath();
          ctx.arc(x + (rng() - 0.5) * r * 1.5, y - r * 0.4 + (rng() - 0.5) * r, 3.6, 0, 7);
          ctx.fill();
        }
      }
      placed++;
    }
    for (var flower = 0; flower < 64; flower++) {
      var fx = rng() * world.w, fy = rng() * world.h;
      if (!clearOfTrack(track, fx, fy, 118)) continue;
      ctx.fillStyle = ['#ffd23f', '#ff8fab', '#ffffff', '#ffb703'][flower % 4];
      ctx.beginPath(); ctx.arc(fx, fy, 3.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#e07b24';
      ctx.beginPath(); ctx.arc(fx, fy, 1.4, 0, 7); ctx.fill();
    }
    return canvas;
  }

  function drawItemIcon(ctx, id, x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    var s = size / 44;
    ctx.scale(s, s);
    if (id === 'pepper') {
      ctx.rotate(0.5);
      ctx.fillStyle = '#e63b2e';
      ctx.beginPath();
      ctx.moveTo(-6, -14);
      ctx.quadraticCurveTo(20, -10, 15, 12);
      ctx.quadraticCurveTo(11, 26, -3, 24);
      ctx.quadraticCurveTo(8, 8, 2, -4);
      ctx.quadraticCurveTo(-2, -12, -6, -14);
      ctx.fill();
      ctx.fillStyle = '#2fa84f';
      ctx.beginPath(); ctx.ellipse(-4, -16, 10, 5, -0.4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2fa84f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-4, -18); ctx.quadraticCurveTo(-12, -26, -5, -29); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.ellipse(6, 2, 3.4, 9, 0.35, 0, 7); ctx.fill();
    } else if (id === 'shell') {
      ctx.fillStyle = '#19b5a6';
      ctx.beginPath(); ctx.arc(0, 0, 19, 0, 7); ctx.fill();
      ctx.strokeStyle = '#0b5a52'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 12.5, 0.4, 5.6); ctx.stroke();
      ctx.beginPath(); ctx.arc(1, 0, 6, 2.4, 8.2); ctx.stroke();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3;
      [-9, 0, 9].forEach(function (off) {
        ctx.beginPath(); ctx.moveTo(-26, off); ctx.lineTo(-20, off); ctx.stroke();
      });
    } else if (id === 'peel') {
      ctx.strokeStyle = '#e8b400'; ctx.lineWidth = 8; ctx.lineCap = 'round';
      [[-16, 12, -20, -12], [0, 14, 0, -18], [16, 12, 20, -12]].forEach(function (arm) {
        ctx.beginPath();
        ctx.moveTo(arm[0] * 0.25, 14);
        ctx.quadraticCurveTo(arm[0], 2, arm[2], arm[3]);
        ctx.stroke();
      });
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath(); ctx.ellipse(0, 14, 10, 6, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#8a5a00';
      ctx.fillRect(-2.5, -24, 5, 9);
    } else if (id === 'star') {
      ctx.fillStyle = '#ffb703';
      ctx.strokeStyle = '#c77400'; ctx.lineWidth = 3;
      ctx.beginPath();
      for (var i = 0; i < 10; i++) {
        var rad = i % 2 ? 10 : 21;
        var a = -Math.PI / 2 + i * Math.PI / 5;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7a4a00';
      ctx.beginPath(); ctx.arc(-5, -2, 2.2, 0, 7); ctx.arc(5, -2, 2.2, 0, 7); ctx.fill();
      ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, 2, 6, 0.25, Math.PI - 0.25); ctx.stroke();
    }
    ctx.restore();
  }

  function drawKart(ctx, kart, time) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    // Ground shadow, offset like late-afternoon sun.
    ctx.fillStyle = 'rgba(20,40,20,0.30)';
    ctx.beginPath(); ctx.ellipse(7, 10, 30, 19, kart.angle, 0, 7); ctx.fill();
    if (kart.starTimer > 0) {
      ctx.fillStyle = 'rgba(255,205,40,' + (0.30 + 0.14 * Math.sin(time * 14)) + ')';
      ctx.beginPath(); ctx.arc(0, 0, 42, 0, 7); ctx.fill();
    }
    ctx.rotate(kart.angle + kart.spinAngle);

    // Boost flames behind the exhausts.
    if (kart.boostTimer > 0) {
      var flame = 26 + Math.sin(time * 42 + kart.index) * 8 + kart.boostTier * 7;
      [-9, 9].forEach(function (off) {
        var grad = ctx.createLinearGradient(-24, off, -24 - flame, off);
        grad.addColorStop(0, '#fff3b0');
        grad.addColorStop(0.45, kart.boostTier > 1 ? '#ff7b1c' : '#ffb703');
        grad.addColorStop(1, 'rgba(230,59,46,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-23, off - 6); ctx.lineTo(-24 - flame, off); ctx.lineTo(-23, off + 6);
        ctx.closePath(); ctx.fill();
      });
    }

    // Wheels; the fronts visibly steer.
    ctx.fillStyle = '#22262d';
    [[15, -19, true], [15, 19, true], [-16, -20, false], [-16, 20, false]].forEach(function (w) {
      ctx.save();
      ctx.translate(w[0], w[1]);
      if (w[2]) ctx.rotate(kart.steerVisual * 0.42);
      rr(ctx, -9, -5.5, 18, 11, 4); ctx.fill();
      ctx.fillStyle = '#8d97a5';
      ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#22262d';
      ctx.restore();
    });

    // Body: nose cone, side pods, seat and rear wing in team colours.
    ctx.fillStyle = kart.trim;
    rr(ctx, -30, -21, 13, 42, 5); ctx.fill();               // rear wing
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.quadraticCurveTo(28, -13, 12, -15);
    ctx.lineTo(-14, -16);
    ctx.quadraticCurveTo(-25, -15, -25, 0);
    ctx.quadraticCurveTo(-25, 15, -14, 16);
    ctx.lineTo(12, 15);
    ctx.quadraticCurveTo(28, 13, 30, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(29, 0); ctx.quadraticCurveTo(18, -7, 8, -6);
    ctx.lineTo(8, 6); ctx.quadraticCurveTo(18, 7, 29, 0);
    ctx.fill();
    ctx.fillStyle = kart.trim;
    rr(ctx, -18, -17, 20, 7, 3); ctx.fill();
    rr(ctx, -18, 10, 20, 7, 3); ctx.fill();
    // Seat and driver.
    ctx.fillStyle = '#2b2f36';
    rr(ctx, -15, -11, 19, 22, 6); ctx.fill();
    ctx.fillStyle = kart.body;
    ctx.beginPath(); ctx.ellipse(-4, 0, 10, 9, 0, 0, 7); ctx.fill();
    ctx.fillStyle = kart.helmet;
    ctx.beginPath(); ctx.arc(-2, 0, 9.5, 0, 7); ctx.fill();
    ctx.fillStyle = kart.trim;
    ctx.beginPath(); ctx.arc(-2, 0, 9.5, -0.7, 0.7); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(30,50,70,0.9)';
    rr(ctx, 2, -6, 6, 12, 3); ctx.fill();
    // Number roundel on the nose.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(17, 0, 7.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#22262d';
    ctx.font = 'bold 11px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(kart.index + 1), 17, 0.5);
    ctx.restore();

    // Name plate; the player gets a bouncing marker instead.
    ctx.font = 'bold 13px ' + FONT; ctx.textAlign = 'center';
    if (kart.isPlayer) {
      var bob = Math.sin(time * 5) * 3;
      ctx.fillStyle = '#ffcf3f';
      ctx.strokeStyle = 'rgba(90,55,0,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(kart.x, kart.y - 40 + bob);
      ctx.lineTo(kart.x - 9, kart.y - 54 + bob);
      ctx.lineTo(kart.x + 9, kart.y - 54 + bob);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = '#1d3325';
      var w = ctx.measureText(kart.name).width + 12;
      rr(ctx, kart.x - w / 2, kart.y - 52, w, 18, 9); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.fillText(kart.name, kart.x, kart.y - 42.5);
    }
  }

  function drawEntities(ctx, state, time) {
    // Boost pads pulse so they read at speed.
    state.pickups.pads.forEach(function (pad) {
      ctx.save();
      ctx.translate(pad.x, pad.y); ctx.rotate(pad.angle);
      ctx.strokeStyle = Math.sin(time * 6) > 0 ? '#ffe9a8' : '#ffd23f';
      ctx.lineWidth = 5;
      rr(ctx, -34, -30, 68, 60, 10); ctx.stroke();
      ctx.restore();
    });
    // Coins: spinning gold discs.
    state.pickups.coins.forEach(function (coin) {
      if (coin.timer > 0) return;
      var squash = Math.abs(Math.cos(time * 3.4 + coin.phase));
      
      ctx.fillStyle = '#ffd23f';
      ctx.strokeStyle = '#c77400'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(coin.x, coin.y, 5 + squash * 9, 14, 0, 0, 7);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff0b3';
      ctx.beginPath(); ctx.ellipse(coin.x, coin.y, 2 + squash * 4.5, 8, 0, 0, 7); ctx.fill();
    });
    // Item boxes: bobbing gift cubes with a question mark.
    state.pickups.boxes.forEach(function (box) {
      if (box.timer > 0) return;
      var bobY = Math.sin(time * 3 + box.spin) * 4;
      ctx.fillStyle = '#3c6e35';
      ctx.beginPath(); ctx.ellipse(box.x + 4, box.y + 18, 20, 7, 0, 0, 7); ctx.fill();
      ctx.save();
      ctx.translate(box.x, box.y + bobY);
      ctx.rotate(Math.sin(time * 2 + box.spin) * 0.14);
      var hue = ['#e63b4e', '#19b5a6', '#7b5cd6', '#ff8c1a'][Math.floor(time * 1.6 + box.spin) % 4];
      ctx.fillStyle = hue;
      rr(ctx, -19, -19, 38, 38, 8); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
      rr(ctx, -19, -19, 38, 38, 8); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 27px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 1);
      ctx.restore();
    });
    // Dropped peels.
    state.peels.forEach(function (peel) {
      
      drawItemIcon(ctx, 'peel', peel.x, peel.y, 46);
    });
    // Particles under the karts: drift smoke, sparks, grass spray.
    state.particles.forEach(function (pt) {
      var alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.colour;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size * (pt.type === 'smoke' ? (1.7 - alpha) : 1), 0, 7);
      ctx.fill();
    });
    // Shells with a comet trail.
    state.shells.forEach(function (shell) {
      ctx.strokeStyle = 'rgba(25,181,166,0.45)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(shell.x - Math.cos(shell.angle) * 52, shell.y - Math.sin(shell.angle) * 52);
      ctx.lineTo(shell.x, shell.y); ctx.stroke();
      drawItemIcon(ctx, 'shell', shell.x, shell.y, 48);
    });
    var order = state.karts.slice().sort(function (a, b) {
      return (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0);
    });
    order.forEach(function (kart) { drawKart(ctx, kart, time); });
  }

  function panel(ctx, x, y, w, h, fill) {
    ctx.fillStyle = fill || '#14301f';
    rr(ctx, x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = '#7a8a5a'; ctx.lineWidth = 2;
    rr(ctx, x, y, w, h, 14); ctx.stroke();
  }

  function drawMinimap(ctx, state, x, y, w, h) {
    panel(ctx, x, y, w, h, '#14301f');
    var sx = (w - 26) / state.track.world.w, sy = (h - 26) / state.track.world.h;
    var scale = Math.min(sx, sy);
    var ox = x + (w - state.track.world.w * scale) / 2;
    var oy = y + (h - state.track.world.h * scale) / 2;
    ctx.save();
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    trackPath(ctx, state.track);
    ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = 150; ctx.lineJoin = 'round'; ctx.stroke();
    trackPath(ctx, state.track);
    ctx.strokeStyle = '#454a52'; ctx.lineWidth = 105; ctx.stroke();
    var sc = state.track.shortcut;
    ctx.strokeStyle = '#b07a45'; ctx.lineWidth = 62; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by); ctx.stroke();
    state.karts.forEach(function (kart) {
      ctx.fillStyle = kart.body;
      ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)';
      ctx.lineWidth = kart.isPlayer ? 34 : 18;
      ctx.beginPath(); ctx.arc(kart.x, kart.y, kart.isPlayer ? 88 : 64, 0, 7);
      ctx.fill(); ctx.stroke();
    });
    ctx.restore();
    ctx.fillStyle = '#fff6dd';
    ctx.font = 'bold 11px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('SUNPETAL CIRCUIT', x + 12, y + 8);
  }

  function drawHUD(ctx, state, view, time) {
    var player = state.player;
    ctx.textBaseline = 'alphabetic';

    // Lap / time, top left.
    panel(ctx, 16, 16, 196, 86);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 30px ' + FONT; ctx.textAlign = 'left';
    ctx.fillText('LAP ' + Math.min(player.lap, 3) + '/3', 32, 54);
    ctx.fillStyle = '#fff6dd';
    ctx.font = 'bold 17px ' + FONT;
    ctx.fillText(formatTime(state.raceTime), 32, 80);
    ctx.fillStyle = '#cfd8bd';
    ctx.font = '14px ' + FONT;
    ctx.fillText('best ' + formatTime(player.bestLap || 0), 116, 80);

    // Position and live standings, top right.
    panel(ctx, view.w - 212, 16, 196, 252);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 34px ' + FONT; ctx.textAlign = 'left';
    ctx.fillText('POS ' + player.rank + '/8', view.w - 196, 58);
    state.standings.forEach(function (kart, i) {
      var y = 84 + i * 22.5;
      ctx.fillStyle = kart.isPlayer ? '#5a4d1a' : '#1d4029';
      rr(ctx, view.w - 200, y - 15, 172, 20, 6); ctx.fill();
      ctx.fillStyle = kart.body;
      ctx.beginPath(); ctx.arc(view.w - 186, y - 5, 7, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff6dd';
      ctx.font = (kart.isPlayer ? 'bold ' : '') + '15px ' + FONT;
      ctx.fillText((i + 1) + '  ' + kart.name + (kart.isPlayer ? ' (you)' : ''), view.w - 172, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#cfd8bd';
      ctx.fillText(kart.finished ? 'FIN' : 'L' + Math.min(kart.lap, 3), view.w - 38, y);
      ctx.textAlign = 'left';
    });

    // Speed, coins and drift charge, bottom left.
    panel(ctx, 16, view.h - 118, 232, 102);
    var kmh = Math.round(Math.abs(player.speed) * 0.36);
    ctx.fillStyle = '#fff6dd';
    ctx.font = 'bold 36px ' + FONT;
    ctx.fillText(String(kmh), 32, view.h - 66);
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillStyle = '#cfd8bd';
    ctx.fillText('km/h', 32 + ctx.measureText(String(kmh)).width + 34, view.h - 66);
    ctx.fillStyle = '#2c4a36';
    rr(ctx, 32, view.h - 56, 196, 10, 5); ctx.fill();
    ctx.fillStyle = player.boostTimer > 0 ? '#ff8c1a' : '#19b5a6';
    rr(ctx, 32, view.h - 56, 196 * Math.min(1, Math.abs(player.speed) / 640), 10, 5); ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.arc(42, view.h - 30, 9, 0, 7); ctx.fill();
    ctx.strokeStyle = '#c77400'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff6dd'; ctx.font = 'bold 17px ' + FONT;
    ctx.fillText('× ' + player.coins + '  coins = top speed', 58, view.h - 24);
    if (player.drifting || player.driftCharge > 0) {
      var charge = Math.min(1, player.driftCharge / SP.karts.TUNING.chargeOrange);
      ctx.fillStyle = '#2c4a36';
      rr(ctx, 32, view.h - 132, 196, 12, 6); ctx.fill();
      ctx.fillStyle = player.driftCharge >= SP.karts.TUNING.chargeOrange ? '#ff8c1a' :
        player.driftCharge >= SP.karts.TUNING.chargeBlue ? '#4ac3ff' : '#e8e2d2';
      rr(ctx, 32, view.h - 132, 196 * charge, 12, 6); ctx.fill();
      ctx.fillStyle = '#fff6dd'; ctx.font = 'bold 13px ' + FONT;
      ctx.fillText('DRIFT BOOST', 32, view.h - 138);
    }

    // Item slot above the minimap, bottom right.
    var slotX = view.w - 212, slotY = view.h - 278;
    panel(ctx, slotX, slotY, 196, 96, player.item ? '#40300e' : '#14301f');
    if (player.item) {
      var def = SP.items.ITEMS[player.item];
      var pulse = 1 + Math.sin(time * 6) * 0.06;
      ctx.save();
      ctx.translate(slotX + 48, slotY + 48); ctx.scale(pulse, pulse);
      drawItemIcon(ctx, player.item, 0, 0, 58);
      ctx.restore();
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 16.5px ' + FONT;
      ctx.fillText(def.name, slotX + 86, slotY + 42);
      ctx.fillStyle = '#fff6dd'; ctx.font = '14px ' + FONT;
      ctx.fillText('press E / click', slotX + 88, slotY + 64);
    } else {
      ctx.strokeStyle = '#8a9a7a'; ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      rr(ctx, slotX + 22, slotY + 20, 56, 56, 10); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#cfd8bd'; ctx.font = 'bold 16px ' + FONT;
      ctx.fillText('no item', slotX + 92, slotY + 44);
      ctx.font = '13px ' + FONT;
      ctx.fillText('hit a ? box', slotX + 92, slotY + 64);
    }
    drawMinimap(ctx, state, view.w - 212, view.h - 168, 196, 152);

    // Centre banner (item names, final lap, wrong way).
    ctx.textBaseline = 'alphabetic';
    if (state.wrongWay && state.phase === 'race') {
      ctx.fillStyle = '#c62828';
      rr(ctx, view.w / 2 - 150, 92, 300, 52, 14); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 30px ' + FONT; ctx.textAlign = 'center';
      ctx.fillText('WRONG WAY!', view.w / 2, 128);
      ctx.textAlign = 'left';
    } else if (state.bannerTimer > 0 && state.banner) {
      var alpha = Math.min(1, state.bannerTimer / 0.35);
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 40px ' + FONT;
      var bw = ctx.measureText(state.banner).width + 64;
      panel(ctx, view.w / 2 - bw / 2, 88, bw, 58, '#14301f');
      ctx.fillStyle = '#ffd23f'; ctx.textAlign = 'center';
      ctx.fillText(state.banner, view.w / 2, 128);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }
    if (state.muted) {
      ctx.fillStyle = '#fff6dd'; ctx.font = 'bold 14px ' + FONT;
      ctx.fillText('muted (M)', 20, view.h - 128);
    }
  }

  function drawTitle(ctx, state, view, time) {
    ctx.textBaseline = 'alphabetic';
    
    // Sunpetal crest.
    ctx.save();
    ctx.translate(view.w / 2, 96);
    for (var petal = 0; petal < 12; petal++) {
      ctx.rotate(Math.PI / 6);
      ctx.fillStyle = petal % 2 ? '#ffb703' : '#ffcf3f';
      ctx.beginPath(); ctx.ellipse(0, -34, 11, 24, 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#e07b24';
    ctx.beginPath(); ctx.arc(0, 0, 24, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a4b12';
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(24,60,32,0.9)'; ctx.lineWidth = 9;
    ctx.font = 'bold 68px ' + FONT;
    ctx.strokeText('SUNPETAL', view.w / 2, 196);
    ctx.fillText('SUNPETAL', view.w / 2, 196);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 46px ' + FONT;
    ctx.strokeText('GRAND PRIX', view.w / 2, 246);
    ctx.fillText('GRAND PRIX', view.w / 2, 246);
    ctx.fillStyle = '#fff6dd'; ctx.font = 'bold 19px ' + FONT;
    ctx.fillText('8 karts · 3 laps · you start 6th on the grid', view.w / 2, 280);

    panel(ctx, view.w / 2 - 330, view.h - 168, 660, 118, '#14301f');
    ctx.fillStyle = '#fff6dd'; ctx.font = '17px ' + FONT;
    ctx.fillText('↑/W drive · ↓/S brake & reverse · ←→/A D steer', view.w / 2, view.h - 130);
    ctx.fillText('Shift/Space drift — release for a boost · E or click uses an item', view.w / 2, view.h - 102);
    ctx.fillText('P pause · R restart · M mute · find the dirt shortcut at the hairpin', view.w / 2, view.h - 74);
    if (Math.sin(time * 4) > -0.35) {
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 24px ' + FONT;
      ctx.fillText('Press ENTER or click to race', view.w / 2, view.h - 196);
    }
    ctx.textAlign = 'left';
  }

  function drawCountdown(ctx, state, view) {
    ctx.textBaseline = 'alphabetic';
    var remain = state.countdown;
    var label = remain > 0.05 ? String(Math.ceil(remain)) : 'GO!';
    ctx.textAlign = 'center';
    // Start lights.
    for (var i = 0; i < 3; i++) {
      var lit = remain <= 3 - i;
      ctx.fillStyle = '#14301f';
      ctx.beginPath(); ctx.arc(view.w / 2 - 64 + i * 64, 118, 27, 0, 7); ctx.fill();
      ctx.fillStyle = remain <= 0.05 ? '#2fa84f' : lit ? '#e63b4e' : '#5a6a5a';
      ctx.beginPath(); ctx.arc(view.w / 2 - 64 + i * 64, 118, 20, 0, 7); ctx.fill();
    }
    ctx.font = 'bold 118px ' + FONT;
    ctx.strokeStyle = 'rgba(24,60,32,0.92)'; ctx.lineWidth = 14;
    ctx.fillStyle = remain <= 0.05 ? '#7be495' : '#ffd23f';
    ctx.strokeText(label, view.w / 2, view.h / 2 - 70);
    ctx.fillText(label, view.w / 2, view.h / 2 - 70);
    ctx.fillStyle = '#fff6dd'; ctx.font = 'bold 19px ' + FONT;
    ctx.fillText('hold ↑ as GO! flashes for a launch boost — too early and you wheelspin',
      view.w / 2, view.h / 2 - 28);
    ctx.textAlign = 'left';
  }

  function drawResults(ctx, state, view, time) {
    ctx.textBaseline = 'alphabetic';
    
    // Confetti rain.
    var rng = SP.track.seededRandom(777);
    for (var i = 0; i < 90; i++) {
      var cx = rng() * view.w;
      var cy = ((rng() * view.h + time * (60 + rng() * 90)) % (view.h + 30)) - 15;
      ctx.fillStyle = ['#e63b4e', '#ffd23f', '#19b5a6', '#7b5cd6', '#ff8c1a'][i % 5];
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(time * 2 + i);
      ctx.fillRect(-5, -3, 10, 6); ctx.restore();
    }
    var pw = 560, ph = 470, px = view.w / 2 - pw / 2, py = view.h / 2 - ph / 2;
    panel(ctx, px, py, pw, ph, '#16301f');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 42px ' + FONT;
    var place = state.player.rank;
    var headline = place === 1 ? '🏆 YOU WIN!' :
      place <= 3 ? 'PODIUM — ' + place + (place === 2 ? 'nd' : 'rd') + '!' :
      'FINISHED ' + place + 'th';
    ctx.fillText(headline, view.w / 2, py + 58);
    ctx.fillStyle = '#fff6dd'; ctx.font = '17px ' + FONT;
    ctx.fillText('Sunpetal Circuit · 3 laps · your best lap ' +
      formatTime(state.player.bestLap || 0), view.w / 2, py + 88);
    state.standings.forEach(function (kart, i) {
      var y = py + 116 + i * 38;
      ctx.fillStyle = kart.isPlayer ? '#5a4d1a' : '#1f4229';
      rr(ctx, px + 28, y, pw - 56, 32, 9); ctx.fill();
      ctx.fillStyle = kart.body;
      ctx.beginPath(); ctx.arc(px + 58, y + 16, 11, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff6dd'; ctx.font = 'bold 19px ' + FONT; ctx.textAlign = 'left';
      ctx.fillText((i + 1) + '.  ' + kart.name + (kart.isPlayer ? ' (you)' : ''), px + 80, y + 23);
      ctx.textAlign = 'right';
      ctx.font = '18px ' + FONT;
      ctx.fillText(kart.finishTime ? formatTime(kart.finishTime) : '—', px + pw - 48, y + 23);
      ctx.textAlign = 'center';
    });
    if (Math.sin(time * 4) > -0.35) {
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 22px ' + FONT;
      ctx.fillText('Press R or click to race again', view.w / 2, py + ph - 24);
    }
    ctx.textAlign = 'left';
  }

  function draw(ctx, state, view, time) {
    var cam = state.camera;
    ctx.fillStyle = '#3d7a34';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.save();
    ctx.translate(view.w / 2, view.h / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    ctx.drawImage(state.worldCanvas, 0, 0);
    drawEntities(ctx, state, time);
    ctx.restore();


    if (state.phase !== 'title') drawHUD(ctx, state, view, time);
    else drawHUD(ctx, state, view, time);
    if (state.phase === 'title') drawTitle(ctx, state, view, time);
    if (state.phase === 'countdown') drawCountdown(ctx, state, view);
    if (state.phase === 'finish') drawResults(ctx, state, view, time);
    if (state.paused) {
      ctx.fillStyle = 'rgba(16,42,26,0.55)';
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 54px ' + FONT; ctx.textAlign = 'center';
      ctx.fillText('PAUSED', view.w / 2, view.h / 2);
      ctx.fillStyle = '#fff6dd'; ctx.font = '19px ' + FONT;
      ctx.fillText('P to resume · R to restart', view.w / 2, view.h / 2 + 42);
      ctx.textAlign = 'left';
    }
  }

  SP.render = {
    buildWorld: buildWorld,
    draw: draw,
    drawItemIcon: drawItemIcon,
    formatTime: formatTime
  };
})(window.SP = window.SP || {});
