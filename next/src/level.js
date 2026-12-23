// Builds a playable 3D level from a Freedoom map (BSD-3, see CREDITS.md).
// Doom (x, y, height) maps to three.js (x, height, -y); the root group is scaled 1.2 on y,
// the classic non-square-pixel look of the original renderer.
import * as THREE from '../../lib/three.module.min.js';

export const YS = 1.2;
const SKY = 'F_SKY1';
const DOOR_SPECIALS = new Set([1, 26, 27, 28, 31, 32, 33, 34, 117, 118]);
const MAXL = 6;

// One shader for walls, flats and sprites: palette texels, sector light, distance
// darkening in 32 steps (the original colormap feel) and up to 6 moving point lights.
const VERT = `
attribute vec3 color;
varying vec2 vUv; varying vec3 vCol; varying vec3 vW; varying float vDist;
uniform vec4 uvRect; uniform float flipX; uniform float depthBias;
void main(){
  vec2 u = uv; if (flipX > 0.5) u.x = 1.0 - u.x;
  vUv = uvRect.xy + u * uvRect.zw;
  vCol = color;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vec4 mv = viewMatrix * w; vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
  // sprites: test depth as if a little nearer, so a flat billboard by a wall isn't sliced by it
  if (depthBias > 0.0) { vec4 q = projectionMatrix * vec4(mv.xy, min(mv.z + depthBias, -3.2), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }
}`;
const FRAG = `
uniform sampler2D map; uniform float light; uniform float fullbright; uniform vec3 flash;
uniform vec4 lp[${MAXL}]; uniform vec3 lc[${MAXL}]; uniform float alphaTest; uniform float gamma;
varying vec2 vUv; varying vec3 vCol; varying vec3 vW; varying float vDist;
void main(){
  vec4 t = texture2D(map, vUv);
  if (t.a < alphaTest) discard;
  float L = vCol.r * light;
  float shade = clamp(L * 1.18 + 0.32 * L - vDist / 2600.0, 0.0, 1.0);
  shade = clamp(shade + 0.05 * (1.0 - smoothstep(0.0, 260.0, vDist)), 0.03, 1.0);
  shade = floor(shade * 32.0 + 0.5) / 32.0;
  shade = mix(shade, 1.0, fullbright);
  vec3 add = vec3(0.0);
  for (int i = 0; i < ${MAXL}; i++) {
    float d = length(vW - lp[i].xyz);
    float k = max(0.0, 1.0 - d / max(lp[i].w, 1.0));
    add += lc[i] * k * k;
  }
  vec3 c = t.rgb * (shade * gamma + add) + flash;
  gl_FragColor = vec4(c, t.a);
}`;

export const lights = { lp: [], lc: [] };
for (let i = 0; i < MAXL; i++) { lights.lp.push(new THREE.Vector4(0, -9e4, 0, 1)); lights.lc.push(new THREE.Vector3()); }
export const globalU = { gamma: { value: 1.0 } };

export function makeMat(tex, opts = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: {
      map: { value: tex }, light: { value: opts.light ?? 1 }, fullbright: { value: opts.fullbright ?? 0 },
      flash: { value: new THREE.Vector3() }, uvRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      flipX: { value: 0 }, depthBias: { value: opts.depthBias ?? 0 }, alphaTest: { value: opts.alphaTest ?? 0.5 },
      lp: { value: lights.lp }, lc: { value: lights.lc }, gamma: globalU.gamma,
    },
    side: opts.side ?? THREE.DoubleSide, transparent: !!opts.transparent, depthWrite: opts.depthWrite ?? true,
  });
}

const loader = new THREE.TextureLoader();
function pixTex(url, repeat = true) {
  const t = loader.load(url);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return t;
}

// geometry accumulator: one mesh per texture
class Bucket {
  constructor() { this.p = []; this.uv = []; this.c = []; }
  quad(a, b, c, d, ua, ub, uc, ud, l) { // a b c d counter-clockwise
    for (const [v, u] of [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]]) { this.p.push(v[0], v[1], v[2]); this.uv.push(u[0], u[1]); this.c.push(l, l, l); }
  }
  tri(a, b, c, ua, ub, uc, l) {
    for (const [v, u] of [[a, ua], [b, ub], [c, uc]]) { this.p.push(v[0], v[1], v[2]); this.uv.push(u[0], u[1]); this.c.push(l, l, l); }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}

