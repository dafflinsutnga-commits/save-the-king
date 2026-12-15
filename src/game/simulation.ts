import {
  ARENA_CONFIGS,
  ArenaConfig,
  ArenaId,
  ChalkCloudZone,
  DIFFICULTY_CONFIGS,
  Difficulty,
  EventBanner,
  GamePhase,
  KingStatus,
  MATCH_RULES,
  NetAgentSnapshot,
  NetMatchState,
  PowerUpKind,
  PowerUpPickup,
  SimGameEvent,
  TeamId,
} from './types.ts';

export interface SimAgent {
  id: string;
  team: TeamId;
  index: number; // 0..3 runners, 4 = King
  isKing: boolean;
  role: 'raider' | 'defender' | 'king';
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  radius: number;
  captured: boolean; // King inside prison
  frozen: boolean; // Runner frozen by tag until revived by a teammate
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;
  tagSwipeTimer: number;
  tagCooldown: number;
  shieldTimer: number;
  blindTimer: number;
  chalkTrailTimer: number;
  chalkDropCooldown: number;
  aiDecisionTimer: number;
  aiStrafeSign: number;
  ownerClientId: string | null;
  ownerName: string | null;
}

export interface PlayerInput {
  mx: number;
  mz: number;
  dash: boolean;
  tag: boolean;
}

export const SIM_CONSTANTS = {
  // 45% slower, super smooth & readable chase speed
  BASE_RUNNER_SPEED: 4.2,
  KING_ESCAPE_SPEED: 3.85,
  DASH_SPEED: 9.4,
  DASH_DURATION: 0.28,
  HUMAN_DASH_COOLDOWN: 1.75,
  TAG_SWIPE_DURATION: 0.24,
  TAG_COOLDOWN: 0.62,
  TAG_HIT_RADIUS: 2.25,
  REVIVE_RADIUS: 2.35,
  PRISON_FREE_RADIUS: 3.3,
  AGENT_RADIUS: 0.56,
  ROUND_OVER_DELAY: 3.5,
  REVIVE_SHIELD: 1.7,
  CHALK_POUCH_DURATION: 4.5,
  WHISTLE_RALLY_DURATION: 5.0,
} as const;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Home-Half Safety Rule:
 * Blue Team home is X < 0, Red Team home is X > 0.
 * You can ONLY be tagged/frozen when you step across into enemy territory!
 */
export function isOnEnemyHalf(team: TeamId, x: number): boolean {
  return team === 'blue' ? x > 0.35 : x < -0.35;
}

export class GameSimulation {
  public readonly agents: SimAgent[] = [];
  public phase: GamePhase = 'menu';
  public arena: ArenaId = 'schoolyard';
  public difficulty: Difficulty = 'medium';

  public roundNumber = 1;
  public roundTimeLeft: number = MATCH_RULES.roundDuration;
  public elapsedSeconds = 0;
  public roundOverTimer = 0;

  public blueRoundWins = 0;
  public redRoundWins = 0;
  public blueKingStatus: KingStatus = 'CAPTURED';
  public redKingStatus: KingStatus = 'CAPTURED';
  public blueTags = 0;
  public redTags = 0;
  public blueRevives = 0;
  public redRevives = 0;
  public blueRallyTimer = 0;
  public redRallyTimer = 0;

  public roundWinner: TeamId | null = null;
  public roundWinReason = '';
  public winner: TeamId | null = null;
  public winReason = '';

  public pickups: PowerUpPickup[] = [];
  public clouds: ChalkCloudZone[] = [];
  private pickupSpawnTimer = 4.0;
  private pickupCounter = 1;
  private cloudCounter = 1;

  public banner: EventBanner | null = null;
  private bannerTimer = 0;
  private bannerCounter = 1;

  private pendingEvents: SimGameEvent[] = [];

  constructor() {
    this.createAgents();
    this.resetRound(true);
  }

  public getArenaConfig(): ArenaConfig {
    return ARENA_CONFIGS[this.arena];
  }

  private createAgents(): void {
    const teams: TeamId[] = ['blue', 'red'];
    for (const team of teams) {
      for (let i = 0; i < 5; i++) {
        const isKing = i === 4;
        this.agents.push({
          id: `${team}-${i}`,
          team,
          index: i,
          isKing,
          role: isKing ? 'king' : i < 2 ? 'raider' : 'defender',
          x: 0,
          z: 0,
          vx: 0,
          vz: 0,
          facing: team === 'blue' ? Math.PI / 2 : -Math.PI / 2,
          radius: SIM_CONSTANTS.AGENT_RADIUS,
          captured: isKing,
          frozen: false,
          dashTimer: 0,
          dashCooldown: 0,
          dashDirX: team === 'blue' ? 1 : -1,
          dashDirZ: 0,
          tagSwipeTimer: 0,
          tagCooldown: 0,
          shieldTimer: 0,
          blindTimer: 0,
          chalkTrailTimer: 0,
          chalkDropCooldown: 0,
          aiDecisionTimer: Math.random() * 0.35,
          aiStrafeSign: i % 2 === 0 ? 1 : -1,
          ownerClientId: null,
          ownerName: null,
        });
      }
    }
  }

  public getAgent(id: string): SimAgent | undefined {
    return this.agents.find((a) => a.id === id);
  }

  public setDifficulty(diff: Difficulty): void {
    this.difficulty = diff;
  }

  public setArena(arena: ArenaId): void {
    this.arena = arena;
    if (this.phase === 'menu' || this.phase === 'lobby') {
      this.resetRound(true);
    }
  }

  public startNewMatch(difficulty: Difficulty, arena: ArenaId): void {
    this.difficulty = difficulty;
    this.arena = arena;
    this.roundNumber = 1;
    this.blueRoundWins = 0;
    this.redRoundWins = 0;
    this.blueTags = 0;
    this.redTags = 0;
    this.blueRevives = 0;
    this.redRevives = 0;
    this.winner = null;
    this.winReason = '';
    this.roundWinner = null;
    this.roundWinReason = '';
    this.phase = 'playing';
    this.resetRound(false);
    this.pendingEvents.push({ type: 'whistle' });
    this.pushBanner(
      `ROUND 1 OF 3 · ${ARENA_CONFIGS[arena].name.toUpperCase()}`,
      'Home side is safe · Tag intruders to freeze, revive friends, & free your King!',
      'gold',
      3.2
    );
  }

