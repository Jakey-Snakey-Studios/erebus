// Erebus: an on-rails lightgun shooter built on Freedoom's maps, sprites and sounds.
import * as THREE from '../../lib/three.module.min.js';
import { loadLevel, YS, lights, globalU } from './level.js';
import { SPR, loadSprites, Billboard } from './sprites.js';
import { audio } from './audio.js';
import { STAGE1 } from './stage1.js';
import { STAGE2 } from './stage2.js';
import { STAGE3 } from './stage3.js';
const STAGES = [STAGE1, STAGE2, STAGE3];
import { JK, loadJakey, play as jkPlay, place as jkPlace, headPos, update as jkUpdate, clipLen } from './jakey.js';

const FD = 'assets/fd';
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const SHOWCASE = /showcase/.test(location.hash);
const EYE = 46; // eye height above the floor (map units); Jakey is scaled to match

// ---------- renderer ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
const cam = new THREE.PerspectiveCamera(66, 16 / 9, 3, 7000); cam.rotation.order = 'YXZ';
const hud = $('hud'), hx = hud.getContext('2d');
let W = 1, H = 1;
function resize() {
  W = innerWidth; H = innerHeight;
  renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
  const pr = Math.min(devicePixelRatio, 2); hud.width = W * pr; hud.height = H * pr; hx.setTransform(pr, 0, 0, pr, 0, 0); hx.imageSmoothingEnabled = false;
}
addEventListener('resize', resize); resize();

// ---------- settings ----------
const SET = Object.assign({ crosshair: true, gun: true, autoReload: false, sfx: 0.9, mus: 0.55 }, JSON.parse(localStorage.getItem('erebus.set') || '{}'));
const saveSet = () => localStorage.setItem('erebus.set', JSON.stringify(SET));

// ---------- state ----------
const G = {
  state: 'load', time: 0, stage: STAGE1, stageI: 0, L: null, legs: [], leg: 0, curve: null, s: 0, len: 0, stop: null, stopT: 0,
  pos: new THREE.Vector2(), eye: 0, yaw: 0, pitch: 0, wantYaw: 0, wantPitch: 0, shake: 0, kick: 0,
  hp: 100, score: 0, combo: 1, comboT: 0, kills: 0, shots: 0, hits: 0, taken: 0, route: '', continues: 0,
  weapons: ['pistol'], wpn: 'pistol', ammo: {}, mag: {}, reloadT: 0, fireT: 0, trigger: false, swapT: 0,
  mouse: { x: 0.5, y: 0.5, inside: true }, flashT: 0, hurtT: 0, pickT: 0, hitstop: 0, msg: '', msgT: 0, sub: '', subT: 0,
  bot: SHOWCASE, best: +(localStorage.getItem('erebus.best') || 0), bossObj: null, slow: 1, faceT: 0, face: 0, branchTaken: false,
};
const EN = [];   // monsters
const PR = [];   // projectiles
const FX = [];   // sprite effects
const PK = [];   // pickups and barrels
const GIB = [];  // flying blood chunks
const RINGS = [];

// ---------- weapons ----------
const WP = {
  // the sidearm is a heavy magnum (Jacob, Review 2): six big rounds that drop zombies in one, stagger and shove
  pistol:   { name: 'Heavy Magnum', fam: 'PISG', flash: 'PISF', fire: ['B', 'C', 'D'], dmg: [40, 50], rate: 0.3, mag: 6, auto: false, snd: 'magnum', spread: 0, pellets: 1, reload: 0.8, shove: 8, big: 1.3, kick: 18, punch: 0.04, shk: 0.45 },
  // Freedoom 2's double-barrel (Jacob, 20 Dec: rework the shotgun): a wide flat blast that staggers and shoves, then break-open, load, close
  shotgun:  { name: 'Double Shotgun', fam: 'SHT2', flash: 'SHT2', flashL: ['I', 'J'], fire: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], dmg: [10, 14], rate: 0.58, mag: 8, auto: false, snd: 'dsdshtgn', spread: 0.065, spreadY: 0.022, pellets: 10, reload: 0.85, give: 24, dbl: true, shove: 4, kick: 22, punch: 0.055, shk: 0.75 },
  chaingun: { name: 'Chaingun', fam: 'CHGG', flash: 'CHGF', fire: ['A', 'B'], dmg: [11, 15], rate: 0.085, mag: 60, auto: true, snd: 'chaingun', spread: 0.014, pellets: 1, reload: 0.9, give: 180, shove: 1.5, kick: 6, punch: 0.007, shk: 0.22 },
  rocket:   { name: 'Rocket Launcher', fam: 'MISG', flash: 'MISF', fire: ['B'], dmg: [110, 130], rate: 0.8, mag: 4, auto: false, snd: 'rocket', spread: 0, pellets: 1, reload: 1.2, give: 12, splash: 150 },
  // PLSG B is the cool-down pose at another offset: firing stays on A, the flash alternates (Jacob, Review 4: looked broken)
  plasma:   { name: 'Plasma Rifle', fam: 'PLSG', flash: 'PLSF', flashL: ['A', 'B'], fire: ['A'], dmg: [20, 26], rate: 0.1, mag: 40, auto: true, snd: 'plasma', spread: 0.008, pellets: 1, reload: 0.85, give: 160, shove: 1.2, kick: 5, punch: 0.005, shk: 0.16 },
};
const ORDER = ['pistol', 'shotgun', 'chaingun', 'plasma']; /* the rocket launcher was cut (Jacob, 20 Dec): WP.rocket stays only as the blast profile for barrels and the boss death */
const PICK = {
  shotgun: { fam: 'SGN2', w: 'shotgun' }, chaingun: { fam: 'MGUN', w: 'chaingun' }, rocket: { fam: 'LAUN', w: 'rocket' }, plasma: { fam: 'PLAS', w: 'plasma' },
  stim: { fam: 'STIM', hp: 15 }, medi: { fam: 'MEDI', hp: 30 }, barrel: { fam: 'BAR1', barrel: true },
};

// ---------- monsters ----------
const MON = {
  // cacodemon-style floater from Freedoom: slow, tough, spits blue fireballs you can shoot down
  HEAD: { hp: 150, pain: 0.5, speed: 60, walk: 'A', atk: ['B', 'C', 'D'], wind: 0.95, dmg: 10, kind: 'ball', ball: 'BAL2', snd: 'dsfirsht', sight: ['dscacsit'], die: ['dscacdth'], painS: 'dsdmpain', death: 'GHIJKL', gib: null, score: 400, ht: 56, fly: 36, painF: 'E' },
  // Stage 2 boss: Freedoom's spider tank, a chaingun spray behind a long wind-up ring
  SPID: { hp: 3000, pain: 0, speed: 55, walk: 'ABCDEF', atk: ['G', 'H'], wind: 1.2, dmg: 9, kind: 'hitscan', snd: 'dsshotgn', sight: ['dsspisit'], die: ['dsspidth'], painS: 'dsdmpain', death: 'JKLMNOPQRS', gib: null, score: 6000, boss: 1, ht: 100, painF: 'I', scale: 1.3 },
  // Stage 3 boss: Freedoom's annihilator (sized to fit the low E1M3 vault), rockets you can shoot out of the air
  CYBR: { hp: 4000, pain: 0, speed: 55, walk: 'ABCD', atk: ['E', 'F'], wind: 1.15, dmg: 10, kind: 'ball', ball: 'MISL', snd: 'dsrlaunc', sight: ['dscybsit'], die: ['dscybdth'], painS: 'dsdmpain', death: 'HIJKLMNOP', gib: null, score: 8000, boss: 1, ht: 110, painF: 'G', scale: 1.1 },
  POSS: { hp: 20, pain: 0.78, speed: 70, walk: 'ABCD', atk: ['E', 'F'], wind: 1.05, dmg: 6, kind: 'hitscan', snd: 'dspistol', sight: ['dsposit1', 'dsposit2', 'dsposit3'], die: ['dspodth1', 'dspodth2', 'dspodth3'], painS: 'dspopain', death: 'HIJKL', gib: 'MNOPQRSTU', score: 100, ht: 56 },
  SPOS: { hp: 30, pain: 0.67, speed: 70, walk: 'ABCD', atk: ['E', 'F'], wind: 1.15, dmg: 10, kind: 'hitscan', snd: 'dsshotgn', sight: ['dsposit2'], die: ['dspodth2'], painS: 'dspopain', death: 'HIJKL', gib: 'MNOPQRSTU', score: 150, ht: 56 },
  TROO: { hp: 60, pain: 0.78, speed: 85, walk: 'ABCD', atk: ['E', 'F', 'G'], wind: 0.8, dmg: 10, kind: 'ball', ball: 'BAL1', snd: 'dsfirsht', sight: ['dsbgsit1', 'dsbgsit2'], die: ['dsbgdth1', 'dsbgdth2'], painS: 'dspopain', death: 'IJKLM', gib: 'NOPQRSTU', score: 200, ht: 56, painF: 'H' },
  // the pink worm demon (Jacob, Review 3: too hard): less health, slower rush, a readable windup, a softer bite
  SARG: { hp: 90, pain: 0.85, speed: 160, walk: 'ABCD', atk: ['E', 'F', 'G'], wind: 0.7, dmg: 7, kind: 'bite', snd: 'dssgtatk', sight: ['dssgtsit'], die: ['dssgtdth'], painS: 'dsdmpain', death: 'IJKLMN', gib: null, score: 300, ht: 56, painF: 'H' },
  SKUL: { hp: 60, pain: 1, speed: 120, walk: 'AB', atk: ['C', 'D'], wind: 0.9, dmg: 10, kind: 'charge', snd: 'dssklatk', sight: ['dssklatk'], die: ['dsfirxpl'], painS: 'dsdmpain', death: 'FGHIJK', gib: null, score: 150, ht: 40, fly: 24, painF: 'E', bright: 1 },
  BOSS: { hp: 1800, pain: 0.0, speed: 60, walk: 'ABCD', atk: ['E', 'F', 'G'], wind: 1.15, dmg: 8, kind: 'ball', ball: 'BAL7', snd: 'dsfirsht', sight: ['dsbrssit'], die: ['dsbrsdth'], painS: 'dsdmpain', death: 'IJKLMNO', gib: null, score: 5000, boss: 1, ht: 64, painF: 'H', scale: 1.7 }, // Jacob, Review 2: too hard; fireballs 12 -> 8 damage
};
const THING = { 3004: 'POSS', 9: 'SPOS', 3001: 'TROO', 3002: 'SARG', 58: 'SARG', 3006: 'SKUL', 3005: 'TROO' };

// ---------- level geometry helpers ----------
let BLOCK = [];  // segments monsters and shots can't cross: [x1,y1,x2,y2]
let WALLS = [];  // solid walls only (no ledges or windows): what the rail camera keeps off
function buildBlockers(L) {
  const m = L.map, V = m.v, S = m.s, SEC = L.SEC; BLOCK = []; WALLS = [];
  for (const l of m.l) {
    const [a, b, fl, , , r, lf] = l, [x1, y1] = V[a], [x2, y2] = V[b];
    let block = lf < 0 || (fl & 1);
    if (!block && r >= 0) {
      const A = SEC[S[r][5]], B = SEC[S[lf][5]];
      const isDoor = L.doors.some(d => d.sec === A.i || d.sec === B.i);
      if (!isDoor && (Math.abs(A.floor - B.floor) > 24 || Math.min(A.ceil, B.ceil) - Math.max(A.floor, B.floor) < 56)) block = true;
    }
    if (block) BLOCK.push([x1, y1, x2, y2]);
    if (lf < 0) WALLS.push([x1, y1, x2, y2]);
    else if (r >= 0) { const A = SEC[S[r][5]], B = SEC[S[lf][5]]; if (!L.doors.some(d => d.sec === A.i || d.sec === B.i) && Math.min(A.ceil, B.ceil) - Math.max(A.floor, B.floor) < 40) WALLS.push([x1, y1, x2, y2]); }
  }
}
function segX(ax, ay, bx, by, cx, cy, dx, dy) {
  const d = (p, q, r, s, t, u) => (r - p) * (u - q) - (s - q) * (t - p);
  return d(ax, ay, bx, by, cx, cy) * d(ax, ay, bx, by, dx, dy) < 0 && d(cx, cy, dx, dy, ax, ay) * d(cx, cy, dx, dy, bx, by) < 0;
}
const clearLine = (ax, ay, bx, by) => !BLOCK.some(s => segX(ax, ay, bx, by, s[0], s[1], s[2], s[3]));
const toWorld = (x, y, h) => new THREE.Vector3(x, h * YS, -y);

// ---------- loading ----------
const SFX = {
  pistol: 'sfx/pistol.ogg', magnum: 'sfx/magnum.ogg', shotgun: 'sfx/shotgun.ogg', pump: 'sfx/pump.ogg', chaingun: 'sfx/chaingun.ogg', rocket: 'sfx/rocket.ogg',
  explode1: 'sfx/explode1.ogg', explode2: 'sfx/explode2.ogg', plasma: 'sfx/plasma.ogg', reload: 'sfx/reload.ogg', empty: 'sfx/empty.ogg', pickup: 'sfx/pickup.ogg',
};
for (const n of ['dspistol', 'dsshotgn', 'dsfirsht', 'dsfirxpl', 'dsposit1', 'dsposit2', 'dsposit3', 'dspodth1', 'dspodth2', 'dspodth3', 'dspopain', 'dsbgsit1', 'dsbgsit2',
  'dsbgdth1', 'dsbgdth2', 'dssgtatk', 'dssgtsit', 'dssgtdth', 'dsdmpain', 'dssklatk', 'dsbrssit', 'dsbrsdth', 'dsplpain', 'dspldeth', 'dsitemup', 'dswpnup', 'dsdoropn',
  'dsdorcls', 'dspstart', 'dspstop', 'dsbarexp', 'dstelept', 'dsslop', 'dsoof', 'dsclaw', 'dsposact', 'dsbgact', 'dsdmact', 'dsswtchn', 'dsrxplod', 'dsgetpow', 'dscybsit', 'dsmetal', 'dsdshtgn', 'dsdbopn', 'dsdbload', 'dsdbcls', 'dscacsit', 'dscacdth', 'dsspisit', 'dsspidth', 'dscybdth', 'dsrlaunc', 'dshoof'])
  SFX[n] = `${FD}/snd/${n}.ogg`;

let HUDIMG = null, HUDR = null;
async function boot() {
  await Promise.all([setStage(0), loadSprites(FD), new Promise(r => { const i = new Image(); i.onload = () => { HUDIMG = i; r(); }; i.src = `${FD}/hud.png`; }),
    fetch(`${FD}/hud.json`).then(r => r.json()).then(j => HUDR = j), audio.load(SFX)]);
  // Jakey was taken out of Erebus (Jacob, 20 Dec 2026): JK never loads, so the plain intro, boss and clear run instead of his cutscenes
  // light the level a touch more evenly for readability at range
  globalU.gamma.value = 1.08;
  precomputeSpots();
  G.state = 'title'; syncStageSelect();
  placeCamera(G.stage.start, G.stage.startLook);
  window.__ready = true;
  document.documentElement.classList.remove('sc-wait');
  if (SHOWCASE) startGame();
}

