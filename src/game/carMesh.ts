import * as THREE from 'three';
import type { CarCustomization, RimStyle, WingStyle } from './types';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  paintMaterials: THREE.MeshPhysicalMaterial[];
  accentMaterials: THREE.MeshStandardMaterial[];
  rimMaterials: THREE.MeshStandardMaterial[];
  brakeLightMat: THREE.MeshStandardMaterial;
  underglowMesh: THREE.Mesh;
  underglowMat: THREE.MeshBasicMaterial;
  wingGroups: Record<WingStyle, THREE.Group>;
  stripeMesh: THREE.Object3D;
  frontWheelPivots: THREE.Group[];
  allWheelSpinners: THREE.Group[];
  wheelRimSets: Record<RimStyle, THREE.Object3D[]>;
  flames: THREE.Mesh[];
  cockpitGroup: THREE.Group;
  steeringWheelPivot: THREE.Group;
  dashLedMat: THREE.MeshStandardMaterial;
  shadowDisc: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  applyCustomization: (c: CarCustomization) => void;
  setBrakeLights: (braking: boolean) => void;
  setNitroFlames: (active: boolean, t: number) => void;
  setHitFlash: (amount: number) => void;
  setCockpitView: (
    active: boolean,
    steerAngle: number,
    rpm: number,
    speedKmh?: number,
    gear?: number,
    nitroPct?: number,
  ) => void;
  setNightLights: (enabled: boolean) => void;
}

function buildRimVisual(style: RimStyle, mat: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  const hubGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.29, 10);
  hubGeo.rotateZ(Math.PI / 2);
  g.add(new THREE.Mesh(hubGeo, mat));

  const ringGeo = new THREE.TorusGeometry(0.22, 0.025, 8, 20);
  ringGeo.rotateY(Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, mat);
  ring.position.x = 0.13;
  g.add(ring);

  const count = style === 'fiveSpoke' ? 5 : style === 'mesh' ? 10 : 8;
  const spokeGeo = new THREE.BoxGeometry(0.035, 0.21, style === 'fiveSpoke' ? 0.055 : 0.028);
  for (let i = 0; i < count; i++) {
    const spoke = new THREE.Mesh(spokeGeo, mat);
    const angle = (i / count) * Math.PI * 2;
    spoke.position.x = 0.125;
    spoke.position.y = Math.cos(angle) * 0.11;
    spoke.position.z = Math.sin(angle) * 0.11;
    spoke.rotation.x = angle + (style === 'turbine' ? 0.35 : 0);
    g.add(spoke);
  }
  return g;
}

function makeWingGroup(
  style: WingStyle,
  carbonMat: THREE.MeshStandardMaterial,
  paintMat: THREE.MeshPhysicalMaterial,
  accentMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  if (style === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.08, 0.26), carbonMat);
    lip.position.set(0, 0.94, -2.02);
    lip.rotation.x = 0.28;
    lip.castShadow = true;
    g.add(lip);
  } else if (style === 'gt') {
    const pylonGeo = new THREE.BoxGeometry(0.06, 0.34, 0.24);
    const leftP = new THREE.Mesh(pylonGeo, carbonMat);
    leftP.position.set(-0.56, 1.07, -1.94);
    leftP.rotation.x = -0.18;
    const rightP = leftP.clone();
    rightP.position.x = 0.56;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.055, 0.34), carbonMat);
    blade.position.set(0, 1.24, -2.0);
    blade.rotation.x = 0.16;
    blade.castShadow = true;
    const endGeo = new THREE.BoxGeometry(0.04, 0.22, 0.42);
    const epL = new THREE.Mesh(endGeo, accentMat);
    epL.position.set(-0.97, 1.23, -2.0);
    const epR = epL.clone();
    epR.position.x = 0.97;
    g.add(leftP, rightP, blade, epL, epR);
  } else {
    // Time Attack wide swan-neck aero
    const pylonGeo = new THREE.BoxGeometry(0.065, 0.46, 0.3);
    const leftP = new THREE.Mesh(pylonGeo, carbonMat);
    leftP.position.set(-0.68, 1.15, -2.02);
    leftP.rotation.x = -0.22;
    const rightP = leftP.clone();
    rightP.position.x = 0.68;
    const main = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.06, 0.42), carbonMat);
    main.position.set(0, 1.38, -2.08);
    main.rotation.x = 0.2;
    main.castShadow = true;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.04, 0.2), paintMat);
    upper.position.set(0, 1.48, -2.2);
    upper.rotation.x = 0.34;
    const endGeo = new THREE.BoxGeometry(0.045, 0.38, 0.56);
    const epL = new THREE.Mesh(endGeo, accentMat);
    epL.position.set(-1.08, 1.36, -2.1);
    const epR = epL.clone();
    epR.position.x = 1.08;
    g.add(leftP, rightP, main, upper, epL, epR);
  }
  return g;
}

