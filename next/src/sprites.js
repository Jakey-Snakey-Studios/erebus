// Freedoom sprite atlases (one per family) drawn as y-axis billboards, with pixel-exact hit tests.
import * as THREE from '../../lib/three.module.min.js';
import { makeMat } from './level.js';

export const SPR = { index: null, fam: {} };
const plane = new THREE.PlaneGeometry(1, 1);
plane.setAttribute('color', new THREE.Float32BufferAttribute(new Array(plane.attributes.position.count * 3).fill(1), 3));

export async function loadSprites(base) {
  SPR.index = await fetch(`${base}/spr/index.json`).then(r => r.json());
  await Promise.all(Object.keys(SPR.index).map(f => new Promise(res => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
      const t = new THREE.Texture(img); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
      SPR.fam[f] = { img, tex: t, alpha: x.getImageData(0, 0, img.width, img.height).data, W: img.width, H: img.height, map: frameMap(SPR.index[f].f) };
      res();
    };
    img.onerror = res; img.src = `${base}/spr/${f}.png`;
  })));
}

// key "A1".."A8" or "A0" -> {r: rect, flip}
function frameMap(frames) {
  const m = {};
  for (const [name, r] of Object.entries(frames)) {
    const a = name.slice(4, 6), b = name.slice(6, 8);
    m[a] = { r, flip: false };
    if (b) m[b] = { r, flip: true };
  }
  return m;
}
export function frameOf(fam, letter, rot) {
  const F = SPR.fam[fam]; if (!F) return null;
  return F.map[letter + rot] || F.map[letter + '0'] || F.map[letter + '1'] || null;
}

// A billboard: pivot (at the feet, in level space) + inner quad offset by the sprite's origin.
export class Billboard {
  constructor(fam, { scale = 1, fullbright = 0 } = {}) {
    this.pivot = new THREE.Group();
    this.mat = makeMat(SPR.fam[fam]?.tex, { fullbright, alphaTest: 0.5, depthBias: 26 });
    this.mesh = new THREE.Mesh(plane, this.mat);
    this.pivot.add(this.mesh);
    this.fam = fam; this.scale = scale; this.cur = null;
  }
  set(fam, letter, rot = 0) {
    if (fam !== this.fam) { this.fam = fam; this.mat.uniforms.map.value = SPR.fam[fam]?.tex; }
    const f = frameOf(fam, letter, rot); if (!f) return false;
    this.cur = f;
    const F = SPR.fam[fam], [x, y, w, h, lo, to] = f.r, s = this.scale;
    this.mat.uniforms.uvRect.value.set(x / F.W, 1 - (y + h) / F.H, w / F.W, h / F.H);
    this.mat.uniforms.flipX.value = f.flip ? 1 : 0;
    // the original renderer keeps the origin when it mirrors a frame
    const left = -lo;
    this.mesh.scale.set(w * s, h * s, 1);
    this.mesh.position.set((left + w / 2) * s, (to - h / 2) * s, 0);
    return true;
  }
  face(yaw) { this.pivot.rotation.y = yaw - Math.PI / 2; } // yaw in map angles
  // pixel-exact: returns {u,v (sprite px), point} or null
  hit(raycaster) {
    if (!this.cur || !this.pivot.visible) return null;
    const res = raycaster.intersectObject(this.mesh, false)[0]; if (!res) return null;
    const F = SPR.fam[this.fam], [x, y, w, h] = this.cur.r;
    let u = res.uv.x; if (this.cur.flip) u = 1 - u;
    const px = Math.min(w - 1, Math.floor(u * w)), py = Math.min(h - 1, Math.floor((1 - res.uv.y) * h));
    if (F.alpha[((y + py) * F.W + (x + px)) * 4 + 3] < 128) return null;
    return { px, py, w, h, point: res.point, dist: res.distance };
  }
  dispose() { this.mat.dispose(); this.pivot.removeFromParent(); }
}
