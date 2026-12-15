import * as THREE from 'three';
import { TeamId } from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  crownGroup: THREE.Group | null;
  capePivot: THREE.Group | null;
  kingGroundRing: THREE.Mesh | null;
  controlRing: THREE.Mesh;
  controlArrow: THREE.Mesh;
  shieldRing: THREE.Mesh;
  frozenRing: THREE.Mesh;
  blindHalo: THREE.Mesh;
  tagSwipeMesh: THREE.Mesh;
  overheadMarker: THREE.Group;
  contactShadow: THREE.Mesh;
  setNameLabel: (label: string | null) => void;
  dispose: () => void;
}

const SKIN_TONES = [0x8d5524, 0xa86c3d, 0x734420, 0xba7c4b, 0x995f30];
const HAIR_COLORS = [0x1a1412, 0x241914, 0x151110, 0x2e2018];

/** Generates team runner jersey OR unmistakable Royal White-and-Gold King tunic */
function createJerseyTexture(team: TeamId, numberLabel: string, isKing: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  if (isKing) {
    // Royal ivory-white & gleaming gold outfit with subtle team crest stripe
    ctx.fillStyle = '#fffbf0';
    ctx.fillRect(0, 0, 256, 256);

    // Rich golden horizontal royal trim
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, 256, 24);
    ctx.fillRect(0, 224, 256, 32);

    // Team-colored thin accent band so Blue King vs Red King is instantly clear
    ctx.fillStyle = team === 'blue' ? '#1d4ed8' : '#dc2626';
    ctx.fillRect(0, 24, 256, 12);
    ctx.fillRect(0, 212, 256, 12);

    // Royal diagonal golden sash
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(0, 232);
    ctx.lineTo(256, 24);
    ctx.stroke();

    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 214);
    ctx.lineTo(238, 12);
    ctx.stroke();

    // Bold gold-bordered K emblem
    ctx.fillStyle = team === 'blue' ? '#1e3a8a' : '#991b1b';
    ctx.font = '800 92px "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('K', 128, 132);
  } else {
    const baseHex = team === 'blue' ? '#1d4ed8' : '#dc2626';
    const stripeHex = team === 'blue' ? '#60a5fa' : '#fbbf24';

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 56, 256, 22);
    ctx.fillStyle = '#fff8ec';
    ctx.fillRect(0, 48, 256, 6);
    ctx.fillRect(0, 80, 256, 6);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 96px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numberLabel, 128, 166);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Builds a larger gleaming metallic 5-point golden crown floating proudly over the King */
function createGoldenCrown(
  team: TeamId,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const crown = new THREE.Group();

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd23f,
    roughness: 0.14,
    metalness: 0.94,
    emissive: new THREE.Color(0x9a6700),
    emissiveIntensity: 0.42,
  });
  const gemMat = new THREE.MeshStandardMaterial({
    color: team === 'blue' ? 0x38bdf8 : 0xf43f5e,
    emissive: new THREE.Color(team === 'blue' ? 0x0284c7 : 0xe11d48),
    emissiveIntensity: 0.85,
    roughness: 0.12,
    metalness: 0.35,
  });
  materials.push(goldMat, gemMat);

  // Larger royal crown scale (1.58x) for instant visibility across the arena
  const bandGeo = new THREE.CylinderGeometry(0.42, 0.36, 0.24, 14);
  const band = new THREE.Mesh(bandGeo, goldMat);
  band.position.y = 0.12;
  band.castShadow = true;
  crown.add(band);
  geometries.push(bandGeo);

  const spireGeo = new THREE.ConeGeometry(0.12, 0.4, 4);
  const tipGemGeo = new THREE.SphereGeometry(0.058, 8, 8);
  geometries.push(spireGeo, tipGemGeo);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spire = new THREE.Mesh(spireGeo, goldMat);
    spire.position.set(Math.cos(a) * 0.34, 0.38, Math.sin(a) * 0.34);
    spire.rotation.y = -a;
    spire.castShadow = true;
    crown.add(spire);

    const gem = new THREE.Mesh(tipGemGeo, gemMat);
    gem.position.set(Math.cos(a) * 0.34, 0.59, Math.sin(a) * 0.34);
    crown.add(gem);
  }

  return crown;
}