export function createCarRig(
  initial: CarCustomization,
  contactShadowMap: THREE.Texture,
  glowSpriteMap?: THREE.Texture,
): CarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initial.paintHex),
    metalness: initial.paintMetalness,
    roughness: initial.paintRoughness,
    clearcoat: 0.92,
    clearcoatRoughness: 0.09,
    envMapIntensity: 0.92,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initial.accentHex),
    metalness: 0.45,
    roughness: 0.28,
  });

  // Shared lightweight procedural carbon-fiber weave texture
  const cfCanvas = document.createElement('canvas');
  cfCanvas.width = 64;
  cfCanvas.height = 64;
  const cfCtx = cfCanvas.getContext('2d');
  if (cfCtx) {
    cfCtx.fillStyle = '#151921';
    cfCtx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        cfCtx.fillStyle = ((x + y) / 8) % 2 === 0 ? '#242b38' : '#11151d';
        cfCtx.fillRect(x, y, 8, 8);
      }
    }
  }
  const cfTex = new THREE.CanvasTexture(cfCanvas);
  cfTex.wrapS = THREE.RepeatWrapping;
  cfTex.wrapT = THREE.RepeatWrapping;
  cfTex.repeat.set(8, 8);
  cfTex.colorSpace = THREE.SRGBColorSpace;

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: cfTex,
    metalness: 0.42,
    roughness: 0.38,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x121418,
    metalness: 0.04,
    roughness: 0.9,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    metalness: 0.25,
    roughness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.1,
    transparent: true,
    opacity: 0.88,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initial.rimHex),
    metalness: 0.92,
    roughness: 0.16,
    envMapIntensity: 1.4,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991111,
    emissive: 0xff1111,
    emissiveIntensity: 0.85,
    roughness: 0.18,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf4f9ff,
    emissive: 0xe2f2ff,
    emissiveIntensity: 2.6,
    roughness: 0.08,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    metalness: 0.55,
    roughness: 0.3,
  });

  const exhaustMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.96,
    roughness: 0.15,
    emissive: 0x10203a,
    emissiveIntensity: 0.22,
  });

  // 1. Primary sculpted curved GT side-profile chassis (smooth fastback curves + crisp bevels)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.12, 0.24);
  hullShape.lineTo(2.12, 0.21);
  hullShape.quadraticCurveTo(2.26, 0.26, 2.24, 0.45);
  hullShape.quadraticCurveTo(2.16, 0.64, 1.98, 0.69);
  hullShape.quadraticCurveTo(1.52, 0.79, 1.18, 0.82);
  hullShape.quadraticCurveTo(0.45, 0.89, -0.35, 0.92);
  hullShape.quadraticCurveTo(-1.32, 0.95, -1.84, 0.93);
  hullShape.quadraticCurveTo(-2.16, 0.88, -2.21, 0.68);
  hullShape.lineTo(-2.22, 0.42);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.085,
    bevelSegments: 5,
    curveSegments: 16,
  });
  hullGeo.center();
  // Rotate so extrusion axis aligns along X and nose points +Z
  hullGeo.rotateY(-Math.PI / 2);
  const hullMesh = new THREE.Mesh(hullGeo, paintMat);
  hullMesh.position.set(0, 0.58, 0);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // 2. Sculpted curved cockpit canopy / fastback greenhouse
  const canopyShape = new THREE.Shape();
  canopyShape.moveTo(-1.32, 0);
  canopyShape.lineTo(1.08, 0);
  canopyShape.quadraticCurveTo(0.76, 0.34, 0.44, 0.46);
  canopyShape.quadraticCurveTo(-0.08, 0.52, -0.64, 0.46);
  canopyShape.quadraticCurveTo(-1.02, 0.32, -1.32, 0);
  canopyShape.closePath();

  const canopyGeo = new THREE.ExtrudeGeometry(canopyShape, {
    depth: 1.24,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.065,
    bevelSegments: 4,
    curveSegments: 14,
  });
  canopyGeo.center();
  canopyGeo.rotateY(-Math.PI / 2);
  const canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
  canopyMesh.position.set(0, 1.07, -0.18);
  canopyMesh.castShadow = true;
  bodyGroup.add(canopyMesh);

  // Roof cap panel in body paint
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.06, 0.96), paintMat);
  roofCap.position.set(0, 1.32, -0.22);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  // 3. Center livery racing stripe (flush on hood, roof & rear deck)
  const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.016, 1.32), accentMat);
  hoodStripe.position.set(0, 0.895, 1.05);
  hoodStripe.rotation.x = 0.115;
  const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.94), accentMat);
  roofStripe.position.set(0, 1.352, -0.22);
  const deckStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.72), accentMat);
  deckStripe.position.set(0, 1.015, -1.72);
  const stripeMesh = new THREE.Group();
  stripeMesh.add(hoodStripe, roofStripe, deckStripe);
  stripeMesh.visible = initial.liveryStripe;
  bodyGroup.add(stripeMesh);

  // Hood aero vent recess (sleek flush carbon extractor)
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.016, 0.36), carbonMat);
  hoodVent.position.set(0, 0.848, 1.54);
  hoodVent.rotation.x = 0.145;
  bodyGroup.add(hoodVent);

  // 4. Lower carbon splitter, side skirts, side air intakes & aggressive rear diffuser with fins
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.075, 0.56), carbonMat);
  splitter.position.set(0, 0.21, 2.16);
  bodyGroup.add(splitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.24, 0.12), carbonMat);
  grille.position.set(0, 0.36, 2.34);
  bodyGroup.add(grille);

  const skirtGeo = new THREE.BoxGeometry(0.16, 0.11, 2.48);
  const skirtL = new THREE.Mesh(skirtGeo, carbonMat);
  skirtL.position.set(-1.01, 0.23, -0.02);
  const skirtR = skirtL.clone();
  skirtR.position.x = 1.01;
  bodyGroup.add(skirtL, skirtR);

  // Side sculpted intake scoops (sleek recessed side blades)
  const intakeGeo = new THREE.BoxGeometry(0.05, 0.28, 0.72);
  const intL = new THREE.Mesh(intakeGeo, carbonMat);
  intL.position.set(-0.97, 0.56, -0.58);
  const intR = intL.clone();
  intR.position.x = 0.97;
  bodyGroup.add(intL, intR);

  // Rear carbon fascia panel proud of beveled hull (eliminates flat red box back)
  const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.34, 0.14), carbonMat);
  rearFascia.position.set(0, 0.66, -2.31);
  bodyGroup.add(rearFascia);

  const rearLower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 0.24), carbonMat);
  rearLower.position.set(0, 0.31, -2.26);
  bodyGroup.add(rearLower);

  // Diffuser vertical aero strakes
  const finGeo = new THREE.BoxGeometry(0.04, 0.24, 0.28);
  for (const fx of [-0.66, -0.22, 0.22, 0.66]) {
    const fin = new THREE.Mesh(finGeo, carbonMat);
    fin.position.set(fx, 0.26, -2.3);
    bodyGroup.add(fin);
  }

  // Center rear license plate plaque
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xe6eaef, roughness: 0.45, metalness: 0.1 });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.04), plateMat);
  plate.position.set(0, 0.52, -2.375);
  bodyGroup.add(plate);

  // 5. Twin titanium exhaust pipes + nitro flame cones
  const exGeo = new THREE.CylinderGeometry(0.072, 0.08, 0.3, 12);
  exGeo.rotateX(Math.PI / 2);
  const flames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.095, 0.95, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });

  const boreMat = new THREE.MeshBasicMaterial({ color: 0x05070a });
  const boreGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.08, 12);
  boreGeo.rotateX(Math.PI / 2);

  for (const ex of [-0.46, 0.46]) {
    const pipe = new THREE.Mesh(exGeo, exhaustMat);
    pipe.position.set(ex, 0.32, -2.36);
    bodyGroup.add(pipe);

    const bore = new THREE.Mesh(boreGeo, boreMat);
    bore.position.set(ex, 0.32, -2.49);
    bodyGroup.add(bore);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, 0.32, -2.86);
    flame.visible = false;
    bodyGroup.add(flame);
    flames.push(flame);
  }

  // 6. Wing mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.24, 0.09, 0.14);
  const mirL = new THREE.Mesh(mirrorGeo, paintMat);
  mirL.position.set(-0.98, 0.98, 0.42);
  const mirR = mirL.clone();
  mirR.position.x = 0.98;
  bodyGroup.add(mirL, mirR);

  // 7. LED Headlights & crisp proud wrap-around taillight pods + center light blade
  const hlGeo = new THREE.BoxGeometry(0.5, 0.1, 0.14);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-0.62, 0.62, 2.28);
  hlL.rotation.y = -0.18;
  const hlR = new THREE.Mesh(hlGeo, headlightMat);
  hlR.position.set(0.62, 0.62, 2.28);
  hlR.rotation.y = 0.18;
  bodyGroup.add(hlL, hlR);

  const tailPodGeo = new THREE.BoxGeometry(0.52, 0.11, 0.08);
  const tailL = new THREE.Mesh(tailPodGeo, brakeLightMat);
  tailL.position.set(-0.62, 0.72, -2.36);
  const tailR = new THREE.Mesh(tailPodGeo, brakeLightMat);
  tailR.position.set(0.62, 0.72, -2.36);
  const tailCenterBlade = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.045, 0.06), brakeLightMat);
  tailCenterBlade.position.set(0, 0.72, -2.365);
  bodyGroup.add(tailL, tailR, tailCenterBlade);

  // Photorealistic additive glow halo sprites + projected road headlight beams
  const headlightGlowSprites: THREE.Sprite[] = [];
  const taillightGlowSprites: THREE.Sprite[] = [];
  const headlightBeams: THREE.Mesh[] = [];
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xdcf0ff,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.ConeGeometry(2.3, 14, 14, 1, true);
  beamGeo.rotateX(-Math.PI / 2);

  for (const side of [-0.62, 0.62]) {
    if (glowSpriteMap) {
      const hSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowSpriteMap,
          color: 0xdff2ff,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      hSprite.position.set(side, 0.62, 2.38);
      hSprite.scale.set(0.72, 0.4, 1);
      bodyGroup.add(hSprite);
      headlightGlowSprites.push(hSprite);

      const tSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowSpriteMap,
          color: 0xff2424,
          transparent: true,
          opacity: 0.4,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      tSprite.position.set(side, 0.72, -2.44);
      tSprite.scale.set(1.1, 0.55, 1);
      bodyGroup.add(tSprite);
      taillightGlowSprites.push(tSprite);
    }

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side, 0.52, 9.2);
    beam.scale.set(1, 0.35, 1);
    beam.visible = false;
    root.add(beam);
    headlightBeams.push(beam);
  }

  // 8. Flared wheel arch accent trims
  const archGeo = new THREE.TorusGeometry(0.41, 0.045, 6, 16, Math.PI);
  archGeo.rotateY(Math.PI / 2);
  for (const ax of [-0.94, 0.94]) {
    for (const az of [1.34, -1.3]) {
      const arch = new THREE.Mesh(archGeo, carbonMat);
      arch.position.set(ax, 0.36, az);
      bodyGroup.add(arch);
    }
  }

  // 9. Selectable Aero Wing Variants
  const wingGroups: Record<WingStyle, THREE.Group> = {
    lip: makeWingGroup('lip', carbonMat, paintMat, accentMat),
    gt: makeWingGroup('gt', carbonMat, paintMat, accentMat),
    timeAttack: makeWingGroup('timeAttack', carbonMat, paintMat, accentMat),
  };
  (Object.keys(wingGroups) as WingStyle[]).forEach((k) => {
    wingGroups[k].visible = k === initial.wingStyle;
    bodyGroup.add(wingGroups[k]);
  });

  // 10. Four articulated wheels (front steer pivots + spin + caliper + swappable rims)
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.14, 0.18, 0.12);

  const frontWheelPivots: THREE.Group[] = [];
  const allWheelSpinners: THREE.Group[] = [];
  const wheelRimSets: Record<RimStyle, THREE.Object3D[]> = {
    fiveSpoke: [],
    mesh: [],
    turbine: [],
  };

  const wheelPositions: [number, number, number, boolean][] = [
    [-0.95, 0.36, 1.34, true],
    [0.95, 0.36, 1.34, true],
    [-0.97, 0.36, -1.3, false],
    [0.97, 0.36, -1.3, false],
  ];

  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);
    root.add(pivot);
    if (isFront) frontWheelPivots.push(pivot);

    // Fixed brake caliper + metallic ventilated rotor inside wheel
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wx < 0 ? 0.04 : -0.04, 0.06, -0.14);
    pivot.add(caliper);

    const spinner = new THREE.Group();
    pivot.add(spinner);
    allWheelSpinners.push(spinner);

    const rotorGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.04, 16);
    rotorGeo.rotateZ(Math.PI / 2);
    const rotor = new THREE.Mesh(
      rotorGeo,
      new THREE.MeshStandardMaterial({ color: 0x7b8594, metalness: 0.9, roughness: 0.28 }),
    );
    rotor.position.x = wx < 0 ? -0.05 : 0.05;
    spinner.add(rotor);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spinner.add(tire);

    const mirrorSide = wx < 0 ? -1 : 1;
    for (const style of ['fiveSpoke', 'mesh', 'turbine'] as RimStyle[]) {
      const rim = buildRimVisual(style, rimMat);
      rim.scale.x = mirrorSide;
      rim.visible = style === initial.rimStyle;
      spinner.add(rim);
      wheelRimSets[style].push(rim);
    }
  }

  // 10b. Detailed First-Person Cockpit Interior (dashboard, live digital cluster, steering wheel, sealed A-pillars)
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(cockpitGroup);

  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 128;
  const dashCtx = dashCanvas.getContext('2d');
  const dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;
  let lastDashKey = '';

  const drawDashCluster = (speedKmh: number, gear: number, rpm: number, nitroPct: number) => {
    if (!dashCtx) return;
    const key = `${speedKmh}|${gear}|${Math.round(rpm / 250)}|${Math.round(nitroPct / 5)}`;
    if (key === lastDashKey) return;
    lastDashKey = key;

    dashCtx.fillStyle = '#070b12';
    dashCtx.fillRect(0, 0, 512, 128);

    // 10 RPM shift-light segments across the top edge
    const segs = 10;
    const activeSegs = Math.min(segs, Math.max(0, Math.round((rpm / 8400) * segs)));
    for (let i = 0; i < segs; i++) {
      const lit = i < activeSegs;
      dashCtx.fillStyle = !lit
        ? '#1a2232'
        : i >= 8
          ? '#ff2a2a'
          : i >= 5
            ? '#f59e0b'
            : '#22d3ee';
      dashCtx.fillRect(22 + i * 47, 14, 39, 16);
    }

    // Center Gear Indicator
    dashCtx.fillStyle = '#f8fafc';
    dashCtx.font = 'bold 68px Barlow Condensed, sans-serif';
    dashCtx.textAlign = 'center';
    dashCtx.textBaseline = 'middle';
    dashCtx.fillText(gear === -1 ? 'R' : String(gear), 256, 76);

    // Left Speed Readout
    dashCtx.fillStyle = '#38bdf8';
    dashCtx.font = 'bold 46px JetBrains Mono, monospace';
    dashCtx.textAlign = 'left';
    dashCtx.fillText(String(speedKmh).padStart(3, '0'), 28, 72);
    dashCtx.fillStyle = '#64748b';
    dashCtx.font = 'bold 16px JetBrains Mono, monospace';
    dashCtx.fillText('KM/H', 28, 108);

    // Right Nitro Bar
    dashCtx.fillStyle = '#94a3b8';
    dashCtx.font = 'bold 16px JetBrains Mono, monospace';
    dashCtx.textAlign = 'right';
    dashCtx.fillText(`N2O ${Math.round(nitroPct)}%`, 484, 58);
    dashCtx.fillStyle = '#1e293b';
    dashCtx.fillRect(344, 74, 140, 18);
    dashCtx.fillStyle = nitroPct > 25 ? '#00e5ff' : '#f97316';
    dashCtx.fillRect(344, 74, (140 * Math.max(0, Math.min(100, nitroPct))) / 100, 18);

    dashTex.needsUpdate = true;
  };
  drawDashCluster(0, 1, 1100, 100);

  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x12161f,
    roughness: 0.78,
    metalness: 0.12,
  });
  const dashTrimMat = new THREE.MeshStandardMaterial({
    color: 0x2a3140,
    roughness: 0.42,
    metalness: 0.55,
  });
  const dashLedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: dashTex,
    emissive: 0xffffff,
    emissiveMap: dashTex,
    emissiveIntensity: 1.35,
    roughness: 0.18,
  });

  // Main dashboard cowl (matte dark with slightly lowered top so painted hood peeks through)
  const dashMain = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.26, 0.56), dashMat);
  dashMain.position.set(0, 0.79, 0.66);
  cockpitGroup.add(dashMain);

  // Subtle metallic lower trim bar and corner vent pods
  const dashAccentStrip = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.018, 0.04), dashTrimMat);
  dashAccentStrip.position.set(0, 0.895, 0.375);
  cockpitGroup.add(dashAccentStrip);

  const ventGeo = new THREE.BoxGeometry(0.14, 0.055, 0.03);
  const ventL = new THREE.Mesh(ventGeo, dashTrimMat);
  ventL.position.set(-0.62, 0.86, 0.378);
  const ventR = ventL.clone();
  ventR.position.x = 0.62;
  cockpitGroup.add(ventL, ventR);

  // Instrument binnacle hood (matte dark so it never glares white) & crisp raised digital cluster
  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.145, 0.22), dashMat);
  binnacle.position.set(0, 1.005, 0.56);
  cockpitGroup.add(binnacle);

  const binnacleBrow = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.02, 0.25), dashMat);
  binnacleBrow.position.set(0, 1.08, 0.55);
  cockpitGroup.add(binnacleBrow);

  // Plane flipped so +X reads left-to-right from camera looking toward +Z, cleanly above wheel rim
  const dashScreenGeo = new THREE.PlaneGeometry(0.47, 0.118);
  dashScreenGeo.rotateY(Math.PI);
  const dashScreen = new THREE.Mesh(dashScreenGeo, dashLedMat);
  dashScreen.position.set(0, 1.012, 0.446);
  cockpitGroup.add(dashScreen);

  // Front sculpted hood peek visible through windshield from driver eye
  const cockpitHood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.055, 1.38), paintMat);
  cockpitHood.position.set(0, 0.818, 1.56);
  cockpitHood.rotation.x = 0.08;
  cockpitGroup.add(cockpitHood);

  const cockpitStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.016, 1.36), accentMat);
  cockpitStripe.position.set(0, 0.85, 1.56);
  cockpitStripe.rotation.x = 0.08;
  cockpitGroup.add(cockpitStripe);

  // Sealed A-pillars connecting dashboard outer corners cleanly into solid dark roof headliner
  const pillarGeo = new THREE.BoxGeometry(0.08, 0.94, 0.11);
  const aPillarL = new THREE.Mesh(pillarGeo, dashMat);
  aPillarL.position.set(-0.84, 1.18, 0.5);
  aPillarL.rotation.set(0.54, 0, -0.09);
  const aPillarR = new THREE.Mesh(pillarGeo, dashMat);
  aPillarR.position.set(0.84, 1.18, 0.5);
  aPillarR.rotation.set(0.54, 0, 0.09);
  const roofHeader = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.11, 0.28), dashMat);
  roofHeader.position.set(0, 1.5, 0.34);
  const roofHeadliner = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.24, 0.96), dashMat);
  roofHeadliner.position.set(0, 1.615, 0.04);
  const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.022), dashTrimMat);
  mirrorStem.position.set(0, 1.43, 0.38);
  const rearMirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.036), dashMat);
  rearMirror.position.set(0, 1.385, 0.38);
  const mirrorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.215, 0.044),
    new THREE.MeshStandardMaterial({
      color: 0x5c738f,
      roughness: 0.12,
      metalness: 0.85,
      emissive: 0x162232,
      emissiveIntensity: 0.35,
    }),
  );
  mirrorGlass.rotation.y = Math.PI;
  mirrorGlass.position.set(0, 1.385, 0.36);
  // Subtle tinted windshield sunstrip & angled wiper blades for cockpit realism
  const sunstrip = new THREE.Mesh(
    new THREE.PlaneGeometry(1.78, 0.095),
    new THREE.MeshBasicMaterial({ color: 0x05080f, transparent: true, opacity: 0.42, side: THREE.DoubleSide }),
  );
  sunstrip.position.set(0, 1.425, 0.44);
  cockpitGroup.add(sunstrip);

  const wiperGeo = new THREE.BoxGeometry(0.56, 0.018, 0.02);
  const wiperL = new THREE.Mesh(wiperGeo, carbonMat);
  wiperL.position.set(-0.34, 0.915, 0.86);
  wiperL.rotation.z = -0.1;
  const wiperR = new THREE.Mesh(wiperGeo, carbonMat);
  wiperR.position.set(0.26, 0.915, 0.86);
  wiperR.rotation.z = -0.06;
  cockpitGroup.add(wiperL, wiperR);

  cockpitGroup.add(aPillarL, aPillarR, roofHeader, roofHeadliner, mirrorStem, rearMirror, mirrorGlass);

  // Flat-bottom GT Steering Wheel Pivot positioned cleanly below the live digital cluster
  const steeringWheelPivot = new THREE.Group();
  steeringWheelPivot.position.set(0, 0.835, 0.29);
  steeringWheelPivot.rotation.x = -0.34;
  cockpitGroup.add(steeringWheelPivot);

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.019, 10, 24), dashMat);
  steeringWheelPivot.add(wheelRim);

  // Red 12-o'clock motorsport centering band
  const topBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.028, 0.042, 0.042),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.4, roughness: 0.4 }),
  );
  topBand.position.set(0, 0.145, 0);
  steeringWheelPivot.add(topBand);

  // Center wheel hub & spokes
  const wHub = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.046, 12), dashTrimMat);
  wHub.rotation.x = Math.PI / 2;
  steeringWheelPivot.add(wHub);

  const spokeHoriz = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.03, 0.022), dashTrimMat);
  spokeHoriz.position.y = -0.012;
  const spokeBot = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.14, 0.022), dashTrimMat);
  spokeBot.position.y = -0.075;
  steeringWheelPivot.add(spokeHoriz, spokeBot);

  // 11. Underglow neon plane
  const underglowMat = new THREE.MeshBasicMaterial({
    color: initial.underglowHex ? new THREE.Color(initial.underglowHex) : 0x00e5ff,
    map: contactShadowMap,
    transparent: true,
    opacity: initial.underglowHex ? 0.72 : 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const underglowMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 5.4), underglowMat);
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.04;
  underglowMesh.visible = Boolean(initial.underglowHex);
  root.add(underglowMesh);

  // 12. Soft radial contact shadow disc for crisp ground anchoring
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 5.3), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  function applyCustomization(c: CarCustomization) {
    paintMat.color.set(c.paintHex);
    paintMat.metalness = c.paintMetalness;
    paintMat.roughness = c.paintRoughness;
    accentMat.color.set(c.accentHex);
    rimMat.color.set(c.rimHex);
    stripeMesh.visible = c.liveryStripe;

    (Object.keys(wingGroups) as WingStyle[]).forEach((k) => {
      wingGroups[k].visible = k === c.wingStyle;
    });
    (Object.keys(wheelRimSets) as RimStyle[]).forEach((k) => {
      for (const obj of wheelRimSets[k]) {
        obj.visible = k === c.rimStyle;
      }
    });

    if (c.underglowHex) {
      underglowMat.color.set(c.underglowHex);
      underglowMat.opacity = 0.75;
      underglowMesh.visible = true;
    } else {
      underglowMat.opacity = 0;
      underglowMesh.visible = false;
    }
  }

  function setBrakeLights(braking: boolean) {
    brakeLightMat.emissiveIntensity = braking ? 3.5 : 0.9;
    for (const s of taillightGlowSprites) {
      (s.material as THREE.SpriteMaterial).opacity = braking ? 0.92 : 0.38;
      s.scale.set(braking ? 1.55 : 1.05, braking ? 0.78 : 0.52, 1);
    }
  }

  function setNightLights(enabled: boolean) {
    for (const b of headlightBeams) b.visible = enabled;
    for (const s of headlightGlowSprites) {
      (s.material as THREE.SpriteMaterial).opacity = enabled ? 0.78 : 0.14;
      s.scale.set(enabled ? 1.45 : 0.62, enabled ? 0.76 : 0.34, 1);
    }
    headlightMat.emissiveIntensity = enabled ? 3.8 : 1.35;
  }

  function setNitroFlames(active: boolean, t: number) {
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      f.visible = active;
      if (active) {
        const flicker = 0.8 + Math.sin(t * 58 + i * 2.1) * 0.35;
        f.scale.set(0.95, flicker, 0.95);
      }
    }
  }

  function setHitFlash(amount: number) {
    paintMat.emissive.setHex(amount > 0.05 ? 0xffffff : 0x000000);
    paintMat.emissiveIntensity = amount * 0.45;
  }

  function setCockpitView(
    active: boolean,
    steerAngle: number,
    rpm: number,
    speedKmh = 0,
    gear = 1,
    nitroPct = 100,
  ) {
    cockpitGroup.visible = active;
    bodyGroup.visible = !active;
    if (active) {
      cockpitStripe.visible = stripeMesh.visible;
      // Rotate steering wheel smoothly matching front wheel direction
      steeringWheelPivot.rotation.z = -steerAngle * 2.25;
      drawDashCluster(Math.max(0, Math.round(speedKmh)), gear, rpm, nitroPct);
    }
  }

  return {
    root,
    bodyGroup,
    paintMaterials: [paintMat],
    accentMaterials: [accentMat],
    rimMaterials: [rimMat],
    brakeLightMat,
    underglowMesh,
    underglowMat,
    wingGroups,
    stripeMesh,
    frontWheelPivots,
    allWheelSpinners,
    wheelRimSets,
    flames,
    cockpitGroup,
    steeringWheelPivot,
    dashLedMat,
    shadowDisc,
    shadowMat,
    applyCustomization,
    setBrakeLights,
    setNitroFlames,
    setHitFlash,
    setCockpitView,
    setNightLights,
  };
}
