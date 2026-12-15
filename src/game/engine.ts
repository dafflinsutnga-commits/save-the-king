import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { CharacterRig, createCharacterRig, updateCharacterPose } from './characters';
import {
  ArenaEnvironment,
  buildArenaEnvironment,
  createContactShadowTexture,
} from './environment';
import { ParticlePool } from './particles';
import {
  GameSimulation,
  isOnEnemyHalf,
  PlayerInput,
  SIM_CONSTANTS,
} from './simulation';
import {
  ARENA_CONFIGS,
  ArenaId,
  ChalkCloudZone,
  Difficulty,
  GameMode,
  HudSnapshot,
  KingStatus,
  MATCH_RULES,
  NetAgentSnapshot,
  NetMatchState,
  PlayerControlHud,
  PowerUpKind,
  PowerUpPickup,
  SimGameEvent,
  TeamId,
} from './types';

interface VisualAgent {
  id: string;
  team: TeamId;
  index: number;
  isKing: boolean;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  vx: number;
  vz: number;
  facing: number;
  targetFacing: number;
  captured: boolean;
  frozen: boolean;
  dashTimer: number;
  dashCooldown: number;
  tagSwipeTimer: number;
  tagCooldown: number;
  shieldTimer: number;
  blindTimer: number;
  chalkTrailTimer: number;
  ownerName: string | null;
  dustTimer: number;
  animTime: number;
  rig: CharacterRig;
}

interface PickupVisual {
  id: string;
  kind: PowerUpKind;
  group: THREE.Group;
  dispose: () => void;
}

interface CloudVisual {
  id: string;
  group: THREE.Group;
  materials: THREE.MeshBasicMaterial[];
  puffTimer: number;
  dispose: () => void;
}

// Reusable scratch objects (Zero GC inside render loop)
const _camTargetP1 = new THREE.Vector3();
const _camLookP1 = new THREE.Vector3();
const _camTargetP2 = new THREE.Vector3();
const _camLookP2 = new THREE.Vector3();
const _currentLookP1 = new THREE.Vector3();
const _currentLookP2 = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

