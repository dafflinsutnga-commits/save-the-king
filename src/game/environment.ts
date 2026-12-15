import * as THREE from 'three';
import { ARENA_CONFIGS, ArenaConfig, ArenaId, ArenaObstacle } from './types';

export interface PrisonVisual {
  group: THREE.Group;
  glowRing: THREE.Mesh;
  veilMesh: THREE.Mesh;
  pointLight: THREE.PointLight;
  baseColor: THREE.Color;
}

export interface ArenaLightingPreset {
  bgHex: number;
  fogHex: number;
  fogDensity: number;
  sunHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
}

export interface ArenaEnvironment {
  arenaId: ArenaId;
  root: THREE.Group;
  lighting: ArenaLightingPreset;
  bluePrisonVisual: PrisonVisual;
  redPrisonVisual: PrisonVisual;
  swayingObjects: THREE.Object3D[];
  updateWeather: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(28, 14, 8, 0.52)');
  grad.addColorStop(0.55, 'rgba(28, 14, 8, 0.22)');
  grad.addColorStop(1, 'rgba(28, 14, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGroundTextures(
  arenaId: ArenaId,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const rand = mulberry32(arenaId === 'rainy' ? 7717 : arenaId === 'gully' ? 3313 : 4049);

  if (arenaId === 'gully') {
    // Weathered warm Indian gully cobblestone / sandstone street pavement
    ctx.fillStyle = '#8b7d70';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    const tileW = 64;
    const tileH = 48;
    for (let y = 0; y < size; y += tileH) {
      const offset = ((y / tileH) % 2) * (tileW / 2);
      for (let x = -tileW; x < size + tileW; x += tileW) {
        const shade = Math.floor((rand() - 0.5) * 26);
        const r = 138 + shade;
        const g = 124 + shade;
        const b = 110 + shade;
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x + offset + 2, y + 2, tileW - 4, tileH - 4);
        bCtx.fillStyle = `rgb(${150 + shade},${150 + shade},${150 + shade})`;
        bCtx.fillRect(x + offset + 2, y + 2, tileW - 4, tileH - 4);
      }
    }
    // Dusty mortar cracks & patches
    for (let i = 0; i < 6000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(180,158,132,0.22)' : 'rgba(62,52,44,0.22)';
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    const isRainy = arenaId === 'rainy';
    ctx.fillStyle = isRainy ? '#4b3324' : '#a85a3a';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 160; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 35 + rand() * 130;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
      const warm = rand() > 0.45;
      if (isRainy) {
        grad.addColorStop(0, warm ? 'rgba(92, 62, 42, 0.34)' : 'rgba(38, 26, 18, 0.38)');
        grad.addColorStop(1, 'rgba(75, 51, 36, 0)');
      } else {
        grad.addColorStop(0, warm ? 'rgba(196, 122, 74, 0.22)' : 'rgba(126, 62, 38, 0.22)');
        grad.addColorStop(1, 'rgba(168, 90, 58, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 16000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const s = 1 + rand() * 2.4;
      const pick = rand();
      if (isRainy) {
        ctx.fillStyle = pick < 0.5 ? 'rgba(110, 82, 62, 0.28)' : 'rgba(30, 20, 14, 0.35)';
      } else {
        ctx.fillStyle = pick < 0.45 ? 'rgba(219, 152, 98, 0.32)' : 'rgba(118, 55, 34, 0.32)';
      }
      bCtx.fillStyle = pick < 0.5 ? 'rgba(210,210,210,0.32)' : 'rgba(60,60,60,0.32)';
      ctx.fillRect(x, y, s, s);
      bCtx.fillRect(x, y, s, s);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(arenaId === 'gully' ? 12 : 9, arenaId === 'gully' ? 12 : 9);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(arenaId === 'gully' ? 12 : 9, arenaId === 'gully' ? 12 : 9);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createChalkFieldTexture(cfg: ArenaConfig, maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1536;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(991);

  ctx.clearRect(0, 0, w, h);

  const padX = 72;
  const padY = 72;
  const fieldW = w - padX * 2;
  const fieldH = h - padY * 2;

  const toX = (wx: number) => padX + ((wx + cfg.halfLength) / (cfg.halfLength * 2)) * fieldW;
  const toY = (wz: number) => padY + ((wz + cfg.halfWidth) / (cfg.halfWidth * 2)) * fieldH;

  const drawChalkStroke = (x1: number, y1: number, x2: number, y2: number, width: number) => {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(8, Math.floor(dist / 3));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x1 + (x2 - x1) * t + (rand() - 0.5) * 2.2;
      const y = y1 + (y2 - y1) * t + (rand() - 0.5) * 2.2;
      const r = width * (0.42 + rand() * 0.25);
      ctx.fillStyle = `rgba(252, 248, 238, ${0.46 + rand() * 0.36})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const drawChalkCircle = (cx: number, cy: number, radiusPx: number, width: number, tint = '252, 248, 238') => {
    const steps = Math.max(48, Math.floor(radiusPx * 1.4));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = cx + Math.cos(a) * radiusPx + (rand() - 0.5) * 2.4;
      const y = cy + Math.sin(a) * radiusPx + (rand() - 0.5) * 2.4;
      const r = width * (0.4 + rand() * 0.3);
      ctx.fillStyle = `rgba(${tint}, ${0.48 + rand() * 0.36})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const xMin = toX(-cfg.halfLength);
  const xMax = toX(cfg.halfLength);
  const yMin = toY(-cfg.halfWidth);
  const yMax = toY(cfg.halfWidth);
  const xMid = toX(0);
  const yMid = toY(0);

  // Subtle team-side chalk wash
  ctx.fillStyle = 'rgba(37, 99, 235, 0.06)';
  ctx.fillRect(xMin, yMin, xMid - xMin, yMax - yMin);
  ctx.fillStyle = 'rgba(220, 38, 38, 0.06)';
  ctx.fillRect(xMid, yMin, xMax - xMid, yMax - yMin);

  drawChalkStroke(xMin, yMin, xMax, yMin, 8);
  drawChalkStroke(xMin, yMax, xMax, yMax, 8);
  drawChalkStroke(xMin, yMin, xMin, yMax, 8);
  drawChalkStroke(xMax, yMin, xMax, yMax, 8);
  drawChalkStroke(xMid, yMin, xMid, yMax, 11);
  drawChalkStroke(xMid, yMin, xMid, yMax, 6);

  const pxPerUnitX = fieldW / (cfg.halfLength * 2);
  drawChalkCircle(xMid, yMid, 3.0 * pxPerUnitX, 7);

  const bpX = toX(cfg.bluePrison.x);
  const bpY = toY(cfg.bluePrison.z);
  const rpX = toX(cfg.redPrison.x);
  const rpY = toY(cfg.redPrison.z);
  const prisonPx = cfg.prisonRadius * pxPerUnitX;

  drawChalkCircle(bpX, bpY, prisonPx, 9, '255, 245, 224');
  drawChalkCircle(bpX, bpY, prisonPx * 0.84, 5, '255, 196, 178');
  drawChalkCircle(rpX, rpY, prisonPx, 9, '255, 245, 224');
  drawChalkCircle(rpX, rpY, prisonPx * 0.84, 5, '186, 224, 255');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSkyTexture(arenaId: ArenaId): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);

  if (arenaId === 'rainy') {
    grad.addColorStop(0.0, '#182436');
    grad.addColorStop(0.32, '#2d3f54');
    grad.addColorStop(0.55, '#52657a');
    grad.addColorStop(0.72, '#647587');
    grad.addColorStop(1.0, '#303b47');
  } else if (arenaId === 'gully') {
    grad.addColorStop(0.0, '#2a568d');
    grad.addColorStop(0.32, '#6d8db5');
    grad.addColorStop(0.52, '#e2a46d');
    grad.addColorStop(0.62, '#f8c882');
    grad.addColorStop(1.0, '#a66b43');
  } else {
    grad.addColorStop(0.0, '#2e4e7c');
    grad.addColorStop(0.28, '#5f7aa0');
    grad.addColorStop(0.46, '#d18b62');
    grad.addColorStop(0.56, '#f6b86f');
    grad.addColorStop(0.64, '#e59a5c');
    grad.addColorStop(1.0, '#9c5634');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  if (arenaId !== 'rainy') {
    const sunGrad = ctx.createRadialGradient(110, 268, 4, 110, 268, 95);
    sunGrad.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
    sunGrad.addColorStop(0.25, 'rgba(255, 214, 130, 0.55)');
    sunGrad.addColorStop(1, 'rgba(255, 178, 95, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 150, 260, 240);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrickStack(
  obs: ArenaObstacle,
  wet: boolean,
  seed: number,
  contactTex: THREE.CanvasTexture,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const rand = mulberry32(seed);
  const group = new THREE.Group();

  const shadowGeo = new THREE.PlaneGeometry(obs.halfW * 2.55, obs.halfD * 2.55);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);
  geometries.push(shadowGeo);
  materials.push(shadowMat);

  const baseGeo = new THREE.BoxGeometry(obs.halfW * 2.02, 0.12, obs.halfD * 2.02);
  const baseMat = new THREE.MeshStandardMaterial({
    color: wet ? 0x3b2618 : 0x6f432b,
    roughness: wet ? 0.52 : 0.94,
  });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.06;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);
  geometries.push(baseGeo);
  materials.push(baseMat);

  const palette = wet
    ? [0x6b281c, 0x7a3020, 0x5c2218, 0x823724]
    : [0xa63c29, 0xba4b32, 0x933222, 0xc45a3d, 0x8a3828];
  const brickMats = palette.map(
    (hex) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        roughness: wet ? 0.42 : 0.85,
        metalness: wet ? 0.12 : 0.02,
      })
  );
  materials.push(...brickMats);

  const layers = Math.max(3, Math.round((obs.height - 0.12) / 0.28));
  const layerH = (obs.height - 0.12) / layers;
  const cols = Math.max(3, Math.round((obs.halfW * 2) / 0.62));
  const rows = Math.max(2, Math.round((obs.halfD * 2) / 0.44));
  const brickW = (obs.halfW * 1.94) / cols;
  const brickD = (obs.halfD * 1.94) / rows;
  const brickGeo = new THREE.BoxGeometry(brickW * 0.93, layerH * 0.9, brickD * 0.91);
  geometries.push(brickGeo);

  for (let ly = 0; ly < layers; ly++) {
    const staggerX = (ly % 2) * (brickW * 0.24) - brickW * 0.12;
    const isTop = ly === layers - 1;
    for (let cx = 0; cx < cols; cx++) {
      for (let rz = 0; rz < rows; rz++) {
        if (isTop && rand() < 0.26) continue;
        const bx = -obs.halfW * 0.97 + (cx + 0.5) * brickW + staggerX * 0.45;
        const bz = -obs.halfD * 0.97 + (rz + 0.5) * brickD;
        const by = 0.12 + (ly + 0.5) * layerH;

        const brick = new THREE.Mesh(brickGeo, brickMats[Math.floor(rand() * brickMats.length)]);
        brick.position.set(bx + (rand() - 0.5) * 0.03, by, bz + (rand() - 0.5) * 0.03);
        brick.rotation.y = (rand() - 0.5) * 0.07;
        brick.castShadow = true;
        brick.receiveShadow = true;
        group.add(brick);
      }
    }
  }

  return group;
}

/** Composite Parked Vintage Indian Bicycle for Narrow Gully Street */
function createVintageBicycle(
  obs: ArenaObstacle,
  seed: number,
  contactTex: THREE.CanvasTexture,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const group = new THREE.Group();
  const shadowGeo = new THREE.PlaneGeometry(obs.halfW * 2.3, obs.halfD * 2.3);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.6,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);
  geometries.push(shadowGeo);
  materials.push(shadowMat);

  const frameColors = [0x1b4d3e, 0x1e293b, 0x7c2d12, 0x1d4ed8];
  const frameMat = new THREE.MeshStandardMaterial({
    color: frameColors[seed % frameColors.length],
    roughness: 0.35,
    metalness: 0.72,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.88 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.2, metalness: 0.9 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x5c341d, roughness: 0.78 });
  materials.push(frameMat, tireMat, chromeMat, seatMat);

  // Two side-by-side parked bikes or one sturdy roadster with basket + carrier
  const wheelGeo = new THREE.TorusGeometry(0.46, 0.06, 8, 18);
  const rimGeo = new THREE.TorusGeometry(0.38, 0.025, 6, 16);
  const tubeGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.15, 6);
  const barGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6);
  const seatGeo = new THREE.BoxGeometry(0.28, 0.09, 0.22);
  const carrierGeo = new THREE.BoxGeometry(0.55, 0.05, 0.28);
  geometries.push(wheelGeo, rimGeo, tubeGeo, barGeo, seatGeo, carrierGeo);

  const buildOneBike = (zOff: number, lean: number) => {
    const bike = new THREE.Group();
    bike.position.set(0, 0, zOff);
    bike.rotation.x = lean;

    [-0.78, 0.78].forEach((wx) => {
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.position.set(wx, 0.48, 0);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, chromeMat);
      rim.position.set(wx, 0.48, 0);
      bike.add(tire, rim);
    });

    const topTube = new THREE.Mesh(tubeGeo, frameMat);
    topTube.rotation.z = Math.PI / 2;
    topTube.position.set(0, 0.95, 0);
    topTube.castShadow = true;

    const downTube = new THREE.Mesh(tubeGeo, frameMat);
    downTube.rotation.z = -0.75;
    downTube.position.set(0.22, 0.68, 0);

    const seatPost = new THREE.Mesh(barGeo, chromeMat);
    seatPost.position.set(-0.22, 0.85, 0);

    const saddle = new THREE.Mesh(seatGeo, seatMat);
    saddle.position.set(-0.26, 1.18, 0);

    const fork = new THREE.Mesh(barGeo, frameMat);
    fork.position.set(0.66, 0.82, 0);
    fork.rotation.z = 0.24;

    const handle = new THREE.Mesh(barGeo, chromeMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0.58, 1.16, 0);

    const carrier = new THREE.Mesh(carrierGeo, frameMat);
    carrier.position.set(-0.76, 0.98, 0);

    bike.add(topTube, downTube, seatPost, saddle, fork, handle, carrier);
    return bike;
  };

