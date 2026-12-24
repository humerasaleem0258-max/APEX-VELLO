import React from 'react';
import { Play, RotateCcw, Home, Wrench, Trophy } from 'lucide-react';
import { CAMERA_PRESETS, TRACK_META, formatRaceTime } from '../game/config';
import type { CameraMode, RacerResult, TrackId } from '../game/types';

interface PauseModalProps {
  cameraMode: CameraMode;
  onResume: () => void;
  onRestart: () => void;
  onSelectCamera: (mode: CameraMode) => void;
  onHome: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  cameraMode,
  onResume,
  onRestart,
  onSelectCamera,
  onHome,
}) => {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/55"
      data-testid="pause-modal"
    >
      <div className="w-full max-w-md bg-[#0b1018]/96 border border-white/15 p-6 text-white">
        <div className="text-[10px] font-mono-tech tracking-[0.22em] text-zinc-400">
          RACE SUSPENDED
        </div>
        <h2 className="mt-1 font-display text-4xl font-extrabold italic tracking-wide">
          PAUSED
        </h2>

        <div className="mt-5">
          <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-2">
            CAMERA ANGLE [C]
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {CAMERA_PRESETS.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => onSelectCamera(cam.id)}
                className={`py-2 text-[10px] font-mono-tech font-bold border cursor-pointer ${
                  cameraMode === cam.id
                    ? 'bg-amber-500 border-amber-400 text-zinc-950'
                    : 'bg-white/5 border-white/15 text-zinc-300 hover:text-white'
                }`}
              >
                {cam.short}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex items-center justify-center gap-2 py-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-xl font-extrabold italic tracking-[0.1em] uppercase cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            RESUME
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="flex items-center justify-center gap-2 py-2.5 bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-mono-tech uppercase cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              RESTART
            </button>
            <button
              type="button"
              onClick={onHome}
              className="flex items-center justify-center gap-2 py-2.5 bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-mono-tech uppercase cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              HOME
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface FinishModalProps {
  trackId: TrackId;
  results: RacerResult[];
  creditsEarned: number;
  isNewBest: boolean;
  onRaceAgain: () => void;
  onGarage: () => void;
  onHome: () => void;
}

export const FinishModal: React.FC<FinishModalProps> = ({
  trackId,
  results,
  creditsEarned,
  isNewBest,
  onRaceAgain,
  onGarage,
  onHome,
}) => {
  const player = results.find((r) => r.isPlayer);
  const meta = TRACK_META[trackId];
  const won = player?.position === 1;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/62"
      data-testid="finish-modal"
    >
      <div className="w-full max-w-2xl bg-[#0b1018]/97 border border-white/15 p-6 text-white">
        <div className="flex items-start justify-between border-b border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-mono-tech tracking-[0.2em] text-zinc-400">
              <span>{meta.name}</span>
              {isNewBest && (
                <span className="px-2 py-0.5 bg-amber-500 text-zinc-950 font-bold">
                  NEW RECORD
                </span>
              )}
            </div>
            <h2 className="mt-1 font-display text-5xl font-extrabold italic leading-none text-white flex items-center gap-3">
              {won && <Trophy className="w-9 h-9 text-amber-400" />}
              {won ? 'VICTORY' : `FINISHED P${player?.position ?? '-'}`}
            </h2>
          </div>

          <div className="text-right bg-amber-500/15 border border-amber-400/40 px-4 py-2">
            <div className="text-[9px] font-mono-tech tracking-[0.2em] text-amber-300">
              REWARD
            </div>
            <div className="font-display text-3xl font-extrabold italic text-amber-400 tabular-nums leading-none">
              +{creditsEarned} CR
            </div>
          </div>
        </div>

        {/* Summary Metrics */}
        {player && (
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[9px] font-mono-tech tracking-[0.18em] text-zinc-400">
                TOTAL TIME
              </div>
              <div className="mt-1 font-mono-tech text-base font-bold tabular-nums">
                {formatRaceTime(player.finishTime)}
              </div>
            </div>
            <div className="bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[9px] font-mono-tech tracking-[0.18em] text-zinc-400">
                BEST LAP
              </div>
              <div className="mt-1 font-mono-tech text-base font-bold tabular-nums">
                {formatRaceTime(player.bestLap)}
              </div>
            </div>
            <div className="bg-white/[0.04] border border-white/10 p-3">
              <div className="text-[9px] font-mono-tech tracking-[0.18em] text-zinc-400">
                TOP SPEED
              </div>
              <div className="mt-1 font-mono-tech text-base font-bold tabular-nums">
                {player.topSpeedKmh} KM/H
              </div>
            </div>
            <div className="bg-amber-500/10 border border-amber-400/30 p-3">
              <div className="text-[9px] font-mono-tech tracking-[0.18em] text-amber-300">
                JUMPS / STUNT
              </div>
              <div className="mt-1 font-mono-tech text-base font-bold text-amber-300 tabular-nums">
                {player.rampsCleared ?? 0} · {player.stuntScore ?? 0}
              </div>
            </div>
          </div>
        )}

        {/* Standings Table */}
        <div className="mt-4 space-y-1.5">
          {results.map((r) => (
            <div
              key={r.id}
              className={`flex items-center justify-between px-3.5 py-2 text-xs font-mono-tech ${
                r.isPlayer
                  ? 'bg-amber-500/18 border border-amber-400/50 text-white'
                  : 'bg-white/[0.03] border border-white/8 text-zinc-300'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="w-5 font-bold text-zinc-400 tabular-nums">P{r.position}</span>
                <span className="w-3 h-3 inline-block" style={{ backgroundColor: r.color }} />
                <span className="font-bold">
                  {r.name}
                  {r.isRemote && <span className="ml-2 text-[9px] text-cyan-400">ONLINE</span>}
                </span>
              </div>
              <span className="tabular-nums">{formatRaceTime(r.finishTime)}</span>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRaceAgain}
            className="flex items-center justify-center gap-2 py-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-lg font-extrabold italic tracking-[0.1em] uppercase cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            RACE AGAIN
          </button>
          <button
            type="button"
            onClick={onGarage}
            className="flex items-center justify-center gap-2 py-3 bg-white/10 hover:bg-white/20 border border-white/15 font-display text-lg font-bold italic tracking-[0.08em] uppercase cursor-pointer"
          >
            <Wrench className="w-4 h-4" />
            UPGRADE
          </button>
          <button
            type="button"
            onClick={onHome}
            className="flex items-center justify-center gap-2 py-3 bg-white/8 hover:bg-white/15 border border-white/15 font-display text-lg font-bold italic tracking-[0.08em] uppercase cursor-pointer"
          >
            <Home className="w-4 h-4" />
            HOME
          </button>
        </div>
      </div>
    </div>
  );
};
