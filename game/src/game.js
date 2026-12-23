'use strict';
/* ============================================================
   TURBO DIORAMA KART GP
   A toy-diorama tilt-shift kart racer. Eight giant expressive
   animal racers, a curving miniature track, item boxes, drift
   boost, three laps, and a podium you can cross the line first
   to reach. Fully offline, no assets: every pixel is drawn in
   code with layered gradients, highlights and contact shadows
   so the scene reads like a photographed model diorama.
   Controls: arrows / WASD drive, SHIFT drift, X or SPACE use
   item, M mute, ENTER start. Deterministic stills for review:
   ?shot=cover|play|mech|victory&seed=N
   ============================================================ */

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W; canvas.height = H;

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
const SEED = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;

/* ---------- deterministic RNG (mulberry32) ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(SEED * 2654435761 >>> 0);
const rand = (lo, hi) => lo + rng() * (hi - lo);
const pick = arr => arr[Math.floor(rng() * arr.length) % arr.length];
const clamp = (v, lo, hi) => v < lo ? lo : (v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

/* ---------- palette: saturated toy colours, never washed out ---------- */
const PAL = {
  skyTop: '#4dbcf8', skyMid: '#86dcfd', skyLow: '#d2f4ff',
  sun: '#fff3b0', cloud: '#ffffff', cloudShade: '#d8eefb',
  hillFar: '#86e3b0', hillNear: '#5ad98f',
  grassA: '#5ce08f', grassB: '#49d17d',
  roadA: '#93a6c8', roadB: '#879abd', roadEdge: '#f4f7ff',
  rumbleA: '#ff4757', rumbleB: '#ffffff',
  lane: '#ffe45e', ink: '#17304f', panel: 'rgba(24,58,100,0.84)',
  gold: '#ffc93c', coral: '#ff6b5e', teal: '#12c2b8', violet: '#8b5cf6'
};

/* ---------- the eight racers ---------- */
const RACERS = [
  { name: 'RUBY',   animal: 'fox',     fur: '#f97316', furDark: '#c2410c', cream: '#fff7ed', kart: '#ff4757', kartDark: '#c81e3a', accent: '#ffd93d', num: 1 },
  { name: 'MISO',   animal: 'cat',     fur: '#fbbf24', furDark: '#d97706', cream: '#fffbeb', kart: '#12c2b8', kartDark: '#0a8a83', accent: '#ff6b9d', num: 2 },
  { name: 'BRUNO',  animal: 'bear',    fur: '#a16207', furDark: '#713f12', cream: '#fef3c7', kart: '#3b82f6', kartDark: '#1d4ed8', accent: '#facc15', num: 3 },
  { name: 'PIPPA',  animal: 'frog',    fur: '#22c55e', furDark: '#15803d', cream: '#f0fdf4', kart: '#a855f7', kartDark: '#7e22ce', accent: '#fde047', num: 4 },
  { name: 'PABLO',  animal: 'panda',   fur: '#f8fafc', furDark: '#1e293b', cream: '#ffffff', kart: '#f97316', kartDark: '#c2410c', accent: '#22d3ee', num: 5 },
  { name: 'HOPPER', animal: 'rabbit',  fur: '#e2e8f0', furDark: '#94a3b8', cream: '#ffffff', kart: '#ec4899', kartDark: '#be185d', accent: '#a3e635', num: 6 },
  { name: 'WADDLE', animal: 'penguin', fur: '#334155', furDark: '#0f172a', cream: '#f8fafc', kart: '#06b6d4', kartDark: '#0e7490', accent: '#fb923c', num: 7 },
  { name: 'HOOT',   animal: 'owl',     fur: '#b45309', furDark: '#78350f', cream: '#fef3c7', kart: '#84cc16', kartDark: '#4d7c0f', accent: '#f472b6', num: 8 }
];
const PLAYER = 0;

/* ---------- track geometry (pseudo-3D segments) ---------- */
const SEG_LEN = 200;            // world units per segment
const RUMBLE = 3;               // segments per rumble stripe
const ROAD_W = 2100;            // road half-width in world units
const CAM_H = 1150;             // camera height
const CAM_DEPTH = 0.84;
const PLAYER_Z = CAM_H * CAM_DEPTH;
const DRAW_DIST = 90;           // segments drawn ahead
const CENTRIFUGAL = 0.31;
const MAX_SPEED = SEG_LEN * 62; // world units / second
const TOTAL_LAPS = 3;

let segments = [];
let trackLength = 0;

function lastY() { return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y; }

function addSegment(curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    p1: { world: { x: 0, y: lastY(), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { x: 0, y: y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    curve: curve,
    sprites: [],
    items: [],
    color: Math.floor(n / RUMBLE) % 2,
    fog: 0
  });
}
function addRoad(enter, hold, leave, curve, dy) {
  const startY = lastY();
  const endY = startY + dy * SEG_LEN;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) addSegment(curve * (n / enter), lerp(startY, endY, n / total));
  for (let n = 0; n < hold; n++) addSegment(curve, lerp(startY, endY, (enter + n) / total));
  for (let n = 0; n < leave; n++) addSegment(curve * (1 - n / leave), lerp(startY, endY, (enter + hold + n) / total));
}
function addSprite(segIndex, type, offset, scale) {
  const seg = segments[((segIndex % segments.length) + segments.length) % segments.length];
  seg.sprites.push({ type: type, offset: offset, scale: scale || 1, seed: rng() });
}

function buildTrack() {
  segments = [];
  rng = mulberry32(1234567);
  addRoad(25, 25, 25, 0, 0);        // start straight (grid + gantry)
  addRoad(30, 30, 30, 2, 6);        // gentle right climb
  addRoad(30, 30, 30, -3, -4);      // left sweep down
  addRoad(25, 25, 25, 0, 10);       // castle hill straight
  addRoad(35, 35, 35, 4, -8);       // big right bend
  addRoad(25, 25, 25, -2, 4);
  addRoad(30, 30, 30, 0, -6);       // grandstand straight
  addRoad(30, 30, 30, -4, 8);       // hairpin left up
  addRoad(25, 25, 25, 3, -10);
  addRoad(20, 20, 20, 0, 0);        // run to the line
  // close the loop vertically
  const dy = -lastY() / SEG_LEN;
  addRoad(10, 10, 10, 1, dy);
  trackLength = segments.length * SEG_LEN;

  // roadside diorama dressing, deterministic
  const kinds = ['tree', 'tree', 'pine', 'flower', 'mushroom', 'tree', 'rock', 'flower'];
  for (let i = 8; i < segments.length; i += 2) {
    const side = (i % 4 === 0) ? -1 : 1;
    addSprite(i, pick(kinds), side * rand(1.7, 3.4), rand(0.8, 1.5));
    if (rng() < 0.45) addSprite(i + 1, pick(kinds), -side * rand(1.8, 3.2), rand(0.7, 1.3));
    if (i % 14 === 0) addSprite(i, 'flagpole', -1.45, 1);
    if (i % 14 === 7) addSprite(i, 'flagpole', 1.45, 1);
  }
  // hero set pieces
  addSprite(6, 'grandstand', -3.1, 1.6);
  addSprite(10, 'grandstand', 3.2, 1.5);
  addSprite(120, 'castle', -3.6, 1.9);
  addSprite(196, 'grandstand', 3.3, 1.7);
  addSprite(210, 'castle', 3.8, 1.6);
  addSprite(262, 'windmill', -3.4, 1.6);
  addSprite(40, 'balloons', 2.6, 1.2);
  addSprite(160, 'balloons', -2.7, 1.2);
  addSprite(300, 'balloons', 2.8, 1.3);
  // item box rows across the road
  [70, 150, 235, 320].forEach(function (si) {
    [-0.55, 0, 0.55].forEach(function (off) {
      const seg = segments[si % segments.length];
      seg.items.push({ kind: 'box', offset: off, taken: 0, bob: rng() * TAU });
    });
  });
  segments[3].checkered = true;   // start / finish line
  segments[4].checkered = true;
}
function findSegment(z) {
  return segments[Math.floor(z / SEG_LEN) % segments.length];
}
function increase(start, inc, max) {
  let r = start + inc;
  while (r >= max) r -= max;
  while (r < 0) r += max;
  return r;
}

/* ---------- race state ---------- */
const state = {
  mode: 'title',          // title | countdown | race | finished
  time: 0,                // seconds since load (frozen in shot mode)
  raceTime: 0,
  countdown: 3.999,
  position: 0,            // camera z along track
  playerX: 0,
  speed: 0,
  distance: 0,            // total player distance (for laps/rank)
  lap: 1,
  rank: 8,
  item: null,             // 'turbo' | 'shield' | 'banana' | 'star'
  itemTimer: 0,           // item roulette spin
  boost: 0, shield: 0, star: 0, spin: 0,
  drift: 0, driftCharge: 0, steerVis: 0,
  shake: 0, flash: '',
  skyOffset: 0, hillOffset: 0,
  finishedAt: 0,
  results: null,
  muted: false,
  shot: SHOT
};
let ai = [];              // per-rival {i, dist, x, speed, base, wobble, finished}
function resetRace() {
  state.mode = 'countdown';
  state.countdown = 3.999;
  state.raceTime = 0;
  state.position = 0;
  state.playerX = 0.35;
  state.speed = 0;
  state.distance = 0;
  state.lap = 1;
  state.item = null; state.boost = 0; state.shield = 0; state.star = 0; state.spin = 0;
  state.drift = 0; state.driftCharge = 0;
  state.results = null;
  rng = mulberry32(SEED * 97 + 13);
  ai = RACERS.slice(1).map(function (r, k) {
    return {
      i: k + 1,
      dist: 900 + k * 650,                 // grid ahead of the player
      x: (k % 2 === 0 ? -0.45 : 0.45),
      speed: 0,
      base: MAX_SPEED * rand(0.80, 0.90),
      wobble: rng() * TAU,
      itemCd: rand(6, 16),
      finished: 0
    };
  });
  segments.forEach(function (s) { s.items.forEach(function (it) { if (it.kind === 'box') it.taken = 0; }); });
}

/* ---------- input ---------- */
const keys = {};
addEventListener('keydown', function (e) {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
  if (e.code === 'KeyM') state.muted = !state.muted;
  if (e.code === 'Enter' && (state.mode === 'title' || state.mode === 'finished')) startCountdown();
  if ((e.code === 'KeyX' || e.code === 'Space') && state.mode === 'race') useItem();
});
addEventListener('keyup', function (e) { keys[e.code] = false; });
canvas.addEventListener('pointerdown', function () {
  if (state.mode === 'title' || state.mode === 'finished') startCountdown();
});
function startCountdown() { resetRace(); beep(440, 0.12, 'square'); }

/* ---------- tiny synth: engine-free bleeps, mutable ---------- */
let audioCtx = null;
function beep(freq, dur, type, vol) {
  if (state.muted || SHOT) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.06, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (err) { /* audio is decoration only */ }
}
function jingle(notes) {
  notes.forEach(function (n, i) { setTimeout(function () { beep(n, 0.22, 'triangle', 0.09); }, i * 130); });
}

/* ============================================================
   Drawing helpers — the toy-render toolkit: vertical gradient
   fills, soft radial glows, thick ink outlines, specular dots.
   ============================================================ */
function rr(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function vgrad(x, y, h, c1, c2) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  return g;
}
function ellipse(x, y, rx, ry, fill) {
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, TAU);
  ctx.fillStyle = fill; ctx.fill();
}
function circle(x, y, r, fill) { ellipse(x, y, r, r, fill); }
function poly(points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function inkLine(points, width, color) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.strokeStyle = color || PAL.ink; ctx.lineWidth = width;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
}
function text(str, x, y, size, fill, align, weight) {
  ctx.font = (weight || 900) + ' ' + size + 'px "Arial Black", Arial, sans-serif';
  ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = PAL.ink; ctx.lineJoin = 'round';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = fill; ctx.fillText(str, x, y);
}
function contactShadow(x, y, rx, ry, alpha) {
  const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
  g.addColorStop(0, 'rgba(10,40,30,' + (alpha || 0.42) + ')');
  g.addColorStop(0.7, 'rgba(10,40,30,' + ((alpha || 0.42) * 0.55) + ')');
  g.addColorStop(1, 'rgba(10,40,30,0)');
  ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y);
  ctx.beginPath(); ctx.arc(x, y, rx, 0, TAU); ctx.fillStyle = g; ctx.fill();
  ctx.restore();
}
function sparkle(x, y, r, color, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
  poly([[0, -r], [r * 0.28, -r * 0.28], [r, 0], [r * 0.28, r * 0.28],
        [0, r], [-r * 0.28, r * 0.28], [-r, 0], [-r * 0.28, -r * 0.28]], color);
  ctx.restore();
}

