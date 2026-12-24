import type {
  CarPhysicsState,
  ComputedCarStats,
  ControlInput,
  Vec3,
} from './types';
import {
  findNearestTrackSample,
  getPointAtDistance,
  type TrackFeatures,
  type TrackSpline,
} from './trackMath';

const GEAR_RATIOS = [0, 0.2, 0.36, 0.52, 0.68, 0.84, 1.0];

export function createInitialCarState(
  id: string,
  name: string,
  spawnPos: Vec3,
  heading: number,
  sampleIdx: number,
  trackDist: number,
  lateralOffset: number,
  stats: ComputedCarStats,
  isPlayer: boolean,
  isRemote: boolean,
): CarPhysicsState {
  return {
    id,
    name,
    isPlayer,
    isRemote,
    x: spawnPos.x,
    y: spawnPos.y,
    z: spawnPos.z,
    vx: 0,
    vz: 0,
    speed: 0,
    heading,
    angularVel: 0,
    steerAngle: 0,
    wheelSpin: 0,
    gear: 1,
    rpm: 1100,
    nitro: stats.nitroCapacity,
    isNitroActive: false,
    isDrifting: false,
    slipAngle: 0,
    lateralSpeed: 0,
    pitch: 0,
    roll: 0,
    suspY: 0,
    roadTiltX: 0,
    roadTiltZ: 0,
    onTrack: true,
    onCurb: false,
    wrongWay: false,
    lastSampleIdx: sampleIdx,
    trackDist,
    lateralOffset,
    lap: 1,
    checkpointReached: 0,
    totalProgress: trackDist - 0.001, // slightly behind start line if negative start
    finished: false,
    finishTime: 0,
    currentLapStart: 0,
    bestLap: 0,
    topSpeedReached: 0,
    hitFlash: 0,
    vy: 0,
    groundY: spawnPos.y,
    airHeight: 0,
    isAirborne: false,
    airTime: 0,
    rampsCleared: 0,
    stuntScore: 0,
    boostPadCooldown: 0,
    rampCooldown: 0,
  };
}

export interface PhysicsStepResult {
  barrierImpact: number; // 0..1 intensity
  lapCompleted: boolean;
  finishedNow: boolean;
  completedLapTime: number;
  rampLaunched: boolean;
  landed: boolean;
  landingIntensity: number;
  landingAirTime: number;
  perfectLanding: boolean;
  boostPadHit: boolean;
}

