import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRACK_CONTROL_POINTS,
  TRACK_META,
  TRACK_ORDER,
  computeCarStats,
  DEFAULT_UPGRADES,
  calculateRaceReward,
  formatRaceTime,
} from './config';
import {
  buildTrackFeatures,
  buildTrackSpline,
  findNearestTrackSample,
  getPointAtDistance,
  computeTrackSvgPath,
} from './trackMath';
import {
  createInitialCarState,
  stepCarPhysics,
  resolveCarCollision,
  computeAiInput,
} from './physics';

test('all circuits build valid closed splines with positive lengths', () => {
  assert.ok(TRACK_ORDER.length >= 21, `Expected at least 21 circuits, got ${TRACK_ORDER.length}`);
  assert.ok(TRACK_ORDER.includes('shizuoka_fuji'), 'Catalog should include Japan Shizuoka Fuji circuit');
  for (const id of TRACK_ORDER) {
    const spline = buildTrackSpline(TRACK_CONTROL_POINTS[id], TRACK_META[id].roadWidth, 320);
    assert.ok(spline.totalLength > 800, `${id} should have realistic length, got ${spline.totalLength}`);
    assert.equal(spline.samples.length, 320);
    const svgPath = computeTrackSvgPath(spline, 120);
    assert.ok(svgPath.startsWith('M') && svgPath.endsWith('Z'));
  }
});

test('nearest sample projection recovers lateral offset accurately', () => {
  const spline = buildTrackSpline(TRACK_CONTROL_POINTS.solara, 11.5, 300);
  const pt = getPointAtDistance(spline, 180, 4.2);
  const found = findNearestTrackSample(spline, pt.pos.x, pt.pos.z, -1);
  assert.ok(Math.abs(found.lateralOffset - 4.2) < 1.2, `Expected ~4.2, got ${found.lateralOffset}`);
});

test('upgrades monotonically improve top speed, accel, grip, brakes, handling, and nitro', () => {
  const base = computeCarStats(DEFAULT_UPGRADES);
  const maxed = computeCarStats({
    engine: 5,
    turbo: 5,
    tires: 5,
    brakes: 5,
    suspension: 5,
    nitro: 5,
  });
  assert.ok(maxed.topSpeedMs > base.topSpeedMs);
  assert.ok(maxed.acceleration > base.acceleration);
  assert.ok(maxed.grip > base.grip);
  assert.ok(maxed.brakePower > base.brakePower);
  assert.ok(maxed.handling > base.handling);
  assert.ok(maxed.nitroCapacity > base.nitroCapacity);
  assert.ok(maxed.overall > base.overall);
});

test('vehicle accelerates forward under throttle and nitro increases speed further', () => {
  const spline = buildTrackSpline(TRACK_CONTROL_POINTS.solara, 11.5, 300);
  const stats = computeCarStats(DEFAULT_UPGRADES);
  const start = getPointAtDistance(spline, 20, 0);

  const carA = createInitialCarState('a', 'A', start.pos, start.heading, 0, 20, 0, stats, true, false);
  const carB = createInitialCarState('b', 'B', start.pos, start.heading, 0, 20, 0, stats, true, false);

  for (let i = 0; i < 60; i++) {
    stepCarPhysics(
      carA,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
      stats,
      spline,
      1,
      3,
      i * 0.03,
      0.03,
    );
    stepCarPhysics(
      carB,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: true },
      stats,
      spline,
      1,
      3,
      i * 0.03,
      0.03,
    );
  }

  assert.ok(carA.speed > 15, `Expected carA moving forward, got ${carA.speed}`);
  assert.ok(carB.speed > carA.speed, `Expected nitro carB faster than carA`);
  assert.ok(carB.nitro < stats.nitroCapacity, 'Nitro should deplete while active');
});