/* ---------- sky, sun, clouds, miniature hills & castle ---------- */
function drawCloud(x, y, s, shade) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const puffs = [[0, 0, 46], [42, 8, 36], [-44, 10, 34], [16, -18, 38], [-18, -12, 30]];
  puffs.forEach(function (p) { circle(p[0], p[1] + 10, p[2], shade || PAL.cloudShade); });
  puffs.forEach(function (p) { circle(p[0], p[1], p[2], PAL.cloud); });
  ellipse(-12, -22, 30, 14, 'rgba(255,255,255,0.95)');
  ctx.restore();
}
function drawSky(t, horizonY) {
  const g = ctx.createLinearGradient(0, 0, 0, horizonY + 60);
  g.addColorStop(0, PAL.skyTop); g.addColorStop(0.55, PAL.skyMid); g.addColorStop(1, PAL.skyLow);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, horizonY + 60);
  // sun with halo, top right
  const sx = 1120, sy = 96;
  const halo = ctx.createRadialGradient(sx, sy, 10, sx, sy, 190);
  halo.addColorStop(0, 'rgba(255,243,176,0.95)');
  halo.addColorStop(0.35, 'rgba(255,224,130,0.45)');
  halo.addColorStop(1, 'rgba(255,224,130,0)');
  circle(sx, sy, 190, halo);
  circle(sx, sy, 52, PAL.sun);
  circle(sx - 14, sy - 14, 20, '#fffbe6');
  // puffy toy clouds drifting with parallax
  const drift = (state.skyOffset * 14 + t * 4) % 1500;
  const clouds = [[150, 86, 1.15], [430, 58, 0.8], [700, 110, 1.3], [960, 64, 0.9], [1240, 150, 1.0], [60, 190, 0.7]];
  clouds.forEach(function (c, i) {
    let x = c[0] - drift * (0.4 + i * 0.12);
    x = ((x % 1500) + 1500) % 1500 - 110;
    drawCloud(x, c[1], c[2]);
  });
  // distant miniature mountains with snow caps
  const mo = (state.hillOffset * 30) % 640;
  for (let k = -1; k < 3; k++) {
    const bx = k * 640 - mo;
    poly([[bx, horizonY], [bx + 190, horizonY - 168], [bx + 380, horizonY]], '#7fb8e8');
    poly([[bx + 190, horizonY - 168], [bx + 238, horizonY - 118], [bx + 206, horizonY - 128],
          [bx + 188, horizonY - 110], [bx + 168, horizonY - 126], [bx + 146, horizonY - 116]], '#ffffff');
    poly([[bx + 300, horizonY], [bx + 470, horizonY - 128], [bx + 640, horizonY]], '#93c9ef');
    poly([[bx + 470, horizonY - 128], [bx + 506, horizonY - 92], [bx + 478, horizonY - 100],
          [bx + 462, horizonY - 88], [bx + 440, horizonY - 98]], '#ffffff');
  }
  // rolling green diorama hills, two layers with speckle texture
  drawHillLayer(horizonY, 46, PAL.hillFar, state.hillOffset * 60, 11);
  drawHillLayer(horizonY + 26, 34, PAL.hillNear, state.hillOffset * 110, 23);
}
function drawHillLayer(baseY, amp, color, offset, seedN) {
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 32) {
    const y = baseY - Math.abs(Math.sin((x + offset) * 0.004 + seedN)) * amp
                   - Math.sin((x + offset) * 0.011 + seedN * 2) * amp * 0.3;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H); ctx.closePath();
  ctx.fillStyle = vgrad(0, baseY - amp, amp + 140, color, shade(color, -28));
  ctx.fill();
  // felt-grass speckles
  const r = mulberry32(seedN * 7919);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let i = 0; i < 90; i++) {
    const x = r() * W, y = baseY - r() * amp * 0.7 + r() * 26;
    ctx.fillRect(x, y, 5, 2.4);
  }
}
/* shade a #rrggbb colour by amt (-255..255) */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255);
  const g = clamp(((n >> 8) & 255) + amt, 0, 255);
  const b = clamp((n & 255) + amt, 0, 255);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