  group.add(buildOneBike(-0.26, 0.12), buildOneBike(0.28, -0.09));
  return group;
}

/** Composite Wooden Neighborhood Bench for Narrow Gully Street */
function createWoodenBench(
  obs: ArenaObstacle,
  contactTex: THREE.CanvasTexture,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const group = new THREE.Group();
  const shadowGeo = new THREE.PlaneGeometry(obs.halfW * 2.3, obs.halfD * 2.4);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);
  geometries.push(shadowGeo);
  materials.push(shadowMat);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8c552b, roughness: 0.82 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.45, metalness: 0.72 });
  materials.push(woodMat, ironMat);

  const plankGeo = new THREE.BoxGeometry(obs.halfW * 1.95, 0.09, 0.28);
  const legGeo = new THREE.BoxGeometry(0.14, 0.56, obs.halfD * 1.6);
  const backPostGeo = new THREE.BoxGeometry(0.12, 0.58, 0.1);
  geometries.push(plankGeo, legGeo, backPostGeo);

  [-0.22, 0.14].forEach((pz) => {
    const p = new THREE.Mesh(plankGeo, woodMat);
    p.position.set(0, 0.56, pz);
    p.castShadow = true;
    p.receiveShadow = true;
    group.add(p);
  });

  // Backrest planks
  [0.82, 1.08].forEach((py) => {
    const bp = new THREE.Mesh(plankGeo, woodMat);
    bp.position.set(0, py, -obs.halfD * 0.62);
    bp.rotation.x = -0.18;
    bp.castShadow = true;
    group.add(bp);
  });

  [-obs.halfW * 0.75, obs.halfW * 0.75].forEach((lx) => {
    const leg = new THREE.Mesh(legGeo, ironMat);
    leg.position.set(lx, 0.28, 0);
    leg.castShadow = true;
    const post = new THREE.Mesh(backPostGeo, ironMat);
    post.position.set(lx, 0.82, -obs.halfD * 0.65);
    group.add(leg, post);
  });

  return group;
}

