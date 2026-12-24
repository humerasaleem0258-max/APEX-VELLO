import * as THREE from 'three';
import { TRACK_META } from './config';
import type { TrackId } from './types';
import type { TrackFeatures, TrackSpline } from './trackMath';
import type { TrackTextureSet } from './textures';

export interface SkyRingHandle {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  mesh: THREE.Group;
  cooldown: number;
}

export interface BuiltTrackEnvironment {
  group: THREE.Group;
  countdownLights: THREE.Mesh[];
  waterMesh: THREE.Mesh | null;
  skyRings: SkyRingHandle[];
  updateAnimated: (time: number) => void;
  dispose: () => void;
}

function buildRibbonGeometry(
  spline: TrackSpline,
  offsetLeftFn: (w: number) => number,
  offsetRightFn: (w: number) => number,
  heightOffsetLeft: number,
  heightOffsetRight: number,
  uvRepeatPerMeter = 0.08,
): THREE.BufferGeometry {
  const { samples, totalLength } = spline;
  const n = samples.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const dist = i === n ? totalLength : s.dist;
    const v = dist * uvRepeatPerMeter;

    const ol = offsetLeftFn(s.width);
    const or = offsetRightFn(s.width);

    const lx = s.pos.x + s.right.x * ol + s.up.x * heightOffsetLeft;
    const ly = s.pos.y + s.right.y * ol + s.up.y * heightOffsetLeft;
    const lz = s.pos.z + s.right.z * ol + s.up.z * heightOffsetLeft;

    const rx = s.pos.x + s.right.x * or + s.up.x * heightOffsetRight;
    const ry = s.pos.y + s.right.y * or + s.up.y * heightOffsetRight;
    const rz = s.pos.z + s.right.z * or + s.up.z * heightOffsetRight;

    positions.push(lx, ly, lz, rx, ry, rz);
    normals.push(s.up.x, s.up.y, s.up.z, s.up.x, s.up.y, s.up.z);
    uvs.push(0, v, 1, v);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBarrierWallGeometry(
  spline: TrackSpline,
  side: -1 | 1,
  distFromEdge: number,
  height: number,
  thickness: number,
): THREE.BufferGeometry {
  const { samples } = spline;
  const n = samples.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const baseOff = side * (s.width + distFromEdge);
    const outerOff = baseOff + side * thickness;

    const bx = s.pos.x + s.right.x * baseOff;
    const by = s.pos.y + s.right.y * baseOff - 0.1;
    const bz = s.pos.z + s.right.z * baseOff;

    const tx = bx + s.up.x * height;
    const ty = by + s.up.y * height;
    const tz = bz + s.up.z * height;

    const ox = s.pos.x + s.right.x * outerOff;
    const oy = s.pos.y + s.right.y * outerOff - 0.1;
    const oz = s.pos.z + s.right.z * outerOff;

    const otx = ox + s.up.x * height;
    const oty = oy + s.up.y * height;
    const otz = oz + s.up.z * height;

    positions.push(bx, by, bz, tx, ty, tz, otx, oty, otz, ox, oy, oz);

    if (i < n) {
      const a = i * 4;
      const b = a + 4;
      if (side === 1) {
        // inner face, top, outer
        indices.push(a, a + 1, b, a + 1, b + 1, b);
        indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
        indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
      } else {
        indices.push(a, b, a + 1, a + 1, b, b + 1);
        indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
        indices.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createRampChevronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#181e29';
    ctx.fillRect(0, 0, 256, 256);

    // Side amber/black hazard stripes
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, 24, 256);
    ctx.fillRect(232, 0, 24, 256);
    ctx.fillStyle = '#11151d';
    for (let y = -32; y < 288; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(24, y + 18);
      ctx.lineTo(24, y + 36);
      ctx.lineTo(0, y + 18);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(232, y);
      ctx.lineTo(256, y + 18);
      ctx.lineTo(256, y + 36);
      ctx.lineTo(232, y + 18);
      ctx.closePath();
      ctx.fill();
    }

    // Center bold glowing launch chevrons pointing forward (+Z on track)
    for (let i = 0; i < 3; i++) {
      const cy = 62 + i * 74;
      ctx.strokeStyle = i === 2 ? '#fef08a' : '#f59e0b';
      ctx.lineWidth = 18;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(56, cy - 26);
      ctx.lineTo(128, cy + 28);
      ctx.lineTo(200, cy - 26);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createBoostPadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#071320';
    ctx.fillRect(0, 0, 256, 256);

    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(0, 0, 14, 256);
    ctx.fillRect(242, 0, 14, 256);

    for (let i = 0; i < 3; i++) {
      const cy = 54 + i * 84;
      ctx.strokeStyle = i === 1 ? '#e0faff' : '#00e5ff';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(46, cy - 28);
      ctx.lineTo(128, cy + 28);
      ctx.lineTo(210, cy - 28);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.anisotropy = 4;
  return tex;
}

export function buildTrackEnvironment(
  trackId: TrackId,
  spline: TrackSpline,
  textures: TrackTextureSet,
  isSoftwareGl: boolean,
  features?: TrackFeatures,
): BuiltTrackEnvironment {
  const meta = TRACK_META[trackId];
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const countdownLights: THREE.Mesh[] = [];
  let waterMesh: THREE.Mesh | null = null;

  // 1. Sky Dome
  const skyGeo = new THREE.SphereGeometry(950, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({
    map: textures.skyDomeMap,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  const biome = meta.biomeKey;
  const isNight = biome === 'night' || trackId === 'aurora_ice' || trackId === 'cinder_bay';
  const isWet = Boolean(meta.wetSurface);

  // 2. Main Banked Asphalt Road Surface
  const roadGeo = buildRibbonGeometry(spline, (w) => -w, (w) => w, 0.0, 0.0, 0.06);
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.09,
    roughnessMap: textures.asphaltRoughness,
    roughness: 1.0,
    metalness: isWet ? 0.34 : 0.06,
    envMapIntensity: isWet ? 1.65 : 1.0,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  // 3. Elevated Road Deck Skirt / Embankment underneath so elevated sections look solid
  const deckGeo = buildRibbonGeometry(spline, (w) => -(w + 6.5), (w) => w + 6.5, -1.6, -1.6, 0.03);
  const deckMat = new THREE.MeshStandardMaterial({
    color:
      biome === 'night'
        ? 0x1e2536
        : biome === 'desert'
          ? 0x7c4830
          : biome === 'volcanic'
            ? 0x262022
            : biome === 'alpine'
              ? 0x9aa6b4
              : 0x5c6166,
    roughness: 0.9,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.receiveShadow = true;
  group.add(deckMesh);
  disposables.push(deckGeo, deckMat);

  // Support pillars under elevated segments
  const pillarGeo = new THREE.CylinderGeometry(1.1, 1.4, 34, 8);
  const pillarMat = new THREE.MeshStandardMaterial({
    color: biome === 'night' ? 0x262f42 : biome === 'desert' ? 0x8d573d : 0x8f949a,
    roughness: 0.85,
  });
  const pillarMatrices: THREE.Matrix4[] = [];
  const tmpM = new THREE.Matrix4();
  for (let i = 0; i < spline.samples.length; i += 10) {
    const s = spline.samples[i];
    if (s.pos.y > 2.2) {
      tmpM.makeTranslation(s.pos.x, s.pos.y - 18.2, s.pos.z);
      pillarMatrices.push(tmpM.clone());
    }
  }
  if (pillarMatrices.length > 0) {
    const pillars = new THREE.InstancedMesh(pillarGeo, pillarMat, pillarMatrices.length);
    pillarMatrices.forEach((m, i) => pillars.setMatrixAt(i, m));
    pillars.instanceMatrix.needsUpdate = true;
    pillars.computeBoundingSphere();
    group.add(pillars);
  }
  disposables.push(pillarGeo, pillarMat);

  // 4. Alternating Red/White or Neon Racing Curbs
  const curbLeftGeo = buildRibbonGeometry(spline, (w) => -(w + 1.55), (w) => -w + 0.12, 0.055, 0.025, 0.28);
  const curbRightGeo = buildRibbonGeometry(spline, (w) => w - 0.12, (w) => w + 1.55, 0.025, 0.055, 0.28);
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.curbMap,
    roughness: isWet ? 0.28 : 0.72,
    emissive: biome === 'night' ? new THREE.Color(meta.accentColor) : new THREE.Color(0x000000),
    emissiveIntensity: biome === 'night' ? 0.35 : 0,
  });
  const curbL = new THREE.Mesh(curbLeftGeo, curbMat);
  const curbR = new THREE.Mesh(curbRightGeo, curbMat);
  curbL.receiveShadow = true;
  curbR.receiveShadow = true;
  group.add(curbL, curbR);
  disposables.push(curbLeftGeo, curbRightGeo, curbMat);

  // 5. Runoff shoulders (grass/gravel/concrete/snow/ash apron inside barriers)
  const shoulderLeftGeo = buildRibbonGeometry(spline, (w) => -(w + 4.8), (w) => -(w + 1.5), -0.02, 0.02, 0.05);
  const shoulderRightGeo = buildRibbonGeometry(spline, (w) => w + 1.5, (w) => w + 4.8, 0.02, -0.02, 0.05);
  const shoulderMat = new THREE.MeshStandardMaterial({
    color:
      biome === 'coastal'
        ? 0x678348
        : biome === 'forest'
          ? trackId === 'kyoto_maple'
            ? 0x7a5738
            : 0x3b6338
          : biome === 'alpine'
            ? 0xc8d8e6
            : biome === 'volcanic'
              ? 0x2a2323
              : biome === 'night'
                ? 0x1a2030
                : 0xc17a4d,
    roughness: 0.94,
  });
  const sL = new THREE.Mesh(shoulderLeftGeo, shoulderMat);
  const sR = new THREE.Mesh(shoulderRightGeo, shoulderMat);
  sL.receiveShadow = true;
  sR.receiveShadow = true;
  group.add(sL, sR);
  disposables.push(shoulderLeftGeo, shoulderRightGeo, shoulderMat);

  // 6. Safety Guardrails (continuous low walls along outer limit)
  const railLeftGeo = buildBarrierWallGeometry(spline, -1, 4.9, 1.05, 0.45);
  const railRightGeo = buildBarrierWallGeometry(spline, 1, 4.9, 1.05, 0.45);
  const railMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x24304a : biome === 'desert' ? 0xd9d2c9 : 0xe4e8ee,
    roughness: 0.38,
    metalness: 0.52,
  });
  const railL = new THREE.Mesh(railLeftGeo, railMat);
  const railR = new THREE.Mesh(railRightGeo, railMat);
  railL.castShadow = !isSoftwareGl;
  railR.castShadow = !isSoftwareGl;
  railL.receiveShadow = true;
  railR.receiveShadow = true;
  group.add(railL, railR);
  disposables.push(railLeftGeo, railRightGeo, railMat);

  // Accent luminous trim strip on top of barriers
  const trimLeftGeo = buildBarrierWallGeometry(spline, -1, 4.86, 1.18, 0.16);
  const trimRightGeo = buildBarrierWallGeometry(spline, 1, 4.86, 1.18, 0.16);
  const trimMat = new THREE.MeshStandardMaterial({
    color: meta.accentColor,
    emissive: isNight || biome === 'volcanic' ? meta.accentColor : '#000000',
    emissiveIntensity: isNight ? 1.6 : biome === 'volcanic' ? 0.6 : 0,
    roughness: 0.3,
  });
  group.add(new THREE.Mesh(trimLeftGeo, trimMat), new THREE.Mesh(trimRightGeo, trimMat));
  disposables.push(trimLeftGeo, trimRightGeo, trimMat);

  // 7. Start/Finish Checkered Line & Overhead Gantry Arch with Countdown Lights
  const startS = spline.samples[0];
  const startAngle = Math.atan2(startS.tangent.x, startS.tangent.z);
  const startGroup = new THREE.Group();
  startGroup.position.set(startS.pos.x, startS.pos.y, startS.pos.z);
  startGroup.rotation.y = startAngle;

  const lineGeo = new THREE.PlaneGeometry(startS.width * 2, 4.4);
  lineGeo.rotateX(-Math.PI / 2);
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.checkeredMap,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const startLine = new THREE.Mesh(lineGeo, lineMat);
  startLine.position.y = 0.04;
  startGroup.add(startLine);

  const gantryMat = new THREE.MeshStandardMaterial({ color: 0x161b24, metalness: 0.65, roughness: 0.35 });
  const accentGantryMat = new THREE.MeshStandardMaterial({
    color: meta.accentColor,
    emissive: trackId === 'kurogane' ? meta.accentColor : '#000000',
    emissiveIntensity: trackId === 'kurogane' ? 1.4 : 0,
    roughness: 0.35,
  });
  const span = startS.width + 6.4;
  const colGeo = new THREE.BoxGeometry(1.4, 10.5, 1.8);
  const colL = new THREE.Mesh(colGeo, gantryMat);
  colL.position.set(-span, 5.2, 0);
  colL.castShadow = true;
  const colR = colL.clone();
  colR.position.x = span;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 1.4, 1.8, 2.2), gantryMat);
  bridge.position.set(0, 9.6, 0);
  bridge.castShadow = true;
  const banner = new THREE.Mesh(new THREE.BoxGeometry(span * 2 - 2, 0.55, 2.38), accentGantryMat);
  banner.position.set(0, 10.45, 0);
  // Crisp sponsor banner planes facing both incoming and outgoing traffic (aspect-matched to 1024x128 texture)
  const bannerW = Math.min(span * 2 - 2.4, 15.6);
  const sponsorGeo = new THREE.PlaneGeometry(bannerW, bannerW / 8);
  const sponsorMat = new THREE.MeshStandardMaterial({
    map: textures.bannerMap,
    roughness: 0.36,
    metalness: 0.14,
    emissive: 0xffffff,
    emissiveMap: textures.bannerMap,
    emissiveIntensity: trackId === 'kurogane' ? 0.65 : 0.18,
  });
  const sponsorBack = new THREE.Mesh(sponsorGeo, sponsorMat);
  sponsorBack.position.set(0, 9.65, -1.14);
  sponsorBack.rotation.y = Math.PI;
  const sponsorFront = new THREE.Mesh(sponsorGeo, sponsorMat);
  sponsorFront.position.set(0, 9.65, 1.14);
  startGroup.add(colL, colR, bridge, banner, sponsorBack, sponsorFront);
  disposables.push(sponsorGeo, sponsorMat);

  // Dedicated FIA-style starting light housing pod slung cleanly underneath the gantry bridge
  const podGeo = new THREE.BoxGeometry(9.8, 0.92, 0.6);
  const podMesh = new THREE.Mesh(podGeo, gantryMat);
  podMesh.position.set(0, 8.2, -0.95);
  startGroup.add(podMesh);
  disposables.push(podGeo);

  // 5 Starting Countdown Lights mounted inside the pod facing back toward grid
  const bulbGeo = new THREE.SphereGeometry(0.32, 12, 12);
  for (let i = 0; i < 5; i++) {
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0x240b0b,
      emissive: 0xff2222,
      emissiveIntensity: 0.2,
      roughness: 0.18,
    });
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set((i - 2) * 1.85, 8.2, -1.26);
    startGroup.add(bulb);
    countdownLights.push(bulb);
    disposables.push(bulbMat);
  }
  group.add(startGroup);
  disposables.push(lineGeo, lineMat, gantryMat, accentGantryMat, colGeo, bulbGeo);

  // 8. Grandstands beside Start/Finish straight (fully grounded with steel roof pillars & rear wall)
  const standMat = new THREE.MeshStandardMaterial({
    color: trackId === 'kurogane' ? 0x1d2538 : 0xdadfe6,
    roughness: 0.72,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: meta.accentColor,
    roughness: 0.42,
    metalness: 0.3,
  });
  const standSteelMat = new THREE.MeshStandardMaterial({
    color: 0x202733,
    roughness: 0.45,
    metalness: 0.65,
  });
  const seatBandMat = new THREE.MeshStandardMaterial({
    color: trackId === 'kurogane' ? 0x2a3b60 : 0x3b4963,
    roughness: 0.78,
  });
  const crowdMat = new THREE.MeshStandardMaterial({
    map: textures.crowdMap,
    roughness: 0.85,
    metalness: 0.02,
    emissive: 0xffffff,
    emissiveMap: textures.crowdMap,
    emissiveIntensity: trackId === 'kurogane' ? 0.28 : 0.04,
  });
  const crowdGeo = new THREE.PlaneGeometry(51.6, 8.9);
  const fasciaGeo = new THREE.BoxGeometry(52.4, 0.72, 0.32);
  const crowdTilt = -Math.atan2(7.6, 4.4);
  for (const side of [-1, 1]) {
    const gs = new THREE.Group();
    gs.position.set(
      startS.pos.x + startS.right.x * side * (startS.width + 18),
      startS.pos.y,
      startS.pos.z + startS.right.z * side * (startS.width + 18),
    );
    gs.rotation.y = startAngle + (side === 1 ? Math.PI / 2 : -Math.PI / 2);
    // Grounded foundation plinth
    const base = new THREE.Mesh(new THREE.BoxGeometry(54, 1.4, 10.5), standSteelMat);
    base.position.set(0, 0.2, -3.5);
    gs.add(base);
    for (let tier = 0; tier < 4; tier++) {
      const bench = new THREE.Mesh(
        new THREE.BoxGeometry(52, 1.35, 2.2),
        tier % 2 === 0 ? standMat : seatBandMat,
      );
      bench.position.set(0, 1.0 + tier * 1.4, -tier * 2.1);
      bench.castShadow = !isSoftwareGl;
      bench.receiveShadow = true;
      gs.add(bench);
    }
    // Populated spectator tier slope across front of grandstand seating
    const crowdSlope = new THREE.Mesh(crowdGeo, crowdMat);
    crowdSlope.position.set(0, 4.45, -2.56);
    crowdSlope.rotation.x = crowdTilt;
    gs.add(crowdSlope);
    // Lower trackside grandstand fascia board with subtle accent color
    const fascia = new THREE.Mesh(fasciaGeo, roofMat);
    fascia.position.set(0, 1.35, 1.25);
    gs.add(fascia);
    // Rear structural wall
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(52.4, 8.6, 0.7), standSteelMat);
    backWall.position.set(0, 4.1, -8.2);
    gs.add(backWall);
    // Vertical steel columns connecting roof to foundation
    const pillarG = new THREE.BoxGeometry(0.65, 8.8, 0.65);
    for (const px of [-25, -8.5, 8.5, 25]) {
      const post = new THREE.Mesh(pillarG, standSteelMat);
      post.position.set(px, 4.3, -8.0);
      const frontPost = new THREE.Mesh(pillarG, standSteelMat);
      frontPost.position.set(px, 4.3, 1.1);
      gs.add(post, frontPost);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(54.5, 0.65, 11.8), roofMat);
    roof.position.set(0, 8.6, -3.5);
    gs.add(roof);
    group.add(gs);
  }
  disposables.push(standMat, roofMat, standSteelMat, seatBandMat, crowdMat, crowdGeo, fasciaGeo);

  // 9. Vast Surrounding Terrain Ground Plane
  const groundSize = 1800;
  const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.terrainMap,
    bumpMap: textures.terrainBump,
    bumpScale: 0.32,
    roughness: isWet ? 0.52 : biome === 'alpine' ? 0.72 : 0.94,
    metalness: biome === 'night' ? 0.22 : biome === 'alpine' ? 0.08 : 0.0,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.set(120, biome === 'coastal' ? -6.5 : -2.2, -20);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);
  disposables.push(groundGeo, groundMat);

  // Ocean / Volcanic Magma Sea plane
  if (biome === 'coastal' || trackId === 'cinder_bay') {
    const waterGeo = new THREE.PlaneGeometry(1900, 1900, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const isLavaSea = trackId === 'cinder_bay';
    const waterMat = new THREE.MeshStandardMaterial({
      color: isLavaSea ? 0x160a0d : 0x0a72b0,
      emissive: isLavaSea ? 0x3b1008 : 0x000000,
      roughness: 0.14,
      metalness: 0.45,
      envMapIntensity: 1.8,
    });
    waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(-280, -3.8, 0);
    group.add(waterMesh);
    disposables.push(waterGeo, waterMat);
  }

  // 10. Overhead Light Gantries / Distance Arches every ~28 samples
  const archPostGeo = new THREE.BoxGeometry(0.55, 8.0, 0.55);
  const lampBarGeo = new THREE.BoxGeometry(startS.width * 2 + 10, 0.35, 0.45);
  const lampGlowMat = new THREE.MeshBasicMaterial({
    color: isNight ? meta.accentColor : 0xffe4b8,
  });
  for (let i = 28; i < spline.samples.length; i += 28) {
    const s = spline.samples[i];
    const ang = Math.atan2(s.tangent.x, s.tangent.z);
    const g = new THREE.Group();
    g.position.set(s.pos.x, s.pos.y, s.pos.z);
    g.rotation.y = ang;
    const pSpan = s.width + 5.6;
    const pL = new THREE.Mesh(archPostGeo, gantryMat);
    pL.position.set(-pSpan, 3.8, 0);
    const pR = pL.clone();
    pR.position.x = pSpan;
    g.add(pL, pR);

    if (trackId === 'kurogane' || i % 56 === 0) {
      const top = new THREE.Mesh(lampBarGeo, trackId === 'kurogane' ? lampGlowMat : gantryMat);
      top.position.set(0, 7.75, 0);
      g.add(top);
    }
    group.add(g);
  }
  disposables.push(archPostGeo, lampBarGeo, lampGlowMat);

  // 10b. Motorsport corner realism: Outer tire-barrier stacks & high-contrast turn chevron boards
  const chevronCanvas = document.createElement('canvas');
  chevronCanvas.width = 256;
  chevronCanvas.height = 128;
  const cctx = chevronCanvas.getContext('2d');
  if (cctx) {
    cctx.fillStyle = trackId === 'kurogane' ? '#0b1220' : '#11161f';
    cctx.fillRect(0, 0, 256, 128);
    cctx.fillStyle = trackId === 'kurogane' ? '#00e5ff' : '#f59e0b';
    for (let x = -32; x < 280; x += 92) {
      cctx.beginPath();
      cctx.moveTo(x, 12);
      cctx.lineTo(x + 42, 12);
      cctx.lineTo(x + 76, 64);
      cctx.lineTo(x + 42, 116);
      cctx.lineTo(x, 116);
      cctx.lineTo(x + 34, 64);
      cctx.closePath();
      cctx.fill();
    }
    cctx.strokeStyle = '#ffffff';
    cctx.lineWidth = 4;
    cctx.strokeRect(2, 2, 252, 124);
  }
  const chevronTex = new THREE.CanvasTexture(chevronCanvas);
  chevronTex.colorSpace = THREE.SRGBColorSpace;
  chevronTex.anisotropy = 4;

  const tireGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 10);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.92, metalness: 0.04 });
  const tireWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.85, metalness: 0.04 });
  const tireRedMat = new THREE.MeshStandardMaterial({
    color: trackId === 'kurogane' ? 0x00b8d4 : 0xc82828,
    roughness: 0.72,
    metalness: 0.05,
  });
  const boardGeo = new THREE.PlaneGeometry(2.6, 1.3);
  const boardMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    roughness: 0.42,
    side: THREE.DoubleSide,
    emissive: trackId === 'kurogane' ? 0x00e5ff : 0xf59e0b,
    emissiveMap: chevronTex,
    emissiveIntensity: trackId === 'kurogane' ? 0.85 : 0.14,
  });
  const boardPostGeo = new THREE.BoxGeometry(0.14, 1.65, 0.14);

  const blackTireMatrices: THREE.Matrix4[] = [];
  const accentTireMatrices: THREE.Matrix4[] = [];
  const whiteTireMatrices: THREE.Matrix4[] = [];
  const boardMatrices: THREE.Matrix4[] = [];
  const postMatrices: THREE.Matrix4[] = [];
  const tM = new THREE.Matrix4();
  const tQ = new THREE.Quaternion();
  const tS = new THREE.Vector3(1, 1, 1);
  const tP = new THREE.Vector3();
  const euler = new THREE.Euler();

  const sn = spline.samples.length;
  for (let i = 10; i < sn - 10; i += 4) {
    const prev = spline.samples[(i - 3 + sn) % sn];
    const curr = spline.samples[i];
    const next = spline.samples[(i + 3) % sn];
    const a1 = Math.atan2(curr.tangent.x, curr.tangent.z);
    const a2 = Math.atan2(next.tangent.x, next.tangent.z);
    const a0 = Math.atan2(prev.tangent.x, prev.tangent.z);
    let dAng = a2 - a0;
    while (dAng > Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    if (Math.abs(dAng) < 0.08) continue;

    // Outer edge of the turn
    const outerSide = dAng > 0 ? -1 : 1;
    const off = outerSide * (curr.width + 4.35);
    const bx = curr.pos.x + curr.right.x * off;
    const by = curr.pos.y + curr.right.y * off;
    const bz = curr.pos.z + curr.right.z * off;

    // Stack of 3 tires
    for (let layer = 0; layer < 3; layer++) {
      tP.set(bx, by + 0.17 + layer * 0.34, bz);
      tQ.identity();
      tM.compose(tP, tQ, tS);
      if (layer === 1) {
        if ((i / 4) % 2 === 0) accentTireMatrices.push(tM.clone());
        else whiteTireMatrices.push(tM.clone());
      } else {
        blackTireMatrices.push(tM.clone());
      }
    }

    // Place chevron board every second high-curvature sample facing oncoming drivers
    if (i % 8 === 2) {
      const boardOff = outerSide * (curr.width + 5.7);
      const cx = curr.pos.x + curr.right.x * boardOff;
      const cy = curr.pos.y + curr.right.y * boardOff;
      const cz = curr.pos.z + curr.right.z * boardOff;
      const faceYaw = a1 + Math.PI + (outerSide * 0.25);
      euler.set(0, faceYaw, 0);
      tQ.setFromEuler(euler);
      tP.set(cx, cy + 1.85, cz);
      tM.compose(tP, tQ, tS);
      boardMatrices.push(tM.clone());

      tP.set(cx, cy + 0.85, cz);
      tM.compose(tP, tQ, tS);
      postMatrices.push(tM.clone());
    }
  }

  const addInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[]) => {
    if (mats.length === 0) return;
    const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((mm, idx) => mesh.setMatrixAt(idx, mm));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };
  addInstanced(tireGeo, tireMat, blackTireMatrices);
  addInstanced(tireGeo, tireRedMat, accentTireMatrices);
  addInstanced(tireGeo, tireWhiteMat, whiteTireMatrices);
  addInstanced(boardGeo, boardMat, boardMatrices);
  addInstanced(boardPostGeo, gantryMat, postMatrices);
  disposables.push(chevronTex, tireGeo, tireMat, tireWhiteMat, tireRedMat, boardGeo, boardMat, boardPostGeo);

  // 11. Biome-Specific Rich Scenery via InstancedMesh
  const isNearTrack = (x: number, z: number, minClearance: number) => {
    const minSq = minClearance * minClearance;
    for (let i = 0; i < spline.samples.length; i += 4) {
      const p = spline.samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < minSq) return true;
    }
    return false;
  };

  const rand = (seed: number) => {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  if (biome === 'coastal' || biome === 'forest') {
    // Rich Cypress, pine, autumn maple, or Japanese Sakura cherry-blossom forests
    const isAutumn = trackId === 'kyoto_maple';
    const isSakura = trackId === 'shizuoka_fuji';
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.5, 4.6, 7);
    const crownGeo = isSakura
      ? new THREE.DodecahedronGeometry(3.4, 1)
      : new THREE.ConeGeometry(2.35, 8.2, 8);
    const topGeo = isSakura
      ? new THREE.DodecahedronGeometry(2.5, 1)
      : new THREE.ConeGeometry(1.6, 6.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: isSakura ? 0x453028 : 0x563d28,
      roughness: 0.92,
    });
    const crownMat = new THREE.MeshStandardMaterial({
      color: isSakura ? 0xf7b2cb : isAutumn ? 0xd96b27 : biome === 'forest' ? 0x24592c : 0x2a6633,
      roughness: isSakura ? 0.8 : 0.86,
    });

    const treePositions: THREE.Matrix4[] = [];
    const crownMatrices: THREE.Matrix4[] = [];
    const topMatrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const m = new THREE.Matrix4();
    const sV = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const pV = new THREE.Vector3();

    for (let i = 0; i < 240; i++) {
      const angle = rand(i * 3.1) * Math.PI * 2;
      const rad = 40 + rand(i * 7.3) * 340;
      const tx = 130 + Math.cos(angle) * rad;
      const tz = -15 + Math.sin(angle) * rad;
      if (isNearTrack(tx, tz, 24)) continue;
      const sc = 0.8 + rand(i * 5.9) * 0.65;
      pV.set(tx, -4.4, tz);
      sV.set(sc, sc, sc);
      m.compose(pV, q, sV);
      treePositions.push(m.clone());

      pV.set(tx, -4.4 + 5.1 * sc, tz);
      m.compose(pV, q, sV);
      crownMatrices.push(m.clone());

      pV.set(tx, -4.4 + (isSakura ? 7.2 : 8.6) * sc, tz);
      m.compose(pV, q, sV);
      topMatrices.push(m.clone());

      const tint = isSakura
        ? new THREE.Color().setHSL(0.94 + rand(i * 2.2) * 0.04, 0.72, 0.78 + rand(i * 4.4) * 0.14)
        : new THREE.Color().setHSL(0.28 + rand(i * 2.2) * 0.08, 0.48, 0.24 + rand(i * 4.4) * 0.14);
      colors.push(tint);
    }

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, crownMatrices.length);
    const tops = new THREE.InstancedMesh(topGeo, crownMat, topMatrices.length);
    for (let i = 0; i < treePositions.length; i++) {
      trunks.setMatrixAt(i, treePositions[i]);
      crowns.setMatrixAt(i, crownMatrices[i]);
      crowns.setColorAt(i, colors[i]);
      tops.setMatrixAt(i, topMatrices[i]);
      tops.setColorAt(i, colors[i]);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    tops.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    if (tops.instanceColor) tops.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    tops.computeBoundingSphere();
    group.add(trunks, crowns, tops);
    disposables.push(trunkGeo, crownGeo, topGeo, trunkMat, crownMat);

    // Iconic Mount Fuji stratovolcano silhouette + vermilion Torii shrine gates for Shizuoka Prefecture (Japan)
    if (isSakura) {
      const fujiProfile = [
        new THREE.Vector2(235, 0),
        new THREE.Vector2(158, 28),
        new THREE.Vector2(98, 76),
        new THREE.Vector2(56, 132),
        new THREE.Vector2(28, 172),
        new THREE.Vector2(0, 175),
      ];
      const fujiGeo = new THREE.LatheGeometry(fujiProfile, 36);
      const fujiMat = new THREE.MeshStandardMaterial({ color: 0x3b4d73, roughness: 0.94 });
      const fujiMesh = new THREE.Mesh(fujiGeo, fujiMat);
      fujiMesh.position.set(-125, -28, -680);
      fujiMesh.scale.set(0.92, 0.88, 0.92);
      group.add(fujiMesh);

      const capProfile = [
        new THREE.Vector2(79, 108),
        new THREE.Vector2(59.5, 132),
        new THREE.Vector2(30, 174.0),
        new THREE.Vector2(0, 176.8),
      ];
      const fujiCapGeo = new THREE.LatheGeometry(capProfile, 36);
      const capPos = fujiCapGeo.attributes.position;
      for (let vi = 0; vi < capPos.count; vi++) {
        const vx = capPos.getX(vi);
        const vy = capPos.getY(vi);
        const vz = capPos.getZ(vi);
        if (vy < 118) {
          const ang = Math.atan2(vz, vx);
          capPos.setY(vi, vy + Math.sin(ang * 6) * 5 + Math.cos(ang * 11) * 2.5);
        }
      }
      fujiCapGeo.computeVertexNormals();
      const fujiCapMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fc, roughness: 0.78 });
      const fujiCap = new THREE.Mesh(fujiCapGeo, fujiCapMat);
      fujiCap.position.set(-125, -28, -680);
      fujiCap.scale.set(0.92, 0.88, 0.92);
      group.add(fujiCap);
      disposables.push(fujiGeo, fujiMat, fujiCapGeo, fujiCapMat);

      // Vermilion Torii shrine gates framing the Shizuoka straightaway
      const toriiRed = new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.55 });
      const toriiDark = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.6 });
      const pillarGeo = new THREE.CylinderGeometry(0.42, 0.52, 8.6, 10);
      const topBeamGeo = new THREE.BoxGeometry(11.4, 0.72, 0.95);
      const capBeamGeo = new THREE.BoxGeometry(12.6, 0.42, 1.25);
      const subBeamGeo = new THREE.BoxGeometry(9.6, 0.46, 0.68);
      disposables.push(toriiRed, toriiDark, pillarGeo, topBeamGeo, capBeamGeo, subBeamGeo);

      for (const zGate of [-62, 68]) {
        const sideX = -22;
        const gate = new THREE.Group();
        const pL = new THREE.Mesh(pillarGeo, toriiRed);
        pL.position.set(-4.2, 4.3, 0);
        const pR = new THREE.Mesh(pillarGeo, toriiRed);
        pR.position.set(4.2, 4.3, 0);
        const kasagi = new THREE.Mesh(topBeamGeo, toriiRed);
        kasagi.position.set(0, 8.85, 0);
        const kasagiCap = new THREE.Mesh(capBeamGeo, toriiDark);
        kasagiCap.position.set(0, 9.3, 0);
        const nuki = new THREE.Mesh(subBeamGeo, toriiRed);
        nuki.position.set(0, 6.95, 0);
        gate.add(pL, pR, kasagi, kasagiCap, nuki);
        gate.position.set(sideX, -1.6, zGate);
        gate.rotation.y = Math.PI * 0.5;
        group.add(gate);
      }

      // Flanking roadside Sakura blossom avenue right beside the start straight
      const avenueCount = 12;
      const avTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, avenueCount);
      const avCrowns = new THREE.InstancedMesh(crownGeo, crownMat, avenueCount);
      const avColor = new THREE.Color('#ffb8d2');
      for (let i = 0; i < avenueCount; i++) {
        const side = i % 2 === 0 ? -19 : 19;
        const az = -85 + Math.floor(i / 2) * 34;
        pV.set(side, 0.5, az);
        sV.set(0.95, 0.95, 0.95);
        m.compose(pV, q, sV);
        avTrunks.setMatrixAt(i, m);
        pV.set(side, 5.2, az);
        sV.set(1.15, 0.92, 1.15);
        m.compose(pV, q, sV);
        avCrowns.setMatrixAt(i, m);
        avCrowns.setColorAt(i, avColor);
      }
      avTrunks.instanceMatrix.needsUpdate = true;
      avCrowns.instanceMatrix.needsUpdate = true;
      if (avCrowns.instanceColor) avCrowns.instanceColor.needsUpdate = true;
      avTrunks.computeBoundingSphere();
      avCrowns.computeBoundingSphere();
      group.add(avTrunks, avCrowns);
    }

    // Sculpted coastal limestone & olive-macchia hills in far distance
    const hillGeo = new THREE.DodecahedronGeometry(42, 2);
    const hPos = hillGeo.attributes.position;
    for (let vi = 0; vi < hPos.count; vi++) {
      const vx = hPos.getX(vi);
      const vy = hPos.getY(vi);
      const vz = hPos.getZ(vi);
      const ridge =
        Math.sin(vx * 0.09 + vz * 0.07) * 5.2 +
        Math.cos(vx * 0.17 - vz * 0.13) * 2.8;
      hPos.setXYZ(vi, vx + ridge * 0.35, vy > 0 ? vy * 0.92 + ridge * 0.65 : vy, vz + ridge * 0.3);
    }
    hillGeo.computeVertexNormals();
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x6f745e, roughness: 0.96 });
    const hillMesh = new THREE.InstancedMesh(hillGeo, hillMat, 18);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 460 + rand(i * 11.7) * 140;
      pV.set(130 + Math.cos(a) * r, -10 + rand(i * 3.3) * 18, -10 + Math.sin(a) * r);
      sV.set(1.6 + rand(i * 9) * 1.4, 1.0 + rand(i * 2) * 1.0, 1.5 + rand(i * 7) * 1.2);
      m.compose(pV, q, sV);
      hillMesh.setMatrixAt(i, m);
    }
    hillMesh.instanceMatrix.needsUpdate = true;
    hillMesh.computeBoundingSphere();
    group.add(hillMesh);
    disposables.push(hillGeo, hillMat);
  } else if (biome === 'night') {
    // Glowing midnight skyscraper skyline
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.buildingWindowMap,
      emissive: 0x224477,
      emissiveMap: textures.buildingWindowMap,
      emissiveIntensity: 0.95,
      roughness: 0.35,
      metalness: 0.6,
    });
    const mats: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();
    const pV = new THREE.Vector3();
    const sV = new THREE.Vector3();
    const q = new THREE.Quaternion();

    for (let i = 0; i < 170; i++) {
      const angle = rand(i * 2.71) * Math.PI * 2;
      const rad = 45 + rand(i * 8.13) * 380;
      const bx = 135 + Math.cos(angle) * rad;
      const bz = -20 + Math.sin(angle) * rad;
      if (isNearTrack(bx, bz, 30)) continue;
      const w = 14 + rand(i * 4.2) * 24;
      const h = 38 + rand(i * 6.9) * 140;
      const d = 14 + rand(i * 1.9) * 24;
      pV.set(bx, h * 0.5 - 3, bz);
      sV.set(w, h, d);
      m.compose(pV, q, sV);
      mats.push(m.clone());
    }
    const city = new THREE.InstancedMesh(bGeo, bMat, mats.length);
    mats.forEach((mat, i) => city.setMatrixAt(i, mat));
    city.instanceMatrix.needsUpdate = true;
    city.computeBoundingSphere();
    group.add(city);
    disposables.push(bGeo, bMat);
  } else if (biome === 'desert') {
    // Redstone Canyon stratified terracotta mesas & boulders
    const mesaGeo = new THREE.CylinderGeometry(18, 34, 65, 9);
    const mesaMat = new THREE.MeshStandardMaterial({ color: 0xb15836, roughness: 0.92 });
    const boulderGeo = new THREE.DodecahedronGeometry(4.5, 0);
    const boulderMat = new THREE.MeshStandardMaterial({ color: 0x9c4d2f, roughness: 0.95 });

    const mesaMats: THREE.Matrix4[] = [];
    const rockMats: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();
    const pV = new THREE.Vector3();
    const sV = new THREE.Vector3();
    const q = new THREE.Quaternion();

    for (let i = 0; i < 34; i++) {
      const angle = rand(i * 4.1) * Math.PI * 2;
      const rad = 120 + rand(i * 9.3) * 380;
      const mx = 140 + Math.cos(angle) * rad;
      const mz = -15 + Math.sin(angle) * rad;
      if (isNearTrack(mx, mz, 58)) continue;
      const sx = 0.8 + rand(i * 3.1) * 1.9;
      const sy = 0.7 + rand(i * 6.4) * 1.5;
      pV.set(mx, 28 * sy - 4, mz);
      sV.set(sx, sy, sx);
      m.compose(pV, q, sV);
      mesaMats.push(m.clone());
    }
    for (let i = 0; i < 140; i++) {
      const angle = rand(i * 5.7) * Math.PI * 2;
      const rad = 35 + rand(i * 12.1) * 280;
      const rx = 140 + Math.cos(angle) * rad;
      const rz = -15 + Math.sin(angle) * rad;
      if (isNearTrack(rx, rz, 23)) continue;
      const sc = 0.6 + rand(i * 2.8) * 1.5;
      pV.set(rx, sc * 1.1 - 2.2, rz);
      sV.set(sc * 1.3, sc * 0.8, sc);
      m.compose(pV, q, sV);
      rockMats.push(m.clone());
    }

    if (mesaMats.length > 0) {
      const mesas = new THREE.InstancedMesh(mesaGeo, mesaMat, mesaMats.length);
      mesaMats.forEach((mat, i) => mesas.setMatrixAt(i, mat));
      mesas.instanceMatrix.needsUpdate = true;
      mesas.computeBoundingSphere();
      group.add(mesas);
    }
    if (rockMats.length > 0) {
      const rocks = new THREE.InstancedMesh(boulderGeo, boulderMat, rockMats.length);
      rockMats.forEach((mat, i) => rocks.setMatrixAt(i, mat));
      rocks.instanceMatrix.needsUpdate = true;
      rocks.computeBoundingSphere();
      group.add(rocks);
    }
    disposables.push(mesaGeo, mesaMat, boulderGeo, boulderMat);
  } else if (biome === 'alpine') {
    // Sculpted towering snow-capped Alpine jagged massifs + frosted evergreen pines
    const sculptPeak = (geo: THREE.BufferGeometry, amp: number, yShift: number) => {
      const pos = geo.attributes.position;
      for (let vi = 0; vi < pos.count; vi++) {
        const vx = pos.getX(vi);
        const vy = pos.getY(vi);
        const vz = pos.getZ(vi);
        const ang = Math.atan2(vz, vx);
        const ridge =
          Math.sin(ang * 5 + vy * 0.04) * amp +
          Math.cos(ang * 9 - vy * 0.08) * (amp * 0.45);
        const r = Math.hypot(vx, vz);
        if (r > 0.5) {
          const factor = 1 + (ridge / Math.max(r, 6));
          pos.setXYZ(vi, vx * factor, vy + yShift * Math.sin(ang * 3), vz * factor);
        }
      }
      geo.computeVertexNormals();
    };
    const peakGeo = new THREE.ConeGeometry(54, 132, 16, 5);
    sculptPeak(peakGeo, 9.5, 4.5);
    const capGeo = new THREE.ConeGeometry(28, 58, 16, 4);
    sculptPeak(capGeo, 5.2, 3.0);
    const peakMat = new THREE.MeshStandardMaterial({ color: 0x4c5d70, roughness: 0.92 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.78 });
    const pineTrunkGeo = new THREE.CylinderGeometry(0.28, 0.44, 4.2, 6);
    const pineCrownGeo = new THREE.ConeGeometry(2.4, 8.5, 7);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x264844, roughness: 0.9 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xd9e6f2, roughness: 0.8 });

    const pMats: THREE.Matrix4[] = [];
    const cMats: THREE.Matrix4[] = [];
    const trMats: THREE.Matrix4[] = [];
    const crMats: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();
    const pV = new THREE.Vector3();
    const sV = new THREE.Vector3();
    const q = new THREE.Quaternion();

    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = 380 + rand(i * 11.7) * 190;
      const sx = 1.0 + rand(i * 4.3) * 1.4;
      const sy = 0.85 + rand(i * 7.2) * 1.1;
      const px = 140 + Math.cos(a) * r;
      const pz = -15 + Math.sin(a) * r;
      pV.set(px, 50 * sy - 10, pz);
      sV.set(sx, sy, sx);
      m.compose(pV, q, sV);
      pMats.push(m.clone());
      pV.set(px, 90 * sy - 10, pz);
      sV.set(sx * 0.95, sy * 0.9, sx * 0.95);
      m.compose(pV, q, sV);
      cMats.push(m.clone());
    }
    for (let i = 0; i < 180; i++) {
      const a = rand(i * 3.9) * Math.PI * 2;
      const r = 38 + rand(i * 8.2) * 280;
      const tx = 140 + Math.cos(a) * r;
      const tz = -15 + Math.sin(a) * r;
      if (isNearTrack(tx, tz, 25)) continue;
      const sc = 0.8 + rand(i * 5.1) * 0.65;
      pV.set(tx, -0.4, tz);
      sV.set(sc, sc, sc);
      m.compose(pV, q, sV);
      trMats.push(m.clone());
      pV.set(tx, 4.4 * sc, tz);
      m.compose(pV, q, sV);
      crMats.push(m.clone());
    }
    addInstanced(peakGeo, peakMat, pMats);
    addInstanced(capGeo, capMat, cMats);
    addInstanced(pineTrunkGeo, snowMat, trMats);
    addInstanced(pineCrownGeo, pineMat, crMats);
    disposables.push(peakGeo, capGeo, peakMat, capMat, pineTrunkGeo, pineCrownGeo, pineMat, snowMat);
  } else if (biome === 'volcanic') {
    // Sculpted jagged obsidian volcanic ridges + glowing molten ember vents & basalt boulders
    const spikeGeo = new THREE.ConeGeometry(44, 108, 14, 5);
    const sPos = spikeGeo.attributes.position;
    for (let vi = 0; vi < sPos.count; vi++) {
      const vx = sPos.getX(vi);
      const vy = sPos.getY(vi);
      const vz = sPos.getZ(vi);
      const ang = Math.atan2(vz, vx);
      const crag = Math.sin(ang * 4 + vy * 0.05) * 8.0 + Math.cos(ang * 7 - vy * 0.09) * 4.5;
      const r = Math.hypot(vx, vz);
      if (r > 0.5) {
        const f = 1 + crag / Math.max(r, 6);
        // Slightly flatten summit into a volcanic caldera silhouette
        const yClamped = vy > 38 ? 38 + (vy - 38) * 0.35 : vy;
        sPos.setXYZ(vi, vx * f, yClamped + Math.sin(ang * 3) * 3.2, vz * f);
      }
    }
    spikeGeo.computeVertexNormals();
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0x221b1d, roughness: 0.94 });
    const ventGeo = new THREE.SphereGeometry(2.6, 8, 8);
    const ventMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
    const basaltGeo = new THREE.DodecahedronGeometry(4.2, 1);
    const basaltMat = new THREE.MeshStandardMaterial({ color: 0x2c2426, roughness: 0.95 });

    const sMats: THREE.Matrix4[] = [];
    const vMats: THREE.Matrix4[] = [];
    const bMats: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();
    const pV = new THREE.Vector3();
    const sV = new THREE.Vector3();
    const q = new THREE.Quaternion();

    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r = 300 + rand(i * 6.5) * 210;
      const sx = 0.9 + rand(i * 3.1) * 1.5;
      const sy = 0.8 + rand(i * 5.8) * 1.3;
      pV.set(140 + Math.cos(a) * r, 38 * sy - 10, -15 + Math.sin(a) * r);
      sV.set(sx, sy, sx);
      m.compose(pV, q, sV);
      sMats.push(m.clone());
    }
    for (let i = 0; i < 42; i++) {
      const a = rand(i * 7.7) * Math.PI * 2;
      const r = 45 + rand(i * 10.3) * 220;
      const vx = 140 + Math.cos(a) * r;
      const vz = -15 + Math.sin(a) * r;
      if (isNearTrack(vx, vz, 28)) continue;
      pV.set(vx, -1.6, vz);
      sV.set(1.2, 0.35, 1.2);
      m.compose(pV, q, sV);
      vMats.push(m.clone());
    }
    for (let i = 0; i < 120; i++) {
      const a = rand(i * 4.4) * Math.PI * 2;
      const r = 34 + rand(i * 9.8) * 260;
      const bx = 140 + Math.cos(a) * r;
      const bz = -15 + Math.sin(a) * r;
      if (isNearTrack(bx, bz, 24)) continue;
      const sc = 0.65 + rand(i * 2.9) * 1.3;
      pV.set(bx, sc - 2.0, bz);
      sV.set(sc * 1.2, sc * 0.8, sc);
      m.compose(pV, q, sV);
      bMats.push(m.clone());
    }
    addInstanced(spikeGeo, spikeMat, sMats);
    addInstanced(ventGeo, ventMat, vMats);
    addInstanced(basaltGeo, basaltMat, bMats);
    disposables.push(spikeGeo, spikeMat, ventGeo, ventMat, basaltGeo, basaltMat);
  }

  // 12. 8 Composite 3D Stunt Ramps + 6 Animated Glowing Turbo Boost Pads
  const rampLedMats: THREE.MeshStandardMaterial[] = [];
  let boostTex: THREE.CanvasTexture | null = null;

  if (features) {
    const rampTex = createRampChevronTexture();
    boostTex = createBoostPadTexture();
    disposables.push(rampTex, boostTex);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1d2432,
      roughness: 0.45,
      metalness: 0.65,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      roughness: 0.58,
      metalness: 0.15,
      emissive: 0xf59e0b,
      emissiveMap: rampTex,
      emissiveIntensity: 0.32,
    });
    const ledMat = new THREE.MeshStandardMaterial({
      color: trackId === 'kurogane' ? 0x00e5ff : 0xfbbf24,
      emissive: trackId === 'kurogane' ? 0x00d9ff : 0xf59e0b,
      emissiveIntensity: 2.1,
      roughness: 0.2,
    });
    rampLedMats.push(ledMat);

    const railGeoCache = new THREE.BoxGeometry(0.18, 0.36, 1);
    const strutGeo = new THREE.BoxGeometry(0.32, 1, 0.32);
    disposables.push(frameMat, deckMat, ledMat, railGeoCache, strutGeo);

    for (const ramp of features.ramps) {
      const rg = new THREE.Group();
      rg.position.set(ramp.x, ramp.y, ramp.z);
      rg.rotation.y = ramp.heading;

      // Extruded side-profile wedge geometry climbing toward +Z
      const halfL = ramp.length * 0.5;
      const wedgeShape = new THREE.Shape();
      wedgeShape.moveTo(-halfL, 0);
      wedgeShape.lineTo(halfL, 0);
      wedgeShape.lineTo(halfL, ramp.height);
      wedgeShape.closePath();

      const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, {
        depth: ramp.width,
        bevelEnabled: false,
      });
      wedgeGeo.translate(0, 0, -ramp.width * 0.5);
      // Rotate so shape X runs along +Z forward and extrusion depth runs along X width
      wedgeGeo.rotateY(-Math.PI / 2);
      const wedgeMesh = new THREE.Mesh(wedgeGeo, frameMat);
      wedgeMesh.receiveShadow = true;
      wedgeMesh.castShadow = !isSoftwareGl;
      rg.add(wedgeMesh);
      disposables.push(wedgeGeo);

      // High-grip angled top chevron launch deck
      const slopeLen = Math.hypot(ramp.length, ramp.height);
      const slopeAngle = Math.atan2(ramp.height, ramp.length);
      const deckGeo = new THREE.PlaneGeometry(ramp.width - 0.16, slopeLen);
      deckGeo.rotateX(-Math.PI / 2);
      const deckMesh = new THREE.Mesh(deckGeo, deckMat);
      deckMesh.position.set(0, ramp.height * 0.5 + 0.04, 0);
      deckMesh.rotation.x = -slopeAngle;
      rg.add(deckMesh);
      disposables.push(deckGeo);

      // Side angled safety rails + glowing LED edge guides
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(railGeoCache, frameMat);
        rail.scale.set(1, 1, slopeLen);
        rail.position.set(side * (ramp.width * 0.5 + 0.06), ramp.height * 0.5 + 0.16, 0);
        rail.rotation.x = -slopeAngle;
        rg.add(rail);

        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, slopeLen), ledMat);
        strip.position.set(side * (ramp.width * 0.5 - 0.02), ramp.height * 0.5 + 0.34, 0);
        strip.rotation.x = -slopeAngle;
        rg.add(strip);
        disposables.push(strip.geometry);
      }

      // Bright top launch lip bar
      const lipBar = new THREE.Mesh(new THREE.BoxGeometry(ramp.width + 0.24, 0.18, 0.24), ledMat);
      lipBar.position.set(0, ramp.height + 0.04, halfL - 0.08);
      rg.add(lipBar);
      disposables.push(lipBar.geometry);

      // Rear steel vertical bulkhead struts anchoring ramp to track
      for (const sx of [-ramp.width * 0.38, 0, ramp.width * 0.38]) {
        const strut = new THREE.Mesh(strutGeo, frameMat);
        strut.scale.set(1, ramp.height * 0.94, 1);
        strut.position.set(sx, ramp.height * 0.47, halfL - 0.18);
        rg.add(strut);
      }

      group.add(rg);
    }

    // 6 Glowing Turbo Boost Pads flush on asphalt
    const padMat = new THREE.MeshBasicMaterial({
      map: boostTex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const padFrameMat = new THREE.MeshStandardMaterial({
      color: 0x0b1628,
      roughness: 0.4,
      metalness: 0.7,
    });
    const padGeo = new THREE.PlaneGeometry(4.8, 9.2);
    padGeo.rotateX(-Math.PI / 2);
    const padSideGeo = new THREE.BoxGeometry(0.18, 0.09, 9.4);
    disposables.push(padMat, padFrameMat, padGeo, padSideGeo);

    for (const pad of features.boostPads) {
      const pg = new THREE.Group();
      pg.position.set(pad.x, pad.y + 0.045, pad.z);
      pg.rotation.y = pad.heading;
      const deck = new THREE.Mesh(padGeo, padMat);
      pg.add(deck);
      for (const side of [-1, 1]) {
        const edge = new THREE.Mesh(padSideGeo, padFrameMat);
        edge.position.set(side * 2.48, 0.02, 0);
        pg.add(edge);
      }
      group.add(pg);
    }
  }

  // 13. Floating Spinning Neon Sky Nitro Rings above all 8 stunt ramps
  const skyRings: SkyRingHandle[] = [];
  if (features) {
    const outerRingGeo = new THREE.TorusGeometry(4.1, 0.28, 10, 28);
    const innerRingGeo = new THREE.TorusGeometry(3.35, 0.12, 8, 24);
    const ringMatA = new THREE.MeshBasicMaterial({
      color: isNight ? 0x00f0ff : 0xffbe0b,
    });
    const ringMatB = new THREE.MeshBasicMaterial({
      color: isNight ? 0xff3b9a : 0x00e5ff,
    });
    disposables.push(outerRingGeo, innerRingGeo, ringMatA, ringMatB);

    for (const ramp of features.ramps) {
      const rx = ramp.x + ramp.tangentX * (ramp.length * 0.55 + 12);
      const rz = ramp.z + ramp.tangentZ * (ramp.length * 0.55 + 12);
      const ry = ramp.y + ramp.height + 2.8;
      const rg = new THREE.Group();
      const outer = new THREE.Mesh(outerRingGeo, ringMatA);
      const inner = new THREE.Mesh(innerRingGeo, ringMatB);
      rg.add(outer, inner);
      rg.position.set(rx, ry, rz);
      rg.rotation.y = ramp.heading;
      group.add(rg);
      skyRings.push({
        id: ramp.id,
        x: rx,
        y: ry,
        z: rz,
        radius: 4.1,
        mesh: rg,
        cooldown: 0,
      });
    }
  }

  // 14. Horizon Festival Spectacle: Drifting Hot-Air Balloons (day) / Sweeping Searchlights (night)
  const balloons: { group: THREE.Group; baseY: number; phase: number }[] = [];
  const searchlights: { mesh: THREE.Mesh; baseAngle: number; phase: number }[] = [];

  if (!isNight) {
    const envGeo = new THREE.SphereGeometry(11.5, 16, 12);
    envGeo.scale(1, 1.24, 1);
    const bandGeo = new THREE.TorusGeometry(11.2, 0.55, 6, 20);
    bandGeo.rotateX(Math.PI / 2);
    const basketGeo = new THREE.BoxGeometry(2.6, 2.2, 2.6);
    const basketMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.9 });
    const palette = [0xff595e, 0xffca3a, 0x1982c4, 0xff6f9e, 0x8ac926, 0x6a4c93];
    disposables.push(envGeo, bandGeo, basketGeo, basketMat);

    for (let i = 0; i < 6; i++) {
      const a = 0.25 + i * 0.98;
      const dist = 240 + (i % 3) * 95;
      const bg = new THREE.Group();
      const bMat = new THREE.MeshStandardMaterial({
        color: palette[i % palette.length],
        roughness: 0.65,
      });
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
      const env = new THREE.Mesh(envGeo, bMat);
      const band = new THREE.Mesh(bandGeo, stripeMat);
      band.position.y = 0.8;
      const basket = new THREE.Mesh(basketGeo, basketMat);
      basket.position.y = -17.5;
      bg.add(env, band, basket);
      const bx = 90 + Math.cos(a) * dist;
      const bz = -180 + Math.sin(a) * dist;
      const by = 52 + (i % 3) * 20;
      bg.position.set(bx, by, bz);
      group.add(bg);
      balloons.push({ group: bg, baseY: by, phase: i * 1.3 });
      disposables.push(bMat, stripeMat);
    }
  } else {
    const beamGeo = new THREE.ConeGeometry(16, 150, 16, 1, true);
    beamGeo.translate(0, 75, 0);
    const beamColors = [0x00f0ff, 0xff2b9d, 0xffbe0b, 0x38bdf8, 0xa855f7, 0x2dd4bf];
    disposables.push(beamGeo);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dist = 165 + (i % 2) * 80;
      const bMat = new THREE.MeshBasicMaterial({
        color: beamColors[i % beamColors.length],
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(beamGeo, bMat);
      beam.position.set(120 + Math.cos(a) * dist, -2, -20 + Math.sin(a) * dist);
      beam.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.24;
      group.add(beam);
      searchlights.push({ mesh: beam, baseAngle: a, phase: i * 1.1 });
      disposables.push(bMat);
    }
  }

  return {
    group,
    countdownLights,
    waterMesh,
    skyRings,
    updateAnimated(time: number) {
      if (waterMesh) {
        waterMesh.position.y = -3.8 + Math.sin(time * 1.1) * 0.22;
      }
      if (boostTex) {
        boostTex.offset.y = -(time * 2.6) % 1;
      }
      if (rampLedMats.length > 0) {
        const pulse = 1.65 + Math.sin(time * 5.2) * 0.55;
        for (const m of rampLedMats) m.emissiveIntensity = pulse;
      }
      for (let i = 0; i < skyRings.length; i++) {
        const r = skyRings[i];
        const inner = r.mesh.children[1];
        if (inner) inner.rotation.z = time * 2.4 + i;
        const pulseS = r.cooldown > 0 ? 1.25 : 1 + Math.sin(time * 4.0 + i) * 0.045;
        r.mesh.scale.set(pulseS, pulseS, 1);
      }
      for (const b of balloons) {
        b.group.position.y = b.baseY + Math.sin(time * 0.55 + b.phase) * 5.5;
        b.group.rotation.y = time * 0.14 + b.phase;
      }
      for (const sl of searchlights) {
        sl.mesh.rotation.z = Math.sin(time * 0.65 + sl.phase) * 0.36;
        sl.mesh.rotation.x = Math.cos(time * 0.45 + sl.phase) * 0.22;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