  public startMenuAttract(arena?: ArenaId): void {
    if (arena) this.arena = arena;
    this.phase = 'menu';
    this.roundNumber = 1;
    this.blueRoundWins = 0;
    this.redRoundWins = 0;
    this.winner = null;
    this.winReason = '';
    this.resetRound(true);
  }

  public resetRound(isAttract: boolean): void {
    const cfg = this.getArenaConfig();
    this.roundTimeLeft = MATCH_RULES.roundDuration;
    this.elapsedSeconds = 0;
    this.roundOverTimer = 0;
    this.blueKingStatus = 'CAPTURED';
    this.redKingStatus = 'CAPTURED';
    this.blueRallyTimer = 0;
    this.redRallyTimer = 0;
    this.roundWinner = null;
    this.roundWinReason = '';
    this.pickups = [];
    this.clouds = [];
    this.pickupSpawnTimer = 3.0;
    if (isAttract) {
      this.banner = null;
      this.bannerTimer = 0;
    }

    const zScale = cfg.halfWidth / 15;
    const xScale = cfg.halfLength / 25;
    const blueStarts: Array<[number, number]> = [
      [-6.8 * xScale, -2.8 * zScale],
      [-8.5 * xScale, 4.8 * zScale],
      [-13.5 * xScale, -5.6 * zScale],
      [-16.2 * xScale, 1.8 * zScale],
    ];
    const redStarts: Array<[number, number]> = [
      [6.8 * xScale, 2.8 * zScale],
      [8.5 * xScale, -4.8 * zScale],
      [13.5 * xScale, 5.6 * zScale],
      [16.2 * xScale, -1.8 * zScale],
    ];

    for (const a of this.agents) {
      a.vx = 0;
      a.vz = 0;
      a.dashTimer = 0;
      a.dashCooldown = 0;
      a.tagSwipeTimer = 0;
      a.tagCooldown = 0;
      a.shieldTimer = 0;
      a.blindTimer = 0;
      a.chalkTrailTimer = 0;
      a.chalkDropCooldown = 0;
      a.frozen = false;

      if (a.isKing) {
        a.captured = true;
        const prison = a.team === 'blue' ? cfg.redPrison : cfg.bluePrison;
        a.x = prison.x;
        a.z = prison.z;
        a.facing = a.team === 'blue' ? -Math.PI / 2 : Math.PI / 2;
      } else {
        a.captured = false;
        const pos = a.team === 'blue' ? blueStarts[a.index] : redStarts[a.index];
        a.x = pos[0];
        a.z = pos[1];
        a.facing = a.team === 'blue' ? Math.PI / 2 : -Math.PI / 2;
      }
      this.resolveCollisions(a);
    }

    // Spawn 2 initial power-ups (1 Chalk Pouch, 1 Referee Whistle) symmetrically
    this.spawnPickup('chalk_pouch', -2.4, -cfg.halfWidth * 0.48);
    this.spawnPickup('referee_whistle', 2.4, cfg.halfWidth * 0.48);
  }

  private spawnPickup(kind: PowerUpKind, x: number, z: number): void {
    const cfg = this.getArenaConfig();
    const cx = clamp(x, -cfg.halfLength + 4, cfg.halfLength - 4);
    const cz = clamp(z, -cfg.halfWidth + 2.2, cfg.halfWidth - 2.2);
    this.pickups.push({
      id: `pu_${++this.pickupCounter}`,
      kind,
      x: cx,
      z: cz,
    });
  }

  public pushBanner(
    text: string,
    subtext: string | undefined,
    tone: EventBanner['tone'],
    duration = 2.6
  ): void {
    this.banner = {
      id: ++this.bannerCounter,
      text,
      subtext,
      tone,
    };
    this.bannerTimer = duration;
  }

