import React, { useRef, useState } from 'react';
import { Hand, Repeat2, Zap } from 'lucide-react';

interface TouchControlsProps {
  visible: boolean;
  showSwitch: boolean;
  dashReadyRatio: number;
  tagReadyRatio: number;
  isFrozen: boolean;
  onMoveVector: (x: number, z: number) => void;
  onTag: () => void;
  onDash: () => void;
  onSwitch: () => void;
}

const MAX_RADIUS = 44;

/**
 * Ergonomic thumb-zone mobile touch controls:
 * - Bottom-left: 360-degree virtual thumb joystick
 * - Bottom-right: Two large round buttons labeled "TAG" (red/orange) and "DASH" (blue/gold),
 *   plus a Switch teammate button in 1P mode.
 */
export function TouchControls({
  visible,
  showSwitch,
  dashReadyRatio,
  tagReadyRatio,
  isFrozen,
  onMoveVector,
  onTag,
  onDash,
  onSwitch,
}: TouchControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });

  if (!visible) return null;

  const updateStick = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }
    setKnobOffset({ x: dx, y: dy });
    onMoveVector(dx / MAX_RADIUS, dy / MAX_RADIUS);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateStick(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    updateStick(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    activePointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onMoveVector(0, 0);
  };

  const dashReady = dashReadyRatio >= 0.99 && !isFrozen;
  const tagReady = tagReadyRatio >= 0.99 && !isFrozen;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-16 sm:bottom-[72px] z-20 flex items-end justify-between px-4 sm:px-8">
      {/* Bottom-Left: 360-degree Virtual Thumb Joystick */}
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: 'none' }}
        className="pointer-events-auto relative w-32 h-32 rounded-full bg-[#19100b]/68 border-2 border-amber-200/35 flex items-center justify-center shadow-xl select-none"
        aria-label="Movement joystick"
      >
        <div className="w-16 h-16 rounded-full border border-amber-100/18 pointer-events-none" />
        <div
          className="absolute w-14 h-14 rounded-full bg-amber-400/95 border-2 border-amber-100 shadow-md pointer-events-none"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Bottom-Right: Dedicated TAG (Red/Orange) & DASH (Blue/Gold) Round Buttons */}
      <div className="pointer-events-auto flex flex-col items-end gap-2.5 select-none">
        {showSwitch && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onSwitch();
            }}
            style={{ touchAction: 'manipulation' }}
            className="min-w-[52px] min-h-[52px] rounded-full bg-[#19100b]/85 border border-amber-200/35 active:scale-95 text-stone-100 flex flex-col items-center justify-center shadow-lg cursor-pointer"
            aria-label="Switch teammate"
          >
            <Repeat2 className="w-4 h-4 text-sky-300" aria-hidden="true" />
            <span className="text-[10px] font-bold mt-0.5">Switch</span>
          </button>
        )}

        <div className="flex items-end gap-3.5">
          {/* DASH Button (Blue/Gold) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onDash();
            }}
            disabled={!dashReady}
            style={{ touchAction: 'manipulation' }}
            className={`w-[74px] h-[74px] rounded-full border-2 flex flex-col items-center justify-center shadow-xl transition-transform active:scale-95 cursor-pointer ${
              dashReady
                ? 'bg-gradient-to-br from-blue-600 via-sky-500 to-amber-400 border-amber-100 text-white'
                : 'bg-[#19100b]/80 border-stone-500/40 text-stone-400'
            }`}
            aria-label="Dash"
          >
            <Zap className="w-5 h-5" aria-hidden="true" />
            <span className="text-xs font-extrabold tracking-wide mt-0.5">
              {isFrozen ? 'FROZEN' : dashReady ? 'DASH' : `${Math.round(dashReadyRatio * 100)}%`}
            </span>
          </button>

          {/* TAG Button (Red/Orange) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTag();
            }}
            disabled={!tagReady}
            style={{ touchAction: 'manipulation' }}
            className={`w-[82px] h-[82px] rounded-full border-2 flex flex-col items-center justify-center shadow-xl transition-transform active:scale-95 cursor-pointer ${
              tagReady
                ? 'bg-gradient-to-br from-orange-500 via-red-500 to-rose-600 border-orange-100 text-white'
                : 'bg-[#19100b]/80 border-stone-500/40 text-stone-400'
            }`}
            aria-label="Tag enemy or free King"
          >
            <Hand className="w-6 h-6" aria-hidden="true" />
            <span className="text-xs font-extrabold tracking-wide mt-0.5">
              {isFrozen ? 'WAIT' : 'TAG'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
