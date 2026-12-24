import type {
  CameraMode,
  CarCustomization,
  CarUpgrades,
  ComputedCarStats,
  MusicStationId,
  PlayerProfile,
  TrackId,
  UpgradeKey,
} from './types';
import { TRACK_CONTROL_POINTS, TRACK_META, TRACK_ORDER } from './tracks';

export { TRACK_CONTROL_POINTS, TRACK_META, TRACK_ORDER };

export const MUSIC_STATIONS: { id: MusicStationId; label: string; bpm: number; genre: string }[] = [
  { id: 'synthwave', label: 'APEX DRIVE', bpm: 128, genre: 'SYNTHWAVE' },
  { id: 'eurobeat', label: 'NEON DRIFT', bpm: 138, genre: 'EUROBEAT' },
  { id: 'horizon', label: 'SUNSET GT', bpm: 112, genre: 'CHILL HOUSE' },
];

export const STORAGE_KEY = 'apex_velo_profile_v1';

export const MAX_UPGRADE_LEVEL = 5;

export interface UpgradeMeta {
  key: UpgradeKey;
  label: string;
  unit: string;
  costs: number[];
  summary: string;
}

export const UPGRADE_CATALOG: UpgradeMeta[] = [
  {
    key: 'engine',
    label: 'Engine Block',
    unit: 'HP',
    costs: [0, 450, 850, 1400, 2200, 3200],
    summary: 'Higher top speed & upper-gear pull',
  },
  {
    key: 'turbo',
    label: 'Twin Turbo',
    unit: 'PSI',
    costs: [0, 400, 800, 1350, 2100, 3000],
    summary: 'Harder launch & corner-exit acceleration',
  },
  {
    key: 'tires',
    label: 'Slick Tires',
    unit: 'GRIP',
    costs: [0, 380, 720, 1250, 1950, 2800],
    summary: 'Higher lateral grip & cleaner apexes',
  },
  {
    key: 'brakes',
    label: 'Carbon Brakes',
    unit: 'BAR',
    costs: [0, 320, 620, 1050, 1650, 2400],
    summary: 'Shorter stopping distance into hairpins',
  },
  {
    key: 'suspension',
    label: 'Coilovers',
    unit: 'STIFF',
    costs: [0, 350, 680, 1150, 1800, 2600],
    summary: 'Sharper turn-in & reduced body roll',
  },
  {
    key: 'nitro',
    label: 'N2O System',
    unit: 'FLOW',
    costs: [0, 420, 780, 1300, 2000, 2900],
    summary: 'Bigger tank, stronger thrust & faster regen',
  },
];

export interface PaintFinish {
  id: string;
  name: string;
  hex: string;
  metalness: number;
  roughness: number;
}

export const PAINT_FINISHES: PaintFinish[] = [
  { id: 'corsa-red', name: 'Corsa Red', hex: '#d92626', metalness: 0.55, roughness: 0.22 },
  { id: 'papaya', name: 'Solar Papaya', hex: '#f26b1d', metalness: 0.45, roughness: 0.24 },
  { id: 'cobalt', name: 'Apex Cobalt', hex: '#1d56d8', metalness: 0.72, roughness: 0.18 },
  { id: 'emerald', name: 'British Green', hex: '#0d6e4c', metalness: 0.65, roughness: 0.2 },
  { id: 'amber', name: 'Modena Gold', hex: '#e5a910', metalness: 0.6, roughness: 0.2 },
  { id: 'pearl', name: 'Arctic Pearl', hex: '#e6eaef', metalness: 0.28, roughness: 0.18 },
  { id: 'obsidian', name: 'Stealth Carbon', hex: '#1f252e', metalness: 0.5, roughness: 0.34 },
  { id: 'violet', name: 'Kyoto Violet', hex: '#6f28d4', metalness: 0.78, roughness: 0.18 },
];

export const ACCENT_COLORS = ['#f5f7fa', '#f97316', '#38bdf8', '#facc15', '#ef4444', '#22c55e', '#111827'];
export const RIM_COLORS = ['#d8dde6', '#1e242c', '#c9a152', '#dc2626', '#38bdf8'];
export const UNDERGLOW_OPTIONS: { name: string; hex: string | null }[] = [
  { name: 'Off', hex: null },
  { name: 'Cyan', hex: '#00e5ff' },
  { name: 'Amber', hex: '#ff9d00' },
  { name: 'Magenta', hex: '#ff2b9d' },
  { name: 'Lime', hex: '#4dff3d' },
  { name: 'Ice', hex: '#c8ecff' },
];

export const CAMERA_PRESETS: { id: CameraMode; label: string; short: string }[] = [
  { id: 'chase', label: 'Dynamic Chase', short: 'CHASE' },
  { id: 'close', label: 'Close Chase', short: 'CLOSE' },
  { id: 'hood', label: 'Bonnet / Hood', short: 'HOOD' },
  { id: 'cockpit', label: 'Cockpit Driver', short: 'COCKPIT' },
  { id: 'bumper', label: 'Ground Bumper', short: 'BUMPER' },
  { id: 'drone', label: 'Aerial Drone', short: 'DRONE' },
];

// Tracks (20 global circuits across 6 biomes) are defined and re-exported from ./tracks.ts