// load a stage's map (and free the last one): spawn spots are worked out after the sprites load
async function setStage(i) {
  const L = await loadLevel(FD, STAGES[i].map);
  if (G.L) { scene.remove(G.L.root, G.L.sky); G.L.dispose(); }
  G.stageI = i; G.stage = STAGES[i]; G.L = L; scene.add(L.root, L.sky); buildBlockers(L);
  return L;
}
const unlocked = () => Math.max(1, Math.min(STAGES.length, +(localStorage.getItem('erebus.unlocked') || 1)));
function syncStageSelect() {
  const box = $('stageSel'); if (!box) return;
  const n = unlocked();
  box.innerHTML = STAGES.map((st, i) => `<button class="door${i === n - 1 ? ' new' : ''}" data-stage="${i}"${i < n ? i === n - 1 ? ' data-first' : '' : ' disabled'}>${i < n ? `<img src="assets/ui/stage${i + 1}.webp?v=0.6.0" alt="">` : ''}<i></i><span>${i < n ? st.name : 'Locked'}<small>${i < n ? st.title : 'Clear ' + STAGES[i - 1].title + ' To Open'}</small></span></button>`).join('');
  for (const b of box.querySelectorAll('button')) b.onclick = () => startGame(+b.dataset.stage);
}
let stageBusy = false;
async function goStage(i) {
  if (i !== G.stageI) {
    stageBusy = true; $('loading').classList.add('on');
    for (const a of [EN, PR, FX, PK, GIB, ROCK]) { for (const o of a) o.b && o.b.dispose(); a.length = 0; }
    await setStage(i); precomputeSpots();
    $('loading').classList.remove('on'); stageBusy = false;
  }
}

// spawn spots for every stop: in view of the stop's camera, on open floor, spread out
function precomputeSpots() {
  scene.updateMatrixWorld(true); // sight rays need the level's real (1.2-tall) transforms
  const L = G.L, all = [...G.stage.legs, ...Object.values(G.stage.routes).flat()];
  for (const leg of all) {
    const st = leg.stop; if (!st.region || st.points) continue;
    // a lift stop fights from the top, so look from there
    const [cx, cy] = leg.pts[leg.pts.length - 1], eye = toWorld(cx, cy, (st.lift ? L.sectorAt(cx, cy).floor : L.floorAt(cx, cy) ?? 0) + EYE);
    const lookA = Math.atan2(st.look[1] - cy, st.look[0] - cx), [x0, y0, x1, y1] = st.region;
    let relax = 0; const stopFloor = st.lift ? L.sectorAt(cx, cy).floor : L.floorAt(cx, cy) ?? 0;
    const ok = (x, y) => {
      const d = Math.hypot(x - cx, y - cy); if (d < 220 - relax * 60 || d > 1100) return false;
      if (Math.abs(angDiff(Math.atan2(y - cy, x - cx), lookA)) > 0.72 + relax * 0.12) return false;
      const s = L.sectorAt(x, y); if (!s || s.ceil - s.floor < 64 || L.doors.some(dd => dd.sec === s.i)) return false;
      // a pit below the stop, or a lift platform (they start lowered): half hidden, seen late
      if (L.liftAt(x, y) || (L.floorAt(x, y) ?? s.floor) < stopFloor - 48) return false;
      if (BLOCK.some(b => distSeg(x, y, b) < 26 - relax * 8)) return false;
      return visibleFromPt(eye, x, y, s.floor + 30, true) && visibleFromPt(eye, x, y, s.floor + 6, true);
    };
    // sample the region; if a cramped room yields too few spots, loosen the rules and sample finer
    let cand = [];
    for (relax = 0; relax <= 2 && cand.length < 6; relax++) {
      cand = []; const step = 40 - relax * 8;
      for (let x = x0; x <= x1; x += step) for (let y = y0; y <= y1; y += step) { const jx = x + rnd(-8, 8), jy = y + rnd(-8, 8); if (ok(jx, jy)) cand.push([jx, jy]); }
    }
    // mid-range spots first: close enough to read, far enough to react
    cand.sort((a, b) => Math.abs(Math.hypot(a[0] - cx, a[1] - cy) - 480) - Math.abs(Math.hypot(b[0] - cx, b[1] - cy) - 480) + rnd(-160, 160));
    st.points = [];
    for (const c of cand) if (st.points.every(p => Math.hypot(p[0] - c[0], p[1] - c[1]) > 72)) st.points.push(c);
    // where each spot's monster walks in from: out of the stop's sight (behind cover, round a corner), a clear walk away
    // (Jacob, Review 2: monsters came out of nowhere when they all teleported into the open)
    for (const p of st.points) {
      const fp = L.floorAt(p[0], p[1]) ?? 0;
      for (let k = 0; k < 70 && !p.entry; k++) { // nearest cover first: short walk-ins
        const a = rnd(0, Math.PI * 2), d = rnd(70, 60 + k * 4), x = p[0] + Math.cos(a) * d, y = p[1] + Math.sin(a) * d, sx = L.sectorAt(x, y), fx = L.floorAt(x, y);
        if (!sx || fx == null || Math.abs(fx - fp) > 24 || sx.ceil - sx.floor < 64 || L.liftAt(x, y) || L.doors.some(dd => dd.sec === sx.i)) continue;
        if (BLOCK.some(b => distSeg(x, y, b) < 24) || !clearLine(x, y, p[0], p[1]) || Math.hypot(x - cx, y - cy) < 200) continue;
        const offView = Math.abs(angDiff(Math.atan2(y - cy, x - cx), lookA)) > 0.92; // past the edge of the screen
        if (offView || (!visibleFromPt(eye, x, y, fx + 30, true) && !visibleFromPt(eye, x, y, fx + 50, true))) p.entry = [x, y];
      }
    }
    // doors in view: spawn inside, step out to a spot just in front
    st.doorPts = [];
    for (const d of L.doors) {
      if (d.cx < x0 || d.cx > x1 || d.cy < y0 || d.cy > y1) continue;
      const dist = Math.hypot(d.cx - cx, d.cy - cy); if (dist < 260 || dist > 1100) continue;
      if (Math.abs(angDiff(Math.atan2(d.cy - cy, d.cx - cx), lookA)) > 0.7) continue;
      const a = Math.atan2(cy - d.cy, cx - d.cx), ox = d.cx + Math.cos(a) * 72, oy = d.cy + Math.sin(a) * 72;
      if (ok(ox, oy) || (L.sectorAt(ox, oy) && visibleFromPt(eye, ox, oy, (L.floorAt(ox, oy) ?? 0) + 30))) st.doorPts.push({ d, ix: d.cx, iy: d.cy, x: ox, y: oy });
    }
  }
}
// the camera's near plane cuts into any wall closer than a few units: push the rail point out
function keepOffWalls(pos, r) {
  for (let it = 0; it < 2; it++) for (const b of WALLS) {
    const [ax, ay, bx, by] = b, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    const t = clamp(((pos.x - ax) * dx + (pos.y - ay) * dy) / L2, 0, 1), qx = ax + t * dx, qy = ay + t * dy, d = Math.hypot(pos.x - qx, pos.y - qy);
    if (d < r && d > 1e-3) { pos.x = qx + (pos.x - qx) / d * r; pos.y = qy + (pos.y - qy) / d * r; }
  }
}
function distSeg(x, y, b) { const [ax, ay, bx, by] = b, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1; const t = clamp(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1); return Math.hypot(x - ax - t * dx, y - ay - t * dy); }
// noDoors: at load the doors are shut, but by the time the camera stands there they are open
function visibleFromPt(from, x, y, h, noDoors) {
  const to = toWorld(x, y, h), dir = to.clone().sub(from), d = dir.length(); dir.normalize();
  _rc.set(from, dir); _rc.far = d - 4; return _rc.intersectObjects(noDoors ? G.L.collide.slice(0, 2) : G.L.collide, true).length === 0;
}

// ---------- camera on rails ----------
function placeCamera(p, look) {
  G.pos.set(p[0], p[1]); G.eye = (G.L.floorAt(p[0], p[1]) ?? 0) + EYE;
  G.yaw = G.wantYaw = Math.atan2(look[1] - p[1], look[0] - p[0]); G.pitch = G.wantPitch = 0;
}
function legCurve(pts) {
  const all = [[G.pos.x, G.pos.y], ...pts].map(([x, y]) => new THREE.Vector3(x, 0, y));
  const c = new THREE.CatmullRomCurve3(all, false, 'centripetal', 0.5);
  return c;
}
function beginLeg() {
  const leg = G.legs[G.leg]; if (!leg) return;
  // a cut leg starts somewhere new: the screen came up black, so place the camera there and fade in
  if (leg.cut) { placeCamera(leg.cut, leg.pts[0]); G.fadeIn = 0.5; }
  G.curve = legCurve(leg.pts); G.len = G.curve.getLength(); G.s = 0; G.stop = null;
  G.legSpeed = leg.stop.speed || 175;
  G.state = 'move';
}
function arriveStop() {
  const st = G.legs[G.leg].stop; G.stop = st; G.stopT = 0; G.state = 'stop';
  if (st.boss) { if (JK.ready) startCut('boss'); else startBoss(); return; }
  if (st.caption) say(st.caption, 2.2);
  if (st.lift) { const lf = G.L.liftAt(G.pos.x, G.pos.y); if (lf) { lf.target = 0; audio.play('dspstart', { vol: 0.8 }); G.liftRide = lf; } }
  // the wave spawns on valid spots found for this stop (precomputed at load), some bursting out of doors
  // spots a monster can walk into from cover come first; teleporting in is the fallback
  const shuf = a => a.sort(() => Math.random() - 0.5);
  const pts = shuf(st.points.filter(p => p.entry)).concat(shuf(st.points.filter(p => !p.entry))), doors = st.doorPts.slice();
  st.queue = st.wave.map((type, i) => {
    const useDoor = doors.length && (i % 3 === 1 || (i === 0 && Math.random() < 0.5));
    const d = useDoor ? doors[i % doors.length] : null;
    const p = d ? [d.x, d.y] : pts[i % Math.max(1, pts.length)] || [st.look[0], st.look[1]];
    return { type, x: p[0], y: p[1], door: d, entry: d ? null : p.entry, t: 0.4 + i * rnd(0.55, 0.9) };
  });
  if (window.__qa) console.warn(`stop ${st.id}: ${st.points.length} spots, ${st.doorPts.length} doors`);
  st.spawned = 0;
  (st.pickups || []).forEach((p, i) => { const q = pts[Math.min(pts.length - 1, st.wave.length + i)]; if (q) addPickup(p.kind, q[0], q[1]); });
  // barrels the map put here
  for (const t of G.L.things) if (t[3] === 2035 && t[0] > st.region[0] && t[0] < st.region[2] && t[1] > st.region[1] && t[1] < st.region[3] && visible(t[0], t[1], (G.L.floorAt(t[0], t[1]) ?? 0) + 20)) addPickup('barrel', t[0], t[1]);
  if (st.branch) { st.branchT = 0; G.branch = { ...st.branch, open: false }; say(st.branch.label, 3.2, true); }
}
const _rc = new THREE.Raycaster();
function visible(x, y, h) {
  const from = cam.position.clone(), to = toWorld(x, y, h);
  const dir = to.clone().sub(from); const d = dir.length(); dir.normalize();
  _rc.set(from, dir); _rc.far = d - 8;
  return _rc.intersectObjects(G.L.collide, true).length === 0;
}
function nextLeg() {
  const st = G.stop;
  if (st && st.branch) {
    const route = G.branch && G.branch.open ? st.branch.to : st.branch.def;
    G.route = route; G.legs = G.legs.slice(0, G.leg + 1).concat(G.stage.routes[route]);
    G.branch = null;
  }
  // a leg that cuts to a new place fades the screen out first
  if (G.legs[G.leg + 1]?.cut) { G.state = 'fade'; G.fadeT = 0; return; }
  G.leg++; beginLeg();
}
function updateRail(dt) {
  const L = G.L;
  if (G.state === 'move') {
    // ease in from a stop and out into the next one
    let sp = G.legSpeed * clamp(Math.min(G.s / 90 + 0.35, (G.len - G.s) / 110 + 0.25), 0.25, 1);
    // never ride into a door that is still rising
    const nx = G.curve.getPointAt(Math.min(1, (G.s + 70) / G.len));
    const blocking = L.doors.find(d => Math.hypot(d.cx - nx.x, d.cy - nx.z) < 60 && !L.doorOpen(d));
    if (blocking) { sp = 0; if (!blocking.target) { blocking.target = 1; audio.play('dsdoropn', { vol: 0.9 }); } }
    G.s = Math.min(G.len, G.s + sp * dt);
    const p = G.curve.getPointAt(G.s / G.len); G.pos.set(p.x, p.z);
    keepOffWalls(G.pos, 18);
    const ahead = G.curve.getPointAt(Math.min(1, (G.s + 140) / G.len));
    const st = G.legs[G.leg].stop;
    let ly = Math.atan2(ahead.z - p.z, ahead.x - p.x);
    if (st.look && G.len - G.s < 260) { const k = 1 - (G.len - G.s) / 260; const ty = Math.atan2(st.look[1] - p.z, st.look[0] - p.x); ly = ly + angDiff(ty, ly) * k; }
    if (G.len - G.s > 4) G.wantYaw = ly;
    G.wantPitch = 0;
    // open doors ahead of the camera
    for (const d of L.doors) {
      const dx = d.cx - G.pos.x, dy = d.cy - G.pos.y, dist = Math.hypot(dx, dy);
      if (dist < 260 && !d.target) {
        const fwd = Math.cos(Math.atan2(dy, dx) - G.yaw);
        if (fwd > 0.3 || dist < 90) { d.target = 1; audio.play('dsdoropn', { vol: 0.9 }); }
      }
    }
    // hold at a closed door
    if (G.s >= G.len - 0.01) arriveStop();
  } else if (G.state === 'stop' && G.stop && !G.stop.boss) {
    const st = G.stop; G.stopT += dt;
    if (st.look) { G.wantYaw = Math.atan2(st.look[1] - G.pos.y, st.look[0] - G.pos.x); }
    // queued spawns (at most 6 awake at once)
    const alive = EN.filter(e => e.alive).length;
    for (const q of st.queue) if (!q.done && G.stopT >= q.t && alive < 6) {
      q.done = true; st.spawned++;
      if (q.door) { // bursts out of a doorway: the door opens, then it steps out
        const d = q.door.d; if (!d.target) { d.target = 1; audio.play('dsdoropn', { vol: 0.9, pan: panOf(q.x, q.y) }); }
        const e = spawnMonster(q.type, q.door.ix, q.door.iy, 0, false); e.t = -0.55; e.tx = q.x; e.ty = q.y; e.doorOut = true; e.doorRef = d;
      } else if (q.entry) { // steps in from cover to its spot
        const e = spawnMonster(q.type, q.entry[0], q.entry[1], 0, false); e.t = -0.05; e.tx = q.x; e.ty = q.y; e.doorOut = true;
      } else spawnMonster(q.type, q.x, q.y, 0, true);
      break;
    }
    if (st.branch && G.branch && !G.branch.open) st.branchT += dt;
    const remaining = st.queue.some(q => !q.done) || EN.some(e => e.alive);
    if (!remaining && G.stopT > 1.2 && (!G.liftRide || G.liftRide.y === 0)) {
      if (st.branch && st.branchT < 3.5 && !G.branch?.open) return; // give the branch a fair window
      G.liftRide = null; clearPickups(); nextLeg();
    }
  }
  // eye height follows the floor (stairs and lifts)
  let fl = L.floorAt(G.pos.x, G.pos.y);
  // over a drop (a ledge, a window with a rail) hold height until 50 units past the edge, so the camera clears it
  if (fl != null && G.state === 'move' && G.curve) { const b = G.curve.getPointAt(Math.max(0, (G.s - 50) / G.len)), fb = L.floorAt(b.x, b.z); if (fb != null && fb > fl) fl = fb; }
  if (fl != null) G.eye = G.liftRide ? fl + EYE : damp(G.eye, fl + EYE, 9, dt);
}

