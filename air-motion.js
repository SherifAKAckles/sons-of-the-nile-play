const FLIGHT = {
  jump: { duration: 0.76, height: 1.45, recover: 0.11 },
  backflip: { duration: 0.96, height: 1.58, recover: 0.21 },
  dive: { duration: 0.39, recover: 0.31 },
};

export function createAirMotion() {
  let diveHeight = 0;
  let landing = 0;
  const motion = {
    mode: 'ground',
    elapsed: 0,
    height: 0,
    progress: 0,
    pitch: 0,
    facing: 0,
    vx: 0,
    vz: 0,
    get airborne() { return this.mode !== 'ground' && this.mode !== 'recover'; },
    get ready() { return this.mode === 'ground'; },
    start(mode, facing, vx, vz) {
      if (!this.ready || (mode !== 'jump' && mode !== 'backflip')) return false;
      this.mode = mode;
      this.facing = facing;
      this.vx = vx;
      this.vz = vz;
      return true;
    },
    dive(facing, vx, vz) {
      if (!this.airborne || this.mode === 'dive' || this.height < 0.45) return false;
      diveHeight = this.height;
      this.mode = 'dive';
      this.facing = facing;
      this.vx = vx;
      this.vz = vz;
      this.elapsed = this.progress = this.pitch = 0;
      return true;
    },
    advance(dt) {
      if (this.ready) return null;
      this.elapsed += dt;
      if (this.mode === 'recover') {
        this.progress = Math.min(1, this.elapsed / landing);
        if (this.progress >= 1) this.reset();
        return null;
      }
      const mode = this.mode;
      const spec = FLIGHT[mode];
      const t = this.progress = Math.min(1, this.elapsed / spec.duration);
      this.height = mode === 'dive' ? diveHeight * (1 - t * t) : spec.height * 4 * t * (1 - t);
      if (mode === "backflip") {
        const flight = Math.max(0, Math.min(1, (t - 0.15) / 0.85));
        this.height = spec.height * 4 * flight * (1 - flight);
      }
      if (mode === 'backflip') {
        const turn = Math.min(1, Math.max(0, (t - 0.08) / 0.79));
        this.pitch = -Math.PI * 2 * turn * turn * (3 - 2 * turn);
      }
      if (t < 1) return null;
      this.mode = 'recover';
      this.elapsed = this.height = this.progress = this.pitch = 0;
      this.vx = this.vz = 0;
      landing = spec.recover;
      return mode;
    },
    reset() {
      this.mode = 'ground';
      this.elapsed = this.height = this.progress = this.pitch = this.vx = this.vz = 0;
    },
  };
  return motion;
}
