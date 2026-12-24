import React, { useState } from 'react';
import { ArrowLeft, Check, Wrench, Palette } from 'lucide-react';
import {
  ACCENT_COLORS,
  MAX_UPGRADE_LEVEL,
  PAINT_FINISHES,
  RIM_COLORS,
  UNDERGLOW_OPTIONS,
  UPGRADE_CATALOG,
  computeCarStats,
} from '../game/config';
import type {
  CarCustomization,
  PlayerProfile,
  RimStyle,
  UpgradeKey,
  WingStyle,
} from '../game/types';

interface GarageModalProps {
  profile: PlayerProfile;
  onUpgrade: (key: UpgradeKey) => void;
  onCustomize: (partial: Partial<CarCustomization>) => void;
  onBack: () => void;
  onRaceNow: () => void;
}

export const GarageModal: React.FC<GarageModalProps> = ({
  profile,
  onUpgrade,
  onCustomize,
  onBack,
  onRaceNow,
}) => {
  const [tab, setTab] = useState<'performance' | 'style'>('performance');
  const stats = computeCarStats(profile.upgrades);
  const c = profile.customization;

  const statRows = [
    { label: 'TOP SPEED', value: stats.ratingSpeed, raw: `${stats.topSpeedKmh} KM/H` },
    { label: 'ACCEL', value: stats.ratingAccel, raw: `${stats.acceleration.toFixed(1)}` },
    { label: 'TIRE GRIP', value: stats.ratingGrip, raw: `${Math.round(stats.grip * 100)}%` },
    { label: 'BRAKING', value: stats.ratingBrake, raw: `${Math.round(stats.brakePower)}` },
    { label: 'HANDLING', value: stats.ratingHandling, raw: `${Math.round(stats.handling * 100)}%` },
    { label: 'NITRO', value: stats.ratingNitro, raw: `${stats.nitroCapacity}` },
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between p-5 md:p-8 pointer-events-none"
      data-testid="garage-screen"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between pointer-events-auto">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 px-4 py-2 bg-[#0b1018]/92 border border-white/15 hover:border-white/50 text-white text-xs font-mono-tech tracking-[0.14em] uppercase cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            BACK
          </button>
          <div>
            <h2 className="font-display text-3xl font-extrabold italic tracking-wide text-white leading-none hud-text-shadow">
              TUNING BAY
            </h2>
            <p className="text-[11px] font-mono-tech tracking-[0.18em] text-zinc-300 hud-text-shadow">
              {c.name} · RATING {stats.overall}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-[#0b1018]/92 border border-amber-400/40 px-4 py-2 text-right">
            <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400">
              CREDITS
            </div>
            <div className="text-base font-bold text-amber-400 tabular-nums">
              {profile.credits.toLocaleString()} CR
            </div>
          </div>
          <button
            type="button"
            onClick={onRaceNow}
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-lg font-extrabold italic tracking-[0.1em] uppercase cursor-pointer"
          >
            TEST ON TRACK
          </button>
        </div>
      </div>

      {/* Left slim live stats column */}
      <div className="hidden lg:block w-60 bg-[#0b1018]/88 border border-white/15 p-4 pointer-events-auto my-auto">
        <div className="text-[10px] font-mono-tech tracking-[0.2em] text-zinc-400 mb-3">
          TELEMETRY SPECS
        </div>
        <div className="space-y-2.5">
          {statRows.map((row) => (
            <div key={row.label}>
              <div className="flex justify-between text-[11px] font-mono-tech mb-1">
                <span className="text-zinc-300">{row.label}</span>
                <span className="text-white tabular-nums">{row.raw}</span>
              </div>
              <div className="h-1.5 bg-white/10">
                <div
                  className="h-full bg-amber-400 transition-all duration-200"
                  style={{ width: `${row.value}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Consolidated Control Dock (leaves center 3D car clear) */}
      <div className="pointer-events-auto w-full max-w-5xl mx-auto bg-[#0b1018]/94 border border-white/15">
        {/* Tab Strip */}
        <div className="flex border-b border-white/10">
          <button
            type="button"
            onClick={() => setTab('performance')}
            className={`flex items-center gap-2 px-5 py-2.5 text-xs font-mono-tech tracking-[0.16em] uppercase cursor-pointer border-b-2 transition-colors ${
              tab === 'performance'
                ? 'border-amber-400 text-white bg-white/5'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            Performance Upgrades
          </button>
          <button
            type="button"
            onClick={() => setTab('style')}
            className={`flex items-center gap-2 px-5 py-2.5 text-xs font-mono-tech tracking-[0.16em] uppercase cursor-pointer border-b-2 transition-colors ${
              tab === 'style'
                ? 'border-amber-400 text-white bg-white/5'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            Paint & Aero Style
          </button>
        </div>

        {tab === 'performance' ? (
          <div className="p-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {UPGRADE_CATALOG.map((u) => {
              const lvl = profile.upgrades[u.key];
              const isMax = lvl >= MAX_UPGRADE_LEVEL;
              const cost = isMax ? 0 : u.costs[lvl];
              const canAfford = !isMax && profile.credits >= cost;

              return (
                <div
                  key={u.key}
                  className="bg-white/[0.03] border border-white/10 p-3 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-white tracking-wide uppercase">
                        {u.label}
                      </span>
                      <span className="text-[10px] font-mono-tech text-amber-400">
                        L{lvl}/{MAX_UPGRADE_LEVEL}
                      </span>
                    </div>
                    <div className="mt-2 flex gap-1">
                      {Array.from({ length: MAX_UPGRADE_LEVEL }).map((_, idx) => (
                        <div
                          key={idx}
                          className={`h-1.5 flex-1 ${
                            idx < lvl ? 'bg-amber-400' : 'bg-white/12'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="mt-2 text-[10px] text-zinc-400 leading-snug">{u.summary}</p>
                  </div>

                  <button
                    type="button"
                    disabled={isMax || !canAfford}
                    onClick={() => onUpgrade(u.key)}
                    className={`w-full py-1.5 text-[11px] font-mono-tech font-bold tracking-[0.12em] uppercase transition-colors ${
                      isMax
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                        : canAfford
                          ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer'
                          : 'bg-white/8 text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    {isMax ? 'MAXED' : `${cost} CR`}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* Paint */}
            <div>
              <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-2">
                BODY PAINT
              </div>
              <div className="flex flex-wrap gap-2">
                {PAINT_FINISHES.map((p) => {
                  const active = c.paintHex.toLowerCase() === p.hex.toLowerCase();
                  return (
                    <button
                      key={p.id}
                      type="button"
                      title={p.name}
                      aria-label={`Paint ${p.name}`}
                      onClick={() =>
                        onCustomize({
                          paintHex: p.hex,
                          paintMetalness: p.metalness,
                          paintRoughness: p.roughness,
                        })
                      }
                      className={`w-8 h-8 border-2 flex items-center justify-center cursor-pointer ${
                        active ? 'border-white scale-110' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: p.hex }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <label className="text-[10px] font-mono-tech text-zinc-300 flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={c.liveryStripe}
                    onChange={(e) => onCustomize({ liveryStripe: e.target.checked })}
                    className="accent-amber-400"
                  />
                  RACING STRIPE
                </label>
              </div>
            </div>

            {/* Accent & Rim Color */}
            <div>
              <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-2">
                ACCENT / STRIPE
              </div>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {ACCENT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Accent ${hex}`}
                    onClick={() => onCustomize({ accentHex: hex })}
                    className={`w-6 h-6 border-2 cursor-pointer ${
                      c.accentHex === hex ? 'border-amber-400' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-2">
                RIM FINISH
              </div>
              <div className="flex flex-wrap gap-1.5">
                {RIM_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Rim color ${hex}`}
                    onClick={() => onCustomize({ rimHex: hex })}
                    className={`w-6 h-6 border-2 cursor-pointer ${
                      c.rimHex === hex ? 'border-amber-400' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {/* Aero Wing & Rim Style */}
            <div>
              <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-2">
                REAR AERO WING
              </div>
              <div className="grid grid-cols-3 gap-1.5 mb-3">
                {([
                  ['lip', 'LIP'],
                  ['gt', 'GT'],
                  ['timeAttack', 'PRO'],
                ] as [WingStyle, string][]).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onCustomize({ wingStyle: id })}
                    className={`py-1.5 text-[11px] font-mono-tech font-bold border cursor-pointer ${
                      c.wingStyle === id
                        ? 'bg-amber-500 border-amber-400 text-zinc-950'
                        : 'bg-white/5 border-white/15 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-2">
                WHEEL SPOKES
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  ['fiveSpoke', '5-SPK'],
                  ['mesh', 'MESH'],
                  ['turbine', 'TURB'],
                ] as [RimStyle, string][]).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onCustomize({ rimStyle: id })}
                    className={`py-1.5 text-[11px] font-mono-tech font-bold border cursor-pointer ${
                      c.rimStyle === id
                        ? 'bg-amber-500 border-amber-400 text-zinc-950'
                        : 'bg-white/5 border-white/15 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Underglow */}
            <div>
              <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-2">
                CHASSIS UNDERGLOW
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {UNDERGLOW_OPTIONS.map((opt) => {
                  const active = c.underglowHex === opt.hex;
                  return (
                    <button
                      key={opt.name}
                      type="button"
                      onClick={() => onCustomize({ underglowHex: opt.hex })}
                      className={`py-1.5 px-2 text-[11px] font-mono-tech font-bold border cursor-pointer flex items-center justify-center gap-1.5 ${
                        active
                          ? 'border-white bg-white/15 text-white'
                          : 'border-white/15 bg-white/5 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {opt.hex && (
                        <span
                          className="w-2.5 h-2.5 inline-block rounded-full"
                          style={{ backgroundColor: opt.hex }}
                        />
                      )}
                      {opt.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