export async function loadLevel(base, mapName) {
  const [m, sizes] = await Promise.all([
    fetch(`${base}/maps/${mapName}.json`).then(r => r.json()),
    fetch(`${base}/tex/sizes.json`).then(r => r.json()),
  ]);
  return buildLevel(m, sizes, base);
}

function buildLevel(m, sizes, base) {
  const V = m.v, S = m.s, SEC = m.sec.map((s, i) => ({ i, floor: s[0], ceil: s[1], ft: s[2], ct: s[3], light: s[4], special: s[5], tag: s[6] }));
  const root = new THREE.Group(); root.scale.y = YS;
  const texCache = {}, matCache = {};
  const tex = (kind, name) => texCache[kind + name] ||= pixTex(`${base}/${kind}/${name}.png`);
  const buckets = new Map(); // key -> {bucket, kind, name, group}
  const bucket = (kind, name, group = 'static') => {
    const k = group + '|' + kind + name;
    if (!buckets.has(k)) buckets.set(k, { b: new Bucket(), kind, name, group });
    return buckets.get(k).b;
  };

  // door sectors: back sectors of door-special lines that start closed
  const doorSec = new Set();
  for (const l of m.l) {
    const [, , , sp, tag, r, lf] = l;
    if (DOOR_SPECIALS.has(sp) && lf >= 0) { const s = SEC[S[lf][5]]; if (s.ceil <= s.floor + 8) doorSec.add(s.i); }
  }
  for (const s of SEC) if (s.ceil <= s.floor && s.tag) doorSec.add(s.i); // switch-opened doors
  // each door opens to 4 below its lowest neighbouring ceiling
  const neighbours = SEC.map(() => new Set());
  for (const l of m.l) { const [, , , , , r, lf] = l; if (r >= 0 && lf >= 0) { const a = S[r][5], b = S[lf][5]; neighbours[a].add(b); neighbours[b].add(a); } }
  const doors = [...doorSec].map(i => {
    const s = SEC[i]; let low = 1e9;
    for (const n of neighbours[i]) if (!doorSec.has(n)) low = Math.min(low, SEC[n].ceil);
    if (low > 1e8) low = s.floor + 128;
    return { sec: i, closed: s.ceil, open: low - 4, h: 0, target: 0, group: null, cx: 0, cy: 0, n: 0, tag: s.tag };
  });
  const doorBySec = new Map(doors.map(d => [d.sec, d]));
  // lifts: sectors tagged by a lift line, or behind an untagged one; built at the top, start lowered
  const LIFT = new Set([10, 21, 62, 88, 120, 121, 122, 123]);
  const liftTags = new Set(), liftSec = new Set();
  for (const l of m.l) if (LIFT.has(l[3])) { if (l[4]) liftTags.add(l[4]); else if (l[6] >= 0) liftSec.add(S[l[6]][5]); }
  for (const s of SEC) if (s.tag && liftTags.has(s.tag)) liftSec.add(s.i);
  const lifts = [];
  for (const i of liftSec) {
    let low = 1e9; for (const n of neighbours[i]) low = Math.min(low, SEC[n].floor);
    if (low < SEC[i].floor) lifts.push({ sec: i, top: SEC[i].floor, low, y: low - SEC[i].floor, target: low - SEC[i].floor, group: null });
  }
  const liftBySec = new Map(lifts.map(t => [t.sec, t]));

  const lightOf = (s, dx, dy) => {
    let l = s.light / 255;
    if (dy === 0) l -= 16 / 255; else if (dx === 0) l += 16 / 255; // fake contrast
    return Math.max(0, Math.min(1, l));
  };
  const P = (x, h, y) => [x, h, -y];

  function wallPiece(kind, name, x1, y1, x2, y2, bot, top, texTop, xoff, len, l, group) {
    if (top <= bot || !name || name === '-') return;
    const sz = sizes[name]; if (!sz) return;
    const [tw, th] = sz;
    const u1 = xoff / tw, u2 = (xoff + len) / tw;
    const vb = (texTop - bot) / th, vt = (texTop - top) / th;
    bucket(kind, name, group).quad(P(x1, bot, y1), P(x2, bot, y2), P(x2, top, y2), P(x1, top, y1),
      [u1, 1 - vb], [u2, 1 - vb], [u2, 1 - vt], [u1, 1 - vt], l);
  }

  for (const l of m.l) {
    const [a, b, flags, sp, tag, r, lf] = l;
    const [x1, y1] = V[a], [x2, y2] = V[b];
    const len = Math.hypot(x2 - x1, y2 - y1);
    const lowerUnpeg = flags & 16, upperUnpeg = flags & 8;
    const sides = [[r, lf, x1, y1, x2, y2], [lf, r, x2, y2, x1, y1]];
    for (const [si, oi, ax, ay, bx, by] of sides) {
      if (si < 0) continue;
      const sd = S[si], F = SEC[sd[5]], xo = sd[0], yo = sd[1];
      const lt = lightOf(F, x2 - x1, y2 - y1);
      if (oi < 0) { // one-sided
        // a door's side walls (door tracks) must reach its open height, or an open door leaves a hole beside it
        const dS = doorBySec.get(F.i), top = dS ? Math.max(F.ceil, dS.open) : F.ceil;
        const texTop = (lowerUnpeg ? F.floor + (sizes[sd[4]]?.[1] || 128) : top) + yo;
        wallPiece('tex', sd[4], ax, ay, bx, by, F.floor, top, texTop, xo, len, lt, 'static');
        continue;
      }
      const B = SEC[S[oi][5]];
      const fDoor = doorBySec.get(F.i), bDoor = doorBySec.get(B.i);
      // upper
      if (!(F.ct === SKY && B.ct === SKY)) {
        const bc = B.ceil, fc = F.ceil;
        if (bc < fc || bDoor) {
          const th = sizes[sd[2]]?.[1] || 128;
          const texTop = (upperUnpeg ? fc : bc + th) + yo;
          // a door's face rides up with the door slab
          if (bDoor) wallPiece('tex', sd[2], ax, ay, bx, by, bc, fc, texTop, xo, len, lt, 'door' + B.i);
          else wallPiece('tex', sd[2], ax, ay, bx, by, bc, fc, texTop, xo, len, lt, 'static');
        }
      }
      // lower (a lift's own shaft walls reach down to its lowest stop; its outer faces ride with it)
      const fF = liftBySec.has(F.i) ? liftBySec.get(F.i).low : F.floor;
      if (B.floor > fF) {
        const texTop = (lowerUnpeg ? F.ceil : B.floor) + yo;
        wallPiece('tex', sd[3], ax, ay, bx, by, fF, B.floor, texTop, xo, len, lt, liftBySec.has(B.i) ? 'lift' + B.i : 'static');
      }
      // two-sided middle (grates, bars): drawn once, not tiled vertically
      if (sd[4] && sd[4] !== '-' && sizes[sd[4]]) {
        const th = sizes[sd[4]][1];
        const lo = Math.max(F.floor, B.floor), hi = Math.min(fDoor ? F.ceil : F.ceil, B.ceil);
        let top = lowerUnpeg ? lo + th + yo : hi + yo, bot = top - th;
        top = Math.min(top, hi); bot = Math.max(bot, lo);
        wallPiece('tex', sd[4], ax, ay, bx, by, bot, top, lowerUnpeg ? lo + th + yo : hi + yo, xo, len, lt, 'mid');
      }
    }
  }

  // sector polygons
  const loops = sectorLoops(m, SEC.length);
  const polys = SEC.map(() => ({ outer: [], holes: [] }));
  loops.forEach((ls, si) => {
    const outers = ls.filter(lp => area(lp) < 0), inners = ls.filter(lp => area(lp) >= 0);
    const P2 = outers.map(o => ({ o, h: [] }));
    for (const h of inners) {
      let best = null, ba = 1e18;
      for (const p of P2) if (inside(h[0], p.o) || inside(mid(h), p.o)) { const a = Math.abs(area(p.o)); if (a < ba) { ba = a; best = p; } }
      if (best) best.h.push(h);
      else P2.push({ o: h.slice().reverse(), h: [] }); // stray loop: treat as its own region
    }
    polys[si].outer = P2;
  });
  SEC.forEach((s, si) => {
    const l = Math.min(1, s.light / 255);
    const door = doorBySec.get(si);
    for (const { o, h } of polys[si].outer) {
      let tris;
      try { tris = THREE.ShapeUtils.triangulateShape(o.map(p => new THREE.Vector2(p[0], p[1])), h.map(hh => hh.map(p => new THREE.Vector2(p[0], p[1])))); }
      catch (e) { continue; }
      const pts = o.concat(...h);
      for (const [i, j, k] of tris) {
        const A = pts[i], Bp = pts[j], C = pts[k];
        const uv = p => [p[0] / 64, p[1] / 64];
        // floor: faces up
        bucket('flat', s.ft, liftBySec.has(si) ? 'lift' + si : 'static').tri(P(A[0], s.floor, A[1]), P(Bp[0], s.floor, Bp[1]), P(C[0], s.floor, C[1]), uv(A), uv(Bp), uv(C), l);
        if (s.ct !== SKY) bucket('flat', s.ct, door ? 'door' + si : 'static').tri(P(A[0], s.ceil, A[1]), P(C[0], s.ceil, C[1]), P(Bp[0], s.ceil, Bp[1]), uv(A), uv(C), uv(Bp), l);
        if (door) { door.cx += A[0] + Bp[0] + C[0]; door.cy += A[1] + Bp[1] + C[1]; door.n += 3; }
      }
    }
  });

  // meshes
  const groups = { static: new THREE.Group(), mid: new THREE.Group() };
  root.add(groups.static, groups.mid);
  for (const d of doors) { d.group = new THREE.Group(); root.add(d.group); d.cx /= Math.max(1, d.n); d.cy /= Math.max(1, d.n); }
  for (const t of lifts) { t.group = new THREE.Group(); t.group.position.y = t.y; root.add(t.group); }
  const floorMeshes = [];
  for (const { b, kind, name, group } of buckets.values()) {
    if (kind === 'flat' && name === SKY) continue;
    const t = tex(kind, name);
    const mat = matCache[kind + name + group] ||= makeMat(t, { alphaTest: group === 'mid' ? 0.5 : 0.01 });
    const mesh = new THREE.Mesh(b.geo(), mat);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    if (group.startsWith('door')) doorBySec.get(+group.slice(4)).group.add(mesh);
    else if (group.startsWith('lift')) liftBySec.get(+group.slice(4)).group.add(mesh);
    else groups[group].add(mesh);
  }

  // animated flats and textures (nukage, slime, lava, blood)
  const anims = [];
  for (const [prefix, n] of [['NUKAGE', 3], ['FWATER', 4], ['LAVA', 4], ['BLOOD', 3], ['SLIME0', 8]]) {
    for (const k of Object.keys(texCache)) {
      if (!k.startsWith('flat' + prefix)) continue;
      const frames = [];
      for (let i = 1; i <= n; i++) frames.push(pixTex(`${base}/flat/${prefix}${i}.png`));
      anims.push({ mats: Object.entries(matCache).filter(([key]) => key.startsWith('flat' + prefix)).map(e => e[1]), frames });
      break;
    }
  }

  // sector lookup for floor heights and light
  const regions = [];
  SEC.forEach((s, si) => { for (const { o, h } of polys[si].outer) regions.push({ si, o, h, a: Math.abs(area(o)), box: bbox(o) }); });
  regions.sort((p, q) => p.a - q.a);
  function sectorAt(x, y) {
    for (const r of regions) {
      if (x < r.box[0] || x > r.box[2] || y < r.box[1] || y > r.box[3]) continue;
      if (inside([x, y], r.o) && !r.h.some(h => inside([x, y], h))) return SEC[r.si];
    }
    return null;
  }

  // sky: a cylinder that follows the camera
  const skyT = tex('tex', 'SKY1');
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(3000, 3000, 2600, 48, 1, true), makeMat(skyT, { fullbright: 1, alphaTest: 0, side: THREE.BackSide, depthWrite: false }));
  sky.material.uniforms.uvRect.value.set(0, 0.05, 4, 0.95);
  sky.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(sky.geometry.attributes.position.count * 3).fill(1), 3));
  sky.renderOrder = -10; sky.material.depthTest = false;

  function update(dt, time) {
    for (const d of doors) {
      const goal = d.target ? d.open : d.closed;
      if (d.h !== goal) {
        const sp = 260 * dt * (d.target ? 1 : 1.6);
        const cur = d.closed + d.h;
        const nxt = cur < goal ? Math.min(goal, cur + sp) : Math.max(goal, cur - sp);
        d.h = nxt - d.closed;
        d.group.position.y = d.h;
      }
    }
    for (const t of lifts) if (t.y !== t.target) {
      t.y = t.y < t.target ? Math.min(t.target, t.y + 110 * dt) : Math.max(t.target, t.y - 110 * dt);
      t.group.position.y = t.y;
    }
    const fi = Math.floor(time * 35 / 8);
    for (const a of anims) for (const mt of a.mats) mt.uniforms.map.value = a.frames[fi % a.frames.length];
  }
  // a door is passable when it is mostly open
  const doorOpen = d => d.closed + d.h >= d.open - 24;

  // floor height under a point, counting lift positions
  function floorAt(x, y) { const s = sectorAt(x, y); if (!s) return null; const t = liftBySec.get(s.i); return s.floor + (t ? t.y : 0); }
  const liftAt = (x, y) => { const s = sectorAt(x, y); return s ? liftBySec.get(s.i) : null; };
  const collide = [groups.static, groups.mid, ...doors.map(d => d.group), ...lifts.map(t => t.group)];
  // free this level's GPU memory when the next stage loads (sprites belong to sprites.js and stay)
  function dispose() {
    const own = new Set([...Object.values(matCache), sky.material]);
    for (const o of [root, sky]) o.traverse(n => { if (n.geometry && (n.material && own.has(n.material) || n === sky)) n.geometry.dispose(); });
    for (const mt of own) mt.dispose();
    for (const t of Object.values(texCache)) t.dispose();
    for (const a of anims) for (const t of a.frames) t.dispose();
  }
  return { root, sky, SEC, doors, lifts, sectorAt, floorAt, liftAt, update, doorOpen, collide, things: m.t, map: m, dispose };
}

