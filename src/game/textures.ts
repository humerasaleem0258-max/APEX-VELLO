import * as THREE from 'three';
import { TRACK_META } from './config';
import type { TrackId } from './types';

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function makeWideCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface TrackTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  terrainMap: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  checkeredMap: THREE.CanvasTexture;
  buildingWindowMap: THREE.CanvasTexture;
  crowdMap: THREE.CanvasTexture;
  bannerMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  glowSpriteMap: THREE.CanvasTexture;
  skyDomeMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createTrackTextures(trackId: TrackId, maxAnisotropy: number): TrackTextureSet {
  const meta = TRACK_META[trackId];
  const biome = meta.biomeKey;
  const isNight = biome === 'night' || trackId === 'aurora_ice' || trackId === 'cinder_bay';
  const isWet = Boolean(meta.wetSurface);
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Ultra-detailed Asphalt diffuse + bump + roughnessMap (realistic aggregate stone, dual rubber grooves, tar seams, rain puddles)
  const [ac, actx] = makeCanvas(512);
  const baseAsphalt = isNight
    ? '#0f141e'
    : biome === 'desert'
      ? '#2b2421'
      : biome === 'alpine'
        ? '#202630'
        : biome === 'volcanic'
          ? '#1a181a'
          : '#1f2329';
  actx.fillStyle = baseAsphalt;
  actx.fillRect(0, 0, 512, 512);

  // Subtle asphalt tonal patching & weathered aggregate shifts
  for (let i = 0; i < 24; i++) {
    const px = Math.abs(Math.sin(i * 41.3)) * 512;
    const py = Math.abs(Math.sin(i * 19.7)) * 512;
    const pw = 54 + Math.abs(Math.sin(i * 7.1)) * 130;
    const ph = 72 + Math.abs(Math.cos(i * 5.3)) * 180;
    actx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.09)';
    actx.fillRect(px, py, pw, ph);
  }

  // Dense multi-tone crushed granite aggregate micro-grain
  for (let i = 0; i < 18000; i++) {
    const px = (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1) * 512;
    const py = (Math.abs(Math.sin(i * 78.233) * 19341.1234) % 1) * 512;
    const shade = 20 + Math.floor(Math.abs(Math.sin(i * 45.1)) * 52);
    const warmShift = biome === 'desert' ? 6 : biome === 'alpine' ? -2 : 0;
    actx.fillStyle = `rgba(${shade + warmShift},${shade + 2},${shade + 5 - warmShift},0.36)`;
    actx.fillRect(px, py, i % 3 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
  }

  // Dust / frost dusting on outer shoulders for biome cohesion
  if (biome === 'desert' || biome === 'alpine' || biome === 'volcanic') {
    const dustRgb =
      biome === 'desert' ? '194,122,74' : biome === 'alpine' ? '220,235,248' : '90,46,36';
    for (const [start, end] of [
      [0, 68],
      [512, 444],
    ] as const) {
      const dg = actx.createLinearGradient(start, 0, end, 0);
      dg.addColorStop(0, `rgba(${dustRgb},0.28)`);
      dg.addColorStop(1, `rgba(${dustRgb},0)`);
      actx.fillStyle = dg;
      actx.fillRect(Math.min(start, end), 0, 68, 512);
    }
  }

  // Deep rubberized racing line grooves
  for (const [startX, w, alpha] of [
    [94, 124, 0.48],
    [138, 44, 0.34],
    [290, 124, 0.48],
    [334, 44, 0.34],
  ] as const) {
    const grad = actx.createLinearGradient(startX, 0, startX + w, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, `rgba(0,0,0,${alpha})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = grad;
    actx.fillRect(startX, 0, w, 512);
  }

  // Longitudinal tar seams & hairline cracks
  actx.fillStyle = 'rgba(6,8,12,0.5)';
  actx.fillRect(198, 0, 2, 512);
  actx.fillRect(312, 0, 2, 512);

  // Edge lines with realistic tire scuff gaps
  actx.fillStyle = biome === 'night' ? '#7ce8ff' : biome === 'volcanic' ? '#ff9d5c' : '#eceff3';
  actx.fillRect(22, 0, 11, 512);
  actx.fillRect(479, 0, 11, 512);
  for (let i = 0; i < 80; i++) {
    const sy = Math.abs(Math.sin(i * 93.1)) * 512;
    actx.fillStyle = 'rgba(22,26,32,0.3)';
    actx.fillRect(22, sy, 11, 4);
    actx.fillRect(479, (sy + 180) % 512, 11, 4);
  }

  // Center dashed road markings
  actx.fillStyle =
    biome === 'night' ? 'rgba(255, 224, 102, 0.85)' : 'rgba(244, 246, 250, 0.74)';
  for (let y = 0; y < 512; y += 128) {
    actx.fillRect(251, y + 18, 10, 68);
  }

  // Asphalt Bump + PBR RoughnessMap (mirror-like wet puddles & worn sheen)
  const [abc, abctx] = makeCanvas(256);
  const [arc, arctx] = makeCanvas(256);
  abctx.fillStyle = '#808080';
  abctx.fillRect(0, 0, 256, 256);
  arctx.fillStyle = isWet ? '#4c4c4c' : '#c4c4c4';
  arctx.fillRect(0, 0, 256, 256);

  for (const gx of [65, 160]) {
    const rg = arctx.createLinearGradient(gx - 38, 0, gx + 38, 0);
    rg.addColorStop(0, 'rgba(0,0,0,0)');
    rg.addColorStop(0.5, isWet ? 'rgba(24,24,24,0.9)' : 'rgba(72,72,72,0.58)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    arctx.fillStyle = rg;
    arctx.fillRect(gx - 38, 0, 76, 256);
  }
  if (isWet) {
    for (let i = 0; i < 18; i++) {
      const px = Math.abs(Math.sin(i * 19.3)) * 220;
      const py = Math.abs(Math.cos(i * 33.7)) * 220;
      arctx.fillStyle = 'rgba(18,18,18,0.88)';
      arctx.beginPath();
      arctx.ellipse(px + 18, py + 18, 16 + (i % 12), 28 + (i % 20), 0, 0, Math.PI * 2);
      arctx.fill();
    }
  }
  for (let i = 0; i < 8000; i++) {
    const px = (Math.abs(Math.sin(i * 19.31)) * 256) | 0;
    const py = (Math.abs(Math.sin(i * 91.7)) * 256) | 0;
    const v = 68 + (((i * 37) % 116) | 0);
    abctx.fillStyle = `rgb(${v},${v},${v})`;
    abctx.fillRect(px, py, 2, 2);
    if (i % 3 === 0) {
      const rv = isWet ? 64 + (i % 70) : 178 + (i % 62);
      arctx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
      arctx.fillRect(px, py, 2, 2);
    }
  }

  // 2. Weathered FIA Racing Curbs per biome
  const [cc, cctx] = makeCanvas(256);
  const c1 =
    biome === 'night'
      ? meta.accentColor
      : biome === 'alpine'
        ? '#0284c7'
        : biome === 'forest'
          ? '#15803d'
          : biome === 'volcanic'
            ? '#ea580c'
            : '#c82323';
  const c2 = biome === 'night' ? '#131929' : '#edf0f4';
  for (let y = 0; y < 256; y += 64) {
    cctx.fillStyle = (y / 64) % 2 === 0 ? c1 : c2;
    cctx.fillRect(0, y, 256, 64);
    cctx.fillStyle = 'rgba(0,0,0,0.3)';
    cctx.fillRect(0, y, 256, 3);
  }
  cctx.fillStyle = 'rgba(0,0,0,0.26)';
  cctx.fillRect(0, 0, 22, 256);
  cctx.fillRect(234, 0, 22, 256);
  for (let i = 0; i < 1100; i++) {
    const px = Math.abs(Math.sin(i * 23.1)) * 256;
    const py = Math.abs(Math.cos(i * 61.9)) * 256;
    cctx.fillStyle = i % 3 === 0 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.09)';
    cctx.fillRect(px, py, 3, 2);
  }

  // 3. Detailed Terrain Texture for ALL 6 Biomes
  const [tc, tctx] = makeCanvas(512);
  if (biome === 'coastal') {
    tctx.fillStyle = '#476832';
    tctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 10000; i++) {
      const px = Math.abs(Math.sin(i * 13.7)) * 512;
      const py = Math.abs(Math.sin(i * 67.3)) * 512;
      const dry = i % 7 === 0;
      const r = dry ? 114 + (i % 24) : 54 + ((i * 23) % 36);
      const g = dry ? 106 + (i % 20) : 86 + ((i * 17) % 44);
      const b = dry ? 58 + (i % 18) : 36 + ((i * 11) % 24);
      tctx.fillStyle = `rgba(${r},${g},${b},0.38)`;
      tctx.fillRect(px, py, dry ? 6 : 4, dry ? 4 : 5);
    }
  } else if (biome === 'forest') {
    const autumn = trackId === 'kyoto_maple';
    const sakura = trackId === 'shizuoka_fuji';
    tctx.fillStyle = autumn ? '#5c4128' : sakura ? '#3b6637' : '#2d4d2c';
    tctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 11000; i++) {
      const px = Math.abs(Math.sin(i * 15.1)) * 512;
      const py = Math.abs(Math.sin(i * 71.9)) * 512;
      if (sakura && i % 9 === 0) {
        tctx.fillStyle = i % 18 === 0 ? 'rgba(255,198,219,0.58)' : 'rgba(247,156,190,0.48)';
        tctx.fillRect(px, py, 4, 4);
      } else {
        const r = autumn ? 115 + (i % 78) : sakura ? 48 + ((i * 17) % 34) : 36 + ((i * 19) % 38);
        const g = autumn ? 60 + (i % 45) : sakura ? 92 + ((i * 19) % 44) : 68 + ((i * 23) % 48);
        const b = autumn ? 28 + (i % 22) : sakura ? 42 + ((i * 11) % 24) : 32 + ((i * 11) % 26);
        tctx.fillStyle = `rgba(${r},${g},${b},0.4)`;
        tctx.fillRect(px, py, 5, 5);
      }
    }
  } else if (biome === 'alpine') {
    tctx.fillStyle = trackId === 'aurora_ice' ? '#7a9ab8' : '#dce7f2';
    tctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9500; i++) {
      const px = Math.abs(Math.sin(i * 18.7)) * 512;
      const py = Math.abs(Math.sin(i * 59.3)) * 512;
      const darkPatch = i % 11 === 0;
      const v = darkPatch ? 145 + (i % 35) : 210 + (i % 44);
      tctx.fillStyle = `rgba(${v - 6},${v},${v + 8},0.34)`;
      tctx.fillRect(px, py, darkPatch ? 10 : 5, darkPatch ? 5 : 4);
    }
  } else if (biome === 'volcanic') {
    tctx.fillStyle = '#1b1718';
    tctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const px = Math.abs(Math.sin(i * 14.3)) * 512;
      const py = Math.abs(Math.sin(i * 63.7)) * 512;
      const v = 22 + (i % 36);
      tctx.fillStyle = `rgba(${v + 4},${v},${v + 2},0.42)`;
      tctx.fillRect(px, py, 6, 4);
    }
    // Glowing subtle lava veins across volcanic terrain
    tctx.strokeStyle = 'rgba(255, 92, 24, 0.55)';
    tctx.lineWidth = 3;
    for (let v = 0; v < 5; v++) {
      tctx.beginPath();
      let x = (v * 112 + 30) % 512;
      tctx.moveTo(x, 0);
      for (let y = 0; y <= 512; y += 64) {
        x += Math.sin(y * 0.04 + v * 2.1) * 28;
        tctx.lineTo(x, y);
      }
      tctx.stroke();
    }
  } else if (biome === 'night') {
    tctx.fillStyle = '#0e131e';
    tctx.fillRect(0, 0, 512, 512);
    tctx.strokeStyle = 'rgba(42,74,118,0.28)';
    tctx.lineWidth = 2;
    for (let g = 0; g < 512; g += 64) {
      tctx.beginPath();
      tctx.moveTo(g, 0);
      tctx.lineTo(g, 512);
      tctx.stroke();
      tctx.beginPath();
      tctx.moveTo(0, g);
      tctx.lineTo(512, g);
      tctx.stroke();
    }
  } else {
    // Desert sandstone
    tctx.fillStyle = trackId === 'mojave_speed' ? '#c5925d' : '#b4623c';
    tctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 8500; i++) {
      const px = Math.abs(Math.sin(i * 17.3)) * 512;
      const py = Math.abs(Math.sin(i * 53.9)) * 512;
      const r = 152 + ((i * 29) % 56);
      const g = 84 + ((i * 19) % 44);
      const b = 46 + ((i * 13) % 30);
      tctx.fillStyle = `rgba(${r},${g},${b},0.38)`;
      tctx.fillRect(px, py, 9, 4);
    }
  }

  const [tbc, tbctx] = makeCanvas(256);
  tbctx.fillStyle = '#808080';
  tbctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const px = Math.abs(Math.sin(i * 31.1)) * 256;
    const py = Math.abs(Math.sin(i * 47.7)) * 256;
    const v = 64 + ((i * 43) % 124);
    tbctx.fillStyle = `rgb(${v},${v},${v})`;
    tbctx.fillRect(px, py, 3, 3);
  }

  // 4. Start/Finish Checkered banner & line
  const [ckc, ckctx] = makeCanvas(512);
  const sq = 32;
  for (let y = 0; y < 512; y += sq) {
    for (let x = 0; x < 512; x += sq) {
      ckctx.fillStyle = ((x / sq + y / sq) | 0) % 2 === 0 ? '#eef1f5' : '#11161f';
      ckctx.fillRect(x, y, sq, sq);
    }
  }

  // 5. Building window facade for Night Skyline circuits
  const [bc, bctx] = makeCanvas(256);
  bctx.fillStyle = '#0c111d';
  bctx.fillRect(0, 0, 256, 256);
  for (let y = 8; y < 256; y += 18) {
    for (let x = 8; x < 256; x += 22) {
      const lit = Math.abs(Math.sin(x * 12.7 + y * 31.3)) > 0.34;
      if (lit) {
        const cyan = Math.abs(Math.sin(x * 5.2 + y * 2.1)) > 0.6;
        bctx.fillStyle = cyan
          ? '#4ae8ff'
          : Math.abs(Math.sin(y * 9.1)) > 0.68
            ? '#ff4da6'
            : '#ffe3b3';
        bctx.fillRect(x, y, 15, 9);
      } else {
        bctx.fillStyle = '#182135';
        bctx.fillRect(x, y, 15, 9);
      }
    }
  }

  // 6. Grandstand spectator crowd CanvasTexture
  const [crc, crctx] = makeWideCanvas(512, 128);
  crctx.fillStyle = isNight ? '#111929' : '#242c3b';
  crctx.fillRect(0, 0, 512, 128);
  const shirtPalette = [
    '#e11d48',
    '#2563eb',
    '#f59e0b',
    '#e2e8f0',
    '#10b981',
    '#64748b',
    '#0ea5e9',
    '#1e293b',
  ];
  for (let row = 0; row < 5; row++) {
    const ry = 14 + row * 23;
    crctx.fillStyle = 'rgba(0,0,0,0.4)';
    crctx.fillRect(0, ry + 12, 512, 8);
    for (let x = 6; x < 508; x += 10) {
      const skip = Math.abs(Math.sin(x * 13.3 + row * 7.7)) > 0.86;
      if (skip) continue;
      const c =
        shirtPalette[
          Math.floor(Math.abs(Math.sin(x * 3.1 + row * 11.4)) * shirtPalette.length) %
            shirtPalette.length
        ];
      crctx.fillStyle = c;
      crctx.fillRect(x, ry + 2, 7, 10);
      crctx.fillStyle = '#d4a373';
      crctx.fillRect(x + 1.5, ry - 4, 4, 4);
    }
  }

  // 7. Motorsport Sponsor Gantry Banner
  const [bnc, bnctx] = makeWideCanvas(1024, 128);
  bnctx.fillStyle = '#0c111b';
  bnctx.fillRect(0, 0, 1024, 128);
  bnctx.fillStyle = meta.accentColor;
  bnctx.fillRect(0, 0, 1024, 12);
  bnctx.fillRect(0, 116, 1024, 12);
  bnctx.fillStyle = '#f8fafc';
  bnctx.font = 'italic 800 56px Barlow Condensed, sans-serif';
  bnctx.textAlign = 'center';
  bnctx.textBaseline = 'middle';
  bnctx.fillText('APEX VELO  ·  GT SERIES', 512, 66);

  // 8. Soft radial contact shadow disc
  const [sc, sctx] = makeCanvas(256);
  const sgrad = sctx.createRadialGradient(128, 128, 14, 128, 128, 122);
  sgrad.addColorStop(0, 'rgba(0,0,0,0.84)');
  sgrad.addColorStop(0.55, 'rgba(0,0,0,0.4)');
  sgrad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 256, 256);

  // 9. Soft radial additive bloom/halo sprite texture (headlights, taillights, sun flare, ember glow)
  const [gc, gctx] = makeCanvas(128);
  const ggrad = gctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  ggrad.addColorStop(0, 'rgba(255,255,255,1.0)');
  ggrad.addColorStop(0.22, 'rgba(255,255,255,0.62)');
  ggrad.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  ggrad.addColorStop(1, 'rgba(255,255,255,0)');
  gctx.fillStyle = ggrad;
  gctx.fillRect(0, 0, 128, 128);

  // 10. Photorealistic Equirectangular Sky Dome (HDR-like horizon scattering, volumetric clouds, stars, aurora)
  const [skyc, skyctx] = makeWideCanvas(1024, 512);
  const skyGrad = skyctx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0, meta.skyTop);
  skyGrad.addColorStop(0.36, meta.skyTop);
  skyGrad.addColorStop(0.49, meta.skyHorizon);
  skyGrad.addColorStop(0.55, meta.fogColor);
  skyGrad.addColorStop(1, isNight ? '#060a14' : biome === 'volcanic' ? '#2c1210' : meta.skyTop);
  skyctx.fillStyle = skyGrad;
  skyctx.fillRect(0, 0, 1024, 512);

  if (isNight) {
    // Crisp starfield
    for (let i = 0; i < 420; i++) {
      const sx = Math.abs(Math.sin(i * 123.4)) * 1024;
      const sy = Math.abs(Math.sin(i * 51.7)) * 225;
      const a = 0.3 + Math.abs(Math.sin(i * 19.3)) * 0.7;
      skyctx.fillStyle = `rgba(225,240,255,${a.toFixed(2)})`;
      skyctx.fillRect(sx, sy, i % 8 === 0 ? 2 : 1.3, i % 8 === 0 ? 2 : 1.3);
    }
    // Moon corona
    const moonGrad = skyctx.createRadialGradient(740, 118, 6, 740, 118, 72);
    moonGrad.addColorStop(0, 'rgba(235,244,255,0.96)');
    moonGrad.addColorStop(0.2, 'rgba(130,180,255,0.34)');
    moonGrad.addColorStop(1, 'rgba(80,120,220,0)');
    skyctx.fillStyle = moonGrad;
    skyctx.fillRect(640, 20, 200, 200);

    // Shimmering Aurora Borealis on Polar Night circuit
    if (trackId === 'aurora_ice') {
      for (let b = 0; b < 5; b++) {
        const ax = 140 + b * 170;
        const ag = skyctx.createLinearGradient(ax - 70, 60, ax + 70, 210);
        ag.addColorStop(0, 'rgba(45,212,191,0)');
        ag.addColorStop(0.45, b % 2 === 0 ? 'rgba(45,212,191,0.38)' : 'rgba(56,189,248,0.32)');
        ag.addColorStop(0.75, 'rgba(168,85,247,0.22)');
        ag.addColorStop(1, 'rgba(45,212,191,0)');
        skyctx.fillStyle = ag;
        skyctx.beginPath();
        skyctx.moveTo(ax - 80, 205);
        skyctx.quadraticCurveTo(ax, 70 + (b % 2) * 30, ax + 90, 185);
        skyctx.lineTo(ax + 120, 225);
        skyctx.lineTo(ax - 95, 225);
        skyctx.closePath();
        skyctx.fill();
      }
    }
  } else {
    // Rich photorealistic solar disc + Rayleigh scattering corona
    const sunX = 520;
    const sunY = biome === 'volcanic' ? 235 : biome === 'desert' ? 215 : 172;
    const sunGrad = skyctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 210);
    sunGrad.addColorStop(0, 'rgba(255,254,242,1.0)');
    sunGrad.addColorStop(0.1, biome === 'volcanic' ? 'rgba(255,140,70,0.78)' : 'rgba(255,232,180,0.68)');
    sunGrad.addColorStop(0.36, biome === 'volcanic' ? 'rgba(220,70,40,0.26)' : 'rgba(255,198,125,0.2)');
    sunGrad.addColorStop(1, 'rgba(255,190,110,0)');
    skyctx.fillStyle = sunGrad;
    skyctx.fillRect(0, 0, 1024, 512);

    // Multi-layered volumetric cumulus clouds (lit tops + cool shadowed undersides)
    for (let c = 0; c < 42; c++) {
      const cx = (c * 83 + Math.sin(c * 5.2) * 40) % 1024;
      const cy = 96 + Math.abs(Math.sin(c * 3.7)) * 120;
      const w = 48 + Math.abs(Math.cos(c * 8.1)) * 96;
      const h = 12 + Math.abs(Math.sin(c * 6.3)) * 22;
      // Cloud underside shadow
      const shg = skyctx.createRadialGradient(cx, cy + h * 0.35, h * 0.1, cx, cy + h * 0.2, w * 0.92);
      shg.addColorStop(
        0,
        biome === 'volcanic' ? 'rgba(55,24,20,0.34)' : 'rgba(120,145,178,0.26)',
      );
      shg.addColorStop(1, 'rgba(0,0,0,0)');
      skyctx.fillStyle = shg;
      skyctx.beginPath();
      skyctx.ellipse(cx, cy + h * 0.25, w * 0.92, h * 0.85, 0, 0, Math.PI * 2);
      skyctx.fill();
      // Cloud sunlit upper puff
      const cg = skyctx.createRadialGradient(cx, cy - h * 0.25, h * 0.08, cx, cy, w);
      const topCol =
        biome === 'desert'
          ? 'rgba(255,214,178,0.48)'
          : biome === 'volcanic'
            ? 'rgba(255,148,108,0.4)'
            : 'rgba(255,253,248,0.58)';
      cg.addColorStop(0, topCol);
      cg.addColorStop(0.58, 'rgba(225,235,248,0.22)');
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      skyctx.fillStyle = cg;
      skyctx.beginPath();
      skyctx.ellipse(cx, cy, w, h, 0, 0, Math.PI * 2);
      skyctx.fill();
    }
  }

  const asphaltMap = finalizeTexture(ac, true, aniso, 1, 1);
  const asphaltBump = finalizeTexture(abc, false, aniso, 1, 1);
  const asphaltRoughness = finalizeTexture(arc, false, aniso, 1, 1);
  const curbMap = finalizeTexture(cc, true, aniso, 1, 1);
  const terrainMap = finalizeTexture(tc, true, aniso, 54, 54);
  const terrainBump = finalizeTexture(tbc, false, aniso, 54, 54);
  const checkeredMap = finalizeTexture(ckc, true, aniso, 2, 1);
  const buildingWindowMap = finalizeTexture(bc, true, aniso, 2, 4);
  const crowdMap = finalizeTexture(crc, true, aniso, 4, 1);
  const bannerMap = new THREE.CanvasTexture(bnc);
  bannerMap.colorSpace = THREE.SRGBColorSpace;
  bannerMap.anisotropy = aniso;
  bannerMap.needsUpdate = true;
  const contactShadowMap = new THREE.CanvasTexture(sc);
  contactShadowMap.needsUpdate = true;
  const glowSpriteMap = new THREE.CanvasTexture(gc);
  glowSpriteMap.colorSpace = THREE.SRGBColorSpace;
  glowSpriteMap.needsUpdate = true;
  const skyDomeMap = new THREE.CanvasTexture(skyc);
  skyDomeMap.colorSpace = THREE.SRGBColorSpace;
  skyDomeMap.needsUpdate = true;

  return {
    asphaltMap,
    asphaltBump,
    asphaltRoughness,
    curbMap,
    terrainMap,
    terrainBump,
    checkeredMap,
    buildingWindowMap,
    crowdMap,
    bannerMap,
    contactShadowMap,
    glowSpriteMap,
    skyDomeMap,
    dispose() {
      asphaltMap.dispose();
      asphaltBump.dispose();
      asphaltRoughness.dispose();
      curbMap.dispose();
      terrainMap.dispose();
      terrainBump.dispose();
      checkeredMap.dispose();
      buildingWindowMap.dispose();
      crowdMap.dispose();
      bannerMap.dispose();
      contactShadowMap.dispose();
      glowSpriteMap.dispose();
      skyDomeMap.dispose();
    },
  };
}
