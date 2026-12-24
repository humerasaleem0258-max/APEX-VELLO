import React, { useMemo } from 'react';
import { TRACK_CONTROL_POINTS, TRACK_META } from '../game/config';
import { buildTrackSpline, computeTrackSvgPath } from '../game/trackMath';
import type { TrackId } from '../game/types';

interface LoadingScreenProps {
  trackId: TrackId;
  progress: number; // 0..100
  stageLabel: string;
  isFadingOut?: boolean;
}

const TIPS = [
  'Press C or keys 1-6 to switch between Chase, Cockpit, Bumper, Hood, Close, and Drone cameras.',
  'Hold Space into hairpins to kick the tail out and rapidly recharge your Nitro tank.',
  'Visit Garage / Upgrades to tune Engine, Twin Turbo, Slick Tires, Brakes, Coilovers, and N2O.',
];

const PIPELINE_STEPS = [
  { label: 'CIRCUIT', threshold: 20 },
  { label: 'TEXTURES', threshold: 45 },
  { label: 'CHASSIS', threshold: 70 },
  { label: 'PHYSICS', threshold: 88 },
  { label: 'GRID', threshold: 100 },
];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  trackId,
  progress,
  stageLabel,
  isFadingOut = false,
}) => {
  const meta = TRACK_META[trackId];
  const tip = useMemo(() => {
    const idx = trackId === 'solara' ? 0 : trackId === 'kurogane' ? 1 : 2;
    return TIPS[idx % TIPS.length];
  }, [trackId]);

  const svgPath = useMemo(() => {
    const spline = buildTrackSpline(TRACK_CONTROL_POINTS[trackId], meta.roadWidth, 160);
    return computeTrackSvgPath(spline, 180);
  }, [trackId, meta.roadWidth]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between p-8 md:p-14"
      style={{
        background: `radial-gradient(circle at 75% 35%, ${meta.accentColor}26 0%, #090c12 50%, #05070b 100%)`,
        opacity: isFadingOut ? 0 : 1,
        transform: isFadingOut ? 'scale(1.035)' : 'scale(1)',
        transition: 'opacity 480ms cubic-bezier(0.22, 1, 0.36, 1), transform 480ms cubic-bezier(0.22, 1, 0.36, 1)',
        pointerEvents: isFadingOut ? 'none' : 'auto',
      }}
      data-testid="loading-screen"
    >
      {/* Top Bar */}
      <div className="flex items-start justify-between">
        <div>
          <svg viewBox="0 0 260 44" className="h-9 w-auto" aria-label="APEX VELO">
            <path d="M6 34 L20 10 L32 10 L18 34 Z" fill={meta.accentColor} />
            <path d="M22 34 L36 10 L44 10 L30 34 Z" fill="#f4f6f9" />
            <text
              x="54"
              y="32"
              fill="#f4f6f9"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="800"
              fontStyle="italic"
              fontSize="32"
              letterSpacing="3"
            >
              APEX VELO
            </text>
          </svg>
          <p className="mt-2 font-mono-tech text-xs tracking-[0.22em] text-zinc-400">
            GRAND TOURING SERIES · {meta.timeOfDay}
          </p>
        </div>

        <div className="text-right font-mono-tech text-xs tracking-[0.18em] text-zinc-400">
          <div>{meta.lengthMeters}M CIRCUIT</div>
          <div className="mt-1 text-zinc-200">{meta.corners} CORNERS · {meta.elevationGain}M ELEV</div>
        </div>
      </div>

      {/* Center Track Schematic & Hero Info */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-10 max-w-5xl w-full mx-auto">
        <div className="max-w-lg">
          <div
            className="inline-block px-2.5 py-0.5 text-[11px] font-bold tracking-[0.24em] text-zinc-950 uppercase"
            style={{ backgroundColor: meta.accentColor }}
          >
            {meta.difficulty} CIRCUIT
          </div>
          <h1 className="mt-3 font-display text-6xl md:text-7xl font-extrabold italic tracking-wide text-white leading-none">
            {meta.name}
          </h1>
          <p className="mt-2 text-base text-zinc-300 tracking-wide">{meta.subtitle}</p>
          <p
            className="mt-6 text-sm text-zinc-400 leading-relaxed border-l-2 pl-4"
            style={{ borderColor: meta.accentColor }}
          >
            {tip}
          </p>
        </div>

        <div className="relative flex items-center justify-center w-56 h-56 md:w-64 md:h-64">
          <svg viewBox="0 0 180 180" className="w-full h-full overflow-visible" aria-hidden="true">
            <path
              d={svgPath}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="12"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={svgPath}
              fill="none"
              stroke={meta.accentColor}
              strokeWidth="5"
              strokeLinejoin="round"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray="100"
              strokeDashoffset={Math.max(0, 100 - progress)}
              style={{ transition: 'stroke-dashoffset 180ms cubic-bezier(0.22, 1, 0.36, 1)' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="font-display text-5xl font-extrabold italic text-white tabular-nums">
              {Math.round(progress)}%
            </span>
            <span className="font-mono-tech text-[10px] tracking-[0.22em] text-zinc-400 uppercase">
              {progress >= 100 ? 'LAUNCHING' : 'LOADING'}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Telemetry Progress Bar & Pipeline Milestones */}
      <div className="w-full max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-2">
          <span className="font-mono-tech text-xs tracking-[0.2em] text-zinc-200 uppercase">
            {stageLabel}
          </span>
          <span className="font-mono-tech text-xs text-zinc-400 tabular-nums">
            {Math.round(progress)}%
          </span>
        </div>

        <div className="h-2 w-full bg-white/10 overflow-hidden relative">
          <div
            className="h-full"
            style={{
              width: `${Math.min(100, Math.max(0, progress))}%`,
              backgroundColor: meta.accentColor,
              transition: 'width 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>

        <div className="mt-3 grid grid-cols-5 gap-2">
          {PIPELINE_STEPS.map((step) => {
            const done = progress >= step.threshold;
            return (
              <div key={step.label} className="flex items-center gap-2">
                <span
                  className="w-2 h-2 inline-block transition-colors duration-200"
                  style={{ backgroundColor: done ? meta.accentColor : 'rgba(255,255,255,0.16)' }}
                />
                <span
                  className={`font-mono-tech text-[10px] tracking-[0.18em] ${
                    done ? 'text-white' : 'text-zinc-500'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