/** Creates a crisp floating "KING" label sprite above each team's King */
function createKingBadgeSprite(
  team: TeamId,
  materials: THREE.Material[],
  textures: THREE.Texture[]
): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 80;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  // Rich dark-gold royal nameplate
  ctx.fillStyle = 'rgba(26, 16, 8, 0.88)';
  ctx.beginPath();
  ctx.roundRect(18, 10, 220, 58, 14);
  ctx.fill();

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Team color side indicator
  ctx.fillStyle = team === 'blue' ? '#38bdf8' : '#fb7185';
  ctx.beginPath();
  ctx.roundRect(30, 22, 12, 34, 4);
  ctx.fill();

  ctx.fillStyle = '#fde047';
  ctx.font = '800 32px "Bricolage Grotesque", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(team === 'blue' ? 'BLUE KING' : 'RED KING', 138, 40);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  textures.push(tex);
  materials.push(mat);

  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.8, 0.88, 1);
  sprite.renderOrder = 25;
  return sprite;
}

export function createCharacterRig(
  team: TeamId,
  index: number,
  isKing: boolean,
  contactTex: THREE.CanvasTexture
): CharacterRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const root = new THREE.Group();
  const scale = isKing ? 1.2 : 1.0;

  // Ground contact shadow disc
  const shadowGeo = new THREE.PlaneGeometry(1.5 * scale, 1.5 * scale);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);
  geometries.push(shadowGeo);
  materials.push(shadowMat);

  // Glowing golden ground ring specifically beneath each King's feet
  let kingGroundRing: THREE.Mesh | null = null;
  if (isKing) {
    const kRingGeo = new THREE.TorusGeometry(0.95, 0.08, 10, 36);
    const kRingMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.75,
    });
    kingGroundRing = new THREE.Mesh(kRingGeo, kRingMat);
    kingGroundRing.rotation.x = Math.PI / 2;
    kingGroundRing.position.y = 0.07;
    root.add(kingGroundRing);
    geometries.push(kRingGeo);
    materials.push(kRingMat);
  }

  // Active human player selection ring & forward chevron
  const ringColor = team === 'blue' ? 0x38bdf8 : 0xfb7185;
  const ringGeo = new THREE.RingGeometry(0.68, 0.88, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: ringColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const controlRing = new THREE.Mesh(ringGeo, ringMat);
  controlRing.rotation.x = -Math.PI / 2;
  controlRing.position.y = 0.04;
  controlRing.visible = false;
  root.add(controlRing);
  geometries.push(ringGeo);
  materials.push(ringMat);

  const arrowGeo = new THREE.ConeGeometry(0.24, 0.44, 3);
  arrowGeo.rotateX(Math.PI / 2);
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const controlArrow = new THREE.Mesh(arrowGeo, arrowMat);
  controlArrow.position.set(0, 0.06, 1.12);
  controlArrow.visible = false;
  root.add(controlArrow);
  geometries.push(arrowGeo);
  materials.push(arrowMat);

  // Golden escape grace shield halo
  const shieldGeo = new THREE.RingGeometry(0.9, 1.08, 32);
  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const shieldRing = new THREE.Mesh(shieldGeo, shieldMat);
  shieldRing.rotation.x = -Math.PI / 2;
  shieldRing.position.y = 0.055;
  shieldRing.visible = false;
  root.add(shieldRing);
  geometries.push(shieldGeo);
  materials.push(shieldMat);

  // Frosty-white chalk Freeze Ring shown when runner is Frozen awaiting Revive
  const frozenGeo = new THREE.TorusGeometry(0.86, 0.1, 10, 28);
  const frozenMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: new THREE.Color(0xbae6fd),
    emissiveIntensity: 1.1,
    roughness: 0.3,
  });
  const frozenRing = new THREE.Mesh(frozenGeo, frozenMat);
  frozenRing.rotation.x = Math.PI / 2;
  frozenRing.position.y = 0.14;
  frozenRing.visible = false;
  root.add(frozenRing);
  geometries.push(frozenGeo);
  materials.push(frozenMat);

  // Swirling chalk-cloud Blinded Halo around head when hit by Chalk Pouch
  const blindGeo = new THREE.TorusGeometry(0.46, 0.07, 8, 20);
  const blindMat = new THREE.MeshBasicMaterial({
    color: 0xfaf7ef,
    transparent: true,
    opacity: 0.85,
  });
  const blindHalo = new THREE.Mesh(blindGeo, blindMat);
  blindHalo.rotation.x = Math.PI / 2;
  blindHalo.position.y = 2.05 * scale;
  blindHalo.visible = false;
  root.add(blindHalo);
  geometries.push(blindGeo);
  materials.push(blindMat);

  // Visible 3D Lunge / Tag Swipe Crescent Arc
  const swipeGeo = new THREE.RingGeometry(0.85, 2.05, 20, 1, -Math.PI * 0.45, Math.PI * 0.9);
  const swipeMat = new THREE.MeshBasicMaterial({
    color: team === 'blue' ? 0x7dd3fc : 0xfda4af,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const tagSwipeMesh = new THREE.Mesh(swipeGeo, swipeMat);
  tagSwipeMesh.rotation.x = -Math.PI / 2;
  tagSwipeMesh.rotation.z = -Math.PI / 2; // oriented toward +Z forward
  tagSwipeMesh.position.set(0, 0.95, 0.25);
  tagSwipeMesh.visible = false;
  root.add(tagSwipeMesh);
  geometries.push(swipeGeo);
  materials.push(swipeMat);

  // Floating "KING" badge for Kings
  if (isKing) {
    const kingBadge = createKingBadgeSprite(team, materials, textures);
    kingBadge.position.set(0, 3.65, 0);
    root.add(kingBadge);
  }

  // Floating player name sprite (Online Multiplayer friends)
  let nameSprite: THREE.Sprite | null = null;
  let nameTex: THREE.CanvasTexture | null = null;
  let nameMat: THREE.SpriteMaterial | null = null;
  let currentNameText: string | null = null;

  const setNameLabel = (label: string | null) => {
    if (isKing) return; // Kings always show their royal KING badge
    if (label === currentNameText) return;
    currentNameText = label;

    if (!label) {
      if (nameSprite) nameSprite.visible = false;
      return;
    }

    if (!nameSprite) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      nameTex = new THREE.CanvasTexture(c);
      nameTex.colorSpace = THREE.SRGBColorSpace;
      nameMat = new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthTest: false });
      nameSprite = new THREE.Sprite(nameMat);
      nameSprite.scale.set(2.35, 0.58, 1);
      nameSprite.position.set(0, 3.05 * scale, 0);
      nameSprite.renderOrder = 20;
      root.add(nameSprite);
    }

    const canvas = nameTex!.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(22, 14, 9, 0.8)';
    ctx.beginPath();
    ctx.roundRect(14, 8, 228, 46, 12);
    ctx.fill();
    ctx.strokeStyle = team === 'blue' ? 'rgba(96, 165, 250, 0.8)' : 'rgba(251, 113, 133, 0.8)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#fbf7f0';
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.slice(0, 14), 128, 32);

    nameTex!.needsUpdate = true;
    nameSprite.visible = true;
  };

  // Floating overhead chevron marker for human-controlled player
  const overheadMarker = new THREE.Group();
  overheadMarker.position.y = 2.52 * scale;
  overheadMarker.visible = false;
  const markerConeGeo = new THREE.ConeGeometry(0.22, 0.36, 4);
  markerConeGeo.rotateX(Math.PI);
  const markerMat = new THREE.MeshStandardMaterial({
    color: team === 'blue' ? 0x38bdf8 : 0xfb7185,
    emissive: new THREE.Color(team === 'blue' ? 0x0284c7 : 0xe11d48),
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });
  const markerCone = new THREE.Mesh(markerConeGeo, markerMat);
  overheadMarker.add(markerCone);
  root.add(overheadMarker);
  geometries.push(markerConeGeo);
  materials.push(markerMat);

  // Articulated body pivot
  const bodyPivot = new THREE.Group();
  bodyPivot.scale.setScalar(scale);
  root.add(bodyPivot);

  const skinColor = SKIN_TONES[(index + (team === 'red' ? 2 : 0)) % SKIN_TONES.length];
  const hairColor = HAIR_COLORS[(index + (team === 'red' ? 1 : 0)) % HAIR_COLORS.length];

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.72, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.88, metalness: 0.0 });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: isKing ? 0xf5ecd6 : team === 'blue' ? 0x172554 : 0x450a0a,
    roughness: isKing ? 0.55 : 0.84,
    metalness: isKing ? 0.1 : 0.0,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: isKing ? 0xeab308 : 0xf8f4ec,
    roughness: isKing ? 0.3 : 0.55,
    metalness: isKing ? 0.65 : 0.02,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isKing ? 0xfacc15 : team === 'blue' ? 0x60a5fa : 0xfbbf24,
    roughness: isKing ? 0.22 : 0.45,
    metalness: isKing ? 0.8 : 0.05,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x14110f, roughness: 0.25 });

  const jerseyTex = createJerseyTexture(team, isKing ? 'K' : String(index + 1), isKing);
  textures.push(jerseyTex);
  const jerseyMat = new THREE.MeshStandardMaterial({
    map: jerseyTex,
    roughness: isKing ? 0.45 : 0.68,
    metalness: isKing ? 0.15 : 0.02,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: isKing ? 0xfff8e6 : team === 'blue' ? 0x1e40af : 0xb91c1c,
    roughness: isKing ? 0.48 : 0.72,
  });
  materials.push(skinMat, hairMat, shortsMat, shoeMat, accentMat, eyeMat, jerseyMat, sleeveMat);

  // Torso
  const torsoGeo = new THREE.BoxGeometry(0.64, 0.72, 0.36);
  const torso = new THREE.Mesh(torsoGeo, jerseyMat);
  torso.position.y = 1.06;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);
  geometries.push(torsoGeo);

  // Collar trim (+ royal shoulder pauldrons & flowing golden cape for Kings!)
  const collarGeo = new THREE.CylinderGeometry(0.18, 0.21, 0.1, 8);
  const collar = new THREE.Mesh(collarGeo, accentMat);
  collar.position.y = 1.44;
  bodyPivot.add(collar);
  geometries.push(collarGeo);

  let capePivot: THREE.Group | null = null;
  if (isKing) {
    // Golden royal epaulettes
    const epGeo = new THREE.BoxGeometry(0.24, 0.1, 0.32);
    geometries.push(epGeo);
    const epL = new THREE.Mesh(epGeo, accentMat);
    epL.position.set(-0.4, 1.42, 0);
    const epR = new THREE.Mesh(epGeo, accentMat);
    epR.position.set(0.4, 1.42, 0);
    bodyPivot.add(epL, epR);

    // Flowing golden royal cape anchored at the King's back shoulders
    capePivot = new THREE.Group();
    capePivot.position.set(0, 1.38, -0.2);
    const capeMat = new THREE.MeshStandardMaterial({
      color: 0xf5b716,
      emissive: new THREE.Color(0x6e4700),
      emissiveIntensity: 0.25,
      roughness: 0.32,
      metalness: 0.48,
      side: THREE.DoubleSide,
    });
    const capeTrimMat = new THREE.MeshStandardMaterial({
      color: team === 'blue' ? 0x1d4ed8 : 0xdc2626,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    materials.push(capeMat, capeTrimMat);

    const capeUpperGeo = new THREE.BoxGeometry(0.68, 0.62, 0.05);
    const capeLowerGeo = new THREE.BoxGeometry(0.84, 0.56, 0.05);
    const capeHemGeo = new THREE.BoxGeometry(0.88, 0.12, 0.06);
    geometries.push(capeUpperGeo, capeLowerGeo, capeHemGeo);

    const upper = new THREE.Mesh(capeUpperGeo, capeMat);
    upper.position.set(0, -0.3, -0.08);
    upper.rotation.x = 0.22;
    upper.castShadow = true;

    const lower = new THREE.Mesh(capeLowerGeo, capeMat);
    lower.position.set(0, -0.82, -0.24);
    lower.rotation.x = 0.38;
    lower.castShadow = true;

    const hem = new THREE.Mesh(capeHemGeo, capeTrimMat);
    hem.position.set(0, -1.1, -0.36);
    hem.rotation.x = 0.38;

    capePivot.add(upper, lower, hem);
    bodyPivot.add(capePivot);
  }

  // Shorts / waist
  const hipGeo = new THREE.BoxGeometry(0.6, 0.28, 0.34);
  const hips = new THREE.Mesh(hipGeo, shortsMat);
  hips.position.y = 0.64;
  hips.castShadow = true;
  bodyPivot.add(hips);
  geometries.push(hipGeo);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.5;
  bodyPivot.add(headGroup);

  const headGeo = new THREE.BoxGeometry(0.46, 0.46, 0.44);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 0.22;
  head.castShadow = true;
  headGroup.add(head);
  geometries.push(headGeo);

  const hairCapGeo = new THREE.BoxGeometry(0.5, 0.2, 0.48);
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.position.set(0, 0.42, -0.02);
  hairCap.castShadow = true;
  headGroup.add(hairCap);
  geometries.push(hairCapGeo);

  const hairBackGeo = new THREE.BoxGeometry(0.48, 0.32, 0.14);
  const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
  hairBack.position.set(0, 0.24, -0.2);
  headGroup.add(hairBack);
  geometries.push(hairBackGeo);

  const eyeGeo = new THREE.BoxGeometry(0.07, 0.075, 0.04);
  geometries.push(eyeGeo);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.11, 0.23, 0.22);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.11, 0.23, 0.22);
  headGroup.add(eyeL, eyeR);

  let crownGroup: THREE.Group | null = null;
  if (isKing) {
    crownGroup = createGoldenCrown(team, geometries, materials);
    crownGroup.position.y = 0.64; // floats prominently above the King's head!
    headGroup.add(crownGroup);
  } else if (index % 2 === 0) {
    const bandGeo = new THREE.BoxGeometry(0.51, 0.07, 0.47);
    const band = new THREE.Mesh(bandGeo, accentMat);
    band.position.y = 0.34;
    headGroup.add(band);
    geometries.push(bandGeo);
  }

  // Arms
  const sleeveGeo = new THREE.BoxGeometry(0.2, 0.25, 0.22);
  const forearmGeo = new THREE.BoxGeometry(0.16, 0.36, 0.16);
  const wristGeo = new THREE.BoxGeometry(0.175, 0.08, 0.175);
  geometries.push(sleeveGeo, forearmGeo, wristGeo);

  const buildArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.42, 1.32, 0);
    const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
    sleeve.position.y = -0.1;
    sleeve.castShadow = true;
    const forearm = new THREE.Mesh(forearmGeo, skinMat);
    forearm.position.y = -0.38;
    forearm.castShadow = true;
    const wrist = new THREE.Mesh(wristGeo, accentMat);
    wrist.position.y = -0.46;
    arm.add(sleeve, forearm, wrist);
    return arm;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  bodyPivot.add(leftArm, rightArm);

  // Legs
  const thighGeo = new THREE.BoxGeometry(0.24, 0.28, 0.24);
  const shinGeo = new THREE.BoxGeometry(0.18, 0.3, 0.18);
  const sneakerGeo = new THREE.BoxGeometry(0.22, 0.14, 0.34);
  geometries.push(thighGeo, shinGeo, sneakerGeo);

  const buildLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.17, 0.56, 0);
    const thigh = new THREE.Mesh(thighGeo, shortsMat);
    thigh.position.y = -0.12;
    thigh.castShadow = true;
    const shin = new THREE.Mesh(shinGeo, skinMat);
    shin.position.y = -0.36;
    shin.castShadow = true;
    const shoe = new THREE.Mesh(sneakerGeo, shoeMat);
    shoe.position.set(0, -0.5, 0.05);
    shoe.castShadow = true;
    leg.add(thigh, shin, shoe);
    return leg;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  bodyPivot.add(leftLeg, rightLeg);

  return {
    root,
    bodyPivot,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    crownGroup,
    capePivot,
    kingGroundRing,
    controlRing,
    controlArrow,
    shieldRing,
    frozenRing,
    blindHalo,
    tagSwipeMesh,
    overheadMarker,
    contactShadow,
    setNameLabel,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      if (nameTex) nameTex.dispose();
      if (nameMat) nameMat.dispose();
    },
  };
}

