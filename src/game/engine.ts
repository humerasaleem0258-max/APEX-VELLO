import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AI_RIVALS,
  CAMERA_PRESETS,
  TRACK_CONTROL_POINTS,
  TRACK_META,
  computeCarStats,
} from './config';
import type {
  CameraMode,
  CarCustomization,
  CarPhysicsState,
  CarUpgrades,
  ControlInput,
  GamePhase,
  LobbyPlayer,
  MinimapCarDot,
  MusicStationId,
  RaceHudSnapshot,
  RacerResult,
  RemoteCarTelemetry,
  TrackId,
} from './types';
import {
  buildTrackFeatures,
  buildTrackSpline,
  getPointAtDistance,
  normalizeTrackPoint,
  type TrackFeatures,
  type TrackSpline,
} from './trackMath';
import { createTrackTextures, type TrackTextureSet } from './textures';
import { createCarRig, type CarRig } from './carMesh';
import { buildTrackEnvironment, type BuiltTrackEnvironment } from './trackBuilder';
import {
  computeAiInput,
  createInitialCarState,
  resolveCarCollision,
  stepCarPhysics,
} from './physics';
import { RaceAudioEngine } from './audio';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: RaceHudSnapshot) => void;
  onRaceFinish: (results: RacerResult[], trackId: TrackId) => void;
  onTelemetryBroadcast?: (data: Omit<RemoteCarTelemetry, 'id' | 'ts'>) => void;
  onTrackLoaded?: (trackId: TrackId, spline: TrackSpline, features: TrackFeatures) => void;
}

interface RacerEntry {
  state: CarPhysicsState;
  rig: CarRig;
  color: string;
  skill: number;
  laneBias: number;
  stats: ReturnType<typeof computeCarStats>;
  remoteTarget?: RemoteCarTelemetry;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

const PARTICLE_POOL_SIZE = 180;
const SKID_POOL_SIZE = 220;

// Module-level reusable math helpers (zero GC inside render loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

export class RacingEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private audio = new RaceAudioEngine();

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fillLight: THREE.DirectionalLight;

  private trackId: TrackId = 'solara';
  private spline: TrackSpline;
  private features: TrackFeatures;
  private textures: TrackTextureSet;
  private trackEnv: BuiltTrackEnvironment;

  private racers: RacerEntry[] = [];
  private playerEntry!: RacerEntry;
  private phase: GamePhase = 'loading';
  private cameraMode: CameraMode = 'chase';
  private upgrades: CarUpgrades;
  private customization: CarCustomization;
  private driverName = 'DRIVER 01';
  private muted = false;