/** Composite Weathered Stone Doorway Steps for Narrow Gully Street */
function createStoneSteps(
  obs: ArenaObstacle,
  contactTex: THREE.CanvasTexture,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const group = new THREE.Group();
  const shadowGeo = new THREE.PlaneGeometry(obs.halfW * 2.35, obs.halfD * 2.35);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.6,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);
  geometries.push(shadowGeo);
  materials.push(shadowMat);

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb7aca0, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x928578, roughness: 0.92 });
  materials.push(stoneMat, trimMat);

  const s1 = new THREE.BoxGeometry(obs.halfW * 1.98, 0.34, obs.halfD * 1.98);
  const s2 = new THREE.BoxGeometry(obs.halfW * 1.65, 0.32, obs.halfD * 1.38);
  const s3 = new THREE.BoxGeometry(obs.halfW * 1.32, 0.32, obs.halfD * 0.82);
  geometries.push(s1, s2, s3);

  const m1 = new THREE.Mesh(s1, trimMat);
  m1.position.set(0, 0.17, 0);
  m1.castShadow = true;
  m1.receiveShadow = true;

  const m2 = new THREE.Mesh(s2, stoneMat);
  m2.position.set(0, 0.5, 0);
  m2.castShadow = true;
  m2.receiveShadow = true;

  const m3 = new THREE.Mesh(s3, stoneMat);
  m3.position.set(0, 0.82, 0);
  m3.castShadow = true;
  m3.receiveShadow = true;

  group.add(m1, m2, m3);
  return group;
}