/* ---------- roadside sprite painters (unit space, base at 0,0) ---------- */
function drawTree(s, seedV) {
  const sway = Math.sin(state.time * 1.4 + seedV * 9) * 0.02;
  ctx.save(); ctx.rotate(sway);
  contactShadow(0, 4, 0.62 * s, 0.16 * s, 0.35);
  // trunk with bark shading
  ctx.fillStyle = vgrad(-0.09 * s, -0.9 * s, 0.9 * s, '#a06a3b', '#6f4423');
  rr(-0.09 * s, -0.92 * s, 0.18 * s, 0.95 * s, 0.07 * s); ctx.fill();
  ellipse(-0.03 * s, -0.5 * s, 0.035 * s, 0.34 * s, 'rgba(255,220,170,0.5)');
  // layered canopy blobs: dark base, mid, lit top-left, fruit dots
  const blobs = [[0, -1.55, 0.78], [-0.55, -1.2, 0.55], [0.55, -1.22, 0.57], [0, -2.05, 0.6], [-0.34, -1.82, 0.48], [0.36, -1.84, 0.5]];
  blobs.forEach(function (b) { circle(b[0] * s, (b[1] + 0.09) * s, b[2] * s, '#1d7a43'); });
  blobs.forEach(function (b) { circle(b[0] * s, b[1] * s, b[2] * s, '#27a35c'); });
  blobs.forEach(function (b) { circle((b[0] - 0.16) * s, (b[1] - 0.2) * s, b[2] * 0.55 * s, '#3fce7c'); });
  const r = mulberry32(Math.floor(seedV * 1e6));
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, d = r() * 0.75;
    circle(Math.cos(a) * d * s, (-1.6 + Math.sin(a) * d * 0.8) * s, 0.075 * s, i % 2 ? '#ff4757' : '#ffd93d');
  }
  ctx.restore();
}
function drawPine(s, seedV) {
  contactShadow(0, 4, 0.5 * s, 0.14 * s, 0.35);
  ctx.fillStyle = '#7a4a26'; rr(-0.07 * s, -0.5 * s, 0.14 * s, 0.52 * s, 0.05 * s); ctx.fill();
  const tiers = [[1.05, -0.45], [0.85, -1.05], [0.62, -1.62], [0.38, -2.15]];
  tiers.forEach(function (t, i) {
    poly([[-t[0] * s, t[1] * s], [t[0] * s, t[1] * s], [0, (t[1] - 0.85) * s]], i % 2 ? '#177245' : '#1d8a52');
    poly([[0, (t[1] - 0.85) * s], [0, t[1] * s], [-t[0] * s, t[1] * s]], 'rgba(255,255,255,0.14)');
  });
  sparkle(0, -2.95 * s, 0.16 * s, '#ffd93d', seedV * 3);
}
function drawFlowerPatch(s, seedV) {
  const r = mulberry32(Math.floor(seedV * 1e6) + 5);
  contactShadow(0, 2, 0.55 * s, 0.13 * s, 0.28);
  for (let i = 0; i < 14; i++) {
    const x = (r() - 0.5) * 1.5 * s, y = -r() * 0.34 * s;
    ctx.strokeStyle = '#1d8a52'; ctx.lineWidth = 0.035 * s;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y); ctx.stroke();
    const cols = ['#ff6b9d', '#ffd93d', '#ff8c42', '#c084fc', '#ffffff'];
    const c = cols[i % cols.length];
    for (let p = 0; p < 5; p++) {
      const a = p / 5 * TAU;
      circle(x + Math.cos(a) * 0.09 * s, y + Math.sin(a) * 0.09 * s, 0.075 * s, c);
    }
    circle(x, y, 0.055 * s, '#ff9f1a');
  }
}
function drawMushroom(s) {
  contactShadow(0, 3, 0.5 * s, 0.13 * s, 0.32);
  ctx.fillStyle = vgrad(0, -0.75 * s, 0.75 * s, '#fff7e6', '#e8d5b5');
  rr(-0.17 * s, -0.78 * s, 0.34 * s, 0.8 * s, 0.14 * s); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -0.72 * s, 0.62 * s, 0.48 * s, 0, Math.PI, 0); ctx.closePath();
  ctx.fillStyle = vgrad(0, -1.25 * s, 0.55 * s, '#ff6b5e', '#d92b3a'); ctx.fill();
  ellipse(-0.2 * s, -1.02 * s, 0.2 * s, 0.1 * s, 'rgba(255,255,255,0.55)');
  [[-0.34, -0.88, 0.1], [0.12, -1.08, 0.13], [0.38, -0.84, 0.09], [-0.05, -0.8, 0.07]].forEach(function (d) {
    circle(d[0] * s, d[1] * s, d[2] * s, '#ffffff');
  });
}
function drawRock(s) {
  contactShadow(0, 3, 0.55 * s, 0.14 * s, 0.3);
  poly([[-0.55 * s, 0], [-0.4 * s, -0.55 * s], [0.05 * s, -0.8 * s], [0.5 * s, -0.45 * s], [0.58 * s, 0]], '#8d9bb5');
  poly([[-0.4 * s, -0.55 * s], [0.05 * s, -0.8 * s], [0.1 * s, -0.2 * s], [-0.2 * s, 0], [-0.55 * s, 0]], '#aebad2');
  ellipse(-0.12 * s, -0.58 * s, 0.16 * s, 0.07 * s, 'rgba(255,255,255,0.6)');
}
function drawFlagpole(s, seedV) {
  contactShadow(0, 3, 0.3 * s, 0.1 * s, 0.3);
  ctx.fillStyle = vgrad(0, -2.6 * s, 2.6 * s, '#e8eef7', '#9fb2cc');
  rr(-0.045 * s, -2.6 * s, 0.09 * s, 2.6 * s, 0.04 * s); ctx.fill();
  circle(0, -2.66 * s, 0.11 * s, '#ffd93d');
  const cols = ['#ff4757', '#ffd93d', '#12c2b8', '#8b5cf6', '#ff8c42'];
  const wave = Math.sin(state.time * 5 + seedV * 20) * 0.08;
  ctx.beginPath();
  ctx.moveTo(0.05 * s, -2.58 * s);
  ctx.quadraticCurveTo(0.55 * s, (-2.62 + wave) * s, 1.05 * s, (-2.44 + wave * 1.6) * s);
  ctx.quadraticCurveTo(0.55 * s, (-2.28 + wave) * s, 0.05 * s, -2.2 * s);
  ctx.closePath();
  ctx.fillStyle = cols[Math.floor(seedV * 97) % cols.length]; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(0.05 * s, -2.62 * s, 1.05 * s, 0.16 * s);
  ctx.restore();
}
function drawBalloons(s, seedV) {
  contactShadow(0, 3, 0.4 * s, 0.11 * s, 0.28);
  const cols = ['#ff4757', '#ffd93d', '#12c2b8', '#ff6b9d', '#8b5cf6'];
  for (let i = 0; i < 5; i++) {
    const bx = (i - 2) * 0.34 * s + Math.sin(state.time * 1.6 + i * 1.7 + seedV * 8) * 0.05 * s;
    const by = (-2.5 - (i % 2) * 0.42 - Math.sin(state.time * 2 + i) * 0.06) * s;
    ctx.strokeStyle = 'rgba(23,48,79,0.55)'; ctx.lineWidth = 0.022 * s;
    ctx.beginPath(); ctx.moveTo(0, -0.1 * s);
    ctx.quadraticCurveTo(bx * 0.4, by * 0.55, bx, by + 0.42 * s); ctx.stroke();
    ellipse(bx, by, 0.34 * s, 0.42 * s, cols[i]);
    ellipse(bx - 0.12 * s, by - 0.16 * s, 0.11 * s, 0.17 * s, 'rgba(255,255,255,0.65)');
    poly([[bx - 0.06 * s, by + 0.42 * s], [bx + 0.06 * s, by + 0.42 * s], [bx, by + 0.54 * s]], shade(cols[i], -40));
  }
  ctx.fillStyle = '#8a5a33'; rr(-0.16 * s, -0.34 * s, 0.32 * s, 0.36 * s, 0.06 * s); ctx.fill();
}
function drawGrandstand(s, seedV) {
  contactShadow(0, 4, 1.9 * s, 0.3 * s, 0.35);
  // stepped terraces full of tiny cheering crowd
  const rows = 5;
  for (let rI = 0; rI < rows; rI++) {
    const y = -0.28 * s - rI * 0.34 * s;
    const wdt = (3.5 - rI * 0.16) * s;
    ctx.fillStyle = rI % 2 ? '#f1f5fb' : '#dbe7f5';
    rr(-wdt / 2, y - 0.3 * s, wdt, 0.34 * s, 0.05 * s); ctx.fill();
    const r = mulberry32(4000 + rI * 131 + Math.floor(seedV * 997));
    const cols = ['#ff4757', '#ffd93d', '#12c2b8', '#ff6b9d', '#8b5cf6', '#ff8c42', '#3b82f6', '#22c55e'];
    const n = Math.floor(wdt / (0.21 * s));
    for (let i = 0; i < n; i++) {
      const cx = -wdt / 2 + (i + 0.5) * (wdt / n);
      const bounce = Math.abs(Math.sin(state.time * 4 + r() * 9)) * 0.07 * s;
      circle(cx, y - 0.16 * s - bounce, 0.085 * s, cols[Math.floor(r() * cols.length)]);
      circle(cx, y - 0.3 * s - bounce, 0.062 * s, ['#ffd9b3', '#f2b98a', '#c98a5e', '#8a5a3b'][Math.floor(r() * 4)]);
    }
  }
  // striped roof on posts + banner
  ctx.fillStyle = '#7c8aa5';
  rr(-1.72 * s, -2.5 * s, 0.1 * s, 0.62 * s, 0.04 * s); ctx.fill();
  rr(1.62 * s, -2.5 * s, 0.1 * s, 0.62 * s, 0.04 * s); ctx.fill();
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#ff4757';
    const x0 = -1.95 * s + i * 0.49 * s;
    poly([[x0, -2.42 * s], [x0 + 0.49 * s, -2.42 * s], [x0 + 0.38 * s, -2.86 * s], [x0 + 0.11 * s, -2.86 * s]], ctx.fillStyle);
  }
  ctx.fillStyle = PAL.ink; rr(-1.1 * s, -2.34 * s, 2.2 * s, 0.34 * s, 0.08 * s); ctx.fill();
  text('TURBO GP', 0, -2.16 * s, 0.27 * s, '#ffd93d');
}
function drawCastle(s) {
  contactShadow(0, 4, 1.7 * s, 0.28 * s, 0.33);
  const wall = vgrad(0, -2.6 * s, 2.6 * s, '#f6e8ff', '#cdb4ea');
  ctx.fillStyle = wall; rr(-1.25 * s, -1.7 * s, 2.5 * s, 1.72 * s, 0.08 * s); ctx.fill();
  // battlements
  ctx.fillStyle = '#e6d4fb';
  for (let i = 0; i < 7; i++) ctx.fillRect((-1.25 + i * 0.38) * s, -1.92 * s, 0.24 * s, 0.24 * s);
  // twin towers with cone roofs
  [-1.35, 1.35].forEach(function (tx) {
    ctx.fillStyle = vgrad(0, -3.1 * s, 3.1 * s, '#fbf3ff', '#d9c2f2');
    rr((tx - 0.42) * s, -2.9 * s, 0.84 * s, 2.92 * s, 0.1 * s); ctx.fill();
    ellipse((tx - 0.18) * s, -1.7 * s, 0.13 * s, 1.0 * s, 'rgba(255,255,255,0.5)');
    poly([[(tx - 0.58) * s, -2.88 * s], [(tx + 0.58) * s, -2.88 * s], [tx * s, -3.95 * s]], '#8b5cf6');
    poly([[tx * s, -3.95 * s], [(tx - 0.58) * s, -2.88 * s], [tx * s, -2.88 * s]], 'rgba(255,255,255,0.22)');
    circle(tx * s, -4.0 * s, 0.09 * s, '#ffd93d');
    // pennant
    const wv = Math.sin(state.time * 4 + tx * 3) * 0.06;
    poly([[tx * s, -4.02 * s], [(tx + 0.62) * s, (-3.9 + wv) * s], [tx * s, -3.78 * s]], '#ff4757');
    // window
    ctx.fillStyle = '#ffe9a8'; rr((tx - 0.13) * s, -2.45 * s, 0.26 * s, 0.44 * s, 0.13 * s); ctx.fill();
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.035 * s; ctx.stroke();
  });
  // centre keep + gate + windows
  ctx.fillStyle = vgrad(0, -3.3 * s, 3.3 * s, '#ffffff', '#e2d0f7');
  rr(-0.55 * s, -3.15 * s, 1.1 * s, 1.5 * s, 0.08 * s); ctx.fill();
  poly([[-0.72 * s, -3.12 * s], [0.72 * s, -3.12 * s], [0, -4.25 * s]], '#ff6b9d');
  poly([[0, -4.25 * s], [-0.72 * s, -3.12 * s], [0, -3.12 * s]], 'rgba(255,255,255,0.25)');
  ctx.fillStyle = '#ffe9a8'; rr(-0.15 * s, -2.8 * s, 0.3 * s, 0.5 * s, 0.15 * s); ctx.fill();
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 0.035 * s; ctx.stroke();
  ctx.fillStyle = '#6d4c2f';
  ctx.beginPath(); ctx.ellipse(0, 0, 0.42 * s, 0.95 * s, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-0.3 * s, -0.9 * s, 0.14 * s, 0.9 * s);
}
function drawWindmill(s) {
  contactShadow(0, 4, 0.9 * s, 0.2 * s, 0.32);
  poly([[-0.62 * s, 0], [0.62 * s, 0], [0.34 * s, -2.5 * s], [-0.34 * s, -2.5 * s]], '#fdf3e0');
  poly([[-0.34 * s, -2.5 * s], [0, -2.5 * s], [0, 0], [-0.62 * s, 0]], 'rgba(214,178,120,0.45)');
  poly([[-0.5 * s, -2.48 * s], [0.5 * s, -2.48 * s], [0, -3.15 * s]], '#ff6b5e');
  ctx.fillStyle = '#6d4c2f'; rr(-0.2 * s, -0.85 * s, 0.4 * s, 0.87 * s, 0.16 * s); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; rr(-0.16 * s, -2.05 * s, 0.32 * s, 0.4 * s, 0.08 * s); ctx.fill();
  const rot = state.time * 0.9;
  ctx.save(); ctx.translate(0, -2.62 * s); ctx.rotate(rot);
  for (let i = 0; i < 4; i++) {
    ctx.save(); ctx.rotate(i * Math.PI / 2);
    ctx.fillStyle = '#ffffff';
    poly([[0.06 * s, 0], [0.42 * s, -0.16 * s], [0.42 * s, -1.35 * s], [0.06 * s, -1.2 * s]], '#ffffff');
    ctx.strokeStyle = 'rgba(23,48,79,0.35)'; ctx.lineWidth = 0.03 * s; ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  circle(0, -2.62 * s, 0.14 * s, '#ffd93d');
}
function drawItemBox(x, y, s, t) {
  // giant glowing ? cube, bobbing and slowly spinning its face
  const bob = Math.sin(t * 3.2) * 0.08 * s;
  const sq = 0.82 + Math.abs(Math.sin(t * 2.1)) * 0.18;   // spin squash
  const glow = ctx.createRadialGradient(x, y + bob, 4, x, y + bob, 1.5 * s);
  glow.addColorStop(0, 'rgba(255,217,61,0.75)');
  glow.addColorStop(0.5, 'rgba(255,159,26,0.32)');
  glow.addColorStop(1, 'rgba(255,159,26,0)');
  circle(x, y + bob, 1.5 * s, glow);
  contactShadow(x, y + 0.95 * s, 0.62 * s, 0.15 * s, 0.35);
  ctx.save(); ctx.translate(x, y + bob); ctx.scale(sq, 1);
  const body = ctx.createLinearGradient(-s, -s, s, s);
  body.addColorStop(0, '#ffe45e'); body.addColorStop(0.5, '#ffb020'); body.addColorStop(1, '#ff7a1a');
  ctx.fillStyle = body; rr(-0.62 * s, -0.62 * s, 1.24 * s, 1.24 * s, 0.2 * s); ctx.fill();
  ctx.strokeStyle = '#b45309'; ctx.lineWidth = 0.07 * s; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  rr(-0.62 * s, -0.62 * s, 1.24 * s, 0.34 * s, 0.17 * s); ctx.fill();
  // corner studs
  [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]].forEach(function (c) {
    circle(c[0] * s, c[1] * s, 0.09 * s, '#fff3b0');
  });
  text('?', 0, 0.03 * s, 0.92 * s, '#ffffff');
  ctx.restore();
  for (let i = 0; i < 5; i++) {
    const a = t * 2.4 + i * TAU / 5;
    sparkle(x + Math.cos(a) * 0.95 * s, y + bob + Math.sin(a) * 0.8 * s,
            0.14 * s, '#fff3b0', a);
  }
}
function drawBanana(x, y, s) {
  contactShadow(x, y + 0.1 * s, 0.5 * s, 0.12 * s, 0.32);
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = 0.3 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, -0.15 * s, 0.52 * s, 0.25, Math.PI - 0.5); ctx.stroke();
  ctx.strokeStyle = '#fde047'; ctx.lineWidth = 0.17 * s;
  ctx.beginPath(); ctx.arc(0, -0.2 * s, 0.52 * s, 0.4, Math.PI - 0.65); ctx.stroke();
  circle(0.48 * s, -0.28 * s, 0.09 * s, '#65a30d');
  ctx.restore();
}
const SPRITE_DRAW = {
  tree: drawTree, pine: drawPine, flower: drawFlowerPatch, mushroom: drawMushroom,
  rock: drawRock, flagpole: drawFlagpole, balloons: drawBalloons,
  grandstand: drawGrandstand, castle: drawCastle, windmill: drawWindmill
};
const SPRITE_H = { tree: 2.6, pine: 3.1, flower: 0.8, mushroom: 1.3, rock: 0.9,
                   flagpole: 2.8, balloons: 3.3, grandstand: 3.0, castle: 4.4, windmill: 3.9 };

/* ============================================================
   Track rendering — projected segments, textured asphalt,
   checkered line, sprites and rivals sorted far-to-near.
   ============================================================ */
