export type TeamId = 'blue' | 'red';

export type GameMode = '1p' | '2p' | 'online';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type ArenaId = 'schoolyard' | 'rainy' | 'gully';

export type GamePhase = 'menu' | 'lobby' | 'playing' | 'round_over' | 'victory';

export type KingStatus = 'CAPTURED' | 'ESCAPING!' | 'SAFE';

export type PowerUpKind = 'chalk_pouch' | 'referee_whistle';

export type ObstacleStyle = 'bricks' | 'mud_bricks' | 'bicycle' | 'bench' | 'steps';

export interface ArenaObstacle {
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  rotationY: number;
  style: ObstacleStyle;
}

export interface MudPuddle {
  x: number;
  z: number;
  radius: number;
}

export interface ArenaConfig {
  id: ArenaId;
  name: string;
  tagline: string;
  twist: string;
  halfLength: number;
  halfWidth: number;
  prisonRadius: number;
  bluePrison: { x: number; z: number };
  redPrison: { x: number; z: number };
  friction: number; // 1.0 = normal crisp traction, 0.34 = slippery mud
  puddles: MudPuddle[];
  obstacles: ArenaObstacle[];
}

export interface PowerUpPickup {
  id: string;
  kind: PowerUpKind;
  x: number;
  z: number;
}

export interface ChalkCloudZone {
  id: string;
  team: TeamId; // team that dropped it (blinds enemy defenders)
  x: number;
  z: number;
  radius: number;
  ttl: number;
}

export interface EventBanner {
  id: number;
  text: string;
  subtext?: string;
  tone: 'blue' | 'red' | 'gold' | 'neutral';
}

export interface TeamHudState {
  freeRunners: number;
  frozenRunners: number;
  totalMembers: number;
  kingStatus: KingStatus;
  tagsLanded: number;
  revivesLanded: number;
  roundWins: number;
  rallyTimer: number;
}

export interface PlayerControlHud {
  agentId: string;
  runnerNumber: number;
  isKing: boolean;
  dashReadyRatio: number; // 0..1
  tagReadyRatio: number; // 0..1
  isDashing: boolean;
  isSwiping: boolean;
  frozen: boolean;
  blinded: boolean;
  chalkTrailActive: boolean;
  safeOnHomeSide: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  arena: ArenaId;
  difficulty: Difficulty;
  roundNumber: number;
  roundsToWin: number;
  roundTimeLeft: number;
  elapsedSeconds: number;
  blue: TeamHudState;
  red: TeamHudState;
  p1: PlayerControlHud;
  p2: PlayerControlHud | null;
  banner: EventBanner | null;
  roundWinner: TeamId | null;
  roundWinReason: string;
  winner: TeamId | null;
  winReason: string;
  muted: boolean;
}

// --- Online Multiplayer Protocol Types ---

export interface LobbyPlayer {
  clientId: string;
  name: string;
  team: TeamId;
  slotIndex: number;
  isHost: boolean;
}

export interface RoomLobbyState {
  roomCode: string;
  hostClientId: string;
  difficulty: Difficulty;
  arena: ArenaId;
  status: 'lobby' | 'playing';
  players: LobbyPlayer[];
  maxPlayers: number;
}

export interface NetAgentSnapshot {
  id: string;
  team: TeamId;
  index: number;
  isKing: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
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
}

export type SimGameEvent =
  | { type: 'whistle' }
  | { type: 'dash'; agentId: string; inMud: boolean }
  | { type: 'tag_swipe'; agentId: string }
  | { type: 'freeze'; x: number; z: number; taggerId: string; targetId: string; wasKing: boolean }
  | { type: 'revive'; x: number; z: number; reviverId: string; targetId: string }
  | { type: 'jailbreak'; x: number; z: number; team: TeamId; freedCount: number }
  | { type: 'powerup'; x: number; z: number; kind: PowerUpKind; team: TeamId }
  | { type: 'round_win'; winner: TeamId; reason: string }
  | { type: 'match_win'; winner: TeamId; reason: string };

