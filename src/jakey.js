// Jakey, the player character (the studio's Jacob character, jacob_v10 rig), for intros and cutscenes.
// Seen only in third person: in play the camera is his eyes.
import * as THREE from '../lib/three.module.min.js';
import { GLTFLoader } from '../lib/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from '../lib/jsm/loaders/DRACOLoader.js';

export const JK = { root: null, model: null, mixer: null, acts: {}, cur: null, head: null, height: 0, eyeH: 0, ready: false, lights: null };

export async function loadJakey(scene, eyeWorld) {
  const draco = new DRACOLoader().setDecoderPath('lib/draco/');
  const L = new GLTFLoader().setDRACOLoader(draco);
  const [g, gun] = await Promise.all([L.loadAsync('assets/jakey/jakey.glb'), L.loadAsync('assets/jakey/pistol.glb')]);
  const model = g.scene;
  model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; if (o.material) o.material.envMapIntensity = 0; } });
  // sockets come through the Blender re-export with their offset 100x too far (cm rig, m socket): put them back
  model.traverse(o => { if (/^Socket_/.test(o.name)) o.position.multiplyScalar(0.01); });
  // the pistol rides the right-hand socket (fitted in socket space by the character pipeline)
  const sock = model.getObjectByName('Socket_HandR');
  if (sock) sock.add(gun.scene);
  JK.head = model.getObjectByName('Head');
  JK.root = new THREE.Group(); JK.root.add(model); JK.model = model;
  JK.mixer = new THREE.AnimationMixer(model);
  for (const clip of g.animations) {
    // keep him on his spot: drop the hips' ground travel, keep the bob
    for (const tr of clip.tracks) if (/Hips\.position$/.test(tr.name)) {
      const v = tr.values, x0 = v[0], z0 = v[2];
      for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
    }
    JK.acts[clip.name.replace(/^Pistol Pistol /, 'Pistol ')] = JK.mixer.clipAction(clip);
  }
  // scale so his eyes sit at the gameplay eye height
  play('Pistol Idle', { fade: 0 }); JK.mixer.update(0.01); model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model), h = box.max.y - box.min.y;
  const hp = new THREE.Vector3(); JK.head.getWorldPosition(hp);
  const eyeRaw = (hp.y - box.min.y) + h * 0.045;
  const s = eyeWorld / eyeRaw; model.scale.multiplyScalar(s); model.position.y = -box.min.y * s;
  JK.height = h * s; JK.eyeH = eyeWorld;
  // his own light: a warm key and a cool fill, scaled to the room's light
  const hemi = new THREE.HemisphereLight(0xcfc6bb, 0x2a1d14, 1.4), key = new THREE.DirectionalLight(0xffd9b0, 2.2), rim = new THREE.DirectionalLight(0x8fb2ff, 1.2);
  key.position.set(60, 120, 80); rim.position.set(-80, 90, -100); key.target = JK.root; rim.target = JK.root;
  JK.root.add(hemi, key, rim); JK.lights = { hemi, key, rim };
  JK.root.visible = false; scene.add(JK.root);
  JK.ready = true;
  return JK;
}
export function play(name, { fade = 0.25, loop = true, speed = 1 } = {}) {
  const a = JK.acts[name]; if (!a || a === JK.cur) return a;
  a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop; a.timeScale = speed;
  if (JK.cur && fade > 0) { a.play(); JK.cur.crossFadeTo(a, fade, false); } else { if (JK.cur) JK.cur.stop(); a.play(); }
  JK.cur = a; return a;
}
export const clipLen = name => JK.acts[name]?.getClip().duration || 1;
// place him: world position of his feet and the map angle he faces
export function place(pos, mapAngle, light = 1) {
  JK.root.position.copy(pos); JK.root.rotation.set(0, mapAngle + Math.PI / 2, 0);
  const k = 0.35 + 0.6 * light; JK.lights.hemi.intensity = 1.4 * k; JK.lights.key.intensity = 2.2 * k; JK.lights.rim.intensity = 1.2 * k;
}
export function headPos(out = new THREE.Vector3()) { JK.head.getWorldPosition(out); return out; }
export function update(dt) { if (JK.ready && JK.root.visible) JK.mixer.update(dt); }