function project(p, cameraX, cameraY, cameraZ) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = (p.world.z || 0) - cameraZ;
  p.screen.scale = CAM_DEPTH / Math.max(p.camera.z, 1);
  p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * W / 2);
  p.screen.y = Math.round(H / 2 - p.screen.scale * p.camera.y * H / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);
}
function drawRoadPolygon(x1, y1, w1, x2, y2, w2, color) {
  poly([[x1 - w1, y1], [x1 + w1, y1], [x2 + w2, y2], [x2 - w2, y2]], color);
}
function renderTrack(camH) {
  const baseSegment = findSegment(state.position);
  const basePercent = (state.position % SEG_LEN) / SEG_LEN;
  const playerSegment = findSegment(state.position + PLAYER_Z);
  const playerPercent = ((state.position + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);
  let maxY = H;
  let x = 0, dx = -(baseSegment.curve * basePercent);
  const drawables = [];

  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = segments[(baseSegment.index + n) % segments.length];
    seg.looped = seg.index < baseSegment.index;
    seg.fog = Math.pow(n / DRAW_DIST, 2) * 0.55;
    seg.clip = maxY;
    const camZ = state.position - (seg.looped ? trackLength : 0);
    project(seg.p1, state.playerX * ROAD_W - x, playerY + camH, camZ);
    project(seg.p2, state.playerX * ROAD_W - x - dx, playerY + camH, camZ);
    x += dx; dx += seg.curve;
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;

    const alt = seg.color === 0;
    // grass felt with mowing stripes
    ctx.fillStyle = alt ? PAL.grassA : PAL.grassB;
    ctx.fillRect(0, seg.p2.screen.y, W, seg.p1.screen.y - seg.p2.screen.y);
    const r1 = seg.p1.screen.w / 7, r2 = seg.p2.screen.w / 7;
    drawRoadPolygon(seg.p1.screen.x, seg.p1.screen.y, seg.p1.screen.w + r1,
                    seg.p2.screen.x, seg.p2.screen.y, seg.p2.screen.w + r2,
                    alt ? PAL.rumbleA : PAL.rumbleB);
    drawRoadPolygon(seg.p1.screen.x, seg.p1.screen.y, seg.p1.screen.w,
                    seg.p2.screen.x, seg.p2.screen.y, seg.p2.screen.w,
                    alt ? PAL.roadA : PAL.roadB);
    // asphalt speckle texture, seeded per segment so it never swims
    if (seg.p1.screen.w > 60) {
      const sr = mulberry32(seg.index * 2654435761 >>> 0);
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      for (let i = 0; i < 7; i++) {
        const fx = (sr() * 2 - 1) * 0.92;
        const px = lerp(seg.p2.screen.x, seg.p1.screen.x, sr()) + fx * seg.p1.screen.w * 0.9;
        const py = lerp(seg.p2.screen.y, seg.p1.screen.y, sr());
        ctx.fillRect(px, py, Math.max(2, seg.p1.screen.w * 0.012), Math.max(1.4, seg.p1.screen.w * 0.006));
      }
    }
    // glowing centre dashes on alternate bands
    if (alt) {
      const l1 = seg.p1.screen.w * 0.035, l2 = seg.p2.screen.w * 0.035;
      drawRoadPolygon(seg.p1.screen.x, seg.p1.screen.y, l1, seg.p2.screen.x, seg.p2.screen.y, l2, PAL.lane);
    }
    // checkered start / finish band you cross first
    if (seg.checkered) {
      const cols = 10;
      for (let c = 0; c < cols; c++) {
        const f1 = -1 + (c / cols) * 2, f2 = -1 + ((c + 1) / cols) * 2;
        poly([
          [seg.p1.screen.x + f1 * seg.p1.screen.w, seg.p1.screen.y],
          [seg.p1.screen.x + f2 * seg.p1.screen.w, seg.p1.screen.y],
          [seg.p2.screen.x + f2 * seg.p2.screen.w, seg.p2.screen.y],
          [seg.p2.screen.x + f1 * seg.p2.screen.w, seg.p2.screen.y]
        ], (c + seg.index) % 2 ? '#14213d' : '#ffffff');
      }
    }
    maxY = seg.p1.screen.y;

    seg.sprites.forEach(function (sp) {
      const scale = seg.p1.screen.scale;
      const destX = seg.p1.screen.x + scale * sp.offset * ROAD_W * W / 2;
      const destY = seg.p1.screen.y;
      const hgt = (SPRITE_H[sp.type] || 2) * scale * W / 2 * 0.62 * sp.scale;
      if (destY > seg.clip + hgt) return;
      drawables.push({ kind: 'sprite', sp: sp, x: destX, y: destY, h: hgt, z: seg.p1.camera.z, clip: seg.clip });
    });
    seg.items.forEach(function (it) {
      if (it.taken > 0) return;
      const scale = seg.p1.screen.scale;
      const destX = seg.p1.screen.x + scale * it.offset * ROAD_W * W / 2;
      const size = scale * W * 0.16;
      drawables.push({ kind: it.kind, x: destX, y: seg.p1.screen.y - size * 0.9, s: size, z: seg.p1.camera.z, clip: seg.clip });
    });
  }

  // rivals on the road ahead (and just behind for the grid feel)
  ai.forEach(function (a) {
    const rel = a.dist - state.distance;
    if (rel < -1400 || rel > DRAW_DIST * SEG_LEN) return;
    const seg = findSegment(state.position + PLAYER_Z + rel);
    const pct = (((state.position + PLAYER_Z + rel) % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
    const scale = seg.p1.screen.scale;
    if (!scale || seg.p1.camera.z <= 0) return;
    const roadX = lerp(seg.p1.screen.x, seg.p2.screen.x, pct);
    const roadY = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
    const roadW = lerp(seg.p1.screen.w, seg.p2.screen.w, pct);
    const destX = roadX + a.x * roadW;
    const kartW = clamp(roadW * 0.62, 26, 560);
    drawables.push({ kind: 'racer', a: a, x: destX, y: roadY, w: kartW, z: seg.p1.camera.z, clip: seg.clip });
  });

  drawables.sort(function (p, q) { return q.z - p.z; });
  drawables.forEach(function (d) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, d.clip); ctx.clip();
    if (d.kind === 'sprite') {
      ctx.translate(d.x, d.y);
      SPRITE_DRAW[d.sp.type](d.h / (SPRITE_H[d.sp.type] || 2), d.sp.seed);
    } else if (d.kind === 'box') {
      drawItemBox(d.x, d.y, d.s, state.time);
    } else if (d.kind === 'banana') {
      drawBanana(d.x, d.y, d.s);
    } else if (d.kind === 'racer') {
      const r = RACERS[d.a.i];
      const bob = Math.sin(state.time * 9 + d.a.wobble) * d.w * 0.012;
      drawRacer(d.x, d.y + bob, d.w, r, {
        lean: Math.sin(state.time * 2.2 + d.a.wobble) * 0.05,
        look: 0.55, mood: 'grin', spin: d.a.spinT > 0 ? Math.sin(state.time * 22) * 0.5 : 0
      });
    }
    ctx.restore();
  });
  return playerSegment;
}

/* ---------- start gantry with bunting + countdown lights ---------- */
function drawGantry(cx, baseY, wdt, litCount, title) {
  const topY = baseY - wdt * 0.36;
  const postW = wdt * 0.045;
  // truss posts with checker wrap
  [-0.5, 0.5].forEach(function (f) {
    const px = cx + f * wdt;
    contactShadow(px, baseY + 6, postW * 2.4, postW * 0.7, 0.35);
    ctx.fillStyle = vgrad(px - postW, 0, postW * 2, '#f1f5fb', '#b8c6dd');
    rr(px - postW, topY, postW * 2, baseY - topY, postW * 0.5); ctx.fill();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#14213d' : '#ffffff';
      ctx.fillRect(px - postW, baseY - (i + 1) * (baseY - topY) / 7, postW * 2, (baseY - topY) / 14);
    }
  });
  // banner beam
  const beamH = wdt * 0.13;
  ctx.fillStyle = vgrad(0, topY - beamH, beamH, '#ff5d73', '#d92b3a');
  rr(cx - wdt * 0.56, topY - beamH, wdt * 1.12, beamH, beamH * 0.32); ctx.fill();
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = Math.max(3, wdt * 0.006); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  rr(cx - wdt * 0.56, topY - beamH, wdt * 1.12, beamH * 0.38, beamH * 0.19); ctx.fill();
  text(title, cx, topY - beamH * 0.48, beamH * 0.52, '#ffffff');
  // bunting swags under the beam
  const cols = ['#ffd93d', '#12c2b8', '#ff6b9d', '#8b5cf6', '#ff8c42', '#3b82f6'];
  for (let sI = 0; sI < 2; sI++) {
    const x0 = cx - wdt * 0.5 + sI * wdt * 0.5, x1 = x0 + wdt * 0.5;
    ctx.strokeStyle = 'rgba(23,48,79,0.7)'; ctx.lineWidth = Math.max(2, wdt * 0.004);
    ctx.beginPath(); ctx.moveTo(x0, topY + 4);
    ctx.quadraticCurveTo((x0 + x1) / 2, topY + wdt * 0.1, x1, topY + 4); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7;
      const bx = lerp(x0, x1, t);
      const by = topY + 4 + Math.sin(t * Math.PI) * wdt * 0.052;
      const sway = Math.sin(state.time * 3.4 + i * 1.3 + sI * 4) * wdt * 0.006;
      poly([[bx - wdt * 0.026, by], [bx + wdt * 0.026, by], [bx + sway, by + wdt * 0.055]], cols[(i + sI * 3) % cols.length]);
    }
  }
  // countdown light pod hanging centre
  if (litCount !== null && litCount !== undefined) {
    const podW = wdt * 0.2, podH = wdt * 0.075;
    ctx.fillStyle = PAL.ink;
    rr(cx - podW / 2, topY + wdt * 0.055, podW, podH, podH * 0.4); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const lx = cx + (i - 1) * podW * 0.3, ly = topY + wdt * 0.055 + podH / 2;
      const on = i < litCount;
      const green = litCount >= 3;
      if (on) {
        const gl = ctx.createRadialGradient(lx, ly, 2, lx, ly, podH * 0.85);
        gl.addColorStop(0, green ? 'rgba(74,222,128,0.9)' : 'rgba(255,71,87,0.9)');
        gl.addColorStop(1, 'rgba(255,71,87,0)');
        circle(lx, ly, podH * 0.85, gl);
      }
      circle(lx, ly, podH * 0.3, on ? (green ? '#4ade80' : '#ff4757') : '#3b4a63');
      circle(lx - podH * 0.1, ly - podH * 0.1, podH * 0.1, 'rgba(255,255,255,0.75)');
    }
  }
}

/* ---------- confetti rain (deterministic per frame time) ---------- */
function drawConfetti(t, count, topOnly) {
  const cols = ['#ff4757', '#ffd93d', '#12c2b8', '#ff6b9d', '#8b5cf6', '#3b82f6', '#22c55e'];
  const r = mulberry32(987654);
  for (let i = 0; i < count; i++) {
    const speed = 60 + r() * 110;
    const x0 = r() * W, phase = r() * 900, size = 6 + r() * 9, spin = r() * TAU;
    const y = ((phase + t * speed) % (H + 80)) - 40;
    if (topOnly && y > H * 0.55) continue;
    const x = x0 + Math.sin(t * 2.2 + phase) * 26;
    ctx.save(); ctx.translate(x, y); ctx.rotate(spin + t * (2 + (i % 5)));
    ctx.fillStyle = cols[i % cols.length];
    ctx.fillRect(-size / 2, -size / 4, size, size / 2);
    ctx.restore();
  }
}

/* ============================================================
   The racers — giant toy animals in glossy karts, drawn in
   three-quarter view so every face reads at contact-sheet size.
   Unit space: kart width = w, ground line at y, centre at x.
   ============================================================ */