function createMangoTree(
  scale: number,
  seed: number,
  rainy: boolean,
  contactTex: THREE.CanvasTexture,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): { group: THREE.Group; canopyGroup: THREE.Group } {
  const rand = mulberry32(seed);
  const group = new THREE.Group();

  const shadowGeo = new THREE.PlaneGeometry(7.5 * scale, 7.5 * scale);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);
  geometries.push(shadowGeo);
  materials.push(shadowMat);

  const barkMat = new THREE.MeshStandardMaterial({
    color: rainy ? 0x3b2619 : 0x5c3c27,
    roughness: rainy ? 0.68 : 0.94,
  });
  materials.push(barkMat);

  const trunk1Geo = new THREE.CylinderGeometry(0.42 * scale, 0.72 * scale, 2.5 * scale, 7);
  const trunk1 = new THREE.Mesh(trunk1Geo, barkMat);
  trunk1.position.y = 1.25 * scale;
  trunk1.castShadow = true;
  group.add(trunk1);
  geometries.push(trunk1Geo);

  const trunk2Geo = new THREE.CylinderGeometry(0.32 * scale, 0.44 * scale, 2.0 * scale, 7);
  const trunk2 = new THREE.Mesh(trunk2Geo, barkMat);
  trunk2.position.set(0.1 * scale, 3.1 * scale, 0);
  trunk2.castShadow = true;
  group.add(trunk2);
  geometries.push(trunk2Geo);

  const canopyGroup = new THREE.Group();
  canopyGroup.position.y = 5.1 * scale;
  group.add(canopyGroup);

  const leafColors = rainy
    ? [0x1c4520, 0x245427, 0x2c632d, 0x183c1c]
    : [0x2f6829, 0x3b7a2d, 0x4b8c32, 0x265823, 0x619938];
  const leafMats = leafColors.map(
    (c) =>
      new THREE.MeshStandardMaterial({
        color: c,
        roughness: rainy ? 0.5 : 0.76,
        flatShading: true,
      })
  );
  materials.push(...leafMats);

  const clusters = [
    { x: 0, y: 0.9, z: 0, r: 2.35 },
    { x: -1.65, y: -0.05, z: 0.85, r: 1.85 },
    { x: 1.7, y: 0.05, z: 0.7, r: 1.9 },
    { x: 0.25, y: 0.1, z: -1.65, r: 1.85 },
    { x: -1.25, y: 0.45, z: -1.15, r: 1.55 },
  ];

  clusters.forEach((cl, idx) => {
    const geo = new THREE.IcosahedronGeometry(cl.r * scale, 1);
    const pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const jitter = 0.88 + rand() * 0.24;
      pos.setXYZ(v, pos.getX(v) * jitter, pos.getY(v) * 0.78 * jitter, pos.getZ(v) * jitter);
    }
    geo.computeVertexNormals();
    geometries.push(geo);

    const mesh = new THREE.Mesh(geo, leafMats[idx % leafMats.length]);
    mesh.position.set(cl.x * scale, cl.y * scale, cl.z * scale);
    mesh.castShadow = true;
    canopyGroup.add(mesh);
  });

  const mangoGeo = new THREE.SphereGeometry(0.18 * scale, 7, 7);
  mangoGeo.scale(0.85, 1.25, 0.85);
  geometries.push(mangoGeo);
  const mangoGoldMat = new THREE.MeshStandardMaterial({ color: 0xf4b223, roughness: 0.35 });
  const mangoGreenMat = new THREE.MeshStandardMaterial({ color: 0x99bd2e, roughness: 0.42 });
  materials.push(mangoGoldMat, mangoGreenMat);

  for (let m = 0; m < 6; m++) {
    const ang = (m / 6) * Math.PI * 2 + rand() * 0.4;
    const rad = (1.35 + rand() * 1.0) * scale;
    const mango = new THREE.Mesh(mangoGeo, rand() > 0.35 ? mangoGoldMat : mangoGreenMat);
    mango.position.set(Math.cos(ang) * rad, (-0.75 - rand() * 0.5) * scale, Math.sin(ang) * rad);
    canopyGroup.add(mango);
  }

  return { group, canopyGroup };
}

