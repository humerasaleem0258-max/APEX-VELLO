import type { TrackBoostPad, TrackControlPoint, TrackRamp, TrackSample, Vec3 } from './types';

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export interface TrackSpline {
  samples: TrackSample[];
  totalLength: number;
  defaultHalfWidth: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number };
}

export function buildTrackSpline(
  controlPoints: TrackControlPoint[],
  defaultHalfWidth: number,
  sampleCount = 420,
): TrackSpline {
  const n = controlPoints.length;
  const raw: { pos: Vec3; bank: number; width: number }[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const u = (i / sampleCount) * n;
    const idx = Math.floor(u);
    const localT = u - idx;

    const p0 = controlPoints[(idx - 1 + n) % n];
    const p1 = controlPoints[idx % n];
    const p2 = controlPoints[(idx + 1) % n];
    const p3 = controlPoints[(idx + 2) % n];

    raw.push({
      pos: {
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
        y: catmullRom(p0.y, p1.y, p2.y, p3.y, localT),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, localT),
      },
      bank: catmullRom(p0.bank ?? 0, p1.bank ?? 0, p2.bank ?? 0, p3.bank ?? 0, localT),
      width: catmullRom(
        p0.width ?? defaultHalfWidth,
        p1.width ?? defaultHalfWidth,
        p2.width ?? defaultHalfWidth,
        p3.width ?? defaultHalfWidth,
        localT,
      ),
    });
  }

  let totalLength = 0;
  const dists: number[] = [0];
  for (let i = 1; i < sampleCount; i++) {
    const a = raw[i - 1].pos;
    const b = raw[i].pos;
    totalLength += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    dists.push(totalLength);
  }
  const closingDist = Math.hypot(
    raw[0].pos.x - raw[sampleCount - 1].pos.x,
    raw[0].pos.y - raw[sampleCount - 1].pos.y,
    raw[0].pos.z - raw[sampleCount - 1].pos.z,
  );
  totalLength += closingDist;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const samples: TrackSample[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const prev = raw[(i - 1 + sampleCount) % sampleCount].pos;
    const curr = raw[i].pos;
    const next = raw[(i + 1) % sampleCount].pos;

    const tangent = normalize3({
      x: next.x - prev.x,
      y: next.y - prev.y,
      z: next.z - prev.z,
    });

    const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
    const flatRight = normalize3(cross3(tangent, worldUp));
    const bank = raw[i].bank;
    const cosB = Math.cos(bank);
    const sinB = Math.sin(bank);
    const baseUp = normalize3(cross3(flatRight, tangent));

    const right = normalize3({
      x: flatRight.x * cosB + baseUp.x * sinB,
      y: flatRight.y * cosB + baseUp.y * sinB,
      z: flatRight.z * cosB + baseUp.z * sinB,
    });
    const up = normalize3(cross3(right, tangent));

    // Signed horizontal curvature for AI corner braking & telemetry
    const d1x = curr.x - prev.x;
    const d1z = curr.z - prev.z;
    const d2x = next.x - curr.x;
    const d2z = next.z - curr.z;
    const len1 = Math.hypot(d1x, d1z) || 1;
    const len2 = Math.hypot(d2x, d2z) || 1;
    const cross = (d1x * d2z - d1z * d2x) / (len1 * len2);
    const curvature = cross / Math.max(0.5, (len1 + len2) * 0.5);

    minX = Math.min(minX, curr.x);
    maxX = Math.max(maxX, curr.x);
    minZ = Math.min(minZ, curr.z);
    maxZ = Math.max(maxZ, curr.z);
    minY = Math.min(minY, curr.y);
    maxY = Math.max(maxY, curr.y);

    samples.push({
      t: i / sampleCount,
      dist: dists[i],
      pos: curr,
      tangent,
      right,
      up,
      width: raw[i].width,
      bank,
      curvature,
    });
  }

  return {
    samples,
    totalLength,
    defaultHalfWidth,
    bounds: { minX, maxX, minZ, maxZ, minY, maxY },
  };
}

export function getSampleAtDistance(spline: TrackSpline, dist: number): TrackSample {
  const { samples, totalLength } = spline;
  let d = dist % totalLength;
  if (d < 0) d += totalLength;

  // Binary search on monotonically increasing dist
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].dist <= d) lo = mid;
    else hi = mid - 1;
  }
  return samples[lo];
}

export function getPointAtDistance(
  spline: TrackSpline,
  dist: number,
  lateralOffset = 0,
): { pos: Vec3; tangent: Vec3; right: Vec3; up: Vec3; heading: number; sample: TrackSample } {
  const sample = getSampleAtDistance(spline, dist);
  const pos: Vec3 = {
    x: sample.pos.x + sample.right.x * lateralOffset,
    y: sample.pos.y + sample.right.y * lateralOffset,
    z: sample.pos.z + sample.right.z * lateralOffset,
  };
  const heading = Math.atan2(sample.tangent.x, sample.tangent.z);
  return { pos, tangent: sample.tangent, right: sample.right, up: sample.up, heading, sample };
}

export interface NearestTrackResult {
  sampleIdx: number;
  sample: TrackSample;
  lateralOffset: number; // signed (+right)
  distSqXZ: number;
  groundY: number;
}