function drawWheel(x, y, r, hub) {
  circle(x, y, r, '#1c2733');
  circle(x, y, r * 0.82, '#2c3a4a');
  circle(x, y, r * 0.52, hub);
  circle(x, y, r * 0.3, '#f1f5fb');
  for (let i = 0; i < 5; i++) {
    const a = state.time * 14 + i * TAU / 5;
    circle(x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4, r * 0.1, '#94a3b8');
  }
  ellipse(x - r * 0.35, y - r * 0.45, r * 0.34, r * 0.18, 'rgba(255,255,255,0.4)');
}
function drawEars(r, hx, hy, hr, wiggle) {
  const fur = r.fur, dark = r.furDark;
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(wiggle);
  if (r.animal === 'fox' || r.animal === 'cat') {
    [-1, 1].forEach(function (s) {
      poly([[s * hr * 0.42, -hr * 0.62], [s * hr * 0.98, -hr * 1.55], [s * hr * 1.02, -hr * 0.3]], fur);
      poly([[s * hr * 0.58, -hr * 0.66], [s * hr * 0.9, -hr * 1.3], [s * hr * 0.92, -hr * 0.42]], '#ffb3c7');
      poly([[s * hr * 0.86, -hr * 1.28], [s * hr * 0.98, -hr * 1.55], [s * hr * 1.0, -hr * 1.05]], dark);
    });
  } else if (r.animal === 'bear' || r.animal === 'panda') {
    [-1, 1].forEach(function (s) {
      circle(s * hr * 0.78, -hr * 0.78, hr * 0.42, r.animal === 'panda' ? dark : fur);
      circle(s * hr * 0.78, -hr * 0.78, hr * 0.22, '#ffb3c7');
    });
  } else if (r.animal === 'rabbit') {
    [-1, 1].forEach(function (s) {
      ctx.save(); ctx.translate(s * hr * 0.42, -hr * 0.8); ctx.rotate(s * (0.16 + wiggle * 2));
      ellipse(0, -hr * 0.75, hr * 0.3, hr * 0.85, fur);
      ellipse(0, -hr * 0.75, hr * 0.16, hr * 0.62, '#ffb3c7');
      ctx.restore();
    });
  } else if (r.animal === 'owl') {
    [-1, 1].forEach(function (s) {
      poly([[s * hr * 0.5, -hr * 0.8], [s * hr * 1.0, -hr * 1.35], [s * hr * 0.95, -hr * 0.45]], dark);
    });
  } else if (r.animal === 'frog') {
    [-1, 1].forEach(function (s) {
      circle(s * hr * 0.52, -hr * 0.92, hr * 0.34, fur);
      circle(s * hr * 0.52, -hr * 0.98, hr * 0.24, '#ffffff');
      circle(s * hr * 0.52, -hr * 0.98, hr * 0.12, '#14213d');
      circle(s * hr * 0.47, -hr * 1.05, hr * 0.045, '#ffffff');
    });
  }
  ctx.restore();
}
function drawFace(r, hx, hy, hr, mood, look) {
  const lx = (look || 0) * hr * 0.14;
  // muzzle / cheek patch
  if (r.animal === 'penguin') {
    ellipse(hx, hy + hr * 0.08, hr * 0.78, hr * 0.86, r.cream);
  } else if (r.animal === 'owl') {
    ellipse(hx - hr * 0.38, hy - hr * 0.05, hr * 0.44, hr * 0.5, r.cream);
    ellipse(hx + hr * 0.38, hy - hr * 0.05, hr * 0.44, hr * 0.5, r.cream);
  } else if (r.animal !== 'frog') {
    ellipse(hx, hy + hr * 0.42, hr * 0.58, hr * 0.44, r.cream);
  }
  if (r.animal === 'panda') {
    ellipse(hx - hr * 0.4, hy - hr * 0.22, hr * 0.3, hr * 0.38, r.furDark);
    ellipse(hx + hr * 0.4, hy - hr * 0.22, hr * 0.3, hr * 0.38, r.furDark);
  }
  if (r.animal === 'cat') {
    ctx.strokeStyle = r.furDark; ctx.lineWidth = hr * 0.07; ctx.lineCap = 'round';
    [-0.3, 0, 0.3].forEach(function (f) {
      ctx.beginPath(); ctx.moveTo(hx + f * hr, hy - hr * 0.92);
      ctx.lineTo(hx + f * hr * 1.1, hy - hr * 0.66); ctx.stroke();
    });
  }
  // eyes: big, glossy, expressive
  const eyeY = hy - hr * (r.animal === 'frog' ? 0.34 : 0.24);
  [-1, 1].forEach(function (s) {
    const ex = hx + s * hr * 0.4;
    if (mood === 'joy') {           // happy closed arcs
      ctx.strokeStyle = '#14213d'; ctx.lineWidth = hr * 0.1; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(ex, eyeY + hr * 0.08, hr * 0.2, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    } else {
      ellipse(ex, eyeY, hr * 0.21, hr * 0.27, '#ffffff');
      circle(ex + lx, eyeY + hr * 0.03, hr * 0.145, '#14213d');
      circle(ex + lx - hr * 0.05, eyeY - hr * 0.05, hr * 0.055, '#ffffff');
      circle(ex + lx + hr * 0.06, eyeY + hr * 0.1, hr * 0.03, '#ffffff');
    }
    // determined brow on race faces
    if (mood === 'grin' || mood === 'focus') {
      ctx.strokeStyle = 'rgba(20,33,61,0.85)'; ctx.lineWidth = hr * 0.085; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - s * hr * 0.2, eyeY - hr * 0.34);
      ctx.lineTo(ex + s * hr * 0.18, eyeY - hr * 0.44);
      ctx.stroke();
    }
  });
  // rosy cheeks
  ellipse(hx - hr * 0.72, hy + hr * 0.3, hr * 0.2, hr * 0.13, 'rgba(255,120,150,0.55)');
  ellipse(hx + hr * 0.72, hy + hr * 0.3, hr * 0.2, hr * 0.13, 'rgba(255,120,150,0.55)');
  // nose / beak + mouth
  if (r.animal === 'penguin' || r.animal === 'owl') {
    poly([[hx - hr * 0.2, hy + hr * 0.16], [hx + hr * 0.2, hy + hr * 0.16], [hx, hy + hr * 0.46]], '#ff9f1a');
    poly([[hx - hr * 0.2, hy + hr * 0.16], [hx, hy + hr * 0.46], [hx, hy + hr * 0.16]], 'rgba(255,255,255,0.35)');
  } else if (r.animal === 'frog') {
    ctx.strokeStyle = '#14532d'; ctx.lineWidth = hr * 0.09; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(hx, hy + hr * 0.1, hr * 0.52, 0.25, Math.PI - 0.25); ctx.stroke();
    circle(hx - hr * 0.18, hy + hr * 0.05, hr * 0.045, '#14532d');
    circle(hx + hr * 0.18, hy + hr * 0.05, hr * 0.045, '#14532d');
  } else {
    ellipse(hx, hy + hr * 0.3, hr * 0.17, hr * 0.12, r.animal === 'bear' ? '#3f2a17' : '#e75480');
    ellipse(hx - hr * 0.05, hy + hr * 0.26, hr * 0.06, hr * 0.04, 'rgba(255,255,255,0.8)');
    // open grin with tongue + tooth
    ctx.beginPath();
    ctx.ellipse(hx, hy + hr * 0.52, hr * 0.34, hr * (mood === 'joy' ? 0.3 : 0.24), 0, 0.12, Math.PI - 0.12);
    ctx.closePath(); ctx.fillStyle = '#7f1d2d'; ctx.fill();
    ellipse(hx, hy + hr * 0.66, hr * 0.2, hr * 0.11, '#ff8fab');
    ctx.fillStyle = '#ffffff';
    rr(hx - hr * 0.16, hy + hr * 0.44, hr * 0.14, hr * 0.16, hr * 0.04); ctx.fill();
    if (r.animal === 'rabbit') { rr(hx + hr * 0.02, hy + hr * 0.44, hr * 0.14, hr * 0.2, hr * 0.04); ctx.fill(); }
  }
}
function drawRacer(x, y, w, r, opts) {
  opts = opts || {};
  const u = w / 100;                       // unit: kart is 100 wide
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((opts.lean || 0) + (opts.spin || 0));
  if (opts.flip) ctx.scale(-1, 1);
  contactShadow(0, 2 * u, 52 * u, 11 * u, 0.45);

  // boost flames behind the kart
  if (opts.boost) {
    const fl = (0.8 + Math.sin(state.time * 40) * 0.25) * (opts.boost === 2 ? 1.5 : 1);
    [-26, 26].forEach(function (fx) {
      const fxu = fx * u;
      const dir = fx < 0 ? -1 : 1;
      const tipX = fxu + dir * (36 + 32 * fl) * u, tipY = (-34 + 7 * fl) * u;
      const grad = ctx.createLinearGradient(fxu, -16 * u, tipX, tipY);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.25, 'rgba(255,217,61,0.95)');
      grad.addColorStop(0.6, 'rgba(255,122,26,0.92)');
      grad.addColorStop(1, 'rgba(255,71,87,0)');
      poly([[fxu - 12 * u, -16 * u], [fxu + 12 * u, -16 * u], [tipX, tipY]], grad);
      poly([[fxu - 6 * u, -15 * u], [fxu + 6 * u, -15 * u],
            [fxu + dir * (20 + 18 * fl) * u, (-4 + 5 * fl) * u]], 'rgba(255,255,255,0.85)');
    });
  }
  // drift smoke puffs at the rear wheels
  if (opts.drift) {
    for (let i = 0; i < 9; i++) {
      const p = (state.time * 2.4 + i / 9) % 1;
      const sx = (opts.drift > 0 ? -1 : 1) * (44 + p * 38) * u;
      circle(sx, (-2 - p * 20) * u, (8 + p * 19) * u, 'rgba(255,255,255,' + (0.75 * (1 - p)) + ')');
    }
  }
  // rear wheels (big, toy-like) then front wheels
  drawWheel(-40 * u, -17 * u, 19 * u, r.accent);
  drawWheel(40 * u, -17 * u, 19 * u, r.accent);
  // kart body: glossy shell with side pods and nose cone
  const bodyGrad = ctx.createLinearGradient(0, -58 * u, 0, -6 * u);
  bodyGrad.addColorStop(0, shade(r.kart, 46));
  bodyGrad.addColorStop(0.45, r.kart);
  bodyGrad.addColorStop(1, r.kartDark);
  ctx.fillStyle = bodyGrad;
  rr(-46 * u, -46 * u, 92 * u, 40 * u, 16 * u); ctx.fill();
  ctx.strokeStyle = 'rgba(20,33,61,0.55)'; ctx.lineWidth = 2.4 * u; ctx.stroke();
  ellipse(-20 * u, -42 * u, 26 * u, 8 * u, 'rgba(255,255,255,0.5)');
  // side pods + racing stripe
  ctx.fillStyle = r.accent;
  rr(-46 * u, -30 * u, 92 * u, 9 * u, 4.5 * u); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  rr(-46 * u, -33.5 * u, 92 * u, 3 * u, 1.5 * u); ctx.fill();
  // nose cone with number plate
  ctx.fillStyle = bodyGrad;
  ctx.beginPath(); ctx.ellipse(0, -14 * u, 27 * u, 15 * u, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(20,33,61,0.4)'; ctx.lineWidth = 2 * u; ctx.stroke();
  circle(0, -15 * u, 11.5 * u, '#ffffff');
  ctx.strokeStyle = r.kartDark; ctx.lineWidth = 2.4 * u;
  ctx.beginPath(); ctx.arc(0, -15 * u, 11.5 * u, 0, TAU); ctx.stroke();
  text(String(r.num), 0, -14.4 * u, 15 * u, r.kartDark);
  // headlights
  [-30, 30].forEach(function (hx) {
    circle(hx * u, -20 * u, 6.5 * u, '#fff7cc');
    ctx.strokeStyle = 'rgba(20,33,61,0.5)'; ctx.lineWidth = 1.8 * u;
    ctx.beginPath(); ctx.arc(hx * u, -20 * u, 6.5 * u, 0, TAU); ctx.stroke();
    circle(hx * u - 2 * u, -22 * u, 2 * u, '#ffffff');
  });
  drawWheel(-34 * u, -9 * u, 12.5 * u, r.accent);
  drawWheel(34 * u, -9 * u, 12.5 * u, r.accent);
  // seat back + spoiler
  ctx.fillStyle = shade(r.kart, -30);
  rr(-24 * u, -78 * u, 48 * u, 34 * u, 12 * u); ctx.fill();
  ctx.fillStyle = r.kartDark;
  rr(-33 * u, -88 * u, 66 * u, 9 * u, 4.5 * u); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  rr(-33 * u, -88 * u, 66 * u, 3.6 * u, 1.8 * u); ctx.fill();
  ctx.fillStyle = shade(r.kart, -46);
  rr(-30 * u, -80 * u, 8 * u, 12 * u, 3 * u); ctx.fill();
  rr(22 * u, -80 * u, 8 * u, 12 * u, 3 * u); ctx.fill();
  // exhausts
  [-26, 26].forEach(function (ex) {
    ctx.fillStyle = '#64748b'; rr((ex - 6) * u, -24 * u, 12 * u, 12 * u, 4 * u); ctx.fill();
    circle(ex * u, -14 * u, 4.6 * u, '#1c2733');
  });

  // driver body (racing suit) + scarf streaming in the wind
  const suit = vgrad(0, -86 * u, 44 * u, shade(r.kart, 30), r.kartDark);
  ctx.fillStyle = suit;
  rr(-21 * u, -84 * u, 42 * u, 42 * u, 16 * u); ctx.fill();
  ctx.fillStyle = r.cream;
  rr(-11 * u, -80 * u, 22 * u, 30 * u, 10 * u); ctx.fill();
  ctx.fillStyle = r.accent;
  rr(-21 * u, -60 * u, 42 * u, 7 * u, 3.5 * u); ctx.fill();
  const scarfWave = Math.sin(state.time * 7 + r.num * 2) * 3.4 * u;
  ctx.fillStyle = r.accent;
  ctx.beginPath();
  ctx.moveTo(-13 * u, -79 * u);
  ctx.quadraticCurveTo(-34 * u, (-85 + scarfWave / u) * u, -46 * u, (-72 + scarfWave / u) * u);
  ctx.quadraticCurveTo(-32 * u, (-68 + scarfWave / u) * u, -15 * u, -67 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.moveTo(-13 * u, -79 * u);
  ctx.quadraticCurveTo(-34 * u, (-85 + scarfWave / u) * u, -46 * u, (-72 + scarfWave / u) * u);
  ctx.quadraticCurveTo(-31 * u, (-76 + scarfWave / u) * u, -14 * u, -73 * u);
  ctx.closePath(); ctx.fill();

  // arms to the steering wheel (or one waving / holding trophy)
  const paw = r.animal === 'panda' ? r.furDark : r.fur;
  ctx.strokeStyle = shade(r.kart, -12); ctx.lineWidth = 11 * u; ctx.lineCap = 'round';
  if (opts.wave) {
    const wv = Math.sin(state.time * 6) * 8 * u;
    ctx.beginPath(); ctx.moveTo(16 * u, -74 * u);
    ctx.quadraticCurveTo(38 * u, -96 * u, (44 * u + wv), -122 * u); ctx.stroke();
    circle(44 * u + wv, -124 * u, 8.5 * u, paw);
    ctx.beginPath(); ctx.moveTo(-16 * u, -74 * u);
    ctx.quadraticCurveTo(-30 * u, -58 * u, -15 * u, -50 * u); ctx.stroke();
    circle(-14 * u, -49 * u, 8 * u, paw);
  } else if (opts.trophy) {
    ctx.beginPath(); ctx.moveTo(-16 * u, -74 * u);
    ctx.quadraticCurveTo(-36 * u, -98 * u, -30 * u, -124 * u); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(16 * u, -74 * u);
    ctx.quadraticCurveTo(36 * u, -98 * u, 30 * u, -124 * u); ctx.stroke();
    circle(-30 * u, -125 * u, 8 * u, paw);
    circle(30 * u, -125 * u, 8 * u, paw);
  } else {
    ctx.beginPath(); ctx.moveTo(-17 * u, -72 * u);
    ctx.quadraticCurveTo(-32 * u, -56 * u, -15 * u, -49 * u); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(17 * u, -72 * u);
    ctx.quadraticCurveTo(32 * u, -56 * u, 15 * u, -49 * u); ctx.stroke();
    // steering wheel
    ctx.strokeStyle = '#1c2733'; ctx.lineWidth = 5.5 * u;
    ctx.beginPath(); ctx.ellipse(0, -50 * u, 17 * u, 12.5 * u, 0, 0, TAU); ctx.stroke();
    ctx.lineWidth = 4 * u;
    ctx.beginPath(); ctx.moveTo(-16 * u, -50 * u); ctx.lineTo(16 * u, -50 * u); ctx.stroke();
    circle(0, -50 * u, 5 * u, r.accent);
    circle(-15 * u, -49 * u, 8 * u, paw);
    circle(15 * u, -49 * u, 8 * u, paw);
  }

  // the giant head — the whole point of the diorama look
  const hr = 27 * u;
  const hx = (opts.look || 0) * 4 * u;
  const hy = -108 * u + Math.sin(state.time * 8 + r.num * 3) * 1.4 * u;
  drawEars(r, hx, hy, hr, Math.sin(state.time * 5 + r.num) * 0.04);
  const headGrad = ctx.createRadialGradient(hx - hr * 0.4, hy - hr * 0.5, hr * 0.2, hx, hy, hr * 1.25);
  headGrad.addColorStop(0, shade(r.fur, 42));
  headGrad.addColorStop(0.55, r.fur);
  headGrad.addColorStop(1, shade(r.fur, -34));
  circle(hx, hy, hr, headGrad);
  // rim light on the lit side, soft shade opposite
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 3.4 * u; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(hx, hy, hr * 0.94, Math.PI * 0.95, Math.PI * 1.55); ctx.stroke();
  ctx.strokeStyle = 'rgba(20,33,61,0.28)'; ctx.lineWidth = 3 * u;
  ctx.beginPath(); ctx.arc(hx, hy, hr * 0.96, Math.PI * 0.05, Math.PI * 0.55); ctx.stroke();
  // racing goggles pushed up on the forehead
  ctx.save(); ctx.translate(hx, hy - hr * 0.78); ctx.rotate(-0.05);
  ctx.fillStyle = r.kartDark; rr(-hr * 0.92, -hr * 0.2, hr * 1.84, hr * 0.34, hr * 0.17); ctx.fill();
  [-0.42, 0.42].forEach(function (f) {
    ellipse(f * hr, -hr * 0.02, hr * 0.34, hr * 0.26, '#bfe9ff');
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = hr * 0.07;
    ctx.beginPath(); ctx.ellipse(f * hr, -hr * 0.02, hr * 0.34, hr * 0.26, 0, 0, TAU); ctx.stroke();
    ellipse(f * hr - hr * 0.1, -hr * 0.12, hr * 0.13, hr * 0.07, 'rgba(255,255,255,0.9)');
  });
  ctx.restore();
  drawFace(r, hx, hy, hr, opts.mood || 'grin', opts.look || 0);

  // star power: rainbow aura + orbiting sparkles
  if (opts.star) {
    const aura = ctx.createRadialGradient(0, -62 * u, 8 * u, 0, -62 * u, 78 * u);
    aura.addColorStop(0, 'rgba(255,217,61,0.2)');
    aura.addColorStop(0.7, 'rgba(255,107,157,0.12)');
    aura.addColorStop(1, 'rgba(139,92,246,0)');
    circle(0, -62 * u, 78 * u, aura);
    for (let i = 0; i < 8; i++) {
      const a = state.time * 4.4 + i * TAU / 8;
      sparkle(Math.cos(a) * 58 * u, -66 * u + Math.sin(a) * 52 * u, 7 * u,
              ['#ffd93d', '#ff6b9d', '#12c2b8', '#8b5cf6'][i % 4], a);
    }
  }
  // shield bubble
  if (opts.shield) {
    ctx.beginPath(); ctx.ellipse(0, -58 * u, 62 * u, 66 * u, 0, 0, TAU);
    ctx.fillStyle = 'rgba(96,200,255,0.16)'; ctx.fill();
    ctx.strokeStyle = 'rgba(160,225,255,0.85)'; ctx.lineWidth = 3 * u; ctx.stroke();
    ellipse(-30 * u, -102 * u, 18 * u, 9 * u, 'rgba(255,255,255,0.55)');
  }
  ctx.restore();
}
function drawTrophy(x, y, s, t) {
  const bob = Math.sin(t * 2.6) * 4;
  const glow = ctx.createRadialGradient(x, y + bob, 4, x, y + bob, 2.1 * s);
  glow.addColorStop(0, 'rgba(255,217,61,0.8)');
  glow.addColorStop(1, 'rgba(255,217,61,0)');
  circle(x, y + bob, 2.1 * s, glow);
  ctx.save(); ctx.translate(x, y + bob);
  const gold = ctx.createLinearGradient(-s, -s, s, s);
  gold.addColorStop(0, '#ffe98a'); gold.addColorStop(0.5, '#ffc93c'); gold.addColorStop(1, '#e08a00');
  // handles
  ctx.strokeStyle = '#e8a10c'; ctx.lineWidth = 0.16 * s;
  ctx.beginPath(); ctx.arc(-0.72 * s, -0.42 * s, 0.4 * s, Math.PI * 0.5, Math.PI * 1.55); ctx.stroke();
  ctx.beginPath(); ctx.arc(0.72 * s, -0.42 * s, 0.4 * s, -Math.PI * 0.55, Math.PI * 0.5); ctx.stroke();
  // cup
  ctx.beginPath();
  ctx.moveTo(-0.72 * s, -0.95 * s); ctx.lineTo(0.72 * s, -0.95 * s);
  ctx.quadraticCurveTo(0.68 * s, 0.05 * s, 0.2 * s, 0.28 * s);
  ctx.lineTo(-0.2 * s, 0.28 * s);
  ctx.quadraticCurveTo(-0.68 * s, 0.05 * s, -0.72 * s, -0.95 * s);
  ctx.closePath(); ctx.fillStyle = gold; ctx.fill();
  ctx.strokeStyle = '#9a6200'; ctx.lineWidth = 0.045 * s; ctx.stroke();
  ellipse(-0.34 * s, -0.55 * s, 0.16 * s, 0.34 * s, 'rgba(255,255,255,0.65)');
  sparkle(0, -0.48 * s, 0.3 * s, '#fff7cc', t * 1.4);
  // stem + base
  ctx.fillStyle = gold; rr(-0.14 * s, 0.28 * s, 0.28 * s, 0.34 * s, 0.05 * s); ctx.fill();
  ctx.fillStyle = '#8a5a33'; rr(-0.52 * s, 0.62 * s, 1.04 * s, 0.3 * s, 0.07 * s); ctx.fill();
  ctx.fillStyle = '#ffd93d'; rr(-0.52 * s, 0.62 * s, 1.04 * s, 0.1 * s, 0.05 * s); ctx.fill();
  ctx.restore();
  for (let i = 0; i < 6; i++) {
    const a = t * 3 + i * TAU / 6;
    sparkle(x + Math.cos(a) * 1.25 * s, y + bob + Math.sin(a) * 1.05 * s, 0.17 * s, '#fff3b0', a);
  }
}

/* ============================================================
   HUD — big, high-contrast, readable at thumbnail size.
   Leaderboard always agrees with the racers you can see.
   ============================================================ */
function standings() {
  const rows = [{ i: PLAYER, dist: state.distance }];
  ai.forEach(function (a) { rows.push({ i: a.i, dist: a.dist }); });
  rows.sort(function (p, q) { return q.dist - p.dist; });
  return rows;
}
function ordinal(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
}
function panel(x, y, w, h, r) {
  ctx.fillStyle = PAL.panel; rr(x, y, w, h, r || 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  rr(x + 4, y + 4, w - 8, h * 0.42, (r || 18) * 0.8); ctx.fill();
}
function drawItemIcon(kind, x, y, s) {
  if (kind === 'turbo') {
    poly([[x, y - s], [x + s * 0.42, y + s * 0.1], [x + s * 0.16, y + s * 0.1],
          [x + s * 0.16, y + s * 0.85], [x - s * 0.16, y + s * 0.85], [x - s * 0.16, y + s * 0.1],
          [x - s * 0.42, y + s * 0.1]], '#ff7a1a');
    poly([[x, y - s], [x + s * 0.2, y - s * 0.1], [x - s * 0.2, y - s * 0.1]], '#ffd93d');
    circle(x, y + s * 0.34, s * 0.17, '#bfe9ff');
  } else if (kind === 'shield') {
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x + s * 0.85, y - s * 0.72, x + s * 0.8, y - s * 0.1);
    ctx.quadraticCurveTo(x + s * 0.75, y + s * 0.62, x, y + s);
    ctx.quadraticCurveTo(x - s * 0.75, y + s * 0.62, x - s * 0.8, y - s * 0.1);
    ctx.quadraticCurveTo(x - s * 0.85, y - s * 0.72, x, y - s);
    ctx.closePath();
    ctx.fillStyle = vgrad(0, y - s, 2 * s, '#7dd3fc', '#2563eb'); ctx.fill();
    ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = s * 0.12; ctx.stroke();
    sparkle(x, y - s * 0.05, s * 0.42, '#ffffff', 0.3);
  } else if (kind === 'banana') {
    drawBanana(x, y + s * 0.25, s * 1.5);
  } else if (kind === 'star') {
    sparkle(x, y, s * 1.05, '#ffd93d', 0.32);
    sparkle(x, y, s * 0.62, '#fff3b0', 0.32);
    circle(x - s * 0.2, y - s * 0.08, s * 0.09, '#14213d');
    circle(x + s * 0.2, y - s * 0.08, s * 0.09, '#14213d');
    ctx.strokeStyle = '#b45309'; ctx.lineWidth = s * 0.09; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y + s * 0.08, s * 0.26, 0.3, Math.PI - 0.3); ctx.stroke();
  }
}
let minimapPts = null;
function buildMinimap() {
  minimapPts = [];
  let heading = -Math.PI / 2, px = 0, py = 0;
  let curveSum = 0;
  segments.forEach(function (seg) { curveSum += seg.curve; });
  const headingScale = curveSum !== 0 ? (Math.PI * 2) / curveSum : 0.0038;
  segments.forEach(function (seg) {
    heading += seg.curve * headingScale;
    px += Math.cos(heading) * 6; py += Math.sin(heading) * 6;
    minimapPts.push([px, py]);
  });
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  minimapPts.forEach(function (p) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  });
  const sc = Math.min(150 / (maxX - minX), 104 / (maxY - minY));
  minimapPts = minimapPts.map(function (p) {
    return [24 + (p[0] - minX) * sc + (150 - (maxX - minX) * sc) / 2,
            556 + (p[1] - minY) * sc + (104 - (maxY - minY) * sc) / 2];
  });
}
function drawMinimap() {
  if (!minimapPts) buildMinimap();
  panel(14, 544, 178, 128, 18);
  ctx.beginPath();
  minimapPts.forEach(function (p, i) { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#5d6f96'; ctx.lineWidth = 4; ctx.stroke();
  function dot(dist, color, r) {
    const f = ((dist % trackLength) + trackLength) % trackLength / trackLength;
    const p = minimapPts[Math.floor(f * minimapPts.length) % minimapPts.length];
    circle(p[0], p[1], r, color);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.stroke();
  }
  ai.forEach(function (a) { dot(a.dist, RACERS[a.i].kart, 4.5); });
  dot(state.distance, '#ffd93d', 7);
}
function drawHUD(opts) {
  opts = opts || {};
  const rows = standings();
  const myRank = rows.findIndex(function (r) { return r.i === PLAYER; }) + 1;
  state.rank = myRank;
  // position + lap, top left, huge
  panel(16, 14, 252, 104, 20);
  text(ordinal(myRank), 92, 58, 62, myRank === 1 ? '#ffd93d' : '#ffffff');
  text('LAP', 196, 38, 24, '#9fd8ff');
  text(state.lap + '/' + TOTAL_LAPS, 196, 76, 44, '#ffffff');
  // leaderboard, top right — same order as the track
  const lbW = 218, lbX = W - lbW - 16, rowH = 31;
  panel(lbX, 14, lbW, 40 + rows.length * rowH, 18);
  text('LEADERBOARD', lbX + lbW / 2, 36, 21, '#ffd93d');
  rows.forEach(function (row, idx) {
    const y = 66 + idx * rowH;
    const r = RACERS[row.i];
    if (row.i === PLAYER) {
      ctx.fillStyle = 'rgba(255,217,61,0.92)';
      rr(lbX + 8, y - 14, lbW - 16, 28, 9); ctx.fill();
    }
    circle(lbX + 30, y, 10, r.kart);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(lbX + 30, y, 10, 0, TAU); ctx.stroke();
    text(String(idx + 1), lbX + 52, y + 1, 20, row.i === PLAYER ? '#17304f' : '#9fd8ff', 'left');
    text(r.name + (row.i === PLAYER ? ' (YOU)' : ''), lbX + 74, y + 1, 20,
         row.i === PLAYER ? '#17304f' : '#ffffff', 'left');
  });
  // speed + item slot, bottom right
  const kmh = Math.round(state.speed / MAX_SPEED * 178);
  panel(W - 252, H - 118, 236, 102, 20);
  text(String(kmh), W - 178, H - 76, 54, '#ffffff');
  text('km/h', W - 108, H - 58, 22, '#9fd8ff');
  if (state.boost > 0 || state.star > 0) {
    text(state.star > 0 ? 'STAR POWER!' : 'TURBO!', W - 134, H - 108, 24, '#ffd93d');
  }
  const slotX = W - 330, slotY = H - 118;
  ctx.fillStyle = state.item ? 'rgba(255,176,32,0.95)' : PAL.panel;
  rr(slotX, slotY, 66, 66, 16); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
  if (state.itemTimer > 0) {
    const kinds = ['turbo', 'shield', 'banana', 'star'];
    drawItemIcon(kinds[Math.floor(state.time * 14) % 4], slotX + 33, slotY + 33, 21);
  } else if (state.item) {
    drawItemIcon(state.item, slotX + 33, slotY + 33, 21);
  } else {
    text('?', slotX + 33, slotY + 34, 36, 'rgba(255,255,255,0.55)');
  }
  text('ITEM [X]', slotX + 33, slotY + 84, 17, '#ffffff');
  drawMinimap();
  if (state.flash && state.flashT > 0) {
    const scale = 1 + Math.max(0, state.flashT - 1.6) * 0.8;
    text(state.flash, W / 2, 168, 64 * scale, '#ffd93d');
  }
  if (opts.driftBar && state.driftCharge > 0.05) {
    panel(W / 2 - 150, H - 64, 300, 40, 14);
    ctx.fillStyle = state.driftCharge >= 1 ? '#ffd93d' : '#12c2b8';
    rr(W / 2 - 140, H - 54, 280 * clamp(state.driftCharge, 0, 1), 20, 10); ctx.fill();
    text(state.driftCharge >= 1 ? 'DRIFT BOOST READY!' : 'DRIFTING…', W / 2, H - 43, 20, '#17304f');
  }
}
function tiltShiftVignette() {
  // diorama feel: soft darkened corners + a whisper of top blur band
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  g.addColorStop(0, 'rgba(10,30,60,0)');
  g.addColorStop(1, 'rgba(10,30,60,0.2)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const top = ctx.createLinearGradient(0, 0, 0, 54);
  top.addColorStop(0, 'rgba(255,255,255,0.20)'); top.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, 54);
}
function speedLines(intensity) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 * intensity) + ')';
  ctx.lineCap = 'round';
  const r = mulberry32(4242 + Math.floor(state.time * 18));
  for (let i = 0; i < 34; i++) {
    const side = i % 2 ? 1 : -1;
    const y = r() * H;
    const len = 60 + r() * 190 * intensity;
    const x0 = side > 0 ? W - r() * 60 : r() * 60;
    ctx.lineWidth = 2 + r() * 4;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 - side * len, y + (r() - 0.5) * 26); ctx.stroke();
  }
  ctx.restore();
}

