// Jakey, the player character (the studio's Jacob character, jacob_v10 rig), for intros and cutscenes.
// Seen only in third person: in play the camera is his eyes.
import * as THREE from '../../lib/three.module.min.js';
import { GLTFLoader } from '../../lib/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from '../../lib/jsm/loaders/DRACOLoader.js';

export const JK = { root: null, model: null, mixer: null, acts: {}, cur: null, head: null, height: 0, eyeH: 0, ready: false, lights: null };

export async function loadJakey(scene, eyeWorld) {
  const draco = new DRACOLoader().setDecoderPath('lib/draco/');
  const L = new GLTFLoader().setDRACOLoader(draco);
  const [g, gun] = await Promise.all([L.loadAsync('assets/jakey/jakey.glb'), L.loadAsync('assets/jakey/pistol.glb')]);
  const model = g.scene;
  model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; if (o.material) o.material.envMapIntensity = 0; } });
  // sockets come through the Blender re-export with their offset 100x too far (cm rig, m socket): put them back
  model.traverse(o => { if (/^Socket_/.test(o.name)) o.position.multiplyScalar(0.01); });
  // the pistol rides the right-hand socket (fitted in socket space by the character pipeline, fit2.py).
  // The export misplaces that socket, so rebuild it from the fit's rest position (Blender metres, z up -> y up)
  // in the hand bone's frame; the fitted pistol then sits in his fist as the Pistol clips close it.
  const sock = model.getObjectByName('Socket_HandR'), hand = model.getObjectByName('RightHand');
  if (sock && hand) {
    model.updateMatrixWorld(true);
    const want = new THREE.Vector3(-0.424, 0.735, 0.099);
    sock.position.copy(hand.worldToLocal(want));
    JK.sockErr = 0;
  }
  // a bigger pistol (Jacob, 20 Dec): scaled about the grip, which sits in his fist at the socket origin
  if (sock) { gun.scene.scale.multiplyScalar(1.5); sock.add(gun.scene); }
  JK.sock = sock;
  JK.arm = ['LeftArm', 'LeftForeArm', 'LeftHand'].map(n => model.getObjectByName(n));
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
  JK.height = h * s; JK.eyeH = eyeWorld; JK.baseY = model.position.y;
  JK.skins = []; model.traverse(o => { if (o.isSkinnedMesh) JK.skins.push(o); });
  // his own light: a warm key and a cool fill, scaled to the room's light
  const hemi = new THREE.HemisphereLight(0xcfc6bb, 0x2a1d14, 1.4), key = new THREE.DirectionalLight(0xffd9b0, 2.2), rim = new THREE.DirectionalLight(0x8fb2ff, 1.2);
  key.position.set(60, 120, 80); rim.position.set(-80, 90, -100); key.target = JK.root; rim.target = JK.root;
  JK.root.add(hemi, key, rim); JK.lights = { hemi, key, rim };
  JK.root.visible = false; scene.add(JK.root);
  JK.ready = true; JK.update = update;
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
// keep him on the floor: some clips (Kneel To Stand dips 17 units) push a knee or foot through it,
// so each frame lift him by however far his lowest sampled vertex sits under his feet
const _v = new THREE.Vector3();
function ground() {
  const m = JK.model; m.position.y = JK.baseY; JK.root.updateMatrixWorld(true);
  let mn = 1e9;
  for (const s of JK.skins) { s.skeleton.update(); const n = s.geometry.attributes.position.count; for (let i = 0; i < n; i += 53) { s.getVertexPosition(i, _v); _v.applyMatrix4(s.matrixWorld); if (_v.y < mn) mn = _v.y; } }
  const under = JK.root.position.y - mn;
  if (under > 0) { m.position.y = JK.baseY + under / JK.root.scale.y; JK.root.updateMatrixWorld(true); }
  JK.lift = Math.max(0, under);
}
// two hands on the gun: after the clip poses him, a two-bone solve brings the left hand to the
// support side of the grip (cupping under his right fist); the elbow keeps the clip's bend direction
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _wq = new THREE.Quaternion();
function aimBone(bone, from, to) { // rotate bone in world space so direction `from` becomes `to`
  _q.setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  bone.getWorldQuaternion(_wq); bone.parent.getWorldQuaternion(_pq);
  bone.quaternion.copy(_pq.invert().multiply(_q).multiply(_wq)); bone.updateMatrixWorld(true);
}
function twoHands() {
  const [up, fo, ha] = JK.arm; if (!up || !fo || !ha || !JK.sock || JK.twoHand === false) return;
  JK.root.updateMatrixWorld(true);
  // support point: beside and just under the right fist, toward his left (model +x), a little back toward him
  const sw = new THREE.Vector3(); JK.sock.getWorldPosition(sw);
  const m = JK.model.matrixWorld;
  const left = new THREE.Vector3(1, 0, 0).transformDirection(m), fwd = new THREE.Vector3(0, 0, 1).transformDirection(m), upv = new THREE.Vector3(0, 1, 0);
  const s = JK.height / 62.3; // offsets tuned at his game height
  _t.copy(sw).addScaledVector(left, 2.3 * s).addScaledVector(upv, -0.9 * s).addScaledVector(fwd, -0.6 * s);
  up.getWorldPosition(_a); fo.getWorldPosition(_b); ha.getWorldPosition(_c);
  const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c), at = _t.clone().sub(_a), d = Math.min(at.length(), (l1 + l2) * 0.999), dir = at.clone().normalize();
  // elbow: law of cosines, in the plane holding the clip's current elbow
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const pole = _b.clone().sub(_a); pole.addScaledVector(dir, -pole.dot(dir)); if (pole.lengthSq() < 1e-6) pole.copy(upv).multiplyScalar(-1); pole.normalize();
  const elbow = _a.clone().addScaledVector(dir, cosA * l1).addScaledVector(pole, sinA * l1);
  aimBone(up, _b.clone().sub(_a), elbow.clone().sub(_a));
  fo.getWorldPosition(_b); ha.getWorldPosition(_c);
  aimBone(fo, _c.clone().sub(_b), _t.clone().sub(_b));
}
export function update(dt) { if (JK.ready && JK.root.visible) { JK.mixer.update(dt); twoHands(); ground(); } }