export function findNearestTrackSample(
  spline: TrackSpline,
  x: number,
  z: number,
  hintIdx = -1,
): NearestTrackResult {
  const samples = spline.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIdx >= 0 && hintIdx < n) {
    // Search local window first for O(1) per-frame tracking
    const windowSize = 26;
    for (let offset = -windowSize; offset <= windowSize; offset++) {
      const i = (hintIdx + offset + n) % n;
      const p = samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  // Fallback full scan if far from hint (e.g. respawn or large jump)
  if (bestDistSq > 900 || hintIdx < 0) {
    for (let i = 0; i < n; i++) {
      const p = samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const s = samples[bestIdx];
  const dx = x - s.pos.x;
  const dz = z - s.pos.z;
  const lateralOffset = dx * s.right.x + dz * s.right.z;
  const groundY = s.pos.y + lateralOffset * (s.right.y / Math.max(0.5, Math.hypot(s.right.x, s.right.z)));

  return {
    sampleIdx: bestIdx,
    sample: s,
    lateralOffset,
    distSqXZ: bestDistSq,
    groundY,
  };
}

export function normalizeTrackPoint(
  spline: TrackSpline,
  x: number,
  z: number,
): { nx: number; nz: number } {
  const { minX, maxX, minZ, maxZ } = spline.bounds;
  const pad = 28;
  const spanX = maxX - minX + pad * 2;
  const spanZ = maxZ - minZ + pad * 2;
  const span = Math.max(spanX, spanZ);
  const offsetX = (span - spanX) * 0.5;
  const offsetZ = (span - spanZ) * 0.5;
  return {
    nx: (x - minX + pad + offsetX) / span,
    nz: (z - minZ + pad + offsetZ) / span,
  };
}

export function computeTrackSvgPath(spline: TrackSpline, size = 120): string {
  const step = Math.max(1, Math.floor(spline.samples.length / 80));
  const pts: string[] = [];
  for (let i = 0; i < spline.samples.length; i += step) {
    const s = spline.samples[i];
    const { nx, nz } = normalizeTrackPoint(spline, s.pos.x, s.pos.z);
    const px = (nx * size).toFixed(1);
    const py = (nz * size).toFixed(1);
    pts.push(`${i === 0 ? 'M' : 'L'}${px},${py}`);
  }
  pts.push('Z');
  return pts.join(' ');
}

export interface TrackFeatures {
  ramps: TrackRamp[];
  boostPads: TrackBoostPad[];
}

export function buildTrackFeatures(spline: TrackSpline): TrackFeatures {
  const totalLen = spline.totalLength;

  // Exactly 8 stunt ramps distributed cleanly around every circuit (first right down start straight)
  const rampSpecs: { t: number; lat: number; height: number; length: number; width: number }[] = [
    { t: 0.068, lat: 0.0, height: 2.5, length: 11.5, width: 6.4 },
    { t: 0.19, lat: -2.4, height: 2.7, length: 11.8, width: 6.0 },
    { t: 0.305, lat: 2.2, height: 2.4, length: 11.2, width: 6.0 },
    { t: 0.425, lat: 0.0, height: 2.9, length: 12.2, width: 6.4 },
    { t: 0.545, lat: -2.1, height: 2.5, length: 11.4, width: 6.0 },
    { t: 0.66, lat: 2.3, height: 2.8, length: 12.0, width: 6.2 },
    { t: 0.775, lat: 0.0, height: 2.6, length: 11.6, width: 6.4 },
    { t: 0.89, lat: -1.8, height: 2.4, length: 11.2, width: 6.0 },
  ];

  const ramps: TrackRamp[] = rampSpecs.map((spec, id) => {
    const dist = spec.t * totalLen;
    const pt = getPointAtDistance(spline, dist, spec.lat);
    const { nx, nz } = normalizeTrackPoint(spline, pt.pos.x, pt.pos.z);
    const tLen = Math.hypot(pt.tangent.x, pt.tangent.z) || 1;
    const rLen = Math.hypot(pt.right.x, pt.right.z) || 1;
    return {
      id,
      t: spec.t,
      dist,
      x: pt.pos.x,
      y: pt.pos.y,
      z: pt.pos.z,
      heading: pt.heading,
      tangentX: pt.tangent.x / tLen,
      tangentZ: pt.tangent.z / tLen,
      rightX: pt.right.x / rLen,
      rightZ: pt.right.z / rLen,
      lateralOffset: spec.lat,
      width: spec.width,
      length: spec.length,
      height: spec.height,
      nx,
      nz,
    };
  });

  // 6 glowing turbo boost pads leading into key ramps and straights
  const padSpecs: { t: number; lat: number }[] = [
    { t: 0.036, lat: 0.0 },
    { t: 0.145, lat: 2.0 },
    { t: 0.365, lat: -1.8 },
    { t: 0.49, lat: 1.9 },
    { t: 0.715, lat: -2.0 },
    { t: 0.835, lat: 0.0 },
  ];

  const boostPads: TrackBoostPad[] = padSpecs.map((spec, id) => {
    const dist = spec.t * totalLen;
    const pt = getPointAtDistance(spline, dist, spec.lat);
    const { nx, nz } = normalizeTrackPoint(spline, pt.pos.x, pt.pos.z);
    const tLen = Math.hypot(pt.tangent.x, pt.tangent.z) || 1;
    const rLen = Math.hypot(pt.right.x, pt.right.z) || 1;
    return {
      id,
      t: spec.t,
      dist,
      x: pt.pos.x,
      y: pt.pos.y,
      z: pt.pos.z,
      heading: pt.heading,
      tangentX: pt.tangent.x / tLen,
      tangentZ: pt.tangent.z / tLen,
      rightX: pt.right.x / rLen,
      rightZ: pt.right.z / rLen,
      lateralOffset: spec.lat,
      width: 4.8,
      length: 9.2,
      nx,
      nz,
    };
  });

  return { ramps, boostPads };
}