// ---------- spawning ----------
function spawnMonster(type, x, y, ang, fog) {
  const D = MON[type];
  const b = new Billboard(type, { scale: D.scale || 1, fullbright: D.bright || 0 });
  G.L.root.add(b.pivot);
  const e = { type, D, b, x, y, z: 0, ang: (ang || 0) * Math.PI / 180, hp: D.hp, alive: true, state: 'appear', t: 0, frame: 0, anim: 0,
    wind: 0, cool: rnd(0.4, 1.4), painT: 0, deadT: 0, tx: x, ty: y, flash: 0, gib: false, hitT: 0, bob: rnd(0, 6) };
  e.ang = Math.atan2(G.pos.y - y, G.pos.x - x);
  if (fog) { addFx('TFOG', 'ABCDEFGHIJ', x, y, (G.L.floorAt(x, y) ?? 0), 0.06, 1); audio.play('dstelept', { vol: 0.5, pan: panOf(x, y) }); e.t = -0.25; }
  EN.push(e); return e;
}
function addPickup(kind, x, y) {
  const P = PICK[kind]; const b = new Billboard(P.fam, { scale: kind === 'barrel' ? 1 : 1.1, fullbright: kind === 'barrel' ? 0 : 0.35 });
  b.set(P.fam, 'A', 0); G.L.root.add(b.pivot);
  PK.push({ kind, P, b, x, y, alive: true, t: rnd(0, 6), hp: 20 });
}
function clearPickups() { for (const p of PK) if (p.alive && !p.P.barrel) { p.alive = false; p.b.dispose(); } for (let i = PK.length - 1; i >= 0; i--) if (!PK[i].alive) PK.splice(i, 1); }
function addFx(fam, letters, x, y, h, rate, scale = 1, bright = 1) {
  const b = new Billboard(fam, { scale, fullbright: bright }); b.set(fam, letters[0], 0); G.L.root.add(b.pivot);
  b.pivot.position.set(x, h, -y);
  FX.push({ b, letters, rate, t: 0, x, y, h });
}
const panOf = (x, y) => clamp(Math.sin(angDiff(Math.atan2(y - G.pos.y, x - G.pos.x), G.yaw)) * -0.9, -0.9, 0.9);

// ---------- dynamic lights (muzzle flash, fireballs, explosions) ----------
const LQ = [];
function flashLight(x, y, h, r, g, b, rad, life) { LQ.push({ x, y, h, r, g, b, rad, life, t: 0 }); }
function updateLights(dt) {
  for (let i = LQ.length - 1; i >= 0; i--) { LQ[i].t += dt; if (LQ[i].t > LQ[i].life) LQ.splice(i, 1); }
  const live = [];
  for (const p of PR) if (p.alive) live.push({ x: p.x, y: p.y, h: p.h, r: p.lr, g: p.lg, b: p.lb, rad: 200, k: 1 });
  for (const l of LQ) live.push({ ...l, k: 1 - l.t / l.life });
  live.sort((a, b) => Math.hypot(a.x - G.pos.x, a.y - G.pos.y) - Math.hypot(b.x - G.pos.x, b.y - G.pos.y));
  for (let i = 0; i < lights.lp.length; i++) {
    const l = live[i];
    if (!l) { lights.lp[i].set(0, -9e4, 0, 1); lights.lc[i].set(0, 0, 0); continue; }
    lights.lp[i].set(l.x, l.h * YS, -l.y, l.rad); lights.lc[i].set(l.r * l.k, l.g * l.k, l.b * l.k);
  }
}