  public drainEvents(): SimGameEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents;
    this.pendingEvents = [];
    return copy;
  }

  private isInsidePuddle(x: number, z: number): boolean {
    const cfg = this.getArenaConfig();
    for (const p of cfg.puddles) {
      if (Math.hypot(x - p.x, z - p.z) <= p.radius) return true;
    }
    return false;
  }

  public triggerDash(agent: SimAgent, inputX: number, inputZ: number, isHuman: boolean): void {
    if (agent.captured || agent.frozen || agent.dashCooldown > 0 || agent.dashTimer > 0) return;

    let dx = inputX;
    let dz = inputZ;
    const len = Math.hypot(dx, dz);
    if (len > 0.05) {
      dx /= len;
      dz /= len;
    } else {
      dx = Math.sin(agent.facing);
      dz = Math.cos(agent.facing);
    }

    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];
    agent.dashDirX = dx;
    agent.dashDirZ = dz;
    agent.facing = Math.atan2(dx, dz);
    agent.dashTimer = SIM_CONSTANTS.DASH_DURATION;
    agent.dashCooldown = isHuman
      ? SIM_CONSTANTS.HUMAN_DASH_COOLDOWN
      : diffCfg.botDashCooldown;

    // Give immediate wet-mud kick in rainy arena so sliding feels juicy!
    if (this.arena === 'rainy') {
      agent.vx = dx * SIM_CONSTANTS.DASH_SPEED;
      agent.vz = dz * SIM_CONSTANTS.DASH_SPEED;
    }

    this.pendingEvents.push({
      type: 'dash',
      agentId: agent.id,
      inMud: this.arena === 'rainy',
    });
  }

  /**
   * Dedicated Tag / Swipe Action:
   * - Generous 2.25u hit radius + visible lunge swipe
   * - Freezes enemy intruders (or recaptures escaping enemy King)
   * - Revives frozen teammates
   * - Frees your captured King when near the enemy prison!
   */
  public triggerTagAction(agent: SimAgent): void {
    if (agent.captured || agent.frozen || agent.tagCooldown > 0) return;

    agent.tagSwipeTimer = SIM_CONSTANTS.TAG_SWIPE_DURATION;
    agent.tagCooldown = SIM_CONSTANTS.TAG_COOLDOWN;

    // Slight crisp forward lunge nudge
    agent.vx += Math.sin(agent.facing) * 2.1;
    agent.vz += Math.cos(agent.facing) * 2.1;

    this.pendingEvents.push({ type: 'tag_swipe', agentId: agent.id });
    this.resolveTagSwipeHits(agent);
  }

  private resolveTagSwipeHits(actor: SimAgent): void {
    const cfg = this.getArenaConfig();
    const enemyPrison = actor.team === 'blue' ? cfg.redPrison : cfg.bluePrison;

    // 1. Check Tag/Freeze on enemy intruders within generous swipe radius
    for (const target of this.agents) {
      if (
        target.team === actor.team ||
        target.captured ||
        target.frozen ||
        target.shieldTimer > 0
      ) {
        continue;
      }
      if (!isOnEnemyHalf(target.team, target.x)) continue;

      const dist = Math.hypot(target.x - actor.x, target.z - actor.z);
      if (dist <= SIM_CONSTANTS.TAG_HIT_RADIUS) {
        const hitX = target.x;
        const hitZ = target.z;
        if (actor.team === 'blue') this.blueTags += 1;
        else this.redTags += 1;

        if (target.isKing) {
          // Recapture escaping King straight back into the prison circle!
          const targetPrison = target.team === 'blue' ? cfg.redPrison : cfg.bluePrison;
          target.captured = true;
          target.x = targetPrison.x;
          target.z = targetPrison.z;
          target.vx = 0;
          target.vz = 0;
          if (target.team === 'blue') this.blueKingStatus = 'CAPTURED';
          else this.redKingStatus = 'CAPTURED';
        } else {
          // Freeze opposing runner in place so teammates must execute a Freeze-Revive save!
          target.frozen = true;
          target.vx = 0;
          target.vz = 0;
          target.dashTimer = 0;
        }

        this.pendingEvents.push({
          type: 'freeze',
          x: hitX,
          z: hitZ,
          taggerId: actor.id,
          targetId: target.id,
          wasKing: target.isKing,
        });

        if (this.phase === 'playing') {
          const label = target.isKing
            ? `${target.team === 'blue' ? 'BLUE' : 'RED'} KING RECAPTURED!`
            : `${target.ownerName || `${target.team === 'blue' ? 'Blue' : 'Red'} #${target.index + 1}`} FROZEN!`;
          this.pushBanner(
            label.toUpperCase(),
            target.isKing
              ? 'Returned to the chalk prison circle!'
              : 'Teammates can tag them to Revive!',
            actor.team,
            2.1
          );
        }
      }
    }

    // 2. Check Teammate Revive within generous swipe radius
    if (!actor.isKing) {
      for (const ally of this.agents) {
        if (ally.team !== actor.team || !ally.frozen || ally.isKing) continue;
        if (Math.hypot(ally.x - actor.x, ally.z - actor.z) <= SIM_CONSTANTS.REVIVE_RADIUS) {
          this.reviveTeammate(actor, ally);
        }
      }

      // 3. Check King Prison Break if swiping right at the enemy prison!
      const ownKing = this.agents.find((a) => a.team === actor.team && a.isKing)!;
      if (
        ownKing.captured &&
        Math.hypot(actor.x - enemyPrison.x, actor.z - enemyPrison.z) <=
          SIM_CONSTANTS.PRISON_FREE_RADIUS + 0.65
      ) {
        this.triggerKingPrisonBreak(actor, ownKing);
      }
    }
  }

  private reviveTeammate(reviver: SimAgent, ally: SimAgent): void {
    ally.frozen = false;
    ally.shieldTimer = SIM_CONSTANTS.REVIVE_SHIELD;
    reviver.shieldTimer = Math.max(reviver.shieldTimer, 0.85);
    if (reviver.team === 'blue') this.blueRevives += 1;
    else this.redRevives += 1;

    this.pendingEvents.push({
      type: 'revive',
      x: ally.x,
      z: ally.z,
      reviverId: reviver.id,
      targetId: ally.id,
    });

    if (this.phase === 'playing') {
      const name =
        ally.ownerName || `${ally.team === 'blue' ? 'Blue' : 'Red'} #${ally.index + 1}`;
      this.pushBanner(
        `${name.toUpperCase()} REVIVED!`,
        'Freeze-Revive save! Sprint back to safety!',
        reviver.team,
        2.0
      );
    }
  }

  private triggerKingPrisonBreak(rescuer: SimAgent, king: SimAgent): void {
    const cfg = this.getArenaConfig();
    const prison = king.team === 'blue' ? cfg.redPrison : cfg.bluePrison;
    king.captured = false;
    king.shieldTimer = 2.0;
    rescuer.shieldTimer = Math.max(rescuer.shieldTimer, 1.2);
    if (king.team === 'blue') this.blueKingStatus = 'ESCAPING!';
    else this.redKingStatus = 'ESCAPING!';

    // Also unfreeze any teammate frozen right inside/near the prison circle!
    let freedCount = 1;
    for (const ally of this.agents) {
      if (
        ally.team === king.team &&
        ally.frozen &&
        Math.hypot(ally.x - prison.x, ally.z - prison.z) <= cfg.prisonRadius + 2.2
      ) {
        ally.frozen = false;
        ally.shieldTimer = SIM_CONSTANTS.REVIVE_SHIELD;
        freedCount += 1;
      }
    }

    this.pendingEvents.push({
      type: 'jailbreak',
      x: prison.x,
      z: prison.z,
      team: king.team,
      freedCount,
    });

    if (this.phase === 'playing') {
      const label = king.team === 'blue' ? 'BLUE' : 'RED';
      this.pushBanner(
        `PRISON BREAK! ${label} KING ESCAPING!`,
        `Escort the ${king.team === 'blue' ? 'Blue' : 'Red'} King safely back across the center line!`,
        'gold',
        3.2
      );
    }
  }

  private computeAiSteering(
    agent: SimAgent,
    targetX: number,
    targetZ: number
  ): { x: number; z: number } {
    const cfg = this.getArenaConfig();
    let dx = targetX - agent.x;
    let dz = targetZ - agent.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.15) return { x: 0, z: 0 };
    dx /= dist;
    dz /= dist;

    // Blinded defenders wobble disorientedly inside chalk dust!
    if (agent.blindTimer > 0) {
      const wobble = Math.sin(this.elapsedSeconds * 9 + agent.index * 2.1) * 1.1;
      const nx = dx * Math.cos(wobble) - dz * Math.sin(wobble);
      const nz = dx * Math.sin(wobble) + dz * Math.cos(wobble);
      return { x: nx * 0.55, z: nz * 0.55 };
    }

    // Look-ahead avoidance around arena obstacles (bricks, bicycles, benches, steps)
    const lookAhead = Math.min(2.6, dist);
    const probeX = agent.x + dx * lookAhead;
    const probeZ = agent.z + dz * lookAhead;

    for (const obs of cfg.obstacles) {
      const padW = obs.halfW + agent.radius + 0.55;
      const padD = obs.halfD + agent.radius + 0.55;
      if (Math.abs(probeX - obs.x) < padW && Math.abs(probeZ - obs.z) < padD) {
        const relX = agent.x - obs.x;
        const relZ = agent.z - obs.z;
        const tangentX = -dz * agent.aiStrafeSign;
        const tangentZ = dx * agent.aiStrafeSign;
        dx += tangentX * 1.45 + (relX / (padW + 0.5)) * 0.7;
        dz += tangentZ * 1.45 + (relZ / (padD + 0.5)) * 0.7;
      }
    }

    for (const other of this.agents) {
      if (other === agent || other.captured || other.frozen || other.team !== agent.team) {
        continue;
      }
      const ox = agent.x - other.x;
      const oz = agent.z - other.z;
      const d = Math.hypot(ox, oz);
      if (d > 0.01 && d < 2.1) {
        const push = (2.1 - d) / 2.1;
        dx += (ox / d) * push * 0.85;
        dz += (oz / d) * push * 0.85;
      }
    }

    const finalLen = Math.hypot(dx, dz);
    if (finalLen < 0.001) return { x: 0, z: 0 };
    return { x: dx / finalLen, z: dz / finalLen };
  }

  private updateAiAgent(agent: SimAgent, dt: number): { x: number; z: number } {
    const cfg = this.getArenaConfig();
    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];
    const enemyTeam: TeamId = agent.team === 'blue' ? 'red' : 'blue';
    const ownKing = this.agents.find((a) => a.team === agent.team && a.isKing)!;
    const enemyKing = this.agents.find((a) => a.team === enemyTeam && a.isKing)!;
    const activeEnemies = this.agents.filter(
      (a) => a.team === enemyTeam && !a.captured && !a.frozen
    );
    const frozenAllies = this.agents.filter(
      (a) => a.team === agent.team && a.frozen && !a.isKing
    );
    const rallyActive =
      agent.team === 'blue' ? this.blueRallyTimer > 0 : this.redRallyTimer > 0;

    const findNearest = (
      list: SimAgent[],
      refX: number,
      refZ: number
    ): { item: SimAgent | null; dist: number } => {
      let best: SimAgent | null = null;
      let bestDist = Infinity;
      for (const e of list) {
        const d = Math.hypot(e.x - refX, e.z - refZ);
        if (d < bestDist) {
          bestDist = d;
          best = e;
        }
      }
      return { item: best, dist: bestDist };
    };

    agent.aiDecisionTimer -= dt;

    // 1. Freed King AI: sprint back to home half dodging pursuers
    if (agent.isKing) {
      const homeGoalX = agent.team === 'blue' ? -4.5 : 4.5;
      let goalZ = agent.z * 0.72;
      const { item: threat, dist: threatDist } = findNearest(activeEnemies, agent.x, agent.z);

      if (threat && threatDist < 5.5) {
        const awayX = agent.x - threat.x;
        const awayZ = agent.z - threat.z;
        const alen = Math.max(0.01, Math.hypot(awayX, awayZ));
        goalZ = clamp(
          agent.z + (awayZ / alen) * 4.2,
          -cfg.halfWidth + 1.8,
          cfg.halfWidth - 1.8
        );
        if (threatDist < 3.0 && agent.dashCooldown <= 0 && agent.aiDecisionTimer <= 0) {
          const homeDir = agent.team === 'blue' ? -1 : 1;
          this.triggerDash(
            agent,
            homeDir * 0.85 + (awayX / alen) * 0.35,
            (awayZ / alen) * 0.65,
            false
          );
          agent.aiDecisionTimer = diffCfg.botReactionDelay + 0.3;
        }
      }

      return this.computeAiSteering(agent, homeGoalX, goalZ);
    }

    // 2. Runner AI: Whistle Rally / Intercept Enemy King / Revive Frozen Ally / Escort / Raid / Defend
    const enemyKingEscaping = !enemyKing.captured;
    const ownKingEscaping = !ownKing.captured;
    const ownPrison = agent.team === 'blue' ? cfg.bluePrison : cfg.redPrison;
    const enemyPrison = agent.team === 'blue' ? cfg.redPrison : cfg.bluePrison;
    const intruders = activeEnemies.filter((e) => isOnEnemyHalf(e.team, e.x));

    let targetX = 0;
    let targetZ = 0;
    let tagTarget: SimAgent | null = null;

    if (rallyActive && ownKing.captured) {
      // REFEREE WHISTLE RALLY: All AI teammates charge together toward enemy prison!
      targetX = enemyPrison.x;
      targetZ = clamp(
        enemyPrison.z + agent.aiStrafeSign * 1.4,
        -cfg.halfWidth + 1.4,
        cfg.halfWidth - 1.4
      );
      if (agent.dashCooldown <= 0 && agent.aiDecisionTimer <= 0) {
        const s = this.computeAiSteering(agent, targetX, targetZ);
        this.triggerDash(agent, s.x, s.z, false);
        agent.aiDecisionTimer = 0.55;
      }
    } else if (
      enemyKingEscaping &&
      isOnEnemyHalf(enemyKing.team, enemyKing.x) &&
      (agent.role === 'defender' ||
        Math.hypot(enemyKing.x - agent.x, enemyKing.z - agent.z) < 13)
    ) {
      const leadScale = this.difficulty === 'hard' ? 0.32 : this.difficulty === 'medium' ? 0.18 : 0.08;
      targetX = enemyKing.x + enemyKing.vx * leadScale;
      targetZ = enemyKing.z + enemyKing.vz * leadScale;
      tagTarget = enemyKing;
    } else if (ownKingEscaping) {
      const homeX = agent.team === 'blue' ? -3.0 : 3.0;
      if (isOnEnemyHalf(agent.team, agent.x)) {
        targetX = homeX;
        targetZ = clamp(
          ownKing.z + agent.aiStrafeSign * 2.0,
          -cfg.halfWidth + 1.6,
          cfg.halfWidth - 1.6
        );
      } else if (intruders.length > 0) {
        const { item: intr } = findNearest(intruders, agent.x, agent.z);
        if (intr) {
          targetX = intr.x;
          targetZ = intr.z;
          tagTarget = intr;
        }
      } else {
        targetX = agent.team === 'blue' ? -2.2 : 2.2;
        targetZ = ownKing.z * 0.8;
      }
    } else if (frozenAllies.length > 0 && (agent.role === 'raider' || frozenAllies.length >= 2)) {
      // Tactical Freeze-Revive teamwork: sprint to unfreeze a teammate!
      const { item: ally } = findNearest(frozenAllies, agent.x, agent.z);
      if (ally) {
        targetX = ally.x;
        targetZ = ally.z;
      }
    } else if (agent.role === 'raider') {
      // Opportunistically grab a nearby power-up if close!
      const nearPickup = this.pickups.find(
        (p) => Math.hypot(p.x - agent.x, p.z - agent.z) < 5.5
      );
      if (nearPickup) {
        targetX = nearPickup.x;
        targetZ = nearPickup.z;
      } else {
        const distToPrison = Math.hypot(enemyPrison.x - agent.x, enemyPrison.z - agent.z);
        const { item: guard, dist: guardDist } = findNearest(activeEnemies, agent.x, agent.z);

        if (guard && guardDist < 4.2 && distToPrison > 3.6 && isOnEnemyHalf(agent.team, agent.x)) {
          const flankZ = agent.z >= guard.z ? 4.4 : -4.4;
          targetX = enemyPrison.x;
          targetZ = clamp(
            enemyPrison.z + flankZ,
            -cfg.halfWidth + 1.5,
            cfg.halfWidth - 1.5
          );
          if (
            guardDist < 2.9 &&
            agent.dashCooldown <= 0 &&
            agent.aiDecisionTimer <= 0 &&
            Math.random() < diffCfg.botAggression
          ) {
            const ev = this.computeAiSteering(agent, targetX, targetZ);
            this.triggerDash(agent, ev.x, ev.z, false);
            agent.aiDecisionTimer = diffCfg.botReactionDelay + 0.35;
          }
        } else {
          const laneOffset = distToPrison > 10 ? agent.aiStrafeSign * (cfg.halfWidth * 0.28) : 0;
          targetX = enemyPrison.x;
          targetZ = clamp(
            enemyPrison.z + laneOffset,
            -cfg.halfWidth + 1.5,
            cfg.halfWidth - 1.5
          );
          if (
            distToPrison < 5.0 &&
            distToPrison > 2.8 &&
            agent.dashCooldown <= 0 &&
            agent.aiDecisionTimer <= 0
          ) {
            const s = this.computeAiSteering(agent, enemyPrison.x, enemyPrison.z);
            this.triggerDash(agent, s.x, s.z, false);
            agent.aiDecisionTimer = diffCfg.botReactionDelay + 0.4;
          }
        }
      }
    } else {
      // Defender: guard own half & tag/freeze intruders!
      if (intruders.length > 0 && agent.blindTimer <= 0) {
        const { item: intr } = findNearest(intruders, ownPrison.x, ownPrison.z);
        if (intr) {
          const lead = this.difficulty === 'hard' ? 0.24 : 0.12;
          targetX = intr.x + intr.vx * lead;
          targetZ = intr.z + intr.vz * lead;
          tagTarget = intr;
        }
      } else {
        const patrolAngle = this.elapsedSeconds * 0.65 + agent.index * 2.1;
        const patrolOffsetX = agent.team === 'blue' ? 6.8 : -6.8;
        targetX = ownPrison.x + patrolOffsetX + Math.cos(patrolAngle) * 2.6;
        targetZ = ownPrison.z * 0.45 + Math.sin(patrolAngle) * (cfg.halfWidth * 0.36);
      }
    }

    const steer = this.computeAiSteering(agent, targetX, targetZ);

    // AI Dash & Dedicated Tag Swipe when closing in on a vulnerable intruder
    if (
      tagTarget &&
      agent.blindTimer <= 0 &&
      isOnEnemyHalf(tagTarget.team, tagTarget.x) &&
      tagTarget.shieldTimer <= 0 &&
      agent.aiDecisionTimer <= 0
    ) {
      const dist = Math.hypot(tagTarget.x - agent.x, tagTarget.z - agent.z);
      if (dist <= SIM_CONSTANTS.TAG_HIT_RADIUS * 0.92 && agent.tagCooldown <= 0) {
        this.triggerTagAction(agent);
        agent.aiDecisionTimer = diffCfg.botReactionDelay + 0.25;
      } else if (
        dist > 2.3 &&
        dist < 4.8 &&
        agent.dashCooldown <= 0 &&
        Math.random() < diffCfg.botAggression
      ) {
        const dx = (tagTarget.x - agent.x) / dist;
        const dz = (tagTarget.z - agent.z) / dist;
        this.triggerDash(agent, dx, dz, false);
        agent.aiDecisionTimer = diffCfg.botReactionDelay + 0.25;
      }
    }

    return steer;
  }

  private resolveCollisions(agent: SimAgent): void {
    const cfg = this.getArenaConfig();
    const maxX = cfg.halfLength - agent.radius;
    const maxZ = cfg.halfWidth - agent.radius;
    agent.x = clamp(agent.x, -maxX, maxX);
    agent.z = clamp(agent.z, -maxZ, maxZ);

    for (const obs of cfg.obstacles) {
      const closestX = clamp(agent.x, obs.x - obs.halfW, obs.x + obs.halfW);
      const closestZ = clamp(agent.z, obs.z - obs.halfD, obs.z + obs.halfD);
      const dx = agent.x - closestX;
      const dz = agent.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < agent.radius * agent.radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const overlap = agent.radius - dist;
          agent.x += (dx / dist) * overlap;
          agent.z += (dz / dist) * overlap;
        } else {
          const penX = obs.halfW + agent.radius - Math.abs(agent.x - obs.x);
          const penZ = obs.halfD + agent.radius - Math.abs(agent.z - obs.z);
          if (penX < penZ) {
            agent.x += agent.x >= obs.x ? penX : -penX;
          } else {
            agent.z += agent.z >= obs.z ? penZ : -penZ;
          }
        }
      }
    }
  }

  private finishRound(winningTeam: TeamId, reason: string): void {
    if (this.phase !== 'playing') return;

    if (winningTeam === 'blue') this.blueRoundWins += 1;
    else this.redRoundWins += 1;

    this.roundWinner = winningTeam;
    this.roundWinReason = reason;

    if (
      this.blueRoundWins >= MATCH_RULES.roundsToWin ||
      this.redRoundWins >= MATCH_RULES.roundsToWin
    ) {
      this.phase = 'victory';
      this.winner = winningTeam;
      this.winReason = `${reason} (${this.blueRoundWins}–${this.redRoundWins})`;
      this.pendingEvents.push({
        type: 'match_win',
        winner: winningTeam,
        reason: this.winReason,
      });
      this.pushBanner(
        winningTeam === 'blue' ? 'BLUE TEAM WINS THE MATCH!' : 'RED TEAM WINS THE MATCH!',
        this.winReason,
        winningTeam,
        5.0
      );
    } else {
      this.phase = 'round_over';
      this.roundOverTimer = SIM_CONSTANTS.ROUND_OVER_DELAY;
      this.pendingEvents.push({
        type: 'round_win',
        winner: winningTeam,
        reason,
      });
      this.pushBanner(
        `ROUND ${this.roundNumber} TO ${winningTeam === 'blue' ? 'BLUE' : 'RED'}!`,
        `${reason} · Series ${this.blueRoundWins}–${this.redRoundWins}`,
        winningTeam,
        SIM_CONSTANTS.ROUND_OVER_DELAY
      );
    }
  }

  private updatePowerUpsAndClouds(dt: number): void {
    const cfg = this.getArenaConfig();

    // Update existing chalk dust clouds & blind chasing defenders inside them
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.ttl -= dt;
      if (c.ttl <= 0) {
        this.clouds.splice(i, 1);
        continue;
      }
      for (const a of this.agents) {
        if (a.team === c.team || a.captured || a.frozen) continue;
        if (Math.hypot(a.x - c.x, a.z - c.z) <= c.radius) {
          a.blindTimer = Math.max(a.blindTimer, 2.4);
        }
      }
    }

    // Periodically respawn power-ups (max 3 on the field)
    this.pickupSpawnTimer -= dt;
    if (this.pickupSpawnTimer <= 0 && this.pickups.length < 3) {
      this.pickupSpawnTimer = 8.5;
      const kind: PowerUpKind = Math.random() < 0.5 ? 'chalk_pouch' : 'referee_whistle';
      const px = (Math.random() - 0.5) * cfg.halfLength * 0.9;
      const pz = (Math.random() - 0.5) * cfg.halfWidth * 1.3;
      this.spawnPickup(kind, px, pz);
    }

    // Check runner pickup collisions
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      let claimedBy: SimAgent | null = null;
      for (const a of this.agents) {
        if (a.isKing || a.captured || a.frozen) continue;
        if (Math.hypot(a.x - p.x, a.z - p.z) <= 1.35) {
          claimedBy = a;
          break;
        }
      }
      if (!claimedBy) continue;

      this.pickups.splice(i, 1);
      this.pendingEvents.push({
        type: 'powerup',
        x: p.x,
        z: p.z,
        kind: p.kind,
        team: claimedBy.team,
      });

      const who =
        claimedBy.ownerName ||
        `${claimedBy.team === 'blue' ? 'Blue' : 'Red'} #${claimedBy.index + 1}`;

      if (p.kind === 'chalk_pouch') {
        claimedBy.chalkTrailTimer = SIM_CONSTANTS.CHALK_POUCH_DURATION;
        claimedBy.chalkDropCooldown = 0;
        if (this.phase === 'playing') {
          this.pushBanner(
            `CHALK POUCH! ${who.toUpperCase()}`,
            'White chalk smokescreen blinds chasing defenders!',
            claimedBy.team,
            2.4
          );
        }
      } else {
        if (claimedBy.team === 'blue') {
          this.blueRallyTimer = SIM_CONSTANTS.WHISTLE_RALLY_DURATION;
        } else {
          this.redRallyTimer = SIM_CONSTANTS.WHISTLE_RALLY_DURATION;
        }
        if (this.phase === 'playing') {
          this.pushBanner(
            `REFEREE WHISTLE! ${claimedBy.team === 'blue' ? 'BLUE' : 'RED'} RALLY!`,
            'All AI teammates sprinting together toward enemy prison (5s)!',
            'gold',
            2.8
          );
        }
      }
    }
  }

  private checkPassiveSavesAndWinConditions(): void {
    const cfg = this.getArenaConfig();

    // 1. Touching a frozen teammate passively revives them (in addition to Tag button!)
    for (const ally of this.agents) {
      if (!ally.frozen || ally.isKing) continue;
      const reviver = this.agents.find(
        (a) =>
          a.team === ally.team &&
          !a.isKing &&
          !a.frozen &&
          !a.captured &&
          Math.hypot(a.x - ally.x, a.z - ally.z) <= 1.45
      );
      if (reviver) {
        this.reviveTeammate(reviver, ally);
      }
    }

    // 2. Touching your captured King inside enemy prison circle triggers King Prison Break!
    const teams: TeamId[] = ['blue', 'red'];
    for (const team of teams) {
      const king = this.agents.find((a) => a.team === team && a.isKing)!;
      if (!king.captured) continue;
      const enemyPrison = team === 'blue' ? cfg.redPrison : cfg.bluePrison;
      const rescuer = this.agents.find(
        (a) =>
          a.team === team &&
          !a.isKing &&
          !a.frozen &&
          Math.hypot(a.x - enemyPrison.x, a.z - enemyPrison.z) <= SIM_CONSTANTS.PRISON_FREE_RADIUS
      );
      if (rescuer) {
        this.triggerKingPrisonBreak(rescuer, king);
      }
    }

    if (this.phase !== 'playing') return;

    // 3. Round Win: Escorted freed King safely across the center chalk line!
    const blueKing = this.agents.find((a) => a.team === 'blue' && a.isKing)!;
    if (!blueKing.captured && blueKing.x <= -0.65) {
      this.blueKingStatus = 'SAFE';
      this.finishRound('blue', 'Blue King escorted safely across the center line!');
      return;
    }
    const redKing = this.agents.find((a) => a.team === 'red' && a.isKing)!;
    if (!redKing.captured && redKing.x >= 0.65) {
      this.redKingStatus = 'SAFE';
      this.finishRound('red', 'Red King escorted safely across the center line!');
      return;
    }

    // 4. Round Win: All 4 runners of a squad frozen simultaneously!
    const blueFree = this.agents.filter((a) => a.team === 'blue' && !a.isKing && !a.frozen).length;
    const redFree = this.agents.filter((a) => a.team === 'red' && !a.isKing && !a.frozen).length;

    if (blueFree === 0) {
      this.finishRound('red', 'Red Team froze the entire Blue squad!');
      return;
    }
    if (redFree === 0) {
      this.finishRound('blue', 'Blue Team froze the entire Red squad!');
      return;
    }

    // 5. Round Timer Expiry
    if (this.roundTimeLeft <= 0) {
      if (blueFree !== redFree) {
        const w: TeamId = blueFree > redFree ? 'blue' : 'red';
        this.finishRound(w, `Time up! ${w === 'blue' ? 'Blue' : 'Red'} Team had more free runners`);
      } else if (this.blueTags !== this.redTags) {
        const w: TeamId = this.blueTags > this.redTags ? 'blue' : 'red';
        this.finishRound(w, `Time up! ${w === 'blue' ? 'Blue' : 'Red'} Team led in tags`);
      } else {
        const blueDist = Math.abs(blueKing.x - -0.65);
        const redDist = Math.abs(redKing.x - 0.65);
        const w: TeamId = blueDist <= redDist ? 'blue' : 'red';
        this.finishRound(w, `Time up! ${w === 'blue' ? 'Blue' : 'Red'} King pushed closer home`);
      }
    }
  }

  public step(rawDt: number, humanInputs: Map<string, PlayerInput>): void {
    // Strictly clamp delta time at 0.05s for identical speed on 60Hz, 120Hz, 144Hz screens
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.banner = null;
    }

    if (this.phase === 'round_over') {
      this.roundOverTimer -= dt;
      if (this.roundOverTimer <= 0) {
        this.roundNumber += 1;
        this.phase = 'playing';
        this.resetRound(false);
        this.pendingEvents.push({ type: 'whistle' });
        this.pushBanner(
          `ROUND ${this.roundNumber} START!`,
          `Series Score: Blue ${this.blueRoundWins} – ${this.redRoundWins} Red`,
          'gold',
          2.6
        );
      }
      return;
    }

    if (this.phase === 'victory') return;

    if (this.phase === 'playing') {
      this.elapsedSeconds += dt;
      this.roundTimeLeft = Math.max(0, this.roundTimeLeft - dt);
    }

    if (this.blueRallyTimer > 0) this.blueRallyTimer = Math.max(0, this.blueRallyTimer - dt);
    if (this.redRallyTimer > 0) this.redRallyTimer = Math.max(0, this.redRallyTimer - dt);

    const cfg = this.getArenaConfig();
    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];

    for (const a of this.agents) {
      if (a.dashCooldown > 0) a.dashCooldown = Math.max(0, a.dashCooldown - dt);
      if (a.dashTimer > 0) a.dashTimer = Math.max(0, a.dashTimer - dt);
      if (a.tagCooldown > 0) a.tagCooldown = Math.max(0, a.tagCooldown - dt);
      if (a.tagSwipeTimer > 0) {
        a.tagSwipeTimer = Math.max(0, a.tagSwipeTimer - dt);
        // Active swipe window keeps checking hits throughout the swing
        if (a.tagSwipeTimer > 0.05) {
          this.resolveTagSwipeHits(a);
        }
      }
      if (a.shieldTimer > 0) a.shieldTimer = Math.max(0, a.shieldTimer - dt);
      if (a.blindTimer > 0) a.blindTimer = Math.max(0, a.blindTimer - dt);

      // Chalk Pouch active trail drops lingering blinding clouds behind the runner
      if (a.chalkTrailTimer > 0) {
        a.chalkTrailTimer = Math.max(0, a.chalkTrailTimer - dt);
        a.chalkDropCooldown -= dt;
        if (a.chalkDropCooldown <= 0 && !a.captured && !a.frozen) {
          a.chalkDropCooldown = 0.55;
          this.clouds.push({
            id: `cl_${++this.cloudCounter}`,
            team: a.team,
            x: a.x - Math.sin(a.facing) * 0.9,
            z: a.z - Math.cos(a.facing) * 0.9,
            radius: 2.75,
            ttl: 4.2,
          });
        }
      }

      if (a.captured || a.frozen) {
        a.vx = 0;
        a.vz = 0;
        if (a.captured) a.facing = Math.atan2(-a.x, -a.z);
        continue;
      }

      const humanInput = this.phase === 'playing' ? humanInputs.get(a.id) : undefined;
      let moveX = 0;
      let moveZ = 0;

      if (humanInput) {
        if (humanInput.dash) {
          this.triggerDash(a, humanInput.mx, humanInput.mz, true);
        }
        if (humanInput.tag) {
          this.triggerTagAction(a);
        }
      }

      if (a.dashTimer > 0) {
        moveX = a.dashDirX;
        moveZ = a.dashDirZ;
      } else if (humanInput) {
        const len = Math.hypot(humanInput.mx, humanInput.mz);
        if (len > 0.01) {
          const clampedLen = Math.min(1, len);
          moveX = (humanInput.mx / len) * clampedLen;
          moveZ = (humanInput.mz / len) * clampedLen;
        }
      } else {
        const ai = this.updateAiAgent(a, dt);
        moveX = ai.x;
        moveZ = ai.z;
      }

      const rallyBoost =
        !humanInput &&
        !a.isKing &&
        ((a.team === 'blue' && this.blueRallyTimer > 0) ||
          (a.team === 'red' && this.redRallyTimer > 0))
          ? 1.18
          : 1.0;

      const blindPenalty = a.blindTimer > 0 ? 0.56 : 1.0;
      const speedScale = (humanInput || a.isKing ? 1.0 : diffCfg.botSpeedScale) * rallyBoost * blindPenalty;

      const maxSpeed =
        a.dashTimer > 0
          ? SIM_CONSTANTS.DASH_SPEED
          : a.isKing
            ? SIM_CONSTANTS.KING_ESCAPE_SPEED
            : SIM_CONSTANTS.BASE_RUNNER_SPEED * speedScale;

      const targetVx = moveX * maxSpeed;
      const targetVz = moveZ * maxSpeed;

      // Arena-specific traction: Rainy Muddy Ground has slippery low-friction skid momentum!
      const inPuddle = this.arena === 'rainy' && this.isInsidePuddle(a.x, a.z);
      let accelLambda = a.dashTimer > 0 ? 22 : 12.5;
      if (this.arena === 'rainy') {
        accelLambda = a.dashTimer > 0 ? 9.5 : inPuddle ? 1.9 : 3.4;
      } else {
        accelLambda *= cfg.friction;
      }

      a.vx = damp(a.vx, targetVx, accelLambda, dt);
      a.vz = damp(a.vz, targetVz, accelLambda, dt);

      a.x += a.vx * dt;
      a.z += a.vz * dt;
      this.resolveCollisions(a);

      const speed = Math.hypot(a.vx, a.vz);
      if (speed > 0.2) {
        const desiredYaw = Math.atan2(a.vx, a.vz);
        let diff = desiredYaw - a.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a.facing += diff * (1 - Math.exp(-13 * dt));
      }
    }

    this.updatePowerUpsAndClouds(dt);
    this.checkPassiveSavesAndWinConditions();

    // Menu attract auto-reset
    if (this.phase === 'menu') {
      const bKing = this.agents.find((a) => a.team === 'blue' && a.isKing)!;
      const rKing = this.agents.find((a) => a.team === 'red' && a.isKing)!;
      const bFree = this.agents.some((a) => a.team === 'blue' && !a.isKing && !a.frozen);
      const rFree = this.agents.some((a) => a.team === 'red' && !a.isKing && !a.frozen);
      if ((!bKing.captured && bKing.x < -1) || (!rKing.captured && rKing.x > 1) || !bFree || !rFree) {
        this.resetRound(true);
      }
    }
  }

  public getTeamHud(team: TeamId) {
    const runners = this.agents.filter((a) => a.team === team && !a.isKing);
    const freeRunners = runners.filter((a) => !a.frozen).length;
    const frozenRunners = runners.length - freeRunners;
    return {
      freeRunners,
      frozenRunners,
      totalMembers: 5,
      kingStatus: team === 'blue' ? this.blueKingStatus : this.redKingStatus,
      tagsLanded: team === 'blue' ? this.blueTags : this.redTags,
      revivesLanded: team === 'blue' ? this.blueRevives : this.redRevives,
      roundWins: team === 'blue' ? this.blueRoundWins : this.redRoundWins,
      rallyTimer: team === 'blue' ? this.blueRallyTimer : this.redRallyTimer,
    };
  }

  public toNetSnapshot(events: SimGameEvent[]): NetMatchState {
    const agents: NetAgentSnapshot[] = this.agents.map((a) => ({
      id: a.id,
      team: a.team,
      index: a.index,
      isKing: a.isKing,
      x: Math.round(a.x * 100) / 100,
      z: Math.round(a.z * 100) / 100,
      vx: Math.round(a.vx * 100) / 100,
      vz: Math.round(a.vz * 100) / 100,
      facing: Math.round(a.facing * 1000) / 1000,
      captured: a.captured,
      frozen: a.frozen,
      dashTimer: Math.round(a.dashTimer * 100) / 100,
      dashCooldown: Math.round(a.dashCooldown * 100) / 100,
      tagSwipeTimer: Math.round(a.tagSwipeTimer * 100) / 100,
      tagCooldown: Math.round(a.tagCooldown * 100) / 100,
      shieldTimer: Math.round(a.shieldTimer * 100) / 100,
      blindTimer: Math.round(a.blindTimer * 100) / 100,
      chalkTrailTimer: Math.round(a.chalkTrailTimer * 100) / 100,
      ownerName: a.ownerName,
    }));

    return {
      phase: this.phase,
      arena: this.arena,
      difficulty: this.difficulty,
      roundNumber: this.roundNumber,
      roundsToWin: MATCH_RULES.roundsToWin,
      roundTimeLeft: Math.round(this.roundTimeLeft * 10) / 10,
      elapsedSeconds: Math.round(this.elapsedSeconds * 10) / 10,
      blue: this.getTeamHud('blue'),
      red: this.getTeamHud('red'),
      banner: this.banner,
      roundWinner: this.roundWinner,
      roundWinReason: this.roundWinReason,
      winner: this.winner,
      winReason: this.winReason,
      agents,
      pickups: this.pickups.map((p) => ({ ...p })),
      clouds: this.clouds.map((c) => ({ ...c, ttl: Math.round(c.ttl * 10) / 10 })),
      events,
    };
  }
}