function createPrisonVisual(
  x: number,
  z: number,
  radius: number,
  colorHex: number,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): PrisonVisual {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const baseColor = new THREE.Color(colorHex);

  const ringGeo = new THREE.TorusGeometry(radius, 0.11, 10, 48);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xfff8eb,
    emissive: baseColor,
    emissiveIntensity: 1.15,
    roughness: 0.35,
  });
  const glowRing = new THREE.Mesh(ringGeo, ringMat);
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.y = 0.07;
  group.add(glowRing);
  geometries.push(ringGeo);
  materials.push(ringMat);

  const veilGeo = new THREE.CylinderGeometry(radius * 0.98, radius * 0.98, 1.15, 36, 1, true);
  const veilMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const veilMesh = new THREE.Mesh(veilGeo, veilMat);
  veilMesh.position.y = 0.58;
  group.add(veilMesh);
  geometries.push(veilGeo);
  materials.push(veilMat);

  const stakeGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.72, 6);
  const stakeMat = new THREE.MeshStandardMaterial({ color: 0x6b472a, roughness: 0.9 });
  const tipGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const tipMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: baseColor,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });
  geometries.push(stakeGeo, tipGeo);
  materials.push(stakeMat, tipMat);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const sx = Math.cos(a) * (radius + 0.18);
    const sz = Math.sin(a) * (radius + 0.18);
    const stake = new THREE.Mesh(stakeGeo, stakeMat);
    stake.position.set(sx, 0.36, sz);
    stake.castShadow = true;
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.set(sx, 0.75, sz);
    group.add(stake, tip);
  }

  const pointLight = new THREE.PointLight(colorHex, 2.2, 9.5, 1.6);
  pointLight.position.set(0, 1.8, 0);
  group.add(pointLight);

  return { group, glowRing, veilMesh, pointLight, baseColor };
}

/** Colorful Indian neighborhood houses lining the Narrow Gully Street */
function createGullyHouses(
  cfg: ArenaConfig,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const group = new THREE.Group();
  const housePalette = [0xe89b3c, 0x3b9aa6, 0xd96b52, 0xe8c96b, 0x6ca879, 0xc97391, 0x5c85c4];
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf7efe0, roughness: 0.88 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4e2d18, roughness: 0.85 });
  const balconyMat = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.5, metalness: 0.65 });
  materials.push(trimMat, woodMat, balconyMat);

  const wallMats = housePalette.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.86 })
  );
  materials.push(...wallMats);

  const doorGeo = new THREE.BoxGeometry(1.6, 2.8, 0.25);
  const winGeo = new THREE.BoxGeometry(1.4, 1.4, 0.25);
  const railGeo = new THREE.BoxGeometry(4.2, 0.75, 0.9);
  geometries.push(doorGeo, winGeo, railGeo);

  // North side tall colorful houses (background vista — never blocks camera!)
  let idx = 0;
  for (let hx = -34; hx <= 34; hx += 8.5) {
    const hWidth = 8.1;
    const hHeight = 6.2 + (idx % 3) * 2.1;
    const bodyGeo = new THREE.BoxGeometry(hWidth, hHeight, 6.0);
    geometries.push(bodyGeo);
    const house = new THREE.Mesh(bodyGeo, wallMats[idx % wallMats.length]);
    house.position.set(hx, hHeight / 2, -(cfg.halfWidth + 4.3));
    house.castShadow = true;
    house.receiveShadow = true;
    group.add(house);

    // Roof parapet trim
    const paraGeo = new THREE.BoxGeometry(hWidth + 0.2, 0.35, 6.2);
    geometries.push(paraGeo);
    const para = new THREE.Mesh(paraGeo, trimMat);
    para.position.set(hx, hHeight + 0.16, -(cfg.halfWidth + 4.3));
    group.add(para);

    // Door & shuttered windows facing the gully
    const door = new THREE.Mesh(doorGeo, woodMat);
    door.position.set(hx - 1.6, 1.4, -(cfg.halfWidth + 1.25));
    const win1 = new THREE.Mesh(winGeo, woodMat);
    win1.position.set(hx + 1.6, 2.3, -(cfg.halfWidth + 1.25));
    const win2 = new THREE.Mesh(winGeo, woodMat);
    win2.position.set(hx, 4.9, -(cfg.halfWidth + 1.25));
    group.add(door, win1, win2);

    if (idx % 2 === 0) {
      const balc = new THREE.Mesh(railGeo, balconyMat);
      balc.position.set(hx, 4.1, -(cfg.halfWidth + 0.85));
      group.add(balc);
    }
    idx += 1;
  }

  // Low colorful compound curb wall along the southern border (low so chase camera sees cleanly over it!)
  const southWallGeo = new THREE.BoxGeometry(74, 1.25, 0.7);
  const southWall = new THREE.Mesh(southWallGeo, trimMat);
  southWall.position.set(0, 0.625, cfg.halfWidth + 1.4);
  southWall.receiveShadow = true;
  group.add(southWall);
  geometries.push(southWallGeo);

  // Festive overhead pennant/clothesline poles on the north edge
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x262626 });
  const flagColors = [0xf59e0b, 0x38bdf8, 0xef4444, 0x22c55e, 0xf472b6];
  const flagMats = flagColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide })
  );
  materials.push(lineMat, ...flagMats);
  const flagGeo = new THREE.ConeGeometry(0.28, 0.52, 3);
  flagGeo.rotateX(Math.PI);
  geometries.push(flagGeo);

  for (let fx = -24; fx <= 24; fx += 12) {
    const stringGeo = new THREE.BoxGeometry(11.5, 0.04, 0.04);
    geometries.push(stringGeo);
    const str = new THREE.Mesh(stringGeo, lineMat);
    str.position.set(fx, 6.2, -(cfg.halfWidth + 0.2));
    group.add(str);
    for (let k = -4; k <= 4; k += 2) {
      const fl = new THREE.Mesh(flagGeo, flagMats[Math.abs(fx + k) % flagMats.length]);
      fl.position.set(fx + k, 5.9, -(cfg.halfWidth + 0.2));
      group.add(fl);
    }
  }

  return group;
}