// ---------- monsters update ----------
const tmpV = new THREE.Vector3();
function updateMonsters(dt) {
  for (let i = EN.length - 1; i >= 0; i--) {
    const e = EN[i], D = e.D;
    e.t += dt; e.anim += dt; e.flash = Math.max(0, e.flash - dt * 6);
    const fl = G.L.floorAt(e.x, e.y) ?? 0;
    const camD = Math.hypot(G.pos.x - e.x, G.pos.y - e.y);
    let letter = D.walk[0];
    if (!e.alive) {
      e.deadT += dt;
      const seq = e.gib ? D.gib : D.death; const k = Math.min(seq.length - 1, Math.floor(e.deadT * 9));
      letter = seq[k];
      e.z = Math.max(0, e.z - dt * 120);
      if (e.type === 'SKUL' && e.deadT > 0.8) { e.b.dispose(); EN.splice(i, 1); continue; }
      if (e.deadT > 30) { e.b.dispose(); EN.splice(i, 1); continue; }
    } else if (e.state === 'appear') {
      // out of a doorway: stay hidden until the door is up, or it walks out through the slab
      if (e.doorRef && !G.L.doorOpen(e.doorRef)) e.t = Math.min(e.t, -0.13);
      if (e.t > 0) { e.state = 'walk'; e.t = 0; audio.play(pick(D.sight), { vol: 0.7, pan: panOf(e.x, e.y) }); if (!e.doorOut) pickStand(e); }
      e.b.pivot.visible = e.t > -0.12;
    } else if (e.painT > 0) {
      e.painT -= dt; letter = D.painF || 'G';
    } else if (e.state === 'walk') {
      const dx = e.tx - e.x, dy = e.ty - e.y, d = Math.hypot(dx, dy);
      if (d < 6 || e.t > (e.doorOut ? 6 : 3)) { e.state = 'aim'; e.t = 0; } // walking in from cover takes longer
      else { const st = Math.min(d, D.speed * (e.doorOut ? 1.8 : 1) * dt); e.x += dx / d * st; e.y += dy / d * st; e.ang = Math.atan2(dy, dx); }
      letter = D.walk[Math.floor(e.anim * 6) % D.walk.length];
    } else if (e.state === 'aim') {
      e.ang = Math.atan2(G.pos.y - e.y, G.pos.x - e.x);
      letter = D.walk[0];
      e.cool -= dt;
      if (D.kind === 'bite') { e.state = 'rush'; e.t = 0; }
      else if (e.cool <= 0 && attackersWinding() < 2 && e.seen) { e.state = 'wind'; e.t = 0; e.wind = D.wind * (G.bossObj ? 0.85 : 1); RINGS.push({ e, t: 0, life: e.wind }); if (D.kind === 'hitscan') audio.play('dsposact', { vol: 0.35, pan: panOf(e.x, e.y) }); }
      else if (e.t > 2.4 && D.kind !== 'charge') { pickStand(e); e.state = 'walk'; e.t = 0; }
    } else if (e.state === 'rush') { // demons run in and bite
      const dx = G.pos.x - e.x, dy = G.pos.y - e.y, d = Math.hypot(dx, dy);
      e.ang = Math.atan2(dy, dx);
      if (d > 105) {
        const st = D.speed * dt, nx = e.x + dx / d * st, ny = e.y + dy / d * st;
        if (clearLine(e.x, e.y, nx, ny)) { e.x = nx; e.y = ny; } else { e.state = 'aim'; e.cool = 1; D.kind; }
        letter = D.walk[Math.floor(e.anim * 9) % 4];
      } else { e.state = 'wind'; e.t = 0; e.wind = D.wind; RINGS.push({ e, t: 0, life: e.wind }); }
    } else if (e.state === 'wind') {
      e.ang = Math.atan2(G.pos.y - e.y, G.pos.x - e.x);
      const n = D.atk.length - 1; letter = D.atk[Math.min(n - 1 < 0 ? 0 : n - 1, Math.floor(e.t / e.wind * Math.max(1, n)))];
      if (e.t >= e.wind) attack(e);
    } else if (e.state === 'fire') {
      letter = D.atk[D.atk.length - 1];
      if (e.t > 0.22) { e.state = 'aim'; e.t = 0; e.cool = rnd(1.1, 2.4); }
    } else if (e.state === 'charge') { // lost soul flies at the camera
      const tx = G.pos.x, ty = G.pos.y, dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
      letter = D.atk[Math.floor(e.anim * 8) % 2];
      if (d < 48) { hurt(D.dmg, e); e.state = 'walk'; pickStand(e, 220); e.t = 0; }
      else { const st = 380 * dt; e.x += dx / d * st; e.y += dy / d * st; e.z = damp(e.z, (G.eye - fl) - 30, 4, dt); }
    }
    if (D.fly && e.state !== 'charge' && e.alive) e.z = D.fly + Math.sin(G.time * 2 + e.bob) * 6;
    // fairness: only attack while on screen; anyone hidden too long steps back into view
    if (e.alive && e.state !== 'appear') {
      e.seenT = (e.seenT || 0) - dt;
      if (e.seenT <= 0) {
        e.seenT = 0.25;
        const sp = toWorld(e.x, e.y, fl + e.z + D.ht * 0.5 * (D.scale || 1)).project(cam);
        e.seen = sp.z < 1 && Math.abs(sp.x) < 0.92 && Math.abs(sp.y) < 0.92 && visibleFromPt(cam.position, e.x, e.y, fl + e.z + D.ht * 0.5);
        e.hidden = e.seen ? 0 : (e.hidden || 0) + 0.25;
        if (e.hidden > 3.5 && G.stop && G.stop.points?.length && !e.D.boss) {
          const p = pick(G.stop.points); e.x = p[0]; e.y = p[1]; e.tx = e.x; e.ty = e.y; e.state = 'appear'; e.t = -0.25; e.hidden = 0;
          addFx('TFOG', 'ABCDEFGHIJ', e.x, e.y, G.L.floorAt(e.x, e.y) ?? 0, 0.06, 1); audio.play('dstelept', { vol: 0.5, pan: panOf(e.x, e.y) });
        }
      }
    }
    // draw
    const am = Math.atan2(G.pos.y - e.y, G.pos.x - e.x);
    const rot = ((Math.floor((angDiff(am, e.ang) + Math.PI / 8 + 2 * Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 + 1;
    e.b.set(e.type, letter, rot);
    e.b.pivot.position.set(e.x, fl + e.z, -e.y); e.b.face(G.yaw);
    const sec = G.L.sectorAt(e.x, e.y); e.b.mat.uniforms.light.value = sec ? Math.max(0.5, sec.light / 255) : 1;
    // no depth nudge while still in a doorway, or the door slab would not hide it
    e.b.mat.uniforms.depthBias.value = sec && G.L.doors.some(d => d.sec === sec.i) ? 0 : 26;
    const f = e.flash; e.b.mat.uniforms.flash.value.set(f * 0.9, f * 0.25, f * 0.2);
    if (D.kind === 'charge' && e.alive && e.state === 'aim' && e.cool <= 0 && camD < 900) { }
  }
  // remove finished rings
  for (let i = RINGS.length - 1; i >= 0; i--) { const r = RINGS[i]; r.t += dt; if (r.t > r.life || r.e.state !== 'wind' || !r.e.alive) RINGS.splice(i, 1); }
}
const pick = a => a[Math.floor(Math.random() * a.length)];
const attackersWinding = () => EN.filter(e => e.alive && e.state === 'wind').length;
function pickStand(e, back = 0) {
  // bosses keep to their arena spots, in clear view of the camera
  if (e.D.boss && G.stage.boss.spots) { const p = pick(G.stage.boss.spots.filter(q => Math.hypot(q[0] - e.x, q[1] - e.y) > 40)); if (p) { e.tx = p[0] + rnd(-20, 20); e.ty = p[1] + rnd(-20, 20); } return; }
  // move between spots the camera can see (found per stop at load), never through walls
  const pts = G.stop && G.stop.points;
  if (pts && pts.length && !back) {
    const near = pts.filter(p => { const d = Math.hypot(p[0] - e.x, p[1] - e.y); return d > 30 && d < 320 && clearLine(e.x, e.y, p[0], p[1]) && Math.abs((G.L.floorAt(p[0], p[1]) ?? 0) - (G.L.floorAt(e.x, e.y) ?? 0)) <= 24; });
    if (near.length) { const p = pick(near); e.tx = p[0] + rnd(-10, 10); e.ty = p[1] + rnd(-10, 10); return; }
  }
  for (let k = 0; k < 8; k++) {
    const a = Math.atan2(G.pos.y - e.y, G.pos.x - e.x) + rnd(-0.9, 0.9) + (back ? Math.PI : 0);
    const d = back || rnd(40, 140);
    const nx = e.x + Math.cos(a) * d, ny = e.y + Math.sin(a) * d;
    const f0 = G.L.floorAt(e.x, e.y), f1 = G.L.floorAt(nx, ny);
    if (f1 == null || Math.abs(f1 - f0) > 24 || !clearLine(e.x, e.y, nx, ny) || BLOCK.some(b => distSeg(nx, ny, b) < 24) || Math.hypot(G.pos.x - nx, G.pos.y - ny) < 110) continue;
    e.tx = nx; e.ty = ny; return;
  }
  e.tx = e.x; e.ty = e.y;
}
function attack(e) {
  const D = e.D; e.state = 'fire'; e.t = 0;
  const fl = G.L.floorAt(e.x, e.y) ?? 0;
  audio.play(D.snd, { vol: 0.8, pan: panOf(e.x, e.y) });
  if (D.kind === 'hitscan') { flashLight(e.x, e.y, fl + 40, 1.2, 0.9, 0.5, 240, 0.08); hurt(D.dmg + Math.floor(rnd(0, 4)), e); }
  else if (D.kind === 'bite') { audio.play('dsclaw', { vol: 0.9 }); hurt(D.dmg, e); e.cool = 0.9; e.state = 'aim'; }
  else if (D.kind === 'ball') {
    const n = e.D.boss ? (G.bossObj.phase >= 2 ? 2 : 1) : 1;
    for (let k = 0; k < n; k++) launch(e, D.ball, k, n);
  } else if (D.kind === 'charge') { e.state = 'charge'; }
}
// projectile looks: flight frames, burst frames, size, toughness, light colour, speed
const BALL = {
  BAL1: { fly: 'AB', ex: 'CDE', sc: 1.15, hp: 8, l: [1.1, 0.45, 0.1], sp: 400, snd: 'dsfirxpl' },
  BAL2: { fly: 'AB', ex: 'CDE', sc: 1.3, hp: 10, l: [0.5, 0.4, 1.2], sp: 360, snd: 'dsfirxpl' },
  BAL7: { fly: 'AB', ex: 'CDE', sc: 1.3, hp: 12, l: [0.2, 1.0, 0.3], sp: 340, snd: 'dsfirxpl' },
  MISL: { fly: 'AA', ex: 'BCD', sc: 1.5, hp: 14, l: [1.2, 0.7, 0.2], sp: 330, snd: 'dsrxplod' },
};
function launch(e, fam, k, n) {
  const fl = G.L.floorAt(e.x, e.y) ?? 0, sc = e.D.scale || 1;
  const sx = e.x + Math.cos(e.ang + Math.PI / 2) * (k - (n - 1) / 2) * 30, sy = e.y + Math.sin(e.ang + Math.PI / 2) * (k - (n - 1) / 2) * 30;
  const BL = BALL[fam] || BALL.BAL1;
  const b = new Billboard(fam, { fullbright: 1, scale: BL.sc }); G.L.root.add(b.pivot);
  const p = { fam, BL, b, x: sx, y: sy, h: fl + 32 * sc, alive: true, t: 0, hp: BL.hp, dmg: e.D.dmg,
    lr: BL.l[0], lg: BL.l[1], lb: BL.l[2],
    tx: G.pos.x + rnd(-14, 14), ty: G.pos.y + rnd(-14, 14), th: G.eye - 6, speed: BL.sp, sway: (k - (n - 1) / 2) * 0.35 };
  PR.push(p);
}
function updateProjectiles(dt) {
  for (let i = PR.length - 1; i >= 0; i--) {
    const p = PR[i]; p.t += dt;
    if (!p.alive) { PR.splice(i, 1); continue; }
    const dx = p.tx - p.x, dy = p.ty - p.y, dh = p.th - p.h, d = Math.hypot(dx, dy, dh);
    if (d < 20) { hurt(p.dmg, null); explodeBall(p, true); continue; }
    const st = p.speed * dt * (G.bossObj && G.bossObj.phase >= 2 ? 1.15 : 1);
    // curve in from the side, then home
    const side = Math.sin(p.t * 3) * p.sway * Math.min(1, d / 300);
    p.x += dx / d * st + Math.cos(Math.atan2(dy, dx) + Math.PI / 2) * side * st;
    p.y += dy / d * st + Math.sin(Math.atan2(dy, dx) + Math.PI / 2) * side * st;
    p.h += dh / d * st;
    p.b.set(p.fam, p.BL.fly[Math.floor(p.t * 10) % 2], 1);
    p.b.pivot.position.set(p.x, p.h - 8, -p.y); p.b.face(G.yaw);
  }
}
function explodeBall(p, onPlayer) {
  p.alive = false; p.b.dispose();
  if (!onPlayer) addFx(p.fam, p.BL.ex, p.x, p.y, p.h - 10, 0.08, 1.2); // on you, the red hurt flash says it: no sprite in your face
  audio.play(p.BL.snd, { vol: 0.8, pan: panOf(p.x, p.y) });
  flashLight(p.x, p.y, p.h, p.lr * 1.5, p.lg * 1.5, p.lb * 1.5, 260, 0.3);
}

// ---------- the player ----------
function hurt(n, src) {
  if (G.state === 'dead' || G.state === 'tally') return;
  if (G.bot && SHOWCASE) n = Math.ceil(n * 0.3);
  G.hp -= n; G.taken += n; G.hurtT = 0.45; G.shake = Math.max(G.shake, 0.6); G.combo = 1; G.faceT = 0.7;
  audio.play(G.hp > 0 ? 'dsplpain' : 'dspldeth', { vol: 0.9 });
  if (G.hp <= 0) { G.hp = 0; G.state = 'dead'; G.deadT = 0; audio.duck(true); showContinue(); }
}
function heal(n) { G.hp = Math.min(100, G.hp + n); G.pickT = 0.35; audio.play('dsitemup', { vol: 0.9 }); }
function giveWeapon(w) {
  const P = WP[w];
  if (!G.weapons.includes(w)) G.weapons.push(w);
  G.ammo[w] = (G.ammo[w] || 0) + P.give; if (!G.mag[w]) { const take = Math.min(P.mag, G.ammo[w]); G.mag[w] = take; G.ammo[w] -= take; }
  switchTo(w); G.pickT = 0.35; audio.play('pickup', { vol: 0.9 }); audio.play('dswpnup', { vol: 0.5 });
  say(P.name + '!', 1.6);
}
function switchTo(w) { if (G.wpn !== w) { G.wpn = w; G.swapT = 0.18; G.reloadT = 0; } }
function cycleWeapon(dir) {
  const own = ORDER.filter(w => G.weapons.includes(w) && (w === 'pistol' || G.mag[w] + G.ammo[w] > 0));
  const i = own.indexOf(G.wpn); switchTo(own[(i + dir + own.length) % own.length]);
}
function startReload() {
  const P = WP[G.wpn];
  if (G.reloadT > 0 || G.mag[G.wpn] >= P.mag) return;
  if (G.wpn !== 'pistol' && G.ammo[G.wpn] <= 0) { // out: back to the pistol
    G.weapons = G.weapons.filter(w => w !== G.wpn); switchTo('pistol'); return;
  }
  G.reloadT = P.reload; audio.play('reload', { vol: 0.75, rate: 1.1 });
}
function finishReload() {
  const P = WP[G.wpn], need = P.mag - G.mag[G.wpn];
  if (G.wpn === 'pistol') G.mag.pistol = P.mag;
  else { const take = Math.min(need, G.ammo[G.wpn]); G.mag[G.wpn] += take; G.ammo[G.wpn] -= take; }
  if (P.dbl) audio.play('dsdbcls', { vol: 0.8 });
}
// off-screen shot (light gun) or a shot at the very edge reloads
const offscreen = () => !G.mouse.inside || G.mouse.x < 0.004 || G.mouse.x > 0.996 || G.mouse.y < 0.004 || G.mouse.y > 0.996;

const ray = new THREE.Raycaster();
function fire() {
  if (G.state !== 'move' && G.state !== 'stop' && G.state !== 'boss') return;
  // a click a moment early is kept and fires the instant the gun is ready, never dropped
  if (G.swapT > 0 || G.reloadT > 0 || G.fireT > 0) { if (!WP[G.wpn].auto) G.queued = 0.2; return; }
  G.queued = 0;
  if (offscreen()) { startReload(); return; }
  const P = WP[G.wpn];
  if (G.mag[G.wpn] <= 0) { audio.play('empty', { vol: 0.6 }); startReload(); return; }
  G.mag[G.wpn]--; G.fireT = P.rate; G.flashT = 0.09; G.kick = 1; G.shots++;
  audio.play(P.snd, { vol: G.wpn === 'chaingun' ? 0.75 : 1, jitter: 0.04 });
  if (P.dbl) { const w = G.wpn; [['dsdbopn', 0.3], ['dsdbload', 0.5], ['dsdbcls', 0.8]].forEach(([n, k]) => setTimeout(() => G.wpn === w && audio.play(n, { vol: 0.7 }), P.rate * k * 1000)); }
  G.shake = Math.max(G.shake, P.shk ?? 0.18); G.punch = Math.min(0.12, (G.punch || 0) + (P.punch || 0)); // recoil: the view kicks up and settles
  flashLight(G.pos.x + Math.cos(G.yaw) * 30, G.pos.y + Math.sin(G.yaw) * 30, G.eye, 1.4, 1.1, 0.7, 420, 0.07);
  let hitAny = false;
  for (let k = 0; k < P.pellets; k++) {
    const sx = G.mouse.x + (P.spread ? rnd(-1, 1) * P.spread * H / W : 0), sy = G.mouse.y + (P.spread ? rnd(-1, 1) * (P.spreadY ?? P.spread) : 0);
    if (resolveShot(sx, sy, P)) hitAny = true;
  }
  if (hitAny) { G.hits++; G.hitMark = 0.14; }
  // empty: reloads by itself (Jacob, 20 Dec); shooting off-screen still reloads early
  if (G.mag[G.wpn] === 0) setTimeout(startReload, 90);
}
function resolveShot(sx, sy, P) {
  G.L.root.updateMatrixWorld(true);
  ray.setFromCamera(new THREE.Vector2(sx * 2 - 1, -(sy * 2 - 1)), cam);
  const wall = ray.intersectObjects(G.L.collide, true)[0];
  const wallD = wall ? wall.distance : 1e9;
  // candidates: projectiles, branch lock, monsters, boss weak points, pickups
  let best = null;
  const consider = (obj, kind, h) => { if (h && h.dist < wallD && (!best || h.dist < best.h.dist)) best = { obj, kind, h }; };
  for (const p of PR) if (p.alive) consider(p, 'proj', p.b.hit(ray));
  for (const e of EN) if (e.alive && e.state !== 'appear') consider(e, 'mon', e.b.hit(ray));
  for (const p of PK) if (p.alive) consider(p, 'pick', p.b.hit(ray));
  if (G.branch && !G.branch.open) {
    const bp = toWorld(G.branch.at[0], G.branch.at[1], (G.L.floorAt(G.branch.at[0], G.branch.at[1]) ?? 0) + G.branch.h);
    const sp = bp.clone().project(cam); const px = (sp.x + 1) / 2, py = (1 - sp.y) / 2;
    // the lock marker sits on the door face, so it wins over the wall behind it
    if (sp.z < 1 && Math.hypot((px - sx) * W, (py - sy) * H) < Math.max(26, H * 0.04)) { best = { obj: G.branch, kind: 'branch', h: { dist: 0, point: bp } }; }
  }
  const pt = best ? best.h.point : wall ? wall.point : null;
  if (P === WP.rocket) { if (pt) rocketTo(pt, best); return !!best; }
  if (P === WP.plasma && pt) addFxWorld('PLSE', 'ABCDE', pt, 0.05, 0.9);
  if (!best) { if (wall) puff(wall.point); return false; }
  const o = best.obj;
  if (best.kind === 'proj') { o.hp -= rnd(...P.dmg); if (o.hp <= 0) { explodeBall(o, false); score(25, true); } return true; }
  if (best.kind === 'branch') { openBranch(); return true; }
  if (best.kind === 'pick') { shootPickup(o); return true; }
  if (best.kind === 'mon') {
    damageMon(o, rnd(...P.dmg), best.h, P);
    // the double-barrel staggers and shoves: every pellet pushes it back a little and breaks its windup
    if (P.shove && o.alive && !o.D.boss) {
      if (P.shove >= 4) { o.painT = Math.max(o.painT, 0.28); if (o.state === 'wind') { o.state = 'aim'; o.cool = rnd(0.7, 1.2); } } // heavy guns stagger; light ones only nudge
      const a = Math.atan2(o.y - G.pos.y, o.x - G.pos.x), nx = o.x + Math.cos(a) * P.shove, ny = o.y + Math.sin(a) * P.shove;
      if (clearLine(o.x, o.y, nx, ny) && !BLOCK.some(b => distSeg(nx, ny, b) < 20) && Math.abs((G.L.floorAt(nx, ny) ?? -1e4) - (G.L.floorAt(o.x, o.y) ?? 0)) <= 24) { o.x = nx; o.y = ny; o.tx = nx; o.ty = ny; }
    }
    return true;
  }
  return false;
}
const _wv = new THREE.Vector3();
function addFxWorld(fam, letters, p, rate, scale) { addFx(fam, letters, p.x, -p.z, p.y / YS - 16, rate, scale); }
function puff(p) { addFx('PUFF', 'ABCD', p.x, -p.z, p.y / YS - 8, 0.05, 1, 0.6); }
function rocketTo(pt, best) {
  // a fast rocket: travels in a few frames, then blows up
  const from = cam.position.clone().add(new THREE.Vector3(0, -12, 0)); const to = pt.clone(); const d = from.distanceTo(to);
  const b = new Billboard('MISL', { fullbright: 1 }); b.set('MISL', 'A', 1); G.L.root.add(b.pivot);
  ROCK.push({ b, from, to, t: 0, life: Math.max(0.05, d / 2600), best });
}
const ROCK = [];
function updateRockets(dt) {
  for (let i = ROCK.length - 1; i >= 0; i--) {
    const r = ROCK[i]; r.t += dt; const k = Math.min(1, r.t / r.life);
    const p = r.from.clone().lerp(r.to, k); r.b.pivot.position.set(p.x, p.y / YS - 8, p.z); r.b.face(G.yaw);
    flashLight(p.x, -p.z, p.y / YS, 1.0, 0.6, 0.2, 180, 0.03);
    if (k >= 1) {
      r.b.dispose(); ROCK.splice(i, 1);
      explosion(r.to.x, -r.to.z, r.to.y / YS, 130, 150, r.best);
    }
  }
}
function explosion(x, y, h, dmg, rad, direct) {
  // a blast in your face reads as a wall of pixels: close ones keep the flash and shake, not the sprite
  const near = Math.hypot(x - G.pos.x, y - G.pos.y);
  if (near > 110) addFx('MISL', 'BCD', x, y, h - 20, 0.08, near < 260 ? 1.1 : 1.6);
  audio.play(Math.random() < 0.5 ? 'explode1' : 'explode2', { vol: 1, pan: panOf(x, y) });
  flashLight(x, y, h, 2.2, 1.3, 0.5, 520, 0.45);
  G.shake = Math.max(G.shake, 0.9); G.hitstop = 0.05;
  if (direct && direct.kind === 'mon') damageMon(direct.obj, dmg, direct.h, WP.rocket, true);
  if (direct && direct.kind === 'proj') { explodeBall(direct.obj, false); score(25, true); }
  if (direct && direct.kind === 'pick') shootPickup(direct.obj);
  if (direct && direct.kind === 'branch') openBranch();
  for (const e of EN) if (e.alive && (!direct || e !== direct.obj)) {
    const d = Math.hypot(e.x - x, e.y - y); if (d < rad && visibleFrom(x, y, e)) damageMon(e, dmg * (1 - d / rad), null, WP.rocket, true);
  }
  for (const p of PK) if (p.alive && p.P.barrel && Math.hypot(p.x - x, p.y - y) < rad * 0.8 && (!direct || p !== direct.obj)) setTimeout(() => p.alive && shootPickup(p), 120);
  for (let k = 0; k < 10; k++) gib(x, y, h, false);
}
const visibleFrom = (x, y, e) => clearLine(x, y, e.x, e.y);
function damageMon(e, dmg, h, P, blast) {
  if (!e.alive) return;
  if (e.D.boss) { bossHit(e, dmg, h, P, blast); return; }
  // head shots: the top fifth of the sprite
  let head = false;
  if (h && h.py < h.h * 0.2 && P.pellets === 1 && !blast) { dmg *= 1.6; head = true; }
  e.hp -= dmg; e.flash = 1; G.hitstop = Math.max(G.hitstop, P === WP.shotgun ? 0.035 : 0.02);
  const fl = G.L.floorAt(e.x, e.y) ?? 0;
  const hp = h ? h.point : toWorld(e.x, e.y, fl + 32);
  addFx('BLUD', 'ABC', hp.x, -hp.z, hp.y / YS - 8, 0.07, 1, 0);
  for (let k = 0; k < (P === WP.shotgun ? 1 : 2); k++) gib(-hp.z * 0 + hp.x, -hp.z, hp.y / YS, true);
  if (e.hp <= 0) {
    e.alive = false; e.deadT = 0; G.kills++;
    e.gib = !!e.D.gib && (blast || dmg > 40 || e.hp < -e.D.hp);
    audio.play(e.gib ? 'dsslop' : pick(e.D.die), { vol: 0.9, pan: panOf(e.x, e.y) });
    if (e.gib) for (let k = 0; k < 14; k++) gib(e.x, e.y, fl + 30, false);
    score(e.D.score * (head ? 1.5 : 1));
    if (G.comboT > 0) G.combo = Math.min(8, G.combo + 1); G.comboT = 2.6;
    return;
  }
  if (Math.random() < e.D.pain || head) { e.painT = 0.22; if (e.state === 'wind') { e.state = 'aim'; e.cool = rnd(0.6, 1.2); } audio.play(e.D.painS, { vol: 0.6, pan: panOf(e.x, e.y) }); }
}
function gib(x, y, h, small) {
  const b = new Billboard('BLUD', { scale: small ? rnd(0.5, 0.8) : rnd(0.8, 1.4) }); b.set('BLUD', pick(['A', 'B', 'C']), 0); G.L.root.add(b.pivot);
  const a = rnd(0, Math.PI * 2), sp = small ? rnd(30, 90) : rnd(80, 220);
  GIB.push({ b, x, y, h, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vh: rnd(80, 260), t: 0 });
}
function updateGibs(dt) {
  for (let i = GIB.length - 1; i >= 0; i--) {
    const g = GIB[i]; g.t += dt; g.vh -= 640 * dt;
    const nx = g.x + g.vx * dt, ny = g.y + g.vy * dt; if (clearLine(g.x, g.y, nx, ny)) { g.x = nx; g.y = ny; } else { g.vx *= -0.3; g.vy *= -0.3; }
    g.h += g.vh * dt; const fl = G.L.floorAt(g.x, g.y) ?? -1e4;
    if (g.h < fl) { g.h = fl; g.vh = 0; g.vx *= 0.5; g.vy *= 0.5; }
    g.b.pivot.position.set(g.x, g.h, -g.y); g.b.face(G.yaw);
    if (g.t > 1.6) { g.b.dispose(); GIB.splice(i, 1); }
  }
}
function shootPickup(p) {
  if (!p.alive) return;
  if (p.P.barrel) {
    p.alive = false; const fl = G.L.floorAt(p.x, p.y) ?? 0; p.b.dispose();
    // a barrel going up in your face is a wall of pixels: close ones keep the flash, shake and sound, not the sprite
    if (Math.hypot(p.x - G.pos.x, p.y - G.pos.y) > 140) addFx('BEXP', 'CDE', p.x, p.y, fl, 0.09, 1.3);
    explosionNoDirect(p.x, p.y, fl + 24); return;
  }
  p.alive = false; p.b.dispose();
  if (p.P.w) giveWeapon(p.P.w); else heal(p.P.hp);
  score(50, true);
}
function explosionNoDirect(x, y, h) { audio.play('dsbarexp', { vol: 1, pan: panOf(x, y) }); explosion(x, y, h, 120, 160, null); }
function openBranch() {
  if (!G.branch || G.branch.open) return;
  G.branch.open = true; G.branchTaken = true;
  audio.play('dsswtchn', { vol: 1 }); say('North Route Open', 1.8);
  const d = G.L.doors.find(d => Math.hypot(d.cx - G.branch.door[0], d.cy - G.branch.door[1]) < 90); if (d) { d.target = 1; audio.play('dsdoropn'); }
  score(500, true);
}
function score(n, flat) {
  G.score += Math.round(flat ? n : n * G.combo);
  if (G.score > G.best) { G.best = G.score; }
}
function say(t, dur, sub) { if (sub) { G.sub = t; G.subT = dur; } else { G.msg = t; G.msgT = dur; } }

// ---------- boss: The Warden (Freedoom's armoured skull knight) ----------
// Weak points sit on the sprite in its own pixels: the two green shoulder pods, then the skull.
const WEAKS = {};
const WEAK = WEAKS.BOSS = [[{ x: 0.16, y: 0.28, r: 0.13 }, { x: 0.84, y: 0.28, r: 0.13 }], [{ x: 0.5, y: 0.1, r: 0.13 }], [{ x: 0.5, y: 0.1, r: 0.12 }, { x: 0.5, y: 0.42, r: 0.13 }]];
// weak points are placed on the standing frame (A1), so they stay pinned to his body while other frames change size
// Stage 2 spider tank: the two glowing pods, then the turret, then turret and core
WEAKS.SPID = [[{ x: 0.37, y: 0.68, r: 0.06 }, { x: 0.63, y: 0.68, r: 0.06 }], [{ x: 0.5, y: 0.12, r: 0.07 }], [{ x: 0.5, y: 0.12, r: 0.06 }, { x: 0.5, y: 0.42, r: 0.07 }]];
// Stage 3 annihilator: the two claws, then the twin barrels, then the face
WEAKS.CYBR = [[{ x: 0.12, y: 0.72, r: 0.13 }, { x: 0.87, y: 0.6, r: 0.13 }], [{ x: 0.39, y: 0.5, r: 0.11 }, { x: 0.62, y: 0.5, r: 0.11 }], [{ x: 0.53, y: 0.37, r: 0.12 }]];
const weakSet = e => WEAKS[e.type] || WEAK;
function weakWorld(e, w) {
  const [, , fw, fh, lo, to] = SPR.fam[e.type].map['A1'].r, sc = e.D.scale, fl = G.L.floorAt(e.x, e.y) ?? 0;
  const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), G.yaw - Math.PI / 2);
  return toWorld(e.x, e.y, fl + e.z + (to - w.y * fh) * sc).addScaledVector(right, (-lo + w.x * fw) * sc);
}
const weakRad = (e, w) => w.r * SPR.fam[e.type].map['A1'].r[2] * e.D.scale;
function startBoss() {
  const B = G.stage.boss; audio.song('boss', 'music/boss.mp3');
  say(B.caption, 3); G.state = 'boss';
  const e = spawnMonster(B.type || 'BOSS', B.at[0], B.at[1], 0, true);
  e.cool = 2.2; G.bossObj = { e, phase: 0, phaseHp: B.hp.slice(), max: B.hp.reduce((a, b) => a + b), hp: B.hp.reduce((a, b) => a + b), weak: weakSet(e)[0].map(w => ({ ...w, hp: B.hp[0] / weakSet(e)[0].length })), t: 0, adds: 0 };
  audio.play(e.D.sight[0], { vol: 1 });
  G.wantYaw = Math.atan2(B.at[1] - G.pos.y, B.at[0] - G.pos.x);
  // supplies at the edge of the pit
  // supplies where the camera can see (and shoot) them: the old medkit spot sat behind the rock slab
  const seen = (cands) => cands.find(([x, y]) => visible(x, y, (G.L.floorAt(x, y) ?? 0) + 12) && visible(x, y, (G.L.floorAt(x, y) ?? 0) + 4)) || cands[cands.length - 1];
  for (const [kind, cands] of B.supplies || [['chaingun', [[1360, 1060], [1400, 1040], [1330, 1000]]], ['medi', [[1580, 1060], [1540, 1030], [1620, 1100], [1500, 1010]]]]) addPickup(kind, ...seen(cands));
}
function bossHit(e, dmg, h, P, blast) {
  const BO = G.bossObj; if (!BO || BO.trans > 0) return;
  let weak = null;
  if (h) for (const w of BO.weak) if (w.hp > 0) { const c = weakWorld(e, w); if (Math.hypot(h.point.x - c.x, (h.point.y - c.y) / YS, h.point.z - c.z) < weakRad(e, w) * 1.15) weak = w; }
  const d = weak ? dmg * 1.0 : dmg * 0.12 * (blast ? 2 : 1);
  if (weak) { weak.hp -= d; weak.flash = 1; audio.play('dsmetal', { vol: 0.5, rate: 0.8 }); if (weak.hp <= 0) { audio.play('dsbarexp', { vol: 1 }); G.shake = 1; for (let k = 0; k < 10; k++) gib(e.x, e.y, (G.L.floorAt(e.x, e.y) ?? 0) + 90, false); score(800, true); } }
  BO.hp -= d; e.flash = Math.max(e.flash, weak ? 0.45 : 0.18); // a light, short tint: a full one kept him pink all fight G.hitstop = Math.max(G.hitstop, 0.02);
  if (BO.weak.every(w => w.hp <= 0)) nextBossPhase();
}
function nextBossPhase() {
  const BO = G.bossObj, B = G.stage.boss; BO.phase++;
  if (BO.phase >= B.hp.length) { bossDeath(); return; }
  BO.trans = 1.6; audio.play(BO.e.D.sight[0], { vol: 1, rate: 0.85 }); G.shake = 1.2;
  say((B.lines || ['The Warden Is Enraged', 'Finish It!'])[BO.phase - 1], 2, true);
  const WS = weakSet(BO.e)[BO.phase]; BO.weak = WS.map(w => ({ ...w, hp: B.hp[BO.phase] / WS.length }));
  const sp = B.spots[BO.phase % B.spots.length]; BO.e.tx = sp[0]; BO.e.ty = sp[1]; BO.e.state = 'walk'; BO.e.t = -1;
  // lost souls join from phase two
  for (let k = 0; k < (BO.phase === 1 ? 1 : 2); k++) setTimeout(() => { if (G.bossObj) spawnMonster(B.adds || 'SKUL', sp[0] + rnd(-160, 160), sp[1] + rnd(-160, 160), 0, true); }, 900 + k * 700);
}
function bossDeath() {
  const BO = G.bossObj, e = BO.e; e.alive = false; e.deadT = 0; G.kills++;
  audio.play(e.D.die[0], { vol: 1 }); G.slow = 0.35; G.shake = 1.5;
  for (let k = 0; k < 6; k++) setTimeout(() => { const fl = G.L.floorAt(e.x, e.y) ?? 0; explosion(e.x + rnd(-50, 50), e.y + rnd(-50, 50), fl + rnd(20, 110), 0, 1, null); }, k * 260);
  score(e.D.score, true);
  for (const m of EN) if (m.alive && m !== e) damageMon(m, 999, null, WP.rocket, true);
  for (const p of PR) if (p.alive) explodeBall(p, false);
  G.state = 'won'; G.wonT = 0;
}
function updateBoss(dt) {
  const BO = G.bossObj; if (!BO || G.state !== 'boss') return;
  BO.t += dt; if (BO.trans > 0) BO.trans -= dt;
  const e = BO.e;
  // the camera strafes a little each phase to keep it moving
  const off = Math.sin(BO.t * 0.5) * 20;
  G.wantYaw = Math.atan2(e.y - G.pos.y, e.x - G.pos.x) + off * 0.002;
  const bh = (G.L.floorAt(e.x, e.y) ?? 0) + 40 * e.D.scale;
  G.wantPitch = Math.atan2((bh - G.eye) * YS, Math.hypot(e.x - G.pos.x, e.y - G.pos.y));
  if (e.alive && e.state === 'aim' && BO.trans <= 0) e.cool -= dt * (BO.phase >= 1 ? 0.6 : 0);
}

// ---------- effects ----------
function updateFx(dt) {
  for (let i = FX.length - 1; i >= 0; i--) {
    const f = FX[i]; f.t += dt; const k = Math.floor(f.t / f.rate);
    if (k >= f.letters.length) { f.b.dispose(); FX.splice(i, 1); continue; }
    f.b.set(f.b.fam, f.letters[k], 0); f.b.face(G.yaw);
  }
  for (const p of PK) if (p.alive) {
    p.t += dt; const fl = G.L.floorAt(p.x, p.y) ?? 0;
    if (p.P.barrel) p.b.set('BAR1', Math.floor(p.t * 3) % 2 ? 'B' : 'A', 0);
    p.b.pivot.position.set(p.x, fl + (p.P.barrel ? 0 : 6 + Math.sin(p.t * 3) * 3), -p.y); p.b.face(G.yaw);
    p.b.mat.uniforms.flash.value.setScalar(p.P.barrel ? 0 : 0.08 + 0.08 * Math.sin(p.t * 6));
  }
}

// ---------- game flow ----------
function resetRun(carry) {
  for (const a of [EN, PR, FX, PK, GIB, ROCK]) { for (const o of a) o.b && o.b.dispose(); a.length = 0; }
  for (const d of G.L.doors) { d.target = 0; d.h = 0; d.group.position.y = 0; }
  for (const t of G.L.lifts) { t.y = t.target = t.low - t.top; t.group.position.y = t.y; }
  Object.assign(G, { hp: 100, score: 0, combo: 1, comboT: 0, kills: 0, shots: 0, hits: 0, taken: 0, route: '', weapons: ['pistol'], wpn: 'pistol', ammo: { pistol: 0 }, mag: { pistol: 6 },
    reloadT: 0, fireT: 0, clearSaid: false, queued: 0, bossObj: null, slow: 1, branch: null, branchTaken: false, liftRide: null, continues: 0 });
  // the next stage keeps your score, guns, ammo and health (topped up to 60)
  if (carry) Object.assign(G, { score: carry.score, weapons: carry.weapons, wpn: carry.wpn, ammo: carry.ammo, mag: carry.mag, hp: Math.max(60, carry.hp) });
  G.legs = G.stage.legs.slice(); G.leg = 0;
  placeCamera(G.stage.start, G.stage.startLook);
}
async function startGame(i = 0, carry = null) {
  if (stageBusy) return;
  audio.init(); if (audio.ctx.state === 'suspended') audio.ctx.resume();
  hideMenus(); await goStage(i);
  resetRun(carry);
  audio.song(G.stage.music, `music/${G.stage.music}.mp3`);
  if (JK.ready) startCut('intro'); else { G.state = 'intro'; G.introT = 0; say(`${G.stage.title}: ${G.stage.name}`, 3.2); }
  cap(`${G.stage.title}: ${G.stage.name}`);
}
function showContinue() { setTimeout(() => { if (G.state === 'dead') { if (G.bot) { doContinue(); return; } $('cont').classList.add('on'); } }, 1400); }
function doContinue() {
  $('cont').classList.remove('on'); G.hp = 100; G.continues++; G.score = Math.floor(G.score * 0.5); audio.duck(false);
  G.state = G.bossObj ? 'boss' : (G.stop ? 'stop' : 'move');
  for (const p of PR) if (p.alive) explodeBall(p, false);
  for (const e of EN) if (e.alive && e.state === 'wind') { e.state = 'aim'; e.cool = 1.5; }
}
function tally() {
  const acc = G.shots ? G.hits / G.shots : 0;
  const pts = G.score + Math.round(acc * 5000) + Math.max(0, 3000 - G.taken * 15) - G.continues * 2000;
  const rank = pts > 26000 ? 'S' : pts > 19000 ? 'A' : pts > 13000 ? 'B' : pts > 8000 ? 'C' : 'D';
  const best = Math.max(+(localStorage.getItem('erebus.best') || 0), pts); localStorage.setItem('erebus.best', best);
  G.stagePts = pts;
  const next = G.stageI + 1 < STAGES.length;
  if (next) localStorage.setItem('erebus.unlocked', Math.max(unlocked(), G.stageI + 2));
  $('bNext').style.display = next ? '' : 'none'; $('bAgain').classList.toggle('primary', !next);
  $('tallyTitle').textContent = next ? `${G.stage.title} Clear` : 'Erebus Cleared';
  $('tallyRows').innerHTML = [
    ['Kills', G.kills], ['Accuracy', Math.round(acc * 100) + '%'],
    ['Damage Taken', G.taken], ['Continues', G.continues], ['Score', pts.toLocaleString()], ['Best', best.toLocaleString()],
  ].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
  $('rank').textContent = rank; $('tally').classList.add('on'); G.state = 'tally';
  cap('Stage Clear: Rank ' + rank);
  if (SHOWCASE) setTimeout(() => { $('tally').classList.remove('on'); startGame(next ? G.stageI + 1 : 0, next ? carryOf() : null); }, 6000);
}
const carryOf = () => ({ score: G.stagePts || G.score, weapons: G.weapons.slice(), wpn: G.wpn, ammo: { ...G.ammo }, mag: { ...G.mag }, hp: G.hp });
function hideMenus() { for (const id of ['title', 'cont', 'tally', 'pause', 'settings', 'how', 'changes', 'cred']) $(id).classList.remove('on'); }
function cap(t) { if (SHOWCASE && parent !== window) parent.postMessage({ jssCap: t }, '*'); }

// ---------- bot (showcase attract mode and QA) ----------
function botThink(dt) {
  if (!G.bot) return;
  G.botT = (G.botT || 0) - dt;
  const WPn = WP[G.wpn];
  if (G.mag[G.wpn] === 0 && G.reloadT <= 0) { G.mouse.inside = false; G.trigger = true; fire(); G.trigger = false; G.mouse.inside = true; return; }
  // targets: projectiles first, then winding attackers, the branch lock, pickups, then anyone
  let tgt = null, sc = -1e9;
  const proj = (v) => { const p = v.clone().project(cam); return p.z < 1 && Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 ? { x: (p.x + 1) / 2, y: (1 - p.y) / 2 } : null; };
  for (const p of PR) if (p.alive) { const s = proj(toWorld(p.x, p.y, p.h - 4)); if (s) { const v = 1000 - Math.hypot(p.x - G.pos.x, p.y - G.pos.y); if (v > sc) { sc = v; tgt = s; } } }
  if (G.bossObj && G.bossObj.e.alive && !tgt) {
    const e = G.bossObj.e, w = G.bossObj.weak.find(w => w.hp > 0);
    if (w) tgt = proj(weakWorld(e, w));
  }
  for (const e of EN) if (e.alive && !e.D.boss && e.state !== 'appear') {
    if (tgt && G.bossObj && !['wind', 'charge', 'rush'].includes(e.state)) continue; // in a boss fight, adds only matter when they attack
    const fl = G.L.floorAt(e.x, e.y) ?? 0; const s = proj(toWorld(e.x, e.y, fl + e.z + e.D.ht * 0.6)); if (!s) continue;
    const v = (e.state === 'wind' ? 500 : 0) + (e.state === 'charge' || e.state === 'rush' ? 600 : 0) - Math.hypot(e.x - G.pos.x, e.y - G.pos.y) * 0.3;
    if (v > sc && !tgt?.proj) { sc = v; tgt = s; }
  }
  if (!tgt && G.branch && !G.branch.open && G.stop && G.stopT > 1.5 && (G.botRoute ?? Math.random() < 0.5)) { G.botRoute = true; tgt = proj(toWorld(G.branch.at[0], G.branch.at[1], (G.L.floorAt(...G.branch.at) ?? 0) + G.branch.h)); }
  if (!tgt) for (const p of PK) if (p.alive && !p.P.barrel) { const s = proj(toWorld(p.x, p.y, (G.L.floorAt(p.x, p.y) ?? 0) + 14)); if (s) { tgt = s; break; } }
  if (tgt) {
    G.bm = G.bm || { x: 0.5, y: 0.5 };
    G.bm.x = damp(G.bm.x, tgt.x, 14, dt); G.bm.y = damp(G.bm.y, tgt.y, 14, dt);
    G.mouse.x = G.bm.x + rnd(-0.004, 0.004); G.mouse.y = G.bm.y + rnd(-0.004, 0.004);
    if (Math.hypot(G.bm.x - tgt.x, G.bm.y - tgt.y) < 0.02 && G.botT <= 0) { fire(); G.botT = WPn.auto ? 0 : rnd(0.05, 0.2); }
  }
}

// ---------- input ----------
canvas.parentElement.addEventListener('mousemove', e => { if (G.bot && !SHOWCASE) G.bot = false; G.mouse.x = e.clientX / W; G.mouse.y = e.clientY / H; G.mouse.inside = true; });
document.addEventListener('mouseleave', () => { G.mouse.inside = false; });
document.addEventListener('mouseenter', () => { G.mouse.inside = true; });
addEventListener('mousedown', e => {
  if (e.target.closest('button, .menu')) return;
  if (G.state === 'title') return;
  if (G.state === 'cut') { if (CUT.t > 0.6) CUT.skip = true; return; }
  if (e.button === 2) { startReload(); return; }
  if (e.button === 0) { G.mouse.x = e.clientX / W; G.mouse.y = e.clientY / H; G.trigger = true; fire(); }
});
addEventListener('mouseup', e => { if (e.button === 0) G.trigger = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (G.state === 'move' || G.state === 'stop' || G.state === 'boss') cycleWeapon(e.deltaY > 0 ? 1 : -1); });
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (document.querySelector('.menu.on') && k !== 'escape' && k !== 'p') return;
  if (k === 'r') startReload();
  if (k === 'q') cycleWeapon(1);
  if (k >= '1' && k <= '4') { const w = ORDER[+k - 1]; if (G.weapons.includes(w)) switchTo(w); }
  if (k === 'escape' || k === 'p') togglePause();
});
function togglePause() {
  if (sheet()) return;
  if (['move', 'stop', 'boss'].includes(G.state)) { G.paused = !G.paused; $('pause').classList.toggle('on', G.paused); audio.duck(G.paused); }
}
// menu wiring
$('bRestart').onclick = () => { G.paused = false; hideMenus(); audio.duck(false); startGame(G.stageI); };
/* 0.6.0 sheets (Settings, How To Play, What's New, Credits) open over the title or the pause screen; Back or Esc closes the one on top */
const SHEETS = ['settings', 'how', 'changes', 'cred'];
function sheet() { const id = SHEETS.find(i => $(i).classList.contains('on')); if (!id) return false; $(id).classList.remove('on'); return true; }
window.__sheet = sheet;
document.addEventListener('click', e => { const o = e.target.closest && e.target.closest('[data-open]'); if (o) { sheet(); const s = $(o.dataset.open); s.classList.add('on'); s.querySelector('.scroll').scrollTop = 0; syncSettings(); for (const c of s.querySelectorAll('canvas[data-spr]')) sprTo(c); } else if (e.target.closest && e.target.closest('[data-back]')) sheet(); });
function sprTo(c) { const F = SPR.fam[c.dataset.spr]; if (!F) return; const r = Object.values(F.map)[0].r; c.width = r[2]; c.height = r[3]; c.getContext('2d').drawImage(F.img, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]); }
const CHANGES = [['0.6.0 New Menus And HUD', 'Stages are blast doors on the title screen: up if you can play it, shut until you clear the one before', 'How To Play, Settings, What\'s New and Credits have their own screens', 'The guns you carry show as pictures above your ammo', 'No more red flash over the whole screen when you are hit: your health plate flares instead', 'Restart Stage on the pause screen', 'Arrow keys and Enter work in every menu'],
  ['0.5.1', 'The pointer stays visible on menus'], ['0.5.0 Two New Stages', 'Deep Vault and Sludge Works, each with its own boss', 'Your score, guns and ammo carry over to the next stage']];
