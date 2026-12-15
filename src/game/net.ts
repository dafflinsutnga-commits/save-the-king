import { ArenaId, Difficulty, NetMatchState, RoomLobbyState } from './types';

export interface MultiplayerCallbacks {
  onConnectionChange: (status: 'disconnected' | 'connecting' | 'connected') => void;
  onLobbyUpdate: (lobby: RoomLobbyState, myClientId: string, myAgentId: string) => void;
  onMatchState: (state: NetMatchState) => void;
  onReturnedToLobby: () => void;
  onError: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private readonly cb: MultiplayerCallbacks;

  private myClientId = '';
  private myAgentId = 'blue-0';
  private activeRoomCode: string | null = null;
  private activeName = 'Player';
  private reconnectTimer: number | null = null;
  private intentionallyClosed = false;
  private lastInputSentAt = 0;
  private lastMx = 0;
  private lastMz = 0;

  constructor(callbacks: MultiplayerCallbacks) {
    this.cb = callbacks;
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private ensureSocket(onOpenAction: () => void): void {
    this.intentionallyClosed = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      onOpenAction();
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      const prevOnOpen = this.ws.onopen;
      this.ws.onopen = (ev) => {
        if (typeof prevOnOpen === 'function') prevOnOpen.call(this.ws!, ev);
        onOpenAction();
      };
      return;
    }

    this.cb.onConnectionChange('connecting');
    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.cb.onConnectionChange('connected');
      onOpenAction();
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'welcome' && typeof msg.clientId === 'string') {
        this.myClientId = msg.clientId;
      } else if (msg.type === 'room_joined') {
        if (typeof msg.clientId === 'string') this.myClientId = msg.clientId;
        if (typeof msg.agentId === 'string') this.myAgentId = msg.agentId;
        const lobby = msg.lobby as RoomLobbyState;
        this.activeRoomCode = lobby.roomCode;
        this.cb.onLobbyUpdate(lobby, this.myClientId, this.myAgentId);
      } else if (msg.type === 'slot_updated' && typeof msg.agentId === 'string') {
        this.myAgentId = msg.agentId;
      } else if (msg.type === 'lobby_state') {
        const lobby = msg.lobby as RoomLobbyState;
        this.activeRoomCode = lobby.roomCode;
        this.cb.onLobbyUpdate(lobby, this.myClientId, this.myAgentId);
      } else if (msg.type === 'match_state') {
        this.cb.onMatchState(msg.state as NetMatchState);
      } else if (msg.type === 'returned_to_lobby') {
        this.cb.onReturnedToLobby();
      } else if (msg.type === 'error' && typeof msg.message === 'string') {
        this.cb.onError(msg.message);
      }
    };

    ws.onclose = () => {
      this.ws = null;
      this.cb.onConnectionChange('disconnected');
      if (!this.intentionallyClosed && this.activeRoomCode) {
        const code = this.activeRoomCode;
        const name = this.activeName;
        this.reconnectTimer = window.setTimeout(() => {
          if (!this.intentionallyClosed && this.activeRoomCode === code) {
            this.joinRoom(code, name);
          }
        }, 1600);
      }
    };

    ws.onerror = () => {
      // handled on close
    };
  }

  private send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public createRoom(name: string, difficulty: Difficulty, arena: ArenaId): void {
    this.activeName = name;
    this.ensureSocket(() => {
      this.send({ type: 'create_room', name, difficulty, arena });
    });
  }

  public joinRoom(roomCode: string, name: string): void {
    this.activeName = name;
    this.ensureSocket(() => {
      this.send({ type: 'join_room', roomCode, name });
    });
  }

  public switchTeam(): void {
    this.send({ type: 'switch_team' });
  }

  public setDifficulty(difficulty: Difficulty): void {
    this.send({ type: 'set_difficulty', difficulty });
  }

  public setArena(arena: ArenaId): void {
    this.send({ type: 'set_arena', arena });
  }

  public startMatch(): void {
    this.send({ type: 'start_match' });
  }

  public returnToLobby(): void {
    this.send({ type: 'return_lobby' });
  }

  public sendInput(mx: number, mz: number, dash: boolean, tag: boolean): void {
    const now = performance.now();
    const changed =
      dash ||
      tag ||
      Math.abs(mx - this.lastMx) > 0.04 ||
      Math.abs(mz - this.lastMz) > 0.04 ||
      now - this.lastInputSentAt > 120;

    if (!changed) return;
    if (!dash && !tag && now - this.lastInputSentAt < 34) return;

    this.lastInputSentAt = now;
    this.lastMx = mx;
    this.lastMz = mz;
    this.send({
      type: 'input',
      mx: Math.round(mx * 100) / 100,
      mz: Math.round(mz * 100) / 100,
      dash,
      tag,
    });
  }

  public getMyAgentId(): string {
    return this.myAgentId;
  }

  public leaveAndClose(): void {
    this.intentionallyClosed = true;
    this.activeRoomCode = null;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.send({ type: 'leave_room' });
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.cb.onConnectionChange('disconnected');
  }
}
