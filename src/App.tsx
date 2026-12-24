import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CAMERA_PRESETS,
  MAX_UPGRADE_LEVEL,
  MUSIC_STATIONS,
  UPGRADE_CATALOG,
  calculateRaceReward,
  loadProfile,
  saveProfile,
} from './game/config';
import { RacingEngine } from './game/engine';
import { MultiplayerClient } from './game/multiplayer';
import { computeTrackSvgPath } from './game/trackMath';
import type {
  CameraMode,
  CarCustomization,
  ControlInput,
  GamePhase,
  MultiplayerRoomState,
  PlayerProfile,
  RaceHudSnapshot,
  RacerResult,
  TrackBoostPad,
  TrackId,
  TrackRamp,
  UpgradeKey,
} from './game/types';
import { LoadingScreen } from './components/LoadingScreen';
import { HomeScreen } from './components/HomeScreen';
import { GarageModal } from './components/GarageModal';
import { TrackSelectModal } from './components/TrackSelectModal';
import { MultiplayerModal } from './components/MultiplayerModal';
import { RaceHud } from './components/RaceHud';
import { FinishModal, PauseModal } from './components/StatusModals';

const INITIAL_HUD: RaceHudSnapshot = {
  speedKmh: 0,
  gear: 1,
  rpm: 1100,
  nitroPct: 100,
  isNitroActive: false,
  isDrifting: false,
  onCurb: false,
  offTrack: false,
  wrongWay: false,
  position: 1,
  totalRacers: 5,
  lap: 1,
  totalLaps: 3,
  raceTime: 0,
  bestLap: 0,
  lastLap: 0,
  lapFlashText: null,
  cameraMode: 'chase',
  countdownValue: -1,
  minimapDots: [],
  driftScore: 0,
  stuntScore: 0,
  rampsCleared: 0,
  isAirborne: false,
  airTime: 0,
  stuntFlashText: null,
  stuntFlashSub: null,
  stuntFlashColor: 'amber',
  comboCount: 1,
  comboPct: 0,
  ringsCollected: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const profileRef = useRef<PlayerProfile>(loadProfile());
  const phaseRef = useRef<GamePhase>('loading');

  const [profile, setProfile] = useState<PlayerProfile>(() => profileRef.current);
  const [phase, setPhase] = useState<GamePhase>('loading');
  const [loadingVisible, setLoadingVisible] = useState(true);
  const [loadingFading, setLoadingFading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(12);
  const [loadingStage, setLoadingStage] = useState('INITIALIZING 3D ENGINE');
  const [hud, setHud] = useState<RaceHudSnapshot>(INITIAL_HUD);
  const [minimapPath, setMinimapPath] = useState('');
  const [trackRamps, setTrackRamps] = useState<TrackRamp[]>([]);
  const [trackBoostPads, setTrackBoostPads] = useState<TrackBoostPad[]>([]);
  const [results, setResults] = useState<RacerResult[]>([]);
  const [creditsEarned, setCreditsEarned] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);

  // Multiplayer UI state
  const [mpRoom, setMpRoom] = useState<MultiplayerRoomState | null>(null);
  const [mpSelfId, setMpSelfId] = useState('');
  const [mpError, setMpError] = useState<string | null>(null);

  const commitProfile = useCallback((updater: (prev: PlayerProfile) => PlayerProfile) => {
    setProfile((prev) => {
      const next = updater(prev);
      profileRef.current = next;
      saveProfile(next);
      return next;
    });
  }, []);

  const syncPhase = useCallback((next: GamePhase) => {
    phaseRef.current = next;
    setPhase(next);
    engineRef.current?.setPhase(next);
    if (next === 'loading') document.body.dataset.state = 'loading';
    else if (next === 'title' || next === 'garage' || next === 'tracks' || next === 'multiplayer') {
      document.body.dataset.state = 'title';
    } else if (next === 'countdown' || next === 'playing') {
      document.body.dataset.state = 'playing';
    } else if (next === 'paused') {
      document.body.dataset.state = 'paused';
    } else if (next === 'finished') {
      document.body.dataset.state = 'gameover';
    }
  }, []);

  const fadeOutLoading = useCallback(() => {
    setLoadingFading(true);
    window.setTimeout(() => {
      setLoadingVisible(false);
      setLoadingFading(false);
    }, 500);
  }, []);

  const launchWithLoading = useCallback(
    (trackId: TrackId, onReady: () => void) => {
      setLoadingVisible(true);
      setLoadingFading(false);
      syncPhase('loading');
      setLoadingProgress(18);
      setLoadingStage('BUILDING CIRCUIT GEOMETRY');
      window.setTimeout(() => {
        engineRef.current?.loadTrack(trackId);
        setLoadingProgress(56);
        setLoadingStage('COMPILING SHADERS & MATERIALS');
      }, 160);
      window.setTimeout(() => {
        setLoadingProgress(84);
        setLoadingStage('CALIBRATING PHYSICS & AUDIO');
      }, 360);
      window.setTimeout(() => {
        setLoadingProgress(100);
        setLoadingStage('GRID READY');
        onReady();
        fadeOutLoading();
      }, 600);
    },
    [fadeOutLoading, syncPhase],
  );

  // Mount Three.js engine once inside isolated container
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const p = profileRef.current;
    const mp = new MultiplayerClient({
      onRoomUpdate: (room, selfId) => {
        setMpRoom(room);
        setMpSelfId(selfId);
        if (room) {
          engineRef.current?.loadTrack(room.trackId);
        }
      },
      onRaceStarted: (room) => {
        const currentSelf = mp.id;
        launchWithLoading(room.trackId, () => {
          engineRef.current?.startMultiplayerRace(room.trackId, room.players, currentSelf);
          syncPhase('countdown');
        });
      },
      onRemoteTelemetry: (data) => {
        engineRef.current?.applyRemoteTelemetry(data);
      },
      onPlayerLeft: (playerId) => {
        engineRef.current?.removeRemotePlayer(playerId);
      },
      onError: (msg) => setMpError(msg),
    });
    mpRef.current = mp;

    const engine = new RacingEngine(
      container,
      p.selectedTrack,
      p.upgrades,
      p.customization,
      p.cameraMode,
      p.muted,
      {
        onHudUpdate: (snap) => setHud(snap),
        onTrackLoaded: (_id, spline, features) => {
          setMinimapPath(computeTrackSvgPath(spline, 120));
          setTrackRamps(features.ramps);
          setTrackBoostPads(features.boostPads);
        },
        onTelemetryBroadcast: (data) => {
          mpRef.current?.sendTelemetry(data);
        },
        onRaceFinish: (raceResults, finishedTrackId) => {
          const playerRes = raceResults.find((r) => r.isPlayer);
          const pos = playerRes?.position ?? raceResults.length;
          const finishTime = playerRes?.finishTime ?? 0;
          const bestLap = playerRes?.bestLap ?? 0;
          const prevBest = profileRef.current.bestTimes[finishedTrackId];
          const record = !prevBest || (finishTime > 0 && finishTime < prevBest);
          const stuntBonus = Math.min(450, Math.round((playerRes?.stuntScore ?? 0) * 0.25));
          const reward = calculateRaceReward(finishedTrackId, pos, record) + stuntBonus;

          setResults(raceResults);
          setCreditsEarned(reward);
          setIsNewBest(record);

          commitProfile((prev) => {
            const bestTimes = { ...prev.bestTimes };
            if (record && finishTime > 0) bestTimes[finishedTrackId] = finishTime;
            const bestLaps = { ...prev.bestLaps };
            if (bestLap > 0 && (!bestLaps[finishedTrackId] || bestLap < bestLaps[finishedTrackId]!)) {
              bestLaps[finishedTrackId] = bestLap;
            }
            return {
              ...prev,
              credits: prev.credits + reward,
              wins: prev.wins + (pos === 1 ? 1 : 0),
              racesCompleted: prev.racesCompleted + 1,
              bestTimes,
              bestLaps,
            };
          });
          syncPhase('finished');
        },
      },
    );
    engine.setMusicConfig(p.musicEnabled, p.musicStation);
    engineRef.current = engine;

    const unlockOnce = () => {
      engineRef.current?.unlockAudio();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true, once: true });
    window.addEventListener('keydown', unlockOnce, { passive: true, once: true });

    // Boot loading progress sequence (respects ?autostart=1)
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    setLoadingProgress(38);
    setLoadingStage('GENERATING PBR TEXTURES');
    const t1 = window.setTimeout(() => {
      setLoadingProgress(76);
      setLoadingStage('TUNING SUPERCAR CHASSIS');
    }, 260);
    const t2 = window.setTimeout(() => {
      setLoadingProgress(100);
      setLoadingStage('READY TO RACE');
    }, 540);
    const t3 = window.setTimeout(() => {
      if (autostart) {
        engine.startSoloRace(p.selectedTrack);
        syncPhase('playing');
        engine.setPhase('playing');
      } else {
        syncPhase('title');
      }
      fadeOutLoading();
    }, 760);

    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      mp.dispose();
      engine.dispose();
      engineRef.current = null;
      mpRef.current = null;
    };
  }, [commitProfile, fadeOutLoading, launchWithLoading, syncPhase]);

  const handleStartSolo = useCallback(
    (trackId?: TrackId) => {
      const target = trackId ?? profileRef.current.selectedTrack;
      if (trackId) {
        commitProfile((prev) => ({ ...prev, selectedTrack: target }));
      }
      launchWithLoading(target, () => {
        engineRef.current?.startSoloRace(target);
        syncPhase('countdown');
      });
    },
    [commitProfile, launchWithLoading, syncPhase],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const cur = phaseRef.current;

      if (cur === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStartSolo();
        return;
      }

      if ((cur === 'playing' || cur === 'countdown') && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.preventDefault();
        syncPhase('paused');
        return;
      }
      if (cur === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.preventDefault();
        syncPhase('playing');
        return;
      }
      if (e.code === 'KeyC' && (cur === 'playing' || cur === 'countdown' || cur === 'paused')) {
        const nextCam = engineRef.current?.cycleCamera();
        if (nextCam) commitProfile((prev) => ({ ...prev, cameraMode: nextCam }));
      }
      if (e.code.startsWith('Digit') && (cur === 'playing' || cur === 'countdown' || cur === 'paused')) {
        const idx = Number(e.code.slice(5)) - 1;
        if (idx >= 0 && idx < CAMERA_PRESETS.length) {
          const targetCam = CAMERA_PRESETS[idx].id;
          engineRef.current?.setCameraMode(targetCam);
          commitProfile((prev) => ({ ...prev, cameraMode: targetCam }));
        }
      }
      if (e.code === 'KeyM') {
        commitProfile((prev) => {
          const muted = !prev.muted;
          engineRef.current?.setMuted(muted);
          return { ...prev, muted };
        });
      }
      if (e.code === 'KeyR' && cur === 'playing') {
        engineRef.current?.resetCarToTrack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitProfile, handleStartSolo, syncPhase]);

  const handleUpgrade = (key: UpgradeKey) => {
    const meta = UPGRADE_CATALOG.find((u) => u.key === key);
    if (!meta) return;
    const lvl = profile.upgrades[key];
    if (lvl >= MAX_UPGRADE_LEVEL) return;
    const cost = meta.costs[lvl];
    if (profile.credits < cost) return;
    commitProfile((prev) => {
      const upgrades = { ...prev.upgrades, [key]: lvl + 1 };
      engineRef.current?.updateCarConfig(upgrades, prev.customization, prev.driverName);
      return { ...prev, credits: prev.credits - cost, upgrades };
    });
  };

  const handleCustomize = (partial: Partial<CarCustomization>) => {
    commitProfile((prev) => {
      const customization = { ...prev.customization, ...partial };
      engineRef.current?.updateCarConfig(prev.upgrades, customization, prev.driverName);
      return { ...prev, customization };
    });
  };

  const handleSelectTrack = (trackId: TrackId) => {
    commitProfile((prev) => ({ ...prev, selectedTrack: trackId }));
    engineRef.current?.loadTrack(trackId);
  };

  const handleSelectCamera = (mode: CameraMode) => {
    engineRef.current?.setCameraMode(mode);
    commitProfile((prev) => ({ ...prev, cameraMode: mode }));
  };

  const handleToggleMute = () => {
    engineRef.current?.unlockAudio();
    commitProfile((prev) => {
      const muted = !prev.muted;
      engineRef.current?.setMuted(muted);
      return { ...prev, muted };
    });
  };

  const handleToggleMusic = () => {
    engineRef.current?.unlockAudio();
    commitProfile((prev) => {
      const musicEnabled = !prev.musicEnabled;
      engineRef.current?.setMusicConfig(musicEnabled, prev.musicStation);
      return { ...prev, musicEnabled };
    });
  };

  const handleCycleMusicStation = () => {
    engineRef.current?.unlockAudio();
    commitProfile((prev) => {
      const idx = MUSIC_STATIONS.findIndex((s) => s.id === prev.musicStation);
      const nextStation = MUSIC_STATIONS[(idx + 1) % MUSIC_STATIONS.length].id;
      const musicEnabled = true;
      engineRef.current?.setMusicConfig(musicEnabled, nextStation);
      return { ...prev, musicEnabled, musicStation: nextStation };
    });
  };

  const handleTouchInput = (partial: Partial<ControlInput>) => {
    engineRef.current?.setTouchInput(partial);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0e14]">
      {/* Isolated full-bleed WebGL Canvas Container (never torn down by React state) */}
      <div
        ref={mountRef}
        className="fixed inset-0 w-full h-full"
        data-testid="game-canvas-container"
      />

      {loadingVisible && (
        <LoadingScreen
          trackId={profile.selectedTrack}
          progress={loadingProgress}
          stageLabel={loadingStage}
          isFadingOut={loadingFading}
        />
      )}

      {phase === 'title' && (
        <HomeScreen
          profile={profile}
          minimapPath={minimapPath}
          onStartRace={() => handleStartSolo()}
          onOpenGarage={() => syncPhase('garage')}
          onOpenTracks={() => syncPhase('tracks')}
          onOpenMultiplayer={() => {
            setMpError(null);
            syncPhase('multiplayer');
          }}
          onSelectTrack={handleSelectTrack}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
          onCycleMusicStation={handleCycleMusicStation}
        />
      )}

      {phase === 'garage' && (
        <GarageModal
          profile={profile}
          onUpgrade={handleUpgrade}
          onCustomize={handleCustomize}
          onBack={() => syncPhase('title')}
          onRaceNow={() => handleStartSolo()}
        />
      )}

      {phase === 'tracks' && (
        <TrackSelectModal
          profile={profile}
          onSelectTrack={handleSelectTrack}
          onRaceTrack={(tid) => handleStartSolo(tid)}
          onBack={() => syncPhase('title')}
        />
      )}

      {phase === 'multiplayer' && (
        <MultiplayerModal
          profile={profile}
          room={mpRoom}
          selfId={mpSelfId}
          error={mpError}
          onDriverNameChange={(name) =>
            commitProfile((prev) => {
              engineRef.current?.updateCarConfig(prev.upgrades, prev.customization, name);
              return { ...prev, driverName: name };
            })
          }
          onCreateRoom={() => {
            setMpError(null);
            void mpRef.current
              ?.createRoom(profile.selectedTrack, profile)
              .catch((err) => setMpError(String(err.message || err)));
          }}
          onJoinRoom={(code) => {
            setMpError(null);
            void mpRef.current
              ?.joinRoom(code, profile)
              .catch((err) => setMpError(String(err.message || err)));
          }}
          onLeaveRoom={() => mpRef.current?.leaveRoom()}
          onToggleReady={(ready) => mpRef.current?.setReady(ready)}
          onSelectTrack={(tid) => mpRef.current?.setTrack(tid)}
          onStartRace={() => mpRef.current?.startRace()}
          onBack={() => syncPhase('title')}
        />
      )}

      {(phase === 'countdown' || phase === 'playing') && (
        <RaceHud
          hud={hud}
          minimapPath={minimapPath}
          ramps={trackRamps}
          boostPads={trackBoostPads}
          muted={profile.muted}
          musicEnabled={profile.musicEnabled}
          onCycleCamera={() => {
            const next = engineRef.current?.cycleCamera();
            if (next) commitProfile((prev) => ({ ...prev, cameraMode: next }));
          }}
          onSelectCamera={handleSelectCamera}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
          onResetCar={() => engineRef.current?.resetCarToTrack()}
          onPause={() => syncPhase('paused')}
          onTouchInput={handleTouchInput}
        />
      )}

      {phase === 'paused' && (
        <PauseModal
          cameraMode={hud.cameraMode}
          onResume={() => syncPhase('playing')}
          onRestart={() => handleStartSolo(profile.selectedTrack)}
          onSelectCamera={handleSelectCamera}
          onHome={() => syncPhase('title')}
        />
      )}

      {phase === 'finished' && (
        <FinishModal
          trackId={profile.selectedTrack}
          results={results}
          creditsEarned={creditsEarned}
          isNewBest={isNewBest}
          onRaceAgain={() => handleStartSolo(profile.selectedTrack)}
          onGarage={() => syncPhase('garage')}
          onHome={() => syncPhase('title')}
        />
      )}
    </div>
  );
}