const CREDITS_HTML = [['Levels, Sprites And World Sounds', ['Freedoom 0.13.0, by the contributors to the Freedoom project. BSD 3-Clause licence, copyright 2001-2024.']],
  ['Music', ['Title: Battle Music, by jonasblakewood', 'Stage 1: Thrash Metal, by alex-morgan', 'Stage 2: Fight Music, by jonasblakewood', 'Stage 3: Intense Metal: Fast And Strong, by strawberry_candy', 'Boss: Action Heavy Metal: Burning Up, by strawberry_candy', 'All from Pixabay, under the Pixabay Content License.']],
  ['Gun And Explosion Sounds', ['Pole Position Production, BluezoneCorp, David Dumais, Rescopic Sound']],
  ['Typefaces', ['Metal Mania (Open Window) and Saira Condensed (Omnibus-Type), SIL Open Font License']],
  ['Code', ['three.js, MIT licence', 'Game by Jakey Snakey Studios']]].map(c => `<h4>${c[0]}</h4>` + c[1].map(x => `<p>${x}</p>`).join('')).join('');
$('chgB').innerHTML = CHANGES.map(c => `<h4>${c[0]}</h4>` + c.slice(1).map(x => `<p>${x}</p>`).join('')).join('');
$('credB').innerHTML = CREDITS_HTML;
$('bResume').onclick = () => togglePause();
$('pz').onclick = () => { if (!G.paused) togglePause(); };
$('bQuit').onclick = () => { G.paused = false; hideMenus(); toTitle(); };
$('bCont').onclick = () => doContinue();
$('bGiveUp').onclick = () => { hideMenus(); toTitle(); };
$('bAgain').onclick = () => startGame(G.stageI);
$('bNext').onclick = () => startGame(G.stageI + 1, carryOf());
$('bTitle').onclick = () => { hideMenus(); toTitle(); };
function toTitle() { G.state = 'title'; audio.song('title', 'music/title.mp3'); resetRun(); syncStageSelect(); $('title').classList.add('on'); }
function syncSettings() {
  for (const b of document.querySelectorAll('[data-set]')) { const k = b.dataset.set; b.textContent = SET[k] ? 'On' : 'Off'; b.classList.toggle('off', !SET[k]); }
}
for (const b of document.querySelectorAll('[data-set]')) b.onclick = () => { SET[b.dataset.set] = !SET[b.dataset.set]; saveSet(); syncSettings(); };
window.addEventListener('pointerdown', () => { audio.init(); if (audio.ctx.state === 'suspended') audio.ctx.resume(); if (G.state === 'title' && !audio.musicName) audio.song('title', 'music/title.mp3'); }, { once: false });