function createSchoolBackdrop(
  rainy: boolean,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const group = new THREE.Group();

  const plasterMat = new THREE.MeshStandardMaterial({ color: rainy ? 0x9c8e7c : 0xe6caa0, roughness: 0.9 });
  const ochreTrimMat = new THREE.MeshStandardMaterial({ color: rainy ? 0x7c5134 : 0xc97b42, roughness: 0.85 });
  const roofTileMat = new THREE.MeshStandardMaterial({ color: rainy ? 0x61261a : 0x9e3b24, roughness: rainy ? 0.45 : 0.82 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4c2d19, roughness: 0.88 });
  const whitewashMat = new THREE.MeshStandardMaterial({ color: rainy ? 0xa8a39a : 0xefe5d1, roughness: 0.92 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xdca538, roughness: 0.25, metalness: 0.88 });
  materials.push(plasterMat, ochreTrimMat, roofTileMat, darkWoodMat, whitewashMat, brassMat);

  const wallGeo = new THREE.BoxGeometry(88, 1.7, 0.65);
  const wall = new THREE.Mesh(wallGeo, whitewashMat);
  wall.position.set(0, 0.85, -24.0);
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(wall);
  geometries.push(wallGeo);

  const wallTrimGeo = new THREE.BoxGeometry(88.2, 0.24, 0.78);
  const wallTrim = new THREE.Mesh(wallTrimGeo, ochreTrimMat);
  wallTrim.position.set(0, 1.76, -24.0);
  group.add(wallTrim);
  geometries.push(wallTrimGeo);

  const pillarGeo = new THREE.BoxGeometry(0.95, 2.25, 0.95);
  geometries.push(pillarGeo);
  for (let px = -40; px <= 40; px += 10) {
    const pillar = new THREE.Mesh(pillarGeo, plasterMat);
    pillar.position.set(px, 1.125, -24.0);
    pillar.castShadow = true;
    group.add(pillar);
  }

  const schoolGroup = new THREE.Group();
  schoolGroup.position.set(-2, 0, -32.5);
  group.add(schoolGroup);

  const mainBodyGeo = new THREE.BoxGeometry(36, 5.2, 8.5);
  const mainBody = new THREE.Mesh(mainBodyGeo, plasterMat);
  mainBody.position.set(0, 2.6, 0);
  mainBody.castShadow = true;
  schoolGroup.add(mainBody);
  geometries.push(mainBodyGeo);

  const verandaGeo = new THREE.BoxGeometry(36.6, 0.55, 3.2);
  const veranda = new THREE.Mesh(verandaGeo, ochreTrimMat);
  veranda.position.set(0, 0.275, 5.4);
  schoolGroup.add(veranda);
  geometries.push(verandaGeo);

  const colGeo = new THREE.BoxGeometry(0.45, 4.1, 0.45);
  geometries.push(colGeo);
  for (let cx = -16; cx <= 16; cx += 4) {
    const col = new THREE.Mesh(colGeo, whitewashMat);
    col.position.set(cx, 2.55, 6.6);
    col.castShadow = true;
    schoolGroup.add(col);
  }

  const doorGeo = new THREE.BoxGeometry(1.7, 3.1, 0.22);
  const winGeo = new THREE.BoxGeometry(1.5, 1.45, 0.22);
  geometries.push(doorGeo, winGeo);
  [-11, 0, 11].forEach((dx) => {
    const door = new THREE.Mesh(doorGeo, darkWoodMat);
    door.position.set(dx, 2.05, 4.28);
    schoolGroup.add(door);
  });
  [-14.5, -6.5, -3.5, 3.5, 6.5, 14.5].forEach((wx) => {
    const win = new THREE.Mesh(winGeo, darkWoodMat);
    win.position.set(wx, 2.75, 4.28);
    schoolGroup.add(win);
  });

  const roofGeo = new THREE.ConeGeometry(26, 3.2, 4);
  roofGeo.scale(1.18, 1, 0.45);
  const roof = new THREE.Mesh(roofGeo, roofTileMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, 6.6, 1.3);
  roof.castShadow = true;
  schoolGroup.add(roof);
  geometries.push(roofGeo);

  // Brass school bell frame
  const bellStand = new THREE.Group();
  bellStand.position.set(0, 0, -19.2);
  const postGeo = new THREE.BoxGeometry(0.18, 2.7, 0.18);
  const barGeo = new THREE.BoxGeometry(1.5, 0.16, 0.18);
  const bellGeo = new THREE.CylinderGeometry(0.32, 0.34, 0.08, 16);
  geometries.push(postGeo, barGeo, bellGeo);
  const pL = new THREE.Mesh(postGeo, darkWoodMat);
  pL.position.set(-0.62, 1.35, 0);
  const pR = new THREE.Mesh(postGeo, darkWoodMat);
  pR.position.set(0.62, 1.35, 0);
  const topBar = new THREE.Mesh(barGeo, darkWoodMat);
  topBar.position.set(0, 2.65, 0);
  const bell = new THREE.Mesh(bellGeo, brassMat);
  bell.rotation.x = Math.PI / 2;
  bell.position.set(0, 2.0, 0);
  bellStand.add(pL, pR, topBar, bell);
  group.add(bellStand);

  return group;
}

