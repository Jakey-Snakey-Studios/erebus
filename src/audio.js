// Web Audio: recorded one-shots (sfx/ and Freedoom's snd/), positional panning, and music.
const AC = window.AudioContext || window.webkitAudioContext;
export const audio = {
  ctx: null, bufs: {}, master: null, sfx: null, mus: null, music: null, musicName: '', vol: { sfx: 0.9, mus: 0.55 },
  init() {
    if (this.ctx) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(this.master);
    this.sfx = this.ctx.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(comp);
    this.mus = this.ctx.createGain(); this.mus.gain.value = this.vol.mus; this.mus.connect(this.master);
  },
  async load(map) {
    this.init();
    await Promise.all(Object.entries(map).map(async ([k, url]) => {
      try { const r = await fetch(url); this.bufs[k] = await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch (e) { console.warn('sound', k, e); }
    }));
  },
  // pan -1..1, vol 0..1, rate pitch
  play(name, { vol = 1, pan = 0, rate = 1, jitter = 0.04 } = {}) {
    const b = this.bufs[name]; if (!b || !this.ctx) return null;
    const s = this.ctx.createBufferSource(); s.buffer = b;
    s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    const g = this.ctx.createGain(); g.gain.value = vol;
    const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(g); g.connect(p); p.connect(this.sfx); s.start();
    return s;
  },
  async song(name, url, loop = true) {
    this.init();
    if (this.musicName === name) return;
    this.musicName = name;
    if (this.music) { const old = this.music; old.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4); setTimeout(() => { try { old.s.stop() } catch (e) {} }, 2000); this.music = null; }
    if (!name) return;
    if (!this.bufs['m:' + name]) { const r = await fetch(url); this.bufs['m:' + name] = await this.ctx.decodeAudioData(await r.arrayBuffer()); }
    if (this.musicName !== name) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.bufs['m:' + name]; s.loop = loop;
    const g = this.ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, this.ctx.currentTime, 0.3);
    s.connect(g); g.connect(this.mus); s.start();
    this.music = { s, g };
  },
  duck(on) { if (this.mus) this.mus.gain.setTargetAtTime(on ? this.vol.mus * 0.35 : this.vol.mus, this.ctx.currentTime, 0.15); },
};
