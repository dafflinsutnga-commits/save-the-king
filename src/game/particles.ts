import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  gravity: number;
  drag: number;
  r: number;
  g: number;
  b: number;
}

const MAX_PARTICLES = 460;
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export class ParticlePool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly slots: ParticleSlot[] = [];
  private cursor = 0;

  constructor() {
    this.geometry = new THREE.IcosahedronGeometry(0.24, 0);
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.slots.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        startScale: 0,
        endScale: 0,
        gravity: 0,
        drag: 1,
        r: 1,
        g: 1,
        b: 1,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, _color.setRGB(1, 1, 1));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private alloc(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    startScale: number,
    endScale: number,
    gravity: number,
    drag: number,
    hexColor: number
  ): void {
    const slot = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.gravity = gravity;
    slot.drag = drag;
    _color.setHex(hexColor);
    slot.r = _color.r;
    slot.g = _color.g;
    slot.b = _color.b;
  }

  public emitSprintDust(x: number, z: number, dashing: boolean, inMud = false): void {
    const count = dashing ? 4 : 1;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (dashing ? 2.1 : 0.7) * (0.4 + Math.random() * 0.8);
      const col = inMud
        ? Math.random() > 0.45
          ? 0x94b8d8
          : 0x5c3e2b
        : dashing
          ? 0xebcfad
          : 0xd69a68;
      this.alloc(
        x + (Math.random() - 0.5) * 0.35,
        0.16 + Math.random() * 0.14,
        z + (Math.random() - 0.5) * 0.35,
        Math.cos(ang) * spd,
        (inMud ? 1.4 : 0.6) + Math.random() * (dashing ? 1.5 : 0.6),
        Math.sin(ang) * spd,
        dashing ? 0.55 : 0.44,
        dashing ? 0.46 : 0.32,
        inMud ? 0.25 : dashing ? 1.25 : 0.8,
        inMud ? -6.5 : -0.5,
        0.92,
        col
      );
    }
  }

  /** Thick billowing white chalk dust cloud behind Chalk Pouch user */
  public emitChalkCloudPuff(x: number, z: number): void {
    for (let i = 0; i < 6; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.4;
      this.alloc(
        x + Math.cos(ang) * r,
        0.35 + Math.random() * 1.0,
        z + Math.sin(ang) * r,
        (Math.random() - 0.5) * 0.8,
        0.25 + Math.random() * 0.55,
        (Math.random() - 0.5) * 0.8,
        1.15 + Math.random() * 0.5,
        1.0,
        2.3,
        0.05,
        0.95,
        0xfaf8f2
      );
    }
  }

  public emitChalkTagBurst(x: number, z: number): void {
    for (let i = 0; i < 36; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 5.0;
      const isChalk = Math.random() > 0.18;
      this.alloc(
        x + (Math.random() - 0.5) * 0.5,
        0.45 + Math.random() * 1.1,
        z + (Math.random() - 0.5) * 0.5,
        Math.cos(ang) * spd,
        1.4 + Math.random() * 3.6,
        Math.sin(ang) * spd,
        0.65 + Math.random() * 0.45,
        0.55 + Math.random() * 0.45,
        1.6,
        -4.2,
        0.9,
        isChalk ? 0xfaf7ef : 0xbae6fd
      );
    }
  }

  /** Rising bright sparkle burst on Teammate Revive */
  public emitReviveBurst(x: number, z: number, teamHex: number): void {
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.6;
      this.alloc(
        x + Math.cos(ang) * 0.5,
        0.4 + Math.random() * 0.9,
        z + Math.sin(ang) * 0.5,
        Math.cos(ang) * spd,
        2.6 + Math.random() * 2.8,
        Math.sin(ang) * spd,
        0.7 + Math.random() * 0.3,
        0.48,
        0.14,
        -3.2,
        0.95,
        i % 2 === 0 ? 0xfde047 : teamHex
      );
    }
  }

  public emitPrisonBreak(x: number, z: number, teamColorHex: number): void {
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2 + (Math.random() - 0.5) * 0.15;
      const spd = 3.0 + Math.random() * 4.4;
      const pick = i % 3;
      const col = pick === 0 ? 0xffd24c : pick === 1 ? 0xfffaf0 : teamColorHex;
      this.alloc(
        x + Math.cos(ang) * 0.8,
        0.35 + Math.random() * 1.2,
        z + Math.sin(ang) * 0.8,
        Math.cos(ang) * spd,
        2.2 + Math.random() * 4.2,
        Math.sin(ang) * spd,
        0.75 + Math.random() * 0.45,
        0.55,
        1.35,
        -5.5,
        0.92,
        col
      );
    }
  }

  public emitVictoryBurst(x: number, z: number, teamColorHex: number): void {
    const palette = [teamColorHex, 0xffc93c, 0xfff8eb, 0xf97316];
    for (let i = 0; i < 24; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 5.0;
      this.alloc(
        x + (Math.random() - 0.5) * 1.4,
        1.2 + Math.random() * 1.4,
        z + (Math.random() - 0.5) * 1.4,
        Math.cos(ang) * spd,
        4.2 + Math.random() * 4.5,
        Math.sin(ang) * spd,
        1.1 + Math.random() * 0.7,
        0.45,
        0.15,
        -7.2,
        0.96,
        palette[i % palette.length]
      );
    }
  }

  public update(dt: number): void {
    let anyChange = false;
    const dampPow = Math.pow(0.92, dt * 60);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      anyChange = true;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      s.vy += s.gravity * dt;
      const dragFactor = s.drag < 0.99 ? dampPow : 1;
      s.vx *= dragFactor;
      s.vz *= dragFactor;

      s.x += s.vx * dt;
      s.y = Math.max(0.08, s.y + s.vy * dt);
      s.z += s.vz * dt;

      const t = s.age / s.maxAge;
      const lifeEnv = t < 0.7 ? 1 : (1 - t) / 0.3;
      const sc = THREE.MathUtils.lerp(s.startScale, s.endScale, t) * Math.max(0.01, lifeEnv);

      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(s.age * 2.5, s.age * 1.9, 0);
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, _color.setRGB(s.r, s.g, s.b));
    }

    if (anyChange) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.slots[i].active = false;
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