/* ============================================================
   Scenes — cover grid, mid-race, drift-boost mech, podium.
   Each shot has its own backdrop and composition on purpose.
   ============================================================ */
function drawCoverScene() {
  drawSky(state.time, 352);
  const savedAi = ai; ai = [];
  state.position = SEG_LEN * 1.2;
  state.playerX = 0;
  renderTrack(CAM_H * 0.82);
  ai = savedAi;
  drawGantry(W / 2, 512, 1060, 1, 'TURBO DIORAMA KART GP');
  // starting grid: two columns, four rows, player giant in front
  const grid = [
    { i: 3, x: 838, y: 478, w: 178 }, { i: 4, x: 442, y: 478, w: 178 },
    { i: 5, x: 896, y: 546, w: 228 }, { i: 6, x: 384, y: 546, w: 228 },
    { i: 2, x: 952, y: 634, w: 292 }, { i: 7, x: 328, y: 634, w: 292 },
    { i: 1, x: 1018, y: 744, w: 392 }, { i: 0, x: 262, y: 750, w: 412 }
  ];
  grid.forEach(function (g) {
    drawRacer(g.x, g.y, g.w, RACERS[g.i], {
      look: g.i === 0 ? -0.4 : 0.4,
      mood: g.i === 0 ? 'joy' : 'grin',
      wave: g.i === 0,
      lean: (g.x < W / 2 ? 1 : -1) * 0.02
    });
  });
  drawConfetti(state.time, 46, true);
  // race-format badge in the clear centre of the track
  panel(W / 2 - 296, 556, 592, 52, 26);
  text('8 ANIMAL RACERS  •  3 LAPS  •  ITEMS  •  DRIFT BOOST', W / 2, 583, 25, '#ffffff');
  tiltShiftVignette();
}
function setupShotDistances(playerDist, offsets) {
  state.distance = playerDist;
  ai = RACERS.slice(1).map(function (r, k) {
    return { i: k + 1, dist: playerDist + (offsets[k + 1] || -4000 - k * 900),
             x: 0, speed: MAX_SPEED * 0.86, base: MAX_SPEED * 0.86,
             wobble: k * 1.7, itemCd: 99, finished: 0, spinT: 0 };
  });
}
function drawPlayScene() {
  drawSky(state.time, 352);
  state.position = SEG_LEN * 152;
  state.playerX = -0.18;
  state.speed = MAX_SPEED * 0.82;
  state.lap = 2;
  setupShotDistances(trackLength + SEG_LEN * 152,
    { 1: 5200, 2: 3400, 3: -2600, 4: -4300, 5: -6100, 6: -7900, 7: -9700 });
  ai[0].x = 0.52; ai[1].x = 0.02;   // MISO + BRUNO visible ahead = 3rd
  renderTrack(CAM_H);
  // giant glowing item box about to be collected, right foreground
  drawItemBox(1032, 452, 92, state.time);
  drawItemBox(196, 448, 42, state.time + 1.3);
  // player kart giant in the foreground, face to camera
  drawRacer(430, 756, 486, RACERS[0], { look: -0.5, mood: 'grin', lean: -0.045 });
  state.item = null; state.boost = 0; state.star = 0; state.driftCharge = 0;
  drawHUD();
  text('GRAB THE ? BOX!', 1032, 322, 34, '#ffd93d');
  tiltShiftVignette();
}
function drawMechScene() {
  drawSky(state.time, 352);
  state.position = SEG_LEN * 238;
  state.playerX = 0.22;
  state.speed = MAX_SPEED * 1.12;
  state.lap = 3;
  setupShotDistances(trackLength * 2 + SEG_LEN * 238,
    { 1: -1900, 2: -3600, 3: -5400, 4: -7200, 5: -9000, 6: -10800, 7: -12600 });
  renderTrack(CAM_H * 0.94);
  // closest chaser lunging in from the right rear
  drawRacer(1064, 700, 330, RACERS[1], { look: 0.6, mood: 'focus', lean: 0.09, boost: 1 });
  drawBanana(796, 632, 54);
  // player: full drift, boost flames, star power — final lap, leading
  drawRacer(428, 714, 462, RACERS[0], {
    look: -0.55, mood: 'joy', lean: -0.13, drift: 1, boost: 2, star: true
  });
  state.item = 'star'; state.boost = 1; state.star = 4; state.driftCharge = 1;
  speedLines(1);
  drawHUD({ driftBar: true });
  panel(W / 2 - 218, 16, 436, 54, 27);
  text('FINAL LAP — DRIFT BOOST!', W / 2, 44, 30, '#ffd93d');
  tiltShiftVignette();
}
function drawVictoryScene() {
  drawSky(state.time, 380);
  // miniature park backdrop: lawn, castle, grandstands, trees
  ctx.fillStyle = vgrad(0, 380, H - 380, '#63e295', '#40c477');
  ctx.fillRect(0, 380, W, H - 380);
  const r = mulberry32(777);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let i = 0; i < 160; i++) ctx.fillRect(r() * W, 392 + r() * (H - 400), 7, 3);
  ctx.save(); ctx.translate(128, 458); drawCastle(42); ctx.restore();
  ctx.save(); ctx.translate(812, 512); drawGrandstand(38, 0.31); ctx.restore();
  ctx.save(); ctx.translate(300, 492); drawTree(52, 0.7); ctx.restore();
  ctx.save(); ctx.translate(838, 486); drawBalloons(38, 0.2); ctx.restore();
  // checkered plaza under the podium
  for (let row = 0; row < 3; row++) {
    for (let c = 0; c < 12; c++) {
      ctx.fillStyle = (row + c) % 2 ? '#14213d' : '#ffffff';
      const y = 648 + row * 24, inset = row * 26;
      ctx.fillRect(120 + inset + c * 56, y, 56, 24);
    }
  }
  // podium steps 2 - 1 - 3
  const steps = [
    { x: 238, top: 520, h: 132, n: '2', c1: '#e8eef7', c2: '#aebad2' },
    { x: 418, top: 452, h: 200, n: '1', c1: '#ffe98a', c2: '#f5b301' },
    { x: 598, top: 552, h: 100, n: '3', c1: '#ffd9b3', c2: '#d98a4b' }
  ];
  steps.forEach(function (s) {
    contactShadow(s.x + 88, 656, 104, 16, 0.4);
    ctx.fillStyle = vgrad(0, s.top, s.h, s.c1, s.c2);
    rr(s.x, s.top, 176, s.h, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(20,33,61,0.45)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    rr(s.x, s.top, 176, 20, 10); ctx.fill();
    text(s.n, s.x + 88, s.top + s.h * 0.58, 76, '#17304f');
  });
  const rows = state.results || [
    { i: 0, time: 96.42 }, { i: 1, time: 98.17 }, { i: 2, time: 99.03 },
    { i: 3, time: 101.55 }, { i: 4, time: 103.21 }, { i: 5, time: 105.88 },
    { i: 6, time: 108.34 }, { i: 7, time: 111.02 }
  ];
  // medallists standing in their karts on the steps
  drawRacer(326, 522, 252, RACERS[rows[1].i], { mood: 'joy', wave: true, look: -0.3 });
  drawRacer(686, 554, 236, RACERS[rows[2].i], { mood: 'grin', look: 0.4 });
  drawRacer(506, 462, 284, RACERS[rows[0].i], { mood: 'joy', trophy: true, look: 0 });
  drawTrophy(506, 94, 40, state.time);
  // clean results panel, no overlapping text
  const px = 856, pw = 396;
  panel(px, 128, pw, 448, 22);
  text('RESULTS', px + pw / 2, 166, 38, '#ffd93d');
  rows.forEach(function (row, idx) {
    const y = 216 + idx * 44;
    const rcr = RACERS[row.i];
    if (idx === 0) {
      ctx.fillStyle = 'rgba(255,217,61,0.92)';
      rr(px + 14, y - 19, pw - 28, 38, 11); ctx.fill();
    }
    text(String(idx + 1), px + 42, y, 27, idx === 0 ? '#17304f' : '#9fd8ff');
    circle(px + 84, y, 13, rcr.kart);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(px + 84, y, 13, 0, TAU); ctx.stroke();
    text(rcr.name + (row.i === PLAYER ? ' (YOU)' : ''), px + 108, y, 23,
         idx === 0 ? '#17304f' : '#ffffff', 'left');
    text(fmtTime(row.time), px + pw - 22, y, 22, idx === 0 ? '#17304f' : '#cfe8f7', 'right');
  });
  text('YOU WIN!', 308, 60, 62, '#ffd93d');
  drawConfetti(state.time, 90, false);
  tiltShiftVignette();
}