export function buildArenaEnvironment(
  renderer: THREE.WebGLRenderer,
  arenaId: ArenaId
): ArenaEnvironment {
  const cfg = ARENA_CONFIGS[arenaId];
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const swayingObjects: THREE.Object3D[] = [];

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const isRainy = arenaId === 'rainy';

  const lighting: ArenaLightingPreset = isRainy
    ? {
        bgHex: 0x4c5d70,
        fogHex: 0x526478,
        fogDensity: 0.0135,
        sunHex: 0xc2d4ea,
        sunIntensity: 1.35,
        hemiSkyHex: 0x7e96b2,
        hemiGroundHex: 0x3a2a20,
        hemiIntensity: 1.05,
      }
    : arenaId === 'gully'
      ? {
          bgHex: 0xe3a872,
          fogHex: 0xdf9e67,
          fogDensity: 0.0095,
          sunHex: 0xffd79e,
          sunIntensity: 2.25,
          hemiSkyHex: 0x9cc7f4,
          hemiGroundHex: 0x996e4b,
          hemiIntensity: 1.0,
        }
      : {
          bgHex: 0xe6a163,
          fogHex: 0xe29b5e,
          fogDensity: 0.0102,
          sunHex: 0xffd296,
          sunIntensity: 2.35,
          hemiSkyHex: 0x9bc4f2,
          hemiGroundHex: 0xa85d38,
          hemiIntensity: 0.95,
        };

  // 1. Sky Dome
  const skyTex = createSkyTexture(arenaId);
  textures.push(skyTex);
  const skyGeo = new THREE.SphereGeometry(160, 28, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  root.add(new THREE.Mesh(skyGeo, skyMat));
  geometries.push(skyGeo);
  materials.push(skyMat);

  // 2. Ground Plane
  const { map: gMap, bumpMap: gBump } = createGroundTextures(arenaId, maxAniso);
  textures.push(gMap, gBump);
  const groundGeo = new THREE.PlaneGeometry(260, 260);
  const groundMat = new THREE.MeshStandardMaterial({
    map: gMap,
    bumpMap: gBump,
    bumpScale: isRainy ? 0.04 : 0.06,
    roughness: isRainy ? 0.56 : 0.92,
    metalness: isRainy ? 0.14 : 0.0,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);
  geometries.push(groundGeo);
  materials.push(groundMat);

  // 3. Reflective Mud Puddles for Rainy Muddy Ground
  const puddleRipples: THREE.Mesh[] = [];
  if (isRainy && cfg.puddles.length > 0) {
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d5e,
      roughness: 0.1,
      metalness: 0.42,
      transparent: true,
      opacity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xcbe4f7,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    materials.push(puddleMat, rippleMat);

    cfg.puddles.forEach((p) => {
      const pGeo = new THREE.CircleGeometry(p.radius, 28);
      const pMesh = new THREE.Mesh(pGeo, puddleMat);
      pMesh.rotation.x = -Math.PI / 2;
      pMesh.position.set(p.x, 0.02, p.z);
      pMesh.receiveShadow = true;
      root.add(pMesh);
      geometries.push(pGeo);

      const rGeo = new THREE.RingGeometry(0.18, 0.3, 20);
      const rMesh = new THREE.Mesh(rGeo, rippleMat);
      rMesh.rotation.x = -Math.PI / 2;
      rMesh.position.set(p.x, 0.032, p.z);
      root.add(rMesh);
      puddleRipples.push(rMesh);
      geometries.push(rGeo);
    });
  }

  // 4. Hand-Dusted White Chalk Lines
  const chalkTex = createChalkFieldTexture(cfg, maxAniso);
  textures.push(chalkTex);
  const chalkW = cfg.halfLength * 2 * (1536 / (1536 - 144));
  const chalkH = cfg.halfWidth * 2 * (1024 / (1024 - 144));
  const chalkGeo = new THREE.PlaneGeometry(chalkW, chalkH);
  const chalkMat = new THREE.MeshStandardMaterial({
    map: chalkTex,
    transparent: true,
    opacity: isRainy ? 0.72 : 1.0,
    roughness: 0.96,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const chalkMesh = new THREE.Mesh(chalkGeo, chalkMat);
  chalkMesh.rotation.x = -Math.PI / 2;
  chalkMesh.position.y = 0.028;
  chalkMesh.receiveShadow = true;
  root.add(chalkMesh);
  geometries.push(chalkGeo);
  materials.push(chalkMat);

  const contactTex = createContactShadowTexture();
  textures.push(contactTex);

  // 5. Glowing Chalk Prison Circles
  const bluePrisonVisual = createPrisonVisual(
    cfg.bluePrison.x,
    cfg.bluePrison.z,
    cfg.prisonRadius,
    0xf87171,
    geometries,
    materials
  );
  root.add(bluePrisonVisual.group);

  const redPrisonVisual = createPrisonVisual(
    cfg.redPrison.x,
    cfg.redPrison.z,
    cfg.prisonRadius,
    0x60a5fa,
    geometries,
    materials
  );
  root.add(redPrisonVisual.group);

  // 6. Arena-Specific Obstacles (Stacked Bricks / Wet Bricks / Vintage Bicycles / Benches / Stone Steps)
  cfg.obstacles.forEach((obs, idx) => {
    let prop: THREE.Group;
    if (obs.style === 'bicycle') {
      prop = createVintageBicycle(obs, idx, contactTex, geometries, materials);
    } else if (obs.style === 'bench') {
      prop = createWoodenBench(obs, contactTex, geometries, materials);
    } else if (obs.style === 'steps') {
      prop = createStoneSteps(obs, contactTex, geometries, materials);
    } else {
      prop = createBrickStack(obs, obs.style === 'mud_bricks', 1200 + idx * 73, contactTex, geometries, materials);
    }
    prop.position.set(obs.x, 0, obs.z);
    prop.rotation.y = obs.rotationY;
    root.add(prop);
  });

  // 7. Arena Perimeter Scenery
  if (arenaId === 'gully') {
    root.add(createGullyHouses(cfg, geometries, materials));
  } else {
    const mangoPositions: Array<[number, number, number]> = [
      [-31.5, -18.5, 1.16],
      [-19.0, -21.0, 1.04],
      [19.0, -21.0, 1.1],
      [31.5, -18.0, 1.2],
      [-33.0, -2.5, 1.06],
      [33.0, 2.5, 1.06],
      [-31.0, 15.0, 0.96],
      [31.0, 15.0, 1.0],
      [-40.0, -27.0, 1.35],
      [39.5, -26.0, 1.3],
    ];
    mangoPositions.forEach(([tx, tz, sc], idx) => {
      const { group: tree, canopyGroup } = createMangoTree(
        sc,
        5000 + idx * 131,
        isRainy,
        contactTex,
        geometries,
        materials
      );
      tree.position.set(tx, 0, tz);
      tree.rotation.y = idx * 1.1;
      root.add(tree);
      swayingObjects.push(canopyGroup);
    });
    root.add(createSchoolBackdrop(isRainy, geometries, materials));
  }

  // 8. Animated Falling 3D Rain Streaks for Rainy Muddy Ground
  let rainPositions: Float32Array | null = null;
  let rainGeo: THREE.BufferGeometry | null = null;
  const rainCount = 850;
  if (isRainy) {
    rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 68;
      const ry = Math.random() * 24;
      const rz = (Math.random() - 0.5) * 48;
      const base = i * 6;
      rainPositions[base] = rx;
      rainPositions[base + 1] = ry;
      rainPositions[base + 2] = rz;
      rainPositions[base + 3] = rx - 0.14;
      rainPositions[base + 4] = ry - 0.85;
      rainPositions[base + 5] = rz + 0.08;
    }
    rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe3fa,
      transparent: true,
      opacity: 0.42,
    });
    const rainLines = new THREE.LineSegments(rainGeo, rainMat);
    rainLines.frustumCulled = false;
    root.add(rainLines);
    geometries.push(rainGeo);
    materials.push(rainMat);
  }

  const updateWeather = (dt: number, elapsed: number) => {
    if (rainPositions && rainGeo) {
      const fallSpeed = 24 * dt;
      const windX = -3.8 * dt;
      for (let i = 0; i < rainCount; i++) {
        const base = i * 6;
        rainPositions[base] += windX;
        rainPositions[base + 1] -= fallSpeed;
        rainPositions[base + 3] += windX;
        rainPositions[base + 4] -= fallSpeed;
        if (rainPositions[base + 1] < 0) {
          const rx = (Math.random() - 0.5) * 68;
          const ry = 22 + Math.random() * 4;
          const rz = (Math.random() - 0.5) * 48;
          rainPositions[base] = rx;
          rainPositions[base + 1] = ry;
          rainPositions[base + 2] = rz;
          rainPositions[base + 3] = rx - 0.14;
          rainPositions[base + 4] = ry - 0.85;
          rainPositions[base + 5] = rz + 0.08;
        }
      }
      (rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    puddleRipples.forEach((rip, idx) => {
      const cycle = (elapsed * 1.35 + idx * 0.37) % 1;
      const sc = 0.6 + cycle * 4.5;
      rip.scale.set(sc, sc, 1);
      (rip.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.38;
    });
  };

  return {
    arenaId,
    root,
    lighting,
    bluePrisonVisual,
    redPrisonVisual,
    swayingObjects,
    updateWeather,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