function sectorLoops(m, nsec) {
  const V = m.v, S = m.s;
  const edges = Array.from({ length: nsec }, () => []);
  for (const l of m.l) {
    const [a, b, , , , r, lf] = l;
    if (r >= 0) edges[S[r][5]].push([a, b]);
    if (lf >= 0) edges[S[lf][5]].push([b, a]);
  }
  return edges.map(E => {
    // drop edges that cancel out (both sides in the same sector)
    const key = (a, b) => a + ',' + b;
    const set = new Map(); for (const e of E) set.set(key(e[0], e[1]), e);
    const list = E.filter(([a, b]) => !set.has(key(b, a)));
    const out = new Map(); for (const e of list) { if (!out.has(e[0])) out.set(e[0], []); out.get(e[0]).push(e); }
    const used = new Set(), loops = [];
    for (const e0 of list) {
      if (used.has(e0)) continue;
      const loop = []; let e = e0, guard = 0;
      while (e && !used.has(e) && guard++ < 5000) {
        used.add(e); loop.push(V[e[0]]);
        const cands = (out.get(e[1]) || []).filter(c => !used.has(c));
        if (!cands.length) { e = null; break; }
        if (cands.length === 1) { e = cands[0]; continue; }
        // pick the sharpest right turn, which keeps the sector on the right
        const [px, py] = V[e[0]], [cx, cy] = V[e[1]];
        const inA = Math.atan2(cy - py, cx - px);
        let best = null, bt = 1e9;
        for (const c of cands) {
          const [nx, ny] = V[c[1]];
          let t = Math.atan2(ny - cy, nx - cx) - inA;
          while (t <= -Math.PI) t += 2 * Math.PI; while (t > Math.PI) t -= 2 * Math.PI;
          if (t < bt) { bt = t; best = c; }
        }
        e = best;
      }
      if (loop.length >= 3) loops.push(loop);
    }
    return loops;
  });
}
function area(p) { let a = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; } return a / 2; }
function inside(pt, poly) {
  let c = false; const [x, y] = pt;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function mid(p) { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; }
function bbox(p) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of p) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; }