// ---------- HUD ----------
function hudPic(name, x, y, s) { const r = HUDR[name]; if (!r) return 0; hx.drawImage(HUDIMG, r[0], r[1], r[2], r[3], x, y, r[2] * s, r[3] * s); return r[2] * s; }
function hudNum(n, x, y, s, align = 'right', pct = false) {
  const str = String(Math.max(0, Math.floor(n))); let w = 0; for (const c of str) w += (HUDR['STTNUM' + c]?.[2] || 14) * s; if (pct) w += (HUDR.STTPRCNT?.[2] || 14) * s;
  let cx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  /* 0.6.0: the original digits are dark red on near black; lifted so they read at a glance */
  const of = hx.filter; hx.filter = 'brightness(2.1) saturate(.8)';
  for (const c of str) cx += hudPic('STTNUM' + c, cx, y, s);
  if (pct) hudPic('STTPRCNT', cx, y, s);
  hx.filter = of || 'none';
}
function drawWeapon(s) {
  if (!SET.gun || !['move', 'stop', 'boss', 'won', 'intro'].includes(G.state)) return;
  const P = WP[G.wpn], F = SPR.fam[P.fam], FF = SPR.fam[P.flash]; if (!F) return;
  // 320x200 screen space, 4:3 area centred; the gun drifts toward the aim point
  const sx = H / 200 * 0.72 * (P.big || 1), sy = sx; const ox = W / 2 - 160 * sx + (G.mouse.x - 0.5) * W * 0.2;
  let dy = 0;
  if (G.swapT > 0) dy = Math.min(1, G.swapT / 0.18) * 90;
  if (G.reloadT > 0) { const k = 1 - G.reloadT / P.reload; dy = Math.sin(Math.min(1, k) * Math.PI) * 70; }
  const bob = G.state === 'move' ? Math.abs(Math.sin(G.time * 7)) * 6 : 0;
  const t = 1 - G.fireT / P.rate;
  const firing = G.fireT > 0 && t < 1;
  const letter = firing ? P.fire[Math.min(P.fire.length - 1, Math.floor(t * P.fire.length))] : 'A';
  const fr = F.map[letter + '0'] || F.map['A0']; if (!fr) return;
  const draw = (Fam, f, extraY = 0) => { const [x, y, w, h, lo, to] = f.r; hx.drawImage(Fam.img, x, y, w, h, ox + (1 - lo) * sx + Math.sin(G.time * 3.5) * 3 * (G.state === 'move'), (32 - to + dy + bob + extraY + G.kick * (P.kick || 6)) * sy + (H - 200 * sy), w * sx, h * sy); };
  if (G.flashT > 0 && FF) { const fl = P.flashL ? P.flashL[G.flashT > 0.045 ? 0 : 1] : G.wpn === 'rocket' ? 'ABCD'[Math.floor((0.09 - G.flashT) / 0.09 * 3)] || 'A' : 'A'; const ff = FF.map[fl + '0'] || FF.map['A0']; if (ff) draw(FF, ff); }
  draw(F, fr);
}
function drawHud(dt) {
  hx.clearRect(0, 0, W, H);
  const s = Math.max(1.5, H / 260);
  if (G.state === 'title' || G.state === 'load') return;
  if (G.state === 'cut' || CUT.bars > 0) drawBars();
  if (G.state === 'cut') { drawMsgs(); return; }
  drawWeapon(s);
  // attack warnings: a closing ring on anyone about to fire
  for (const r of RINGS) {
    const e = r.e, fl = G.L.floorAt(e.x, e.y) ?? 0, p = toWorld(e.x, e.y, fl + e.z + e.D.ht * 0.55 * (e.D.scale || 1)).project(cam);
    if (p.z > 1) continue; const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H, k = r.t / r.life;
    hx.strokeStyle = `rgba(255,${Math.floor(200 * (1 - k))},0,0.95)`; hx.lineWidth = 3 + k * 2;
    hx.beginPath(); hx.arc(x, y, (1 - k) * H * 0.12 + H * 0.03, 0, Math.PI * 2); hx.stroke();
  }
  // boss weak points
  const BO = G.bossObj;
  if (BO && BO.e.alive && BO.e.b.cur && !(BO.trans > 0)) {
    const e = BO.e;
    for (const w of BO.weak) if (w.hp > 0) {
      const p = weakWorld(e, w).project(cam); if (p.z > 1) continue;
      const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H, pulse = 0.5 + 0.5 * Math.sin(G.time * 8);
      hx.strokeStyle = `rgba(120,255,90,${0.55 + pulse * 0.4})`; hx.lineWidth = 3;
      const rr = H * 0.035 + pulse * 4; hx.beginPath(); hx.arc(x, y, rr, 0, Math.PI * 2); hx.stroke();
      hx.beginPath(); hx.moveTo(x - rr - 8, y); hx.lineTo(x - rr + 4, y); hx.moveTo(x + rr - 4, y); hx.lineTo(x + rr + 8, y); hx.stroke();
    }
    // boss bar
    const bw = Math.min(W * 0.5, 640), bx = (W - bw) / 2, by = H * 0.06;
    hx.fillStyle = 'rgba(0,0,0,0.6)'; hx.fillRect(bx - 3, by - 3, bw + 6, 18);
    hx.fillStyle = '#7a0d06'; hx.fillRect(bx, by, bw, 12);
    hx.fillStyle = '#e8371b'; hx.fillRect(bx, by, bw * Math.max(0, BO.hp / BO.max), 12);
    hx.font = `800 ${Math.round(H * 0.024)}px "Saira Condensed"`; hx.fillStyle = '#f3d9a0'; hx.textAlign = 'center'; hx.fillText(G.stage.boss.caption.replace(/^Boss: /, ''), W / 2, by - 8);
  }
  // branch lock marker
  if (G.branch && !G.branch.open && G.stop) {
    const p = toWorld(G.branch.at[0], G.branch.at[1], (G.L.floorAt(...G.branch.at) ?? 0) + G.branch.h).project(cam);
    if (p.z < 1) { const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H, pulse = 0.5 + 0.5 * Math.sin(G.time * 7);
      hx.strokeStyle = `rgba(255,210,60,${0.6 + pulse * 0.4})`; hx.lineWidth = 3; const rr = Math.max(22, H * 0.035) + pulse * 5;
      hx.strokeRect(x - rr, y - rr, rr * 2, rr * 2); hx.font = `800 ${Math.round(H * 0.022)}px "Saira Condensed"`; hx.fillStyle = '#ffd23c'; hx.textAlign = 'center'; hx.fillText('Lock', x, y - rr - 8); }
  }
  // crosshair
  if (SET.crosshair && ['move', 'stop', 'boss'].includes(G.state) && !(G.bot && SHOWCASE && false)) {
    const x = G.mouse.x * W, y = G.mouse.y * H, r = Math.max(10, H * 0.018) + G.kick * 6;
    hx.strokeStyle = G.reloadT > 0 ? 'rgba(255,255,255,0.35)' : '#ff3b1f'; hx.lineWidth = 2.5;
    hx.beginPath(); hx.moveTo(x - r, y); hx.lineTo(x - r * 0.35, y); hx.moveTo(x + r * 0.35, y); hx.lineTo(x + r, y); hx.moveTo(x, y - r); hx.lineTo(x, y - r * 0.35); hx.moveTo(x, y + r * 0.35); hx.lineTo(x, y + r); hx.stroke();
    hx.fillStyle = '#ffd23c'; hx.fillRect(x - 1.5, y - 1.5, 3, 3);
    if (G.hitMark > 0) { const m = r * 0.9, a = Math.min(1, G.hitMark / 0.08); hx.strokeStyle = `rgba(255,255,255,${a})`; hx.lineWidth = 2.5; hx.beginPath(); hx.moveTo(x - m, y - m); hx.lineTo(x - m * 0.45, y - m * 0.45); hx.moveTo(x + m, y - m); hx.lineTo(x + m * 0.45, y - m * 0.45); hx.moveTo(x - m, y + m); hx.lineTo(x - m * 0.45, y + m * 0.45); hx.moveTo(x + m, y + m); hx.lineTo(x + m * 0.45, y + m * 0.45); hx.stroke(); }
  }
  // status: two tight plates that hug what they show (Jacob, Review 1: less wasted space)
  const k = s * 0.78, pad = Math.round(H * 0.018), m = 4 * k;
  const flare = G.hurtT > 0 ? [`rgba(255,60,30,${Math.min(1, G.hurtT * 2.4)})`, 5] : G.pickT > 0 ? [`rgba(255,205,70,${Math.min(1, G.pickT * 3)})`, 4] : null;   /* 0.6.0: a hit flares the health plate, a pickup turns it gold; the picture itself is never tinted */
  const plate = (x, y, w, h, left) => {
    const c = h * 0.32; hx.beginPath();
    if (left) { hx.moveTo(x, y); hx.lineTo(x + w - c, y); hx.lineTo(x + w, y + c); hx.lineTo(x + w, y + h); hx.lineTo(x, y + h); }
    else { hx.moveTo(x + c, y); hx.lineTo(x + w, y); hx.lineTo(x + w, y + h); hx.lineTo(x, y + h); hx.lineTo(x, y + c); }
    hx.closePath(); hx.fillStyle = 'rgba(10,5,3,0.74)'; hx.fill(); const f = left && flare; hx.strokeStyle = f ? f[0] : 'rgba(255,140,60,0.7)'; hx.lineWidth = (f ? f[1] : 1.5) * Math.max(1, H / 1080); hx.stroke();
  };
  const numW = (n, sc, pct) => { let w = 0; for (const c of String(Math.max(0, Math.floor(n)))) w += (HUDR['STTNUM' + c]?.[2] || 14) * sc; return w + (pct ? (HUDR.STTPRCNT?.[2] || 14) * sc : 0); };
  // left: face, health number, health bar
  let face = 'STFST' + Math.min(4, Math.floor((100 - G.hp) / 20)) + (G.faceT > 0 ? '0' : String(Math.floor(G.time * 0.7) % 3));
  if (G.faceT > 0) face = 'STFOUCH' + Math.min(4, Math.floor((100 - G.hp) / 20));
  if (G.hp <= 0) face = 'STFDEAD0';
  const fr = HUDR[face] || [0, 0, 24, 29], fw = fr[2] * k, fh = fr[3] * k, ph = fh + 2 * m, py = H - pad - ph, bw = 58 * k;
  const lw = m + fw + 5 * k + Math.max(numW(G.hp, k, true), bw) + m * 2.2;
  plate(pad, py, lw, ph, true);
  hudPic(face, pad + m, py + m, k);
  const hx0 = pad + m + fw + 5 * k;
  hudNum(G.hp, hx0, py + m + 1 * k, k, 'left', true);
  const hp = Math.max(0, G.hp) / 100, bh = 4.5 * k, bY = py + ph - m - bh;
  hx.fillStyle = 'rgba(255,255,255,0.12)'; hx.fillRect(hx0, bY, bw, bh);
  hx.fillStyle = hp > 0.5 ? '#e8371b' : hp > 0.25 ? '#ff7a1a' : (Math.sin(G.time * 12) > 0 ? '#ffd23c' : '#e8371b'); hx.fillRect(hx0, bY, bw * hp, bh);
  // right: the magazine as bullets (a segmented bar for big magazines), count, reserve and gun name
  const P = WP[G.wpn], mag = G.mag[G.wpn] ?? 0, rel = G.reloadT > 0 ? 1 - G.reloadT / P.reload : -1;
  const shown = rel >= 0 ? Math.floor(P.mag * rel) : mag, few = P.mag <= 12;
  const pw = few ? 3.4 * k : 2.2 * k, pg = few ? 1.8 * k : 0.9 * k, segs = few ? P.mag : 20, pipsW = segs * (pw + pg) - pg;
  const nW = numW(P.mag, k, false), gf = `800 ${Math.max(13, Math.round(8.2 * k))}px "Saira Condensed"`; hx.font = gf;
  const rw = Math.max(m * 2.2 + pipsW + 6 * k + nW + m, m * 3.2 + hx.measureText(P.name + '  +000').width), rx = W - pad - rw;
  plate(rx, py, rw, ph, false);
  const pipH = few ? 12 * k : 9 * k, pipY = py + m + 2 * k, px0 = rx + m * 2.2;
  for (let i = 0; i < segs; i++) {
    const on = few ? i < shown : i < Math.ceil(shown / P.mag * segs);
    hx.fillStyle = on ? (rel >= 0 ? 'rgba(255,210,60,0.55)' : few ? '#f3c34a' : '#ff8a2a') : 'rgba(255,255,255,0.1)';
    hx.fillRect(px0 + i * (pw + pg), pipY + (few ? 0 : (12 - 9) * k), pw, pipH);
    if (few && on) { hx.fillStyle = 'rgba(255,255,255,0.35)'; hx.fillRect(px0 + i * (pw + pg), pipY, pw, 2 * k); }
  }
  hudNum(mag, rx + rw - m, py + m + 1 * k, k, 'right');
  hx.font = `800 ${Math.max(13, Math.round(8.2 * k))}px "Saira Condensed"`; hx.textBaseline = 'alphabetic';
  hx.textAlign = 'left'; hx.fillStyle = '#ecd3a0'; hx.fillText(rel >= 0 ? 'Reloading' : P.name, px0, py + ph - m);
  hx.textAlign = 'right'; hx.fillStyle = '#f3d9a0'; hx.fillText(G.wpn === 'pistol' ? '∞' : '+' + (G.ammo[G.wpn] ?? 0), rx + rw - m, py + ph - m);
  // score, top centre as on a cabinet; the combo sits under it only while one is running
  const big = (t, x, y, px, col) => { hx.font = `800 ${Math.round(px)}px "Saira Condensed"`; hx.lineJoin = 'round'; hx.lineWidth = Math.max(3, px * 0.14); hx.strokeStyle = 'rgba(0,0,0,0.85)'; hx.strokeText(t, x, y); hx.fillStyle = col; hx.fillText(t, x, y); };
  hx.textAlign = 'center'; const bossUp = BO && BO.e.alive, sx0 = bossUp ? W - pad : W / 2; if (bossUp) hx.textAlign = 'right';
  big(G.score.toLocaleString(), sx0, pad + H * 0.036, Math.max(24, H * 0.046), '#fff0cf');
  if (G.combo > 1) big('Combo X' + G.combo, sx0, pad + H * 0.071, Math.max(17, H * 0.028), '#ffb02e');
  // the guns you carry, as the pickups you grabbed, stacked over the ammo plate; the one in hand is lit
  if (G.weapons.length > 1) { const gh = H * 0.04, gw = gh * 2.3; let gy = py - gh - H * 0.012;
    for (const w of ORDER) { if (!G.weapons.includes(w) || w === G.wpn) continue; const F = SPR.fam[(PICK[w] || {}).fam]; hx.fillStyle = 'rgba(10,5,3,0.62)'; hx.fillRect(W - pad - gw, gy, gw, gh);
      if (F) { const r = Object.values(F.map)[0].r, q = Math.min(gw * 0.84 / r[2], gh * 0.8 / r[3]); hx.drawImage(F.img, r[0], r[1], r[2], r[3], W - pad - gw / 2 - r[2] * q / 2, gy + gh / 2 - r[3] * q / 2, r[2] * q, r[3] * q); }
      else { hx.font = `800 ${Math.max(13, Math.round(gh * 0.5))}px "Saira Condensed"`; hx.textAlign = 'center'; hx.fillStyle = '#ecd3a0'; hx.fillText(w === 'pistol' ? 'Magnum' : WP[w].name, W - pad - gw / 2, gy + gh * 0.68); }
      gy -= gh + H * 0.006; } }
  drawMsgs();
  const fa = G.state === 'fade' ? Math.min(1, G.fadeT / 0.4) : Math.max(0, (G.fadeIn || 0) / 0.5);
  if (fa > 0) { hx.fillStyle = `rgba(0,0,0,${fa})`; hx.fillRect(0, 0, W, H); }
}
function drawBars() {
  const b = CUT.bars * H * 0.11; hx.fillStyle = '#000'; hx.fillRect(0, 0, W, b); hx.fillRect(0, H - b, W, b);
  if (G.state === 'cut' && CUT.t > 0.6 && !G.bot) { hx.font = `800 ${Math.max(15, Math.round(H * 0.026))}px "Saira Condensed"`; hx.textAlign = 'right'; hx.fillStyle = '#f3d9a0'; hx.fillText('Shoot To Skip', W - H * 0.03, H - b * 0.4); }
}
function drawMsgs() {
  // big message and subtitle
  if (G.msgT > 0) {
    hx.globalAlpha = clamp(G.msgT * 2, 0, 1); hx.textAlign = 'center';
    hx.font = `${Math.round(H * 0.085)}px "Metal Mania"`; hx.lineWidth = 6; hx.strokeStyle = '#000'; hx.strokeText(G.msg, W / 2, H * 0.3);
    const gr = hx.createLinearGradient(0, H * 0.24, 0, H * 0.31); gr.addColorStop(0, '#ffe07a'); gr.addColorStop(0.5, '#ff7a1a'); gr.addColorStop(1, '#b3160b');
    hx.fillStyle = gr; hx.fillText(G.msg, W / 2, H * 0.3); hx.globalAlpha = 1;
  }
  if (G.subT > 0) {
    hx.globalAlpha = clamp(G.subT * 2, 0, 1); hx.textAlign = 'center'; hx.font = `800 ${Math.round(H * 0.034)}px "Saira Condensed"`;
    hx.lineWidth = 5; hx.strokeStyle = '#000'; hx.strokeText(G.sub, W / 2, H * 0.38); hx.fillStyle = '#ffd23c'; hx.fillText(G.sub, W / 2, H * 0.38); hx.globalAlpha = 1;
  }
}