export const AI_RIVALS: {
  id: string;
  name: string;
  paintHex: string;
  accentHex: string;
  wingStyle: 'lip' | 'gt' | 'timeAttack';
  rimStyle: 'turbine' | 'mesh' | 'fiveSpoke';
  skill: number; // 0.85..1.02
  laneBias: number; // -2.5..2.5
  underglowHex: string | null;
}[] = [
  {
    id: 'ai-1',
    name: 'K. TANAKA',
    paintHex: '#1d56d8',
    accentHex: '#38bdf8',
    wingStyle: 'gt',
    rimStyle: 'fiveSpoke',
    skill: 0.99,
    laneBias: -2.0,
    underglowHex: '#00e5ff',
  },
  {
    id: 'ai-2',
    name: 'M. ROSSI',
    paintHex: '#e5a910',
    accentHex: '#111827',
    wingStyle: 'timeAttack',
    rimStyle: 'mesh',
    skill: 0.95,
    laneBias: 2.0,
    underglowHex: null,
  },
  {
    id: 'ai-3',
    name: 'L. VANCE',
    paintHex: '#e6eaef',
    accentHex: '#ef4444',
    wingStyle: 'gt',
    rimStyle: 'turbine',
    skill: 0.91,
    laneBias: -3.1,
    underglowHex: null,
  },
  {
    id: 'ai-4',
    name: 'S. KOVACS',
    paintHex: '#0d6e4c',
    accentHex: '#facc15',
    wingStyle: 'lip',
    rimStyle: 'mesh',
    skill: 0.88,
    laneBias: 3.1,
    underglowHex: '#4dff3d',
  },
];

export const DEFAULT_UPGRADES: CarUpgrades = {
  engine: 1,
  turbo: 1,
  tires: 1,
  brakes: 1,
  suspension: 1,
  nitro: 1,
};

export const DEFAULT_CUSTOMIZATION: CarCustomization = {
  name: 'APEX GT-R',
  paintHex: '#d92626',
  paintMetalness: 0.55,
  paintRoughness: 0.22,
  accentHex: '#f5f7fa',
  rimStyle: 'fiveSpoke',
  rimHex: '#d8dde6',
  wingStyle: 'gt',
  underglowHex: null,
  liveryStripe: true,
};

export const DEFAULT_PROFILE: PlayerProfile = {
  credits: 1200,
  driverName: 'DRIVER 01',
  upgrades: { ...DEFAULT_UPGRADES },
  customization: { ...DEFAULT_CUSTOMIZATION },
  bestTimes: {},
  bestLaps: {},
  wins: 0,
  racesCompleted: 0,
  selectedTrack: 'solara',
  cameraMode: 'chase',
  muted: false,
  musicEnabled: true,
  musicStation: 'synthwave',
};

export function computeCarStats(upgrades: CarUpgrades): ComputedCarStats {
  const e = upgrades.engine - 1;
  const t = upgrades.turbo - 1;
  const g = upgrades.tires - 1;
  const b = upgrades.brakes - 1;
  const s = upgrades.suspension - 1;
  const n = upgrades.nitro - 1;

  // Top speed: ~66 m/s (238 km/h) up to ~90 m/s (324 km/h)
  const topSpeedMs = 66 + e * 5.8 + t * 0.8;
  const acceleration = 22.5 + t * 3.1 + e * 0.9;
  const grip = 1.0 + g * 0.14;
  const brakePower = 36 + b * 5.2;
  const handling = 1.0 + s * 0.12;
  const nitroCapacity = 100 + n * 25;
  const nitroPower = 18 + n * 2.8;
  const nitroRegen = 6.5 + n * 1.4;

  const ratingSpeed = Math.round(52 + e * 10 + t * 1.5);
  const ratingAccel = Math.round(50 + t * 10 + e * 1.8);
  const ratingGrip = Math.round(52 + g * 10.5);
  const ratingBrake = Math.round(52 + b * 10.5);
  const ratingHandling = Math.round(52 + s * 10.5);
  const ratingNitro = Math.round(48 + n * 11.5);
  const overall = Math.round(
    (ratingSpeed + ratingAccel + ratingGrip + ratingBrake + ratingHandling + ratingNitro) / 6,
  );

  return {
    topSpeedMs,
    topSpeedKmh: Math.round(topSpeedMs * 3.6),
    acceleration,
    grip,
    brakePower,
    handling,
    nitroCapacity,
    nitroPower,
    nitroRegen,
    ratingSpeed: Math.min(100, ratingSpeed),
    ratingAccel: Math.min(100, ratingAccel),
    ratingGrip: Math.min(100, ratingGrip),
    ratingBrake: Math.min(100, ratingBrake),
    ratingHandling: Math.min(100, ratingHandling),
    ratingNitro: Math.min(100, ratingNitro),
    overall: Math.min(100, overall),
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_PROFILE);
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      upgrades: { ...DEFAULT_UPGRADES, ...(parsed.upgrades ?? {}) },
      customization: { ...DEFAULT_CUSTOMIZATION, ...(parsed.customization ?? {}) },
      bestTimes: { ...(parsed.bestTimes ?? {}) },
      bestLaps: { ...(parsed.bestLaps ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULT_PROFILE);
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export function calculateRaceReward(
  trackId: TrackId,
  position: number,
  isNewBest: boolean,
): number {
  const base = TRACK_META[trackId].rewardBase;
  const posMult = position === 1 ? 1.0 : position === 2 ? 0.72 : position === 3 ? 0.52 : position === 4 ? 0.36 : 0.25;
  const bonus = isNewBest ? 250 : 0;
  return Math.round(base * posMult + bonus);
}

export function formatRaceTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.---';
  const totalMs = Math.round(seconds * 1000);
  const mins = Math.floor(totalMs / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${mins}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}
