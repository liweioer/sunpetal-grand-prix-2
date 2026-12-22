// Sunpetal Circuit geometry: a closed Catmull-Rom loop sampled into a
// centreline every kart, pickup and renderer agrees on. Pure maths, no DOM,
// so the same tables drive physics, AI racing lines and the minimap.
(function (SP) {
  'use strict';

  var WORLD = { w: 2600, h: 1900 };
  var ROAD_HALF = 88;          // half the asphalt width, world px
  var DIRT_HALF = 48;          // half the shortcut width: narrow on purpose
  var SAMPLES_PER_SEGMENT = 40;

  // Control points, clockwise from the start straight on the south meadow.
  // Points 6-9 fold into the Petal Hairpin; the dirt chord below cuts it.
  var CONTROL = [
    [450, 1500], [1150, 1560], [1800, 1470], [2140, 1120],
    [1980, 760], [1580, 820], [1380, 560], [1560, 300],
    [1280, 180], [1080, 430], [760, 300], [480, 620],
    [720, 980], [420, 1240]
  ];

  // The hairpin shortcut: a dirt chord from the hairpin entry to its exit.
  // Shorter than the loop it skips, but narrow and grip-poor (see karts.js).
  var SHORTCUT = { ax: 1410, ay: 612, bx: 1112, by: 452 };

  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    ];
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function buildTrack() {
    var n = CONTROL.length;
    var pts = [];
    for (var i = 0; i < n; i++) {
      var p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
      var p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
      for (var j = 0; j < SAMPLES_PER_SEGMENT; j++) {
        pts.push(catmull(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT));
      }
    }
    var total = pts.length;
    var samples = [];
    var length = 0;
    for (var k = 0; k < total; k++) {
      var cur = pts[k], nxt = pts[(k + 1) % total], prv = pts[(k - 1 + total) % total];
      var dx = nxt[0] - prv[0], dy = nxt[1] - prv[1];
      var m = Math.hypot(dx, dy) || 1;
      length += Math.hypot(nxt[0] - cur[0], nxt[1] - cur[1]);
      samples.push({
        x: cur[0], y: cur[1],
        tx: dx / m, ty: dy / m,          // unit tangent (direction of travel)
        nx: -dy / m, ny: dx / m,         // unit normal (left of travel)
        angle: Math.atan2(dy, dx),
        curve: 0
      });
    }
    // Curvature as heading change over a short window; AI braking reads this.
    for (var c = 0; c < total; c++) {
      var a = samples[(c - 6 + total) % total].angle;
      var b = samples[(c + 6) % total].angle;
      samples[c].curve = Math.abs(wrapAngle(b - a));
    }
    return {
      samples: samples,
      count: total,
      length: length,
      spacing: length / total,
      roadHalf: ROAD_HALF,
      dirtHalf: DIRT_HALF,
      shortcut: SHORTCUT,
      world: WORLD
    };
  }

  function sampleAt(track, index) {
    var n = track.count;
    return track.samples[((Math.round(index) % n) + n) % n];
  }

  // Point on the racing surface: centreline sample plus a lateral offset.
  function pointAt(track, index, lateral) {
    var s = sampleAt(track, index);
    return { x: s.x + s.nx * lateral, y: s.y + s.ny * lateral, angle: s.angle };
  }

  // Nearest centreline sample, searched in a window around the last known
  // index so parallel straights never steal a kart's progress. The window is
  // wide enough to credit the hairpin shortcut jump.
  function nearestIndex(track, x, y, hint) {
    var n = track.count, best = hint, bestD = Infinity;
    for (var o = -150; o <= 150; o++) {
      var i = ((hint + o) % n + n) % n;
      var s = track.samples[i];
      var d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }

  function distToSegment(px, py, ax, ay, bx, by) {
    var vx = bx - ax, vy = by - ay;
    var t = ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy);
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
  }

  // Which surface is under a point: 'road', 'dirt' (shortcut) or 'grass'.
  function surfaceAt(track, x, y, centreDist) {
    if (centreDist <= ROAD_HALF) return 'road';
    var s = SHORTCUT;
    if (distToSegment(x, y, s.ax, s.ay, s.bx, s.by) <= DIRT_HALF) return 'dirt';
    return 'grass';
  }

  // Deterministic RNG so decoration and staging look identical every load.
  function seededRandom(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  SP.track = {
    buildTrack: buildTrack,
    sampleAt: sampleAt,
    pointAt: pointAt,
    nearestIndex: nearestIndex,
    surfaceAt: surfaceAt,
    distToSegment: distToSegment,
    wrapAngle: wrapAngle,
    seededRandom: seededRandom,
    CONTROL: CONTROL
  };
})(window.SP = window.SP || {});