// ---------- cutscenes with Jakey ----------
// Each one ends on the exact gameplay camera (position and rotation), so play picks up with no jump.
const CUT = { kind: '', t: 0, skip: false, bars: 0, end: 6, ev: null };
const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _hp = new THREE.Vector3();
const gameQuat = (yaw, pitch) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw - Math.PI / 2, 0, 'YXZ'));
const lookQuat = (from, to) => { _m.lookAt(from, to, cam.up); return new THREE.Quaternion().setFromRotationMatrix(_m); };
function feetWorld() { return toWorld(G.pos.x, G.pos.y, G.L.floorAt(G.pos.x, G.pos.y) ?? 0); }
// keep the camera out of walls: pull it in toward Jakey's head if something is in the way
function clearShot(target, want) {
  const dir = want.clone().sub(target), d = dir.length(); dir.normalize();
  _rc.set(target, dir); _rc.far = d; const hit = _rc.intersectObjects(G.L.collide, true)[0];
  return hit ? target.clone().addScaledVector(dir, Math.max(12, hit.distance - 10)) : want;
}
function orbitPos(center, ang, r, h) { return new THREE.Vector3(center.x + Math.cos(ang) * r, center.y + h, center.z - Math.sin(ang) * r); }
function startCut(kind) {
  Object.assign(CUT, { kind, t: 0, skip: false, ev: {} });
  G.state = 'cut'; G.trigger = false;
  const sec = G.L.sectorAt(G.pos.x, G.pos.y), light = sec ? sec.light / 255 : 1;
  JK.root.visible = true; jkPlace(feetWorld(), G.yaw, light);
  if (kind === 'intro') { CUT.end = 7.4; jkPlay('Pistol Kneeling Idle', { fade: 0 }); CUT.endQ = gameQuat(G.yaw, 0); }
  if (kind === 'boss') {
    const B = G.stage.boss; G.yaw = Math.atan2(B.at[1] - G.pos.y, B.at[0] - G.pos.x); jkPlace(feetWorld(), G.yaw, light);
    CUT.end = 6.2; jkPlay('Pistol Idle', { fade: 0 }); audio.duck(true);
  }
  if (kind === 'end') { CUT.end = 7.5; CUT.startQ = cam.quaternion.clone(); CUT.startP = cam.position.clone(); jkPlay('Pistol Idle', { fade: 0 }); }
  cap(kind === 'intro' ? `${G.stage.title}: ${G.stage.name}` : kind === 'boss' ? G.stage.boss.caption : 'Stage Clear');
}
function endCut() {
  JK.root.visible = false; const k = CUT.kind; CUT.kind = '';
  if (k === 'intro') { G.state = 'intro'; G.introT = 1.0; G.swapT = 0.5; }
  if (k === 'boss') { G.state = 'boss'; audio.duck(false); G.swapT = 0.4; if (G.bossObj) G.bossObj.e.cool = 1.6; }
  if (k === 'end') tally();
}
function updateCut(dt) {
  const T = CUT.t += dt, k = CUT.kind, ev = CUT.ev, feet = feetWorld(), eyeP = new THREE.Vector3(G.pos.x, G.eye * YS, -G.pos.y);
  CUT.bars = Math.min(1, CUT.bars + dt * 2.5);
  const once = (name, at, fn) => { if (T >= at && !ev[name]) { ev[name] = 1; fn(); } };
  if (CUT.skip) {
    if (k === 'boss' && !G.bossObj) startBoss();
    if (k === 'boss' || k === 'intro') { cam.position.copy(eyeP); }
    CUT.t = CUT.end; G.msgT = Math.min(G.msgT, 0.6);
  }
  const head = headPos(_hp);
  let P, Q;
  if (k === 'intro') {
    // orbit from his front, round his left side, to behind his head; then push into his eyes
    once('title', 0.5, () => say(`${G.stage.title}: ${G.stage.name}`, 3.6));
    once('growl', 0.9, () => audio.play('dsbgact', { vol: 0.55 }));
    once('stand', 2.0, () => { jkPlay('Pistol Kneel To Stand', { loop: false, fade: 0.2 }); });
    once('rack', 2.6, () => audio.play('pickup', { vol: 0.9 }));
    once('idle', 2.0 + clipLen('Pistol Kneel To Stand') - 0.25, () => jkPlay('Pistol Idle', { fade: 0.3 }));
    const O = 4.6, PUSH = 2.8, a0 = G.yaw + 0.25, a1 = G.yaw + Math.PI;
    if (T < O) {
      const u = ease(T / O), ang = a0 + (a1 - a0) * u;
      const want = orbitPos(feet, ang, 105 - 30 * u, 26 + 36 * u);
      const look = new THREE.Vector3(feet.x, feet.y + 34 + (head.y - feet.y - 34) * u, feet.z);
      P = clearShot(head, want); Q = lookQuat(P, look);
      CUT.pushFrom = P.clone(); CUT.pushQ = Q.clone();
    } else {
      const u = ease((T - O) / PUSH);
      P = CUT.pushFrom.clone().lerp(eyeP, u); P.y += Math.sin(u * Math.PI) * 4;
      Q = CUT.pushQ.clone().slerp(gameQuat(G.yaw, 0), u);
      if (P.distanceTo(eyeP) < 22) JK.root.visible = false;
    }
  } else if (k === 'boss') {
    const B = G.stage.boss, bossP = toWorld(B.at[0], B.at[1], (G.L.floorAt(...B.at) ?? 0) + 70);
    const fwd = new THREE.Vector3(Math.cos(G.yaw), 0, -Math.sin(G.yaw)), right = new THREE.Vector3(Math.sin(G.yaw), 0, Math.cos(G.yaw));
    once('rumble', 0.3, () => { audio.play('dsbgact', { vol: 0.8, rate: 0.7 }); G.shake = 0.5; });
    once('spawn', 2.3, () => { startBoss(); G.state = 'cut'; G.bossObj.e.cool = 9; });
    if (T < 2.4) { // in front of him, low, easing back from his face
      const u = ease(T / 2.4);
      P = clearShot(head, feet.clone().addScaledVector(fwd, 70 + 25 * u).add(new THREE.Vector3(0, 30 + 6 * u, 0)).addScaledVector(right, -14));
      Q = lookQuat(P, head);
    } else if (T < 4.8) { // over his right shoulder at the boss
      const u = ease((T - 2.4) / 2.4);
      P = clearShot(head, head.clone().addScaledVector(fwd, -38 + 10 * u).addScaledVector(right, 20).add(new THREE.Vector3(0, 6, 0)));
      Q = lookQuat(P, bossP); CUT.pushFrom = P.clone(); CUT.pushQ = Q.clone();
    } else {
      const u = ease((T - 4.8) / 1.4), e = G.bossObj && G.bossObj.e;
      const bh = e ? (G.L.floorAt(e.x, e.y) ?? 0) + 40 * e.D.scale : 0;
      const yaw = e ? Math.atan2(e.y - G.pos.y, e.x - G.pos.x) : G.yaw, pitch = e ? Math.atan2((bh - G.eye) * YS, Math.hypot(e.x - G.pos.x, e.y - G.pos.y)) : 0;
      P = CUT.pushFrom.clone().lerp(eyeP, u); Q = CUT.pushQ.clone().slerp(gameQuat(yaw, pitch), u);
      if (u >= 1) { G.yaw = G.wantYaw = yaw; G.pitch = G.wantPitch = pitch; }
      if (P.distanceTo(eyeP) < 22) JK.root.visible = false;
    }
  } else if (k === 'end') {
    // pull back out of his eyes, then circle round to his front as he walks to the wreck
    once('clear', 1.0, () => say('Stage Clear', 4.5));
    once('walk', 2.2, () => jkPlay('Pistol Walk', { fade: 0.3 }));
    once('stop', 4.2, () => jkPlay('Pistol Idle', { fade: 0.4 }));
    if (T > 2.2 && T < 4.2) { const sp = 34 * dt; const nx = G.pos.x + Math.cos(G.yaw) * sp, ny = G.pos.y + Math.sin(G.yaw) * sp; if (clearLine(G.pos.x, G.pos.y, nx, ny)) { G.pos.set(nx, ny); } jkPlace(feetWorld(), G.yaw, 1); }
    const behind = G.yaw + Math.PI;
    if (T < 1.6) {
      const u = ease(T / 1.6); const want = orbitPos(feet, behind, 80 * u, EYE * YS + 14 * u);
      P = CUT.startP.clone().lerp(clearShot(head, want), u); Q = CUT.startQ.clone().slerp(lookQuat(P, head), u);
      if (u > 0.15) JK.root.visible = true; else JK.root.visible = false;
    } else {
      const u = ease((T - 1.6) / 5.9), ang = behind + (Math.PI * 1.15) * u;
      P = clearShot(head, orbitPos(feet, ang, 72 + 22 * u, 52 + 16 * u)); Q = lookQuat(P, head.clone().add(new THREE.Vector3(0, -10, 0)));
    }
  }
  if (P) { cam.position.copy(P); cam.quaternion.copy(Q); cam.updateMatrixWorld(); }
  if (CUT.t >= CUT.end) endCut();
}

