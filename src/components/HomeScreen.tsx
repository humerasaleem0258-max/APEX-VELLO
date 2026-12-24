import React, { useEffect, useRef } from 'react';
import {
  Flag,
  Map as MapIcon,
  Users,
  Wrench,
  Volume2,
  VolumeX,
  Trophy,
  Music,
  SkipForward,
  ChevronRight,
} from 'lucide-react';
import { MUSIC_STATIONS, TRACK_META, TRACK_ORDER, computeCarStats, formatRaceTime } from '../game/config';
import type { PlayerProfile, TrackId } from '../game/types';

interface HomeScreenProps {
  profile: PlayerProfile;
  minimapPath: string;
  onStartRace: () => void;
  onOpenGarage: () => void;
  onOpenTracks: () => void;
  onOpenMultiplayer: () => void;
  onSelectTrack: (trackId: TrackId) => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onCycleMusicStation: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  profile,
  minimapPath,
  onStartRace,
  onOpenGarage,
  onOpenTracks,
  onOpenMultiplayer,
  onSelectTrack,
  onToggleMute,
  onToggleMusic,
  onCycleMusicStation,
}) => {
  const track = TRACK_META[profile.selectedTrack];
  const trackIndex = TRACK_ORDER.indexOf(profile.selectedTrack);
  const stats = computeCarStats(profile.upgrades);
  const station =
    MUSIC_STATIONS.find((s) => s.id === profile.musicStation) ?? MUSIC_STATIONS[0];
  const bestTime = profile.bestTimes[profile.selectedTrack];
  const stripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = stripRef.current?.querySelector(`[data-track-chip="${profile.selectedTrack}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [profile.selectedTrack]);

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-5 md:p-8 lg:p-10 pointer-events-none select-none"
      data-testid="home-screen"
    >
      {/* Seamless wide left-edge readability scrim preserving live 3D showcase car on the right */}
      <div
        className="pointer-events-none fixed inset-y-0 left-0 w-full md:w-[72%] -z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(5,8,14,0.88) 0%, rgba(5,8,14,0.62) 32%, rgba(5,8,14,0.24) 64%, rgba(5,8,14,0) 100%)',
        }}
      />
      {/* Subtle bottom anchor gradient so the circuit strip reads cleanly over bright roads */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-44 -z-10"
        style={{
          background:
            'linear-gradient(0deg, rgba(5,8,14,0.86) 0%, rgba(5,8,14,0.42) 52%, rgba(5,8,14,0) 100%)',
        }}
      />

      {/* Top Row: Driver Telemetry & Music/Audio Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <div className="bg-[#080c13]/90 border border-white/15 px-3.5 py-2 flex items-center gap-3">
            <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <div className="text-[9px] font-mono-tech tracking-[0.2em] text-zinc-400 uppercase leading-tight">
                {profile.driverName}
              </div>
              <div className="text-sm font-bold text-white tabular-nums leading-tight">
                {profile.credits.toLocaleString()} CR
              </div>
            </div>
          </div>

          <div className="hidden sm:flex bg-[#080c13]/90 border border-white/15 px-3.5 py-2 flex-col">
            <span className="text-[9px] font-mono-tech tracking-[0.2em] text-zinc-400 uppercase leading-tight">
              {profile.customization.name}
            </span>
            <span className="text-sm font-bold text-white tabular-nums leading-tight">
              PI {stats.overall} · {stats.topSpeedKmh} KM/H
            </span>
          </div>

          <div className="hidden lg:flex bg-[#080c13]/90 border border-white/15 px-3.5 py-2 flex-col">
            <span className="text-[9px] font-mono-tech tracking-[0.2em] text-zinc-400 uppercase leading-tight">
              CAREER
            </span>
            <span className="text-sm font-bold text-white tabular-nums leading-tight">
              {profile.wins}W · {profile.racesCompleted} RACES
            </span>
          </div>
        </div>

        {/* Compact Radio / Music Player + SFX Mute */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMusic();
            }}
            aria-label={profile.musicEnabled ? 'Pause background music' : 'Play background music'}
            data-testid="music-toggle"
            className={`h-10 px-3 border flex items-center gap-2 text-left cursor-pointer transition-colors ${
              profile.musicEnabled && !profile.muted
                ? 'bg-[#080c13]/92 border-white/25 hover:border-white/55 text-white'
                : 'bg-[#080c13]/80 border-white/12 hover:border-white/35 text-zinc-400'
            }`}
          >
            <Music
              className="w-3.5 h-3.5 shrink-0"
              style={{
                color: profile.musicEnabled && !profile.muted ? track.accentColor : undefined,
              }}
            />
            <div className="leading-none">
              <div className="text-[9px] font-mono-tech tracking-[0.18em] text-zinc-400 uppercase">
                {profile.musicEnabled && !profile.muted ? `${station.genre} · ${station.bpm}` : 'MUSIC OFF'}
              </div>
              <div className="text-[11px] font-mono-tech font-bold tracking-[0.12em] mt-0.5">
                {station.label}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleMusicStation();
            }}
            aria-label="Next music station"
            title="Switch radio station"
            data-testid="music-next"
            className="w-10 h-10 bg-[#080c13]/92 border border-white/15 hover:border-white/50 flex items-center justify-center text-white cursor-pointer transition-colors"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={profile.muted ? 'Unmute audio' : 'Mute audio'}
            className="w-10 h-10 bg-[#080c13]/92 border border-white/15 hover:border-white/50 flex items-center justify-center text-white cursor-pointer transition-colors"
          >
            {profile.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Left Hero Lockup + Active Circuit Card + Primary CTAs */}
      <div className="max-w-[440px] pointer-events-auto my-auto py-4">
        <svg viewBox="0 0 430 86" className="w-72 sm:w-80 md:w-[380px] h-auto" aria-label="APEX VELO">
          <defs>
            <linearGradient id="apexSlash" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={track.accentColor} />
              <stop offset="100%" stopColor="#ffffff" />
            </linearGradient>
          </defs>
          <path d="M4 64 L26 10 L44 10 L22 64 Z" fill={track.accentColor} />
          <path d="M30 64 L52 10 L62 10 L40 64 Z" fill="#f8fafc" />
          <text
            x="72"
            y="52"
            fill="#f8fafc"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="800"
            fontStyle="italic"
            fontSize="58"
            letterSpacing="3"
          >
            APEX VELO
          </text>
          <rect x="72" y="60" width="248" height="3.5" fill="url(#apexSlash)" />
          <text
            x="72"
            y="80"
            fill="rgba(226,232,240,0.9)"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
            fontSize="11"
            letterSpacing="3.2"
          >
            GRAND TOURING 3D · {TRACK_ORDER.length} CIRCUITS
          </text>
        </svg>

        {/* Active Circuit Preview Card */}
        <button
          type="button"
          onClick={onOpenTracks}
          className="mt-5 w-full bg-[#080c13]/88 border border-white/15 hover:border-white/45 p-3.5 flex items-center gap-4 text-left cursor-pointer transition-colors group"
        >
          <div className="w-20 h-20 shrink-0 bg-black/35 border border-white/10 p-1.5 flex items-center justify-center">
            <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
              <path
                d={minimapPath}
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="7"
                strokeLinejoin="round"
              />
              <path
                d={minimapPath}
                fill="none"
                stroke={track.accentColor}
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[9px] font-mono-tech tracking-[0.2em] text-zinc-400 uppercase truncate">
                #{String(trackIndex + 1).padStart(2, '0')} / {TRACK_ORDER.length} ·{' '}
                {track.country ? `${track.country} · ` : ''}
                {track.biomeKey.toUpperCase()}
              </span>
              <span
                className="text-[9px] font-mono-tech font-bold px-1.5 py-0.5 text-zinc-950 shrink-0"
                style={{ backgroundColor: track.accentColor }}
              >
                {track.difficulty}
              </span>
            </div>

            <div className="mt-1 font-display text-2xl font-extrabold italic text-white leading-none truncate">
              {track.name}
            </div>
            <div className="mt-1 text-[11px] text-zinc-400 truncate">
              {track.timeOfDay}
              {track.wetSurface ? ' · WET SURFACE' : ''}
              {track.weather === 'snow' ? ' · SNOWFALL' : ''}
              {track.weather === 'rain' ? ' · RAIN' : ''}
              {track.weather === 'embers' ? ' · EMBERS' : ''}
            </div>

            <div className="mt-2 flex items-center gap-4 text-[10px] font-mono-tech text-zinc-300 tabular-nums">
              <span>{track.lengthMeters}M</span>
              <span>↑ {track.elevationGain}M</span>
              <span>{bestTime ? `PB ${formatRaceTime(bestTime)}` : 'NO PB'}</span>
            </div>
          </div>
        </button>

        {/* Primary Play CTA */}
        <button
          type="button"
          data-start="true"
          onClick={(e) => {
            e.currentTarget.blur();
            onStartRace();
          }}
          className="mt-3 w-full group flex items-center justify-between px-6 py-4 text-zinc-950 font-display text-2xl font-extrabold italic tracking-[0.12em] uppercase cursor-pointer transition-all hover:brightness-110 active:scale-[0.99]"
          style={{ backgroundColor: track.accentColor }}
        >
          <span className="flex items-center gap-3">
            <Flag className="w-5 h-5 fill-current" />
            PLAY RACE
          </span>
          <span className="font-mono-tech text-xs not-italic tracking-[0.18em] opacity-85 flex items-center gap-1 group-hover:translate-x-1 transition-transform">
            {track.laps} LAPS
            <ChevronRight className="w-4 h-4" />
          </span>
        </button>

        {/* Crisp 3-Button Secondary Row */}
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onOpenTracks}
            className="flex flex-col items-start gap-1 px-3.5 py-2.5 bg-[#080c13]/92 border border-white/15 hover:border-white/55 text-white cursor-pointer transition-colors"
          >
            <MapIcon className="w-4 h-4" style={{ color: track.accentColor }} />
            <span className="font-display text-base font-bold italic tracking-[0.06em] uppercase leading-none">
              {TRACK_ORDER.length} CIRCUITS
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="flex flex-col items-start gap-1 px-3.5 py-2.5 bg-[#080c13]/92 border border-white/15 hover:border-amber-400/75 text-white cursor-pointer transition-colors"
          >
            <Wrench className="w-4 h-4 text-amber-400" />
            <span className="font-display text-base font-bold italic tracking-[0.06em] uppercase leading-none">
              GARAGE
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenMultiplayer}
            className="flex flex-col items-start gap-1 px-3.5 py-2.5 bg-[#080c13]/92 border border-white/15 hover:border-cyan-400/75 text-white cursor-pointer transition-colors"
          >
            <Users className="w-4 h-4 text-cyan-400" />
            <span className="font-display text-base font-bold italic tracking-[0.06em] uppercase leading-none">
              MULTIPLAYER
            </span>
          </button>
        </div>
      </div>

      {/* Bottom Dock: Quick-Switch 20-Circuit Horizontal Strip + Controls Line */}
      <div className="flex flex-col gap-2">
        <div className="pointer-events-auto flex items-center gap-2">
          <div
            ref={stripRef}
            className="flex-1 flex items-center gap-1.5 overflow-x-auto pb-1 apex-scroll"
          >
            {TRACK_ORDER.map((id, idx) => {
              const m = TRACK_META[id];
              const active = id === profile.selectedTrack;
              return (
                <button
                  key={id}
                  type="button"
                  data-track-chip={id}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectTrack(id);
                  }}
                  className={`shrink-0 px-3 py-2 border text-left cursor-pointer transition-colors min-w-[126px] ${
                    active
                      ? 'bg-[#0f1724]/95 border-white text-white'
                      : 'bg-[#080c13]/82 border-white/12 text-zinc-300 hover:border-white/40 hover:text-white'
                  }`}
                  style={{
                    borderBottomWidth: active ? '2px' : '1px',
                    borderBottomColor: active ? m.accentColor : undefined,
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-[9px] font-mono-tech tracking-[0.16em] text-zinc-400">
                    <span>{String(idx + 1).padStart(2, '0')}</span>
                    <span className="uppercase">{m.biomeKey}</span>
                  </div>
                  <div className="mt-0.5 font-display text-sm font-bold italic tracking-wide truncate leading-tight">
                    {m.name}
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenTracks}
            className="shrink-0 h-[50px] px-3.5 bg-[#080c13]/92 border border-white/20 hover:border-white/60 text-white font-mono-tech text-[10px] font-bold tracking-[0.16em] uppercase cursor-pointer transition-colors"
          >
            ALL {TRACK_ORDER.length} →
          </button>
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono-tech tracking-[0.14em] text-zinc-300 hud-text-shadow">
          <div>
            WASD / ARROWS Drive · SPACE Drift · SHIFT Nitro · C / 1-6 Camera · R Reset · M Mute
          </div>
          <div className="hidden md:block text-zinc-400">
            8 STUNT RAMPS &amp; 6 TURBO PADS PER CIRCUIT
          </div>
        </div>
      </div>
    </div>
  );
};