/** Builds a distinctive 3D collectible pickup for Chalk Pouch or Referee Whistle */
function createPickupVisual(pickup: PowerUpPickup): PickupVisual {
  const group = new THREE.Group();
  group.position.set(pickup.x, 0, pickup.z);
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const isChalk = pickup.kind === 'chalk_pouch';
  const ringColor = isChalk ? 0xf8fafc : 0xfacc15;

  const ringGeo = new THREE.TorusGeometry(0.86, 0.06, 8, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: ringColor,
    transparent: true,
    opacity: 0.85,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);
  geos.push(ringGeo);
  mats.push(ringMat);

  const bobGroup = new THREE.Group();
  bobGroup.name = 'bob';
  bobGroup.position.y = 0.9;
  group.add(bobGroup);

  if (isChalk) {
    // Cream drawstring cloth chalk pouch with bright white chalk dust crest
    const bodyGeo = new THREE.SphereGeometry(0.42, 12, 10);
    bodyGeo.scale(1, 0.92, 0.92);
    const clothMat = new THREE.MeshStandardMaterial({
      color: 0xf5efe2,
      emissive: new THREE.Color(0x52524c),
      emissiveIntensity: 0.35,
      roughness: 0.72,
    });
    const tieGeo = new THREE.TorusGeometry(0.24, 0.055, 8, 16);
    const tieMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.5,
    });
    const topGeo = new THREE.ConeGeometry(0.26, 0.28, 10);
    const chalkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xe2e8f0),
      emissiveIntensity: 0.55,
      roughness: 0.85,
    });
    geos.push(bodyGeo, tieGeo, topGeo);
    mats.push(clothMat, tieMat, chalkMat);

    const pouch = new THREE.Mesh(bodyGeo, clothMat);
    pouch.castShadow = true;
    const tie = new THREE.Mesh(tieGeo, tieMat);
    tie.rotation.x = Math.PI / 2;
    tie.position.y = 0.3;
    const top = new THREE.Mesh(topGeo, chalkMat);
    top.rotation.x = Math.PI;
    top.position.y = 0.44;
    bobGroup.add(pouch, tie, top);
  } else {
    // Gleaming brass Referee Whistle with red lanyard loop
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: new THREE.Color(0x9a6700),
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.88,
    });
    const cordMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      roughness: 0.5,
    });
    const chamberGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.28, 14);
    chamberGeo.rotateZ(Math.PI / 2);
    const mouthGeo = new THREE.BoxGeometry(0.42, 0.18, 0.22);
    const cordGeo = new THREE.TorusGeometry(0.22, 0.04, 8, 16);
    geos.push(chamberGeo, mouthGeo, cordGeo);
    mats.push(brassMat, cordMat);

    const chamber = new THREE.Mesh(chamberGeo, brassMat);
    chamber.position.set(-0.12, 0, 0);
    chamber.castShadow = true;
    const mouth = new THREE.Mesh(mouthGeo, brassMat);
    mouth.position.set(0.24, 0.08, 0);
    mouth.castShadow = true;
    const cord = new THREE.Mesh(cordGeo, cordMat);
    cord.position.set(-0.42, 0, 0);
    bobGroup.add(chamber, mouth, cord);
  }

  return {
    id: pickup.id,
    kind: pickup.kind,
    group,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/** Builds a soft billowing chalk smokescreen cloud on the ground */
function createCloudVisual(cloud: ChalkCloudZone): CloudVisual {
  const group = new THREE.Group();
  group.position.set(cloud.x, 0, cloud.z);
  const geos: THREE.BufferGeometry[] = [];
  const materials: THREE.MeshBasicMaterial[] = [];

  const sphereGeo = new THREE.IcosahedronGeometry(1, 1);
  geos.push(sphereGeo);

  const offsets: Array<[number, number, number, number]> = [
    [0, 0.85, 0, cloud.radius * 0.62],
    [-cloud.radius * 0.42, 0.65, cloud.radius * 0.3, cloud.radius * 0.48],
    [cloud.radius * 0.44, 0.72, -cloud.radius * 0.26, cloud.radius * 0.5],
    [cloud.radius * 0.16, 0.6, cloud.radius * 0.44, cloud.radius * 0.42],
    [-cloud.radius * 0.28, 0.58, -cloud.radius * 0.4, cloud.radius * 0.44],
  ];

  offsets.forEach(([ox, oy, oz, r]) => {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfbfaf6,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    materials.push(mat);
    const puff = new THREE.Mesh(sphereGeo, mat);
    puff.position.set(ox, oy, oz);
    puff.scale.set(r, r * 0.68, r);
    group.add(puff);
  });

  // Ground chalk ring showing exact blind area
  const ringGeo = new THREE.RingGeometry(cloud.radius * 0.86, cloud.radius, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  geos.push(ringGeo);
  materials.push(ringMat);
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);

  return {
    id: cloud.id,
    group,
    materials,
    puffTimer: 0,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export class PlaygroundGameEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly onOnlineInput: (
    mx: number,
    mz: number,
    dash: boolean,
    tag: boolean
  ) => void;
  private readonly sound = new SoundEngine();
  private readonly sim = new GameSimulation();

  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraP1: THREE.PerspectiveCamera;
  private readonly cameraP2: THREE.PerspectiveCamera;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly particles: ParticlePool;
  private readonly contactTex: THREE.CanvasTexture;
  private readonly envMapTexture: THREE.Texture;

  private env: ArenaEnvironment;
  private currentArena: ArenaId = 'schoolyard';

  private readonly visuals = new Map<string, VisualAgent>();
  private readonly pickupVisuals = new Map<string, PickupVisual>();
  private readonly cloudVisuals = new Map<string, CloudVisual>();
  private readonly keys = new Set<string>();
  private readonly localInputMap = new Map<string, PlayerInput>();

  // Touch & keyboard action queues (separate Dash & Tag triggers)
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private pendingDashP1 = false;
  private pendingTagP1 = false;
  private pendingDashP2 = false;
  private pendingTagP2 = false;

  private mode: GameMode = '1p';
  private p1AgentId = 'blue-0';
  private p2AgentId = 'red-0';
  private onlineState: NetMatchState | null = null;
  private onlineMyAgentId = 'blue-0';

  private lastAudioPlaying = false;
  private lastAudioArena: ArenaId = 'schoolyard';

  private menuOrbitAngle = 0.45;
  private hitStopTimer = 0;
  private shakeP1 = 0;
  private shakeP2 = 0;
  private victoryFireworkTimer = 0;

  private frameId = 0;
  private lastTimestamp = 0;
  private hudEmitTimer = 0;
  private disposed = false;
  private contextLost = false;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onOnlineInput: (mx: number, mz: number, dash: boolean, tag: boolean) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onOnlineInput = onOnlineInput;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMapTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMapTexture;
    pmrem.dispose();

    // Dynamic 3-point outdoor lighting rig tuned per arena
    this.hemiLight = new THREE.HemisphereLight(0x9bc4f2, 0xa85d38, 0.95);
    this.hemiLight.position.set(0, 48, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffd296, 2.35);
    this.sunLight.position.set(-32, 24, 18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 110;
    this.sunLight.shadow.camera.left = -40;
    this.sunLight.shadow.camera.right = 40;
    this.sunLight.shadow.camera.top = 28;
    this.sunLight.shadow.camera.bottom = -28;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0xffb56b, 0.45);
    rimLight.position.set(28, 16, -22);
    this.scene.add(rimLight);

    this.cameraP1 = new THREE.PerspectiveCamera(48, w / h, 0.2, 240);
    this.cameraP2 = new THREE.PerspectiveCamera(48, Math.max(1, w / 2) / h, 0.2, 240);
    this.cameraP1.position.set(0, 19, 31);
    this.cameraP2.position.set(12, 14, 18);

    this.env = buildArenaEnvironment(this.renderer, 'schoolyard');
    this.scene.add(this.env.root);
    this.applyArenaLighting(this.env);

    this.particles = new ParticlePool();
    this.scene.add(this.particles.mesh);

    this.contactTex = createContactShadowTexture();
    this.createVisualCharacters();
    this.syncVisualsFromLocalSim(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraP1);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.emitHud(true);
    this.lastTimestamp = performance.now();
    this.startLoop();
  }

  private applyArenaLighting(env: ArenaEnvironment): void {
    const l = env.lighting;
    this.scene.background = new THREE.Color(l.bgHex);
    this.scene.fog = new THREE.FogExp2(l.fogHex, l.fogDensity);
    this.sunLight.color.setHex(l.sunHex);
    this.sunLight.intensity = l.sunIntensity;
    this.hemiLight.color.setHex(l.hemiSkyHex);
    this.hemiLight.groundColor.setHex(l.hemiGroundHex);
    this.hemiLight.intensity = l.hemiIntensity;
  }

  private switchArena(arenaId: ArenaId): void {
    if (this.currentArena === arenaId) return;
    this.currentArena = arenaId;
    this.scene.remove(this.env.root);
    this.env.dispose();
    this.env = buildArenaEnvironment(this.renderer, arenaId);
    this.scene.add(this.env.root);
    this.applyArenaLighting(this.env);
    this.clearDynamicProps();
  }

  private clearDynamicProps(): void {
    for (const p of this.pickupVisuals.values()) {
      this.scene.remove(p.group);
      p.dispose();
    }
    this.pickupVisuals.clear();
    for (const c of this.cloudVisuals.values()) {
      this.scene.remove(c.group);
      c.dispose();
    }
    this.cloudVisuals.clear();
  }

  private createVisualCharacters(): void {
    const teams: TeamId[] = ['blue', 'red'];
    for (const team of teams) {
      for (let i = 0; i < 5; i++) {
        const isKing = i === 4;
        const id = `${team}-${i}`;
        const rig = createCharacterRig(team, i, isKing, this.contactTex);
        this.scene.add(rig.root);
        this.visuals.set(id, {
          id,
          team,
          index: i,
          isKing,
          x: 0,
          z: 0,
          targetX: 0,
          targetZ: 0,
          vx: 0,
          vz: 0,
          facing: team === 'blue' ? Math.PI / 2 : -Math.PI / 2,
          targetFacing: team === 'blue' ? Math.PI / 2 : -Math.PI / 2,
          captured: isKing,
          frozen: false,
          dashTimer: 0,
          dashCooldown: 0,
          tagSwipeTimer: 0,
          tagCooldown: 0,
          shieldTimer: 0,
          blindTimer: 0,
          chalkTrailTimer: 0,
          ownerName: null,
          dustTimer: 0,
          animTime: Math.random() * 10,
          rig,
        });
      }
    }
  }

  // --- Public Controls API ---

  public setArenaPreview(arenaId: ArenaId): void {
    this.switchArena(arenaId);
    this.sim.setArena(arenaId);
    this.syncVisualsFromLocalSim(true);
    this.emitHud(true);
  }

  public startLocalGame(mode: '1p' | '2p', difficulty: Difficulty, arena: ArenaId): void {
    this.sound.unlock();
    this.mode = mode;
    this.onlineState = null;
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.pendingDashP1 = false;
    this.pendingTagP1 = false;
    this.pendingDashP2 = false;
    this.pendingTagP2 = false;
    this.particles.clear();

    this.switchArena(arena);
    this.sim.startNewMatch(difficulty, arena);
    this.p1AgentId = 'blue-0';
    this.p2AgentId = 'red-0';
    this.syncVisualsFromLocalSim(true);
    this.snapCamerasToPlayers();
    this.processEvents(this.sim.drainEvents());
    this.updateControlIndicators();
    this.syncGameplayAudio();
    this.emitHud(true);
  }

  public enterOnlineLobby(myAgentId: string, arena: ArenaId): void {
    this.sound.unlock();
    this.mode = 'online';
    this.onlineMyAgentId = myAgentId;
    this.onlineState = null;
    this.switchArena(arena);
    this.sim.startMenuAttract(arena);
    this.syncVisualsFromLocalSim(true);
    this.updateControlIndicators();
    this.syncGameplayAudio();
    this.emitHud(true);
  }

  public setOnlineMyAgentId(agentId: string): void {
    this.onlineMyAgentId = agentId;
    this.updateControlIndicators();
  }

  public applyOnlineMatchState(state: NetMatchState): void {
    const firstFrame = this.onlineState === null;
    this.mode = 'online';
    this.onlineState = state;

    if (state.arena !== this.currentArena) {
      this.switchArena(state.arena);
    }

    for (const snap of state.agents) {
      const v = this.visuals.get(snap.id);
      if (!v) continue;
      if (firstFrame || Math.hypot(snap.x - v.x, snap.z - v.z) > 6) {
        v.x = snap.x;
        v.z = snap.z;
        v.facing = snap.facing;
      }
      v.targetX = snap.x;
      v.targetZ = snap.z;
      v.targetFacing = snap.facing;
      v.vx = snap.vx;
      v.vz = snap.vz;
      v.captured = snap.captured;
      v.frozen = snap.frozen;
      v.dashTimer = snap.dashTimer;
      v.dashCooldown = snap.dashCooldown;
      v.tagSwipeTimer = snap.tagSwipeTimer;
      v.tagCooldown = snap.tagCooldown;
      v.shieldTimer = snap.shieldTimer;
      v.blindTimer = snap.blindTimer;
      v.chalkTrailTimer = snap.chalkTrailTimer;
      v.ownerName = snap.ownerName;
      v.rig.setNameLabel(snap.ownerName);
    }

    if (firstFrame) {
      this.snapCamerasToPlayers();
    }
    this.processEvents(state.events);
    this.updateControlIndicators();
    this.syncGameplayAudio();
    this.emitHud(true);
  }

  public restartLocalMatch(): void {
    if (this.mode === 'online') return;
    this.startLocalGame(this.mode, this.sim.difficulty, this.currentArena);
  }

  public returnToMenu(): void {
    this.mode = '1p';
    this.onlineState = null;
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.pendingDashP1 = false;
    this.pendingTagP1 = false;
    this.pendingDashP2 = false;
    this.pendingTagP2 = false;
    this.particles.clear();
    this.clearDynamicProps();
    for (const v of this.visuals.values()) {
      v.ownerName = null;
      v.rig.setNameLabel(null);
    }
    this.sim.startMenuAttract(this.currentArena);
    this.syncVisualsFromLocalSim(true);
    this.updateControlIndicators();
    this.syncGameplayAudio();
    this.emitHud(true);
  }

  public setTouchMove(x: number, z: number): void {
    this.touchMoveX = x;
    this.touchMoveZ = z;
  }

  public triggerTouchDash(): void {
    this.sound.unlock();
    if (this.getCurrentPhase() !== 'playing') return;
    this.pendingDashP1 = true;
    if (this.mode === 'online') {
      const move = this.readP1MoveInput();
      this.onOnlineInput(move.x, move.z, true, false);
      this.pendingDashP1 = false;
    }
  }

  public triggerTouchTag(): void {
    this.sound.unlock();
    if (this.getCurrentPhase() !== 'playing') return;
    this.pendingTagP1 = true;
    if (this.mode === 'online') {
      const move = this.readP1MoveInput();
      this.onOnlineInput(move.x, move.z, false, true);
      this.pendingTagP1 = false;
    }
  }

  public switchPlayerTeammate(player: 1 | 2): void {
    if (this.mode === 'online') return;
    if (this.sim.phase !== 'playing') return;

    const team: TeamId = player === 1 ? 'blue' : 'red';
    const currentId = player === 1 ? this.p1AgentId : this.p2AgentId;
    const controllable = this.sim.agents.filter(
      (a) => a.team === team && !a.captured && !a.frozen && !a.isKing
    );
    if (controllable.length <= 1) return;

    const idx = controllable.findIndex((a) => a.id === currentId);
    const next = controllable[(idx + 1) % controllable.length];
    if (player === 1) this.p1AgentId = next.id;
    else this.p2AgentId = next.id;

    this.sound.playSwitch();
    this.updateControlIndicators();
    this.emitHud(true);
  }

  public toggleMute(): boolean {
    this.sound.unlock();
    const muted = this.sound.toggleMute();
    this.syncGameplayAudio(true);
    this.emitHud(true);
    return muted;
  }

  private getCurrentPhase() {
    if (this.mode === 'online') {
      return this.onlineState ? this.onlineState.phase : 'lobby';
    }
    return this.sim.phase;
  }

  private syncGameplayAudio(force = false): void {
    const activePlay = this.getCurrentPhase() === 'playing';
    if (!force && activePlay === this.lastAudioPlaying && this.currentArena === this.lastAudioArena) {
      return;
    }
    this.lastAudioPlaying = activePlay;
    this.lastAudioArena = this.currentArena;
    this.sound.setGameplayAudioState(activePlay, this.currentArena);
  }

  private snapCamerasToPlayers(): void {
    const p1Id = this.mode === 'online' ? this.onlineMyAgentId : this.p1AgentId;
    const v1 = this.visuals.get(p1Id);
    if (v1) {
      this.cameraP1.position.set(v1.x, 13.5, v1.z + 15.0);
      _currentLookP1.set(v1.x, 0.95, v1.z);
    }
    const v2 = this.visuals.get(this.p2AgentId);
    if (v2) {
      this.cameraP2.position.set(v2.x, 13.5, v2.z + 15.0);
      _currentLookP2.set(v2.x, 0.95, v2.z);
    }
  }

  private ensureLocalControllable(player: 1 | 2): void {
    const team: TeamId = player === 1 ? 'blue' : 'red';
    const currentId = player === 1 ? this.p1AgentId : this.p2AgentId;
    const current = this.sim.getAgent(currentId);
    if (current && !current.captured && !current.frozen && !current.isKing) return;

    const freeRunner = this.sim.agents.find(
      (a) => a.team === team && !a.captured && !a.frozen && !a.isKing
    );
    if (freeRunner) {
      if (player === 1) this.p1AgentId = freeRunner.id;
      else this.p2AgentId = freeRunner.id;
      this.updateControlIndicators();
    }
  }

  private updateControlIndicators(): void {
    const phase = this.getCurrentPhase();
    const activePlay = phase === 'playing';
    const p1Id = this.mode === 'online' ? this.onlineMyAgentId : this.p1AgentId;

    for (const v of this.visuals.values()) {
      const isP1 = activePlay && v.id === p1Id;
      const isP2 = activePlay && this.mode === '2p' && v.id === this.p2AgentId;
      const controlled = isP1 || isP2;
      v.rig.controlRing.visible = controlled;
      v.rig.controlArrow.visible = controlled && !v.captured && !v.frozen;
      v.rig.overheadMarker.visible = controlled;
      v.rig.shieldRing.visible = activePlay && !v.captured && !v.frozen && v.shieldTimer > 0.05;
    }
  }

  private processEvents(events: SimGameEvent[]): void {
    const p1Id = this.mode === 'online' ? this.onlineMyAgentId : this.p1AgentId;

    for (const ev of events) {
      if (ev.type === 'whistle') {
        this.sound.playWhistleStart(false);
        this.particles.clear();
        this.snapCamerasToPlayers();
      } else if (ev.type === 'dash') {
        const v = this.visuals.get(ev.agentId);
        if (v) this.particles.emitSprintDust(v.x, v.z, true, ev.inMud);
        if (
          ev.agentId === p1Id ||
          (this.mode === '2p' && ev.agentId === this.p2AgentId)
        ) {
          this.sound.playDash(ev.inMud);
        }
      } else if (ev.type === 'tag_swipe') {
        if (
          ev.agentId === p1Id ||
          (this.mode === '2p' && ev.agentId === this.p2AgentId)
        ) {
          this.sound.playTagSwipe();
        }
      } else if (ev.type === 'freeze') {
        this.particles.emitChalkTagBurst(ev.x, ev.z);
        this.sound.playTagFreeze();
        if (this.mode !== 'online') {
          this.hitStopTimer = 0.036;
        }
        if (ev.taggerId === p1Id || ev.targetId === p1Id) {
          this.shakeP1 = 0.42;
        }
        if (
          this.mode === '2p' &&
          (ev.taggerId === this.p2AgentId || ev.targetId === this.p2AgentId)
        ) {
          this.shakeP2 = 0.42;
        }
        if (this.mode !== 'online') {
          this.ensureLocalControllable(1);
          if (this.mode === '2p') this.ensureLocalControllable(2);
        }
      } else if (ev.type === 'revive') {
        const target = this.visuals.get(ev.targetId);
        const hex = target?.team === 'red' ? 0xfb7185 : 0x38bdf8;
        this.particles.emitReviveBurst(ev.x, ev.z, hex);
        this.sound.playReviveChime();
      } else if (ev.type === 'jailbreak') {
        this.particles.emitPrisonBreak(ev.x, ev.z, ev.team === 'blue' ? 0x3b82f6 : 0xef4444);
        this.sound.playSchoolBellBreak();
        this.shakeP1 = Math.max(this.shakeP1, 0.36);
        this.shakeP2 = Math.max(this.shakeP2, 0.36);
      } else if (ev.type === 'powerup') {
        if (ev.kind === 'chalk_pouch') {
          this.particles.emitChalkCloudPuff(ev.x, ev.z);
          this.sound.playChalkPouch();
        } else {
          this.particles.emitPrisonBreak(ev.x, ev.z, 0xfacc15);
          this.sound.playWhistleStart(true);
        }
      } else if (ev.type === 'round_win' || ev.type === 'match_win') {
        const hex = ev.winner === 'blue' ? 0x3b82f6 : 0xef4444;
        for (const v of this.visuals.values()) {
          if (v.team === ev.winner) {
            this.particles.emitVictoryBurst(v.x, v.z, hex);
          }
        }
        this.sound.playVictoryFanfare();
      }
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    const code = e.code;
    const phase = this.getCurrentPhase();
    if (
      phase === 'playing' &&
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(code)
    ) {
      e.preventDefault();
    }

    const wasDown = this.keys.has(code);
    this.keys.add(code);

    if (phase !== 'playing' || wasDown) return;
    this.sound.unlock();

    // Dedicated Laptop Keys:
    // 1P / Blue Team: W A S D Move, Left Shift Dash, Spacebar Tag/Free/Revive, E Switch
    if (code === 'ShiftLeft' || (this.mode !== '2p' && code === 'ShiftRight')) {
      this.pendingDashP1 = true;
      if (this.mode === 'online') {
        const move = this.readP1MoveInput();
        this.onOnlineInput(move.x, move.z, true, false);
        this.pendingDashP1 = false;
      }
    } else if (code === 'Space') {
      this.pendingTagP1 = true;
      if (this.mode === 'online') {
        const move = this.readP1MoveInput();
        this.onOnlineInput(move.x, move.z, false, true);
        this.pendingTagP1 = false;
      }
    } else if (code === 'KeyE' && this.mode !== 'online') {
      this.switchPlayerTeammate(1);
    }

    // 2P Split-Screen / Red Team: Arrow Keys Move, Right Shift (or M) Dash, Enter Tag/Free/Revive, / Switch
    if (this.mode === '2p') {
      if (code === 'ShiftRight' || code === 'KeyM') {
        this.pendingDashP2 = true;
      } else if (code === 'Enter' || code === 'NumpadEnter') {
        this.pendingTagP2 = true;
      } else if (code === 'Slash') {
        this.switchPlayerTeammate(2);
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readP1MoveInput(): { x: number; z: number } {
    let x = this.touchMoveX;
    let z = this.touchMoveZ;
    const allowArrows = this.mode !== '2p';
    if (this.keys.has('KeyA') || (allowArrows && this.keys.has('ArrowLeft'))) x -= 1;
    if (this.keys.has('KeyD') || (allowArrows && this.keys.has('ArrowRight'))) x += 1;
    if (this.keys.has('KeyW') || (allowArrows && this.keys.has('ArrowUp'))) z -= 1;
    if (this.keys.has('KeyS') || (allowArrows && this.keys.has('ArrowDown'))) z += 1;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  private readP2MoveInput(): { x: number; z: number } {
    let x = 0;
    let z = 0;
    if (this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('ArrowDown')) z += 1;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  private syncVisualsFromLocalSim(immediate: boolean): void {
    for (const a of this.sim.agents) {
      const v = this.visuals.get(a.id);
      if (!v) continue;
      v.targetX = a.x;
      v.targetZ = a.z;
      v.targetFacing = a.facing;
      if (immediate) {
        v.x = a.x;
        v.z = a.z;
        v.facing = a.facing;
      }
      v.vx = a.vx;
      v.vz = a.vz;
      v.captured = a.captured;
      v.frozen = a.frozen;
      v.dashTimer = a.dashTimer;
      v.dashCooldown = a.dashCooldown;
      v.tagSwipeTimer = a.tagSwipeTimer;
      v.tagCooldown = a.tagCooldown;
      v.shieldTimer = a.shieldTimer;
      v.blindTimer = a.blindTimer;
      v.chalkTrailTimer = a.chalkTrailTimer;
      v.ownerName = a.ownerName;
    }
  }

  private syncPickupsAndClouds(dt: number, elapsed: number): void {
    const pickups =
      this.mode === 'online' && this.onlineState ? this.onlineState.pickups : this.sim.pickups;
    const clouds =
      this.mode === 'online' && this.onlineState ? this.onlineState.clouds : this.sim.clouds;

    // Sync Power-Up Pickups
    const activePickupIds = new Set<string>();
    for (const p of pickups) {
      activePickupIds.add(p.id);
      let pv = this.pickupVisuals.get(p.id);
      if (!pv) {
        pv = createPickupVisual(p);
        this.scene.add(pv.group);
        this.pickupVisuals.set(p.id, pv);
      }
      pv.group.position.set(p.x, 0, p.z);
      const bob = pv.group.getObjectByName('bob');
      if (bob) {
        bob.position.y = 0.92 + Math.sin(elapsed * 3.4 + p.x) * 0.16;
        bob.rotation.y = elapsed * 2.1;
      }
    }
    for (const [id, pv] of this.pickupVisuals.entries()) {
      if (!activePickupIds.has(id)) {
        this.scene.remove(pv.group);
        pv.dispose();
        this.pickupVisuals.delete(id);
      }
    }

    // Sync Chalk Pouch Dust Clouds
    const activeCloudIds = new Set<string>();
    for (const c of clouds) {
      activeCloudIds.add(c.id);
      let cv = this.cloudVisuals.get(c.id);
      if (!cv) {
        cv = createCloudVisual(c);
        this.scene.add(cv.group);
        this.cloudVisuals.set(c.id, cv);
      }
      cv.group.rotation.y = elapsed * 0.45;
      const fade = THREE.MathUtils.clamp(c.ttl / 1.2, 0.12, 1.0);
      cv.materials.forEach((m, idx) => {
        m.opacity = (idx === cv!.materials.length - 1 ? 0.48 : 0.44) * fade;
      });
      cv.puffTimer -= dt;
      if (cv.puffTimer <= 0) {
        cv.puffTimer = 0.55;
        this.particles.emitChalkCloudPuff(c.x, c.z);
      }
    }
    for (const [id, cv] of this.cloudVisuals.entries()) {
      if (!activeCloudIds.has(id)) {
        this.scene.remove(cv.group);
        cv.dispose();
        this.cloudVisuals.delete(id);
      }
    }
  }

  private stepFrame(dt: number): void {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    const phase = this.getCurrentPhase();

    if (this.mode === 'online') {
      if (phase === 'playing') {
        const move = this.readP1MoveInput();
        this.onOnlineInput(move.x, move.z, this.pendingDashP1, this.pendingTagP1);
        this.pendingDashP1 = false;
        this.pendingTagP1 = false;
      } else if (phase === 'lobby') {
        this.sim.step(dt, this.localInputMap);
        this.syncVisualsFromLocalSim(false);
      }
    } else {
      this.localInputMap.clear();
      if (this.sim.phase === 'playing') {
        this.ensureLocalControllable(1);
        const p1Move = this.readP1MoveInput();
        this.localInputMap.set(this.p1AgentId, {
          mx: p1Move.x,
          mz: p1Move.z,
          dash: this.pendingDashP1,
          tag: this.pendingTagP1,
        });
        this.pendingDashP1 = false;
        this.pendingTagP1 = false;

        if (this.mode === '2p') {
          this.ensureLocalControllable(2);
          const p2Move = this.readP2MoveInput();
          this.localInputMap.set(this.p2AgentId, {
            mx: p2Move.x,
            mz: p2Move.z,
            dash: this.pendingDashP2,
            tag: this.pendingTagP2,
          });
          this.pendingDashP2 = false;
          this.pendingTagP2 = false;
        }
      }
      this.sim.step(dt, this.localInputMap);
      this.syncVisualsFromLocalSim(false);
      this.processEvents(this.sim.drainEvents());
    }

    this.syncGameplayAudio();

    const t = performance.now() * 0.001;
    // Animate trees, rain streaks & puddle ripples
    for (let i = 0; i < this.env.swayingObjects.length; i++) {
      const c = this.env.swayingObjects[i];
      c.rotation.z = Math.sin(t * 1.1 + i * 0.9) * 0.032;
      c.rotation.x = Math.cos(t * 0.85 + i * 1.3) * 0.024;
    }
    this.env.updateWeather(dt, t);

    // Sync Power-up Pickups & Chalk Clouds
    this.syncPickupsAndClouds(dt, t);

    const blueStatus: KingStatus =
      this.mode === 'online' && this.onlineState
        ? this.onlineState.blue.kingStatus
        : this.sim.blueKingStatus;
    const redStatus: KingStatus =
      this.mode === 'online' && this.onlineState
        ? this.onlineState.red.kingStatus
        : this.sim.redKingStatus;

    const animatePrison = (
      visual: ArenaEnvironment['bluePrisonVisual'],
      status: KingStatus
    ) => {
      const speed = status === 'ESCAPING!' ? 8.5 : 2.6;
      const pulse = 0.5 + 0.5 * Math.sin(t * speed);
      const ringMat = visual.glowRing.material as THREE.MeshStandardMaterial;
      const veilMat = visual.veilMesh.material as THREE.MeshBasicMaterial;
      ringMat.emissiveIntensity = status === 'ESCAPING!' ? 1.0 + pulse * 1.4 : 0.75 + pulse * 0.55;
      veilMat.opacity = status === 'ESCAPING!' ? 0.08 + pulse * 0.16 : 0.1 + pulse * 0.08;
      visual.pointLight.intensity = status === 'ESCAPING!' ? 2.4 + pulse * 2.0 : 1.7 + pulse * 0.7;
    };
    animatePrison(this.env.bluePrisonVisual, redStatus);
    animatePrison(this.env.redPrisonVisual, blueStatus);

    const winningTeam =
      this.mode === 'online' && this.onlineState
        ? this.onlineState.winner || this.onlineState.roundWinner
        : this.sim.winner || this.sim.roundWinner;
    const isCelebratingPhase = phase === 'victory' || phase === 'round_over';

    if (isCelebratingPhase && winningTeam) {
      this.victoryFireworkTimer -= dt;
      if (this.victoryFireworkTimer <= 0) {
        this.victoryFireworkTimer = 0.72;
        const winners = Array.from(this.visuals.values()).filter((v) => v.team === winningTeam);
        if (winners.length > 0) {
          const pick = winners[Math.floor(Math.random() * winners.length)];
          this.particles.emitVictoryBurst(
            pick.x,
            pick.z,
            winningTeam === 'blue' ? 0x3b82f6 : 0xef4444
          );
        }
      }
    }

    const isRainy = this.currentArena === 'rainy';
    const lerpLambda = this.mode === 'online' ? 18 : 34;

    for (const v of this.visuals.values()) {
      v.animTime += dt;
      v.x = THREE.MathUtils.damp(v.x, v.targetX, lerpLambda, dt);
      v.z = THREE.MathUtils.damp(v.z, v.targetZ, lerpLambda, dt);

      let diff = v.targetFacing - v.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.facing += diff * (1 - Math.exp(-16 * dt));

      v.rig.root.position.set(v.x, 0, v.z);
      v.rig.root.rotation.y = v.facing;
      v.rig.shieldRing.visible =
        phase === 'playing' && !v.captured && !v.frozen && v.shieldTimer > 0.05;

      const speed = Math.hypot(v.vx, v.vz);
      if (!v.captured && !v.frozen && speed > 0.45 && !isCelebratingPhase) {
        v.dustTimer -= dt;
        if (v.dustTimer <= 0) {
          this.particles.emitSprintDust(v.x, v.z, v.dashTimer > 0, isRainy);
          v.dustTimer = v.dashTimer > 0 ? 0.04 : 0.16;
        }
      }

      const swipeProgress =
        v.tagSwipeTimer > 0
          ? THREE.MathUtils.clamp(v.tagSwipeTimer / SIM_CONSTANTS.TAG_SWIPE_DURATION, 0, 1)
          : 0;

      updateCharacterPose(
        v.rig,
        speed / SIM_CONSTANTS.BASE_RUNNER_SPEED,
        v.dashTimer > 0,
        swipeProgress,
        v.captured,
        v.frozen,
        v.blindTimer > 0,
        isCelebratingPhase && v.team === winningTeam,
        v.animTime
      );
    }

    this.updateControlIndicators();
    this.particles.update(dt);
  }

  private getOnlineCameraTarget(): VisualAgent | undefined {
    const mine = this.visuals.get(this.onlineMyAgentId);
    if (!mine) return undefined;
    if (!mine.captured && !mine.frozen) return mine;

    let bestFriend: VisualAgent | undefined;
    let bestDist = Infinity;
    for (const v of this.visuals.values()) {
      if (v.team === mine.team && !v.captured && !v.frozen && !v.isKing) {
        const d = Math.hypot(v.x - mine.x, v.z - mine.z);
        if (d < bestDist) {
          bestDist = d;
          bestFriend = v;
        }
      }
    }
    return bestFriend ?? mine;
  }

  private updateCameras(dt: number): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const phase = this.getCurrentPhase();
    const cfg = ARENA_CONFIGS[this.currentArena];

    if (phase === 'menu' || phase === 'lobby') {
      this.menuOrbitAngle += dt * 0.13;
      const radius = this.currentArena === 'gully' ? 32 : 35;
      this.cameraP1.aspect = w / h;
      this.cameraP1.fov = THREE.MathUtils.damp(this.cameraP1.fov, 46, 5, dt);
      this.cameraP1.updateProjectionMatrix();
      this.cameraP1.position.set(
        Math.sin(this.menuOrbitAngle) * radius,
        16.2 + Math.sin(this.menuOrbitAngle * 1.4) * 1.5,
        Math.cos(this.menuOrbitAngle) * (this.currentArena === 'gully' ? 16 : 23) + 8
      );
      this.cameraP1.lookAt(0, 1.2, -1);
      return;
    }

    if (phase === 'victory' || phase === 'round_over') {
      this.menuOrbitAngle += dt * 0.34;
      const focusTeam =
        (this.mode === 'online' && this.onlineState
          ? this.onlineState.winner || this.onlineState.roundWinner
          : this.sim.winner || this.sim.roundWinner) ?? 'blue';
      const king = this.visuals.get(`${focusTeam}-4`);
      const fx = king ? king.x : focusTeam === 'blue' ? -6 : 6;
      const fz = king ? king.z : 0;

      this.cameraP1.aspect = w / h;
      this.cameraP1.fov = THREE.MathUtils.damp(this.cameraP1.fov, 45, 5, dt);
      this.cameraP1.updateProjectionMatrix();
      _camTargetP1.set(
        fx + Math.sin(this.menuOrbitAngle) * 13.5,
        8.8,
        fz + Math.cos(this.menuOrbitAngle) * 13.5
      );
      this.cameraP1.position.lerp(_camTargetP1, 1 - Math.exp(-3.5 * dt));
      this.cameraP1.lookAt(fx, 1.4, fz);
      return;
    }

    const clampX = cfg.halfLength - 3.5;
    const clampZMax = cfg.halfWidth + 16;

    const updateChaseCam = (
      cam: THREE.PerspectiveCamera,
      agent: VisualAgent | undefined,
      aspect: number,
      targetPos: THREE.Vector3,
      lookGoal: THREE.Vector3,
      currentLook: THREE.Vector3,
      shakeAmount: number,
      isSplit: boolean
    ) => {
      if (!agent) return;
      const leadX = agent.vx * 0.25;
      const leadZ = agent.vz * 0.18;
      const portraitBoost = aspect < 0.85 ? 4.2 : 0;
      const height = (isSplit ? 14.0 : 13.0) + portraitBoost;
      const backZ = (isSplit ? 14.8 : 13.8) + portraitBoost * 0.85;

      targetPos.set(
        THREE.MathUtils.clamp(agent.x + leadX, -clampX, clampX),
        height,
        THREE.MathUtils.clamp(agent.z + backZ + leadZ * 0.35, -2, clampZMax)
      );
      lookGoal.set(agent.x + leadX * 0.55, 0.95, agent.z + leadZ * 0.45);

      const dampAlpha = 1 - Math.exp(-7.5 * dt);
      cam.position.lerp(targetPos, dampAlpha);
      currentLook.lerp(lookGoal, 1 - Math.exp(-10 * dt));

      if (shakeAmount > 0.005) {
        cam.position.x += (Math.random() - 0.5) * shakeAmount;
        cam.position.y += (Math.random() - 0.5) * shakeAmount * 0.7;
      }

      const targetFov = agent.dashTimer > 0 ? 54 : 48;
      cam.fov = THREE.MathUtils.damp(cam.fov, targetFov, 11, dt);
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
      cam.lookAt(currentLook);
    };

    this.shakeP1 = Math.max(0, this.shakeP1 - dt * 1.9);
    this.shakeP2 = Math.max(0, this.shakeP2 - dt * 1.9);

    if (this.mode === '2p') {
      const halfW = Math.max(1, Math.floor(w / 2));
      const v1 = this.visuals.get(this.p1AgentId);
      const v2 = this.visuals.get(this.p2AgentId);
      updateChaseCam(
        this.cameraP1,
        v1,
        halfW / h,
        _camTargetP1,
        _camLookP1,
        _currentLookP1,
        this.shakeP1,
        true
      );
      updateChaseCam(
        this.cameraP2,
        v2,
        Math.max(1, w - halfW) / h,
        _camTargetP2,
        _camLookP2,
        _currentLookP2,
        this.shakeP2,
        true
      );
    } else {
      const target =
        this.mode === 'online'
          ? this.getOnlineCameraTarget()
          : this.visuals.get(this.p1AgentId);
      updateChaseCam(
        this.cameraP1,
        target,
        w / h,
        _camTargetP1,
        _camLookP1,
        _currentLookP1,
        this.shakeP1,
        false
      );
    }
  }

  private renderFrame(): void {
    if (this.contextLost) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const phase = this.getCurrentPhase();

    if (phase === 'playing' && this.mode === '2p') {
      const halfW = Math.floor(w / 2);
      this.renderer.setScissorTest(true);

      this.renderer.setViewport(0, 0, halfW, h);
      this.renderer.setScissor(0, 0, halfW, h);
      this.renderer.render(this.scene, this.cameraP1);

      this.renderer.setViewport(halfW, 0, w - halfW, h);
      this.renderer.setScissor(halfW, 0, w - halfW, h);
      this.renderer.render(this.scene, this.cameraP2);

      this.renderer.setScissorTest(false);
    } else {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.render(this.scene, this.cameraP1);
    }
  }

  private buildControlHud(agentId: string, netSnap?: NetAgentSnapshot): PlayerControlHud {
    const src = netSnap ?? this.visuals.get(agentId);
    if (!src) {
      return {
        agentId,
        runnerNumber: 1,
        isKing: false,
        dashReadyRatio: 0,
        tagReadyRatio: 0,
        isDashing: false,
        isSwiping: false,
        frozen: false,
        blinded: false,
        chalkTrailActive: false,
        safeOnHomeSide: true,
      };
    }
    return {
      agentId,
      runnerNumber: src.index + 1,
      isKing: src.isKing,
      dashReadyRatio: THREE.MathUtils.clamp(
        1 - src.dashCooldown / SIM_CONSTANTS.HUMAN_DASH_COOLDOWN,
        0,
        1
      ),
      tagReadyRatio: THREE.MathUtils.clamp(
        1 - src.tagCooldown / SIM_CONSTANTS.TAG_COOLDOWN,
        0,
        1
      ),
      isDashing: src.dashTimer > 0,
      isSwiping: src.tagSwipeTimer > 0,
      frozen: src.frozen,
      blinded: src.blindTimer > 0,
      chalkTrailActive: src.chalkTrailTimer > 0,
      safeOnHomeSide: !isOnEnemyHalf(src.team, src.x),
    };
  }

  private emitHud(force = false): void {
    if (!force && this.hudEmitTimer > 0) return;
    this.hudEmitTimer = 0.08;

    if (this.mode === 'online' && this.onlineState) {
      const s = this.onlineState;
      const mySnap = s.agents.find((a) => a.id === this.onlineMyAgentId);
      this.onHudUpdate({
        phase: s.phase,
        mode: 'online',
        arena: s.arena,
        difficulty: s.difficulty,
        roundNumber: s.roundNumber,
        roundsToWin: s.roundsToWin,
        roundTimeLeft: s.roundTimeLeft,
        elapsedSeconds: s.elapsedSeconds,
        blue: s.blue,
        red: s.red,
        p1: this.buildControlHud(this.onlineMyAgentId, mySnap),
        p2: null,
        banner: s.banner,
        roundWinner: s.roundWinner,
        roundWinReason: s.roundWinReason,
        winner: s.winner,
        winReason: s.winReason,
        muted: this.sound.isMuted(),
      });
      return;
    }

    this.onHudUpdate({
      phase: this.getCurrentPhase(),
      mode: this.mode,
      arena: this.currentArena,
      difficulty: this.sim.difficulty,
      roundNumber: this.sim.roundNumber,
      roundsToWin: MATCH_RULES.roundsToWin,
      roundTimeLeft: this.sim.roundTimeLeft,
      elapsedSeconds: this.sim.elapsedSeconds,
      blue: this.sim.getTeamHud('blue'),
      red: this.sim.getTeamHud('red'),
      p1: this.buildControlHud(this.p1AgentId),
      p2: this.mode === '2p' ? this.buildControlHud(this.p2AgentId) : null,
      banner: this.sim.banner,
      roundWinner: this.sim.roundWinner,
      roundWinReason: this.sim.roundWinReason,
      winner: this.sim.winner,
      winReason: this.sim.winReason,
      muted: this.sound.isMuted(),
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;

      this.stepFrame(dt);
      this.updateCameras(dt);
      this.renderFrame();

      this.hudEmitTimer -= dt;
      this.emitHud(false);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private handleResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.sound.dispose();
    this.clearDynamicProps();
    for (const v of this.visuals.values()) {
      v.rig.dispose();
    }
    this.env.dispose();
    this.particles.dispose();
    this.contactTex.dispose();
    this.envMapTexture.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
