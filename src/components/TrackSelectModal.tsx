import React, { useMemo, useState } from 'react';
import { ArrowLeft, Flag, CloudRain, Snowflake, Flame } from 'lucide-react';
import {
  TRACK_CONTROL_POINTS,
  TRACK_META,
  TRACK_ORDER,
  formatRaceTime,
} from '../game/config';
import { buildTrackSpline, computeTrackSvgPath } from '../game/trackMath';
import type { PlayerProfile, TrackBiome, TrackId } from '../game/types';

interface TrackSelectModalProps {
  profile: PlayerProfile;
  onSelectTrack: (trackId: TrackId) => void;
  onRaceTrack: (trackId: TrackId) => void;
  onBack: () => void;
}

const BIOME_FILTERS: { id: 'all' | 'japan' | TrackBiome; label: string }[] = [
  { id: 'all', label: 'ALL' },
  { id: 'japan', label: 'JAPAN' },
  { id: 'coastal', label: 'COASTAL' },
  { id: 'night', label: 'NIGHT' },
  { id: 'desert', label: 'DESERT' },
  { id: 'alpine', label: 'ALPINE' },
  { id: 'forest', label: 'FOREST' },
  { id: 'volcanic', label: 'VOLCANIC' },
];

export const TrackSelectModal: React.FC<TrackSelectModalProps> = ({
  profile,
  onSelectTrack,
  onRaceTrack,
  onBack,
}) => {
  const [filter, setFilter] = useState<'all' | 'japan' | TrackBiome>('all');

  const trackPaths = useMemo(() => {
    const out: Partial<Record<TrackId, string>> = {};
    for (const id of TRACK_ORDER) {
      const spline = buildTrackSpline(TRACK_CONTROL_POINTS[id], TRACK_META[id].roadWidth, 120);
      out[id] = computeTrackSvgPath(spline, 110);
    }
    return out;
  }, []);

  const matchesFilter = (id: TrackId, f: 'all' | 'japan' | TrackBiome) => {
    if (f === 'all') return true;
    if (f === 'japan') return (TRACK_META[id].country ?? '').includes('JAPAN');
    return TRACK_META[id].biomeKey === f;
  };

  const visibleTracks = useMemo(
    () => TRACK_ORDER.filter((id) => matchesFilter(id, filter)),
    [filter],
  );

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col p-5 md:p-8 bg-[#05080e]/78 pointer-events-auto"
      data-testid="tracks-screen"
    >
      {/* Header & Biome Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/12">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 px-4 py-2 bg-[#0b1018] border border-white/20 hover:border-white/55 text-white text-xs font-mono-tech tracking-[0.14em] uppercase cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            BACK
          </button>
          <div>
            <h2 className="font-display text-3xl font-extrabold italic tracking-wide text-white leading-none">
              WORLD CIRCUITS
            </h2>
            <p className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mt-1">
              {TRACK_ORDER.length} PHOTOREAL LOCATIONS · 6 BIOMES · 8 RAMPS EACH
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {BIOME_FILTERS.map((b) => {
            const count = TRACK_ORDER.filter((id) => matchesFilter(id, b.id)).length;
            const active = filter === b.id;
            return (
              <button
                key={b.id}
                type="button"
                data-biome-filter={b.id}
                onClick={() => setFilter(b.id)}
                className={`px-3 py-1.5 text-[10px] font-mono-tech font-bold tracking-[0.14em] border uppercase cursor-pointer transition-colors ${
                  active
                    ? 'bg-white text-zinc-950 border-white'
                    : 'bg-[#0b1018] border-white/15 text-zinc-300 hover:border-white/45 hover:text-white'
                }`}
              >
                {b.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable 20-Circuit Responsive Grid */}
      <div className="flex-1 overflow-y-auto pt-4 pb-2 apex-scroll">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 max-w-[1600px] mx-auto">
          {visibleTracks.map((id) => {
            const idx = TRACK_ORDER.indexOf(id);
            const meta = TRACK_META[id];
            const selected = profile.selectedTrack === id;
            const best = profile.bestTimes[id];

            return (
              <div
                key={id}
                data-track-card={id}
                className={`bg-[#090e17]/95 border p-3.5 flex flex-col justify-between transition-colors ${
                  selected ? 'border-white' : 'border-white/14 hover:border-white/45'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="px-1.5 py-0.5 text-[9px] font-mono-tech font-bold tracking-[0.16em] text-zinc-950"
                        style={{ backgroundColor: meta.accentColor }}
                      >
                        {meta.difficulty}
                      </span>
                      <span className="text-[9px] font-mono-tech tracking-[0.14em] text-zinc-400">
                        #{String(idx + 1).padStart(2, '0')} · {meta.biomeKey.toUpperCase()}
                      </span>
                    </div>

                    <h3 className="mt-2 font-display text-xl font-extrabold italic text-white leading-none truncate">
                      {meta.name}
                    </h3>
                    <p className="mt-1 text-[11px] text-zinc-400 truncate">
                      {meta.country ? `${meta.country} · ` : ''}
                      {meta.timeOfDay}
                    </p>

                    {(meta.weather || meta.wetSurface) && (
                      <div className="mt-1.5 flex items-center gap-1 text-[9px] font-mono-tech tracking-[0.14em] text-cyan-300 uppercase">
                        {meta.weather === 'rain' && <CloudRain className="w-3 h-3" />}
                        {meta.weather === 'snow' && <Snowflake className="w-3 h-3" />}
                        {meta.weather === 'embers' && <Flame className="w-3 h-3 text-orange-400" />}
                        <span>
                          {meta.weather ?? (meta.wetSurface ? 'WET' : '')}
                          {meta.wetSurface && meta.weather ? ' · WET' : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  <svg viewBox="0 0 110 110" className="w-16 h-16 shrink-0" aria-hidden="true">
                    <path
                      d={trackPaths[id] ?? ''}
                      fill="none"
                      stroke="rgba(255,255,255,0.16)"
                      strokeWidth="6"
                      strokeLinejoin="round"
                    />
                    <path
                      d={trackPaths[id] ?? ''}
                      fill="none"
                      stroke={meta.accentColor}
                      strokeWidth="3"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 border-y border-white/10 py-2 text-[10px] font-mono-tech">
                  <div>
                    <div className="text-zinc-500 text-[8px]">LEN</div>
                    <div className="text-white tabular-nums">{meta.lengthMeters}M</div>
                  </div>
                  <div>
                    <div className="text-zinc-500 text-[8px]">ELEV</div>
                    <div className="text-white tabular-nums">{meta.elevationGain}M</div>
                  </div>
                  <div>
                    <div className="text-zinc-500 text-[8px]">BEST</div>
                    <div className="text-white tabular-nums">
                      {best ? formatRaceTime(best) : '--:--'}
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectTrack(id)}
                    className={`flex-1 py-1.5 text-[10px] font-mono-tech font-bold tracking-[0.14em] uppercase border cursor-pointer ${
                      selected
                        ? 'border-white/45 bg-white/12 text-white'
                        : 'border-white/15 text-zinc-300 hover:text-white hover:border-white/40'
                    }`}
                  >
                    {selected ? 'ACTIVE' : 'PREVIEW'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRaceTrack(id)}
                    className="flex items-center justify-center gap-1.5 flex-1 py-1.5 text-[10px] font-mono-tech font-bold tracking-[0.14em] uppercase text-zinc-950 cursor-pointer hover:brightness-110"
                    style={{ backgroundColor: meta.accentColor }}
                  >
                    <Flag className="w-3 h-3 fill-current" />
                    RACE
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
