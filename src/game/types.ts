export type TrackBiome = 'coastal' | 'night' | 'desert' | 'alpine' | 'forest' | 'volcanic';

export type TrackId =
  | 'solara'
  | 'kurogane'
  | 'redstone'
  | 'nordring'
  | 'ardenne'
  | 'obsidian'
  | 'monaco_bay'
  | 'shibuya_dock'
  | 'sahara_ridge'
  | 'valkyrie_pass'
  | 'kyoto_maple'
  | 'etna_loop'
  | 'amalfi_cliff'
  | 'metro_circuit'
  | 'mojave_speed'
  | 'matterhorn'
  | 'silver_pines'
  | 'cinder_bay'
  | 'canyon_apex'
  | 'aurora_ice'
  | 'shizuoka_fuji';

export type MusicStationId = 'synthwave' | 'eurobeat' | 'horizon';

export type CameraMode = 'chase' | 'close' | 'hood' | 'cockpit' | 'bumper' | 'drone';

export type GamePhase =
  | 'loading'
  | 'title'
  | 'garage'
  | 'tracks'
  | 'multiplayer'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'finished';

export type UpgradeKey =
  | 'engine'
  | 'turbo'
  | 'tires'
  | 'brakes'
  | 'suspension'
  | 'nitro';

export type CarUpgrades = Record<UpgradeKey, number>;

export type RimStyle = 'turbine' | 'mesh' | 'fiveSpoke';
export type WingStyle = 'lip' | 'gt' | 'timeAttack';

export interface CarCustomization {
  name: string;
  paintHex: string;
  paintMetalness: number;
  paintRoughness: number;
  accentHex: string;
  rimStyle: RimStyle;
  rimHex: string;
  wingStyle: WingStyle;
  underglowHex: string | null;
  liveryStripe: boolean;
}

export interface PlayerProfile {
  credits: number;
  driverName: string;
  upgrades: CarUpgrades;
  customization: CarCustomization;
  bestTimes: Partial<Record<TrackId, number>>;
  bestLaps: Partial<Record<TrackId, number>>;
  wins: number;
  racesCompleted: number;
  selectedTrack: TrackId;
  cameraMode: CameraMode;
  muted: boolean;
  musicEnabled: boolean;
  musicStation: MusicStationId;
}

export interface ComputedCarStats {
  topSpeedMs: number;
  topSpeedKmh: number;
  acceleration: number;
  grip: number;
  brakePower: number;
  handling: number;
  nitroCapacity: number;
  nitroPower: number;
  nitroRegen: number;
  // 0..100 display scores
  ratingSpeed: number;
  ratingAccel: number;
  ratingGrip: number;
  ratingBrake: number;
  ratingHandling: number;
  ratingNitro: number;
  overall: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackControlPoint {
  x: number;
  y: number;
  z: number;
  bank?: number; // radians tilt
  width?: number; // half-width override
}

export interface TrackSample {
  t: number; // normalized [0, 1)
  dist: number; // arc length in meters from start
  pos: Vec3;
  tangent: Vec3;
  right: Vec3;
  up: Vec3;
  width: number; // half-width of asphalt
  bank: number;
  curvature: number; // signed horizontal curvature
}

export interface TrackRamp {
  id: number;
  t: number;
  dist: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  tangentX: number;
  tangentZ: number;
  rightX: number;
  rightZ: number;
  lateralOffset: number;
  width: number;
  length: number;
  height: number;
  nx: number; // normalized minimap coords
  nz: number;
}

export interface TrackBoostPad {
  id: number;
  t: number;
  dist: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  tangentX: number;
  tangentZ: number;
  rightX: number;
  rightZ: number;
  lateralOffset: number;
  width: number;
  length: number;
  nx: number;
  nz: number;
}

export interface TrackMeta {
  id: TrackId;
  name: string;
  subtitle: string;
  biome: string;
  biomeKey: TrackBiome;
  difficulty: 'ROOKIE' | 'PRO' | 'APEX';
  laps: number;
  lengthMeters: number;
  elevationGain: number;
  corners: number;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  accentColor: string;
  timeOfDay: string;
  rewardBase: number;
  roadWidth: number;
  gripMultiplier: number;
  wetSurface?: boolean;
  weather?: 'clear' | 'rain' | 'snow' | 'embers' | 'dust';
  country?: string;
}

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. 1 (right)
  handbrake: boolean;
  nitro: boolean;
}

