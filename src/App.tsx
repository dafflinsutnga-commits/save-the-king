import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Check,
  CloudRain,
  Copy,
  Crown,
  Gamepad2,
  Home,
  Play,
  RefreshCw,
  Repeat2,
  Shield,
  Smartphone,
  Sun,
  User,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TouchControls } from './components/TouchControls';
import { PlaygroundGameEngine } from './game/engine';
import { MultiplayerClient } from './game/net';
import {
  ARENA_CONFIGS,
  ARENA_LIST,
  ArenaId,
  DIFFICULTY_CONFIGS,
  Difficulty,
  HudSnapshot,
  KingStatus,
  MATCH_RULES,
  RoomLobbyState,
  TeamId,
} from './game/types';

interface SessionRecord {
  blueWins: number;
  redWins: number;
}

const STORAGE_KEY = 'save_the_king_session_record_v2';
const NAME_STORAGE_KEY = 'save_the_king_player_name_v1';

function loadSessionRecord(): SessionRecord {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { blueWins: 0, redWins: 0 };
    const parsed = JSON.parse(raw) as Partial<SessionRecord>;
    return {
      blueWins: typeof parsed.blueWins === 'number' ? parsed.blueWins : 0,
      redWins: typeof parsed.redWins === 'number' ? parsed.redWins : 0,
    };
  } catch {
    return { blueWins: 0, redWins: 0 };
  }
}

function saveSessionRecord(rec: SessionRecord): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
  } catch {
    // ignore storage errors
  }
}