export function stepCarPhysics(
  car: CarPhysicsState,
  input: ControlInput,
  stats: ComputedCarStats,
  spline: TrackSpline,
  trackGripMultiplier: number,
  totalLaps: number,
  raceTime: number,
  dt: number,
  features?: TrackFeatures,
): PhysicsStepResult {
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
  let barrierImpact = 0;
  let lapCompleted = false;
  let finishedNow = false;
  let completedLapTime = 0;
  let rampLaunched = false;
  let landed = false;
  let landingIntensity = 0;
  let landingAirTime = 0;
  let perfectLanding = false;
  let boostPadHit = false;

  if (car.boostPadCooldown > 0) car.boostPadCooldown = Math.max(0, car.boostPadCooldown - safeDt);
  if (car.rampCooldown > 0) car.rampCooldown = Math.max(0, car.rampCooldown - safeDt);

  // Forward & right unit vectors from current heading (0 = +Z)
  const sinH = Math.sin(car.heading);
  const cosH = Math.cos(car.heading);
  const fwdX = sinH;
  const fwdZ = cosH;
  const rightX = cosH;
  const rightZ = -sinH;

  // Project current world velocity onto car axes
  let vForward = car.vx * fwdX + car.vz * fwdZ;
  let vLateral = car.vx * rightX + car.vz * rightZ;

  // Track surface lookup for grip & banking
  const nearest = findNearestTrackSample(spline, car.x, car.z, car.lastSampleIdx);
  const absLat = Math.abs(nearest.lateralOffset);
  const halfW = nearest.sample.width;
  const curbEdge = halfW + 1.35;
  const barrierLimit = halfW + 4.4;

  car.onTrack = absLat <= halfW + 0.35;
  car.onCurb = absLat > halfW - 0.5 && absLat <= curbEdge;
  const offTrack = absLat > curbEdge;

  const surfaceGrip = offTrack ? 0.62 : car.onCurb ? 0.94 : 1.0;
  const effectiveGrip = stats.grip * trackGripMultiplier * surfaceGrip;

  // Smooth steering angle response
  const targetSteer = input.steer * (0.56 - Math.min(0.28, Math.abs(vForward) / 145));
  const steerResp = 1 - Math.exp(-(9.5 + stats.handling * 2.5) * safeDt);
  car.steerAngle += (targetSteer - car.steerAngle) * steerResp;

  // Nitro boost logic
  const canNitro = input.nitro && car.nitro > 1.5 && input.throttle > 0.05 && vForward > -2;
  car.isNitroActive = canNitro;
  if (canNitro) {
    car.nitro = Math.max(0, car.nitro - 28 * safeDt);
  } else {
    const driftBonus = car.isDrifting ? 14 : 0;
    car.nitro = Math.min(stats.nitroCapacity, car.nitro + (stats.nitroRegen + driftBonus) * safeDt);
  }

  // Longitudinal forces (engine torque curve + turbo + nitro + brake/reverse + drag)
  const effectiveTopSpeed = stats.topSpeedMs * (canNitro ? 1.24 : 1.0) * (offTrack ? 0.72 : 1.0);
  const speedRatio = Math.max(0, Math.abs(vForward) / Math.max(1, effectiveTopSpeed));
  const torqueFalloff = Math.max(0.22, 1.0 - speedRatio * speedRatio * 0.78);

  let longAccel = 0;
  if (input.throttle > 0) {
    if (vForward < -0.5) {
      longAccel += stats.brakePower * 1.15 * input.throttle;
    } else {
      longAccel += stats.acceleration * torqueFalloff * input.throttle;
      if (canNitro) longAccel += stats.nitroPower;
    }
  }

  if (input.brake > 0) {
    if (vForward > 0.8) {
      longAccel -= stats.brakePower * input.brake;
    } else {
      // Reverse gear
      longAccel -= 15.5 * input.brake * Math.max(0.2, 1 - Math.abs(vForward) / 22);
    }
  }

  if (input.handbrake) {
    longAccel -= Math.sign(vForward) * Math.min(Math.abs(vForward) / safeDt, 14.0);
  }

  // Aerodynamic drag & rolling resistance
  const aeroDrag = 0.0028 * vForward * Math.abs(vForward);
  const rollingRes = (offTrack ? 3.2 : 0.72) * vForward * 0.14;
  longAccel -= aeroDrag + rollingRes;

  // Slope gravity projection (tangent.y)
  const slopeDir =
    fwdX * nearest.sample.tangent.x + fwdZ * nearest.sample.tangent.z;
  const slopeAccel = -nearest.sample.tangent.y * slopeDir * 7.8;
  longAccel += slopeAccel;

  vForward += longAccel * safeDt;
  // Soft top-speed cap
  if (vForward > effectiveTopSpeed) {
    vForward += (effectiveTopSpeed - vForward) * (1 - Math.exp(-3.5 * safeDt));
  }
  if (vForward < -22) vForward = -22;

  // Yaw / steering angular dynamics
  const forwardMag = Math.abs(vForward);
  const steerFactor = Math.min(1, forwardMag / 7.5) * (vForward >= -0.2 ? 1 : -1);
  const handbrakeTurn = input.handbrake ? 1.55 : 1.0;
  const desiredYawRate =
    -car.steerAngle *
    (2.55 + stats.handling * 0.65) *
    steerFactor *
    handbrakeTurn *
    (1 - Math.min(0.45, forwardMag / 160));

  const yawDamp = 1 - Math.exp(-(input.handbrake ? 5.2 : 9.0) * safeDt);
  car.angularVel += (desiredYawRate - car.angularVel) * yawDamp;
  car.heading += car.angularVel * safeDt;

  // Lateral tire friction (Pacejka-inspired grip vs drift slip)
  const gripStiffness = (input.handbrake ? 2.4 : 8.2) * effectiveGrip;
  const maxLatForce = (input.handbrake ? 14 : 38) * effectiveGrip;
  const desiredLatCounter = Math.max(-maxLatForce, Math.min(maxLatForce, -vLateral * gripStiffness));
  vLateral += desiredLatCounter * safeDt;

  // Gentle cornering slip so turns feel alive and driftable
  if (Math.abs(car.steerAngle) > 0.1 && forwardMag > 16) {
    vLateral += car.steerAngle * forwardMag * (input.handbrake ? 0.42 : 0.11) * safeDt;
  }

  // Recompute world velocity after heading update
  const newSinH = Math.sin(car.heading);
  const newCosH = Math.cos(car.heading);
  car.vx = vForward * newSinH + vLateral * newCosH;
  car.vz = vForward * newCosH - vLateral * newSinH;

  // Integrate position
  car.x += car.vx * safeDt;
  car.z += car.vz * safeDt;

  // Re-project against track spline after moving
  const after = findNearestTrackSample(spline, car.x, car.z, nearest.sampleIdx);
  car.lastSampleIdx = after.sampleIdx;
  car.lateralOffset = after.lateralOffset;

  // Soft/deflecting guardrail collision keeps cars sliding along the circuit instead of pinning/stopping
  if (Math.abs(after.lateralOffset) > barrierLimit) {
    const sign = Math.sign(after.lateralOffset);
    const excess = Math.abs(after.lateralOffset) - barrierLimit;
    car.x -= after.sample.right.x * sign * excess;
    car.z -= after.sample.right.z * sign * excess;

    const normalSpeed = car.vx * after.sample.right.x * sign + car.vz * after.sample.right.z * sign;
    if (normalSpeed > 0) {
      barrierImpact = Math.min(1, normalSpeed / 22);
      // Bounce outward component back gently while preserving tangent forward momentum
      const bounce = normalSpeed > 6 ? 1.24 : 1.05;
      car.vx -= after.sample.right.x * sign * normalSpeed * bounce;
      car.vz -= after.sample.right.z * sign * normalSpeed * bounce;

      // Mild tangent scrape damping (avoid gluing cars dead to the guardrail)
      const tx = after.sample.tangent.x;
      const tz = after.sample.tangent.z;
      const tanSpeed = car.vx * tx + car.vz * tz;
      car.vx -= tx * tanSpeed * 0.04;
      car.vz -= tz * tanSpeed * 0.04;

      // Deflect nose slightly along the barrier when hitting at a steep angle
      const noseIntoWall = newSinH * after.sample.right.x * sign + newCosH * after.sample.right.z * sign;
      if (noseIntoWall > 0.15) {
        const trackHeading = Math.atan2(tx, tz);
        let hDiff = trackHeading - car.heading;
        while (hDiff > Math.PI) hDiff -= Math.PI * 2;
        while (hDiff < -Math.PI) hDiff += Math.PI * 2;
        car.heading += hDiff * Math.min(0.32, safeDt * (3.5 + noseIntoWall * 4.5));
        car.angularVel *= 0.65;
      }

      car.hitFlash = Math.max(car.hitFlash, barrierImpact * 0.85);
    }
    car.lateralOffset = sign * barrierLimit;
  }

  // Align Y cleanly to road surface height + 3D stunt ramps & airborne arc
  const roadGroundY = after.groundY;
  car.groundY = roadGroundY;
  let onRampSurface = false;
  let rampPitch = 0;

  if (features) {
    // 1. Check 6 Turbo Boost Pads (when grounded or grazing low)
    if (car.boostPadCooldown <= 0 && car.airHeight < 0.85) {
      for (let i = 0; i < features.boostPads.length; i++) {
        const pad = features.boostPads[i];
        const dx = car.x - pad.x;
        const dz = car.z - pad.z;
        const localS = dx * pad.tangentX + dz * pad.tangentZ;
        const localL = dx * pad.rightX + dz * pad.rightZ;
        if (Math.abs(localS) <= pad.length * 0.55 && Math.abs(localL) <= pad.width * 0.58) {
          boostPadHit = true;
          car.boostPadCooldown = 1.15;
          vForward = Math.min(stats.topSpeedMs * 1.38, Math.max(vForward + 15, 42));
          car.vx = vForward * newSinH + vLateral * newCosH;
          car.vz = vForward * newCosH - vLateral * newSinH;
          car.nitro = Math.min(stats.nitroCapacity, car.nitro + stats.nitroCapacity * 0.3);
          car.stuntScore += 100;
          car.hitFlash = Math.max(car.hitFlash, 0.35);
          break;
        }
      }
    }

    // 2. Check 8 Stunt Ramps (wedge climb + launch at lip — only while not already airborne)
    if (!car.isAirborne) {
      for (let i = 0; i < features.ramps.length; i++) {
        const ramp = features.ramps[i];
        const dx = car.x - ramp.x;
        const dz = car.z - ramp.z;
        const localS = dx * ramp.tangentX + dz * ramp.tangentZ;
        const localL = dx * ramp.rightX + dz * ramp.rightZ;
        if (Math.abs(localS) <= ramp.length * 0.52 && Math.abs(localL) <= ramp.width * 0.52) {
          const u = Math.max(0, Math.min(1, (localS + ramp.length * 0.5) / ramp.length));
          const deckH = u * ramp.height;
          if (car.airHeight <= deckH + 0.65) {
            const goingForward =
              vForward * (newSinH * ramp.tangentX + newCosH * ramp.tangentZ) > 3.5;
            car.airHeight = deckH;
            onRampSurface = true;
            rampPitch = -Math.atan2(ramp.height, ramp.length);
            if (u >= 0.78 && goingForward && car.rampCooldown <= 0) {
              const slopeRatio = ramp.height / ramp.length;
              car.vy = Math.min(18.5, Math.max(9.2, vForward * slopeRatio * 1.48));
              car.isAirborne = true;
              car.airTime = 0.01;
              car.rampCooldown = 0.85;
              car.rampsCleared += 1;
              rampLaunched = true;
              onRampSurface = false;
            } else {
              car.vy = 0;
            }
          }
          break;
        }
      }
    }
  }

  if (car.isAirborne) {
    car.vy -= 26.0 * safeDt;
    car.airHeight += car.vy * safeDt;
    car.airTime += safeDt;
    if (car.airHeight <= 0) {
      landingAirTime = car.airTime;
      landingIntensity = Math.min(1, Math.abs(car.vy) / 18);
      car.airHeight = 0;
      car.vy = 0;
      car.isAirborne = false;
      landed = true;
      const alignNow = newSinH * after.sample.tangent.x + newCosH * after.sample.tangent.z;
      if (landingAirTime >= 0.35 && alignNow > 0.72) {
        perfectLanding = true;
        const pts = Math.round(landingAirTime * 220);
        car.stuntScore += pts;
        car.nitro = Math.min(stats.nitroCapacity, car.nitro + stats.nitroCapacity * 0.22);
        vForward = Math.min(stats.topSpeedMs * 1.32, vForward + 6.0);
        car.vx = vForward * newSinH + vLateral * newCosH;
        car.vz = vForward * newCosH - vLateral * newSinH;
      } else if (landingAirTime >= 0.25) {
        car.stuntScore += Math.round(landingAirTime * 110);
      }
      car.airTime = 0;
    }
  } else if (!onRampSurface && car.airHeight > 0) {
    // Smoothly drop if rolling off the side of a ramp without hitting launch speed
    car.vy -= 26.0 * safeDt;
    car.airHeight = Math.max(0, car.airHeight + car.vy * safeDt);
    if (car.airHeight === 0) car.vy = 0;
  }

  const targetY = roadGroundY + car.airHeight;
  car.y = onRampSurface || car.isAirborne
    ? targetY
    : car.y + (targetY - car.y) * (1 - Math.exp(-22 * safeDt));

  // Road pitch & bank alignment
  const targetTiltX = car.isAirborne
    ? Math.max(-0.26, Math.min(0.32, -car.vy * 0.022))
    : onRampSurface
      ? rampPitch
      : -after.sample.tangent.y * (newSinH * after.sample.tangent.x + newCosH * after.sample.tangent.z);
  const targetTiltZ = car.isAirborne
    ? 0
    : after.sample.bank * (newSinH * after.sample.tangent.x + newCosH * after.sample.tangent.z);
  car.roadTiltX += (targetTiltX - car.roadTiltX) * (1 - Math.exp(-12 * safeDt));
  car.roadTiltZ += (targetTiltZ - car.roadTiltZ) * (1 - Math.exp(-12 * safeDt));

  // Dynamic suspension weight transfer (pitch on accel/brake, roll on cornering)
  const targetPitch = car.isAirborne ? 0 : Math.max(-0.075, Math.min(0.085, -longAccel * 0.0018));
  const targetRoll = car.isAirborne
    ? 0
    : Math.max(
        -0.095,
        Math.min(0.095, -car.angularVel * Math.min(1.4, forwardMag / 34) * (0.048 / Math.max(0.85, stats.handling * 0.9))),
      );
  car.pitch += (targetPitch - car.pitch) * (1 - Math.exp(-10 * safeDt));
  car.roll += (targetRoll - car.roll) * (1 - Math.exp(-10 * safeDt));
  car.suspY = car.isAirborne || onRampSurface
    ? 0
    : car.onCurb
      ? Math.sin(car.wheelSpin * 2.2) * 0.032
      : offTrack
        ? Math.sin(car.wheelSpin * 3.1) * 0.045
        : 0;

  // Derived telemetry
  car.speed = vForward;
  car.lateralSpeed = vLateral;
  car.slipAngle = !car.isAirborne && forwardMag > 3 ? Math.atan2(vLateral, Math.max(2, Math.abs(vForward))) : 0;
  car.isDrifting =
    !car.isAirborne &&
    forwardMag > 14 &&
    (Math.abs(car.slipAngle) > 0.22 || (input.handbrake && Math.abs(car.steerAngle) > 0.08));
  car.wheelSpin += (vForward / 0.36) * safeDt;
  if (vForward * 3.6 > car.topSpeedReached) car.topSpeedReached = vForward * 3.6;
  if (car.hitFlash > 0) car.hitFlash = Math.max(0, car.hitFlash - safeDt * 4);

  // Automatic 6-speed gearbox & RPM curve
  if (vForward < -0.6) {
    car.gear = -1;
    car.rpm = 1800 + Math.min(5800, Math.abs(vForward) * 260);
  } else {
    const ratio = Math.max(0, Math.min(1.12, vForward / Math.max(1, stats.topSpeedMs)));
    let gear = 1;
    for (let g = 1; g <= 6; g++) {
      if (ratio >= GEAR_RATIOS[g - 1] * 0.92) gear = g;
    }
    const lowR = GEAR_RATIOS[gear - 1];
    const highR = GEAR_RATIOS[gear];
    const gearSpan = Math.max(0.08, highR - lowR);
    const inGear = Math.max(0, Math.min(1.12, (ratio - lowR) / gearSpan));
    car.gear = gear;
    car.rpm = Math.round(Math.min(8600, 1400 + inGear * 6900 + (canNitro ? 380 : 0)));
  }

  // Wrong-way check against spline tangent
  const align = newSinH * after.sample.tangent.x + newCosH * after.sample.tangent.z;
  car.wrongWay = align < -0.35 && forwardMag > 4;

  // Lap & checkpoint progression (prevents reverse-lap cheating)
  const prevDist = car.trackDist;
  const newDist = after.sample.dist;
  const quarter = Math.floor((newDist / spline.totalLength) * 4);
  if (quarter === car.checkpointReached + 1 || (car.checkpointReached === 0 && quarter === 1)) {
    car.checkpointReached = quarter;
  }

  // Crossing start/finish line forward
  if (
    prevDist > spline.totalLength * 0.78 &&
    newDist < spline.totalLength * 0.22 &&
    car.checkpointReached >= 2
  ) {
    completedLapTime = Math.max(1, raceTime - car.currentLapStart);
    if (car.bestLap === 0 || completedLapTime < car.bestLap) {
      car.bestLap = completedLapTime;
    }
    car.currentLapStart = raceTime;
    car.checkpointReached = 0;
    lapCompleted = true;

    if (car.lap >= totalLaps && !car.finished) {
      car.finished = true;
      car.finishTime = raceTime;
      finishedNow = true;
    } else if (!car.finished) {
      car.lap += 1;
    }
  }

  car.trackDist = newDist;
  // Continuous monotonic progress (handle cars starting just behind finish line)
  const effectiveDist =
    car.lap === 1 && car.checkpointReached === 0 && newDist > spline.totalLength * 0.85
      ? newDist - spline.totalLength
      : newDist;
  car.totalProgress = (car.lap - 1) * spline.totalLength + effectiveDist;

  return {
    barrierImpact,
    lapCompleted,
    finishedNow,
    completedLapTime,
    rampLaunched,
    landed,
    landingIntensity,
    landingAirTime,
    perfectLanding,
    boostPadHit,
  };
}