test('steering and handbrake induce yaw and drift slip angle', () => {
  const spline = buildTrackSpline(TRACK_CONTROL_POINTS.solara, 11.5, 300);
  const stats = computeCarStats(DEFAULT_UPGRADES);
  const start = getPointAtDistance(spline, 20, 0);
  const car = createInitialCarState('a', 'A', start.pos, start.heading, 0, 20, 0, stats, true, false);
  car.vx = Math.sin(car.heading) * 35;
  car.vz = Math.cos(car.heading) * 35;
  car.speed = 35;
  const startHeading = car.heading;

  for (let i = 0; i < 20; i++) {
    stepCarPhysics(
      car,
      { throttle: 0.7, brake: 0, steer: 1, handbrake: true, nitro: false },
      stats,
      spline,
      1,
      3,
      i * 0.025,
      0.025,
    );
  }

  assert.ok(Math.abs(car.heading - startHeading) > 0.15, 'Heading should turn under steering + handbrake');
});

test('car-to-car collision separates overlapping vehicles and produces impact intensity', () => {
  const spline = buildTrackSpline(TRACK_CONTROL_POINTS.solara, 11.5, 300);
  const stats = computeCarStats(DEFAULT_UPGRADES);
  const p = getPointAtDistance(spline, 50, 0);
  const a = createInitialCarState('a', 'A', p.pos, p.heading, 0, 50, 0, stats, true, false);
  const b = createInitialCarState('b', 'B', { x: p.pos.x + 1.0, y: p.pos.y, z: p.pos.z }, p.heading, 0, 50, 1, stats, false, false);
  a.vx = 10;
  b.vx = -5;

  const intensity = resolveCarCollision(a, b);
  assert.ok(intensity > 0.2, 'Collision should report positive impact intensity');
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  assert.ok(dist >= 2.6, `Cars should be separated, got ${dist}`);
});

test('AI driver generates valid bounded control inputs and rewards format cleanly', () => {
  const spline = buildTrackSpline(TRACK_CONTROL_POINTS.kurogane, 11, 300);
  const stats = computeCarStats(DEFAULT_UPGRADES);
  const p = getPointAtDistance(spline, 60, 0);
  const ai = createInitialCarState('ai', 'AI', p.pos, p.heading, 0, 60, 0, stats, false, false);
  const input = computeAiInput(ai, spline, 0.95, 0, 50);
  assert.ok(input.throttle >= 0 && input.throttle <= 1);
  assert.ok(input.steer >= -1 && input.steer <= 1);
  assert.ok(calculateRaceReward('solara', 1, true) > calculateRaceReward('solara', 3, false));
  assert.equal(formatRaceTime(75.234), '1:15.234');
});

test('AI rivals steer accurately around all 20 tracks without getting stuck', () => {
  const stats = computeCarStats({ engine: 2, turbo: 2, tires: 2, brakes: 2, suspension: 2, nitro: 2 });
  for (const id of TRACK_ORDER) {
    const meta = TRACK_META[id];
    const spline = buildTrackSpline(TRACK_CONTROL_POINTS[id], meta.roadWidth, 420);
    const dist = spline.totalLength - 16;
    const pt = getPointAtDistance(spline, dist, 1.5);
    const sIdx = spline.samples.indexOf(pt.sample);
    const ai = createInitialCarState('ai', 'AI', pt.pos, pt.heading, sIdx, dist, 1.5, stats, false, false);
    let stuckTicks = 0;

    for (let i = 0; i < 1000; i++) {
      const input = computeAiInput(ai, spline, 0.95, 1.5, ai.totalProgress, false);
      stepCarPhysics(ai, input, stats, spline, meta.gripMultiplier, meta.laps, i * 0.03, 0.03);
      if (i > 60 && Math.abs(ai.speed) < 3) stuckTicks++;
    }

    assert.equal(stuckTicks, 0, `${id} AI should never stall or get stuck on a barrier`);
    assert.ok(ai.totalProgress > 900, `${id} AI should advance cleanly around the track, got ${ai.totalProgress}`);
  }
});

test('all 20 tracks generate 8 stunt ramps and 6 turbo boost pads', () => {
  for (const id of TRACK_ORDER) {
    const spline = buildTrackSpline(TRACK_CONTROL_POINTS[id], TRACK_META[id].roadWidth, 400);
    const features = buildTrackFeatures(spline);
    assert.equal(features.ramps.length, 8, `${id} should have exactly 8 ramps`);
    assert.equal(features.boostPads.length, 6, `${id} should have exactly 6 boost pads`);
    for (const r of features.ramps) {
      assert.ok(r.nx >= 0 && r.nx <= 1 && r.nz >= 0 && r.nz <= 1);
      assert.ok(r.height >= 2.0 && r.length >= 10);
    }
  }
});