/* ============================================================
   Race simulation — steering, drift charge, items, rival AI
   with gentle rubber-banding, laps, rank and the finish.
   ============================================================ */
const ITEM_KINDS = ['turbo', 'shield', 'banana', 'star'];
function flash(msg) { state.flash = msg; state.flashT = 2.0; }
function useItem() {
  if (!state.item || state.itemTimer > 0) return;
  const kind = state.item;
  state.item = null;
  if (kind === 'turbo') { state.boost = Math.max(state.boost, 2.2); flash('TURBO!'); beep(880, 0.25, 'sawtooth', 0.05); }
  if (kind === 'shield') { state.shield = 9; flash('SHIELD UP!'); beep(660, 0.2, 'sine', 0.07); }
  if (kind === 'star') { state.star = 6.5; flash('STAR POWER!'); jingle([784, 988, 1175, 1568]); }
  if (kind === 'banana') {
    const seg = findSegment(state.position - SEG_LEN * 3);
    seg.items.push({ kind: 'banana', offset: state.playerX, taken: 0, bob: 0 });
    flash('BANANA DROPPED!'); beep(520, 0.15, 'triangle', 0.07);
  }
}
function update(dt) {
  state.time += dt;
  if (state.flashT > 0) state.flashT -= dt;
  const playerSegment = findSegment(state.position + PLAYER_Z);
  const speedPct = state.speed / MAX_SPEED;
  const dx = dt * 2.1 * speedPct;
  const startPosition = state.position;

  if (state.mode === 'countdown') {
    const before = Math.ceil(state.countdown);
    state.countdown -= dt;
    const now = Math.ceil(state.countdown);
    if (now !== before && now >= 1) beep(440, 0.14, 'square', 0.08);
    if (state.countdown <= 0) {
      state.mode = 'race';
      flash('GO! GO! GO!');
      beep(880, 0.4, 'square', 0.09);
    }
    updateAi(dt, 0);
    return;
  }
  if (state.mode !== 'race') { updateAi(dt, 0.25); return; }

  state.raceTime += dt;
  const left = keys.ArrowLeft || keys.KeyA;
  const right = keys.ArrowRight || keys.KeyD;
  const up = keys.ArrowUp || keys.KeyW;
  const down = keys.ArrowDown || keys.KeyS;
  const driftKey = keys.ShiftLeft || keys.ShiftRight;

  state.steerVis = lerp(state.steerVis, (left ? -1 : 0) + (right ? 1 : 0), dt * 10);
  if (state.spin > 0) {
    state.spin -= dt;
    state.speed = Math.max(state.speed - MAX_SPEED * 1.6 * dt, MAX_SPEED * 0.12);
  } else {
    if (left) state.playerX -= dx;
    if (right) state.playerX += dx;
  }
  state.playerX -= dx * speedPct * playerSegment.curve * CENTRIFUGAL;

  // drifting: hold SHIFT while steering at speed, release for boost
  const drifting = driftKey && (left || right) && speedPct > 0.42 && state.spin <= 0;
  if (drifting) {
    state.drift = left ? -1 : 1;
    state.driftCharge = Math.min(state.driftCharge + dt * 0.85, 1.4);
    state.playerX += (left ? -1 : 1) * dt * 0.55;
  } else {
    if (state.drift !== 0 && state.driftCharge >= 0.55) {
      state.boost = Math.max(state.boost, 0.9 + state.driftCharge * 0.9);
      flash('DRIFT BOOST!');
      beep(990, 0.22, 'sawtooth', 0.05);
    }
    state.drift = 0;
    state.driftCharge = Math.max(0, state.driftCharge - dt * 2.2);
  }

  const offRoad = Math.abs(state.playerX) > 1;
  let topSpeed = MAX_SPEED * (state.star > 0 ? 1.14 : 1);
  if (state.boost > 0) { topSpeed = MAX_SPEED * 1.3; state.boost -= dt; }
  if (state.shield > 0) state.shield -= dt;
  if (state.star > 0) state.star -= dt;
  if (up) state.speed += MAX_SPEED * 0.52 * dt;
  else if (down) state.speed -= MAX_SPEED * 1.15 * dt;
  else state.speed -= MAX_SPEED * 0.16 * dt;
  if (offRoad && state.speed > MAX_SPEED * 0.34) state.speed -= MAX_SPEED * 0.85 * dt;
  state.speed = clamp(state.speed, 0, topSpeed);
  state.playerX = clamp(state.playerX, -2.4, 2.4);

  state.position = increase(state.position, dt * state.speed, trackLength);
  state.distance += dt * state.speed;
  state.skyOffset += playerSegment.curve * speedPct * dt * 0.6;
  state.hillOffset += playerSegment.curve * speedPct * dt;

  // lap + finish bookkeeping
  const newLap = Math.min(Math.floor(state.distance / trackLength) + 1, TOTAL_LAPS);
  if (newLap !== state.lap) {
    state.lap = newLap;
    flash(newLap === TOTAL_LAPS ? 'FINAL LAP!' : 'LAP ' + newLap + '!');
    jingle([659, 880]);
  }
  if (state.distance >= trackLength * TOTAL_LAPS) { finishRace(); return; }

  // item roulette resolves
  if (state.itemTimer > 0) {
    state.itemTimer -= dt;
    if (state.itemTimer <= 0) {
      state.item = ITEM_KINDS[Math.floor(Math.random() * 4)];
      flash(state.item.toUpperCase() + '!');
      beep(1175, 0.16, 'triangle', 0.08);
    }
  }
  // pickups + banana hazards on the player's segment
  playerSegment.items.forEach(function (it) {
    if (it.taken > 0) return;
    if (Math.abs(it.offset - state.playerX) > 0.34) return;
    if (it.kind === 'box' && !state.item && state.itemTimer <= 0) {
      it.taken = 14;
      state.itemTimer = 0.85;
      beep(1047, 0.14, 'triangle', 0.08);
    } else if (it.kind === 'banana') {
      it.taken = 9999;
      if (state.shield > 0) { state.shield = 0; flash('SHIELD BLOCKED IT!'); }
      else if (state.star <= 0 && state.spin <= 0) {
        state.spin = 1.15; flash('BANANA SPIN!'); beep(220, 0.35, 'sawtooth', 0.07);
      }
    }
  });
  segments.forEach(function (s) {
    s.items.forEach(function (it) { if (it.taken > 0 && it.taken < 9000) it.taken -= dt; });
  });
  updateAi(dt, 1);
  if (startPosition > state.position) { /* wrapped past the line */ }
}
function updateAi(dt, throttle) {
  ai.forEach(function (a) {
    if (a.spinT > 0) a.spinT -= dt;
    const gap = a.dist - state.distance;
    let target = a.base * throttle;
    if (state.mode === 'race') {
      if (gap < -9000) target *= 1.07;        // rubber-band: catch up
      if (gap > 9000) target *= 0.94;         // ...or ease off ahead
    }
    if (a.spinT > 0) target *= 0.25;
    a.speed = lerp(a.speed, target, dt * (state.mode === 'countdown' ? 2.4 : 0.55));
    a.dist += a.speed * dt;
    a.x = Math.sin(state.time * 0.55 + a.wobble) * 0.58;
    // rivals drop the odd banana for you to dodge
    if (state.mode === 'race' && throttle > 0) {
      a.itemCd -= dt;
      if (a.itemCd <= 0) {
        a.itemCd = 14 + Math.random() * 18;
        if (gap > 2500 && gap < 15000) {
          const seg = findSegment(a.dist % trackLength);
          seg.items.push({ kind: 'banana', offset: a.x, taken: 0, bob: 0 });
        }
      }
    }
    // star power barges rivals aside
    if (state.star > 0 && Math.abs(gap) < 700 && Math.abs(a.x - state.playerX) < 0.5 && a.spinT <= 0) {
      a.spinT = 1.4;
      flash(RACERS[a.i].name + ' SPUN OUT!');
    }
  });
}
function finishRace() {
  state.mode = 'finished';
  const rows = standings().map(function (row, idx) {
    const gapSec = Math.max(0, (state.distance - row.dist)) / (MAX_SPEED * 0.85);
    return { i: row.i, time: state.raceTime + gapSec + idx * 0.37 };
  });
  // keep the player's real time on their own row
  rows.forEach(function (r) { if (r.i === PLAYER) r.time = state.raceTime; });
  rows.sort(function (p, q) { return p.time - q.time; });
  state.results = rows;
  const myRank = rows.findIndex(function (r) { return r.i === PLAYER; }) + 1;
  if (myRank === 1) jingle([784, 988, 1175, 1568, 1568]);
  else jingle([659, 784, 988]);
}

