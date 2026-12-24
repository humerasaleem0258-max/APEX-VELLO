import React from 'react';
import { Camera, Music, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { CAMERA_PRESETS, formatRaceTime } from '../game/config';
import type {
  CameraMode,
  ControlInput,
  RaceHudSnapshot,
  TrackBoostPad,
  TrackRamp,
} from '../game/types';

interface RaceHudProps {
  hud: RaceHudSnapshot;
  minimapPath: string;
  ramps?: TrackRamp[];
  boostPads?: TrackBoostPad[];
  muted: boolean;
  musicEnabled?: boolean;
  onCycleCamera: () => void;
  onSelectCamera: (mode: CameraMode) => void;
  onToggleMute: () => void;
  onToggleMusic?: () => void;
  onResetCar: () => void;
  onPause: () => void;
  onTouchInput: (partial: Partial<ControlInput>) => void;
}

export const RaceHud: React.FC<RaceHudProps> = ({
  hud,
  minimapPath,
  ramps = [],
  boostPads = [],
  muted,
  musicEnabled = true,
  onCycleCamera,
  onSelectCamera,
  onToggleMute,
  onToggleMusic,
  onResetCar,
  onPause,
  onTouchInput,
}) => {
  const camPreset = CAMERA_PRESETS.find((c) => c.id === hud.cameraMode);
  const rpmPct = Math.min(1, Math.max(0, hud.rpm / 8600));
  const arcLen = 210;
  const dashOffset = arcLen * (1 - rpmPct);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none" data-testid="race-hud">
      {/* TOP-LEFT CLUSTER: Position, Lap, Timer + Compact Live Minimap */}
      <div className="absolute top-4 left-4 md:top-5 md:left-5 flex items-start gap-3">
        <div className="bg-[#080c13]/82 border border-white/15 px-3.5 py-2.5 flex items-center gap-4">
          <div>
            <div className="text-[9px] font-mono-tech tracking-[0.2em] text-zinc-400">POS</div>
            <div className="font-display text-4xl font-extrabold italic leading-none text-white tabular-nums">
              {hud.position}
              <span className="text-lg text-zinc-400 font-semibold not-italic">
                /{hud.totalRacers}
              </span>
            </div>
          </div>

          <div className="w-px h-9 bg-white/12" />

          <div>
            <div className="text-[9px] font-mono-tech tracking-[0.2em] text-zinc-400">LAP</div>
            <div className="font-display text-4xl font-extrabold italic leading-none text-amber-400 tabular-nums">
              {hud.lap}
              <span className="text-lg text-zinc-400 font-semibold not-italic">
                /{hud.totalLaps}
              </span>
            </div>
          </div>

          <div className="w-px h-9 bg-white/12 hidden sm:block" />

          <div className="hidden sm:block">
            <div className="text-[9px] font-mono-tech tracking-[0.2em] text-zinc-400">TIME</div>
            <div className="font-mono-tech text-lg font-bold text-white tabular-nums">
              {formatRaceTime(hud.raceTime)}
            </div>
          </div>
        </div>

        {/* Live Track Minimap */}
        <div className="hidden sm:block w-24 h-24 bg-[#080c13]/78 border border-white/15 p-1.5">
          <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
            <path
              d={minimapPath}
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="6"
              strokeLinejoin="round"
            />
            {boostPads.map((p) => (
              <circle
                key={`pad-${p.id}`}
                cx={p.nx * 120}
                cy={p.nz * 120}
                r={2.5}
                fill="#00e5ff"
              />
            ))}
            {ramps.map((r) => (
              <rect
                key={`ramp-${r.id}`}
                x={r.nx * 120 - 3}
                y={r.nz * 120 - 3}
                width="6"
                height="6"
                fill="#f59e0b"
                stroke="#070a10"
                strokeWidth="1"
              />
            ))}
            {hud.minimapDots.map((d) => (
              <circle
                key={d.id}
                cx={d.nx * 120}
                cy={d.nz * 120}
                r={d.isPlayer ? 5.5 : 3.8}
                fill={d.isPlayer ? '#facc15' : d.isRemote ? '#00e5ff' : d.color}
                stroke="#070a10"
                strokeWidth="1.5"
              />
            ))}
          </svg>
        </div>
      </div>

      {/* TOP-RIGHT UTILITY ICONS */}
      <div className="absolute top-4 right-4 md:top-5 md:right-5 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onCycleCamera();
          }}
          aria-label="Cycle camera angle"
          className="h-9 px-3 bg-[#080c13]/85 border border-white/15 hover:border-white/50 flex items-center gap-1.5 text-white text-[11px] font-mono-tech cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden sm:inline">{camPreset?.short ?? 'CHASE'}</span>
          <span className="text-zinc-500">[C]</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onResetCar();
          }}
          aria-label="Reset car onto track"
          className="w-9 h-9 bg-[#080c13]/85 border border-white/15 hover:border-white/50 flex items-center justify-center text-white cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        {onToggleMusic && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMusic();
            }}
            aria-label={musicEnabled ? 'Mute background music' : 'Play background music'}
            className={`w-9 h-9 bg-[#080c13]/85 border hover:border-white/50 flex items-center justify-center cursor-pointer ${
              musicEnabled && !muted ? 'border-amber-400/50 text-amber-300' : 'border-white/15 text-zinc-400'
            }`}
          >
            <Music className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="w-9 h-9 bg-[#080c13]/85 border border-white/15 hover:border-white/50 flex items-center justify-center text-white cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          aria-label="Pause race"
          className="w-9 h-9 bg-[#080c13]/85 border border-white/15 hover:border-white/50 flex items-center justify-center text-white cursor-pointer"
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>

      {/* CENTER TRANSIENT BANNERS (Countdown, Lap Flash, Wrong Way) */}
      {hud.countdownValue >= 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className="font-display text-8xl md:text-9xl font-extrabold italic hud-stroke"
            style={{ color: hud.countdownValue === 0 ? '#22ff66' : '#facc15' }}
          >
            {hud.countdownValue === 0 ? 'GO!' : hud.countdownValue}
          </div>
        </div>
      )}

      {hud.lapFlashText && hud.countdownValue < 0 && (
        <div className="absolute top-20 inset-x-0 flex justify-center">
          <div className="font-display text-5xl font-extrabold italic tracking-[0.14em] text-amber-400 hud-stroke">
            {hud.lapFlashText}
          </div>
        </div>
      )}

      {hud.wrongWay && hud.countdownValue < 0 && (
        <div className="absolute top-28 inset-x-0 flex justify-center">
          <div className="px-5 py-1.5 bg-red-600/90 text-white font-display text-2xl font-extrabold italic tracking-[0.16em]">
            WRONG WAY · PRESS R
          </div>
        </div>
      )}

      {/* Stunt / Ramp Launch / Perfect Landing / Boost Pad Popup */}
      {hud.stuntFlashText && hud.countdownValue < 0 && !hud.wrongWay && (
        <div className="absolute top-24 inset-x-0 flex flex-col items-center">
          <div
            className={`font-display text-4xl md:text-5xl font-extrabold italic tracking-[0.12em] hud-stroke ${
              hud.stuntFlashColor === 'cyan'
                ? 'text-cyan-300'
                : hud.stuntFlashColor === 'emerald'
                  ? 'text-emerald-300'
                  : 'text-amber-400'
            }`}
          >
            {hud.stuntFlashText}
          </div>
          {hud.stuntFlashSub && (
            <div className="mt-0.5 px-3 py-0.5 bg-[#080c13]/85 border border-white/15 font-mono-tech text-[11px] font-bold tracking-[0.18em] text-white">
              {hud.stuntFlashSub}
            </div>
          )}
        </div>
      )}

      {/* Subtle status cue when airborne, drifting, or off-track */}
      {(hud.isAirborne || hud.isDrifting || hud.offTrack || hud.rampsCleared > 0) &&
        hud.countdownValue < 0 && (
          <div className="absolute bottom-28 right-6 text-right flex flex-col items-end gap-0.5">
            {hud.isAirborne && (
              <div className="font-display text-2xl font-extrabold italic tracking-[0.12em] text-amber-300 hud-stroke tabular-nums">
                AIR {hud.airTime.toFixed(1)}S
              </div>
            )}
            {hud.isDrifting && (
              <div className="font-display text-2xl font-extrabold italic tracking-[0.12em] text-cyan-300 hud-stroke">
                DRIFT +{hud.driftScore}
              </div>
            )}
            {hud.rampsCleared > 0 && !hud.isAirborne && (
              <div className="font-mono-tech text-[10px] font-bold tracking-[0.18em] text-amber-300 hud-text-shadow tabular-nums">
                JUMPS {hud.rampsCleared} · {hud.stuntScore} PTS
              </div>
            )}
            {hud.offTrack && (
              <div className="font-mono-tech text-[11px] font-bold tracking-[0.2em] text-orange-400 hud-text-shadow">
                OFF TRACK
              </div>
            )}
          </div>
        )}

      {/* BOTTOM-RIGHT CLUSTER: Speedometer, Gear, Tachometer Arc & Nitro Bar */}
      <div className="absolute bottom-4 right-4 md:bottom-5 md:right-5 bg-[#080c13]/84 border border-white/15 px-4 py-3 flex items-center gap-3.5">
        <svg viewBox="0 0 110 86" className="w-24 h-20" aria-hidden="true">
          <path
            d="M 14 74 A 44 44 0 1 1 96 74"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="8"
            strokeLinecap="butt"
          />
          <path
            d="M 14 74 A 44 44 0 1 1 96 74"
            fill="none"
            stroke={hud.rpm > 7200 ? '#ef4444' : hud.isNitroActive ? '#00e5ff' : '#f59e0b'}
            strokeWidth="8"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
          />
          <text
            x="55"
            y="54"
            textAnchor="middle"
            fill="#f8fafc"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="800"
            fontStyle="italic"
            fontSize="38"
          >
            {hud.gear === -1 ? 'R' : hud.gear}
          </text>
          <text
            x="55"
            y="72"
            textAnchor="middle"
            fill="#94a3b8"
            fontFamily="JetBrains Mono, monospace"
            fontSize="9"
            letterSpacing="1.5"
          >
            GEAR
          </text>
        </svg>

        <div className="min-w-[104px] text-right">
          <div className="font-display text-5xl font-extrabold italic leading-none text-white tabular-nums">
            {hud.speedKmh}
          </div>
          <div className="text-[10px] font-mono-tech tracking-[0.2em] text-zinc-400">
            KM/H
          </div>

          <div className="mt-2">
            <div className="flex justify-between text-[9px] font-mono-tech tracking-[0.16em] mb-0.5">
              <span className={hud.isNitroActive ? 'text-cyan-300' : 'text-zinc-400'}>N2O</span>
              <span className="text-white tabular-nums">{hud.nitroPct}%</span>
            </div>
            <div className="h-1.5 w-full bg-white/12 overflow-hidden">
              <div
                className="h-full"
                style={{
                  width: `${hud.nitroPct}%`,
                  backgroundColor: hud.isNitroActive ? '#00e5ff' : '#38bdf8',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Subtle cinematic high-speed vignette + arcade radial nitro speed lines */}
      {(hud.isNitroActive || hud.speedKmh > 195) && (
        <svg
          className="fixed inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{ opacity: hud.isNitroActive ? 0.52 : Math.min(0.32, (hud.speedKmh - 195) / 140) }}
        >
          {Array.from({ length: 24 }).map((_, i) => {
            const ang = (i / 24) * Math.PI * 2 + 0.08;
            const r1 = hud.isNitroActive ? 38 : 43;
            const r2 = 66;
            const x1 = 50 + Math.cos(ang) * r1;
            const y1 = 50 + Math.sin(ang) * r1;
            const x2 = 50 + Math.cos(ang) * r2;
            const y2 = 50 + Math.sin(ang) * r2;
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={hud.isNitroActive ? '#38bdf8' : '#ffffff'}
                strokeWidth={i % 3 === 0 ? 0.35 : 0.18}
              />
            );
          })}
        </svg>
      )}

      {/* Sleek Combo Multiplier Badge & Ring Counter */}
      {(hud.comboCount >= 2 || hud.ringsCollected > 0) && hud.countdownValue < 0 && (
        <div className="absolute top-20 right-4 md:right-5 bg-[#080c13]/86 border border-amber-400/55 px-3 py-1.5 text-right">
          <div className="flex items-baseline justify-end gap-2">
            {hud.ringsCollected > 0 && (
              <span className="text-[10px] font-mono-tech text-cyan-300 tracking-[0.14em]">
                ◎ {hud.ringsCollected}
              </span>
            )}
            <span className="font-display text-2xl font-extrabold italic leading-none text-amber-400 tabular-nums">
              x{hud.comboCount}
            </span>
          </div>
          {hud.comboPct > 0 && (
            <div className="mt-1 h-1 w-20 bg-white/15 overflow-hidden">
              <div
                className="h-full bg-amber-400"
                style={{ width: `${hud.comboPct}%` }}
              />
            </div>
          )}
        </div>
      )}

      {((hud.cameraMode === 'bumper' && hud.speedKmh > 130) || hud.speedKmh > 185) && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              hud.cameraMode === 'bumper'
                ? 'radial-gradient(ellipse at center, rgba(0,0,0,0) 60%, rgba(0,0,0,0.36) 100%)'
                : 'radial-gradient(ellipse at center, rgba(0,0,0,0) 66%, rgba(0,0,0,0.24) 100%)',
          }}
        />
      )}

      {/* BOTTOM-LEFT CAMERA ANGLE SELECTOR STRIP (desktop) */}
      <div className="hidden sm:flex absolute bottom-4 left-4 md:bottom-5 md:left-5 bg-[#080c13]/82 border border-white/15 p-1 gap-1 pointer-events-auto">
        {CAMERA_PRESETS.map((cam, idx) => {
          const active = hud.cameraMode === cam.id;
          return (
            <button
              key={cam.id}
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectCamera(cam.id);
              }}
              aria-label={`Switch camera to ${cam.label}`}
              className={`px-2.5 py-1.5 text-[10px] font-mono-tech font-bold tracking-[0.12em] uppercase cursor-pointer transition-colors ${
                active
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <span className="opacity-65 mr-1">{idx + 1}</span>
              {cam.short}
            </button>
          );
        })}
      </div>

      {/* MOBILE TOUCH CONTROLS (visible only on small screens) */}
      <div className="sm:hidden absolute bottom-4 left-4 flex gap-2 pointer-events-auto">
        <button
          type="button"
          onTouchStart={() => onTouchInput({ steer: -1 })}
          onTouchEnd={() => onTouchInput({ steer: 0 })}
          onMouseDown={() => onTouchInput({ steer: -1 })}
          onMouseUp={() => onTouchInput({ steer: 0 })}
          aria-label="Steer left"
          className="w-12 h-12 bg-[#080c13]/85 border border-white/25 text-white font-bold text-lg"
        >
          ◀
        </button>
        <button
          type="button"
          onTouchStart={() => onTouchInput({ steer: 1 })}
          onTouchEnd={() => onTouchInput({ steer: 0 })}
          onMouseDown={() => onTouchInput({ steer: 1 })}
          onMouseUp={() => onTouchInput({ steer: 0 })}
          aria-label="Steer right"
          className="w-12 h-12 bg-[#080c13]/85 border border-white/25 text-white font-bold text-lg"
        >
          ▶
        </button>
        <button
          type="button"
          onTouchStart={() => onTouchInput({ throttle: 1 })}
          onTouchEnd={() => onTouchInput({ throttle: 0 })}
          onMouseDown={() => onTouchInput({ throttle: 1 })}
          onMouseUp={() => onTouchInput({ throttle: 0 })}
          aria-label="Accelerate"
          className="w-14 h-12 bg-amber-500/90 text-zinc-950 font-mono-tech text-xs font-bold"
        >
          GAS
        </button>
      </div>
    </div>
  );
};