function loadPlayerName(): string {
  try {
    return localStorage.getItem(NAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function getInitialRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    return room ? room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : '';
  } catch {
    return '';
  }
}

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function kingStatusColor(status: KingStatus): string {
  if (status === 'ESCAPING!') return 'text-amber-300';
  if (status === 'SAFE') return 'text-emerald-300';
  return 'text-stone-300';
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

function ArenaIcon({ id, className }: { id: ArenaId; className?: string }) {
  if (id === 'rainy') return <CloudRain className={className} aria-hidden="true" />;
  if (id === 'gully') return <Building2 className={className} aria-hidden="true" />;
  return <Sun className={className} aria-hidden="true" />;
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  mode: '1p',
  arena: 'schoolyard',
  difficulty: 'medium',
  roundNumber: 1,
  roundsToWin: MATCH_RULES.roundsToWin,
  roundTimeLeft: MATCH_RULES.roundDuration,
  elapsedSeconds: 0,
  blue: {
    freeRunners: 4,
    frozenRunners: 0,
    totalMembers: 5,
    kingStatus: 'CAPTURED',
    tagsLanded: 0,
    revivesLanded: 0,
    roundWins: 0,
    rallyTimer: 0,
  },
  red: {
    freeRunners: 4,
    frozenRunners: 0,
    totalMembers: 5,
    kingStatus: 'CAPTURED',
    tagsLanded: 0,
    revivesLanded: 0,
    roundWins: 0,
    rallyTimer: 0,
  },
  p1: {
    agentId: 'blue-0',
    runnerNumber: 1,
    isKing: false,
    dashReadyRatio: 1,
    tagReadyRatio: 1,
    isDashing: false,
    isSwiping: false,
    frozen: false,
    blinded: false,
    chalkTrailActive: false,
    safeOnHomeSide: true,
  },
  p2: null,
  banner: null,
  roundWinner: null,
  roundWinReason: '',
  winner: null,
  winReason: '',
  muted: false,
};

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PlaygroundGameEngine | null>(null);
  const netRef = useRef<MultiplayerClient | null>(null);
  const recordedWinRef = useRef<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [arena, setArena] = useState<ArenaId>('schoolyard');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [showTouchPad, setShowTouchPad] = useState<boolean>(() => detectTouchDevice());
  const [record, setRecord] = useState<SessionRecord>(() => loadSessionRecord());

  // Online room UI state
  const [onlinePanelOpen, setOnlinePanelOpen] = useState<boolean>(
    () => getInitialRoomCodeFromUrl().length > 0
  );
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const [joinCodeInput, setJoinCodeInput] = useState<string>(() => getInitialRoomCodeFromUrl());
  const [netStatus, setNetStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );
  const [lobby, setLobby] = useState<RoomLobbyState | null>(null);
  const [myClientId, setMyClientId] = useState('');
  const [netError, setNetError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const net = new MultiplayerClient({
      onConnectionChange: (status) => {
        setNetStatus(status);
      },
      onLobbyUpdate: (nextLobby, clientId, agentId) => {
        setNetError(null);
        setLobby(nextLobby);
        setArena(nextLobby.arena);
        setMyClientId(clientId);
        if (nextLobby.status === 'lobby') {
          engineRef.current?.enterOnlineLobby(agentId, nextLobby.arena);
        } else {
          engineRef.current?.setOnlineMyAgentId(agentId);
        }
      },
      onMatchState: (state) => {
        engineRef.current?.applyOnlineMatchState(state);
      },
      onReturnedToLobby: () => {
        const myAgent = netRef.current?.getMyAgentId() ?? 'blue-0';
        engineRef.current?.enterOnlineLobby(myAgent, arena);
      },
      onError: (message) => {
        setNetError(message);
      },
    });
    netRef.current = net;

    const engine = new PlaygroundGameEngine(
      mount,
      (snapshot) => {
        setHud(snapshot);
      },
      (mx, mz, dash, tag) => {
        netRef.current?.sendInput(mx, mz, dash, tag);
      }
    );
    engineRef.current = engine;

    return () => {
      net.leaveAndClose();
      netRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Automatically turn ON touch controls on first touch interaction
  useEffect(() => {
    const onFirstTouch = () => {
      setShowTouchPad(true);
    };
    window.addEventListener('touchstart', onFirstTouch, { once: true, passive: true });
    return () => window.removeEventListener('touchstart', onFirstTouch);
  }, []);

  // Track session wins once per finished Best-of-3 match
  useEffect(() => {
    if (hud.phase === 'victory' && hud.winner) {
      const sig = `${hud.mode}-${hud.arena}-${hud.winner}-${hud.roundNumber}-${hud.blue.roundWins}-${hud.red.roundWins}-${hud.blue.tagsLanded}-${hud.red.tagsLanded}`;
      if (recordedWinRef.current !== sig) {
        recordedWinRef.current = sig;
        setRecord((prev) => {
          const next: SessionRecord = {
            blueWins: prev.blueWins + (hud.winner === 'blue' ? 1 : 0),
            redWins: prev.redWins + (hud.winner === 'red' ? 1 : 0),
          };
          saveSessionRecord(next);
          return next;
        });
      }
    } else if (hud.phase === 'playing') {
      recordedWinRef.current = null;
    }
  }, [
    hud.phase,
    hud.mode,
    hud.arena,
    hud.winner,
    hud.roundNumber,
    hud.blue.roundWins,
    hud.red.roundWins,
    hud.blue.tagsLanded,
    hud.red.tagsLanded,
  ]);

  const persistName = (val: string) => {
    setPlayerName(val);
    try {
      localStorage.setItem(NAME_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

  const handleSelectArena = (nextArena: ArenaId) => {
    setArena(nextArena);
    engineRef.current?.setArenaPreview(nextArena);
  };

  const handleStartLocal = (mode: '1p' | '2p') => {
    setNetError(null);
    setLobby(null);
    netRef.current?.leaveAndClose();
    engineRef.current?.startLocalGame(mode, difficulty, arena);
  };

  const handleCreateRoom = () => {
    setNetError(null);
    const cleanName = playerName.trim() || 'Player 1';
    persistName(cleanName);
    netRef.current?.createRoom(cleanName, difficulty, arena);
  };

  const handleJoinRoom = () => {
    const code = joinCodeInput.trim().toUpperCase();
    if (code.length < 3) {
      setNetError('Enter a 4-letter room code from your friend.');
      return;
    }
    setNetError(null);
    const cleanName = playerName.trim() || 'Player';
    persistName(cleanName);
    netRef.current?.joinRoom(code, cleanName);
  };

  const handleLeaveOnlineRoom = () => {
    netRef.current?.leaveAndClose();
    setLobby(null);
    setNetError(null);
    engineRef.current?.returnToMenu();
  };

  const handleCopyInviteLink = async () => {
    if (!lobby) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${lobby.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2200);
    } catch {
      setCopiedInvite(false);
    }
  };

  const handleRestart = () => {
    if (hud.mode === 'online') {
      netRef.current?.startMatch();
    } else {
      engineRef.current?.restartLocalMatch();
    }
  };

  const handleMenu = () => {
    if (hud.mode === 'online') {
      handleLeaveOnlineRoom();
    } else {
      engineRef.current?.returnToMenu();
    }
  };

  const isHost = lobby ? lobby.hostClientId === myClientId : false;
  const winnerAccent = (team: TeamId | null) =>
    team === 'blue' ? 'text-sky-300' : 'text-rose-300';
  const totalPlayed = record.blueWins + record.redWins;

  const isActiveMatch = hud.phase === 'playing' || hud.phase === 'round_over';
  const showMobilePad =
    hud.phase === 'playing' && showTouchPad && (hud.mode === '1p' || hud.mode === 'online');

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#2b1a10] text-stone-100">
      {/* Dedicated isolated WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* 2P Split-Screen Center Divider Line */}
      {hud.phase === 'playing' && hud.mode === '2p' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] bg-amber-100/35 z-10"
        />
      )}

      {/* TOP-CORNER UTILITY TOGGLES: Touch Controls ON/OFF + Sound ON/OFF */}
      <div className="fixed top-2.5 right-2.5 sm:right-4 z-40 flex items-center gap-1.5 sm:gap-2">
        {hud.mode !== '2p' && (
          <button
            type="button"
            onClick={() => setShowTouchPad((v) => !v)}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-md ${
              showTouchPad
                ? 'bg-amber-500 text-[#1c1008] border-amber-200'
                : 'bg-[#19100b]/92 hover:bg-[#2a1b12] text-stone-200 border-amber-200/20'
            }`}
            aria-pressed={showTouchPad}
          >
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Touch Controls: {showTouchPad ? 'ON' : 'OFF'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => engineRef.current?.toggleMute()}
          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#19100b]/92 hover:bg-[#2a1b12] border border-amber-200/20 text-stone-100 px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-md"
          aria-pressed={!hud.muted}
          aria-label={hud.muted ? 'Turn sound on' : 'Turn sound off'}
        >
          {hud.muted ? (
            <VolumeX className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
          )}
          <span>Sound: {hud.muted ? 'OFF' : 'ON'}</span>
        </button>
      </div>

      {/* IN-GAME TOP SCOREBOARD HUD */}
      {isActiveMatch && (
        <header className="pointer-events-none absolute top-14 lg:top-2.5 inset-x-0 z-20 flex justify-center px-2.5 sm:px-4">
          <div className="w-full max-w-[740px] rounded-xl bg-[#19100b]/92 border border-amber-200/18 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 sm:gap-3 shadow-lg">
            {/* Blue Team */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="inline-block w-2 h-6 rounded-sm bg-blue-500" aria-hidden="true" />
                <span className="font-display font-bold text-sm sm:text-base tracking-tight text-sky-200 whitespace-nowrap">
                  Blue
                </span>
                <span className="font-mono-num text-sm sm:text-base font-extrabold text-white">
                  {hud.blue.roundWins}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-stone-200 whitespace-nowrap">
                <span className="font-mono-num font-semibold text-sky-100">
                  {hud.blue.freeRunners}/4 Free
                </span>
                <span className="text-stone-500 hidden sm:inline" aria-hidden="true">·</span>
                <span className="hidden sm:inline-flex items-center gap-1">
                  <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <span className={`font-semibold ${kingStatusColor(hud.blue.kingStatus)}`}>
                    {hud.blue.kingStatus}
                  </span>
                </span>
              </div>
            </div>

            {/* Center Round + Countdown Timer + Arena */}
            <div className="flex flex-col items-center shrink-0 px-1">
              <span className="font-mono-num text-sm sm:text-base font-bold text-amber-100 tracking-wide leading-none">
                {formatClock(hud.roundTimeLeft)}
              </span>
              <span className="text-[10px] sm:text-[11px] text-amber-300/85 font-medium mt-0.5 whitespace-nowrap">
                R{hud.roundNumber}/3 · {ARENA_CONFIGS[hud.arena].name}
              </span>
            </div>

            {/* Red Team */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 justify-end">
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-stone-200 whitespace-nowrap">
                <span className="hidden sm:inline-flex items-center gap-1">
                  <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <span className={`font-semibold ${kingStatusColor(hud.red.kingStatus)}`}>
                    {hud.red.kingStatus}
                  </span>
                </span>
                <span className="text-stone-500 hidden sm:inline" aria-hidden="true">·</span>
                <span className="font-mono-num font-semibold text-rose-100">
                  {hud.red.freeRunners}/4 Free
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono-num text-sm sm:text-base font-extrabold text-white">
                  {hud.red.roundWins}
                </span>
                <span className="font-display font-bold text-sm sm:text-base tracking-tight text-rose-200 whitespace-nowrap">
                  Red
                </span>
                <span className="inline-block w-2 h-6 rounded-sm bg-red-500" aria-hidden="true" />
              </div>
            </div>
          </div>
        </header>
      )}

      {/* Mobile Compact King Status Line */}
      {isActiveMatch && (
        <div className="pointer-events-none sm:hidden absolute top-[108px] inset-x-0 z-10 flex justify-center px-3">
          <div className="rounded-md bg-[#19100b]/86 border border-amber-200/15 px-3 py-1 flex items-center gap-2.5 text-[11px] text-stone-200">
            <span className="inline-flex items-center gap-1">
              <Crown className="w-3 h-3 text-sky-400" aria-hidden="true" />
              <span className={kingStatusColor(hud.blue.kingStatus)}>{hud.blue.kingStatus}</span>
            </span>
            <span className="text-stone-500" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Crown className="w-3 h-3 text-rose-400" aria-hidden="true" />
              <span className={kingStatusColor(hud.red.kingStatus)}>{hud.red.kingStatus}</span>
            </span>
          </div>
        </div>
      )}

      {/* EVENT CALLOUT BANNER (Prison Break / Freeze / Revive / Power-Up / Round Win) */}
      {isActiveMatch && hud.banner && (
        <div
          key={hud.banner.id}
          className="pointer-events-none absolute top-[142px] sm:top-[114px] lg:top-[76px] inset-x-0 z-20 flex justify-center px-4"
        >
          <div className="rounded-lg bg-[#19100b]/94 border border-amber-300/30 px-4 sm:px-5 py-2 text-center shadow-lg max-w-lg">
            <p
              className={`font-display text-sm sm:text-base font-bold tracking-tight ${
                hud.banner.tone === 'blue'
                  ? 'text-sky-300'
                  : hud.banner.tone === 'red'
                    ? 'text-rose-300'
                    : 'text-amber-300'
              }`}
            >
              {hud.banner.text}
            </p>
            {hud.banner.subtext && (
              <p className="text-xs text-stone-300 mt-0.5">{hud.banner.subtext}</p>
            )}
          </div>
        </div>
      )}

      {/* 2P SPLIT-SCREEN VIEWPORT LABELS */}
      {hud.phase === 'playing' && hud.mode === '2p' && (
        <>
          <div className="pointer-events-none absolute top-[116px] lg:top-[74px] left-3 z-10 text-xs font-semibold text-sky-200 bg-[#19100b]/86 border border-sky-400/25 rounded-md px-3 py-1">
            P1 Blue #{hud.p1.runnerNumber} · WASD Move · L-Shift Dash · Space Tag
          </div>
          {hud.p2 && (
            <div className="pointer-events-none absolute top-[116px] lg:top-[74px] right-3 z-10 text-xs font-semibold text-rose-200 bg-[#19100b]/86 border border-rose-400/25 rounded-md px-3 py-1">
              P2 Red #{hud.p2.runnerNumber} · Arrows Move · R-Shift/M Dash · Enter Tag
            </div>
          )}
        </>
      )}

      {/* MOBILE THUMB-ZONE TOUCH CONTROLS (Joystick + Dedicated TAG & DASH buttons) */}
      <TouchControls
        visible={showMobilePad}
        showSwitch={hud.mode === '1p'}
        dashReadyRatio={hud.p1.dashReadyRatio}
        tagReadyRatio={hud.p1.tagReadyRatio}
        isFrozen={hud.p1.frozen}
        onMoveVector={(x, z) => engineRef.current?.setTouchMove(x, z)}
        onTag={() => engineRef.current?.triggerTouchTag()}
        onDash={() => engineRef.current?.triggerTouchDash()}
        onSwitch={() => engineRef.current?.switchPlayerTeammate(1)}
      />

      {/* PERMANENT MINI CONTROL BAR AT BOTTOM OF SCREEN */}
      {hud.phase === 'playing' && (
        <footer className="pointer-events-none fixed bottom-2.5 inset-x-0 z-20 flex justify-center px-2.5 sm:px-4">
          <div className="pointer-events-auto w-full max-w-[1040px] rounded-xl bg-[#19100b]/94 border border-amber-200/18 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xl">
            {/* Left: Dedicated Laptop Controls Legend + Live Runner Status */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 flex-wrap text-xs">
              {hud.mode === '2p' ? (
                <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                  <span className="text-sky-200 font-semibold whitespace-nowrap">
                    Blue: <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-amber-100 font-mono-num">WASD</kbd> Move ·{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-amber-100 font-mono-num">L-Shift</kbd> Dash ·{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-amber-100 font-mono-num">Space</kbd> Tag
                  </span>
                  <span className="text-stone-600 hidden md:inline" aria-hidden="true">|</span>
                  <span className="text-rose-200 font-semibold whitespace-nowrap">
                    Red: <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-amber-100 font-mono-num">Arrows</kbd> Move ·{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-amber-100 font-mono-num">R-Shift / M</kbd> Dash ·{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-amber-100 font-mono-num">Enter</kbd> Tag
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                  <span className="text-stone-200 font-medium whitespace-nowrap">
                    <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-amber-100 font-mono-num">WASD</kbd> Move ·{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-sky-200 font-mono-num">Shift</kbd> Dash ·{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-orange-300 font-mono-num">Space</kbd> Tag / Free King
                    {hud.mode === '1p' && (
                      <>
                        {' '}·{' '}
                        <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-stone-200 font-mono-num">E</kbd> Switch
                      </>
                    )}
                  </span>

                  {/* Dash readiness bar */}
                  <div className="hidden sm:flex items-center gap-1.5">
                    <span className="text-[11px] text-stone-400">Dash</span>
                    <div className="w-16 h-2 rounded-full bg-stone-800 overflow-hidden">
                      <div
                        className={`h-full transition-transform duration-75 origin-left ${
                          hud.p1.dashReadyRatio >= 0.99 ? 'bg-sky-400' : 'bg-amber-400'
                        }`}
                        style={{ transform: `scaleX(${hud.p1.frozen ? 0 : hud.p1.dashReadyRatio})` }}
                      />
                    </div>
                  </div>

                  {/* Live Runner Status */}
                  <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold">
                    {hud.p1.frozen ? (
                      <span className="text-sky-300">Frozen · Waiting for Revive</span>
                    ) : hud.p1.blinded ? (
                      <span className="text-stone-200">Blinded by Chalk!</span>
                    ) : hud.p1.chalkTrailActive ? (
                      <span className="text-amber-200">Chalk Pouch Active</span>
                    ) : hud.p1.safeOnHomeSide ? (
                      <>
                        <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                        <span className="text-emerald-300">Home Safe</span>
                      </>
                    ) : (
                      <span className="text-amber-200">Enemy Half</span>
                    )}
                  </span>
                </div>
              )}

              {(hud.blue.rallyTimer > 0.1 || hud.red.rallyTimer > 0.1) && (
                <span className="font-mono-num text-[11px] font-bold text-amber-300 whitespace-nowrap">
                  Whistle Rally {Math.ceil(Math.max(hud.blue.rallyTimer, hud.red.rallyTimer))}s
                </span>
              )}

              {hud.mode === 'online' && lobby && (
                <span className="hidden lg:inline text-xs text-stone-400 whitespace-nowrap">
                  Room <span className="font-mono-num text-amber-200 font-bold">{lobby.roomCode}</span>
                </span>
              )}
            </div>

            {/* Right: Quick Match Utility Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              {hud.mode === '1p' && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.switchPlayerTeammate(1)}
                  className="inline-flex items-center gap-1 rounded-lg bg-stone-800/90 hover:bg-stone-700 text-stone-100 px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Repeat2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Switch</span>
                </button>
              )}

              {(hud.mode !== 'online' || isHost) && (
                <button
                  type="button"
                  onClick={handleRestart}
                  className="inline-flex items-center gap-1 rounded-lg bg-stone-800/90 hover:bg-stone-700 text-stone-100 px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Restart</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleMenu}
                className="inline-flex items-center gap-1 rounded-lg bg-stone-800/90 hover:bg-stone-700 text-stone-100 px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{hud.mode === 'online' ? 'Leave' : 'Menu'}</span>
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* START SCREEN OVERLAY WITH ARENA SELECTOR */}
      {hud.phase === 'menu' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 sm:p-6 pt-14 bg-gradient-to-b from-[#1a0f09]/45 via-[#1a0f09]/35 to-[#1a0f09]/78 overflow-y-auto">
          <div className="w-full max-w-[700px] rounded-2xl bg-[#1a100a]/95 border border-amber-200/22 p-5 sm:p-7 shadow-2xl my-auto">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-300/90 mb-3">
              <Crown className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span>Childhood Playground Tag</span>
              <span className="text-stone-500" aria-hidden="true">·</span>
              <span>Best of 3 Rounds</span>
              <span className="text-stone-500 hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">Freeze-Revive &amp; Power-Ups</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-amber-50 leading-[1.08] [text-wrap:balance]">
              Save the King: Playground Rescue
            </h1>

            <p className="mt-2 text-sm text-stone-300 leading-relaxed">
              Cross the chalk line to free your royal King, revive frozen friends, grab Chalk Pouches
              or the Referee Whistle, and escort your King safely home.
            </p>

            {/* 3-Arena Selector (live-previews each 3D arena immediately!) */}
            <div className="mt-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-stone-200">Select Playground Arena</span>
                <span className="text-xs text-amber-300/90 truncate">
                  {ARENA_CONFIGS[arena].twist}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {ARENA_LIST.map((id) => {
                  const cfg = ARENA_CONFIGS[id];
                  const active = arena === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectArena(id)}
                      className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                        active
                          ? 'bg-amber-500/18 border-amber-400 text-amber-50 shadow-sm'
                          : 'bg-stone-900/85 border-amber-200/12 text-stone-300 hover:bg-stone-800/85 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <ArenaIcon
                          id={id}
                          className={`w-4 h-4 shrink-0 ${
                            active
                              ? 'text-amber-300'
                              : id === 'rainy'
                                ? 'text-sky-400'
                                : id === 'gully'
                                  ? 'text-orange-300'
                                  : 'text-amber-400/80'
                          }`}
                        />
                        <span className="font-display text-sm font-bold leading-tight">
                          {cfg.name}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-stone-400 leading-snug">{cfg.tagline}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Difficulty Segmented Control */}
            <div className="mt-4">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-semibold text-stone-200">Bot Difficulty</span>
                <span className="text-xs text-stone-400 truncate">
                  {DIFFICULTY_CONFIGS[difficulty].description}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-stone-900/90 border border-amber-200/10">
                {DIFFICULTIES.map((level) => {
                  const active = difficulty === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setDifficulty(level)}
                      className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-[#1c1008] shadow-sm'
                          : 'text-stone-300 hover:text-white hover:bg-stone-800/80'
                      }`}
                    >
                      {DIFFICULTY_CONFIGS[level].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Play Mode Buttons */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleStartLocal('1p')}
                className="min-h-[48px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-[#1c1008] font-bold text-sm sm:text-base px-5 py-3 transition-all whitespace-nowrap cursor-pointer shadow-md"
              >
                <User className="w-5 h-5 shrink-0" aria-hidden="true" />
                1P vs AI Bots
              </button>

              <button
                type="button"
                onClick={() => handleStartLocal('2p')}
                className="min-h-[48px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-stone-100 hover:bg-white active:scale-[0.99] text-[#1c1008] font-bold text-sm sm:text-base px-5 py-3 transition-all whitespace-nowrap cursor-pointer shadow-md"
              >
                <Users className="w-5 h-5 shrink-0" aria-hidden="true" />
                2P Local Split-Screen
              </button>
            </div>

            {/* Online Phone Multiplayer Expandable Section */}
            <div className="mt-2.5">
              <button
                type="button"
                onClick={() => setOnlinePanelOpen((v) => !v)}
                className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2.5 rounded-xl border text-sm sm:text-base font-bold px-5 py-2.5 transition-colors whitespace-nowrap cursor-pointer ${
                  onlinePanelOpen
                    ? 'bg-sky-500/18 border-sky-400/50 text-sky-100'
                    : 'bg-stone-800/90 hover:bg-stone-800 border-amber-200/18 text-amber-100'
                }`}
              >
                <Smartphone className="w-5 h-5 text-sky-300 shrink-0" aria-hidden="true" />
                Play with Friends on Phones (Online · Up to 8P)
              </button>

              {onlinePanelOpen && (
                <div className="mt-2.5 rounded-xl bg-[#120b07]/90 border border-sky-400/25 p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="player-name-input"
                        className="block text-xs font-medium text-stone-300 mb-1"
                      >
                        Your Nickname
                      </label>
                      <input
                        id="player-name-input"
                        type="text"
                        maxLength={14}
                        value={playerName}
                        onChange={(e) => persistName(e.target.value)}
                        placeholder="e.g. Aarav"
                        className="w-full min-h-[44px] rounded-lg bg-stone-900 border border-stone-700 focus:border-amber-400 focus:outline-none px-3 text-sm text-white placeholder:text-stone-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="room-code-input"
                        className="block text-xs font-medium text-stone-300 mb-1"
                      >
                        Friend&apos;s Room Code (to Join)
                      </label>
                      <input
                        id="room-code-input"
                        type="text"
                        maxLength={6}
                        value={joinCodeInput}
                        onChange={(e) =>
                          setJoinCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                        }
                        placeholder="e.g. KING"
                        className="w-full min-h-[44px] rounded-lg bg-stone-900 border border-stone-700 focus:border-sky-400 focus:outline-none px-3 font-mono-num uppercase tracking-widest text-sm text-white placeholder:text-stone-500"
                      />
                    </div>
                  </div>

                  {netError && (
                    <p className="text-xs font-medium text-rose-300" role="alert">
                      {netError}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleCreateRoom}
                      disabled={netStatus === 'connecting'}
                      className="min-h-[44px] rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-[#0c1420] font-bold text-sm px-4 py-2.5 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {netStatus === 'connecting' ? 'Connecting...' : 'Create Room'}
                    </button>
                    <button
                      type="button"
                      onClick={handleJoinRoom}
                      disabled={netStatus === 'connecting'}
                      className="min-h-[44px] rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-60 text-stone-100 font-semibold text-sm px-4 py-2.5 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Join Room Code
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Clean Dedicated Controls Legend */}
            <div className="mt-4 pt-3.5 border-t border-amber-200/12 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400">
              <span>1P/Blue: WASD · Shift Dash · Space Tag · E Switch | 2P/Red: Arrows · R-Shift/M Dash · Enter Tag</span>
              {totalPlayed > 0 && (
                <span className="font-mono-num text-stone-200">
                  Matches: Blue {record.blueWins} · Red {record.redWins}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ONLINE MULTIPLAYER ROOM LOBBY OVERLAY */}
      {hud.phase === 'lobby' && lobby && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 sm:p-6 pt-14 bg-[#140c07]/62 overflow-y-auto">
          <div className="w-full max-w-[680px] rounded-2xl bg-[#1a100a]/95 border border-amber-200/24 p-5 sm:p-7 shadow-2xl my-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-amber-200/12">
              <div>
                <p className="text-xs font-medium text-amber-300">Live Online Room</p>
                <div className="flex items-center gap-3 mt-1">
                  <span className="font-mono-num text-3xl font-extrabold tracking-widest text-white">
                    {lobby.roomCode}
                  </span>
                  <span className="text-xs text-stone-400 font-mono-num">
                    {lobby.players.length}/{lobby.maxPlayers} Friends Joined
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-100 px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      Link Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-amber-300" aria-hidden="true" />
                      Copy Invite Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleLeaveOnlineRoom}
                  className="min-h-[44px] rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  Leave
                </button>
              </div>
            </div>

            <p className="mt-3 text-xs text-stone-300">
              Share the link or code <span className="font-mono-num font-bold text-amber-200">{lobby.roomCode}</span> with your friends on their phones. Empty slots automatically fill with AI bots.
            </p>

            {/* Blue vs Red Squad Rosters */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(['blue', 'red'] as TeamId[]).map((team) => {
                const teamPlayers = lobby.players.filter((p) => p.team === team);
                const aiCount = Math.max(0, 4 - teamPlayers.length);
                return (
                  <div
                    key={team}
                    className="rounded-xl bg-[#120b07]/90 border border-amber-200/12 p-4"
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span
                        className={`font-display font-bold text-sm ${
                          team === 'blue' ? 'text-sky-300' : 'text-rose-300'
                        }`}
                      >
                        {team === 'blue' ? 'Blue Team' : 'Red Team'}
                      </span>
                      <span className="text-xs text-stone-400 font-mono-num">
                        {teamPlayers.length} Human · {aiCount} AI
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {[0, 1, 2, 3].map((slot) => {
                        const occupant = teamPlayers.find((p) => p.slotIndex === slot);
                        return (
                          <div
                            key={slot}
                            className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-stone-900/75"
                          >
                            <span
                              className={
                                occupant ? 'font-semibold text-stone-100' : 'text-stone-500'
                              }
                            >
                              #{slot + 1} · {occupant ? occupant.name : 'AI Bot Runner'}
                            </span>
                            {occupant && (
                              <span className="text-[11px] text-amber-300/90">
                                {occupant.clientId === myClientId
                                  ? 'You'
                                  : occupant.isHost
                                    ? 'Host'
                                    : 'Friend'}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Host Arena & Bot Difficulty Controls */}
            <div className="mt-4 space-y-3 pt-4 border-t border-amber-200/12">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-stone-400">Arena:</span>
                  {isHost ? (
                    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-stone-900">
                      {ARENA_LIST.map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => netRef.current?.setArena(id)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            lobby.arena === id
                              ? 'bg-amber-500 text-[#1c1008]'
                              : 'text-stone-300 hover:text-white'
                          }`}
                        >
                          {ARENA_CONFIGS[id].name.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs font-semibold text-amber-200">
                      {ARENA_CONFIGS[lobby.arena].name}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-stone-400">Bots:</span>
                  {isHost ? (
                    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-stone-900">
                      {DIFFICULTIES.map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => netRef.current?.setDifficulty(lvl)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            lobby.difficulty === lvl
                              ? 'bg-amber-500 text-[#1c1008]'
                              : 'text-stone-300 hover:text-white'
                          }`}
                        >
                          {DIFFICULTY_CONFIGS[lvl].label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs font-semibold text-amber-200">
                      {DIFFICULTY_CONFIGS[lobby.difficulty].label}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5 justify-end">
                <button
                  type="button"
                  onClick={() => netRef.current?.switchTeam()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-xs sm:text-sm px-4 py-2.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
                  Switch Team
                </button>

                {isHost ? (
                  <button
                    type="button"
                    onClick={() => netRef.current?.startMatch()}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#1c1008] font-bold text-sm px-5 py-2.5 transition-colors whitespace-nowrap cursor-pointer shadow-md"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    Start Match
                  </button>
                ) : (
                  <span className="text-xs text-amber-200/90 font-medium">
                    Waiting for host to start...
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY OVERLAY (Best-of-3 Complete) */}
      {hud.phase === 'victory' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-5 bg-[#140c07]/62">
          <div className="w-full max-w-[500px] rounded-2xl bg-[#1a100a]/95 border border-amber-200/24 p-7 sm:p-8 text-center shadow-2xl">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/30 mb-4">
              <Crown className="w-6 h-6 text-amber-400" aria-hidden="true" />
            </div>

            <h2
              className={`font-display text-3xl sm:text-4xl font-extrabold tracking-tight ${winnerAccent(
                hud.winner
              )}`}
            >
              {hud.winner === 'blue' ? 'Blue Team Wins!' : 'Red Team Wins!'}
            </h2>

            <p className="mt-2 text-sm sm:text-base text-stone-200">{hud.winReason}</p>

            {/* Series, Freeze & Revive Stats */}
            <div className="mt-6 py-4 border-y border-amber-200/12 grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-xs text-stone-400">Series Score</p>
                <p className="font-mono-num text-lg font-bold text-amber-100 mt-0.5">
                  {hud.blue.roundWins} – {hud.red.roundWins}
                </p>
              </div>
              <div>
                <p className="text-xs text-sky-300">Blue Tags / Revives</p>
                <p className="font-mono-num text-lg font-bold text-white mt-0.5">
                  {hud.blue.tagsLanded} / {hud.blue.revivesLanded}
                </p>
              </div>
              <div>
                <p className="text-xs text-rose-300">Red Tags / Revives</p>
                <p className="font-mono-num text-lg font-bold text-white mt-0.5">
                  {hud.red.tagsLanded} / {hud.red.revivesLanded}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
              {hud.mode !== 'online' || isHost ? (
                <button
                  type="button"
                  onClick={handleRestart}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#1c1008] font-bold text-sm px-6 py-3 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  Play Again
                </button>
              ) : (
                <span className="text-xs text-amber-200">
                  Waiting for host to start next match...
                </span>
              )}

              {hud.mode === 'online' && isHost && (
                <button
                  type="button"
                  onClick={() => netRef.current?.returnToLobby()}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-sm px-5 py-3 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Users className="w-4 h-4" aria-hidden="true" />
                  Room Lobby
                </button>
              )}

              <button
                type="button"
                onClick={handleMenu}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-sm px-5 py-3 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Home className="w-4 h-4" aria-hidden="true" />
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