/* ============================================================
   Frame composition + boot. Shot mode freezes time so review
   stills are deterministic for a given seed.
   ============================================================ */
function render() {
  ctx.clearRect(0, 0, W, H);
  if (state.mode === 'finished' || SHOT === 'victory') { drawVictoryScene(); return; }
  if (SHOT === 'cover') { drawCoverScene(); return; }
  if (SHOT === 'play') { drawPlayScene(); return; }
  if (SHOT === 'mech') { drawMechScene(); return; }
  if (state.mode === 'title') {
    drawCoverScene();
    if (Math.floor(state.time * 1.6) % 2 === 0) {
      panel(W / 2 - 270, H - 76, 540, 56, 28);
      text('PRESS ENTER OR TAP TO RACE', W / 2, H - 47, 30, '#ffd93d');
    }
    text('ARROWS/WASD DRIVE • SHIFT DRIFT • X ITEM • M MUTE', W / 2, H - 104, 20, '#ffffff');
    return;
  }
  // live race / countdown
  drawSky(state.time, 352);
  renderTrack(CAM_H);
  const bounce = Math.abs(Math.sin(state.time * 16)) * clamp(state.speed / MAX_SPEED, 0, 1) * 7;
  drawRacer(W / 2 + state.steerVis * 46, H + 66 - bounce, 500, RACERS[0], {
    look: state.steerVis * 0.7,
    mood: state.spin > 0 ? 'focus' : 'grin',
    lean: state.steerVis * 0.07 + state.drift * 0.1,
    drift: state.drift,
    boost: state.boost > 0 ? 2 : (state.star > 0 ? 1 : 0),
    star: state.star > 0,
    shield: state.shield > 0,
    spin: state.spin > 0 ? Math.sin(state.time * 20) * 0.45 : 0
  });
  if (state.boost > 0 || state.star > 0) speedLines(0.85);
  drawHUD({ driftBar: true });
  if (state.mode === 'countdown') {
    const n = Math.ceil(state.countdown);
    drawGantry(W / 2, 452, 1010, clamp(4 - n, 0, 3), 'TURBO DIORAMA GP');
    if (n >= 1 && n <= 3) text(String(n), W / 2, 250, 150, '#ff4757');
    panel(W / 2 - 330, H - 70, 660, 50, 25);
    text('ON THE GRID — 8 RACERS, 3 LAPS, CROSS FIRST!', W / 2, H - 44, 26, '#ffffff');
  }
  tiltShiftVignette();
}

buildTrack();
resetRace();
state.mode = 'title';
if (SHOT) {
  state.time = 2.35;                 // frozen, deterministic still
  state.flashT = 0;
  render();
  window.__ready = true;
} else {
  let last = performance.now();
  const frame = function (now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