export interface NetMatchState {
  phase: GamePhase;
  arena: ArenaId;
  difficulty: Difficulty;
  roundNumber: number;
  roundsToWin: number;
  roundTimeLeft: number;
  elapsedSeconds: number;
  blue: TeamHudState;
  red: TeamHudState;
  banner: EventBanner | null;
  roundWinner: TeamId | null;
  roundWinReason: string;
  winner: TeamId | null;
  winReason: string;
  agents: NetAgentSnapshot[];
  pickups: PowerUpPickup[];
  clouds: ChalkCloudZone[];
  events: SimGameEvent[];
}

export interface DifficultyConfig {
  label: string;
  description: string;
  botSpeedScale: number;
  botDashCooldown: number;
  botReactionDelay: number;
  botAggression: number;
}

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  easy: {
    label: 'Easy',
    description: 'Relaxed bots with slower reactions — ideal for casual play',
    botSpeedScale: 0.78,
    botDashCooldown: 2.8,
    botReactionDelay: 0.62,
    botAggression: 0.48,
  },
  medium: {
    label: 'Medium',
    description: 'Balanced schoolyard pace, flanks, and Freeze-Revive teamwork',
    botSpeedScale: 0.94,
    botDashCooldown: 2.0,
    botReactionDelay: 0.32,
    botAggression: 0.74,
  },
  hard: {
    label: 'Hard',
    description: 'Sharp prison guards, coordinated raids, and quick King intercepts',
    botSpeedScale: 1.05,
    botDashCooldown: 1.45,
    botReactionDelay: 0.14,
    botAggression: 0.94,
  },
};

export const MATCH_RULES = {
  roundDuration: 105, // 1:45 per round for rich tactical back-and-forth
  roundsToWin: 2, // Best-of-3 match
} as const;