export function updateCharacterPose(
  rig: CharacterRig,
  speedRatio: number,
  isDashing: boolean,
  swipeProgress: number, // 0 when idle, 1..0 during Tag lunge swipe
  isCaptured: boolean,
  isFrozen: boolean,
  isBlinded: boolean,
  isCelebrating: boolean,
  phaseTime: number
): void {
  // King spinning crown, glowing ground ring pulse & billowing golden cape
  if (rig.crownGroup) {
    rig.crownGroup.rotation.y = phaseTime * 2.2;
    rig.crownGroup.position.y = 0.64 + Math.sin(phaseTime * 3.8) * 0.06;
  }
  if (rig.kingGroundRing) {
    const sc = 1.0 + Math.sin(phaseTime * 4.0) * 0.07;
    rig.kingGroundRing.scale.set(sc, sc, 1);
  }
  if (rig.capePivot) {
    const billow = isDashing
      ? 0.68
      : speedRatio > 0.15
        ? 0.32 + Math.sin(phaseTime * 11) * 0.14
        : 0.08 + Math.sin(phaseTime * 2.8) * 0.06;
    rig.capePivot.rotation.x = billow;
  }

  // Visible Tag Swipe Crescent Arc + Lunge
  if (swipeProgress > 0.01) {
    rig.tagSwipeMesh.visible = true;
    const sweep = (1 - swipeProgress) * 1.15 - 0.55;
    rig.tagSwipeMesh.rotation.z = -Math.PI / 2 + sweep;
    const swipeScale = 0.8 + (1 - swipeProgress) * 0.35;
    rig.tagSwipeMesh.scale.set(swipeScale, swipeScale, 1);
    (rig.tagSwipeMesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.92, swipeProgress * 1.3);
  } else {
    rig.tagSwipeMesh.visible = false;
  }

  // Frozen statue ring & Blinded swirl
  rig.frozenRing.visible = isFrozen;
  if (isFrozen) {
    rig.frozenRing.rotation.z = phaseTime * 1.2;
  }
  rig.blindHalo.visible = isBlinded;
  if (isBlinded) {
    rig.blindHalo.rotation.z = phaseTime * 6.5;
    rig.blindHalo.position.x = Math.sin(phaseTime * 9) * 0.08;
  }

  if (isCelebrating) {
    const hop = Math.abs(Math.sin(phaseTime * 8.5)) * 0.42;
    rig.bodyPivot.position.y = hop;
    rig.bodyPivot.rotation.x = 0;
    rig.leftArm.rotation.x = -2.4 + Math.sin(phaseTime * 10) * 0.25;
    rig.rightArm.rotation.x = -2.4 - Math.sin(phaseTime * 10) * 0.25;
    rig.leftLeg.rotation.x = Math.sin(phaseTime * 8.5) * 0.35;
    rig.rightLeg.rotation.x = -Math.sin(phaseTime * 8.5) * 0.35;
    return;
  }

  if (isFrozen) {
    // Classic schoolyard "Freeze!" T-pose statue waiting for a teammate tag revive
    rig.bodyPivot.position.y = 0;
    rig.bodyPivot.rotation.x = 0;
    rig.leftArm.rotation.x = -0.35;
    rig.rightArm.rotation.x = -0.35;
    rig.leftArm.rotation.z = -0.95;
    rig.rightArm.rotation.z = 0.95;
    rig.leftLeg.rotation.x = 0.1;
    rig.rightLeg.rotation.x = -0.1;
    return;
  } else {
    rig.leftArm.rotation.z = 0;
    rig.rightArm.rotation.z = 0;
  }

  if (isCaptured) {
    const pulse = Math.sin(phaseTime * 3.8);
    rig.bodyPivot.position.y = Math.max(0, pulse) * 0.09;
    rig.bodyPivot.rotation.x = 0.04;
    rig.leftArm.rotation.x = -0.35 + Math.sin(phaseTime * 5.2) * 0.25;
    rig.rightArm.rotation.x = -1.95 + Math.sin(phaseTime * 7.2) * 0.38;
    rig.leftLeg.rotation.x = 0;
    rig.rightLeg.rotation.x = 0;
    return;
  }

  const clamped = Math.min(1.5, Math.max(0, speedRatio));
  if (clamped > 0.08) {
    const strideFreq = isDashing ? 16.5 : 10.5;
    const swing = Math.sin(phaseTime * strideFreq) * Math.min(1.0, 0.5 + clamped * 0.45);
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftArm.rotation.x = -swing * 1.0 - (isDashing ? 0.35 : 0);
    rig.rightArm.rotation.x = swing * 1.0 - (isDashing ? 0.35 : 0);

    rig.bodyPivot.position.y = Math.abs(Math.cos(phaseTime * strideFreq)) * (isDashing ? 0.15 : 0.09);
    rig.bodyPivot.rotation.x = isDashing ? 0.32 : 0.12 * clamped;
  } else {
    rig.bodyPivot.position.y = Math.sin(phaseTime * 3.0) * 0.02;
    rig.bodyPivot.rotation.x = 0;
    rig.leftLeg.rotation.x *= 0.82;
    rig.rightLeg.rotation.x *= 0.82;
    rig.leftArm.rotation.x *= 0.82;
    rig.rightArm.rotation.x *= 0.82;
  }

  // Forward reaching arm swipe during Tag!
  if (swipeProgress > 0.05) {
    rig.bodyPivot.rotation.x = Math.max(rig.bodyPivot.rotation.x, 0.32 * swipeProgress);
    rig.rightArm.rotation.x = -1.75;
    rig.leftArm.rotation.x = -0.75;
  }

  if (rig.overheadMarker.visible) {
    rig.overheadMarker.position.y = 2.58 + Math.sin(phaseTime * 5.2) * 0.11;
    rig.overheadMarker.rotation.y = phaseTime * 2.4;
  }
}