test('driving onto a ramp launches car airborne, lands smoothly, and boost pad surges speed', () => {
  const spline = buildTrackSpline(TRACK_CONTROL_POINTS.solara, TRACK_META.solara.roadWidth, 400);
  const features = buildTrackFeatures(spline);
  const stats = computeCarStats(DEFAULT_UPGRADES);

  // Test turbo boost pad
  const pad = features.boostPads[0];
  const padCar = createInitialCarState(
    'p',
    'P',
    { x: pad.x, y: pad.y, z: pad.z },
    pad.heading,
    0,
    pad.dist,
    pad.lateralOffset,
    stats,
    true,
    false,
  );
  padCar.vx = pad.tangentX * 20;
  padCar.vz = pad.tangentZ * 20;
  padCar.speed = 20;
  padCar.nitro = 20;
  const padRes = stepCarPhysics(
    padCar,
    { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
    stats,
    spline,
    1,
    3,
    1,
    0.03,
    features,
  );
  assert.ok(padRes.boostPadHit, 'Car crossing boost pad should trigger boostPadHit');
  assert.ok(padCar.speed > 34, `Boost pad should surge speed, got ${padCar.speed}`);
  assert.ok(padCar.nitro > 20, 'Boost pad should refill nitro');

  // Test stunt ramp launch & touchdown
  const ramp = features.ramps[0];
  const entryX = ramp.x - ramp.tangentX * (ramp.length * 0.45);
  const entryZ = ramp.z - ramp.tangentZ * (ramp.length * 0.45);
  const rampCar = createInitialCarState(
    'r',
    'R',
    { x: entryX, y: ramp.y, z: entryZ },
    ramp.heading,
    0,
    ramp.dist - ramp.length * 0.45,
    ramp.lateralOffset,
    stats,
    true,
    false,
  );
  rampCar.vx = ramp.tangentX * 45;
  rampCar.vz = ramp.tangentZ * 45;
  rampCar.speed = 45;

  let launched = false;
  let landed = false;
  let maxAir = 0;
  for (let i = 0; i < 80; i++) {
    const res = stepCarPhysics(
      rampCar,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
      stats,
      spline,
      1,
      3,
      2 + i * 0.03,
      0.03,
      features,
    );
    if (res.rampLaunched) launched = true;
    if (res.landed) landed = true;
    if (rampCar.airHeight > maxAir) maxAir = rampCar.airHeight;
  }

  assert.ok(launched, 'Car hitting ramp at speed should launch airborne');
  assert.ok(maxAir > 3.5, `Car should gain noticeable air height, got ${maxAir}`);
  assert.ok(landed, 'Airborne car should land cleanly back on the road');
  assert.ok(rampCar.stuntScore > 0, 'Landing a jump should award stunt points');
});

test('AI rivals complete all 20 tracks cleanly with 8 ramps and 6 boost pads active', () => {
  const stats = computeCarStats({ engine: 2, turbo: 2, tires: 2, brakes: 2, suspension: 2, nitro: 2 });
  for (const id of TRACK_ORDER) {
    const meta = TRACK_META[id];
    const spline = buildTrackSpline(TRACK_CONTROL_POINTS[id], meta.roadWidth, 400);
    const features = buildTrackFeatures(spline);
    const dist = spline.totalLength - 16;
    const pt = getPointAtDistance(spline, dist, 0);
    const sIdx = spline.samples.indexOf(pt.sample);
    const ai = createInitialCarState('ai', 'AI', pt.pos, pt.heading, sIdx, dist, 0, stats, false, false);
    let stuckTicks = 0;

    for (let i = 0; i < 1000; i++) {
      const input = computeAiInput(ai, spline, 0.95, 0, ai.totalProgress, false);
      stepCarPhysics(ai, input, stats, spline, meta.gripMultiplier, meta.laps, i * 0.03, 0.03, features);
      if (i > 60 && Math.abs(ai.speed) < 3) stuckTicks++;
    }

    assert.equal(stuckTicks, 0, `${id} AI should never stall with ramps active`);
    assert.ok(ai.totalProgress > 900, `${id} AI should race cleanly over ramps`);
  }
});