export const ARENA_CONFIGS: Record<ArenaId, ArenaConfig> = {
  schoolyard: {
    id: 'schoolyard',
    name: 'Golden Schoolyard',
    tagline: 'Classic sunset earth & mango shade',
    twist: 'Normal traction · Balanced brick cover',
    halfLength: 25,
    halfWidth: 15,
    prisonRadius: 3.1,
    bluePrison: { x: -19.8, z: -9.8 },
    redPrison: { x: 19.8, z: 9.8 },
    friction: 1.0,
    puddles: [],
    obstacles: [
      { id: 'sb1', x: -13.6, z: -5.0, halfW: 1.6, halfD: 1.0, height: 1.45, rotationY: 0.04, style: 'bricks' },
      { id: 'sb2', x: -15.2, z: 6.2, halfW: 1.5, halfD: 1.15, height: 1.35, rotationY: -0.05, style: 'bricks' },
      { id: 'sb3', x: -6.5, z: -8.2, halfW: 1.3, halfD: 1.4, height: 1.55, rotationY: 0.03, style: 'bricks' },
      { id: 'sb4', x: -5.4, z: 3.4, halfW: 1.55, halfD: 0.95, height: 1.25, rotationY: -0.04, style: 'bricks' },
      { id: 'sb5', x: -10.8, z: 0.4, halfW: 1.25, halfD: 1.15, height: 1.4, rotationY: 0.02, style: 'bricks' },
      { id: 'sr1', x: 13.6, z: 5.0, halfW: 1.6, halfD: 1.0, height: 1.45, rotationY: -0.04, style: 'bricks' },
      { id: 'sr2', x: 15.2, z: -6.2, halfW: 1.5, halfD: 1.15, height: 1.35, rotationY: 0.05, style: 'bricks' },
      { id: 'sr3', x: 6.5, z: 8.2, halfW: 1.3, halfD: 1.4, height: 1.55, rotationY: -0.03, style: 'bricks' },
      { id: 'sr4', x: 5.4, z: -3.4, halfW: 1.55, halfD: 0.95, height: 1.25, rotationY: 0.04, style: 'bricks' },
      { id: 'sr5', x: 10.8, z: -0.4, halfW: 1.25, halfD: 1.15, height: 1.4, rotationY: -0.02, style: 'bricks' },
    ],
  },
  rainy: {
    id: 'rainy',
    name: 'Rainy Muddy Ground',
    tagline: 'Monsoon rain, puddles & dark wet mud',
    twist: 'Slippery physics · Skid momentum on mud & puddles',
    halfLength: 25,
    halfWidth: 15,
    prisonRadius: 3.1,
    bluePrison: { x: -19.8, z: -9.8 },
    redPrison: { x: 19.8, z: 9.8 },
    friction: 0.34,
    puddles: [
      { x: 0, z: 0, radius: 4.1 },
      { x: -8.5, z: 4.8, radius: 3.3 },
      { x: 8.5, z: -4.8, radius: 3.3 },
      { x: -11.5, z: -6.8, radius: 2.9 },
      { x: 11.5, z: 6.8, radius: 2.9 },
      { x: -3.5, z: -7.5, radius: 2.7 },
      { x: 3.5, z: 7.5, radius: 2.7 },
    ],
    obstacles: [
      { id: 'rb1', x: -13.8, z: -4.2, halfW: 1.55, halfD: 1.0, height: 1.4, rotationY: 0.05, style: 'mud_bricks' },
      { id: 'rb2', x: -14.8, z: 6.6, halfW: 1.5, halfD: 1.1, height: 1.3, rotationY: -0.06, style: 'mud_bricks' },
      { id: 'rb3', x: -6.2, z: -8.6, halfW: 1.25, halfD: 1.35, height: 1.45, rotationY: 0.04, style: 'mud_bricks' },
      { id: 'rb4', x: -5.6, z: 3.0, halfW: 1.5, halfD: 0.9, height: 1.2, rotationY: -0.03, style: 'mud_bricks' },
      { id: 'rr1', x: 13.8, z: 4.2, halfW: 1.55, halfD: 1.0, height: 1.4, rotationY: -0.05, style: 'mud_bricks' },
      { id: 'rr2', x: 14.8, z: -6.6, halfW: 1.5, halfD: 1.1, height: 1.3, rotationY: 0.06, style: 'mud_bricks' },
      { id: 'rr3', x: 6.2, z: 8.6, halfW: 1.25, halfD: 1.35, height: 1.45, rotationY: -0.04, style: 'mud_bricks' },
      { id: 'rr4', x: 5.6, z: -3.0, halfW: 1.5, halfD: 0.9, height: 1.2, rotationY: 0.03, style: 'mud_bricks' },
    ],
  },
  gully: {
    id: 'gully',
    name: 'Narrow Gully Street',
    tagline: 'Colorful houses, bicycles & stone steps',
    twist: 'Tight lanes · Ambush corners & Freeze-Revive plays',
    halfLength: 30,
    halfWidth: 9.2,
    prisonRadius: 2.75,
    bluePrison: { x: -24.5, z: -4.8 },
    redPrison: { x: 24.5, z: 4.8 },
    friction: 1.05,
    puddles: [],
    obstacles: [
      { id: 'gb1', x: -17.5, z: 3.2, halfW: 1.5, halfD: 0.85, height: 1.2, rotationY: 0.08, style: 'bicycle' },
      { id: 'gb2', x: -13.0, z: -4.6, halfW: 1.75, halfD: 0.85, height: 1.05, rotationY: 0.0, style: 'bench' },
      { id: 'gb3', x: -7.5, z: 4.5, halfW: 1.65, halfD: 1.15, height: 0.95, rotationY: 0.0, style: 'steps' },
      { id: 'gb4', x: -4.2, z: -2.6, halfW: 1.4, halfD: 0.8, height: 1.2, rotationY: -0.1, style: 'bicycle' },
      { id: 'gr1', x: 17.5, z: -3.2, halfW: 1.5, halfD: 0.85, height: 1.2, rotationY: -0.08, style: 'bicycle' },
      { id: 'gr2', x: 13.0, z: 4.6, halfW: 1.75, halfD: 0.85, height: 1.05, rotationY: 0.0, style: 'bench' },
      { id: 'gr3', x: 7.5, z: -4.5, halfW: 1.65, halfD: 1.15, height: 0.95, rotationY: 0.0, style: 'steps' },
      { id: 'gr4', x: 4.2, z: 2.6, halfW: 1.4, halfD: 0.8, height: 1.2, rotationY: 0.1, style: 'bicycle' },
    ],
  },
};

export const ARENA_LIST: ArenaId[] = ['schoolyard', 'rainy', 'gully'];