export function resolveCarCollision(a: CarPhysicsState, b: CarPhysicsState): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const minDist = 2.65;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist || distSq < 0.0001) return 0;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minDist - dist;

  // Separate cars evenly
  const sep = overlap * 0.52;
  a.x -= nx * sep;
  a.z -= nz * sep;
  b.x += nx * sep;
  b.z += nz * sep;

  // Relative velocity along collision normal
  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const velAlongNormal = rvx * nx + rvz * nz;
  if (velAlongNormal > 0) return 0;

  const restitution = 0.38;
  const impulse = (-(1 + restitution) * velAlongNormal) * 0.5;
  a.vx -= nx * impulse;
  a.vz -= nz * impulse;
  b.vx += nx * impulse;
  b.vz += nz * impulse;

  const intensity = Math.min(1, Math.abs(velAlongNormal) / 18);
  a.hitFlash = Math.max(a.hitFlash, intensity * 0.85);
  b.hitFlash = Math.max(b.hitFlash, intensity * 0.85);
  return intensity;
}

export function computeAiInput(
  car: CarPhysicsState,
  spline: TrackSpline,
  skill: number,
  laneBias: number,
  playerProgress: number,
  enableRubberBand = true,
): ControlInput {
  const lookAhead = 14 + Math.min(26, Math.max(0, car.speed) * 0.54);
  const targetPoint = getPointAtDistance(spline, car.trackDist + lookAhead, laneBias);
  const farSample = getPointAtDistance(spline, car.trackDist + lookAhead * 1.85, laneBias);

  const dx = targetPoint.pos.x - car.x;
  const dz = targetPoint.pos.z - car.z;
  const desiredHeading = Math.atan2(dx, dz);

  let angleDiff = desiredHeading - car.heading;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  // Heading increases counter-clockwise (+X left when facing +Z), while steer is -1=left, +1=right
  let steer = Math.max(-1, Math.min(1, -angleDiff * 2.45));

  // Corner curvature braking preview
  const curv = Math.max(Math.abs(targetPoint.sample.curvature), Math.abs(farSample.sample.curvature));
  const safeCornerSpeed = curv > 0.01 ? Math.min(72, Math.max(24, 1.35 / curv)) : 95;

  // Mild rubber-banding so races remain thrilling & competitive
  let pace = skill;
  if (enableRubberBand) {
    const gap = playerProgress - car.totalProgress;
    if (gap > 90) pace = Math.min(1.08, skill + 0.08);
    else if (gap < -120) pace = Math.max(0.76, skill - 0.1);
  }

  let throttle = Math.min(1, pace);
  let brake = 0;
  let handbrake = false;

  // Recovery if pinned sideways/backwards at low speed near a barrier
  const nearWall = Math.abs(car.lateralOffset) > spline.defaultHalfWidth + 1.8;
  if (Math.abs(angleDiff) > 1.55 && Math.abs(car.speed) < 6 && nearWall) {
    throttle = 0;
    brake = 0.85;
    // In reverse yaw reverses, so flip steer to swing nose back toward desiredHeading
    steer = angleDiff > 0 ? 1 : -1;
    return { throttle, brake, steer, handbrake: false, nitro: false };
  }

  if (car.speed > safeCornerSpeed * pace * 1.08) {
    throttle = 0.25;
    brake = Math.min(0.85, (car.speed - safeCornerSpeed) / 28);
  }
  if (Math.abs(angleDiff) > 0.9 && car.speed > 18) {
    throttle = 0.45;
    brake = 0.35;
    handbrake = true;
  }

  const straightEnough = Math.abs(angleDiff) < 0.1 && curv < 0.008;
  const nitro = straightEnough && car.nitro > 45 && car.speed > 30;

  return { throttle, brake, steer, handbrake, nitro };
}