  // Input state
  private keys = new Set<string>();
  private touchInput: ControlInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };

  // Timing & game feel
  private rafId = 0;
  private isDisposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private raceTime = 0;
  private countdownTimer = 0;
  private lastCountdownShown = -2;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private garageOrbitAngle = 0.65;
  private lastHudPush = 0;
  private lapFlashText: string | null = null;
  private lapFlashTimer = 0;
  private stuntFlashText: string | null = null;
  private stuntFlashSub: string | null = null;
  private stuntFlashColor: 'amber' | 'cyan' | 'emerald' = 'amber';
  private stuntFlashTimer = 0;
  private comboCount = 1;
  private comboTimer = 0;
  private ringsCollected = 0;
  private nearMissCooldowns = new Map<string, number>();
  private driftScore = 0;
  private lastLapTime = 0;
  private isMultiplayerRace = false;
  private multiplayerRoster: LobbyPlayer[] = [];
  private selfMultiplayerId = '';

  // Camera smoothing state
  private camPos = new THREE.Vector3(0, 6, -12);
  private camLook = new THREE.Vector3(0, 1, 0);
  private currentFov = 62;

  // Pooled particle system (InstancedMesh)
  private particleMesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private particleCursor = 0;

  // Pooled tire skid-mark decal system (InstancedMesh)
  private skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;
  private skidCooldown = 0;

  // Garage turntable disc
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialTrack: TrackId,
    upgrades: CarUpgrades,
    customization: CarCustomization,
    cameraMode: CameraMode,
    muted: boolean,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.trackId = initialTrack;
    this.upgrades = { ...upgrades };
    this.customization = { ...customization };
    this.cameraMode = cameraMode;
    this.muted = muted;

    // Detect software WebGL (SwiftShader/llvmpipe) strictly for rendering cost
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Studio environment reflection map via RoomEnvironment (zero external files)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.15,
      1400,
    );

    // Three-point warm/cool lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xb8dcff, 0x4c4034, 0.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.keyLight.position.set(80, 120, 60);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 320;
    this.keyLight.shadow.camera.left = -55;
    this.keyLight.shadow.camera.right = 55;
    this.keyLight.shadow.camera.top = 55;
    this.keyLight.shadow.camera.bottom = -55;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.fillLight = new THREE.DirectionalLight(0x6ea8ff, 0.65);
    this.fillLight.position.set(-70, 50, -60);
    this.scene.add(this.fillLight);

    // Pooled InstancedMesh Particle System (tire smoke, sparks, nitro embers, dust)
    const pGeo = new THREE.DodecahedronGeometry(0.28, 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -500,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.scene.add(this.particleMesh);

    // Pooled InstancedMesh Tire Skid-Mark Decals (stamped flush beneath rear wheels during drifts & hard braking)
    const sGeo = new THREE.PlaneGeometry(0.32, 0.95);
    sGeo.rotateX(-Math.PI / 2);
    const sMat = new THREE.MeshBasicMaterial({
      color: 0x090b0f,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(sGeo, sMat, SKID_POOL_SIZE);
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skidMesh.frustumCulled = false;
    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < SKID_POOL_SIZE; i++) {
      this.skidMesh.setMatrixAt(i, _mat4);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);

    // Build initial track, 8 stunt ramps, 6 boost pads & cars
    this.spline = buildTrackSpline(
      TRACK_CONTROL_POINTS[this.trackId],
      TRACK_META[this.trackId].roadWidth,
      400,
    );
    this.features = buildTrackFeatures(this.spline);
    this.textures = createTrackTextures(this.trackId, this.renderer.capabilities.getMaxAnisotropy());
    this.trackEnv = buildTrackEnvironment(
      this.trackId,
      this.spline,
      this.textures,
      this.isSoftwareGl,
      this.features,
    );
    this.scene.add(this.trackEnv.group);
    this.applyTrackAtmosphere(this.trackId);
    this.spawnGridCars(false);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Input listeners
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleBlur);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.callbacks.onTrackLoaded?.(this.trackId, this.spline, this.features);
    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private isDarkCircuit(trackId: TrackId): boolean {
    const biome = TRACK_META[trackId].biomeKey;
    return biome === 'night' || biome === 'volcanic' || trackId === 'aurora_ice';
  }

  private applyTrackAtmosphere(trackId: TrackId): void {
    const meta = TRACK_META[trackId];
    const biome = meta.biomeKey;
    const isDark = this.isDarkCircuit(trackId);
    this.scene.background = new THREE.Color(meta.fogColor);
    this.scene.fog = new THREE.FogExp2(
      meta.fogColor,
      biome === 'night' ? 0.0028 : biome === 'volcanic' ? 0.0024 : biome === 'alpine' ? 0.0019 : 0.00155,
    );

    if (trackId === 'aurora_ice') {
      this.keyLight.color.set(0x7be8ff);
      this.keyLight.intensity = 1.45;
      this.hemiLight.color.set(0x2dd4bf);
      this.hemiLight.groundColor.set(0x0d2238);
      this.hemiLight.intensity = 0.98;
      this.fillLight.color.set(0xa855f7);
      this.fillLight.intensity = 0.72;
      this.renderer.toneMappingExposure = 1.24;
    } else if (biome === 'night') {
      this.keyLight.color.set(0x88bfff);
      this.keyLight.intensity = 1.38;
      this.hemiLight.color.set(0x284888);
      this.hemiLight.groundColor.set(0x1b1530);
      this.hemiLight.intensity = 0.94;
      this.fillLight.color.set(0xff4da6);
      this.fillLight.intensity = 0.85;
      this.renderer.toneMappingExposure = 1.26;
    } else if (biome === 'volcanic') {
      this.keyLight.color.set(0xff9256);
      this.keyLight.intensity = 1.85;
      this.hemiLight.color.set(0x6e4356);
      this.hemiLight.groundColor.set(0x52180c);
      this.hemiLight.intensity = 0.85;
      this.fillLight.color.set(0xff4514);
      this.fillLight.intensity = 0.92;
      this.renderer.toneMappingExposure = 1.18;
    } else if (biome === 'alpine') {
      this.keyLight.color.set(0xf5fbff);
      this.keyLight.intensity = 2.45;
      this.hemiLight.color.set(0xb8dbff);
      this.hemiLight.groundColor.set(0x7c97b0);
      this.hemiLight.intensity = 1.05;
      this.fillLight.color.set(0x8dc2ff);
      this.fillLight.intensity = 0.75;
      this.renderer.toneMappingExposure = 1.04;
    } else if (biome === 'desert') {
      this.keyLight.color.set(0xffc082);
      this.keyLight.intensity = 2.65;
      this.hemiLight.color.set(0x8ea2cc);
      this.hemiLight.groundColor.set(0x914b2a);
      this.hemiLight.intensity = 0.9;
      this.fillLight.color.set(0xff925c);
      this.fillLight.intensity = 0.6;
      this.renderer.toneMappingExposure = 1.1;
    } else if (biome === 'forest') {
      this.keyLight.color.set(trackId === 'kyoto_maple' ? 0xffcb94 : 0xfff3de);
      this.keyLight.intensity = 2.35;
      this.hemiLight.color.set(0x9fc4d9);
      this.hemiLight.groundColor.set(0x3a5436);
      this.hemiLight.intensity = 0.96;
      this.fillLight.color.set(0x82b4c9);
      this.fillLight.intensity = 0.6;
      this.renderer.toneMappingExposure = 1.08;
    } else {
      // Coastal sunlit golden day
      this.keyLight.color.set(0xfff1d4);
      this.keyLight.intensity = 2.5;
      this.hemiLight.color.set(0x9ecaff);
      this.hemiLight.groundColor.set(0x5b6b42);
      this.hemiLight.intensity = 0.98;
      this.fillLight.color.set(0x70a9ff);
      this.fillLight.intensity = 0.68;
      this.renderer.toneMappingExposure = 1.09;
    }

    for (const r of this.racers) {
      r.rig.setNightLights(isDark);
    }
  }

  public getSpline(): TrackSpline {
    return this.spline;
  }

  public loadTrack(trackId: TrackId): void {
    if (this.trackId === trackId && this.trackEnv) {
      this.callbacks.onTrackLoaded?.(trackId, this.spline, this.features);
      return;
    }
    this.trackId = trackId;
    this.scene.remove(this.trackEnv.group);
    this.trackEnv.dispose();
    this.textures.dispose();

    this.spline = buildTrackSpline(
      TRACK_CONTROL_POINTS[trackId],
      TRACK_META[trackId].roadWidth,
      400,
    );
    this.features = buildTrackFeatures(this.spline);
    this.textures = createTrackTextures(trackId, this.renderer.capabilities.getMaxAnisotropy());
    this.trackEnv = buildTrackEnvironment(
      trackId,
      this.spline,
      this.textures,
      this.isSoftwareGl,
      this.features,
    );
    this.scene.add(this.trackEnv.group);
    this.applyTrackAtmosphere(trackId);
    this.clearSkidMarks();
    this.spawnGridCars(this.isMultiplayerRace);
    this.callbacks.onTrackLoaded?.(trackId, this.spline, this.features);
  }

  private clearCars(): void {
    for (const r of this.racers) {
      this.scene.remove(r.rig.root);
    }
    this.racers = [];
  }

  private spawnGridCars(multiplayer: boolean): void {
    this.clearCars();
    this.isMultiplayerRace = multiplayer;

    const totalLen = this.spline.totalLength;
    const playerStats = computeCarStats(this.upgrades);

    // Build grid slots behind start line
    const slotDefs: {
      id: string;
      name: string;
      isPlayer: boolean;
      isRemote: boolean;
      custom: CarCustomization;
      stats: ReturnType<typeof computeCarStats>;
      skill: number;
      laneBias: number;
    }[] = [];

    if (multiplayer && this.multiplayerRoster.length > 0) {
      for (const lp of this.multiplayerRoster) {
        const isSelf = lp.id === this.selfMultiplayerId;
        slotDefs.push({
          id: lp.id,
          name: lp.name,
          isPlayer: isSelf,
          isRemote: !isSelf,
          custom: isSelf
            ? this.customization
            : {
                name: lp.name,
                paintHex: lp.color,
                paintMetalness: 0.55,
                paintRoughness: 0.22,
                accentHex: lp.accentColor,
                rimStyle: lp.rimStyle,
                rimHex: '#d8dde6',
                wingStyle: lp.wingStyle,
                underglowHex: lp.underglowHex,
                liveryStripe: true,
              },
          stats: isSelf ? playerStats : computeCarStats(lp.upgrades),
          skill: 0.95,
          laneBias: 0,
        });
      }
      // Fill up to 4 racers with AI if small room
      let aiIdx = 0;
      while (slotDefs.length < 4 && aiIdx < AI_RIVALS.length) {
        const ai = AI_RIVALS[aiIdx++];
        slotDefs.push({
          id: ai.id,
          name: ai.name,
          isPlayer: false,
          isRemote: false,
          custom: {
            name: ai.name,
            paintHex: ai.paintHex,
            paintMetalness: 0.55,
            paintRoughness: 0.24,
            accentHex: ai.accentHex,
            rimStyle: ai.rimStyle,
            rimHex: '#d8dde6',
            wingStyle: ai.wingStyle,
            underglowHex: ai.underglowHex,
            liveryStripe: true,
          },
          stats: computeCarStats({ engine: 2, turbo: 2, tires: 2, brakes: 2, suspension: 2, nitro: 2 }),
          skill: ai.skill,
          laneBias: ai.laneBias,
        });
      }
    } else {
      // Solo Grand Prix: 4 AI rivals ahead/around + player in P3/P4 slot for exciting overtakes
      const aiList = AI_RIVALS.map((ai) => ({
        id: ai.id,
        name: ai.name,
        isPlayer: false,
        isRemote: false,
        custom: {
          name: ai.name,
          paintHex: ai.paintHex,
          paintMetalness: 0.58,
          paintRoughness: 0.22,
          accentHex: ai.accentHex,
          rimStyle: ai.rimStyle,
          rimHex: '#d8dde6',
          wingStyle: ai.wingStyle,
          underglowHex: ai.underglowHex,
          liveryStripe: true,
        },
        stats: computeCarStats({
          engine: Math.max(1, Math.min(4, this.upgrades.engine - 0)),
          turbo: Math.max(1, Math.min(4, this.upgrades.turbo)),
          tires: Math.max(1, Math.min(4, this.upgrades.tires)),
          brakes: 2,
          suspension: 2,
          nitro: 2,
        }),
        skill: ai.skill,
        laneBias: ai.laneBias,
      }));
      slotDefs.push(aiList[0], aiList[1], aiList[2], {
        id: 'player',
        name: this.driverName,
        isPlayer: true,
        isRemote: false,
        custom: this.customization,
        stats: playerStats,
        skill: 1,
        laneBias: 0,
      }, aiList[3]);
    }

    slotDefs.forEach((def, idx) => {
      const row = Math.floor(idx / 2);
      const col = idx % 2 === 0 ? -3.2 : 3.2;
      const dist = (totalLen - 16 - row * 9.5) % totalLen;
      const pt = getPointAtDistance(this.spline, dist, col);
      const sampleIdx = this.spline.samples.indexOf(pt.sample);
      const state = createInitialCarState(
        def.id,
        def.name,
        pt.pos,
        pt.heading,
        sampleIdx >= 0 ? sampleIdx : 0,
        dist,
        col,
        def.stats,
        def.isPlayer,
        def.isRemote,
      );
      const rig = createCarRig(def.custom, this.textures.contactShadowMap, this.textures.glowSpriteMap);
      rig.setNightLights(this.isDarkCircuit(this.trackId));
      this.syncRigTransform(rig, state);
      this.scene.add(rig.root);

      const entry: RacerEntry = {
        state,
        rig,
        color: def.custom.paintHex,
        skill: def.skill,
        laneBias: def.laneBias,
        stats: def.stats,
      };
      this.racers.push(entry);
      if (def.isPlayer) this.playerEntry = entry;
    });

    // Snap camera immediately to appropriate showcase or chase framing
    if (this.playerEntry) {
      const p = this.playerEntry.state;
      const sinH = Math.sin(p.heading);
      const cosH = Math.cos(p.heading);
      if (this.phase === 'loading' || this.phase === 'title' || this.phase === 'tracks' || this.phase === 'multiplayer') {
        const orbitA = p.heading + 0.58;
        const dist = 7.8;
        this.camPos.set(p.x + Math.sin(orbitA) * dist, p.y + 1.55, p.z + Math.cos(orbitA) * dist);
        const camRightX = Math.cos(orbitA);
        const camRightZ = -Math.sin(orbitA);
        this.camLook.set(
          p.x + sinH * 0.25 - camRightX * 1.45,
          p.y + 0.72,
          p.z + cosH * 0.25 - camRightZ * 1.45,
        );
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.camLook);
        this.camera.fov = 44;
        this.camera.updateProjectionMatrix();
      } else {
        this.camPos.set(p.x - sinH * 8.2, p.y + 3.2, p.z - cosH * 8.2);
        this.camLook.set(p.x + sinH * 12, p.y + 1.15, p.z + cosH * 12);
      }
    }
  }

  private resetToHomeShowcase(): void {
    this.keys.clear();
    this.touchInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    this.raceTime = 0;
    this.countdownTimer = 0;
    this.lastCountdownShown = -1;
    this.driftScore = 0;
    this.lastLapTime = 0;
    this.lapFlashText = null;
    this.lapFlashTimer = 0;
    this.stuntFlashText = null;
    this.stuntFlashSub = null;
    this.stuntFlashTimer = 0;
    this.comboCount = 1;
    this.comboTimer = 0;
    this.ringsCollected = 0;
    this.nearMissCooldowns.clear();
    this.elapsed = 0;
    this.isMultiplayerRace = false;
    this.multiplayerRoster = [];
    this.updateCountdownLights(-1);
    this.clearSkidMarks();
    this.clearParticles();
    this.spawnGridCars(false);
    // Ensure all visual lights, flames, flashes, and cockpit overlays match the clean showcase shot
    for (const r of this.racers) {
      r.rig.setBrakeLights(false);
      r.rig.setNitroFlames(false, 0);
      r.rig.setHitFlash(0);
      r.rig.setCockpitView(false, 0, 1000);
      r.rig.setNightLights(this.isDarkCircuit(this.trackId));
    }
    this.audio.updateTelemetry(false, 1000, 1, 0, false, 0);
  }

  public setPhase(phase: GamePhase): void {
    const prev = this.phase;
    this.phase = phase;
    const leavingRaceToHome =
      phase === 'title' &&
      (prev === 'playing' || prev === 'countdown' || prev === 'paused' || prev === 'finished');
    if (leavingRaceToHome) {
      this.resetToHomeShowcase();
    } else if (phase === 'paused' || phase === 'title' || phase === 'garage' || phase === 'finished') {
      this.audio.updateTelemetry(false, 1000, 1, 0, false, 0);
    }
    if (phase === 'playing') {
      this.keys.clear();
      this.audio.unlock(this.muted);
      this.updateCountdownLights(0);
    }
  }

  public startSoloRace(trackId?: TrackId): void {
    if (trackId) this.loadTrack(trackId);
    this.isMultiplayerRace = false;
    this.multiplayerRoster = [];
    this.spawnGridCars(false);
    this.beginCountdown();
  }

  public startMultiplayerRace(trackId: TrackId, roster: LobbyPlayer[], selfId: string): void {
    this.selfMultiplayerId = selfId;
    this.multiplayerRoster = roster;
    this.loadTrack(trackId);
    this.spawnGridCars(true);
    this.beginCountdown();
  }

  private beginCountdown(): void {
    this.keys.clear();
    this.raceTime = 0;
    this.countdownTimer = 3.2;
    this.lastCountdownShown = 4;
    this.driftScore = 0;
    this.lastLapTime = 0;
    this.lapFlashText = null;
    this.lapFlashTimer = 0;
    this.stuntFlashText = null;
    this.stuntFlashSub = null;
    this.stuntFlashTimer = 0;
    this.comboCount = 1;
    this.comboTimer = 0;
    this.ringsCollected = 0;
    this.nearMissCooldowns.clear();
    this.clearSkidMarks();
    this.phase = 'countdown';
    if (this.playerEntry) {
      const p = this.playerEntry.state;
      const sinH = Math.sin(p.heading);
      const cosH = Math.cos(p.heading);
      this.camPos.set(p.x - sinH * 8.2, p.y + 3.2, p.z - cosH * 8.2);
      this.camLook.set(p.x + sinH * 12, p.y + 1.15, p.z + cosH * 12);
    }
    this.audio.unlock(this.muted);
    this.pushHud(true);
  }

  public resetCarToTrack(): void {
    if (!this.playerEntry) return;
    const p = this.playerEntry.state;
    const pt = getPointAtDistance(this.spline, p.trackDist, 0);
    p.x = pt.pos.x;
    p.y = pt.pos.y + 0.25;
    p.z = pt.pos.z;
    p.vx = 0;
    p.vz = 0;
    p.vy = 0;
    p.airHeight = 0;
    p.isAirborne = false;
    p.airTime = 0;
    p.speed = 0;
    p.angularVel = 0;
    p.heading = pt.heading;
    p.wrongWay = false;
  }

  public updateCarConfig(upgrades: CarUpgrades, customization: CarCustomization, driverName: string): void {
    this.upgrades = { ...upgrades };
    this.customization = { ...customization };
    this.driverName = driverName;
    if (this.playerEntry) {
      this.playerEntry.stats = computeCarStats(this.upgrades);
      this.playerEntry.state.name = driverName;
      this.playerEntry.color = customization.paintHex;
      this.playerEntry.rig.applyCustomization(customization);
    }
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.pushHud(true);
  }

  public cycleCamera(): CameraMode {
    const idx = CAMERA_PRESETS.findIndex((c) => c.id === this.cameraMode);
    const next = CAMERA_PRESETS[(idx + 1) % CAMERA_PRESETS.length].id;
    this.setCameraMode(next);
    return next;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.audio.setMuted(muted);
  }

  public setMusicConfig(enabled: boolean, station: MusicStationId): void {
    this.audio.setMusicConfig(enabled, station);
  }

  public unlockAudio(): void {
    this.audio.unlock(this.muted);
  }

  public setTouchInput(partial: Partial<ControlInput>): void {
    this.touchInput = { ...this.touchInput, ...partial };
  }

  public applyRemoteTelemetry(data: RemoteCarTelemetry): void {
    const entry = this.racers.find((r) => r.state.id === data.id);
    if (!entry || entry.state.isPlayer) return;
    entry.remoteTarget = data;
  }

  public removeRemotePlayer(playerId: string): void {
    const idx = this.racers.findIndex((r) => r.state.id === playerId);
    if (idx >= 0) {
      this.scene.remove(this.racers[idx].rig.root);
      this.racers.splice(idx, 1);
    }
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      if (this.phase === 'playing' || this.phase === 'countdown') {
        e.preventDefault();
      }
    }
    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleBlur = () => {
    this.keys.clear();
    this.touchInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
  };

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private readPlayerInput(): ControlInput {
    const throttle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : this.touchInput.throttle;
    const brake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : this.touchInput.brake;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const steer = right - left !== 0 ? right - left : this.touchInput.steer;
    const handbrake = this.keys.has('Space') || this.touchInput.handbrake;
    const nitro = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.nitro;
    return { throttle, brake, steer, handbrake, nitro };
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    scale: number,
    hex: number,
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.scale = scale;
    p.color.setHex(hex);
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += 1.6 * dt;
      const ratio = p.life / p.maxLife;
      const s = p.scale * (0.4 + (1 - ratio) * 1.15);
      _vec3A.set(p.x, p.y, p.z);
      _scale.set(s, s, s);
      _mat4.compose(_vec3A, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  private clearParticles(): void {
    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles[i].active = false;
      this.particles[i].life = 0;
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    this.particleCursor = 0;
    this.particleMesh.instanceMatrix.needsUpdate = true;
  }

  private clearSkidMarks(): void {
    this.skidCursor = 0;
    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < SKID_POOL_SIZE; i++) {
      this.skidMesh.setMatrixAt(i, _mat4);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private stampSkidPair(s: CarPhysicsState): void {
    const sinH = Math.sin(s.heading);
    const cosH = Math.cos(s.heading);
    const rightX = cosH;
    const rightZ = -sinH;
    // Rear axle ~1.35m behind center, track half-width ~0.88m
    const rx = s.x - sinH * 1.35;
    const rz = s.z - cosH * 1.35;
    _euler.set(s.roadTiltX, s.heading, s.roadTiltZ);
    _quat.setFromEuler(_euler);
    _scale.set(1, 1, 1 + Math.min(0.9, Math.abs(s.speed) * 0.014));
    for (const side of [-0.88, 0.88]) {
      const idx = this.skidCursor;
      this.skidCursor = (this.skidCursor + 1) % SKID_POOL_SIZE;
      _vec3A.set(rx + rightX * side, s.y + 0.042, rz + rightZ * side);
      _mat4.compose(_vec3A, _quat, _scale);
      this.skidMesh.setMatrixAt(idx, _mat4);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private syncRigTransform(rig: CarRig, s: CarPhysicsState): void {
    rig.root.position.set(s.x, s.y + s.suspY, s.z);
    rig.root.rotation.set(0, s.heading, 0);
    rig.bodyGroup.rotation.set(s.roadTiltX + s.pitch, 0, s.roadTiltZ + s.roll);

    // Keep contact shadow anchored on asphalt below airborne cars
    rig.shadowDisc.position.y = -s.airHeight + 0.03;
    const shadowScale = 1 + Math.min(0.45, s.airHeight * 0.06);
    rig.shadowDisc.scale.set(shadowScale, shadowScale, 1);
    rig.shadowMat.opacity = Math.max(0.18, 0.65 - s.airHeight * 0.08);

    for (const p of rig.frontWheelPivots) {
      p.rotation.y = -s.steerAngle;
    }
    for (const w of rig.allWheelSpinners) {
      w.rotation.x = s.wheelSpin;
    }
    rig.setHitFlash(s.hitFlash);
  }

  private updateCountdownLights(value: number): void {
    const lights = this.trackEnv.countdownLights;
    for (let i = 0; i < lights.length; i++) {
      const mat = lights[i].material as THREE.MeshStandardMaterial;
      if (value === 0) {
        mat.emissive.setHex(0x22ff66);
        mat.emissiveIntensity = 3.2;
      } else if (value > 0 && value <= 3) {
        const lit = i < 4 - value + 2;
        mat.emissive.setHex(0xff2222);
        mat.emissiveIntensity = lit ? 3.2 : 0.15;
      } else {
        mat.emissive.setHex(0x22ff66);
        mat.emissiveIntensity = 0.15;
      }
    }
  }

  private buildResults(): RacerResult[] {
    const sorted = [...this.racers].sort((a, b) => {
      if (a.state.finished && b.state.finished) return a.state.finishTime - b.state.finishTime;
      if (a.state.finished) return -1;
      if (b.state.finished) return 1;
      return b.state.totalProgress - a.state.totalProgress;
    });
    return sorted.map((r, i) => ({
      id: r.state.id,
      name: r.state.name,
      color: r.color,
      position: i + 1,
      finishTime: r.state.finished ? r.state.finishTime : this.raceTime + (i + 1) * 2.4,
      bestLap: r.state.bestLap || r.state.finishTime / TRACK_META[this.trackId].laps,
      topSpeedKmh: Math.round(r.state.topSpeedReached),
      isPlayer: r.state.isPlayer,
      isRemote: r.state.isRemote,
      finished: r.state.finished,
      rampsCleared: r.state.rampsCleared,
      stuntScore: r.state.stuntScore,
    }));
  }

  private getPlayerPosition(): number {
    if (!this.playerEntry) return 1;
    let rank = 1;
    for (const r of this.racers) {
      if (r === this.playerEntry) continue;
      if (r.state.finished && !this.playerEntry.state.finished) rank++;
      else if (!r.state.finished && !this.playerEntry.state.finished && r.state.totalProgress > this.playerEntry.state.totalProgress) {
        rank++;
      } else if (r.state.finished && this.playerEntry.state.finished && r.state.finishTime < this.playerEntry.state.finishTime) {
        rank++;
      }
    }
    return rank;
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 65) return; // ~15Hz React HUD updates
    this.lastHudPush = now;
    if (!this.playerEntry) return;

    const p = this.playerEntry.state;
    const dots: MinimapCarDot[] = this.racers.map((r) => {
      const { nx, nz } = normalizeTrackPoint(this.spline, r.state.x, r.state.z);
      return {
        id: r.state.id,
        nx,
        nz,
        color: r.color,
        isPlayer: r.state.isPlayer,
        isRemote: r.state.isRemote,
      };
    });

    const cdVal =
      this.phase === 'countdown'
        ? Math.max(0, Math.ceil(this.countdownTimer - 0.15))
        : this.raceTime < 0.7 && this.phase === 'playing'
          ? 0
          : -1;

    this.callbacks.onHudUpdate({
      speedKmh: Math.max(0, Math.round(Math.abs(p.speed) * 3.6)),
      gear: p.gear,
      rpm: p.rpm,
      nitroPct: Math.round((p.nitro / this.playerEntry.stats.nitroCapacity) * 100),
      isNitroActive: p.isNitroActive,
      isDrifting: p.isDrifting,
      onCurb: p.onCurb,
      offTrack: !p.onTrack && !p.onCurb,
      wrongWay: p.wrongWay,
      position: this.getPlayerPosition(),
      totalRacers: this.racers.length,
      lap: Math.min(TRACK_META[this.trackId].laps, p.lap),
      totalLaps: TRACK_META[this.trackId].laps,
      raceTime: this.raceTime,
      bestLap: p.bestLap,
      lastLap: this.lastLapTime,
      lapFlashText: this.lapFlashTimer > 0 ? this.lapFlashText : null,
      cameraMode: this.cameraMode,
      countdownValue: cdVal,
      minimapDots: dots,
      driftScore: Math.round(this.driftScore),
      stuntScore: p.stuntScore,
      rampsCleared: p.rampsCleared,
      isAirborne: p.isAirborne,
      airTime: p.airTime,
      stuntFlashText: this.stuntFlashTimer > 0 ? this.stuntFlashText : null,
      stuntFlashSub: this.stuntFlashTimer > 0 ? this.stuntFlashSub : null,
      stuntFlashColor: this.stuntFlashColor,
      comboCount: this.comboCount,
      comboPct: Math.max(0, Math.min(100, Math.round((this.comboTimer / 5.0) * 100))),
      ringsCollected: this.ringsCollected,
    });
  }

  private updateCamera(dt: number): void {
    const p = this.playerEntry?.state;
    if (!p) return;

    if (this.phase === 'loading' || this.phase === 'title' || this.phase === 'tracks' || this.phase === 'multiplayer') {
      this.playerEntry.rig.setCockpitView(false, p.steerAngle, p.rpm);
      // Sweeping AAA Forza/GT-style cinematic showcase camera
      const sinH = Math.sin(p.heading);
      const cosH = Math.cos(p.heading);
      const sway = Math.sin(this.elapsed * 0.24) * 0.58;
      const orbitA = p.heading + 0.58 + sway;
      const dist = 6.9 + Math.cos(this.elapsed * 0.19) * 0.9;
      const targetX = p.x + Math.sin(orbitA) * dist;
      const targetZ = p.z + Math.cos(orbitA) * dist;
      const targetY = p.y + 1.55 + Math.sin(this.elapsed * 0.34) * 0.48;
      const damp = 1 - Math.exp(-3.2 * dt);
      this.camPos.x += (targetX - this.camPos.x) * damp;
      this.camPos.y += (targetY - this.camPos.y) * damp;
      this.camPos.z += (targetZ - this.camPos.z) * damp;

      // Bias framing slightly right so hero car shines clearly beside left-hand UI
      const camRightX = Math.cos(orbitA);
      const camRightZ = -Math.sin(orbitA);
      this.camLook.set(
        p.x + sinH * 0.25 - camRightX * 1.45,
        p.y + 0.72,
        p.z + cosH * 0.25 - camRightZ * 1.45,
      );
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.fov = 44;
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.phase === 'garage') {
      this.playerEntry.rig.setCockpitView(false, p.steerAngle, p.rpm);
      this.garageOrbitAngle += dt * 0.28;
      const rad = 6.2;
      const tx = p.x + Math.sin(this.garageOrbitAngle) * rad;
      const tz = p.z + Math.cos(this.garageOrbitAngle) * rad;
      const ty = p.y + 2.0;
      const damp = 1 - Math.exp(-5.0 * dt);
      this.camPos.lerp(_vec3A.set(tx, ty, tz), damp);
      this.camLook.lerp(_vec3B.set(p.x, p.y + 0.72, p.z), damp);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.fov = 48;
      this.camera.updateProjectionMatrix();
      return;
    }

    // Active Racing Cameras (6 dynamic modes)
    const sinH = Math.sin(p.heading);
    const cosH = Math.cos(p.heading);
    const speedRatio = Math.min(1, Math.abs(p.speed) / 72);
    const isCockpit = this.cameraMode === 'cockpit';
    const isHoodOrBumper = this.cameraMode === 'hood' || this.cameraMode === 'bumper';

    // Show 3D cockpit interior (steering wheel + live digital dash + sealed A-pillars) when in first-person Cockpit view
    const nitroPct = Math.round((p.nitro / this.playerEntry.stats.nitroCapacity) * 100);
    this.playerEntry.rig.setCockpitView(
      isCockpit,
      p.steerAngle,
      p.rpm,
      Math.abs(p.speed) * 3.6,
      p.gear,
      nitroPct,
    );

    let desiredX = p.x;
    let desiredY = p.y + 3.2;
    let desiredZ = p.z;
    let lookX = p.x + sinH * 14;
    let lookY = p.y + 1.1;
    let lookZ = p.z + cosH * 14;
    let targetFov = 62 + speedRatio * 14 + (p.isNitroActive ? 8 : 0);
    let followRate = 10.5;
    let roadVibY = 0;

    if (this.cameraMode === 'chase') {
      const dist = 7.8 + speedRatio * 1.6;
      const lateralSway = THREE.MathUtils.clamp(-p.slipAngle * 1.45 - p.angularVel * 0.22, -1.15, 1.15);
      desiredX = p.x - sinH * dist + cosH * lateralSway;
      desiredZ = p.z - cosH * dist - sinH * lateralSway;
      desiredY = p.y + 3.05 + speedRatio * 0.35;
      lookX = p.x + sinH * 12 + cosH * lateralSway * 0.2;
      lookY = p.y + 1.2;
      lookZ = p.z + cosH * 12 - sinH * lateralSway * 0.2;
      followRate = 9.2;
    } else if (this.cameraMode === 'close') {
      const lateralSway = THREE.MathUtils.clamp(-p.slipAngle * 0.9 - p.angularVel * 0.14, -0.75, 0.75);
      desiredX = p.x - sinH * 5.6 + cosH * lateralSway;
      desiredZ = p.z - cosH * 5.6 - sinH * lateralSway;
      desiredY = p.y + 2.1;
      lookX = p.x + sinH * 14;
      lookY = p.y + 1.05;
      lookZ = p.z + cosH * 14;
      targetFov = 68 + speedRatio * 12 + (p.isNitroActive ? 7 : 0);
      followRate = 13.5;
    } else if (this.cameraMode === 'hood') {
      desiredX = p.x + sinH * 0.55;
      desiredZ = p.z + cosH * 0.55;
      desiredY = p.y + 1.38;
      lookX = p.x + sinH * 28;
      lookY = p.y + 1.0;
      lookZ = p.z + cosH * 28;
      targetFov = 72 + speedRatio * 10;
      followRate = 40;
    } else if (isCockpit) {
      // Driver eye positioned cleanly behind animated flat-bottom steering wheel & digital dash
      desiredX = p.x - sinH * 0.28;
      desiredZ = p.z - cosH * 0.28;
      desiredY = p.y + 1.18 + p.suspY * 0.65;
      lookX = p.x + sinH * 28;
      lookY = p.y + 0.94 + p.pitch * 3.2;
      lookZ = p.z + cosH * 28;
      targetFov = 74 + speedRatio * 8 + (p.isNitroActive ? 5 : 0);
      followRate = 45;
      roadVibY = Math.sin(this.elapsed * 32) * speedRatio * 0.006;
    } else if (this.cameraMode === 'bumper') {
      // Ultra-low asphalt-hugging bumper cam for maximum speed sensation
      desiredX = p.x + sinH * 2.42;
      desiredZ = p.z + cosH * 2.42;
      desiredY = p.y + 0.44 + p.suspY * 0.4;
      lookX = p.x + sinH * 36;
      lookY = p.y + 0.48;
      lookZ = p.z + cosH * 36;
      targetFov = 80 + speedRatio * 14 + (p.isNitroActive ? 6 : 0);
      followRate = 45;
      roadVibY = Math.sin(this.elapsed * 46) * speedRatio * 0.014;
    } else if (this.cameraMode === 'drone') {
      desiredX = p.x - sinH * 14 + Math.sin(this.elapsed * 0.7) * 5;
      desiredZ = p.z - cosH * 14 + Math.cos(this.elapsed * 0.7) * 5;
      desiredY = p.y + 18;
      lookX = p.x + sinH * 8;
      lookY = p.y + 0.8;
      lookZ = p.z + cosH * 8;
      targetFov = 54;
      followRate = 4.2;
    }

    if (isCockpit || isHoodOrBumper) {
      this.camPos.set(desiredX, desiredY + roadVibY, desiredZ);
      this.camLook.set(lookX, lookY, lookZ);
    } else {
      const k = 1 - Math.exp(-followRate * dt);
      this.camPos.lerp(_vec3A.set(desiredX, desiredY, desiredZ), k);
      this.camLook.lerp(_vec3B.set(lookX, lookY, lookZ), k);
    }

    // Decaying trauma * trauma camera shake
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.9);
    const shake = this.cameraTrauma * this.cameraTrauma;
    const sx = (Math.random() - 0.5) * shake * 0.65;
    const sy = (Math.random() - 0.5) * shake * 0.45;

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);

    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-8 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Keep shadow frustum tightly centered on the player car
    this.keyLight.target.position.set(p.x, p.y, p.z);
    this.keyLight.position.set(p.x + 65, p.y + 95, p.z + 45);
  }

  private tick = (): void => {
    if (this.isDisposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    if (this.lapFlashTimer > 0) this.lapFlashTimer -= dt;
    if (this.stuntFlashTimer > 0) this.stuntFlashTimer -= dt;
    if (this.skidCooldown > 0) this.skidCooldown -= dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.comboCount = 1;
      }
    }
    for (const [k, cd] of this.nearMissCooldowns) {
      if (cd - dt <= 0) this.nearMissCooldowns.delete(k);
      else this.nearMissCooldowns.set(k, cd - dt);
    }
    for (const ring of this.trackEnv.skyRings) {
      if (ring.cooldown > 0) ring.cooldown = Math.max(0, ring.cooldown - dt);
    }

    this.trackEnv.updateAnimated(this.elapsed);

    // Subtle atmospheric weather particles (snow, rain, embers, desert dust)
    if (this.playerEntry) {
      const weather = TRACK_META[this.trackId].weather;
      const px = this.playerEntry.state.x;
      const py = this.playerEntry.state.y;
      const pz = this.playerEntry.state.z;
      if (weather === 'snow' && Math.random() < 0.75) {
        this.spawnParticle(
          px + (Math.random() - 0.5) * 44,
          py + 8 + Math.random() * 8,
          pz + (Math.random() - 0.5) * 44,
          (Math.random() - 0.5) * 2.2,
          -4.2 - Math.random() * 1.8,
          (Math.random() - 0.5) * 2.2,
          2.2,
          0.32,
          0xeef6ff,
        );
      } else if (weather === 'rain' && Math.random() < 0.85) {
        this.spawnParticle(
          px + (Math.random() - 0.5) * 38,
          py + 10 + Math.random() * 6,
          pz + (Math.random() - 0.5) * 38,
          -1.5,
          -20,
          -1.5,
          0.55,
          0.18,
          0x8cc8ff,
        );
      } else if (weather === 'embers' && Math.random() < 0.55) {
        this.spawnParticle(
          px + (Math.random() - 0.5) * 48,
          py + 0.2 + Math.random() * 2,
          pz + (Math.random() - 0.5) * 48,
          (Math.random() - 0.5) * 3.0,
          2.2 + Math.random() * 2.5,
          (Math.random() - 0.5) * 3.0,
          1.4,
          0.26,
          0xff6a1a,
        );
      }
    }

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const shown = Math.max(0, Math.ceil(this.countdownTimer - 0.15));
      if (shown !== this.lastCountdownShown && shown <= 3) {
        this.lastCountdownShown = shown;
        this.audio.playCountdownBeep(shown === 0);
        this.updateCountdownLights(shown);
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'playing';
        this.updateCountdownLights(0);
      }
      this.pushHud();
    } else if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.raceTime += dt;
        const meta = TRACK_META[this.trackId];
        const playerProgress = this.playerEntry?.state.totalProgress ?? 0;

        for (const r of this.racers) {
          if (r.state.isRemote && r.remoteTarget) {
            // Smooth interpolation toward live WebSocket telemetry
            const t = r.remoteTarget;
            const k = 1 - Math.exp(-12 * dt);
            r.state.x += (t.x - r.state.x) * k;
            r.state.y += (t.y - r.state.y) * k;
            r.state.z += (t.z - r.state.z) * k;
            let dh = t.heading - r.state.heading;
            while (dh > Math.PI) dh -= Math.PI * 2;
            while (dh < -Math.PI) dh += Math.PI * 2;
            r.state.heading += dh * k;
            r.state.steerAngle += (t.steerAngle - r.state.steerAngle) * k;
            r.state.speed = t.speed;
            r.state.pitch = t.pitch;
            r.state.roll = t.roll;
            r.state.wheelSpin += (t.speed / 0.36) * dt;
            r.state.isNitroActive = t.isNitroActive;
            r.state.isDrifting = t.isDrifting;
            r.state.lap = t.lap;
            r.state.totalProgress = t.totalProgress;
            r.state.finished = t.finished;
            r.state.finishTime = t.finishTime;
            r.state.bestLap = t.bestLap;
            r.state.topSpeedReached = t.topSpeedReached;
            r.rig.setNitroFlames(t.isNitroActive, this.elapsed);
            this.syncRigTransform(r.rig, r.state);
            continue;
          }

          const input = r.state.isPlayer
            ? this.readPlayerInput()
            : computeAiInput(
                r.state,
                this.spline,
                r.skill,
                r.laneBias,
                playerProgress,
                !this.isMultiplayerRace,
              );

          const res = stepCarPhysics(
            r.state,
            input,
            r.stats,
            this.spline,
            meta.gripMultiplier,
            meta.laps,
            this.raceTime,
            dt,
            this.features,
          );

          r.rig.setBrakeLights(input.brake > 0.1 || input.handbrake);
          r.rig.setNitroFlames(r.state.isNitroActive || r.state.boostPadCooldown > 0.75, this.elapsed);
          this.syncRigTransform(r.rig, r.state);

          // Rubber skid-mark decals under rear tires during drifts or heavy braking
          if (
            this.skidCooldown <= 0 &&
            !r.state.isAirborne &&
            r.state.onTrack &&
            (r.state.isDrifting || (input.brake > 0.65 && Math.abs(r.state.speed) > 12))
          ) {
            this.stampSkidPair(r.state);
            if (r.state.isPlayer) this.skidCooldown = 0.025;
          }

          // Particle emissions (tire smoke, nitro embers, off-track dust)
          if (r.state.isDrifting || !r.state.onTrack) {
            const sinH = Math.sin(r.state.heading);
            const cosH = Math.cos(r.state.heading);
            const color = !r.state.onTrack ? 0xb58d63 : 0xdde3eb;
            if (Math.random() < 0.7) {
              this.spawnParticle(
                r.state.x - sinH * 1.4 + (Math.random() - 0.5) * 1.4,
                r.state.y + 0.18,
                r.state.z - cosH * 1.4 + (Math.random() - 0.5) * 1.4,
                (Math.random() - 0.5) * 1.6,
                0.8 + Math.random() * 1.2,
                (Math.random() - 0.5) * 1.6,
                0.45 + Math.random() * 0.3,
                0.7,
                color,
              );
            }
          }

          if (r.state.isPlayer) {
            if (r.state.isDrifting) {
              this.driftScore += Math.abs(r.state.slipAngle) * Math.abs(r.state.speed) * dt * 2.5;
            }
            if (res.boostPadHit) {
              this.comboCount = Math.min(5, this.comboCount + 1);
              this.comboTimer = 5.0;
              r.state.stuntScore += 100 * this.comboCount;
              this.audio.playBoostPad();
              this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.25);
              this.stuntFlashText = 'TURBO BOOST!';
              this.stuntFlashSub = `+30% N2O · +${100 * this.comboCount} PTS (x${this.comboCount})`;
              this.stuntFlashColor = 'cyan';
              this.stuntFlashTimer = 1.6;
              for (let s = 0; s < 10; s++) {
                this.spawnParticle(
                  r.state.x + (Math.random() - 0.5) * 2.0,
                  r.state.y + 0.3,
                  r.state.z + (Math.random() - 0.5) * 2.0,
                  (Math.random() - 0.5) * 8,
                  1.5 + Math.random() * 3.5,
                  (Math.random() - 0.5) * 8,
                  0.42,
                  0.52,
                  0x00e5ff,
                );
              }
            }
            // Sky Nitro Ring Blast detection (pass through glowing rings mid-air!)
            for (const ring of this.trackEnv.skyRings) {
              if (ring.cooldown > 0) continue;
              const dRing = Math.hypot(r.state.x - ring.x, (r.state.y + 0.8) - ring.y, r.state.z - ring.z);
              if (dRing < ring.radius + 2.2) {
                ring.cooldown = 4.0;
                this.ringsCollected++;
                this.comboCount = Math.min(5, this.comboCount + 1);
                this.comboTimer = 5.0;
                const pts = 300 * this.comboCount;
                r.state.stuntScore += pts;
                r.state.nitro = Math.min(r.stats.nitroCapacity, r.state.nitro + r.stats.nitroCapacity * 0.45);
                const sinH = Math.sin(r.state.heading);
                const cosH = Math.cos(r.state.heading);
                r.state.vx += sinH * 11;
                r.state.vz += cosH * 11;
                r.state.speed = Math.hypot(r.state.vx, r.state.vz);
                this.audio.playBoostPad();
                this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.42);
                this.stuntFlashText = 'RING BLAST!';
                this.stuntFlashSub = `+45% N2O · +${pts} PTS (x${this.comboCount})`;
                this.stuntFlashColor = 'cyan';
                this.stuntFlashTimer = 2.0;
                for (let s = 0; s < 16; s++) {
                  this.spawnParticle(
                    ring.x + (Math.random() - 0.5) * 4.0,
                    ring.y + (Math.random() - 0.5) * 4.0,
                    ring.z + (Math.random() - 0.5) * 4.0,
                    (Math.random() - 0.5) * 14,
                    (Math.random() - 0.5) * 10,
                    (Math.random() - 0.5) * 14,
                    0.55,
                    0.65,
                    s % 2 === 0 ? 0xffbe0b : 0x00f0ff,
                  );
                }
              }
            }
            // High-speed Near-Miss bonus when slicing past rivals
            if (Math.abs(r.state.speed) > 26) {
              for (const other of this.racers) {
                if (other.state.isPlayer || this.nearMissCooldowns.has(other.state.id)) continue;
                const dCar = Math.hypot(r.state.x - other.state.x, r.state.z - other.state.z);
                if (dCar > 2.95 && dCar < 5.3) {
                  this.nearMissCooldowns.set(other.state.id, 3.0);
                  this.comboCount = Math.min(5, this.comboCount + 1);
                  this.comboTimer = 5.0;
                  const pts = 150 * this.comboCount;
                  r.state.stuntScore += pts;
                  r.state.nitro = Math.min(r.stats.nitroCapacity, r.state.nitro + r.stats.nitroCapacity * 0.18);
                  this.stuntFlashText = 'NEAR MISS!';
                  this.stuntFlashSub = `+18% N2O · +${pts} PTS (x${this.comboCount})`;
                  this.stuntFlashColor = 'amber';
                  this.stuntFlashTimer = 1.45;
                  this.audio.playRampLaunch();
                  for (let s = 0; s < 8; s++) {
                    this.spawnParticle(
                      (r.state.x + other.state.x) * 0.5,
                      r.state.y + 0.7,
                      (r.state.z + other.state.z) * 0.5,
                      (Math.random() - 0.5) * 9,
                      1 + Math.random() * 4,
                      (Math.random() - 0.5) * 9,
                      0.35,
                      0.45,
                      0xffd166,
                    );
                  }
                }
              }
            }
            if (res.rampLaunched) {
              this.comboCount = Math.min(5, this.comboCount + 1);
              this.comboTimer = 5.0;
              this.audio.playRampLaunch();
              this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.28);
              this.stuntFlashText = 'LAUNCHED!';
              this.stuntFlashSub = `RAMP #${r.state.rampsCleared} · x${this.comboCount}`;
              this.stuntFlashColor = 'amber';
              this.stuntFlashTimer = 1.25;
              for (let s = 0; s < 8; s++) {
                this.spawnParticle(
                  r.state.x + (Math.random() - 0.5) * 2.2,
                  r.state.y + 0.2,
                  r.state.z + (Math.random() - 0.5) * 2.2,
                  (Math.random() - 0.5) * 6,
                  1.5 + Math.random() * 3,
                  (Math.random() - 0.5) * 6,
                  0.38,
                  0.55,
                  0xfbbf24,
                );
              }
            }
            if (res.landed) {
              this.audio.playLanding(res.landingIntensity);
              this.cameraTrauma = Math.min(1, this.cameraTrauma + res.landingIntensity * 0.62);
              if (res.landingIntensity > 0.52) this.hitstopTimer = 0.028;
              if (res.perfectLanding) {
                this.comboCount = Math.min(5, this.comboCount + 1);
                this.comboTimer = 5.0;
                this.stuntFlashText = res.landingAirTime > 0.9 ? 'MEGA JUMP!' : 'PERFECT LANDING!';
                this.stuntFlashSub = `${res.landingAirTime.toFixed(1)}s AIR · +22% N2O · x${this.comboCount}`;
                this.stuntFlashColor = 'emerald';
                this.stuntFlashTimer = 2.0;
              } else if (res.landingAirTime >= 0.25) {
                this.stuntFlashText = 'AIRTIME!';
                this.stuntFlashSub = `${res.landingAirTime.toFixed(1)}s`;
                this.stuntFlashColor = 'amber';
                this.stuntFlashTimer = 1.4;
              }
              for (let s = 0; s < 10; s++) {
                this.spawnParticle(
                  r.state.x + (Math.random() - 0.5) * 2.6,
                  r.state.y + 0.12,
                  r.state.z + (Math.random() - 0.5) * 2.6,
                  (Math.random() - 0.5) * 11,
                  1.4 + Math.random() * 3.8,
                  (Math.random() - 0.5) * 11,
                  0.45,
                  0.68,
                  res.perfectLanding ? 0x34d399 : 0xfde68a,
                );
              }
            }
            if (res.barrierImpact > 0.15) {
              this.cameraTrauma = Math.min(1, this.cameraTrauma + res.barrierImpact * 0.65);
              this.audio.playImpact(res.barrierImpact);
              if (res.barrierImpact > 0.5) this.hitstopTimer = 0.032;
              for (let s = 0; s < 5; s++) {
                this.spawnParticle(
                  r.state.x,
                  r.state.y + 0.65,
                  r.state.z,
                  (Math.random() - 0.5) * 10,
                  2 + Math.random() * 5,
                  (Math.random() - 0.5) * 10,
                  0.32,
                  0.45,
                  0xffb703,
                );
              }
            }
            if (res.lapCompleted && !res.finishedNow) {
              this.lastLapTime = res.completedLapTime;
              this.lapFlashText = r.state.lap === meta.laps ? 'FINAL LAP' : `LAP ${r.state.lap}`;
              this.lapFlashTimer = 2.4;
              this.audio.playLapChime(false);
            }
            if (res.finishedNow) {
              this.lastLapTime = res.completedLapTime;
              this.audio.playLapChime(true);
              this.phase = 'finished';
              this.audio.updateTelemetry(false, 1000, 1, 0, false, 0);
              this.callbacks.onRaceFinish(this.buildResults(), this.trackId);
              this.pushHud(true);
            }
          }
        }

        // Car-to-car collisions
        for (let i = 0; i < this.racers.length; i++) {
          for (let j = i + 1; j < this.racers.length; j++) {
            const intensity = resolveCarCollision(this.racers[i].state, this.racers[j].state);
            if (intensity > 0.15 && (this.racers[i].state.isPlayer || this.racers[j].state.isPlayer)) {
              this.cameraTrauma = Math.min(1, this.cameraTrauma + intensity * 0.55);
              this.audio.playImpact(intensity);
              if (intensity > 0.55) this.hitstopTimer = 0.036;
              _vec3C.set(
                (this.racers[i].state.x + this.racers[j].state.x) * 0.5,
                this.racers[i].state.y + 0.65,
                (this.racers[i].state.z + this.racers[j].state.z) * 0.5,
              );
              for (let s = 0; s < 6; s++) {
                this.spawnParticle(
                  _vec3C.x,
                  _vec3C.y,
                  _vec3C.z,
                  (Math.random() - 0.5) * 12,
                  2 + Math.random() * 5,
                  (Math.random() - 0.5) * 12,
                  0.35,
                  0.45,
                  0xffd166,
                );
              }
            }
          }
        }

        // Audio & multiplayer telemetry broadcast
        if (this.playerEntry) {
          const p = this.playerEntry.state;
          this.audio.updateTelemetry(
            this.phase === 'playing',
            p.rpm,
            p.gear,
            p.isDrifting ? Math.max(0.4, Math.abs(p.slipAngle)) : 0,
            p.isNitroActive,
            Math.abs(p.speed) * 3.6,
          );
          if (this.isMultiplayerRace && this.callbacks.onTelemetryBroadcast) {
            this.callbacks.onTelemetryBroadcast({
              x: p.x,
              y: p.y,
              z: p.z,
              vx: p.vx,
              vz: p.vz,
              heading: p.heading,
              steerAngle: p.steerAngle,
              speed: p.speed,
              pitch: p.pitch,
              roll: p.roll,
              isNitroActive: p.isNitroActive,
              isDrifting: p.isDrifting,
              lap: p.lap,
              totalProgress: p.totalProgress,
              finished: p.finished,
              finishTime: p.finishTime,
              bestLap: p.bestLap,
              topSpeedReached: p.topSpeedReached,
            });
          }
        }
      }
      this.pushHud();
    }

    this.updateParticles(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.isDisposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.isDisposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.rafId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.rafId = window.setTimeout(this.tick, 80);
        }
      };
      this.rafId = window.setTimeout(poll, 5);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  public dispose(): void {
    this.isDisposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.rafId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleBlur);
    this.audio.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.trackEnv.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