export interface CarPhysicsState {
  id: string;
  name: string;
  isPlayer: boolean;
  isRemote: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  speed: number; // signed forward speed (m/s)
  heading: number; // yaw angle in radians (0 = +Z)
  angularVel: number;
  steerAngle: number;
  wheelSpin: number;
  gear: number; // 1..6, or -1 reverse
  rpm: number; // 1000..8500
  nitro: number; // 0..maxNitro
  isNitroActive: boolean;
  isDrifting: boolean;
  slipAngle: number; // radians
  lateralSpeed: number;
  pitch: number; // body weight transfer pitch
  roll: number; // body weight transfer roll
  suspY: number; // vertical bounce offset
  roadTiltX: number;
  roadTiltZ: number;
  onTrack: boolean;
  onCurb: boolean;
  wrongWay: boolean;
  lastSampleIdx: number;
  trackDist: number; // distance along current lap (0..totalLen)
  lateralOffset: number; // signed distance from center
  lap: number; // 1-based current lap
  checkpointReached: number; // 0..3 quarter-track checkpoints
  totalProgress: number; // continuous monotonic progress (lap * len + dist)
  finished: boolean;
  finishTime: number;
  currentLapStart: number;
  bestLap: number;
  topSpeedReached: number;
  hitFlash: number;
  vy: number;
  groundY: number;
  airHeight: number;
  isAirborne: boolean;
  airTime: number;
  rampsCleared: number;
  stuntScore: number;
  boostPadCooldown: number;
  rampCooldown: number;
}

export interface RacerResult {
  id: string;
  name: string;
  color: string;
  position: number;
  finishTime: number;
  bestLap: number;
  topSpeedKmh: number;
  isPlayer: boolean;
  isRemote: boolean;
  finished: boolean;
  rampsCleared?: number;
  stuntScore?: number;
}

export interface MinimapCarDot {
  id: string;
  nx: number; // 0..1 normalized
  nz: number;
  color: string;
  isPlayer: boolean;
  isRemote: boolean;
}

export interface RaceHudSnapshot {
  speedKmh: number;
  gear: number;
  rpm: number;
  nitroPct: number;
  isNitroActive: boolean;
  isDrifting: boolean;
  onCurb: boolean;
  offTrack: boolean;
  wrongWay: boolean;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTime: number;
  bestLap: number;
  lastLap: number;
  lapFlashText: string | null;
  cameraMode: CameraMode;
  countdownValue: number; // 3,2,1,0 (GO), -1 hidden
  minimapDots: MinimapCarDot[];
  driftScore: number;
  stuntScore: number;
  rampsCleared: number;
  isAirborne: boolean;
  airTime: number;
  stuntFlashText: string | null;
  stuntFlashSub: string | null;
  stuntFlashColor: 'amber' | 'cyan' | 'emerald';
  comboCount: number;
  comboPct: number;
  ringsCollected: number;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  color: string;
  accentColor: string;
  wingStyle: WingStyle;
  rimStyle: RimStyle;
  underglowHex: string | null;
  ready: boolean;
  isHost: boolean;
  upgrades: CarUpgrades;
}

export interface MultiplayerRoomState {
  code: string;
  trackId: TrackId;
  laps: number;
  status: 'lobby' | 'countdown' | 'racing' | 'finished';
  players: LobbyPlayer[];
  hostId: string;
}

export interface RemoteCarTelemetry {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  steerAngle: number;
  speed: number;
  pitch: number;
  roll: number;
  isNitroActive: boolean;
  isDrifting: boolean;
  lap: number;
  totalProgress: number;
  finished: boolean;
  finishTime: number;
  bestLap: number;
  topSpeedReached: number;
  ts: number;
}