// ---------- main loop ----------
let last = performance.now(), acc = 0;
const STEP = 1 / 60;
let jcpOn = false;
function frame(now) {
  requestAnimationFrame(frame);
  { const jcp = ['move', 'stop', 'boss'].includes(G.state) && !G.paused; if (jcp !== jcpOn) { jcpOn = jcp; window.jssCursor && jssCursor.play(jcp); } }
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.manual) return; // QA capture steps the game itself (__dr.step)
  advance(dt);
}
function advance(dt) {
  if (G.state === 'load') return;
  if (G.paused) { render(); return; }
  G.realDt = dt;
  if (G.hitstop > 0) { G.hitstop -= dt; dt *= 0.15; }
  const raw = dt; dt *= G.slow; G.slow = Math.min(1, G.slow + raw * 0.22);
  G.time += dt;
  tick(dt);
  render();
}
function tick(dt) {
  const L = G.L;
  if (G.state === 'title') { // slow flythrough behind the title
    G.titleT = (G.titleT || 0) + dt;
    G.pos.set(-120, 300); G.eye = 72; G.wantYaw = Math.sin(G.titleT * 0.12) * 0.55; G.wantPitch = 0.04;
  }
  if (G.state === 'intro') { G.introT += dt; if (G.introT > 1.4) beginLeg(); }
  if (G.state === 'fade') { G.fadeT += dt; if (G.fadeT >= 0.4) { G.leg++; beginLeg(); } }
  if (G.fadeIn > 0) G.fadeIn -= dt;
  if (['move', 'stop'].includes(G.state)) updateRail(dt);
  if (G.state === 'boss') { updateRail(dt); updateBoss(dt); }
  if (G.state === 'won') { G.wonT += dt; if (G.wonT > 1.8 && !G.clearSaid) { G.clearSaid = true; if (JK.ready) startCut('end'); else say('Stage Clear', 3.5); } if (G.wonT > 5.5 && !JK.ready) tally(); }
  if (G.state === 'cut') updateCut(dt);
  if (G.state === 'dead') G.deadT += dt;
  L.update(dt, G.time);
  // weapon timers run on real time so hit-stop and slow motion never delay the next shot
  const wdt = G.realDt ?? dt;
  G.fireT = Math.max(0, G.fireT - wdt); G.flashT = Math.max(0, G.flashT - wdt); G.kick = Math.max(0, G.kick - wdt * 8); G.punch = damp(G.punch || 0, 0, 9, wdt); G.hitMark = Math.max(0, (G.hitMark || 0) - wdt);
  if (G.swapT > 0) G.swapT -= wdt;
  if (G.reloadT > 0) { G.reloadT -= wdt; if (G.reloadT <= 0) finishReload(); }
  if (G.queued > 0) { G.queued -= wdt; if (G.fireT <= 0 && G.swapT <= 0 && G.reloadT <= 0) fire(); }
  if (G.trigger && WP[G.wpn].auto && G.fireT <= 0) fire();
  if (G.state !== 'cut') CUT.bars = Math.max(0, CUT.bars - dt * 2.5);
  G.hurtT = Math.max(0, G.hurtT - dt); G.pickT = Math.max(0, G.pickT - dt); G.msgT -= dt; G.subT -= dt; G.faceT -= dt;
  if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 1; }
  if (G.state !== 'title' && G.state !== 'dead' && G.state !== 'tally') { if (G.state !== 'cut') botThink(dt); updateMonsters(dt); updateProjectiles(dt); updateRockets(dt); }
  updateFx(dt); updateGibs(dt); updateLights(dt); jkUpdate(dt);
  if (G.state === 'cut') { L.sky.position.copy(cam.position); return; }
  // camera
  G.yaw += angDiff(G.wantYaw, G.yaw) * (1 - Math.exp(-(G.state === 'move' ? 3.2 : 2.6) * dt));
  G.pitch = damp(G.pitch, G.wantPitch, 3, dt);
  G.shake = Math.max(0, G.shake - dt * 2.2);
  const sh = G.shake * G.shake * 6;
  cam.position.set(G.pos.x + rnd(-1, 1) * sh, G.eye * YS + rnd(-1, 1) * sh + (G.state === 'move' ? Math.sin(G.time * 7) * 1.5 : 0), -G.pos.y);
  if (G.state === 'dead') cam.position.y -= Math.min(1, G.deadT * 1.5) * 26;
  cam.rotation.set(G.pitch + (G.punch || 0), G.yaw - Math.PI / 2, G.state === 'dead' ? Math.min(1, G.deadT) * 0.5 : 0);
  cam.updateMatrixWorld();
  L.sky.position.copy(cam.position);
}
function render() { renderer.render(scene, cam); drawHud(); }
requestAnimationFrame(frame);

// QA hooks
window.__dr = { G, EN, PR, PK, cam,  startGame, step: dt => advance(dt), canvas, hud: () => hx.canvas, BLOCK: () => BLOCK, distSeg, visibleFromPt, MON, bot: on => { G.bot = on; }, WP, giveWeapon, tally, JK, CUT,
  testBoss: async (i = G.stageI) => { audio.init(); await goStage(i); resetRun(); hideMenus(); const lg = G.stage.legs[G.stage.legs.length - 1], q = lg.pts[lg.pts.length - 1]; G.legs = [lg]; G.leg = 0; G.pos.set(q[0], q[1]); G.eye = (G.L.floorAt(q[0], q[1]) ?? 0) + EYE; arriveStop(); },
  goStage, STAGES, startStage: (i, carry) => startGame(i, carry),
  testEnd: () => { const e = G.bossObj && G.bossObj.e; if (e) { G.bossObj.weak.forEach(w => w.hp = 0); G.bossObj.phase = G.stage.boss.hp.length - 1; nextBossPhase(); } } };
boot().catch(e => { console.error(e); $('loading').textContent = 'Load Error: ' + e.message; });
