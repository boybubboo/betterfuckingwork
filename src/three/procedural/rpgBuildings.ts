import * as THREE from 'three';
import type {
  LevelEntity,
} from '../../types/maker';
import {
  getTerrainTextureAtlas,
} from '../rendering/proceduralTextures';
import {
  createOrganicTrunkGeometry,
  createSculptedCanopyLobeGeometry,
} from '../foliage/treeGeometry';
import {
  getWalkInBuildingSpec,
  isRopeBridgeEntity,
  isStoneArchBridgeEntity,
  type WalkInBuildingSpec,
} from '../../utils/terrain';
import {
  createSoftVolumetricLightPoolMesh,
  createStylizedLanternHaloMesh,
} from '../rendering/stylizedVfxMaterials';
import { instantiateHumanoidMiniFigure } from '../characters/floatingIslandHumanoidCast';
import type { CustomModelInstance } from '../rendering/gltfAssetManager';
import {
  polygonizeSdfToGeometry,
  SdfFieldEvaluator,
  type SdfPrimitive,
} from '../world/sdfMarchingCubes';

export function buildRpgRewardCardsShrineMesh(entity: LevelEntity): THREE.Group {
  const root = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#5A626A', roughness: 0.88 });
  const mossMat = new THREE.MeshStandardMaterial({ color: '#3E6B3C', roughness: 0.9 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.25, metalness: 0.85 });

  // Organic stepped octagonal stone pedestal
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.74, 0.22, 8), stoneMat);
  base1.position.y = 0.11;
  base1.castShadow = true;
  base1.receiveShadow = true;
  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.38, 7), stoneMat);
  base2.position.y = 0.4;
  base2.rotation.y = 0.35;
  base2.castShadow = true;
  const mossCap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.48, 0.08, 7), mossMat);
  mossCap.position.y = 0.6;
  root.add(base1, base2, mossCap);

  // 3 colorful fanned-out reward cards hovering above the shrine
  const cardPivot = new THREE.Group();
  cardPivot.position.set(0, 1.28, 0);
  cardPivot.userData.floatSpin = true;

  const cardSpecs = [
    { color: '#EF4444', border: '#F59E0B', x: -0.36, y: -0.04, z: 0.03, rotZ: 0.28, rotY: 0.18 },
    { color: '#8B5CF6', border: '#FDE047', x: 0, y: 0.06, z: 0.08, rotZ: 0, rotY: 0 },
    { color: '#10B981', border: '#F59E0B', x: 0.36, y: -0.04, z: 0.03, rotZ: -0.28, rotY: -0.18 },
  ];

  for (const spec of cardSpecs) {
    const cardGroup = new THREE.Group();
    cardGroup.position.set(spec.x, spec.y, spec.z);
    cardGroup.rotation.set(0, spec.rotY, spec.rotZ);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.62, 0.04),
      new THREE.MeshStandardMaterial({ color: spec.border, roughness: 0.28, metalness: 0.8 })
    );
    frame.castShadow = true;
    const face = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.54, 0.05),
      new THREE.MeshStandardMaterial({
        color: spec.color,
        emissive: spec.color,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), goldMat);
    emblem.position.z = 0.035;
    cardGroup.add(frame, face, emblem);
    cardPivot.add(cardGroup);
  }

  root.add(cardPivot);
  root.userData.isRpgCardShrine = true;
  root.userData.entityTint = entity.styleTint;
  return root;
}

export function buildMiniVillagerFigure(options: {
  tunicColor: string;
  hairColor: string;
  skinColor?: string;
  seated?: boolean;
  apronColor?: string;
  hatColor?: string;
  profileKeyOrSeed?: string;
  customAssets?: import('../../types/maker').CustomAssetMeta[];
}): {
  root: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  torso: THREE.Group;
  rightHandBone?: THREE.Object3D | null;
  leftHandBone?: THREE.Object3D | null;
  customInst?: CustomModelInstance;
} {
  const fig = instantiateHumanoidMiniFigure({
    profileKeyOrSeed:
      options.profileKeyOrSeed ??
      (options.seated ? 'patron_0' : options.apronColor ? 'rpg_bartender' : 'pippin'),
    customAssets: options.customAssets,
    tunicColor: options.tunicColor,
    hairColor: options.hairColor,
    skinColor: options.skinColor,
    apronColor: options.apronColor,
    hatColor: options.hatColor,
    seated: options.seated,
    resolution: 26,
  });
  return {
    root: fig.root,
    head: fig.head,
    armL: fig.armL,
    armR: fig.armR,
    torso: fig.torso,
    rightHandBone: fig.rightHandBone,
    leftHandBone: fig.leftHandBone,
    customInst: fig.customInst,
  };
}

// ============================================================================
// Procedural Hand-Hewn Medieval Architectural Geometry Generators
// (Organic timbers, curved corbels, weathered lime plaster, storybook swept roofs, carved signage)
// ============================================================================

export interface HandHewnTimberOptions {
  bowAmount?: number;
  taper?: number;
  chiselFacets?: number;
  seed?: number;
  curveAxis?: 'x' | 'y' | 'z';
  subdivisions?: { w?: number; h?: number; d?: number };
}

/**
 * Creates an organic, hand-hewn timber beam with quadratic camber (sag/bow),
 * adzed chisel facets, natural taper/swelling near joints, and chamfered edges.
 * Replaces sharp, flat CAD box primitives.
 */
export function createHandHewnTimberGeometry(
  width: number,
  height: number,
  depth: number,
  options: HandHewnTimberOptions = {}
): THREE.BufferGeometry {
  const maxDim = Math.max(width, height, depth);
  const axis = options.curveAxis ?? (maxDim === height ? 'y' : maxDim === width ? 'x' : 'z');

  let segW = options.subdivisions?.w ?? Math.max(2, Math.min(6, Math.round(width * 2.5)));
  let segH = options.subdivisions?.h ?? Math.max(2, Math.min(10, Math.round(height * 2.5)));
  let segD = options.subdivisions?.d ?? Math.max(2, Math.min(6, Math.round(depth * 2.5)));

  if (axis === 'y' && segH < 8) segH = 8;
  if (axis === 'x' && segW < 8) segW = 8;
  if (axis === 'z' && segD < 8) segD = 8;

  const geo = new THREE.BoxGeometry(width, height, depth, segW, segH, segD);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const seed = (options.seed ?? 1) * 91.13;
  const bow = options.bowAmount ?? (0.038 + Math.sin(seed) * 0.024);
  const facets = options.chiselFacets ?? 0.016;

  for (let i = 0; i < count; i++) {
    let px = pos.getX(i);
    let py = pos.getY(i);
    let pz = pos.getZ(i);

    let t = 0.5;
    if (axis === 'y') t = py / height + 0.5;
    else if (axis === 'x') t = px / width + 0.5;
    else t = pz / depth + 0.5;
    t = Math.max(0, Math.min(1, t));

    // Quadratic camber: 4 * t * (1 - t) peaks at 1 in middle
    const camber = 4 * t * (1 - t);
    // Swell near timber joints / ends (+14% to -4%)
    const swell = 1 + Math.abs(t - 0.5) * 0.16 - 0.04;

    const facet =
      Math.sin(px * 11.2 + py * 7.4 + pz * 13.1 + seed) * facets +
      Math.cos(px * 5.3 + pz * 9.1 + seed * 1.5) * (facets * 0.65);

    if (axis === 'y') {
      px = px * swell + Math.sin(py * 1.6 + seed) * (bow * camber) + facet;
      pz = pz * swell + Math.cos(py * 1.4 + seed * 1.3) * (bow * 0.75 * camber) + facet * 0.8;
      py += Math.sin(px * 8 + pz * 8 + seed) * (facets * 0.3);
    } else if (axis === 'x') {
      py = py * swell - bow * camber + facet;
      pz = pz * swell + Math.sin(px * 1.5 + seed) * (bow * 0.6 * camber) + facet * 0.7;
      px += Math.cos(py * 8 + pz * 8 + seed) * (facets * 0.3);
    } else {
      py = py * swell - bow * camber + facet;
      px = px * swell + Math.cos(pz * 1.5 + seed) * (bow * 0.6 * camber) + facet * 0.7;
      pz += Math.sin(px * 8 + py * 8 + seed) * (facets * 0.3);
    }

    // Soft chamfer on sharp 90-degree box corners
    const cx = Math.abs(px) / (width * 0.5);
    const cz = Math.abs(pz) / (depth * 0.5);
    if (cx > 0.84 && cz > 0.84) {
      px *= 0.93;
      pz *= 0.93;
    }

    pos.setXYZ(i, px, py, pz);
  }

  // Vertex colors storing crevice / joint AO: subtle darkening at beam ends/joints
  const timberColors: number[] = [];
  for (let i = 0; i < count; i++) {
    let t = 0.5;
    if (axis === 'y') t = pos.getY(i) / height + 0.5;
    else if (axis === 'x') t = pos.getX(i) / width + 0.5;
    else t = pos.getZ(i) / depth + 0.5;
    t = Math.max(0, Math.min(1, t));

    const jointAo = 0.82 + Math.sin(t * Math.PI) * 0.18;
    timberColors.push(jointAo, jointAo * 0.98, jointAo * 0.92);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(timberColors, 3));

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates an organic curved wooden corbel / knee brace supporting jetty overhangs and roof eaves.
 * Based on authentic late-medieval storybook bracket profiles with beveled edges and sweeping concave curve.
 */
export function createCurvedCorbelGeometry(
  armW: number = 0.52,
  armH: number = 0.68,
  thickness: number = 0.16
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(armW, 0);
  shape.lineTo(armW, -0.13);
  shape.bezierCurveTo(
    armW * 0.44, -0.18,
    0.15, -armH * 0.44,
    0.13, -armH
  );
  shape.lineTo(0, -armH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a weathered, hand-troweled lime plaster wall geometry with low-frequency surface waviness
 * and soft settling bulging, removing razor-flat CG planar faces while preserving snug boundary joints.
 * Computes vertex colors encoding height gradient (mossy/earth base) and crevice contact AO.
 */
export function createWeatheredPlasterWallGeometry(
  width: number,
  height: number,
  depth: number,
  options: {
    wobble?: number;
    seed?: number;
    widthSegs?: number;
    heightSegs?: number;
  } = {}
): THREE.BufferGeometry {
  const wSegs = options.widthSegs ?? Math.max(6, Math.min(16, Math.round(width * 2.2)));
  const hSegs = options.heightSegs ?? Math.max(6, Math.min(12, Math.round(height * 2.0)));
  const geo = new THREE.BoxGeometry(width, height, depth, wSegs, hSegs, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const wobble = options.wobble ?? 0.038;
  const seed = (options.seed ?? 5) * 83.7;

  const halfW = width * 0.5;
  const halfH = height * 0.5;

  for (let i = 0; i < count; i++) {
    let px = pos.getX(i);
    let py = pos.getY(i);
    let pz = pos.getZ(i);

    // Keep perimeter boundary edges relatively snug against timber posts
    const edgeFactorX = 1 - Math.pow(Math.abs(px) / halfW, 4);
    const edgeFactorY = 1 - Math.pow(Math.abs(py) / halfH, 4);
    const edgeMask = Math.max(0, edgeFactorX * edgeFactorY);

    const bump =
      Math.sin(px * 1.5 + py * 2.1 + seed) *
      Math.cos(py * 1.8 + seed * 1.3) *
      wobble * edgeMask;

    pz += bump;

    const settle = Math.sin((py / height + 0.5) * Math.PI) * (wobble * 0.55) * edgeMask;
    if (pz > 0) pz += settle;
    else pz -= settle;

    pos.setXYZ(i, px, py, pz);
  }

  // Vertex colors: height gradient (darker/mossy near ground) and crevice contact AO
  const plasterColors: number[] = [];
  for (let i = 0; i < count; i++) {
    const py = pos.getY(i);
    const normH = py / height + 0.5;
    const mossFactor = Math.max(0, 1 - normH * 2.6) * 0.28;
    const creviceAo = 0.84 + Math.sin(normH * Math.PI) * 0.16;
    const r = (1 - mossFactor * 0.3) * creviceAo;
    const g = (1 + mossFactor * 0.15) * creviceAo;
    const b = (1 - mossFactor * 0.4) * creviceAo;
    plasterColors.push(r, g, b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(plasterColors, 3));

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a storybook swept roof group with concave bell-curved slopes, sagging ridge spine,
 * flared outward eaves, carved bargeboards with scrolled rafter tails, architectural apex finials,
 * exposed rafter tails, under-eave corbels, swept dormer windows, stone chimney with clay pots,
 * and InstancedMesh individualized thick rounded shingles with pitch/yaw jitter and setColorAt variations.
 */
export function createStorybookSweptRoofGroup(options: {
  halfW: number;
  halfD: number;
  peakH: number;
  floorY: number;
  wallH: number;
  roofMat: THREE.Material;
  timberMat: THREE.Material;
  wallMat: THREE.Material;
  stoneMat: THREE.Material;
  darkStoneMat: THREE.Material;
  windowGlassMat: THREE.Material;
  buildingType: string;
  tagArchPart: (
    m: THREE.Object3D,
    archPartId: string,
    archPartLabel: string,
    archRole: 'wall' | 'roof' | 'stone' | 'trim' | 'door' | 'sign' | 'floor',
    archExterior: boolean
  ) => void;
}): THREE.Group {
  const roofGroup = new THREE.Group();
  const {
    halfW,
    halfD,
    peakH,
    floorY,
    wallH,
    roofMat,
    timberMat,
    wallMat,
    stoneMat,
    darkStoneMat,
    windowGlassMat,
    buildingType,
    tagArchPart,
  } = options;

  const eaveOverhang = 0.72;
  const gableOverhang = 0.58;
  const roofW = halfW + eaveOverhang;
  const roofD = halfD + gableOverhang;
  const roofBaseY = floorY + wallH;

  // 1. Dual Swept Roof Slopes (Left and Right) with concave bell sweep, outward flared eaves, and catenary sagging ridge
  const segU = 14;
  const segV = 16;
  const roofThick = 0.16;

  for (const isLeft of [true, false]) {
    const vertices: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];

    // Grid of (segU + 1) x (segV + 1) for top face, and duplicate for bottom face
    for (let layer = 0; layer < 2; layer++) {
      const yOffset = layer === 0 ? 0 : -roofThick;
      for (let iv = 0; iv <= segV; iv++) {
        const v = iv / segV;
        const z = -roofD + v * (roofD * 2);
        const normZ = z / roofD;
        const ridgeSag = (1 - normZ * normZ) * 0.22;

        for (let iu = 0; iu <= segU; iu++) {
          const u = iu / segU;
          const x = isLeft ? -u * roofW : u * roofW;

          // Concave storybook power curve: steeper at peak, flattening out towards eave
          const sweep = 1 - Math.pow(u, 0.74);
          let y = (peakH - ridgeSag) * sweep;

          // Outward flared eave kick at the bottom 25% of the slope
          if (u > 0.72) {
            const flareT = (u - 0.72) / 0.28;
            y += Math.pow(flareT, 2.2) * 0.18;
          }

          // Subtle organic tile relief
          y += Math.sin(u * 24 + v * 4) * 0.016 + Math.cos(v * 14) * 0.012;

          vertices.push(x, roofBaseY + y + yOffset, z);
          uvs.push(u, v);
        }
      }
    }

    const rowCount = segU + 1;
    const layerOffset = (segU + 1) * (segV + 1);

    // Top face triangles
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * rowCount + iu;
        const b = a + 1;
        const c = (iv + 1) * rowCount + iu;
        const d = c + 1;
        if (isLeft) {
          indices.push(a, c, b);
          indices.push(b, c, d);
        } else {
          indices.push(a, b, c);
          indices.push(b, d, c);
        }
      }
    }

    // Bottom face triangles (inverted winding)
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = layerOffset + iv * rowCount + iu;
        const b = a + 1;
        const c = layerOffset + (iv + 1) * rowCount + iu;
        const d = c + 1;
        if (isLeft) {
          indices.push(a, b, c);
          indices.push(b, d, c);
        } else {
          indices.push(a, c, b);
          indices.push(b, c, d);
        }
      }
    }

    // Outer Eave edge skirt (at iu = segU)
    for (let iv = 0; iv < segV; iv++) {
      const topA = iv * rowCount + segU;
      const topB = (iv + 1) * rowCount + segU;
      const botA = layerOffset + topA;
      const botB = layerOffset + topB;
      if (isLeft) {
        indices.push(topA, topB, botA);
        indices.push(topB, botB, botA);
      } else {
        indices.push(topA, botA, topB);
        indices.push(topB, botA, botB);
      }
    }

    // Ridge edge skirt (at iu = 0)
    for (let iv = 0; iv < segV; iv++) {
      const topA = iv * rowCount;
      const topB = (iv + 1) * rowCount;
      const botA = layerOffset + topA;
      const botB = layerOffset + topB;
      if (isLeft) {
        indices.push(topA, botA, topB);
        indices.push(topB, botA, botB);
      } else {
        indices.push(topA, topB, botA);
        indices.push(topB, botA, botB);
      }
    }

    const slopeGeo = new THREE.BufferGeometry();
    slopeGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    slopeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    slopeGeo.setIndex(indices);
    slopeGeo.computeVertexNormals();

    const slopeMesh = new THREE.Mesh(slopeGeo, roofMat);
    slopeMesh.castShadow = true;
    slopeMesh.receiveShadow = true;
    tagArchPart(slopeMesh, 'roofMain', 'Pitched Swept Roof', 'roof', true);
    roofGroup.add(slopeMesh);
  }

  // 1b. Individualized Thick Rounded Shingles (InstancedMesh) with pitch/yaw jitter and setColorAt palette
  const shingleW = 0.44;
  const shingleGeo = new THREE.CylinderGeometry(shingleW * 0.48, shingleW * 0.52, 0.05, 8, 1);
  shingleGeo.scale(1.0, 1.0, 1.38);
  shingleGeo.rotateX(Math.PI / 2);

  const shingleRows = 7;
  const shinglesPerRow = Math.max(4, Math.floor((roofD * 2 - 0.4) / 0.42));
  const totalShingles = 2 * shingleRows * shinglesPerRow;

  const shingleMat = new THREE.MeshStandardMaterial({
    color: '#8A3B2B',
    roughness: 0.86,
    metalness: 0.04,
  });

  const shinglePalette = [
    new THREE.Color('#6E2D3B'), // deep burgundy plum
    new THREE.Color('#883A2C'), // rich terracotta
    new THREE.Color('#A24B35'), // burnt clay orange
    new THREE.Color('#553942'), // weathered plum-slate
    new THREE.Color('#96522E'), // warm ochre tile
    new THREE.Color('#783327'), // dark fired umber
  ];

  const instancedShingles = new THREE.InstancedMesh(shingleGeo, shingleMat, totalShingles);
  instancedShingles.castShadow = true;
  instancedShingles.receiveShadow = true;

  const _shingleMat4 = new THREE.Matrix4();
  const _shinglePos = new THREE.Vector3();
  const _shingleRot = new THREE.Euler();
  const _shingleQuat = new THREE.Quaternion();
  const _shingleScale = new THREE.Vector3();

  let sInstanceIdx = 0;
  for (const isLeft of [true, false]) {
    for (let r = 0; r < shingleRows; r++) {
      const u = 0.12 + (r / (shingleRows - 1)) * 0.82;
      const sweep = 1 - Math.pow(u, 0.74);

      for (let c = 0; c < shinglesPerRow; c++) {
        const stagger = r % 2 === 0 ? 0 : 0.5;
        const v = (c + stagger) / shinglesPerRow;
        const z = -roofD + 0.32 + v * (roofD * 2 - 0.64);
        const normZ = z / roofD;
        const ridgeSag = (1 - normZ * normZ) * 0.22;

        let y = roofBaseY + (peakH - ridgeSag) * sweep;
        if (u > 0.72) {
          const flareT = (u - 0.72) / 0.28;
          y += Math.pow(flareT, 2.2) * 0.18;
        }

        const x = isLeft ? -u * roofW : u * roofW;

        const dYdU = -0.74 * Math.pow(Math.max(0.01, u), -0.26) * (peakH / roofW);
        const slopeAngle = Math.atan(dYdU);

        const seedJitter = sInstanceIdx * 13.7;
        const pitchJitter = Math.sin(seedJitter) * 0.055;
        const yawJitter = Math.cos(seedJitter * 0.7) * 0.045;
        const rollJitter = Math.sin(seedJitter * 1.3) * 0.03;
        const scJitter = 0.94 + Math.sin(seedJitter * 1.9) * 0.09;

        _shinglePos.set(x, y + 0.045, z);
        _shingleRot.set(
          pitchJitter,
          yawJitter,
          (isLeft ? -slopeAngle : slopeAngle) + rollJitter
        );
        _shingleQuat.setFromEuler(_shingleRot);
        _shingleScale.set(scJitter, scJitter, scJitter);

        _shingleMat4.compose(_shinglePos, _shingleQuat, _shingleScale);
        instancedShingles.setMatrixAt(sInstanceIdx, _shingleMat4);

        const col = shinglePalette[(sInstanceIdx * 3 + r * 2) % shinglePalette.length];
        instancedShingles.setColorAt(sInstanceIdx, col);

        sInstanceIdx++;
      }
    }
  }

  if (instancedShingles.instanceColor) {
    instancedShingles.instanceColor.needsUpdate = true;
  }
  instancedShingles.computeBoundingSphere();
  tagArchPart(instancedShingles, 'roofShingles', 'Storybook Roof Shingles', 'roof', true);
  roofGroup.add(instancedShingles);

  // 2. Heavy Timber Ridge Beam along the top spine
  const ridgeBeamGeo = createHandHewnTimberGeometry(0.24, 0.28, roofD * 2 + 0.15, {
    bowAmount: -0.06,
    curveAxis: 'z',
    seed: 44,
  });
  const ridgeBeam = new THREE.Mesh(ridgeBeamGeo, timberMat);
  ridgeBeam.position.set(0, roofBaseY + peakH - 0.04, 0);
  ridgeBeam.castShadow = true;
  tagArchPart(ridgeBeam, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
  roofGroup.add(ridgeBeam);

  // 3. Front and Rear Gables with Half-Timber Pediments & Plaster Infill
  for (const zGable of [-halfD - 0.05, halfD + 0.05]) {
    const isFront = zGable > 0;
    // Swept triangular gable plaster infill
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-halfW, 0);
    const gableSteps = 10;
    for (let s = gableSteps; s >= 0; s--) {
      const u = s / gableSteps;
      const x = -u * halfW;
      const y = peakH * (1 - Math.pow(u, 0.74));
      gableShape.lineTo(x, y);
    }
    for (let s = 1; s <= gableSteps; s++) {
      const u = s / gableSteps;
      const x = u * halfW;
      const y = peakH * (1 - Math.pow(u, 0.74));
      gableShape.lineTo(x, y);
    }
    gableShape.lineTo(halfW, 0);
    gableShape.closePath();

    const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
      steps: 1,
      depth: 0.14,
      bevelEnabled: false,
    });
    gableGeo.translate(0, 0, -0.07);
    const gableMesh = new THREE.Mesh(gableGeo, wallMat);
    gableMesh.position.set(0, roofBaseY, zGable);
    gableMesh.castShadow = true;
    tagArchPart(gableMesh, isFront ? 'frontGable' : 'rearGable', 'Gable Wall', 'wall', true);
    roofGroup.add(gableMesh);

    // Half-timber king post up the center of the gable
    const kingPostGeo = createHandHewnTimberGeometry(0.18, peakH + 0.05, 0.16, { curveAxis: 'y', seed: 33 });
    const kingPost = new THREE.Mesh(kingPostGeo, timberMat);
    kingPost.position.set(0, roofBaseY + peakH * 0.5, zGable + (isFront ? 0.08 : -0.08));
    kingPost.castShadow = true;
    tagArchPart(kingPost, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
    roofGroup.add(kingPost);

    // Diagonal curved strut braces on the gable face
    const strutLen = Math.hypot(halfW * 0.55, peakH * 0.45);
    const strutAng = Math.atan2(peakH * 0.45, halfW * 0.55);
    for (const side of [-1, 1]) {
      const strutGeo = createHandHewnTimberGeometry(strutLen, 0.12, 0.14, { curveAxis: 'x', seed: 55 + side });
      const strut = new THREE.Mesh(strutGeo, timberMat);
      strut.position.set(side * halfW * 0.38, roofBaseY + peakH * 0.32, zGable + (isFront ? 0.08 : -0.08));
      strut.rotation.z = -side * strutAng;
      tagArchPart(strut, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      roofGroup.add(strut);
    }

    // Carved Ornamental Bargeboards (Verge Boards) along the gable roof edges
    for (const side of [-1, 1]) {
      const bboardLen = Math.hypot(roofW, peakH) + 0.35;
      const bboardGeo = createHandHewnTimberGeometry(bboardLen, 0.22, 0.12, {
        bowAmount: 0.06,
        curveAxis: 'x',
        seed: 77 + side,
      });
      const bboard = new THREE.Mesh(bboardGeo, timberMat);
      const bbAng = Math.atan2(peakH, roofW);
      bboard.position.set(
        side * roofW * 0.5,
        roofBaseY + peakH * 0.48,
        zGable + (isFront ? gableOverhang : -gableOverhang)
      );
      bboard.rotation.z = -side * bbAng;
      bboard.castShadow = true;
      tagArchPart(bboard, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      roofGroup.add(bboard);
    }

    // Storybook Carved Apex Finial / Roof Spire extending proudly into the sky
    const finialGroup = new THREE.Group();
    finialGroup.position.set(0, roofBaseY + peakH + 0.05, zGable + (isFront ? gableOverhang : -gableOverhang));
    const finialPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.085, 0.85, 8), timberMat);
    finialPost.position.y = 0.42;
    const finialSphere = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), timberMat);
    finialSphere.position.y = 0.85;
    const finialTip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 8), timberMat);
    finialTip.position.y = 1.02;
    finialGroup.add(finialPost, finialSphere, finialTip);
    roofGroup.add(finialGroup);
  }

  // 4. Projecting Timber Rafter Tails & Eave Corbels along the side walls
  const rafterCount = Math.max(4, Math.floor((roofD * 2) / 1.1));
  for (let r = 0; r <= rafterCount; r++) {
    const rz = -roofD + 0.35 + r * ((roofD * 2 - 0.7) / Math.max(1, rafterCount));
    for (const side of [-1, 1]) {
      const rafterTail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.12), timberMat);
      rafterTail.position.set(side * (halfW + eaveOverhang * 0.45), roofBaseY - 0.06, rz);
      rafterTail.castShadow = true;
      tagArchPart(rafterTail, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      roofGroup.add(rafterTail);
    }
  }

  // Under-Eave Curved Timber Corbels / Knee Brackets
  const corbelCount = Math.max(2, Math.floor(halfD / 1.6));
  for (let c = 0; c <= corbelCount; c++) {
    const cz = -halfD + 0.8 + c * ((halfD * 2 - 1.6) / Math.max(1, corbelCount));
    for (const side of [-1, 1]) {
      const corbelGeo = createCurvedCorbelGeometry(0.44, 0.58, 0.14);
      const corbelMesh = new THREE.Mesh(corbelGeo, timberMat);
      corbelMesh.position.set(side * halfW, roofBaseY - 0.05, cz);
      corbelMesh.rotation.y = side > 0 ? 0 : Math.PI;
      corbelMesh.castShadow = true;
      tagArchPart(corbelMesh, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      roofGroup.add(corbelMesh);
    }
  }

  // 5. Pitched Swept Dormer Windows along the front roof slope
  const dormerOffsets = buildingType === 'tavern' ? [-2.2, 2.2] : [0];
  for (const dx of dormerOffsets) {
    const dGroup = new THREE.Group();
    dGroup.position.set(dx, roofBaseY + 0.72, halfD * 0.62);

    const dWall = new THREE.Mesh(createWeatheredPlasterWallGeometry(1.25, 1.05, 1.35, { wobble: 0.03 }), wallMat);
    dWall.castShadow = true;
    tagArchPart(dWall, 'dormerWalls', 'Dormer Walls', 'wall', true);

    const dRoof = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.82, 4, 3), roofMat);
    dRoof.rotation.y = Math.PI / 4;
    dRoof.position.y = 0.85;
    dRoof.scale.set(1.2, 1, 1.35);
    tagArchPart(dRoof, 'dormerRoofs', 'Dormer Roofs', 'roof', true);

    const dPane = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.62, 0.08), windowGlassMat);
    dPane.position.set(0, 0.06, 0.7);
    dPane.userData.skipArchPick = true;
    dPane.userData.noVertexWeathering = true;

    const dFrame = new THREE.Mesh(createHandHewnTimberGeometry(0.76, 0.7, 0.1, { seed: 88 }), timberMat);
    dFrame.position.set(0, 0.06, 0.68);
    tagArchPart(dFrame, 'timberTrim', 'Timber Framing & Beams', 'trim', true);

    dGroup.add(dWall, dRoof, dPane, dFrame);
    roofGroup.add(dGroup);
  }

  // 6. Weathered Stone Chimney with Corbel Cap & Clay Flue Pots
  const chimneyH = 2.85;
  const chimneyGeo = createWeatheredPlasterWallGeometry(1.15, chimneyH, 1.15, { wobble: 0.045, seed: 99 });
  const chimney = new THREE.Mesh(chimneyGeo, stoneMat);
  chimney.position.set(-halfW * 0.52, roofBaseY + chimneyH * 0.5, -halfD * 0.52);
  chimney.castShadow = true;
  tagArchPart(chimney, 'chimney', 'Stone Chimney', 'stone', true);

  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.18, 1.38, 2, 1, 2), darkStoneMat);
  chimneyCap.position.set(-halfW * 0.52, roofBaseY + chimneyH + 0.09, -halfD * 0.52);
  tagArchPart(chimneyCap, 'chimney', 'Stone Chimney', 'stone', true);

  for (const cpx of [-0.22, 0.22]) {
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 0.44, 8),
      new THREE.MeshStandardMaterial({ color: '#A04D38', roughness: 0.78 })
    );
    pot.position.set(-halfW * 0.52 + cpx, roofBaseY + chimneyH + 0.38, -halfD * 0.52);
    roofGroup.add(pot);
  }
  roofGroup.add(chimney, chimneyCap);

  return roofGroup;
}

/**
 * Creates a hand-carved hanging trade sign with forged iron gallows bracket and drop chains.
 * Tavern: 3D carved wooden beer tankard with overflowing foam head and ear handle.
 * Blacksmith: Carved wooden shield with golden anvil and horseshoe.
 * Cottage: Storybook oval shop board with brass accents.
 */
export function createHandCarvedSignboardMesh(
  buildingType: string,
  floorY: number,
  wallH: number,
  hangZ: number,
  timberMat: THREE.Material,
  ironMat: THREE.Material,
  goldMat: THREE.Material,
  tagArchPart: (
    m: THREE.Object3D,
    archPartId: string,
    archPartLabel: string,
    archRole: 'wall' | 'roof' | 'stone' | 'trim' | 'door' | 'sign' | 'floor',
    archExterior: boolean
  ) => void
): THREE.Group {
  const signGroup = new THREE.Group();
  const signY = floorY + wallH - 0.22;
  signGroup.position.set(0, signY, hangZ);

  // 1. Ornate Forged Iron Wall Gallows Arm projecting horizontally outward
  const armLen = 1.35;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, armLen), ironMat);
  arm.position.set(0, 0, armLen * 0.5);
  arm.castShadow = true;

  // Diagonal support knee brace
  const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.75), ironMat);
  brace.position.set(0, -0.22, 0.35);
  brace.rotation.x = -Math.PI / 4;

  // Forged decorative scrollwork at arm tip
  const scrollTip = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 6, 12, Math.PI * 1.5), ironMat);
  scrollTip.position.set(0, 0.06, armLen);
  scrollTip.rotation.y = Math.PI / 2;

  signGroup.add(arm, brace, scrollTip);

  // 2. Hanging Drop Chains
  const chainDrop = 0.38;
  for (const cz of [armLen * 0.42, armLen * 0.88]) {
    for (let l = 0; l < 3; l++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.012, 6, 8), ironMat);
      link.position.set(0, -0.08 - l * 0.09, cz);
      link.rotation.y = l % 2 === 0 ? 0 : Math.PI / 2;
      signGroup.add(link);
    }
  }

  // 3. Hand-Carved 3D Emblem / Plaque suspended from the chains
  const boardCenterZ = armLen * 0.65;
  const boardCenterY = -chainDrop - 0.42;

  if (buildingType === 'tavern') {
    // 3D Carved Wooden Beer Tankard / Stein with foam head & sturdy handle
    const tankardGroup = new THREE.Group();
    tankardGroup.position.set(0, boardCenterY, boardCenterZ);

    const mugMat = new THREE.MeshStandardMaterial({ color: '#6A3D1E', roughness: 0.78 });
    const foamMat = new THREE.MeshStandardMaterial({ color: '#FFFBEB', roughness: 0.65 });

    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.29, 0.68, 12), mugMat);
    mug.castShadow = true;

    const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.27, 0.045, 12), ironMat);
    band1.position.y = 0.16;
    const band2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.29, 0.045, 12), ironMat);
    band2.position.y = -0.16;

    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16, Math.PI * 1.3), mugMat);
    handle.rotation.z = Math.PI * 0.35;
    handle.position.set(0.26, 0, 0);

    const foamCap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), foamMat);
    foamCap.position.y = 0.32;

    const drip1 = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), foamMat);
    drip1.position.set(-0.2, 0.28, 0.12);
    const drip2 = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), foamMat);
    drip2.position.set(0.12, 0.26, -0.2);

    tankardGroup.add(mug, band1, band2, handle, foamCap, drip1, drip2);
    tagArchPart(tankardGroup, 'signBoard', 'Hanging Tavern Sign (Beer Tankard)', 'sign', true);
    signGroup.add(tankardGroup);
  } else if (buildingType === 'blacksmith') {
    // Carved Wooden Shield Plaque with Golden Anvil & Horseshoe
    const plaqueMat = new THREE.MeshStandardMaterial({ color: '#452A18', roughness: 0.82 });
    const plaqueGeo = createHandHewnTimberGeometry(0.12, 0.85, 0.95, { seed: 12 });
    const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaque.position.set(0, boardCenterY, boardCenterZ);
    plaque.castShadow = true;

    for (const side of [-1, 1]) {
      const emblemGroup = new THREE.Group();
      emblemGroup.position.set(side * 0.07, boardCenterY, boardCenterZ);
      emblemGroup.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;

      const shoe = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 8, 14, Math.PI * 1.4), goldMat);
      shoe.rotation.z = Math.PI * 0.3;
      const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.05), ironMat);
      anvil.position.y = -0.04;
      emblemGroup.add(shoe, anvil);
      signGroup.add(emblemGroup);
    }
    tagArchPart(plaque, 'signBoard', 'Hanging Blacksmith Sign', 'sign', true);
    signGroup.add(plaque);
  } else {
    // Storybook Wooden Oval Cottage / Shop Board with Brass Border
    const boardMat = new THREE.MeshStandardMaterial({ color: '#5C3820', roughness: 0.8 });
    const boardGeo = createHandHewnTimberGeometry(0.12, 0.72, 1.15, { seed: 15 });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, boardCenterY, boardCenterZ);
    board.castShadow = true;

    const goldBorder = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.025, 6, 16), goldMat);
    goldBorder.position.set(0.07, boardCenterY, boardCenterZ);
    goldBorder.rotation.y = Math.PI / 2;
    tagArchPart(board, 'signBoard', 'Hanging Village Sign', 'sign', true);
    signGroup.add(board, goldBorder);
  }

  return signGroup;
}

export function buildWalkInBuildingMesh(entity: LevelEntity, spec: WalkInBuildingSpec): THREE.Group {
  const root = new THREE.Group();
  // Walk-in building coordinates in spec are scaled by entity.scale in terrain.ts,
  // while Three.js scales the root group by entity.scale automatically. Use unscaled base dimensions here!
  const s = Math.max(0.65, entity.scale ?? 1);
  const halfW = spec.halfW / s;
  const halfD = spec.halfD / s;
  const doorHalfW = spec.doorHalfW / s;
  const floorY = spec.floorOffset;
  const isTwoStory = Boolean(
    spec.hasSecondStory ??
    (spec.buildingType === 'tavern' ||
      spec.buildingType === 'cottage' ||
      spec.buildingType === 'modernBuilding' ||
      spec.buildingType === 'scifiBuilding')
  );
  const wallH = isTwoStory ? Math.max(5.8, spec.wallHeight / s) : (spec.wallHeight / s) * 0.62;
  const secondFloorOffset = spec.secondStoryFloorOffset ? spec.secondStoryFloorOffset / s : 2.8;
  const loftY = floorY + secondFloorOffset;
  const wallT = spec.wallThick / s;

  const isScifi = spec.buildingType === 'scifiBuilding';
  const isModern = spec.buildingType === 'modernBuilding';
  const isTemple = spec.buildingType === 'stoneShrine';

  const stoneMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#1E293B' : isModern ? '#334155' : '#6A707A',
    roughness: isScifi ? 0.45 : 0.9,
    metalness: isScifi ? 0.55 : 0.05,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#0F172A' : '#474C55',
    roughness: 0.88,
  });
  const woodFloorMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#1E293B' : isTemple ? '#57534E' : isModern ? '#855836' : '#6E472B',
    roughness: isModern ? 0.55 : 0.82,
    metalness: isScifi ? 0.45 : 0.05,
  });
  const plankSeamMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#0EA5E9' : isTemple ? '#44403C' : '#4A2E1A',
    emissive: isScifi ? '#0284C7' : '#000000',
    emissiveIntensity: isScifi ? 0.45 : 0,
    roughness: 0.85,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color:
      entity.styleTint ??
      (isScifi
        ? '#334155'
        : isModern
          ? '#F1F5F9'
          : isTemple
            ? '#78716C'
            : spec.buildingType === 'blacksmith'
              ? '#B8A996'
              : '#E5D7C1'),
    roughness: isScifi ? 0.38 : 0.84,
    metalness: isScifi ? 0.42 : 0.04,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#0F172A' : isModern ? '#1E293B' : '#4E321D',
    roughness: 0.84,
  });
  const furnitureWoodMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#334155' : '#7C5132',
    roughness: 0.78,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#0F172A' : isModern ? '#1E293B' : isTemple ? '#57534E' : '#7A3424',
    roughness: 0.8,
  });
  const mossMat = new THREE.MeshStandardMaterial({ color: '#3F6E38', roughness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.35, metalness: 0.82 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.32, metalness: 0.72 });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#38BDF8' : '#FFD584',
    emissive: isScifi ? '#0EA5E9' : '#FF8F00',
    emissiveIntensity: 1.75,
    roughness: 0.2,
  });
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#7DD3FC' : '#FFE4A0',
    emissive: isScifi ? '#0284C7' : '#F59E0B',
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.72,
    roughness: 0.18,
  });

  // Helper to tag paintable architectural sub-meshes consistently
  const tagArchPart = (
    m: THREE.Object3D,
    archPartId: string,
    archPartLabel: string,
    archRole: 'wall' | 'roof' | 'stone' | 'trim' | 'door' | 'sign' | 'floor',
    archExterior: boolean
  ) => {
    m.userData.archPartId = archPartId;
    m.userData.archPartLabel = archPartLabel;
    m.userData.archRole = archRole;
    m.userData.archExterior = archExterior;
  };

  // 1. Stone Foundation Plinth & Detailed Wooden Plank Floor
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(halfW * 2 + 0.6, floorY, halfD * 2 + 0.6, 8, 2, 8),
    stoneMat
  );
  plinth.geometry.translate(0, floorY * 0.5, 0);
  plinth.position.y = 0;
  plinth.receiveShadow = true;
  tagArchPart(plinth, 'foundation', 'Stone Foundation', 'stone', true);
  root.add(plinth);

  const floorDeck = new THREE.Mesh(
    new THREE.BoxGeometry(halfW * 2 - 0.1, 0.08, halfD * 2 - 0.1, 8, 1, 8),
    woodFloorMat
  );
  floorDeck.position.y = floorY + 0.02;
  floorDeck.receiveShadow = true;
  tagArchPart(floorDeck, 'woodFloor', 'Wood Plank Floor', 'floor', false);
  root.add(floorDeck);

  // Visible wooden plank floor boards & entrance stone threshold
  const plankCount = Math.floor((halfW * 2 - 0.6) / 0.85);
  for (let i = 0; i <= plankCount; i++) {
    const px = -halfW + 0.4 + i * 0.85;
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, halfD * 2 - 0.3), plankSeamMat);
    seam.position.set(px, floorY + 0.055, 0);
    seam.userData.skipArchPick = true;
    root.add(seam);
  }
  const threshold = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 2.4, 0.1, 1.35, 4, 1, 2), darkStoneMat);
  threshold.position.set(0, floorY * 0.65, halfD + 0.32);
  threshold.receiveShadow = true;
  tagArchPart(threshold, 'foundation', 'Stone Foundation', 'stone', true);
  root.add(threshold);

  // 2. Perimeter Walls with Front Doorway Gap & Framed Windows (subdivided + base-aligned at Y=0 for organic weathering)
  const backWallGeo = new THREE.BoxGeometry(halfW * 2, wallH, wallT, 10, 6, 1);
  backWallGeo.translate(0, wallH * 0.5, 0);
  const backWall = new THREE.Mesh(backWallGeo, wallMat);
  backWall.position.set(0, floorY, -halfD);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  tagArchPart(backWall, 'backWall', 'Back Wall', 'wall', true);

  const leftWallGeo = new THREE.BoxGeometry(wallT, wallH, halfD * 2, 1, 6, 10);
  leftWallGeo.translate(0, wallH * 0.5, 0);
  const leftWall = new THREE.Mesh(leftWallGeo, wallMat);
  leftWall.position.set(-halfW, floorY, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  tagArchPart(leftWall, 'leftWall', 'Left Wall', 'wall', true);

  const rightWallGeo = new THREE.BoxGeometry(wallT, wallH, halfD * 2, 1, 6, 10);
  rightWallGeo.translate(0, wallH * 0.5, 0);
  const rightWall = new THREE.Mesh(rightWallGeo, wallMat);
  rightWall.position.set(halfW, floorY, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  tagArchPart(rightWall, 'rightWall', 'Right Wall', 'wall', true);

  const frontSegW = Math.max(0.6, halfW - doorHalfW);
  const frontSegCenter = doorHalfW + frontSegW * 0.5;
  const frontLeftWallGeo = new THREE.BoxGeometry(frontSegW, wallH, wallT, 5, 6, 1);
  frontLeftWallGeo.translate(0, wallH * 0.5, 0);
  const frontLeftWall = new THREE.Mesh(frontLeftWallGeo, wallMat);
  frontLeftWall.position.set(-frontSegCenter, floorY, halfD);
  frontLeftWall.castShadow = true;
  frontLeftWall.receiveShadow = true;
  tagArchPart(frontLeftWall, 'frontLeftWall', 'Front Left Wall', 'wall', true);

  const frontRightWallGeo = new THREE.BoxGeometry(frontSegW, wallH, wallT, 5, 6, 1);
  frontRightWallGeo.translate(0, wallH * 0.5, 0);
  const frontRightWall = new THREE.Mesh(frontRightWallGeo, wallMat);
  frontRightWall.position.set(frontSegCenter, floorY, halfD);
  frontRightWall.castShadow = true;
  frontRightWall.receiveShadow = true;
  tagArchPart(frontRightWall, 'frontRightWall', 'Front Right Wall', 'wall', true);

  // Doorway header beam above front entrance
  const doorH = Math.min(wallH - 0.55, 2.55);
  const doorHeaderH = Math.max(0.35, wallH - doorH);
  const doorHeader = new THREE.Mesh(
    new THREE.BoxGeometry(doorHalfW * 2 + 0.2, doorHeaderH, wallT + 0.06, 4, 2, 1),
    timberMat
  );
  doorHeader.position.set(0, floorY + doorH + doorHeaderH * 0.5, halfD);
  tagArchPart(doorHeader, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
  root.add(backWall, leftWall, rightWall, frontLeftWall, frontRightWall, doorHeader);

  // Corner & intermediate timber framing posts + stone corner quoins + half-timber X-bracing
  for (const px of [-halfW, -doorHalfW, doorHalfW, halfW]) {
    for (const pz of [-halfD, halfD]) {
      if (Math.abs(px) === doorHalfW && pz < 0) continue;
      const post = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.14, wallH + 0.12, wallT + 0.14, 1, 5, 1), timberMat);
      post.position.set(px, floorY + wallH * 0.5, pz);
      post.castShadow = true;
      tagArchPart(post, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      root.add(post);
      if (!isScifi && !isModern && Math.abs(px) === halfW) {
        // Chamfered corner stone quoins anchoring timber corners into plinth
        for (let q = 0; q < 3; q++) {
          const quoin = new THREE.Mesh(
            new THREE.BoxGeometry(wallT + 0.24, 0.36, wallT + 0.24, 2, 2, 2),
            q % 2 === 0 ? stoneMat : darkStoneMat
          );
          quoin.position.set(px, floorY + 0.24 + q * 0.44, pz);
          quoin.castShadow = true;
          tagArchPart(quoin, 'stoneTrim', 'Corner Stonework & Sills', 'stone', true);
          root.add(quoin);
        }
      }
    }
  }

  if (!isScifi && !isModern && !isTemple) {
    // Upper half-timber horizontal wall plate & refined X-bracing on front & side walls
    for (const zWall of [-halfD, halfD]) {
      const topPlate = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.14, 0.14, wallT + 0.12, 6, 1, 1), timberMat);
      topPlate.position.set(0, floorY + wallH - 0.12, zWall);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.08, 0.1, wallT + 0.1, 6, 1, 1), timberMat);
      midRail.position.set(0, floorY + (isTwoStory ? 2.75 : wallH * 0.44), zWall);
      tagArchPart(topPlate, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      tagArchPart(midRail, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      root.add(topPlate, midRail);

      if (isTwoStory) {
        // Horizontal timber belt course dividing 1st and 2nd stories
        const beltBeam = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.18, 0.22, wallT + 0.14, 6, 1, 1), timberMat);
        beltBeam.position.set(0, loftY, zWall);
        tagArchPart(beltBeam, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
        root.add(beltBeam);
      }
    }
    const braceLen = Math.hypot(frontSegW * 0.86, wallH * 0.44);
    const braceAng = Math.atan2(wallH * 0.44, frontSegW * 0.86);
    for (const side of [-1, 1]) {
      for (const diag of [-1, 1]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(braceLen, 0.09, wallT + 0.1, 4, 1, 1), timberMat);
        brace.position.set(side * frontSegCenter, floorY + (isTwoStory ? 1.55 : wallH * 0.72), halfD);
        brace.rotation.z = diag * braceAng;
        tagArchPart(brace, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
        root.add(brace);
      }
      const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.12, 0.14, halfD * 2 + 0.14, 1, 1, 6), timberMat);
      sidePlate.position.set(side * halfW, floorY + wallH - 0.12, 0);
      tagArchPart(sidePlate, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      root.add(sidePlate);

      if (isTwoStory) {
        const sideBelt = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.14, 0.22, halfD * 2 + 0.18, 1, 1, 6), timberMat);
        sideBelt.position.set(side * halfW, loftY, 0);
        tagArchPart(sideBelt, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
        root.add(sideBelt);
      }
    }
  }

  // Paned Windows on Front, Left, Right, and Rear Walls
  const addWindow = (wx: number, wy: number, wz: number, rotY: number, winW = 1.38, winH = 1.12) => {
    const winGroup = new THREE.Group();
    winGroup.position.set(wx, wy, wz);
    winGroup.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.18, winH + 0.18, wallT + 0.12), timberMat);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, wallT + 0.16), windowGlassMat);
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.07, winH, wallT + 0.18), timberMat);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.07, wallT + 0.18), timberMat);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.34, 0.1, wallT + 0.32), stoneMat);
    sill.position.y = -winH * 0.5 - 0.06;
    tagArchPart(frame, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
    tagArchPart(mullionV, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
    tagArchPart(mullionH, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
    tagArchPart(sill, 'stoneTrim', 'Corner Stonework & Sills', 'stone', true);
    pane.userData.skipArchPick = true;
    pane.userData.noVertexWeathering = true;
    winGroup.add(frame, pane, mullionV, mullionH, sill);
    root.add(winGroup);
  };

  // Ground Floor Windows
  const gWinY = floorY + 1.5;
  addWindow(-frontSegCenter, gWinY, halfD, 0);
  addWindow(frontSegCenter, gWinY, halfD, 0);
  addWindow(-halfW, gWinY, -halfD * 0.32, Math.PI / 2);
  addWindow(-halfW, gWinY, halfD * 0.34, Math.PI / 2);
  addWindow(halfW, gWinY, -halfD * 0.32, Math.PI / 2);
  addWindow(halfW, gWinY, halfD * 0.34, Math.PI / 2);
  addWindow(-halfW * 0.45, gWinY, -halfD, 0);
  addWindow(halfW * 0.45, gWinY, -halfD, 0);

  // Dedicated Second-Story Windows
  if (isTwoStory) {
    const uWinY = loftY + 1.45;
    addWindow(-frontSegCenter, uWinY, halfD, 0);
    addWindow(frontSegCenter, uWinY, halfD, 0);
    if (halfW > 5.2) {
      addWindow(0, uWinY, halfD, 0);
    }
    addWindow(-halfW, uWinY, -halfD * 0.32, Math.PI / 2);
    addWindow(-halfW, uWinY, halfD * 0.34, Math.PI / 2);
    addWindow(halfW, uWinY, -halfD * 0.32, Math.PI / 2);
    addWindow(halfW, uWinY, halfD * 0.34, Math.PI / 2);
    addWindow(-halfW * 0.45, uWinY, -halfD, 0);
    addWindow(halfW * 0.45, uWinY, -halfD, 0);
  }

  // 3. Hinged Interactive Front Door (swings open when player presses E / Use)
  const frontDoorPivot = new THREE.Group();
  frontDoorPivot.position.set(-doorHalfW, floorY, halfD);
  const doorW = doorHalfW * 2;
  const doorLeaf = new THREE.Mesh(
    new THREE.BoxGeometry(doorW, doorH, 0.16, 4, 5, 1),
    new THREE.MeshStandardMaterial({
      color: isScifi ? '#0284C7' : '#5C371C',
      roughness: 0.75,
      metalness: isScifi ? 0.5 : 0.08,
    })
  );
  doorLeaf.position.set(doorW * 0.5, doorH * 0.5, 0);
  doorLeaf.castShadow = true;
  tagArchPart(doorLeaf, 'frontDoor', 'Front Door', 'door', true);
  frontDoorPivot.add(doorLeaf);

  // Iron hinge straps & brass door ring handle on both faces of door
  for (const hy of [0.55, doorH - 0.55]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.72, 0.1, 0.2), ironMat);
    strap.position.set(doorW * 0.38, hy, 0);
    strap.userData.skipArchPick = true;
    frontDoorPivot.add(strap);
  }
  const doorHandle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 14), goldMat);
  doorHandle.position.set(doorW - 0.32, doorH * 0.48, 0.12);
  doorHandle.userData.skipArchPick = true;
  const doorHandleBack = doorHandle.clone();
  doorHandleBack.position.z = -0.12;
  doorHandleBack.userData.skipArchPick = true;
  frontDoorPivot.add(doorHandle, doorHandleBack);
  root.add(frontDoorPivot);

  // 4. Interior Wall Lanterns & Framed Wall Pictures (for ALL walk-in buildings)
  const addWallLantern = (lx: number, ly: number, lz: number, isInterior = true) => {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.24), ironMat);
    bracket.position.set(lx, ly + 0.14, lz);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.28, 6), lanternGlowMat);
    lantern.position.set(lx, ly, lz);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.12, 6), ironMat);
    cap.position.set(lx, ly + 0.18, lz);
    const halo = createStylizedLanternHaloMesh(0.38, false);
    halo.position.set(lx, ly, lz);
    bracket.userData.skipArchPick = true;
    lantern.userData.skipArchPick = true;
    cap.userData.skipArchPick = true;
    halo.userData.skipArchPick = true;
    halo.userData.noVertexWeathering = true;
    root.add(bracket, lantern, cap, halo);

    // Only outdoor front-door lanterns receive an exterior downward light pool;
    // interior lanterns must never project wide volumetric cones through exterior plaster walls!
    if (!isInterior) {
      const lightPool = createSoftVolumetricLightPoolMesh(0.14, 0.72, 1.5, false);
      lightPool.position.set(lx, ly - 0.75, lz + 0.14);
      lightPool.userData.skipArchPick = true;
      lightPool.userData.noVertexWeathering = true;
      root.add(lightPool);
    }
  };
  addWallLantern(-halfW + 0.32, floorY + wallH * 0.68, -halfD * 0.45, true);
  addWallLantern(-halfW + 0.32, floorY + wallH * 0.68, halfD * 0.45, true);
  addWallLantern(halfW - 0.32, floorY + wallH * 0.68, -halfD * 0.45, true);
  addWallLantern(halfW - 0.32, floorY + wallH * 0.68, halfD * 0.45, true);
  addWallLantern(-doorHalfW - 0.45, floorY + 2.15, halfD + 0.28, false);
  addWallLantern(doorHalfW + 0.45, floorY + 2.15, halfD + 0.28, false);

  // Framed Wall Pictures / Paintings hanging on interior walls
  const pictureColors = ['#1D4ED8', '#15803D', '#B45309', '#7E22CE', '#BE123C'];
  const addFramedPicture = (px: number, py: number, pz: number, rotY: number, colorIdx: number) => {
    const picGroup = new THREE.Group();
    picGroup.position.set(px, py, pz);
    picGroup.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.82, 0.08), goldMat);
    const canvas = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.66, 0.1),
      new THREE.MeshStandardMaterial({
        color: pictureColors[colorIdx % pictureColors.length],
        roughness: 0.55,
      })
    );
    const sunMotif = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), lanternGlowMat);
    sunMotif.position.set(0.18, 0.1, 0.06);
    picGroup.add(frame, canvas, sunMotif);
    root.add(picGroup);
  };
  addFramedPicture(0.2, floorY + wallH * 0.58, -halfD + 0.22, 0, 0);
  addFramedPicture(-halfW + 0.22, floorY + wallH * 0.58, 0, Math.PI / 2, 1);
  addFramedPicture(halfW - 0.22, floorY + wallH * 0.58, 0, -Math.PI / 2, 2);

  // Helper to build a refined compact dining table with benches
  const addTableWithBenches = (tx: number, tz: number, tableW = 1.85, tableD = 0.92, withCandles = true) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, floorY, tz);
    const top = new THREE.Mesh(new THREE.BoxGeometry(tableW, 0.1, tableD), furnitureWoodMat);
    top.position.y = 0.74;
    top.castShadow = true;
    top.receiveShadow = true;
    tGroup.add(top);
    for (const [lx, lz] of [
      [-tableW * 0.42, -tableD * 0.38],
      [tableW * 0.42, -tableD * 0.38],
      [-tableW * 0.42, tableD * 0.38],
      [tableW * 0.42, tableD * 0.38],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.72, 6), timberMat);
      leg.position.set(lx, 0.36, lz);
      tGroup.add(leg);
    }
    for (const bz of [-tableD * 0.78, tableD * 0.78]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(tableW * 0.9, 0.075, 0.32), furnitureWoodMat);
      bench.position.set(0, 0.42, bz);
      bench.castShadow = true;
      tGroup.add(bench);
    }
    if (withCandles) {
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 0.16, 8), lanternGlowMat);
      candle.position.set(0, 0.87, 0);
      const mug1 = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.074, 0.15, 8), timberMat);
      mug1.position.set(-0.42, 0.86, 0.18);
      const mug2 = mug1.clone();
      mug2.position.set(0.44, 0.86, -0.18);
      tGroup.add(candle, mug1, mug2);
    }
    root.add(tGroup);
  };

  // Helper to build a solid architectural second story with realistic staircase, safety mezzanine balustrade, and rich furnishings
  const populateSecondStory = (bType: 'tavern' | 'blacksmith' | 'cottage' | 'stoneShrine' | 'scifiBuilding' | 'modernBuilding') => {
    // 1. Deck Coordinates & Dimensions
    const deckMinX = spec.secondStoryDeck ? spec.secondStoryDeck.minX / s : -halfW + 0.35;
    const deckMaxX = spec.secondStoryDeck ? spec.secondStoryDeck.maxX / s : halfW - 0.35;
    const deckMinZ = spec.secondStoryDeck ? spec.secondStoryDeck.minZ / s : -halfD + 0.35;
    const deckMaxZ = spec.secondStoryDeck ? spec.secondStoryDeck.maxZ / s : 0.45;
    const deckW = deckMaxX - deckMinX;
    const deckD = deckMaxZ - deckMinZ;
    const deckCenterX = (deckMinX + deckMaxX) * 0.5;
    const deckCenterZ = (deckMinZ + deckMaxZ) * 0.5;

    // 2. Staircase Coordinates
    const stairMinX = spec.staircase ? spec.staircase.minX / s : -halfW + 0.35;
    const stairMaxX = spec.staircase ? spec.staircase.maxX / s : -halfW + 2.05;
    const stairW = stairMaxX - stairMinX;
    const stairCenterX = (stairMinX + stairMaxX) * 0.5;
    const stairBottomZ = spec.staircase ? spec.staircase.bottomZ / s : 3.55;
    const stairTopZ = spec.staircase ? spec.staircase.topZ / s : 0.45;
    const stairBottomY = spec.staircase ? spec.staircase.bottomY / s : floorY;
    const stairTopY = spec.staircase ? spec.staircase.topY / s : loftY;
    const stairRun = stairBottomZ - stairTopZ;
    const stairRise = stairTopY - stairBottomY;

    // A. Solid Second-Story Floor Deck
    const secondFloorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(deckW, 0.16, deckD, 8, 1, 8),
      woodFloorMat
    );
    secondFloorMesh.position.set(deckCenterX, loftY, deckCenterZ);
    secondFloorMesh.castShadow = true;
    secondFloorMesh.receiveShadow = true;
    tagArchPart(secondFloorMesh, 'woodFloorUpper', 'Second Story Floor', 'floor', false);
    root.add(secondFloorMesh);

    // Floorboard seams on upper surface
    const floorboardCount = Math.floor(deckW / 0.85);
    for (let i = 0; i <= floorboardCount; i++) {
      const px = deckMinX + 0.4 + i * 0.85;
      if (px < deckMaxX - 0.2) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, deckD - 0.2), plankSeamMat);
        seam.position.set(px, loftY + 0.085, deckCenterZ);
        seam.userData.skipArchPick = true;
        root.add(seam);
      }
    }

    // Heavy structural timber ceiling support beams underneath the deck
    const beamCount = Math.max(3, Math.floor(deckD / 1.35));
    for (let b = 0; b <= beamCount; b++) {
      const bz = deckMinZ + 0.4 + b * ((deckD - 0.8) / Math.max(1, beamCount));
      const girder = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.1, 0.22, 0.2), timberMat);
      girder.position.set(deckCenterX, loftY - 0.14, bz);
      girder.castShadow = true;
      tagArchPart(girder, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
      root.add(girder);
    }

    // Front edge mezzanine fascia / girder beam along z = deckMaxZ
    const fasciaBeam = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.12, 0.26, 0.16), timberMat);
    fasciaBeam.position.set(deckCenterX, loftY - 0.05, deckMaxZ);
    tagArchPart(fasciaBeam, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
    root.add(fasciaBeam);

    // B. Architectural Solid Staircase (12 Steps, Closed Risers, Structural Side Stringers, Rails & Posts)
    const stepCount = 12;
    const riserH = stairRise / stepCount;
    const treadDepth = (stairRun / stepCount) + 0.06;

    for (let sIdx = 0; sIdx < stepCount; sIdx++) {
      const t = (sIdx + 0.5) / stepCount;
      const stepZ = stairBottomZ - t * stairRun;
      const stepY = stairBottomY + (sIdx + 1) * riserH;

      // Solid wooden tread
      const tread = new THREE.Mesh(new THREE.BoxGeometry(stairW, 0.075, treadDepth), furnitureWoodMat);
      tread.position.set(stairCenterX, stepY, stepZ);
      tread.castShadow = true;
      tread.receiveShadow = true;
      tagArchPart(tread, 'stairTread', 'Stairway Treads', 'trim', false);
      root.add(tread);

      // Closed solid riser beneath tread
      const riser = new THREE.Mesh(new THREE.BoxGeometry(stairW - 0.02, riserH, 0.04), timberMat);
      riser.position.set(stairCenterX, stepY - riserH * 0.5, stepZ - treadDepth * 0.4);
      tagArchPart(riser, 'stairRiser', 'Stairway Risers', 'trim', false);
      root.add(riser);
    }

    // Diagonal Stringers / Carriage Beams supporting the staircase on both sides
    const stairLen = Math.hypot(stairRun, stairRise);
    const stairAngle = Math.atan2(stairRise, stairRun);
    const stairMidZ = (stairBottomZ + stairTopZ) * 0.5;
    const stairMidY = (stairBottomY + stairTopY) * 0.5;

    for (const sideX of [stairMinX + 0.05, stairMaxX - 0.05]) {
      const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, stairLen), timberMat);
      stringer.position.set(sideX, stairMidY - 0.06, stairMidZ);
      stringer.rotation.x = stairAngle;
      stringer.castShadow = true;
      tagArchPart(stringer, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
      root.add(stringer);
    }

    // Handrail along the inner/room side of the staircase
    const isStairOnLeft = stairCenterX < 0;
    const openHandrailX = isStairOnLeft ? stairMaxX - 0.06 : stairMinX + 0.06;

    // Sloped handrail beam
    const handrailLen = stairLen + 0.25;
    const handrail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, handrailLen), timberMat);
    handrail.position.set(openHandrailX, stairMidY + 0.9, stairMidZ);
    handrail.rotation.x = stairAngle;
    tagArchPart(handrail, 'stairRailing', 'Stair Handrail', 'trim', false);
    root.add(handrail);

    // Balusters supporting the sloped handrail every 2 steps
    for (let bIdx = 0; bIdx < stepCount; bIdx += 2) {
      const t = (bIdx + 0.5) / stepCount;
      const bZ = stairBottomZ - t * stairRun;
      const bY = stairBottomY + (bIdx + 1) * riserH;
      const balusterH = 0.86;
      const baluster = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, balusterH, 6), timberMat);
      baluster.position.set(openHandrailX, bY + balusterH * 0.5, bZ);
      baluster.castShadow = true;
      tagArchPart(baluster, 'stairRailing', 'Stair Balusters', 'trim', false);
      root.add(baluster);
    }

    // Sturdy Newel Posts at bottom & top of the staircase
    const bottomNewel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.18, 0.16), timberMat);
    bottomNewel.position.set(openHandrailX, stairBottomY + 0.59, stairBottomZ + 0.12);
    const bottomNewelCap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.2), goldMat);
    bottomNewelCap.position.set(openHandrailX, stairBottomY + 1.2, stairBottomZ + 0.12);
    tagArchPart(bottomNewel, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
    root.add(bottomNewel, bottomNewelCap);

    const topNewel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.18, 0.16), timberMat);
    topNewel.position.set(openHandrailX, stairTopY + 0.59, stairTopZ);
    const topNewelCap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.2), goldMat);
    topNewelCap.position.set(openHandrailX, stairTopY + 1.2, stairTopZ);
    tagArchPart(topNewel, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
    root.add(topNewel, topNewelCap);

    // C. Upper Floor Mezzanine Safety Balustrade / Railing (along z = deckMaxZ, leaving stair landing clear)
    const addBalustradeSegment = (xStart: number, xEnd: number) => {
      const segW = Math.abs(xEnd - xStart);
      if (segW < 0.4) return;
      const segCenterX = (xStart + xEnd) * 0.5;
      const railH = 0.88;

      // Top rail
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(segW, 0.08, 0.09), timberMat);
      topRail.position.set(segCenterX, loftY + railH, deckMaxZ);
      // Bottom shoe rail
      const shoeRail = new THREE.Mesh(new THREE.BoxGeometry(segW, 0.06, 0.08), timberMat);
      shoeRail.position.set(segCenterX, loftY + 0.12, deckMaxZ);
      tagArchPart(topRail, 'stairRailing', 'Mezzanine Railing', 'trim', false);
      tagArchPart(shoeRail, 'stairRailing', 'Mezzanine Railing', 'trim', false);
      root.add(topRail, shoeRail);

      // Balusters every 0.35m
      const balCount = Math.max(1, Math.floor(segW / 0.35));
      for (let i = 0; i <= balCount; i++) {
        const bx = Math.min(xEnd - 0.08, xStart + 0.08 + i * ((segW - 0.16) / Math.max(1, balCount)));
        const balMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, railH - 0.14, 6), timberMat);
        balMesh.position.set(bx, loftY + 0.12 + (railH - 0.14) * 0.5, deckMaxZ);
        balMesh.castShadow = true;
        tagArchPart(balMesh, 'stairRailing', 'Mezzanine Balusters', 'trim', false);
        root.add(balMesh);
      }
    };

    if (isStairOnLeft) {
      addBalustradeSegment(stairMaxX + 0.15, deckMaxX);
      if (stairMinX > deckMinX + 0.4) {
        addBalustradeSegment(deckMinX, stairMinX - 0.1);
      }
    } else {
      addBalustradeSegment(deckMinX, stairMinX - 0.15);
      if (stairMaxX < deckMaxX - 0.4) {
        addBalustradeSegment(stairMaxX + 0.1, deckMaxX);
      }
    }

    // D. Rich Upstairs Interior Furnishings
    // 1. Double Master Bed Suite
    const quiltMat = new THREE.MeshStandardMaterial({
      color: bType === 'tavern' ? '#B91C1C' : bType === 'cottage' ? '#047857' : bType === 'modernBuilding' ? '#475569' : '#0284C7',
      roughness: 0.76,
    });
    const pillowMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.72 });
    const sheetMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.8 });

    const bedX = isStairOnLeft ? deckCenterX + 2.2 : deckCenterX - 2.2;
    const bedZ = deckMinZ + 1.65;
    const bedFrameW = 1.95;
    const bedFrameL = 2.25;

    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW, 0.32, bedFrameL), timberMat);
    bedFrame.position.set(bedX, loftY + 0.22, bedZ);
    bedFrame.castShadow = true;
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW + 0.12, 1.25, 0.12), timberMat);
    headboard.position.set(bedX, loftY + 0.72, bedZ - bedFrameL * 0.5 + 0.05);
    headboard.castShadow = true;
    const footboard = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW + 0.08, 0.65, 0.1), timberMat);
    footboard.position.set(bedX, loftY + 0.42, bedZ + bedFrameL * 0.5 - 0.04);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW - 0.12, 0.24, bedFrameL - 0.18), sheetMat);
    mattress.position.set(bedX, loftY + 0.42, bedZ);
    const quilt = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW - 0.08, 0.12, bedFrameL * 0.72), quiltMat);
    quilt.position.set(bedX, loftY + 0.51, bedZ + 0.22);
    const pillow1 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.42), pillowMat);
    pillow1.position.set(bedX - 0.46, loftY + 0.58, bedZ - bedFrameL * 0.34);
    const pillow2 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.42), pillowMat);
    pillow2.position.set(bedX + 0.46, loftY + 0.58, bedZ - bedFrameL * 0.34);
    root.add(bedFrame, headboard, footboard, mattress, quilt, pillow1, pillow2);

    // Bedside Nightstands with glowing brass lanterns
    for (const nSide of [-1, 1]) {
      const nX = bedX + nSide * (bedFrameW * 0.5 + 0.42);
      const nZ = bedZ - bedFrameL * 0.32;
      const nightstand = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.62, 0.54), furnitureWoodMat);
      nightstand.position.set(nX, loftY + 0.34, nZ);
      nightstand.castShadow = true;
      const nLantern = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.18), lanternGlowMat);
      nLantern.position.set(nX, loftY + 0.76, nZ);
      root.add(nightstand, nLantern);
    }

    // Woven Decorative Bedside Floor Rug
    const rugMat = new THREE.MeshStandardMaterial({
      color: bType === 'tavern' ? '#991B1B' : bType === 'cottage' ? '#065F46' : '#334155',
      roughness: 0.92,
    });
    const floorRug = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW + 1.4, 0.02, bedFrameL + 1.1), rugMat);
    floorRug.position.set(bedX, loftY + 0.09, bedZ + 0.15);
    floorRug.receiveShadow = true;
    root.add(floorRug);

    // 2. Scholar Study Writing Desk & Library Bookshelf
    const studyX = isStairOnLeft ? deckCenterX - 0.5 : deckCenterX + 0.5;
    const studyZ = deckMinZ + 1.5;

    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.09, 0.85), furnitureWoodMat);
    deskTop.position.set(studyX, loftY + 0.82, studyZ);
    deskTop.castShadow = true;
    for (const legX of [-0.72, 0.72]) {
      for (const legZ of [-0.34, 0.34]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 6), timberMat);
        leg.position.set(studyX + legX, loftY + 0.42, studyZ + legZ);
        root.add(leg);
      }
    }
    const drawerL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.72), timberMat);
    drawerL.position.set(studyX - 0.55, loftY + 0.62, studyZ);
    const drawerR = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.72), timberMat);
    drawerR.position.set(studyX + 0.55, loftY + 0.62, studyZ);
    root.add(deskTop, drawerL, drawerR);

    // Study Chair
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.52), furnitureWoodMat);
    chairSeat.position.set(studyX, loftY + 0.48, studyZ + 0.68);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.62, 0.06), timberMat);
    chairBack.position.set(studyX, loftY + 0.8, studyZ + 0.92);
    for (const clX of [-0.22, 0.22]) {
      for (const clZ of [-0.2, 0.2]) {
        const cLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 6), timberMat);
        cLeg.position.set(studyX + clX, loftY + 0.24, studyZ + 0.68 + clZ);
        root.add(cLeg);
      }
    }
    root.add(chairSeat, chairBack);

    // Desk Props: Open manuscript / parchment & inkwell
    const parchmentMat = new THREE.MeshStandardMaterial({ color: '#FEF3C7', roughness: 0.8 });
    const parchment = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.015, 0.34), parchmentMat);
    parchment.position.set(studyX - 0.12, loftY + 0.88, studyZ - 0.04);
    parchment.rotation.y = 0.12;
    const inkwell = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.08, 8), darkStoneMat);
    inkwell.position.set(studyX + 0.26, loftY + 0.91, studyZ - 0.14);
    const quill = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.24, 4), goldMat);
    quill.position.set(studyX + 0.28, loftY + 0.98, studyZ - 0.12);
    quill.rotation.z = -0.35;
    const deskLantern = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), lanternGlowMat);
    deskLantern.position.set(studyX + 0.55, loftY + 0.98, studyZ - 0.16);
    root.add(parchment, inkwell, quill, deskLantern);

    // Tall Multi-Shelf Bookshelf with Colorful Books
    const bookX = isStairOnLeft ? deckCenterX - 2.8 : deckCenterX + 2.8;
    const bookZ = deckMinZ + 0.65;
    const bCaseW = 1.75;
    const bCaseH = 2.45;
    const bCaseD = 0.44;

    const bCase = new THREE.Mesh(new THREE.BoxGeometry(bCaseW, bCaseH, bCaseD), furnitureWoodMat);
    bCase.position.set(bookX, loftY + bCaseH * 0.5 + 0.05, bookZ);
    bCase.castShadow = true;
    root.add(bCase);

    const bookColors = ['#991B1B', '#1E3A8A', '#065F46', '#78350F', '#4C1D95', '#B45309'];
    for (let shelf = 0; shelf < 4; shelf++) {
      const shelfY = loftY + 0.42 + shelf * 0.56;
      for (let bk = 0; bk < 7; bk++) {
        const bkColor = bookColors[(shelf + bk) % bookColors.length];
        const bkMat = new THREE.MeshStandardMaterial({ color: bkColor, roughness: 0.72 });
        const bkMesh = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.36 + (bk % 3) * 0.05, 0.26), bkMat);
        bkMesh.position.set(bookX - 0.65 + bk * 0.19, shelfY + 0.18, bookZ + 0.08);
        root.add(bkMesh);
      }
    }

    // 3. Washstand & Ceramic Basin
    const washX = isStairOnLeft ? stairMaxX + 0.9 : stairMinX - 0.9;
    const washZ = deckMinZ + 1.2;
    const washTable = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.78, 0.55), furnitureWoodMat);
    washTable.position.set(washX, loftY + 0.41, washZ);
    washTable.castShadow = true;
    const basinMat = new THREE.MeshStandardMaterial({ color: '#E0F2FE', roughness: 0.25 });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.14, 12, 1, true), basinMat);
    basin.position.set(washX - 0.12, loftY + 0.87, washZ);
    const pitcher = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.32, 10), basinMat);
    pitcher.position.set(washX + 0.22, loftY + 0.96, washZ);
    root.add(washTable, basin, pitcher);

    // 4. Large Armoire / Wardrobe with Iron Latches
    const armoireX = isStairOnLeft ? deckMaxX - 0.9 : deckMinX + 0.9;
    const armoireZ = deckMinZ + 0.75;
    const armoire = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.35, 0.62), timberMat);
    armoire.position.set(armoireX, loftY + 1.2, armoireZ);
    armoire.castShadow = true;
    const armoireCap = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.14, 0.72), furnitureWoodMat);
    armoireCap.position.set(armoireX, loftY + 2.42, armoireZ);
    const handleL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), ironMat);
    handleL.position.set(armoireX - 0.08, loftY + 1.2, armoireZ + 0.33);
    const handleR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), ironMat);
    handleR.position.set(armoireX + 0.08, loftY + 1.2, armoireZ + 0.33);
    root.add(armoire, armoireCap, handleL, handleR);

    // 5. Hallway Travel Chest / Trunk
    const chestX = deckCenterX;
    const chestZ = deckMaxZ - 0.65;
    const chestBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.54, 0.62), furnitureWoodMat);
    chestBody.position.set(chestX, loftY + 0.3, chestZ);
    chestBody.castShadow = true;
    const chestLid = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 1.15, 8, 1, false, 0, Math.PI), timberMat);
    chestLid.rotation.z = Math.PI * 0.5;
    chestLid.position.set(chestX, loftY + 0.58, chestZ);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.06), goldMat);
    clasp.position.set(chestX, loftY + 0.44, chestZ + 0.32);
    root.add(chestBody, chestLid, clasp);

    // 6. Upstairs Wall Torch / Lantern Sconces
    for (const sconceX of [deckMinX + 0.25, deckMaxX - 0.25]) {
      const sconceArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.06), ironMat);
      sconceArm.position.set(sconceX < 0 ? sconceX + 0.12 : sconceX - 0.12, loftY + 1.85, deckMinZ + 1.8);
      const sconceLantern = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.16), lanternGlowMat);
      sconceLantern.position.set(sconceX < 0 ? sconceX + 0.24 : sconceX - 0.24, loftY + 1.95, deckMinZ + 1.8);
      root.add(sconceArm, sconceLantern);
    }
  };

  // 5. Building-Specific Detailed Interiors & Animated NPCs
  if (spec.buildingType === 'tavern') {
    // A. Roaring Stone Fireplace on Back-Left Wall
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.6, 1.3), stoneMat);
    hearth.position.set(-3.2, floorY + 1.3, -halfD + 0.72);
    hearth.castShadow = true;
    const firebox = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 1.15, 0.65),
      new THREE.MeshBasicMaterial({ color: '#1A0F0A' })
    );
    firebox.position.set(-3.2, floorY + 0.62, -halfD + 1.12);
    const embers = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.42, 1),
      new THREE.MeshStandardMaterial({ color: '#FF6D00', emissive: '#FF3D00', emissiveIntensity: 2.1 })
    );
    embers.position.set(-3.2, floorY + 0.42, -halfD + 1.18);
    const mantleBeam = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.22, 1.5), timberMat);
    mantleBeam.position.set(-3.2, floorY + 1.65, -halfD + 0.75);
    root.add(hearth, firebox, embers, mantleBeam);

    // B. Long Oak Bar Counter + Stacked Kegs + Bartender Behind the Bar
    const barCounter = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.12, 0.95), furnitureWoodMat);
    barCounter.position.set(2.2, floorY + 0.56, -2.9);
    barCounter.castShadow = true;
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.12, 1.12), timberMat);
    barTop.position.set(2.2, floorY + 1.14, -2.9);
    root.add(barCounter, barTop);

    // Back bar kegs & bottle shelves
    for (const kx of [0.6, 2.2, 3.8]) {
      const keg = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.78, 10), furnitureWoodMat);
      keg.rotation.x = Math.PI / 2;
      keg.position.set(kx, floorY + 1.35, -halfD + 0.62);
      keg.castShadow = true;
      root.add(keg);
    }

    // Bartender NPC standing behind the bar counter
    const bartender = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_bartender',
      tunicColor: '#7C2D12',
      hairColor: '#451A03',
      apronColor: '#F5F5F4',
    });
    bartender.root.position.set(2.2, floorY, -4.15);
    root.add(bartender.root);

    // C. Multiple Dining Tables & Benches with Seated Patrons Chatting & Raising Mugs
    const tableCoords: [number, number][] = [
      [-3.7, -0.3],
      [-3.7, 2.7],
      [3.1, 0.2],
      [3.1, 2.9],
    ];
    const patronColors = ['#1E40AF', '#9A3412', '#166534', '#6B21A8', '#0F766E', '#991B1B'];
    const tavernPatrons: {
      head: THREE.Group;
      armR: THREE.Group;
      phase: number;
      customInst?: CustomModelInstance;
    }[] = [];
    tableCoords.forEach(([tx, tz], idx) => {
      addTableWithBenches(tx, tz, 2.2, 1.08, true);
      // 1-2 seated patrons per table
      for (const side of idx % 2 === 0 ? [-1, 1] : [1]) {
        const pIdx = tavernPatrons.length;
        const patronSeed = `patron_${pIdx % 6}`;
        const patron = buildMiniVillagerFigure({
          profileKeyOrSeed: patronSeed,
          tunicColor: patronColors[pIdx % patronColors.length],
          hairColor: pIdx % 2 === 0 ? '#3B2314' : '#B45309',
          seated: true,
        });
        patron.root.position.set(tx + (side > 0 ? -0.35 : 0.35), floorY, tz + side * 0.82);
        patron.root.rotation.y = side > 0 ? Math.PI : 0;
        const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.15, 8), goldMat);
        if (patron.rightHandBone) {
          mug.position.set(0, -0.02, 0.055);
          mug.rotation.x = Math.PI * 0.35;
          patron.rightHandBone.add(mug);
        } else {
          patron.armR.rotation.x = -0.85;
          mug.position.set(0, -0.44, 0.08);
          patron.armR.add(mug);
        }
        root.add(patron.root);
        tavernPatrons.push({
          head: patron.head,
          armR: patron.armR,
          phase: pIdx * 1.3,
          customInst: patron.customInst,
        });
      }
    });
    root.userData.tavernPatrons = tavernPatrons;
    root.userData.bartenderNpc = bartender;

    // D. Second Story: Architectural Solid Staircase, Mezzanine Balustrade & Rich Upper Inn Suites
    populateSecondStory('tavern');
  } else if (spec.buildingType === 'blacksmith') {
    // A. Roaring Red-Hot Coal Forge with Chimney Hood, Rising Flame & Glowing Coals
    const forgeHearth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.25, 2.2), darkStoneMat);
    forgeHearth.position.set(-2.3, floorY + 0.62, -2.5);
    forgeHearth.castShadow = true;
    const forgeHood = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.85, 4), stoneMat);
    forgeHood.position.set(-2.3, floorY + 2.65, -2.5);
    forgeHood.rotation.y = Math.PI / 4;
    const redHotCoals = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.78, 1),
      new THREE.MeshStandardMaterial({
        color: '#FF5722',
        emissive: '#FF2A00',
        emissiveIntensity: 2.5,
        roughness: 0.3,
      })
    );
    redHotCoals.scale.set(1.25, 0.48, 1.15);
    redHotCoals.position.set(-2.3, floorY + 1.28, -2.35);
    const forgeFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.44, 0.85, 7),
      new THREE.MeshStandardMaterial({
        color: '#FFAB40',
        emissive: '#FF5722',
        emissiveIntensity: 2.2,
        transparent: true,
        opacity: 0.86,
        roughness: 0.2,
      })
    );
    forgeFlame.position.set(-2.3, floorY + 1.66, -2.35);
    root.add(forgeHearth, forgeHood, redHotCoals, forgeFlame);

    // B. Heavy Iron Anvil on Oak Stump beside the Forge
    const anvilStump = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.64, 10), timberMat);
    anvilStump.position.set(-0.2, floorY + 0.32, -0.75);
    const anvilBody = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.38, 0.42), ironMat);
    anvilBody.position.set(-0.2, floorY + 0.82, -0.75);
    anvilBody.castShadow = true;
    const anvilHorn = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 6), ironMat);
    anvilHorn.rotation.z = -Math.PI / 2;
    anvilHorn.position.set(0.42, floorY + 0.85, -0.75);
    const anvilHammer = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.14), ironMat);
    anvilHammer.position.set(-0.18, floorY + 1.07, -0.75);
    root.add(anvilStump, anvilBody, anvilHorn, anvilHammer);

    // C. Animated Blacksmith Standing at the Roaring Forge Holding Long Tongs with a Glowing Horseshoe in the Fire!
    const smith = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_blacksmith',
      tunicColor: '#44403C',
      hairColor: '#1C1917',
      skinColor: '#E0AC8B',
      apronColor: '#5C3419',
    });
    // Remove auto-attached prop on rightHand if any so our articulated forge tongs align cleanly in the coals
    const autoProp = smith.rightHandBone?.getObjectByName('HumanoidHeldProp_tongsHorseshoe');
    if (autoProp) autoProp.parent?.remove(autoProp);

    smith.root.position.set(-1.55, floorY, -1.35);
    smith.root.rotation.y = Math.atan2(-2.3 - -1.55, -2.35 - -1.35); // faces directly toward the forge coal bed

    const tongsGroup = new THREE.Group();
    const tShaft1 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.88, 6), ironMat);
    tShaft1.rotation.x = Math.PI * 0.48;
    tShaft1.position.set(-0.015, -0.02, 0.42);
    const tShaft2 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.88, 6), ironMat);
    tShaft2.rotation.x = Math.PI * 0.48;
    tShaft2.position.set(0.015, -0.02, 0.42);
    const hotShoeMat = new THREE.MeshStandardMaterial({
      color: '#FF9800',
      emissive: '#FF3D00',
      emissiveIntensity: 3.1,
      roughness: 0.22,
    });
    const hotHorseshoe = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.026, 8, 16, Math.PI * 1.45),
      hotShoeMat
    );
    hotHorseshoe.rotation.x = Math.PI * 0.5;
    hotHorseshoe.rotation.z = -Math.PI * 0.22;
    hotHorseshoe.position.set(0, -0.04, 0.90);
    tongsGroup.add(tShaft1, tShaft2, hotHorseshoe);

    if (smith.rightHandBone) {
      tongsGroup.position.set(0, -0.02, 0.02);
      smith.rightHandBone.add(tongsGroup);
    } else {
      tongsGroup.position.set(0, -0.4, 0.12);
      smith.armR.add(tongsGroup);
    }
    root.add(smith.root);

    // Glowing Embers Rising from the Forge Coals around the Horseshoe
    const sparksGroup = new THREE.Group();
    sparksGroup.position.set(-2.3, floorY + 1.38, -2.35);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#FDE047' });
    const sparkDirections: [number, number, number][] = [];
    for (let sp = 0; sp < 14; sp++) {
      const ang = (sp / 14) * Math.PI * 2;
      const spMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), sparkMat);
      sparksGroup.add(spMesh);
      sparkDirections.push([
        Math.cos(ang) * (0.22 + (sp % 3) * 0.12),
        0.75 + (sp % 4) * 0.28,
        Math.sin(ang) * (0.22 + ((sp + 1) % 3) * 0.12),
      ]);
    }
    root.add(sparksGroup);

    root.userData.blacksmithHammerer = {
      armR: smith.armR,
      torso: smith.torso,
      head: smith.head,
      customInst: smith.customInst,
      hotBlade: hotHorseshoe,
      forgeFlame,
      sparksGroup,
      sparkDirections,
    };

    // D. Weapon Racks, Quenching Barrel & Workbenches
    const quenchBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.4, 0.88, 10), furnitureWoodMat);
    quenchBarrel.position.set(1.1, floorY + 0.44, -1.2);
    const weaponRack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.55, 0.45), timberMat);
    weaponRack.position.set(2.8, floorY + 0.78, -halfD + 0.55);
    root.add(quenchBarrel, weaponRack);
    addTableWithBenches(2.9, 1.4, 2.2, 1.0, true);
  } else {
    // Cottage, Stone Temple, Sci-Fi Outpost, or Modern Lodge Interior Furnishings
    addTableWithBenches(-2.1, -0.6, 2.2, 1.05, true);
    addTableWithBenches(2.2, 1.2, 2.0, 0.95, true);

    if (isTemple) {
      // Glowing Rune Altar in back center
      const altar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.92, 8), stoneMat);
      altar.position.set(0, floorY + 0.46, -2.4);
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.MeshStandardMaterial({ color: '#34D399', emissive: '#10B981', emissiveIntensity: 1.5 })
      );
      crystal.position.set(0, floorY + 1.45, -2.4);
      crystal.userData.floatSpin = true;
      root.add(altar, crystal);
    } else {
      if (isTwoStory) {
        populateSecondStory(spec.buildingType);
      }

      if (isScifi) {
        // Holographic Command Projector Table
        const holoBase = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.85, 12), stoneMat);
        holoBase.position.set(0, floorY + 0.42, -1.8);
        const holoGlobe = new THREE.Mesh(
          new THREE.SphereGeometry(0.62, 14, 12),
          new THREE.MeshStandardMaterial({
            color: '#38BDF8',
            emissive: '#0284C7',
            emissiveIntensity: 1.4,
            wireframe: true,
          })
        );
        holoGlobe.position.set(0, floorY + 1.38, -1.8);
        holoGlobe.userData.floatSpin = true;
        root.add(holoBase, holoGlobe);
      } else {
        // Cozy Fireplace for Cottage / Modern Lodge
        const hearth = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.2, 1.05), stoneMat);
        hearth.position.set(0, floorY + 1.1, -halfD + 0.62);
        const embers = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), lanternGlowMat);
        embers.position.set(0, floorY + 0.38, -halfD + 0.96);
        root.add(hearth, embers);
      }
    }
  }

  // 6. Pitched Intact Roof Group (kept visible in 'close' interior camera with dormers & stone chimney)
  const cutawayRoofGroup = new THREE.Group();
  const roofPeakH = spec.buildingType === 'tavern' ? 3.2 : 2.6;
  const roofCone = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(halfW, halfD) * 1.46, roofPeakH, 4, 4),
    roofMat
  );
  roofCone.position.y = floorY + wallH + roofPeakH * 0.48;
  roofCone.rotation.y = Math.PI / 4;
  roofCone.scale.set((halfW + 0.55) / Math.max(halfW, halfD), 1, (halfD + 0.55) / Math.max(halfW, halfD));
  roofCone.castShadow = true;
  tagArchPart(roofCone, 'roofMain', 'Pitched Roof', 'roof', true);
  cutawayRoofGroup.add(roofCone);

  // Pitched Dormer Windows along front roof slope for classic fantasy village silhouette
  if (!isScifi && !isModern && !isTemple) {
    const dormerOffsets = spec.buildingType === 'tavern' ? [-2.2, 2.2] : [0];
    for (const dx of dormerOffsets) {
      const dBox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 1.3, 3, 3, 3), wallMat);
      dBox.position.set(dx, floorY + wallH + 0.68, halfD * 0.62);
      dBox.castShadow = true;
      tagArchPart(dBox, 'dormerWalls', 'Dormer Walls', 'wall', true);
      const dRoof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.68, 4, 2), roofMat);
      dRoof.rotation.y = Math.PI / 4;
      dRoof.position.set(dx, floorY + wallH + 1.44, halfD * 0.62);
      tagArchPart(dRoof, 'dormerRoofs', 'Dormer Roofs', 'roof', true);
      const dPane = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.55, 0.1), windowGlassMat);
      dPane.position.set(dx, floorY + wallH + 0.72, halfD * 0.62 + 0.64);
      dPane.userData.skipArchPick = true;
      dPane.userData.noVertexWeathering = true;
      cutawayRoofGroup.add(dBox, dRoof, dPane);
    }
  }

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.5, 1.05, 3, 5, 3), stoneMat);
  chimney.position.set(-halfW * 0.52, floorY + wallH + 1.5, -halfD * 0.52);
  chimney.castShadow = true;
  tagArchPart(chimney, 'chimney', 'Stone Chimney', 'stone', true);
  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.16, 1.25, 2, 1, 2), darkStoneMat);
  chimneyCap.position.set(-halfW * 0.52, floorY + wallH + 2.78, -halfD * 0.52);
  tagArchPart(chimneyCap, 'chimney', 'Stone Chimney', 'stone', true);
  cutawayRoofGroup.add(chimney, chimneyCap);

  // Hanging Building Signboard above Front Entrance
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.58, 0.14, 4, 2, 1), goldMat);
  signBoard.position.set(0, floorY + wallH - 0.15, halfD + 0.32);
  tagArchPart(signBoard, 'signBoard', 'Hanging Signboard', 'sign', true);
  root.add(signBoard, cutawayRoofGroup);

  root.userData.walkInBuilding = true;
  root.userData.walkInSpec = spec;
  root.userData.cutawayRoofGroup = cutawayRoofGroup;
  root.userData.frontDoorPivot = frontDoorPivot;
  return root;
}

export function updateRpgLivingVillageAnimations(mesh: THREE.Object3D, elapsed: number): void {
  const ud = mesh.userData;
  if (!ud) return;
  const prevElapsed = typeof ud._prevRpgElapsed === 'number' ? ud._prevRpgElapsed : elapsed - 0.016;
  const dt = THREE.MathUtils.clamp(elapsed - prevElapsed, 0.001, 0.05);
  ud._prevRpgElapsed = elapsed;

  // 1. Blacksmith tending a glowing red-hot horseshoe in the coal forge with long tongs & rising embers
  if (ud.blacksmithHammerer) {
    const bh = ud.blacksmithHammerer as {
      armR: THREE.Group;
      torso: THREE.Group;
      head: THREE.Group;
      customInst?: CustomModelInstance;
      hotBlade: THREE.Mesh;
      forgeFlame?: THREE.Mesh;
      sparksGroup: THREE.Group;
      sparkDirections: [number, number, number][];
    };
    const cyclePeriod = 2.4;
    const phase = (elapsed % cyclePeriod) / cyclePeriod;
    const sway = Math.sin(elapsed * 2.1);
    if (bh.customInst) {
      bh.customInst.setAction('tinker', 0.12);
      bh.customInst.setHeadLookTarget(sway * 0.14, -0.14, 0.85);
      bh.customInst.update(dt, 0.9);
    } else {
      bh.armR.rotation.x = -0.78 + sway * 0.08;
      bh.torso.rotation.x = 0.08 + sway * 0.03;
    }

    if (bh.forgeFlame) {
      bh.forgeFlame.scale.set(
        1 + Math.sin(elapsed * 9.5) * 0.12,
        1 + Math.cos(elapsed * 11.2) * 0.18,
        1 + Math.sin(elapsed * 8.1) * 0.12
      );
    }

    bh.sparksGroup.visible = true;
    const children = bh.sparksGroup.children;
    for (let i = 0; i < children.length; i++) {
      const sp = children[i];
      const dir = bh.sparkDirections[i] ?? [0.2, 0.8, 0.2];
      const emberT = ((phase + i / children.length) % 1);
      sp.position.set(
        dir[0] * emberT + Math.sin(elapsed * 3.5 + i) * 0.08,
        dir[1] * emberT * 1.15,
        dir[2] * emberT + Math.cos(elapsed * 3.2 + i) * 0.08
      );
      const sc = Math.max(0.08, 1.15 - emberT * 0.9);
      sp.scale.setScalar(sc);
    }

    const mat = bh.hotBlade.material as THREE.MeshStandardMaterial;
    if (mat && 'emissiveIntensity' in mat) {
      mat.emissiveIntensity = 2.8 + Math.sin(elapsed * 6.5) * 0.5;
    }
  }

  // 2. Tavern seated patrons chatting & toasting mugs + Bartender behind the bar
  if (ud.tavernPatrons) {
    const patrons = ud.tavernPatrons as {
      head: THREE.Group;
      armR: THREE.Group;
      phase: number;
      customInst?: CustomModelInstance;
    }[];
    for (let i = 0; i < patrons.length; i++) {
      const p = patrons[i];
      if (p.customInst) {
        p.customInst.setAction('sit', 0.12);
        p.customInst.setHeadLookTarget(
          Math.sin(elapsed * 1.4 + p.phase) * 0.32,
          Math.cos(elapsed * 1.9 + p.phase) * 0.08,
          0.75
        );
        p.customInst.setSeatedWave(Math.sin(elapsed * 1.3 + p.phase) > 0.35);
        p.customInst.update(dt, 1);
      } else {
        p.head.rotation.y = Math.sin(elapsed * 1.7 + p.phase) * 0.28;
        p.head.rotation.x = Math.cos(elapsed * 2.3 + p.phase) * 0.08;
        const toastWave = Math.max(0, Math.sin(elapsed * 1.4 + p.phase));
        p.armR.rotation.x = -0.85 - toastWave * 0.52;
      }
    }
  }
  if (ud.bartenderNpc) {
    const bt = ud.bartenderNpc as {
      root: THREE.Group;
      head: THREE.Group;
      armR: THREE.Group;
      customInst?: CustomModelInstance;
    };
    bt.root.rotation.y = Math.sin(elapsed * 0.9) * 0.35;
    if (bt.customInst) {
      bt.customInst.setAction('idle', 0.12);
      bt.customInst.setHeadLookTarget(Math.cos(elapsed * 1.5) * 0.28, 0, 0.72);
      bt.customInst.setWaveOverlay(Math.sin(elapsed * 0.9) > 0.42);
      bt.customInst.update(dt, 1);
    } else {
      bt.head.rotation.y = Math.cos(elapsed * 1.5) * 0.25;
      bt.armR.rotation.z = Math.sin(elapsed * 4.5) * 0.22;
    }
  }

  // 3. Villager raking their yard
  if (ud.rakingVillager) {
    const rv = ud.rakingVillager as {
      torso: THREE.Group;
      armL: THREE.Group;
      armR: THREE.Group;
      rakePivot: THREE.Group;
      customInst?: CustomModelInstance;
    };
    const sweep = Math.sin(elapsed * 2.8);
    if (rv.customInst) {
      rv.customInst.setAction('rake', 0.12);
      rv.customInst.setHeadLookTarget(sweep * 0.18, -0.18, 0.65);
      rv.customInst.update(dt, 1);
    } else {
      rv.torso.rotation.y = sweep * 0.24;
      rv.torso.rotation.x = 0.12 + Math.abs(sweep) * 0.08;
    }
    rv.rakePivot.rotation.x = sweep * 0.28;
    rv.rakePivot.rotation.z = Math.cos(elapsed * 2.8) * 0.16;
  }

  // 4. Tethered saddle horses outside the tavern
  if (ud.tetheredHorses) {
    const horses = ud.tetheredHorses as {
      headPivot: THREE.Group;
      tailPivot: THREE.Group;
      phase: number;
    }[];
    for (let i = 0; i < horses.length; i++) {
      const h = horses[i];
      h.headPivot.rotation.x = Math.sin(elapsed * 1.6 + h.phase) * 0.14;
      h.headPivot.rotation.y = Math.cos(elapsed * 1.1 + h.phase) * 0.1;
      h.tailPivot.rotation.z = Math.sin(elapsed * 3.2 + h.phase) * 0.26;
    }
  }

  // 5. River Sawmill Waterwheel & Hilltop Windmill Lattice Sails
  if (ud.spinningWaterwheel) {
    (ud.spinningWaterwheel as THREE.Group).rotation.x = elapsed * 1.15;
  }
  if (ud.spinningWindmillRotor) {
    (ud.spinningWindmillRotor as THREE.Group).rotation.z = elapsed * 0.85;
  }

  // 6. Pasture Livestock (Grazing Cows, Rooting Pigs & Pecking Chickens)
  if (ud.grazingCow) {
    const gc = ud.grazingCow as { headPivot: THREE.Object3D; tailPivot: THREE.Object3D; phase: number };
    gc.headPivot.rotation.x = 0.22 + Math.sin(elapsed * 1.2 + gc.phase) * 0.18;
    gc.tailPivot.rotation.z = Math.sin(elapsed * 2.8 + gc.phase) * 0.24;
  }
  if (ud.rootingPig) {
    const rp = ud.rootingPig as {
      headPivot: THREE.Object3D;
      tailPivot?: THREE.Object3D;
      phase: number;
    };
    rp.headPivot.rotation.x = 0.16 + Math.sin(elapsed * 3.1 + rp.phase) * 0.17;
    rp.headPivot.rotation.y = Math.cos(elapsed * 1.65 + rp.phase) * 0.14;
    if (rp.tailPivot) {
      rp.tailPivot.rotation.z = Math.sin(elapsed * 5.2 + rp.phase) * 0.28;
      rp.tailPivot.rotation.x = Math.cos(elapsed * 3.4 + rp.phase) * 0.12;
    }
  }
  if (ud.wanderingChicken && mesh.children.length > 0) {
    const wp = typeof ud.wanderPhase === 'number' ? ud.wanderPhase : 0;
    const chickenMesh = mesh.children[0];
    if (chickenMesh && (chickenMesh as THREE.Mesh).isMesh) {
      chickenMesh.rotation.x = Math.max(0, Math.sin(elapsed * 3.6 + wp)) * 0.22;
    }
  }
  if (ud.wanderingDog && !ud.playModeControlled) {
    const wd = ud.wanderingDog as {
      headPivot: THREE.Group;
      tailPivot: THREE.Group;
      phase: number;
    };
    wd.tailPivot.rotation.z = Math.sin(elapsed * 7.5 + wd.phase) * 0.36;
    wd.headPivot.rotation.y = Math.sin(elapsed * 1.4 + wd.phase) * 0.22;
    wd.headPivot.rotation.z = Math.cos(elapsed * 1.9 + wd.phase) * 0.09;
  }
  if (ud.freePastureHorse && !ud.playModeControlled) {
    const fph = ud.freePastureHorse as {
      neckPivot: THREE.Group;
      headPivot: THREE.Group;
      tailPivot: THREE.Group;
      phase: number;
    };
    fph.neckPivot.rotation.x = 0.14 + Math.sin(elapsed * 0.85 + fph.phase) * 0.18;
    fph.headPivot.rotation.x = Math.sin(elapsed * 1.3 + fph.phase) * 0.09;
    fph.tailPivot.rotation.z = Math.sin(elapsed * 3.1 + fph.phase) * 0.22;
  }
}


export function buildRpgCustomPropOrBuildingMesh(entity: LevelEntity): THREE.Group | null {
  const lowerName = entity.name.toLowerCase();
  const lowerNotes = (entity.notes ?? '').toLowerCase();

  // Check if this prop is a Full-Sized Walk-In Building (Medieval, Modern, or Sci-Fi)
  const walkInSpec = getWalkInBuildingSpec(entity);
  if (walkInSpec) {
    return buildWalkInBuildingMesh(entity, walkInSpec);
  }

  const isRpg =
    lowerNotes.includes('rpg') ||
    isRopeBridgeEntity(entity) ||
    isStoneArchBridgeEntity(entity) ||
    lowerName.includes('cutaway') ||
    lowerName.includes('weathered stone') ||
    lowerName.includes('stone path') ||
    lowerName.includes('wandering chicken') ||
    lowerName.includes('chicken') ||
    lowerName.includes('village well') ||
    lowerName.includes('stone well') ||
    lowerName.includes('hollow magic tree') ||
    lowerName.includes('tropical') ||
    lowerName.includes('distressed') ||
    lowerName.includes('fence') ||
    lowerName.includes('hanging lamp') ||
    lowerName.includes('lamp post') ||
    lowerNotes.includes('hanginglamppost') ||
    lowerName.includes('horse') ||
    lowerNotes.includes('tetheredhorses') ||
    lowerNotes.includes('freepasturehorse') ||
    lowerName.includes('dog') ||
    lowerNotes.includes('villagedog') ||
    lowerName.includes('raking') ||
    lowerNotes.includes('rakingvillager') ||
    lowerName.includes('watermill') ||
    lowerName.includes('sawmill') ||
    lowerNotes.includes('watermill') ||
    lowerName.includes('windmill') ||
    lowerNotes.includes('windmill') ||
    lowerName.includes('market stall') ||
    lowerNotes.includes('marketstall') ||
    lowerName.includes('crossroads signpost') ||
    lowerNotes.includes('crossroadssignpost') ||
    lowerName.includes('cow') ||
    lowerName.includes('pig');

  if (!isRpg) return null;

  const root = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#6E737B', roughness: 0.9 });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: '#4B5058', roughness: 0.92 });
  const mossMat = new THREE.MeshStandardMaterial({ color: '#3F6E38', roughness: 0.88 });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#5A3A22', roughness: 0.85 });
  const weatheredWoodMat = new THREE.MeshStandardMaterial({ color: '#7D583A', roughness: 0.88 });
  const plasterMat = new THREE.MeshStandardMaterial({ color: entity.styleTint ?? '#DFD3BE', roughness: 0.82 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#6E3224', roughness: 0.82 });
  const warmGlowMat = new THREE.MeshStandardMaterial({
    color: '#FFB74D',
    emissive: '#FF8F00',
    emissiveIntensity: 1.45,
    roughness: 0.25,
  });

  // 1. Cutaway Isometric Interior Diorama
  if (
    lowerNotes.includes('interior') ||
    lowerName.includes('cutaway') ||
    lowerName.includes('interior')
  ) {
    const isCave = lowerNotes.includes('cave') || lowerName.includes('cave');
    const wallMat = isCave ? darkStoneMat : plasterMat;
    const floorMat = isCave
      ? new THREE.MeshStandardMaterial({ color: '#3D4047', roughness: 0.92 })
      : weatheredWoodMat;

    const floor = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.18, 7.6), floorMat);
    floor.position.y = 0.09;
    floor.receiveShadow = true;
    root.add(floor);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.8, 0.28), wallMat);
    backWall.position.set(0, 1.48, -3.66);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.8, 7.6), wallMat);
    leftWall.position.set(-3.66, 1.48, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    root.add(backWall, leftWall);

    const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.85, 0.82), stoneMat);
    hearth.position.set(-1.1, 0.98, -3.15);
    hearth.castShadow = true;
    const fireEmbers = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), warmGlowMat);
    fireEmbers.position.set(-1.1, 0.42, -2.85);
    root.add(hearth, fireEmbers);

    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 1.15), timberMat);
    tableTop.position.set(0.85, 0.76, 0.45);
    tableTop.castShadow = true;
    root.add(tableTop);
    return root;
  }

  // 2. River-Spanning Wooden Slat & Rope Bridge (13.6m span along Z axis across the water gorge)
  if (isRopeBridgeEntity(entity)) {
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#A38655', roughness: 0.92 });
    const halfSpan = 6.8;
    const halfWidth = 1.82;

    // 4 heavy timber anchor bents on the north and south cliff banks + mid-span posts
    for (const pz of [-halfSpan + 0.3, -halfSpan * 0.48, 0, halfSpan * 0.48, halfSpan - 0.3]) {
      const u = Math.min(1, Math.abs(pz) / halfSpan);
      const camberY = (1 - u * u) * 0.28;
      for (const px of [-halfWidth, halfWidth]) {
        const isEndPost = Math.abs(pz) > halfSpan - 0.8;
        const postH = isEndPost ? 1.75 : 1.18;
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(isEndPost ? 0.15 : 0.09, isEndPost ? 0.18 : 0.11, postH, 8),
          timberMat
        );
        post.position.set(px, camberY + postH * 0.48, pz);
        post.rotation.z = px > 0 ? -0.04 : 0.04;
        post.castShadow = true;
        root.add(post);
      }
    }

    // Arched bottom deck cables & upper rope handrails running along both sides
    const segs = 14;
    for (const sideX of [-halfWidth, halfWidth]) {
      for (let i = 0; i < segs; i++) {
        const z0 = -halfSpan + (i / segs) * (halfSpan * 2);
        const z1 = -halfSpan + ((i + 1) / segs) * (halfSpan * 2);
        const zm = (z0 + z1) * 0.5;
        const u = Math.min(1, Math.abs(zm) / halfSpan);
        const camberY = (1 - u * u) * 0.28;
        const segLen = (halfSpan * 2) / segs + 0.06;

        const deckCable = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, segLen, 7), ropeMat);
        deckCable.rotation.x = Math.PI / 2;
        deckCable.position.set(sideX, camberY + 0.1, zm);

        const handrail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, segLen, 7), ropeMat);
        handrail.rotation.x = Math.PI / 2;
        handrail.position.set(sideX, camberY + 1.05, zm);
        root.add(deckCable, handrail);
      }
    }

    // 26 Weathered Wooden Slats across the 13.6m bridge span (with broken/splintered slats for realism)
    const slatCount = 26;
    for (let i = 0; i < slatCount; i++) {
      const sz = -halfSpan + 0.35 + (i / (slatCount - 1)) * (halfSpan * 2 - 0.7);
      const u = Math.min(1, Math.abs(sz) / halfSpan);
      const deckY = (1 - u * u) * 0.28 + 0.14;
      const mat = i % 2 === 0 ? weatheredWoodMat : timberMat;

      if (i === 9 || i === 17) {
        // Broken / splintered wooden slat with a gap in the middle showing the rushing water below
        const leftPiece = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.1, 0.42), mat);
        leftPiece.position.set(-1.02, deckY - 0.01, sz);
        leftPiece.rotation.set(0.05, 0.08, -0.07);
        leftPiece.castShadow = true;
        const rightPiece = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 0.4), mat);
        rightPiece.position.set(1.06, deckY - 0.02, sz);
        rightPiece.rotation.set(-0.06, -0.09, 0.08);
        rightPiece.castShadow = true;
        root.add(leftPiece, rightPiece);
      } else {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.15, 0.11, 0.44), mat);
        slat.position.set(0, deckY, sz);
        slat.rotation.set((i % 3 - 1) * 0.018, (i % 2 === 0 ? 1 : -1) * 0.022, (i % 5 - 2) * 0.01);
        slat.castShadow = true;
        slat.receiveShadow = true;
        root.add(slat);
      }
    }
    return root;
  }

  // 3. Village Hanging Lamp on Curved Timber & Iron Post
  if (
    lowerName.includes('hanging lamp') ||
    lowerName.includes('lamp post') ||
    lowerName.includes('streetlamp') ||
    lowerNotes.includes('hanginglamppost')
  ) {
    const ironMat = new THREE.MeshStandardMaterial({ color: '#27272A', roughness: 0.4, metalness: 0.78 });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.38, 8), stoneMat);
    plinth.position.y = 0.19;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.1, 8), timberMat);
    post.position.y = 1.72;
    post.castShadow = true;
    const crossArm = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.11, 0.11), timberMat);
    crossArm.position.set(0.42, 3.12, 0);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.09, 0.09), timberMat);
    brace.position.set(0.26, 2.86, 0);
    brace.rotation.z = Math.PI / 4;

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), ironMat);
    chain.position.set(0.84, 2.92, 0);
    const lanternCage = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.36, 6), warmGlowMat);
    lanternCage.position.set(0.84, 2.62, 0);
    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 6), ironMat);
    lanternCap.position.set(0.84, 2.86, 0);

    const lightPool = createSoftVolumetricLightPoolMesh(0.22, 1.55, 2.55, false);
    lightPool.position.set(0.84, 1.32, 0);
    const lanternHalo = createStylizedLanternHaloMesh(0.56, false);
    lanternHalo.position.set(0.84, 2.62, 0);

    root.add(plinth, post, crossArm, brace, chain, lanternCage, lanternCap, lanternHalo, lightPool);
    return root;
  }

  // 3b. Free-Roaming River-Pasture Horse (Organic SDF Marching Cubes SkinnedMesh + Articulated Legs & Flowing Mane)
  if (
    lowerNotes.includes('freepasturehorse') ||
    lowerNotes.includes('pasturehorse') ||
    lowerName.includes('free pasture horse')
  ) {
    const tint = entity.styleTint?.trim();
    const isDark = tint && tint.toLowerCase().includes('1f');
    const isLight = tint && tint.toLowerCase().includes('b8');
    const coatHex = tint || '#7A3E1D';
    const maneHex = isDark ? '#F3E5AB' : isLight ? '#F8FAFC' : '#24140B';
    const seedPhase = ((entity.id?.charCodeAt(0) ?? 7) % 13) * 0.51;
    return populateOrganicSdfHorse(root, {
      coatHex,
      maneHex,
      hasBlaze: true,
      hasSock: true,
      phase: seedPhase,
      showEquipment: false,
      mode: 'pasture',
    }).root;
  }

  // 3c. Roaming Friendly Village Dog (Organic SDF Marching Cubes SkinnedMesh + Wagging Tail, Collar & Expressive Face)
  if (
    lowerNotes.includes('villagedog') ||
    lowerName.includes('dog') ||
    lowerName.includes('pugglewuggle') ||
    lowerName.includes('pomeranian')
  ) {
    const tintLow = (entity.styleTint ?? '').toLowerCase();
    const isPomeranian =
      lowerNotes.includes('pomeranian') ||
      lowerName.includes('pugglewuggle') ||
      lowerName.includes('pomeranian');
    const isCollie = !isPomeranian && (tintLow.includes('1f2937') || lowerName.includes('collie') || lowerName.includes('pip'));
    const isTerrier = !isPomeranian && (tintLow.includes('9a6338') || lowerName.includes('terrier') || lowerName.includes('scruffy'));
    const coatHex = isPomeranian
      ? entity.styleTint || '#DC8B38'
      : isCollie
      ? '#1F2937'
      : isTerrier
      ? '#9A6338'
      : entity.styleTint || '#D99B4E';
    const patchHex = isPomeranian
      ? '#FFF3DC'
      : isCollie
      ? '#F8FAFC'
      : isTerrier
      ? '#E2B478'
      : '#F6E3BA';
    const collarHex = isPomeranian
      ? '#F59E0B'
      : isCollie
      ? '#3B82F6'
      : isTerrier
      ? '#10B981'
      : '#EF4444';
    const breed: SdfDogBreed = isPomeranian
      ? 'pomeranian'
      : isCollie
      ? 'collie'
      : isTerrier
      ? 'terrier'
      : 'golden';
    const seedPhase = ((entity.id?.charCodeAt(0) ?? 5) % 11) * 0.62;
    return populateOrganicSdfVillageDog(root, {
      coatHex,
      patchHex,
      collarHex,
      breed,
      phase: seedPhase,
    });
  }

  // 4. Tethered Saddle Horses at Hitching Post & Water Trough (Outside Tavern)
  if (lowerName.includes('horse') || lowerNotes.includes('tetheredhorses')) {
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#A38655', roughness: 0.9 });
    // Hitching rail & water trough
    for (const px of [-1.35, 1.35]) {
      const hPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 1.15, 7), timberMat);
      hPost.position.set(px, 0.57, -0.78);
      hPost.castShadow = true;
      root.add(hPost);
    }
    const hRail = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.9, 7), weatheredWoodMat);
    hRail.rotation.z = Math.PI / 2;
    hRail.position.set(0, 1.02, -0.78);
    const trough = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.42, 0.54), timberMat);
    trough.position.set(0, 0.21, -1.18);
    const troughWater = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.06, 0.42),
      new THREE.MeshStandardMaterial({ color: '#0284C7', roughness: 0.18 })
    );
    troughWater.position.set(0, 0.39, -1.18);
    root.add(hRail, trough, troughWater);

    // Build two organic SDF horses (Bay & Chestnut) facing -Z toward the hitching rail
    const horseAnims: { headPivot: THREE.Group; tailPivot: THREE.Group; phase: number }[] = [];
    const horseSpecs = [
      { x: -0.78, coat: '#6B3410', mane: '#1F1209', saddle: '#3F2312', phase: 0, hasBlaze: true, hasSock: false },
      { x: 0.78, coat: '#9A5B2C', mane: '#F3E5AB', saddle: '#4A2511', phase: 1.9, hasBlaze: true, hasSock: true },
    ];
    for (const hs of horseSpecs) {
      const hGroup = new THREE.Group();
      hGroup.position.set(hs.x, 0, 0.15);
      hGroup.rotation.y = Math.PI; // SDF horse rig faces +Z; flip so tethered horse faces -Z rail
      const tetheredData = populateOrganicSdfHorse(hGroup, {
        coatHex: hs.coat,
        maneHex: hs.mane,
        saddleHex: hs.saddle,
        hasBlaze: hs.hasBlaze,
        hasSock: hs.hasSock,
        phase: hs.phase,
        showEquipment: true,
        mode: 'tethered',
      });

      // Rope lead tying horse muzzle toward hitching rail
      const ropeLead = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6), ropeMat);
      ropeLead.position.set(hs.x, 1.24, -0.68);
      ropeLead.rotation.x = 0.75;
      root.add(hGroup, ropeLead);

      horseAnims.push({
        headPivot: tetheredData.headPivot,
        tailPivot: tetheredData.tailPivot,
        phase: hs.phase,
      });
    }
    root.userData.tetheredHorses = horseAnims;
    return root;
  }

  // 5. Villager Raking Their Yard (with animated wooden rake & leaf pile)
  if (lowerName.includes('raking') || lowerNotes.includes('rakingvillager')) {
    const villager = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_raker',
      tunicColor: '#3F6212',
      hairColor: '#713F12',
      apronColor: '#D6D3D1',
      hatColor: '#D97706',
    });
    root.add(villager.root);

    // Long wooden yard rake held across hands
    const rakePivot = new THREE.Group();
    rakePivot.position.set(0.12, 1.05, 0.22);
    const rakeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.48, 7), weatheredWoodMat);
    rakeHandle.position.set(0, -0.35, 0.25);
    rakeHandle.rotation.x = 0.45;
    const rakeBar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.06), timberMat);
    rakeBar.position.set(0, -0.96, 0.56);
    rakePivot.add(rakeHandle, rakeBar);
    for (let t = -3; t <= 3; t++) {
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.008, 0.14, 5), timberMat);
      tine.position.set(t * 0.085, -1.02, 0.56);
      rakePivot.add(tine);
    }
    if (!villager.customInst) {
      villager.armL.rotation.x = -0.75;
      villager.armR.rotation.x = -0.85;
    }
    root.add(rakePivot);

    // Small pile of raked golden-autumn leaves in front of villager
    const leafColors = ['#D97706', '#B45309', '#65A30D', '#CA8A04'];
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.15 + (i % 3) * 0.04, 0),
        new THREE.MeshStandardMaterial({ color: leafColors[i % leafColors.length], roughness: 0.9 })
      );
      leaf.scale.set(1.3, 0.35, 1.2);
      leaf.position.set(-0.25 + (i % 3) * 0.24, 0.05, 0.72 + Math.floor(i / 3) * 0.18);
      root.add(leaf);
    }

    root.userData.rakingVillager = {
      torso: villager.torso,
      armL: villager.armL,
      armR: villager.armR,
      rakePivot,
      customInst: villager.customInst,
    };
    return root;
  }

  // 6. Weathered Broken Organic Stone Path
  if (lowerName.includes('weathered stone') || lowerNotes.includes('weatheredstone') || lowerName.includes('stone path')) {
    const offsets = [
      { x: -0.78, z: -0.15, r: 0.44, sides: 6, rot: 0.2, y: 0.05 },
      { x: -0.22, z: 0.18, r: 0.52, sides: 7, rot: 0.85, y: 0.06 },
      { x: 0.36, z: -0.12, r: 0.48, sides: 6, rot: 1.4, y: 0.055 },
      { x: 0.88, z: 0.14, r: 0.42, sides: 5, rot: 2.1, y: 0.045 },
      { x: -0.52, z: 0.42, r: 0.24, sides: 5, rot: 0.5, y: 0.04 },
      { x: 0.12, z: -0.44, r: 0.28, sides: 6, rot: 1.8, y: 0.04 },
    ];
    for (let i = 0; i < offsets.length; i++) {
      const o = offsets[i];
      const slab = new THREE.Mesh(
        new THREE.CylinderGeometry(o.r * 0.92, o.r, 0.09, o.sides),
        i % 2 === 0 ? stoneMat : darkStoneMat
      );
      slab.position.set(o.x, o.y, o.z);
      slab.rotation.set((i % 3 - 1) * 0.03, o.rot, ((i + 1) % 3 - 1) * 0.03);
      slab.receiveShadow = true;
      slab.castShadow = true;
      root.add(slab);
    }
    for (const [mx, mz] of [
      [-0.48, 0.02],
      [0.08, 0.05],
      [0.62, -0.02],
    ]) {
      const moss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), mossMat);
      moss.scale.set(1.4, 0.35, 1.2);
      moss.position.set(mx, 0.04, mz);
      root.add(moss);
    }
    return root;
  }

  // 7. Distressed Organic Split-Rail Wood Fence (Non-Cube Crooked Timber Logs)
  if (lowerName.includes('fence') || lowerNotes.includes('fence')) {
    for (const px of [-1.05, 0, 1.05]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.098, 1.02, 6), timberMat);
      post.position.set(px, 0.48, (px === 0 ? 1 : -1) * 0.04);
      post.rotation.set((px % 2) * 0.08, px * 0.22, (px === 0 ? -1 : 1) * 0.08);
      post.castShadow = true;
      root.add(post);
    }
    for (const [ry, tiltZ, tiltY] of [
      [0.34, 0.05, 0.04],
      [0.72, -0.06, -0.05],
    ]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 2.35, 6), weatheredWoodMat);
      rail.rotation.set(tiltY, 0, Math.PI / 2 + tiltZ);
      rail.position.set(0, ry, 0.04);
      rail.castShadow = true;
      root.add(rail);
    }
    return root;
  }

  // 8. Village Stone Well with Timber Roof & Hanging Bucket
  if (lowerName.includes('well') || lowerNotes.includes('well')) {
    const wellWall = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.62, 12), stoneMat);
    wellWall.position.y = 0.31;
    wellWall.castShadow = true;
    const waterDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 12),
      new THREE.MeshStandardMaterial({ color: '#0284C7', roughness: 0.15, metalness: 0.2 })
    );
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.y = 0.56;
    root.add(wellWall, waterDisc);

    for (const sx of [-0.54, 0.54]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.35, 7), timberMat);
      post.position.set(sx, 0.95, 0);
      post.castShadow = true;
      root.add(post);
    }
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 8), weatheredWoodMat);
    spindle.rotation.z = Math.PI / 2;
    spindle.position.y = 1.25;
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.22, 8), timberMat);
    bucket.position.set(0, 0.88, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.62, 4), roofMat);
    roof.position.y = 1.82;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    root.add(spindle, bucket, roof);
    return root;
  }

  // 9. Wandering Village Chicken (organic SDF Marching-Cubes creature with pecking & wandering animation)
  if (lowerName.includes('chicken') || lowerNotes.includes('chicken')) {
    return populateOrganicSdfChicken(root, entity);
  }

  // 10. Hollow Magic Forest Tree with Inner Arcane Glow
  if (lowerName.includes('hollow') || lowerNotes.includes('hollowmagictree')) {
    const barkMat = new THREE.MeshStandardMaterial({ color: '#3E2A1D', roughness: 0.94 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1E4620', roughness: 0.86 });
    const trunk = new THREE.Mesh(
      createOrganicTrunkGeometry({
        rTop: 0.38,
        rBottom: 0.68,
        height: 4.95,
        yOffset: 0,
        radialSegs: 12,
        heightSegs: 7,
        rootFlare: 0.38,
        curveX: 0.12,
      }),
      barkMat
    );
    trunk.castShadow = true;
    const cavity = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.85, 8),
      new THREE.MeshBasicMaterial({ color: '#090D16' })
    );
    cavity.position.set(0, 0.68, 0.32);
    const magicCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 1),
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#0284C7',
        emissiveIntensity: 1.6,
        roughness: 0.15,
      })
    );
    magicCore.position.set(0, 0.75, 0.44);
    magicCore.userData.floatSpin = true;

    const canopy1 = new THREE.Mesh(createSculptedCanopyLobeGeometry(1.45, 1.85, 1.35, 1.05, 4.1, 14, 10, 2.2, 1.6), leafMat);
    canopy1.position.set(0, 4.95, 0);
    canopy1.castShadow = true;
    const canopy2 = new THREE.Mesh(createSculptedCanopyLobeGeometry(1.15, 1.45, 1.15, 0.95, 7.3, 12, 9, 2.1, 1.5), leafMat);
    canopy2.position.set(0.55, 4.55, -0.35);
    canopy2.castShadow = true;
    root.add(trunk, cavity, magicCore, canopy1, canopy2);
    return root;
  }

  // 11. Tropical Jungle Vine Tree (Banyan / Palm with hanging liana vines)
  if (lowerName.includes('tropical') || lowerNotes.includes('tropicaltree')) {
    const barkMat = new THREE.MeshStandardMaterial({ color: '#5C432C', roughness: 0.9 });
    const jungleLeafMat = new THREE.MeshStandardMaterial({ color: '#2D7A32', roughness: 0.78 });
    const vineMat = new THREE.MeshStandardMaterial({ color: '#4D7C0F', roughness: 0.88 });

    const trunk = new THREE.Mesh(
      createOrganicTrunkGeometry({
        rTop: 0.22,
        rBottom: 0.56,
        height: 5.25,
        yOffset: 0,
        radialSegs: 12,
        heightSegs: 8,
        rootFlare: 0.46,
        curveX: 0.18,
        curveZ: -0.12,
      }),
      barkMat
    );
    trunk.castShadow = true;
    root.add(trunk);

    const domes = [
      { x: 0, y: 5.25, z: 0, r: 1.55 },
      { x: 0.85, y: 4.95, z: 0.42, r: 1.15 },
      { x: -0.78, y: 4.88, z: -0.38, r: 1.18 },
    ];
    for (const d of domes) {
      const lobe = new THREE.Mesh(
        createSculptedCanopyLobeGeometry(d.r, d.r * 1.32, d.r * 0.72, 1.1, d.x * 5 + 2.1, 14, 10, 2.3, 1.6),
        jungleLeafMat
      );
      lobe.position.set(d.x, d.y, d.z);
      lobe.castShadow = true;
      root.add(lobe);
    }

    for (const [vx, vz, vh] of [
      [0.68, 0.35, 1.45],
      [-0.62, -0.28, 1.35],
      [0.25, -0.64, 1.55],
      [-0.38, 0.58, 1.25],
    ]) {
      const vine = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, vh, 6), vineMat);
      vine.position.set(vx, 4.85 - vh * 0.5, vz);
      vine.rotation.z = vx * 0.08;
      root.add(vine);
    }
    return root;
  }

  // 12. Exotic Giant Jungle Plant / Monstera & Fern Cluster
  if (lowerName.includes('exotic') || lowerName.includes('fern') || lowerName.includes('monstera') || lowerNotes.includes('exoticplant')) {
    const frondMat = new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.72 });
    const bloomMat = new THREE.MeshStandardMaterial({
      color: '#F43F5E',
      emissive: '#E11D48',
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const frondCount = 9;
    for (let i = 0; i < frondCount; i++) {
      const ang = (i / frondCount) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.98, 5), frondMat);
      frond.scale.set(1.2, 1, 0.25);
      frond.position.set(Math.cos(ang) * 0.38, 0.38, Math.sin(ang) * 0.38);
      frond.rotation.y = -ang + Math.PI / 2;
      frond.rotation.z = -0.68;
      frond.castShadow = true;
      root.add(frond);
    }
    const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), bloomMat);
    bloom.position.y = 0.48;
    root.add(bloom);
    return root;
  }

  // 13. Vine-Wrapped Stone Ruin Pillar
  if (lowerName.includes('pillar') || lowerNotes.includes('stonepillar')) {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.26, 7), darkStoneMat);
    plinth.position.y = 0.13;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.75, 8), stoneMat);
    shaft.position.y = 1.08;
    shaft.rotation.z = 0.04;
    shaft.castShadow = true;
    const vineWrap = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 6, 14), mossMat);
    vineWrap.position.y = 0.95;
    vineWrap.rotation.x = Math.PI / 2 + 0.35;
    const vineWrap2 = vineWrap.clone();
    vineWrap2.position.y = 1.45;
    vineWrap2.rotation.x = Math.PI / 2 - 0.3;
    root.add(plinth, shaft, vineWrap, vineWrap2);
    return root;
  }

  // 14. Chamfered Ashlar Stone Arch Bridge (15m Z-span flush with riverbanks)
  if (isStoneArchBridgeEntity(entity)) {
    const atlas = getTerrainTextureAtlas();
    const ashlarMat = new THREE.MeshStandardMaterial({
      color: '#9AA0A8',
      map: atlas.chamferedAshlarStone,
      roughness: 0.86,
      metalness: 0.05,
    });
    const halfSpan = 7.5;
    const halfWidth = 2.08;
    const segs = 16;

    // Arched stone voussoir deck segments sitting flush with terrain at both ends
    for (let i = 0; i < segs; i++) {
      const z0 = -halfSpan + (i / segs) * (halfSpan * 2);
      const z1 = -halfSpan + ((i + 1) / segs) * (halfSpan * 2);
      const zm = (z0 + z1) * 0.5;
      const u = Math.min(1, Math.abs(zm) / halfSpan);
      const camber = (1 - u * u) * 0.96;
      const deckY = 0.02 + camber;
      const segLen = (halfSpan * 2) / segs + 0.08;
      const tiltX = ((u * 1.92) / halfSpan) * (zm >= 0 ? 1 : -1);

      const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2, 0.34, segLen), ashlarMat);
      deckSlab.position.set(0, deckY - 0.17, zm);
      deckSlab.rotation.x = tiltX;
      deckSlab.castShadow = true;
      deckSlab.receiveShadow = true;
      root.add(deckSlab);

      // Chamfered stone parapets along left and right edges matching terrain colliders
      for (const sideX of [-halfWidth + 0.16, halfWidth - 0.16]) {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, segLen), ashlarMat);
        parapet.position.set(sideX, deckY + 0.34, zm);
        parapet.rotation.x = tiltX;
        parapet.castShadow = true;
        const coping = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, segLen + 0.02), darkStoneMat);
        coping.position.set(sideX, deckY + 0.72, zm);
        coping.rotation.x = tiltX;
        root.add(parapet, coping);
      }
    }

    // Gently sloped stone approach thresholds blending flush into dirt road approaches
    for (const endDir of [-1, 1]) {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.16, 0.28, 1.45), ashlarMat);
      ramp.position.set(0, -0.22, endDir * (halfSpan + 0.55));
      ramp.rotation.x = endDir * 0.22;
      ramp.castShadow = true;
      ramp.receiveShadow = true;
      root.add(ramp);
    }

    // Heavy Stone Riverbank Abutment Piers tucked completely below the approach deck into banks
    for (const endZ of [-halfSpan + 0.95, halfSpan - 0.95]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.36, 3.0, 2.0), darkStoneMat);
      pier.position.set(0, -1.54, endZ);
      pier.castShadow = true;
      pier.receiveShadow = true;
      root.add(pier);
    }

    // 4 Carved Stone Entry Bollards with Warm Iron Lanterns flanking the open walkways
    const ironMat = new THREE.MeshStandardMaterial({ color: '#27272A', roughness: 0.38, metalness: 0.78 });
    for (const endZ of [-halfSpan + 0.4, halfSpan - 0.4]) {
      for (const sideX of [-halfWidth + 0.04, halfWidth - 0.04]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.32, 6), ashlarMat);
        bollard.position.set(sideX, 0.62, endZ);
        bollard.castShadow = true;
        const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.26, 6), warmGlowMat);
        lantern.position.set(sideX, 1.38, endZ);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.14, 6), ironMat);
        cap.position.set(sideX, 1.56, endZ);
        root.add(bollard, lantern, cap);
      }
    }
    return root;
  }

  // 15. River Watermill & Timber Sawmill with Rotating Overshot Waterwheel
  if (lowerName.includes('watermill') || lowerName.includes('sawmill') || lowerNotes.includes('watermill')) {
    const millPlinth = new THREE.Mesh(new THREE.BoxGeometry(6.0, 1.8, 5.2), darkStoneMat);
    millPlinth.position.set(0, 0.45, 0);
    millPlinth.castShadow = true;
    millPlinth.receiveShadow = true;
    const millBody = new THREE.Mesh(new THREE.BoxGeometry(5.4, 3.2, 4.6), plasterMat);
    millBody.position.set(0, 2.75, 0);
    millBody.castShadow = true;
    const millRoof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.4, 4), roofMat);
    millRoof.rotation.y = Math.PI / 4;
    millRoof.scale.set(1.06, 1, 0.94);
    millRoof.position.set(0, 5.45, 0);
    millRoof.castShadow = true;
    root.add(millPlinth, millBody, millRoof);

    // Timber framing posts & open log-sawing shed awning
    for (const sx of [-2.65, 2.65]) {
      for (const sz of [-2.25, 2.25]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.3, 0.26), timberMat);
        beam.position.set(sx, 2.75, sz);
        root.add(beam);
      }
    }
    const logStackGroup = new THREE.Group();
    logStackGroup.position.set(3.4, 0.28, 0.8);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3 - row; col++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 2.4, 8), weatheredWoodMat);
        log.rotation.x = Math.PI / 2;
        log.position.set(col * 0.5 + row * 0.25, row * 0.42, 0);
        log.castShadow = true;
        logStackGroup.add(log);
      }
    }
    root.add(logStackGroup);

    // Spinning Wooden Waterwheel mounted on the river-facing (-X) wall
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(-3.1, 1.35, 0);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.25, 8), timberMat);
    axle.rotation.z = Math.PI / 2;
    wheelGroup.add(axle);
    const rimOuter = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.12, 7, 16), weatheredWoodMat);
    rimOuter.rotation.y = Math.PI / 2;
    rimOuter.position.x = -0.3;
    const rimInner = rimOuter.clone();
    rimInner.position.x = 0.25;
    wheelGroup.add(rimOuter, rimInner);
    for (let p = 0; p < 10; p++) {
      const ang = (p / 10) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.1, 0.12), timberMat);
      spoke.rotation.x = ang;
      wheelGroup.add(spoke);
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.42), weatheredWoodMat);
      paddle.position.set(-0.02, Math.cos(ang) * 1.55, Math.sin(ang) * 1.55);
      paddle.rotation.x = ang;
      paddle.castShadow = true;
      wheelGroup.add(paddle);
    }
    root.add(wheelGroup);
    root.userData.spinningWaterwheel = wheelGroup;
    return root;
  }

  // 16. Hilltop Timber Windmill Tower with Rotating Lattice Sails
  if (lowerName.includes('windmill') || lowerNotes.includes('windmill')) {
    const stoneBase = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.55, 2.1, 8), darkStoneMat);
    stoneBase.position.y = 1.05;
    stoneBase.castShadow = true;
    stoneBase.receiveShadow = true;
    const towerBody = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 2.22, 4.4, 8), plasterMat);
    towerBody.position.y = 4.25;
    towerBody.castShadow = true;
    const capCone = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.9, 8), roofMat);
    capCone.position.y = 7.35;
    capCone.castShadow = true;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.65, 0.22), timberMat);
    door.position.set(0, 0.85, 2.32);
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.16, 8), weatheredWoodMat);
    balcony.position.y = 2.18;
    root.add(stoneBase, towerBody, capCone, door, balcony);

    const rotor = new THREE.Group();
    rotor.position.set(0, 5.75, 1.95);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 8), timberMat);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);
    const sailMat = new THREE.MeshStandardMaterial({ color: '#F5EFE6', roughness: 0.85 });
    for (let b = 0; b < 4; b++) {
      const armPivot = new THREE.Group();
      armPivot.rotation.z = (b * Math.PI) / 2;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.1, 0.14), timberMat);
      spar.position.y = 2.05;
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.05, 0.05), sailMat);
      sail.position.set(0.48, 2.25, 0.04);
      sail.castShadow = true;
      armPivot.add(spar, sail);
      rotor.add(armPivot);
    }
    root.add(rotor);
    root.userData.spinningWindmillRotor = rotor;
    return root;
  }

  // 17. Medieval Market Stall with Striped Canopy & Goods Crates
  if (lowerName.includes('market stall') || lowerNotes.includes('marketstall')) {
    const canopyMat1 = new THREE.MeshStandardMaterial({ color: entity.styleTint ?? '#B91C1C', roughness: 0.78 });
    const canopyMat2 = new THREE.MeshStandardMaterial({ color: '#F5F0E1', roughness: 0.8 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.92, 1.05), weatheredWoodMat);
    counter.position.set(0, 0.46, 0);
    counter.castShadow = true;
    root.add(counter);
    for (const sx of [-1.12, 1.12]) {
      for (const sz of [-0.46, 0.46]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.25, 6), timberMat);
        post.position.set(sx, 1.12, sz);
        root.add(post);
      }
    }
    for (let stripe = 0; stripe < 5; stripe++) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.08, 1.68),
        stripe % 2 === 0 ? canopyMat1 : canopyMat2
      );
      strip.position.set(-1.04 + stripe * 0.52, 2.22, 0.14);
      strip.rotation.x = 0.22;
      strip.castShadow = true;
      root.add(strip);
    }
    const appleMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.5 });
    for (const [cx, cz] of [[-0.65, 0.12], [0.55, -0.05]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 0.52), timberMat);
      crate.position.set(cx, 1.05, cz);
      const goods = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), appleMat);
      goods.position.set(cx, 1.24, cz);
      root.add(crate, goods);
    }
    return root;
  }

  // 18. Forest Crossroads Carved Wooden Signpost
  if (lowerName.includes('crossroads signpost') || lowerNotes.includes('crossroadssignpost')) {
    const cairn = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), stoneMat);
    cairn.scale.set(1.25, 0.55, 1.15);
    cairn.position.y = 0.18;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 2.35, 7), timberMat);
    post.position.y = 1.18;
    post.castShadow = true;
    root.add(cairn, post);
    const armSpecs = [
      { y: 2.02, rotY: 0.08, tiltZ: 0.04 }, // North: Village & Stone Bridge
      { y: 1.68, rotY: -1.35, tiltZ: -0.05 }, // West: Cursed Caves
      { y: 1.36, rotY: 1.22, tiltZ: 0.03 }, // East: Windmill Hill
    ];
    for (const arm of armSpecs) {
      const boardGroup = new THREE.Group();
      boardGroup.position.set(0, arm.y, 0);
      boardGroup.rotation.set(0, arm.rotY, arm.tiltZ);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.26, 0.08), weatheredWoodMat);
      plank.position.x = 0.48;
      plank.castShadow = true;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.24, 4), weatheredWoodMat);
      tip.rotation.z = -Math.PI / 2;
      tip.position.x = 1.12;
      boardGroup.add(plank, tip);
      root.add(boardGroup);
    }
    return root;
  }

  // 19. Pasture Dairy Cow (organic SDF Marching-Cubes creature with grazing head & tail animation)
  if (lowerName.includes('cow') || lowerNotes.includes('pasturecow')) {
    return populateOrganicSdfPastureCow(root, entity);
  }

  // 20. Pasture Farm Pig (organic SDF Marching-Cubes creature with snout-rooting & tail-wiggle animation)
  if (lowerName.includes('pig') || lowerNotes.includes('pasturepig')) {
    return populateOrganicSdfPasturePig(root, entity);
  }

  return null;
}

const sdfAnimalOrbCache = new Map<string, THREE.BufferGeometry>();
function getOrBuildSdfAnimalOrbGeo(radius: number, res = 10): THREE.BufferGeometry {
  const key = `${radius.toFixed(4)}_${res}`;
  const cached = sdfAnimalOrbCache.get(key);
  if (cached) return cached;
  const r = Math.max(0.004, radius);
  const evalFn = new SdfFieldEvaluator(
    [
      {
        kind: 'ellipsoid',
        a: [0, 0, 0],
        b: [r, r, r],
        startRadius: r,
        midRadius: r,
        endRadius: r,
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    r * 0.1
  );
  const geo = polygonizeSdfToGeometry(evalFn, 0, res, false).geometry;
  sdfAnimalOrbCache.set(key, geo);
  return geo;
}

const sdfHorseGearGeoCache = new Map<string, THREE.BufferGeometry>();
function getOrBuildSdfHorseGearGeo(
  key: string,
  prims: SdfPrimitive[],
  _halfExtents: [number, number, number],
  k = 0.025,
  res = 16
): THREE.BufferGeometry {
  const cached = sdfHorseGearGeoCache.get(key);
  if (cached) return cached;
  const evalFn = new SdfFieldEvaluator(prims, k);
  const geo = polygonizeSdfToGeometry(evalFn, 0, res, false).geometry;
  sdfHorseGearGeoCache.set(key, geo);
  return geo;
}

type SdfPigVariant = 'rosy' | 'saddleback' | 'peaches';
const sdfPigGeometryCache = new Map<SdfPigVariant, THREE.BufferGeometry>();
let sharedSdfPigClayMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfPigEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfPigSpecMat: THREE.MeshBasicMaterial | null = null;

function getOrBuildOrganicSdfPigGeometry(variant: SdfPigVariant): THREE.BufferGeometry {
  const cached = sdfPigGeometryCache.get(variant);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const basePink = hexToRgb(
    variant === 'peaches' ? '#FBB6CE' : variant === 'saddleback' ? '#F9A8D4' : '#F8A4CE'
  );
  const bellyPink = hexToRgb('#FDE2EE');
  const cheekPink = hexToRgb('#F9A8D4');
  const blushPink = hexToRgb('#F472B6');
  const snoutPink = hexToRgb('#F687B3');
  const snoutDiscPink = hexToRgb('#EC4899');
  const nostrilDark = hexToRgb('#831843');
  const earPink = hexToRgb('#F472B6');
  const hoofDark = hexToRgb('#4A2C2A');
  const spotBrown = hexToRgb('#5C3A28');

  // Bone indices: 0 = bodyBone, 1 = headBone (headPivot), 2 = tailBone (tailPivot)
  const prims: SdfPrimitive[] = [
    // 1. Plump rounded barrel torso, chubby rump & warm rosy belly
    {
      kind: 'capsule',
      a: [0, 0.37, -0.22],
      b: [0, 0.38, 0.21],
      oval: [1.08, 1.0],
      startRadius: 0.245,
      midRadius: 0.295,
      endRadius: 0.25,
      curvature: 0.08,
      blendScale: 1.0,
      color: basePink,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.18,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.39, -0.26],
      b: [0.235, 0.235, 0.215],
      startRadius: 0.23,
      midRadius: 0.23,
      endRadius: 0.23,
      curvature: 0,
      blendScale: 0.9,
      color: basePink,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.285, -0.01],
      b: [0.225, 0.165, 0.27],
      startRadius: 0.2,
      midRadius: 0.2,
      endRadius: 0.2,
      curvature: 0,
      blendScale: 0.85,
      color: bellyPink,
      boneA: 0,
    },

    // 2. Smooth-blended neck bridge, round forehead & chubby jowl cheeks
    {
      kind: 'capsule',
      a: [0, 0.39, 0.16],
      b: [0, 0.425, 0.34],
      startRadius: 0.225,
      midRadius: 0.21,
      endRadius: 0.205,
      curvature: 0.02,
      blendScale: 0.95,
      color: basePink,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.88,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.455, 0.375],
      b: [0.195, 0.195, 0.215],
      startRadius: 0.2,
      midRadius: 0.2,
      endRadius: 0.2,
      curvature: 0,
      blendScale: 0.85,
      color: basePink,
      boneA: 1,
    },
  ];

  // Symmetrical chubby cheeks, blush spots, eye sockets, floppy ears & nostrils
  for (const side of [-1, 1] as const) {
    // Chubby jowl cheek
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.112, 0.385, 0.405],
      b: [0.115, 0.11, 0.125],
      startRadius: 0.11,
      midRadius: 0.11,
      endRadius: 0.11,
      curvature: 0,
      blendScale: 0.78,
      color: cheekPink,
      boneA: 1,
    });
    // Rosy cheek blush marking
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.135, 0.405, 0.455],
      b: [0.062, 0.052, 0.062],
      startRadius: 0.06,
      midRadius: 0.06,
      endRadius: 0.06,
      curvature: 0,
      color: blushPink,
      boneA: 1,
      colorOnly: true,
    });
    // Forward-cupped floppy leaf ear seamlessly fused into crown
    prims.push({
      kind: 'capsule',
      a: [side * 0.128, 0.565, 0.355],
      b: [side * 0.215, 0.515, 0.48],
      oval: [1.36, 0.54],
      startRadius: 0.052,
      midRadius: 0.066,
      endRadius: 0.034,
      curvature: 0.2,
      blendScale: 0.34,
      color: earPink,
      boneA: 1,
    });
    // Inner ear pink concavity paint
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.175, 0.51, 0.435],
      b: [0.045, 0.032, 0.045],
      startRadius: 0.04,
      midRadius: 0.04,
      endRadius: 0.04,
      curvature: 0,
      color: snoutDiscPink,
      boneA: 1,
      colorOnly: true,
    });
    // Subtle organic eye socket dimple
    prims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.106, 0.47, 0.515],
      b: [0.028, 0.028, 0.022],
      startRadius: 0.026,
      midRadius: 0.026,
      endRadius: 0.026,
      curvature: 0,
      blendScale: 0.16,
      color: cheekPink,
      boneA: 1,
    });
  }

  // 3. Upturned organic snout bridge + flat flared snout disc + lower chin smile + carved nostrils
  prims.push(
    {
      kind: 'capsule',
      a: [0, 0.405, 0.445],
      b: [0, 0.398, 0.57],
      oval: [1.14, 0.94],
      startRadius: 0.132,
      midRadius: 0.11,
      endRadius: 0.106,
      curvature: 0.06,
      blendScale: 0.62,
      color: snoutPink,
      boneA: 1,
    },
    {
      kind: 'roundedBox',
      a: [0, 0.402, 0.596],
      b: [0.102, 0.08, 0.035],
      roundness: 0.032,
      startRadius: 0.08,
      midRadius: 0.08,
      endRadius: 0.08,
      curvature: 0,
      blendScale: 0.35,
      color: snoutDiscPink,
      boneA: 1,
    },
    {
      kind: 'capsule',
      a: [-0.042, 0.335, 0.485],
      b: [0.042, 0.335, 0.485],
      startRadius: 0.044,
      midRadius: 0.05,
      endRadius: 0.044,
      curvature: -0.08,
      blendScale: 0.42,
      color: snoutPink,
      boneA: 1,
    }
  );

  for (const side of [-1, 1] as const) {
    prims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.036, 0.404, 0.626],
      b: [0.022, 0.029, 0.025],
      startRadius: 0.024,
      midRadius: 0.024,
      endRadius: 0.024,
      curvature: 0,
      blendScale: 0.14,
      color: nostrilDark,
      boneA: 1,
    });
  }

  // 4. Four chubby tapered legs seamlessly blended into shoulders/hips + dark cloven hooves
  const legCoords: [number, number][] = [
    [-0.142, -0.215],
    [0.142, -0.215],
    [-0.138, 0.195],
    [0.138, 0.195],
  ];
  for (const [lx, lz] of legCoords) {
    prims.push(
      {
        kind: 'capsule',
        a: [lx, 0.295, lz],
        b: [lx * 0.96, 0.095, lz],
        startRadius: 0.092,
        midRadius: 0.066,
        endRadius: 0.052,
        curvature: 0.03,
        blendScale: 0.52,
        color: basePink,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx * 0.96, 0.085, lz - 0.005],
        b: [lx * 0.96, 0.026, lz + 0.016],
        startRadius: 0.05,
        midRadius: 0.054,
        endRadius: 0.057,
        curvature: 0,
        blendScale: 0.22,
        color: hoofDark,
        boneA: 0,
      }
    );
  }

  // 5. Curled piggy tail (bound to tailBone = 2)
  prims.push(
    {
      kind: 'capsule',
      a: [0, 0.45, -0.36],
      b: [0.016, 0.535, -0.445],
      startRadius: 0.038,
      midRadius: 0.03,
      endRadius: 0.024,
      curvature: 0.24,
      blendScale: 0.28,
      color: earPink,
      boneA: 0,
      boneB: 2,
      boneLerp: 0.9,
    },
    {
      kind: 'capsule',
      a: [0.016, 0.535, -0.445],
      b: [-0.024, 0.505, -0.415],
      startRadius: 0.024,
      midRadius: 0.02,
      endRadius: 0.015,
      curvature: 0.3,
      blendScale: 0.18,
      color: earPink,
      boneA: 2,
    }
  );

  // 6. Optional cute heritage spotted saddleback patches
  if (variant === 'saddleback') {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [0.06, 0.52, -0.02],
        b: [0.19, 0.16, 0.18],
        startRadius: 0.17,
        midRadius: 0.17,
        endRadius: 0.17,
        curvature: 0,
        color: spotBrown,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [-0.09, 0.47, -0.23],
        b: [0.15, 0.15, 0.14],
        startRadius: 0.14,
        midRadius: 0.14,
        endRadius: 0.14,
        curvature: 0,
        color: spotBrown,
        boneA: 0,
        colorOnly: true,
      }
    );
  }

  const evaluator = new SdfFieldEvaluator(prims, 0.072);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 3, 44, false);
  sdfPigGeometryCache.set(variant, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfPasturePig(root: THREE.Group, entity: LevelEntity): THREE.Group {
  if (!sharedSdfPigClayMat) {
    sharedSdfPigClayMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.02,
    });
  }
  if (!sharedSdfPigEyeMat) {
    sharedSdfPigEyeMat = new THREE.MeshStandardMaterial({
      color: '#1F1216',
      roughness: 0.14,
      metalness: 0.08,
    });
  }
  if (!sharedSdfPigSpecMat) {
    sharedSdfPigSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }

  // Deterministic cute coat variety across pigs in the pasture
  const seedHash = Math.abs(
    Math.round(
      (entity.position?.x ?? 0) * 1370 +
        (entity.position?.y ?? 0) * 2930 +
        (entity.id?.charCodeAt(0) ?? 7)
    )
  );
  const variant: SdfPigVariant =
    seedHash % 3 === 0 ? 'saddleback' : seedHash % 3 === 1 ? 'peaches' : 'rosy';
  const pigGeo = getOrBuildOrganicSdfPigGeometry(variant);

  // 3-bone skeleton: bodyBone (0), headBone / headPivot (1), tailBone / tailPivot (2)
  const bodyBone = new THREE.Bone();
  bodyBone.name = 'PigBody';
  bodyBone.position.set(0, 0.37, 0);

  const headBone = new THREE.Bone();
  headBone.name = 'PigHead';
  headBone.position.set(0, 0.055, 0.30);

  const tailBone = new THREE.Bone();
  tailBone.name = 'PigTail';
  tailBone.position.set(0, 0.08, -0.36);

  bodyBone.add(headBone, tailBone);
  root.add(bodyBone);

  // Glossy dark-brown bead eyes + white specular catchlights parented to headBone so they move with head rooting
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(0.023, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.0085, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfPigEyeMat);
    // World socket is [side * 0.104, 0.468, 0.505]; headBone world rest pos is [0, 0.425, 0.30]
    eye.position.set(side * 0.104, 0.043, 0.205);
    eye.scale.set(0.92, 1.08, 0.88);
    const catchlight = new THREE.Mesh(specGeo, sharedSdfPigSpecMat);
    catchlight.position.set(side * 0.006, 0.008, 0.017);
    eye.add(catchlight);
    headBone.add(eye);
  }

  const skinnedMesh = new THREE.SkinnedMesh(pigGeo, sharedSdfPigClayMat);
  skinnedMesh.name = 'OrganicSdfPasturePig';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  root.add(skinnedMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([bodyBone, headBone, tailBone]);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);

  // Subtle organic size variation (some chubby adults, some smaller piglets)
  const sizeScale = seedHash % 5 === 0 ? 0.82 : 0.96 + (seedHash % 4) * 0.045;
  root.scale.multiplyScalar(sizeScale);

  root.userData.rootingPig = {
    headPivot: headBone,
    tailPivot: tailBone,
    phase: (seedHash % 17) * 0.37,
  };
  return root;
}

// ------------------------------------------------------------------------------------------------
// ORGANIC SDF PASTURE DAIRY COW (Marching Cubes with grazing head & tail rigging)
// ------------------------------------------------------------------------------------------------
type SdfCowVariant = 'holstein' | 'jersey' | 'highland';
const sdfCowGeometryCache = new Map<SdfCowVariant, THREE.BufferGeometry>();
let sharedSdfCowClayMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfCowEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfCowSpecMat: THREE.MeshBasicMaterial | null = null;

function getOrBuildOrganicSdfCowGeometry(variant: SdfCowVariant): THREE.BufferGeometry {
  const cached = sdfCowGeometryCache.get(variant);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const baseCol = hexToRgb(
    variant === 'jersey' ? '#C89A6A' : variant === 'highland' ? '#A2522A' : '#F9FAFB'
  );
  const bellyCol = hexToRgb(
    variant === 'jersey' ? '#DFCBA2' : variant === 'highland' ? '#C27546' : '#F3F4F6'
  );
  const muzzlePink = hexToRgb('#FCA5A5');
  const nosePink = hexToRgb('#F87171');
  const nostrilDark = hexToRgb('#450A0A');
  const udderPink = hexToRgb('#FDA4AF');
  const teatPink = hexToRgb('#F43F5E');
  const hornIvory = hexToRgb('#FEF3C7');
  const hornTip = hexToRgb('#78350F');
  const hoofDark = hexToRgb('#292524');
  const spotDark = hexToRgb(variant === 'jersey' ? '#78350F' : variant === 'highland' ? '#5A260F' : '#18181B');
  const earCol = hexToRgb(variant === 'jersey' ? '#8C4E22' : variant === 'highland' ? '#6E2D12' : '#18181B');

  // Bone indices: 0 = bodyBone, 1 = headBone (headPivot), 2 = tailBone (tailPivot)
  const prims: SdfPrimitive[] = [
    // 1. Plump barrel torso, muscular rump & gentle belly
    {
      kind: 'capsule',
      a: [0, 0.74, -0.38],
      b: [0, 0.76, 0.32],
      oval: [1.08, 1.02],
      startRadius: 0.35,
      midRadius: 0.40,
      endRadius: 0.36,
      curvature: 0.05,
      blendScale: 0.95,
      color: baseCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.78, -0.44],
      b: [0.33, 0.32, 0.28],
      startRadius: 0.31,
      midRadius: 0.31,
      endRadius: 0.31,
      curvature: 0,
      blendScale: 0.85,
      color: baseCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.58, -0.04],
      b: [0.31, 0.22, 0.36],
      startRadius: 0.26,
      midRadius: 0.26,
      endRadius: 0.26,
      curvature: 0,
      blendScale: 0.82,
      color: bellyCol,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.76, 0.18],
      b: [0, 0.84, 0.42],
      startRadius: 0.34,
      midRadius: 0.35,
      endRadius: 0.32,
      curvature: 0.04,
      blendScale: 0.9,
      color: baseCol,
      boneA: 0,
    },

    // 2. Soft rounded udder & teats
    {
      kind: 'ellipsoid',
      a: [0, 0.44, -0.26],
      b: [0.16, 0.12, 0.15],
      startRadius: 0.14,
      midRadius: 0.14,
      endRadius: 0.14,
      curvature: 0,
      blendScale: 0.45,
      color: udderPink,
      boneA: 0,
    },
  ];

  // 4 teats
  for (const tx of [-0.065, 0.065] as const) {
    for (const tz of [-0.30, -0.22] as const) {
      prims.push({
        kind: 'capsule',
        a: [tx, 0.38, tz],
        b: [tx, 0.33, tz],
        startRadius: 0.022,
        midRadius: 0.02,
        endRadius: 0.018,
        curvature: 0,
        blendScale: 0.2,
        color: teatPink,
        boneA: 0,
      });
    }
  }

  // 3. Four sturdy muscular legs seamlessly blended into shoulders & hips
  const cowLegs: [number, number, boolean][] = [
    [-0.24, -0.38, false],
    [0.24, -0.38, false],
    [-0.23, 0.32, true],
    [0.23, 0.32, true],
  ];
  for (const [lx, lz, isFront] of cowLegs) {
    prims.push(
      {
        kind: 'capsule',
        a: [lx, 0.68, lz],
        b: [lx * 0.94, 0.32, lz],
        startRadius: 0.16,
        midRadius: 0.12,
        endRadius: 0.092,
        curvature: 0.02,
        blendScale: 0.58,
        color: baseCol,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx * 0.94, 0.32, lz],
        b: [lx * 0.94, 0.07, isFront ? lz + 0.015 : lz - 0.01],
        startRadius: 0.088,
        midRadius: 0.078,
        endRadius: 0.076,
        curvature: 0,
        blendScale: 0.42,
        color: baseCol,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx * 0.94, 0.07, isFront ? lz + 0.015 : lz - 0.01],
        b: [lx * 0.94, 0.015, isFront ? lz + 0.035 : lz + 0.01],
        startRadius: 0.076,
        midRadius: 0.082,
        endRadius: 0.086,
        curvature: 0,
        blendScale: 0.26,
        color: hoofDark,
        boneA: 0,
      }
    );
  }

  // 4. Arched neck, bovine skull & wide friendly pink muzzle (bound to headBone = 1)
  prims.push(
    {
      kind: 'capsule',
      a: [0, 0.77, 0.30],
      b: [0, 0.92, 0.58],
      startRadius: 0.26,
      midRadius: 0.24,
      endRadius: 0.22,
      curvature: 0.03,
      blendScale: 0.92,
      color: baseCol,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.85,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.94, 0.68],
      b: [0.18, 0.19, 0.22],
      startRadius: 0.18,
      midRadius: 0.18,
      endRadius: 0.18,
      curvature: 0,
      blendScale: 0.85,
      color: baseCol,
      boneA: 1,
    },
    {
      kind: 'capsule',
      a: [0, 0.96, 0.62],
      b: [0, 0.91, 0.82],
      startRadius: 0.17,
      midRadius: 0.15,
      endRadius: 0.14,
      curvature: 0,
      blendScale: 0.75,
      color: baseCol,
      boneA: 1,
    },
    {
      kind: 'capsule',
      a: [0, 0.83, 0.82],
      b: [0, 0.82, 0.96],
      oval: [1.32, 0.94],
      startRadius: 0.15,
      midRadius: 0.14,
      endRadius: 0.13,
      curvature: 0,
      blendScale: 0.62,
      color: muzzlePink,
      boneA: 1,
    },
    {
      kind: 'roundedBox',
      a: [0, 0.815, 0.99],
      b: [0.13, 0.075, 0.038],
      roundness: 0.032,
      startRadius: 0.08,
      midRadius: 0.08,
      endRadius: 0.08,
      curvature: 0,
      blendScale: 0.32,
      color: nosePink,
      boneA: 1,
    }
  );

  // Symmetrical nostrils, organic eye sockets, gentle drooping ears & curved horns
  for (const side of [-1, 1] as const) {
    // Carved nostril dimple
    prims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.052, 0.815, 1.01],
      b: [0.024, 0.02, 0.02],
      startRadius: 0.022,
      midRadius: 0.022,
      endRadius: 0.022,
      curvature: 0,
      color: nostrilDark,
      boneA: 1,
    });
    // Organic eye socket dimple
    prims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.155, 0.975, 0.845],
      b: [0.034, 0.034, 0.026],
      startRadius: 0.03,
      midRadius: 0.03,
      endRadius: 0.03,
      curvature: 0,
      blendScale: 0.18,
      color: baseCol,
      boneA: 1,
    });
    // Drooping gentle ear
    prims.push({
      kind: 'capsule',
      a: [side * 0.17, 0.95, 0.65],
      b: [side * 0.30, 0.89, 0.63],
      oval: [1.32, 0.62],
      startRadius: 0.052,
      midRadius: 0.062,
      endRadius: 0.032,
      curvature: 0.18,
      blendScale: 0.36,
      color: earCol,
      boneA: 1,
    });
    // Curved ivory horn
    prims.push(
      {
        kind: 'capsule',
        a: [side * 0.14, 1.02, 0.65],
        b: [side * 0.24, 1.12, 0.68],
        startRadius: 0.044,
        midRadius: 0.034,
        endRadius: 0.016,
        curvature: 0.28,
        blendScale: 0.28,
        color: hornIvory,
        boneA: 1,
      },
      {
        kind: 'capsule',
        a: [side * 0.24, 1.12, 0.68],
        b: [side * 0.26, 1.14, 0.70],
        startRadius: 0.016,
        midRadius: 0.012,
        endRadius: 0.008,
        curvature: 0,
        blendScale: 0.15,
        color: hornTip,
        boneA: 1,
      }
    );
  }

  // 5. Slender swishing tail with fluffy tuft (bound to tailBone = 2)
  prims.push(
    {
      kind: 'capsule',
      a: [0, 0.88, -0.56],
      b: [0, 0.58, -0.66],
      startRadius: 0.036,
      midRadius: 0.028,
      endRadius: 0.022,
      curvature: 0.12,
      blendScale: 0.25,
      color: baseCol,
      boneA: 0,
      boneB: 2,
      boneLerp: 0.88,
    },
    {
      kind: 'capsule',
      a: [0, 0.58, -0.66],
      b: [0, 0.40, -0.68],
      startRadius: 0.022,
      midRadius: 0.02,
      endRadius: 0.018,
      curvature: 0,
      blendScale: 0.2,
      color: baseCol,
      boneA: 2,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.35, -0.68],
      b: [0.044, 0.075, 0.044],
      startRadius: 0.045,
      midRadius: 0.045,
      endRadius: 0.045,
      curvature: 0,
      blendScale: 0.35,
      color: spotDark,
      boneA: 2,
    }
  );

  // 6. Natural heritage coat patches (Holstein large organic spots)
  if (variant === 'holstein') {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [0.18, 0.78, -0.12],
        b: [0.24, 0.22, 0.26],
        startRadius: 0.22,
        midRadius: 0.22,
        endRadius: 0.22,
        curvature: 0,
        color: spotDark,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [-0.16, 0.82, -0.38],
        b: [0.22, 0.20, 0.22],
        startRadius: 0.2,
        midRadius: 0.2,
        endRadius: 0.2,
        curvature: 0,
        color: spotDark,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [-0.17, 0.82, 0.24],
        b: [0.21, 0.21, 0.24],
        startRadius: 0.2,
        midRadius: 0.2,
        endRadius: 0.2,
        curvature: 0,
        color: spotDark,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [0.08, 0.98, 0.66],
        b: [0.14, 0.12, 0.15],
        startRadius: 0.12,
        midRadius: 0.12,
        endRadius: 0.12,
        curvature: 0,
        color: spotDark,
        boneA: 1,
        colorOnly: true,
      }
    );
  }

  const evaluator = new SdfFieldEvaluator(prims, 0.082);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 3, 44, false);
  sdfCowGeometryCache.set(variant, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfPastureCow(root: THREE.Group, entity: LevelEntity): THREE.Group {
  if (!sharedSdfCowClayMat) {
    sharedSdfCowClayMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.02,
    });
  }
  if (!sharedSdfCowEyeMat) {
    sharedSdfCowEyeMat = new THREE.MeshStandardMaterial({
      color: '#1B1412',
      roughness: 0.12,
      metalness: 0.1,
    });
  }
  if (!sharedSdfCowSpecMat) {
    sharedSdfCowSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }

  const seedHash = Math.abs(
    Math.round(
      (entity.position?.x ?? 0) * 1490 +
        (entity.position?.y ?? 0) * 2870 +
        (entity.id?.charCodeAt(0) ?? 11)
    )
  );
  const variant: SdfCowVariant =
    seedHash % 3 === 0 ? 'holstein' : seedHash % 3 === 1 ? 'jersey' : 'highland';
  const cowGeo = getOrBuildOrganicSdfCowGeometry(variant);

  // 3-bone skeleton: bodyBone (0), headBone / headPivot (1), tailBone / tailPivot (2)
  const bodyBone = new THREE.Bone();
  bodyBone.name = 'CowBody';
  bodyBone.position.set(0, 0.75, 0);

  const headBone = new THREE.Bone();
  headBone.name = 'CowHead';
  headBone.position.set(0, 0.19, 0.66);

  const tailBone = new THREE.Bone();
  tailBone.name = 'CowTail';
  tailBone.position.set(0, 0.13, -0.56);

  bodyBone.add(headBone, tailBone);
  root.add(bodyBone);

  // Dark glossy bead eyes with white specular catchlights on headBone
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(0.028, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.009, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfCowEyeMat);
    eye.position.set(side * 0.155, 0.035, 0.185);
    eye.scale.set(0.9, 1.1, 0.9);
    const catchlight = new THREE.Mesh(specGeo, sharedSdfCowSpecMat);
    catchlight.position.set(side * 0.007, 0.009, 0.021);
    eye.add(catchlight);
    headBone.add(eye);
  }

  const skinnedMesh = new THREE.SkinnedMesh(cowGeo, sharedSdfCowClayMat);
  skinnedMesh.name = 'OrganicSdfPastureCow';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  root.add(skinnedMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([bodyBone, headBone, tailBone]);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);

  const sizeScale = seedHash % 6 === 0 ? 0.88 : 0.97 + (seedHash % 4) * 0.04;
  root.scale.multiplyScalar(sizeScale);

  root.userData.grazingCow = {
    headPivot: headBone,
    tailPivot: tailBone,
    phase: (seedHash % 19) * 0.33,
  };
  return root;
}

// ------------------------------------------------------------------------------------------------
// ORGANIC SDF WANDERING VILLAGE CHICKEN (Marching Cubes with cute plumage & beak)
// ------------------------------------------------------------------------------------------------
type SdfChickenVariant = 'white' | 'brown' | 'speckled';
const sdfChickenGeometryCache = new Map<SdfChickenVariant, THREE.BufferGeometry>();
let sharedSdfChickenMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfChickenEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfChickenSpecMat: THREE.MeshBasicMaterial | null = null;

function getOrBuildOrganicSdfChickenGeometry(variant: SdfChickenVariant): THREE.BufferGeometry {
  const cached = sdfChickenGeometryCache.get(variant);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const featherCol = hexToRgb(
    variant === 'brown' ? '#9C4221' : variant === 'speckled' ? '#CBD5E1' : '#FFFDF7'
  );
  const breastCol = hexToRgb(
    variant === 'brown' ? '#BA5C34' : variant === 'speckled' ? '#E2E8F0' : '#FFFFFF'
  );
  const combRed = hexToRgb('#DC2626');
  const beakGold = hexToRgb('#F59E0B');
  const footGold = hexToRgb('#D97706');
  const speckleGrey = hexToRgb('#475569');

  const prims: SdfPrimitive[] = [
    // 1. Plump egg-shaped body & rounded proud breast
    {
      kind: 'capsule',
      a: [0, 0.24, -0.06],
      b: [0, 0.27, 0.10],
      oval: [1.02, 1.12],
      startRadius: 0.14,
      midRadius: 0.165,
      endRadius: 0.138,
      curvature: -0.06,
      blendScale: 0.65,
      color: featherCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.28, 0.15],
      b: [0.125, 0.135, 0.12],
      startRadius: 0.12,
      midRadius: 0.12,
      endRadius: 0.12,
      curvature: 0,
      blendScale: 0.65,
      color: breastCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.27, -0.14],
      b: [0.12, 0.13, 0.11],
      startRadius: 0.11,
      midRadius: 0.11,
      endRadius: 0.11,
      curvature: 0,
      blendScale: 0.62,
      color: featherCol,
      boneA: 0,
    },

    // 2. Perky flared tail plume
    {
      kind: 'capsule',
      a: [0, 0.31, -0.15],
      b: [0, 0.46, -0.27],
      oval: [0.65, 1.45],
      startRadius: 0.095,
      midRadius: 0.085,
      endRadius: 0.045,
      curvature: 0.22,
      blendScale: 0.48,
      color: featherCol,
      boneA: 0,
    },

    // 3. Graceful tapered neck & rounded perky head
    {
      kind: 'capsule',
      a: [0, 0.31, 0.12],
      b: [0, 0.44, 0.16],
      startRadius: 0.105,
      midRadius: 0.088,
      endRadius: 0.082,
      curvature: 0.04,
      blendScale: 0.65,
      color: featherCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.46, 0.18],
      b: [0.085, 0.095, 0.095],
      startRadius: 0.085,
      midRadius: 0.085,
      endRadius: 0.085,
      curvature: 0,
      blendScale: 0.62,
      color: featherCol,
      boneA: 0,
    },

    // 4. Scalloped red crest comb (3 jaunty lobes on crown)
    {
      kind: 'ellipsoid',
      a: [0, 0.54, 0.19],
      b: [0.02, 0.042, 0.035],
      startRadius: 0.03,
      midRadius: 0.03,
      endRadius: 0.03,
      curvature: 0,
      blendScale: 0.26,
      color: combRed,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.565, 0.15],
      b: [0.022, 0.055, 0.042],
      startRadius: 0.035,
      midRadius: 0.035,
      endRadius: 0.035,
      curvature: 0,
      blendScale: 0.26,
      color: combRed,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.545, 0.10],
      b: [0.018, 0.042, 0.038],
      startRadius: 0.028,
      midRadius: 0.028,
      endRadius: 0.028,
      curvature: 0,
      blendScale: 0.26,
      color: combRed,
      boneA: 0,
    },

    // 5. Red chin wattle
    {
      kind: 'capsule',
      a: [0, 0.41, 0.22],
      b: [0, 0.36, 0.21],
      startRadius: 0.028,
      midRadius: 0.032,
      endRadius: 0.022,
      curvature: 0,
      blendScale: 0.32,
      color: combRed,
      boneA: 0,
    },

    // 6. Golden tapered beak
    {
      kind: 'capsule',
      a: [0, 0.445, 0.23],
      b: [0, 0.43, 0.31],
      oval: [1.1, 0.9],
      startRadius: 0.042,
      midRadius: 0.028,
      endRadius: 0.008,
      curvature: -0.04,
      blendScale: 0.32,
      color: beakGold,
      boneA: 0,
    },
  ];

  // Symmetrical folded wings & golden legs
  for (const side of [-1, 1] as const) {
    // Folded wing flank
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.125, 0.26, 0.01],
      b: [0.042, 0.11, 0.15],
      startRadius: 0.09,
      midRadius: 0.09,
      endRadius: 0.09,
      curvature: 0,
      blendScale: 0.52,
      color: featherCol,
      boneA: 0,
    });

    // Thigh fluff & golden shank
    const lx = side * 0.065;
    prims.push(
      {
        kind: 'capsule',
        a: [lx, 0.19, 0.01],
        b: [lx, 0.13, 0.02],
        startRadius: 0.055,
        midRadius: 0.045,
        endRadius: 0.035,
        curvature: 0,
        blendScale: 0.42,
        color: featherCol,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx, 0.13, 0.02],
        b: [lx, 0.03, 0.03],
        startRadius: 0.022,
        midRadius: 0.018,
        endRadius: 0.018,
        curvature: 0,
        blendScale: 0.25,
        color: footGold,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx, 0.025, 0.02],
        b: [lx, 0.008, 0.07],
        startRadius: 0.016,
        midRadius: 0.014,
        endRadius: 0.01,
        curvature: 0,
        blendScale: 0.2,
        color: footGold,
        boneA: 0,
      }
    );
  }

  // Speckled feather markings
  if (variant === 'speckled') {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [0, 0.28, -0.05],
        b: [0.14, 0.12, 0.16],
        startRadius: 0.13,
        midRadius: 0.13,
        endRadius: 0.13,
        curvature: 0,
        color: speckleGrey,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.38, -0.21],
        b: [0.08, 0.09, 0.10],
        startRadius: 0.08,
        midRadius: 0.08,
        endRadius: 0.08,
        curvature: 0,
        color: speckleGrey,
        boneA: 0,
        colorOnly: true,
      }
    );
  }

  const evaluator = new SdfFieldEvaluator(prims, 0.048);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 1.5, 42, false);
  sdfChickenGeometryCache.set(variant, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfChicken(root: THREE.Group, entity: LevelEntity): THREE.Group {
  if (!sharedSdfChickenMat) {
    sharedSdfChickenMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.01,
    });
  }
  if (!sharedSdfChickenEyeMat) {
    sharedSdfChickenEyeMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.12,
    });
  }
  if (!sharedSdfChickenSpecMat) {
    sharedSdfChickenSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }

  const seedHash = Math.abs(
    Math.round(
      (entity.position?.x ?? 0) * 1620 +
        (entity.position?.y ?? 0) * 2310 +
        (entity.id?.charCodeAt(0) ?? 13)
    )
  );
  const variant: SdfChickenVariant =
    seedHash % 3 === 0 ? 'white' : seedHash % 3 === 1 ? 'brown' : 'speckled';
  const chickenGeo = getOrBuildOrganicSdfChickenGeometry(variant);

  const mesh = new THREE.Mesh(chickenGeo, sharedSdfChickenMat);
  mesh.name = 'OrganicSdfChicken';
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // Glossy bead eyes with white specular catchlight
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(0.016, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.0055, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfChickenEyeMat);
    eye.position.set(side * 0.068, 0.465, 0.205);
    eye.scale.set(0.85, 1.05, 0.85);
    const catchlight = new THREE.Mesh(specGeo, sharedSdfChickenSpecMat);
    catchlight.position.set(side * 0.004, 0.005, 0.012);
    eye.add(catchlight);
    mesh.add(eye);
  }

  root.add(mesh);

  const sizeScale = seedHash % 5 === 0 ? 0.85 : 0.95 + (seedHash % 4) * 0.04;
  root.scale.multiplyScalar(sizeScale);

  root.userData.wanderingChicken = true;
  root.userData.wanderPhase = (seedHash % 17) * 0.37;
  return root;
}

// ------------------------------------------------------------------------------------------------
// ORGANIC SDF PASTURE & TETHERED HORSE (9-bone Marching Cubes SkinnedMesh + Saddle/Bridle Props)
// ------------------------------------------------------------------------------------------------
const sdfHorseGeometryCache = new Map<string, THREE.BufferGeometry>();
let sharedSdfHorseMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfHorseEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfHorseSpecMat: THREE.MeshBasicMaterial | null = null;

function getOrBuildOrganicSdfHorseGeometry(
  coatHex: string,
  maneHex: string,
  hasBlaze: boolean,
  hasSock: boolean
): THREE.BufferGeometry {
  const key = `${coatHex.toLowerCase()}|${maneHex.toLowerCase()}|${hasBlaze ? 1 : 0}|${hasSock ? 1 : 0}`;
  const cached = sdfHorseGeometryCache.get(key);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const coat = hexToRgb(coatHex);
  const coatShade = hexToRgb(new THREE.Color(coatHex).multiplyScalar(0.84).getStyle());
  const mane = hexToRgb(maneHex);
  const blaze = hexToRgb('#F8FAFC');
  const muzzle = hexToRgb('#3F2A22');
  const nostrilDark = hexToRgb('#1E130E');
  const hoofDark = hexToRgb('#1C1917');
  const innerEar = hexToRgb('#6E493A');

  // Bones: 0=Body, 1=Neck, 2=Head, 3=Tail, 4=LegFL, 5=LegFR, 6=LegBL, 7=LegBR
  const prims: SdfPrimitive[] = [
    // 1. Barrel ribcage, muscular chest & rounded equine hindquarters (bound to HorseBody = 0)
    {
      kind: 'capsule',
      a: [0, 1.12, -0.38],
      b: [0, 1.13, 0.40],
      oval: [0.92, 1.07],
      startRadius: 0.305,
      midRadius: 0.325,
      endRadius: 0.315,
      curvature: 0.03,
      blendScale: 0.9,
      color: coat,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 1.15, 0.45],
      b: [0.30, 0.34, 0.35],
      startRadius: 0.33,
      midRadius: 0.33,
      endRadius: 0.33,
      curvature: 0,
      blendScale: 0.85,
      color: coat,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 1.16, -0.46],
      b: [0.33, 0.35, 0.37],
      startRadius: 0.34,
      midRadius: 0.34,
      endRadius: 0.34,
      curvature: 0,
      blendScale: 0.88,
      color: coat,
      boneA: 0,
    },
    // Subtle belly shadow tinting
    {
      kind: 'ellipsoid',
      a: [0, 0.86, 0.02],
      b: [0.24, 0.14, 0.46],
      startRadius: 0.25,
      midRadius: 0.25,
      endRadius: 0.25,
      curvature: 0,
      color: coatShade,
      boneA: 0,
      colorOnly: true,
    },

    // 2. Graceful arched neck bridging HorseBody (0) -> HorseNeck (1)
    {
      kind: 'capsule',
      a: [0, 1.24, 0.47],
      b: [0, 1.88, 0.84],
      oval: [0.76, 1.1],
      startRadius: 0.245,
      midRadius: 0.19,
      endRadius: 0.142,
      curvature: 0.08,
      blendScale: 0.72,
      color: coat,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.72,
    },

    // 3. Head cranium, cheek jowls & tapered equine muzzle (bound to HorseHead = 2)
    {
      kind: 'ellipsoid',
      a: [0, 1.91, 0.86],
      b: [0.142, 0.156, 0.188],
      startRadius: 0.16,
      midRadius: 0.16,
      endRadius: 0.16,
      curvature: 0,
      blendScale: 0.65,
      color: coat,
      boneA: 1,
      boneB: 2,
      boneLerp: 0.86,
    },
    {
      kind: 'capsule',
      a: [0, 1.88, 0.94],
      b: [0, 1.67, 1.24],
      oval: [0.88, 1.04],
      startRadius: 0.128,
      midRadius: 0.104,
      endRadius: 0.086,
      curvature: -0.02,
      blendScale: 0.56,
      color: coat,
      boneA: 2,
    },
    {
      kind: 'ellipsoid',
      a: [0, 1.66, 1.25],
      b: [0.084, 0.075, 0.078],
      startRadius: 0.08,
      midRadius: 0.08,
      endRadius: 0.08,
      curvature: 0,
      blendScale: 0.45,
      color: muzzle,
      boneA: 2,
    },
    // Subtle mouth line & under-lip groove
    {
      kind: 'capsule',
      op: 'sub',
      a: [-0.048, 1.635, 1.28],
      b: [0.048, 1.635, 1.28],
      startRadius: 0.012,
      midRadius: 0.014,
      endRadius: 0.012,
      curvature: -0.02,
      blendScale: 0.16,
      color: nostrilDark,
      boneA: 2,
    },
    // Sweeping mane forelock between ears
    {
      kind: 'capsule',
      a: [0, 2.04, 0.84],
      b: [0, 1.96, 1.03],
      oval: [0.85, 1.2],
      startRadius: 0.048,
      midRadius: 0.056,
      endRadius: 0.022,
      curvature: 0.08,
      blendScale: 0.25,
      color: mane,
      boneA: 2,
    },
  ];

  // Forehead white blaze paint
  if (hasBlaze) {
    prims.push({
      kind: 'capsule',
      a: [0, 1.95, 1.00],
      b: [0, 1.74, 1.22],
      startRadius: 0.036,
      midRadius: 0.03,
      endRadius: 0.024,
      curvature: 0,
      color: blaze,
      boneA: 2,
      colorOnly: true,
    });
  }

  // Flowing organic SDF mane locks draping smoothly along the neck crest
  for (let mi = 0; mi < 7; mi++) {
    const t = mi / 6;
    const ny = 1.38 + t * 0.56;
    const nz = 0.44 + t * 0.36;
    prims.push({
      kind: 'capsule',
      a: [0.015, ny, nz],
      b: [0.115, ny - 0.12, nz - 0.055],
      oval: [0.58, 1.35],
      startRadius: 0.048,
      midRadius: 0.058,
      endRadius: 0.026,
      curvature: -0.14,
      blendScale: 0.28,
      color: mane,
      boneA: 1,
    });
  }

  // Symmetrical jowls, eye sockets, flared nostrils & perked equine ears
  for (const side of [-1, 1] as const) {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [side * 0.068, 1.84, 0.90],
        b: [0.09, 0.102, 0.112],
        startRadius: 0.095,
        midRadius: 0.095,
        endRadius: 0.095,
        curvature: 0,
        blendScale: 0.52,
        color: coat,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        op: 'sub',
        a: [side * 0.122, 1.935, 0.968],
        b: [0.026, 0.026, 0.024],
        startRadius: 0.024,
        midRadius: 0.024,
        endRadius: 0.024,
        curvature: 0,
        blendScale: 0.14,
        color: coatShade,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        op: 'sub',
        a: [side * 0.042, 1.69, 1.292],
        b: [0.018, 0.024, 0.022],
        startRadius: 0.02,
        midRadius: 0.02,
        endRadius: 0.02,
        curvature: 0,
        blendScale: 0.14,
        color: nostrilDark,
        boneA: 2,
      },
      {
        kind: 'capsule',
        a: [side * 0.082, 2.02, 0.835],
        b: [side * 0.11, 2.18, 0.865],
        oval: [0.75, 1.15],
        startRadius: 0.044,
        midRadius: 0.036,
        endRadius: 0.016,
        curvature: 0.06,
        blendScale: 0.28,
        color: coat,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        a: [side * 0.095, 2.10, 0.875],
        b: [0.018, 0.042, 0.016],
        startRadius: 0.02,
        midRadius: 0.02,
        endRadius: 0.02,
        curvature: 0,
        color: innerEar,
        boneA: 2,
        colorOnly: true,
      }
    );
  }

  // 4. Four contoured legs (upper thigh/shoulder -> knee/hock -> slender cannon -> fetlock -> hoof)
  const horseLegs: { boneIdx: number; lx: number; lz: number; isBack: boolean }[] = [
    { boneIdx: 4, lx: -0.18, lz: 0.45, isBack: false },
    { boneIdx: 5, lx: 0.18, lz: 0.45, isBack: false },
    { boneIdx: 6, lx: -0.20, lz: -0.46, isBack: true },
    { boneIdx: 7, lx: 0.20, lz: -0.46, isBack: true },
  ];
  for (const leg of horseLegs) {
    const zKnee = leg.lz + (leg.isBack ? -0.05 : 0.02);
    const zHoof = leg.lz + (leg.isBack ? -0.035 : 0.025);
    prims.push(
      {
        kind: 'capsule',
        a: [leg.lx, 1.04, leg.lz],
        b: [leg.lx, 0.64, zKnee],
        oval: [0.88, 1.08],
        startRadius: leg.isBack ? 0.132 : 0.112,
        midRadius: 0.092,
        endRadius: 0.066,
        curvature: leg.isBack ? -0.04 : 0.02,
        blendScale: 0.48,
        color: coat,
        boneA: leg.boneIdx,
        boneB: 0,
        boneLerp: 0.18,
      },
      {
        kind: 'capsule',
        a: [leg.lx, 0.64, zKnee],
        b: [leg.lx, 0.12, zHoof],
        startRadius: 0.064,
        midRadius: 0.05,
        endRadius: 0.048,
        curvature: 0,
        blendScale: 0.3,
        color: coat,
        boneA: leg.boneIdx,
      },
      {
        kind: 'capsule',
        a: [leg.lx, 0.115, zHoof],
        b: [leg.lx, 0.028, zHoof + 0.022],
        oval: [1.0, 1.16],
        startRadius: 0.052,
        midRadius: 0.058,
        endRadius: 0.064,
        curvature: 0,
        blendScale: 0.22,
        color: hoofDark,
        boneA: leg.boneIdx,
      }
    );
    if (hasSock && leg.isBack && leg.lx < 0) {
      prims.push({
        kind: 'capsule',
        a: [leg.lx, 0.29, zHoof],
        b: [leg.lx, 0.11, zHoof + 0.008],
        startRadius: 0.066,
        midRadius: 0.064,
        endRadius: 0.064,
        curvature: 0,
        color: blaze,
        boneA: leg.boneIdx,
        colorOnly: true,
      });
    }
  }

  // 5. Sweeping multi-strand SDF Horse Tail (bound to HorseTail = 3)
  prims.push(
    {
      kind: 'capsule',
      a: [0, 1.27, -0.78],
      b: [0, 1.08, -0.94],
      startRadius: 0.072,
      midRadius: 0.078,
      endRadius: 0.068,
      curvature: 0.08,
      blendScale: 0.34,
      color: mane,
      boneA: 3,
      boneB: 0,
      boneLerp: 0.18,
    },
    {
      kind: 'capsule',
      a: [0, 1.08, -0.94],
      b: [0, 0.56, -1.03],
      oval: [1.12, 0.94],
      startRadius: 0.072,
      midRadius: 0.105,
      endRadius: 0.044,
      curvature: -0.08,
      blendScale: 0.26,
      color: mane,
      boneA: 3,
    },
    {
      kind: 'capsule',
      a: [-0.035, 1.02, -0.95],
      b: [-0.065, 0.62, -1.04],
      startRadius: 0.045,
      midRadius: 0.065,
      endRadius: 0.028,
      curvature: -0.06,
      blendScale: 0.22,
      color: mane,
      boneA: 3,
    },
    {
      kind: 'capsule',
      a: [0.035, 1.02, -0.95],
      b: [0.065, 0.62, -1.04],
      startRadius: 0.045,
      midRadius: 0.065,
      endRadius: 0.028,
      curvature: -0.06,
      blendScale: 0.22,
      color: mane,
      boneA: 3,
    }
  );

  const evaluator = new SdfFieldEvaluator(prims, 0.055);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 12, 54, false);
  sdfHorseGeometryCache.set(key, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfHorse(
  root: THREE.Group,
  opts: {
    coatHex: string;
    maneHex: string;
    saddleHex?: string;
    hasBlaze: boolean;
    hasSock: boolean;
    phase: number;
    showEquipment: boolean;
    mode: 'pasture' | 'tethered';
  }
): {
  root: THREE.Group;
  headPivot: THREE.Group;
  tailPivot: THREE.Group;
} {
  if (!sharedSdfHorseMat) {
    sharedSdfHorseMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.66,
      metalness: 0.02,
    });
  }
  if (!sharedSdfHorseEyeMat) {
    sharedSdfHorseEyeMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.14 });
  }
  if (!sharedSdfHorseSpecMat) {
    sharedSdfHorseSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }

  const horseGeo = getOrBuildOrganicSdfHorseGeometry(
    opts.coatHex,
    opts.maneHex,
    opts.hasBlaze,
    opts.hasSock
  );

  // Build 8-bone articulated equine skeleton matching exact world-space rest poses
  const bodyBone = new THREE.Bone();
  bodyBone.name = 'HorseBody';
  bodyBone.position.set(0, 1.12, 0);

  const neckBone = new THREE.Bone();
  neckBone.name = 'HorseNeck';
  neckBone.position.set(0, 0.18, 0.52);

  const headBone = new THREE.Bone();
  headBone.name = 'HorseHead';
  headBone.position.set(0, 0.62, 0.36);

  const tailBone = new THREE.Bone();
  tailBone.name = 'HorseTail';
  tailBone.position.set(0, 0.16, -0.78);

  const legFL = new THREE.Bone();
  legFL.name = 'HorseLegFL';
  legFL.position.set(-0.18, -0.08, 0.45);

  const legFR = new THREE.Bone();
  legFR.name = 'HorseLegFR';
  legFR.position.set(0.18, -0.08, 0.45);

  const legBL = new THREE.Bone();
  legBL.name = 'HorseLegBL';
  legBL.position.set(-0.20, -0.08, -0.46);

  const legBR = new THREE.Bone();
  legBR.name = 'HorseLegBR';
  legBR.position.set(0.20, -0.08, -0.46);

  neckBone.add(headBone);
  bodyBone.add(neckBone, tailBone, legFL, legFR, legBL, legBR);
  root.add(bodyBone);

  // Glossy eyes & specular catchlights attached to HorseHead (rest world [0, 1.92, 0.88])
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(0.032, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.011, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfHorseEyeMat);
    eye.position.set(side * 0.122, 0.015, 0.09);
    const spec = new THREE.Mesh(specGeo, sharedSdfHorseSpecMat);
    spec.position.set(side * 0.008, 0.01, 0.022);
    eye.add(spec);
    headBone.add(eye);
  }

  // Fitted Organic SDF Leather Saddle & Reins (toggled cleanly when riding or tethered)
  const saddleGrp = new THREE.Group();
  saddleGrp.visible = opts.showEquipment;
  const saddleMat = new THREE.MeshStandardMaterial({
    color: opts.saddleHex || '#4B2816',
    roughness: 0.56,
  });
  const saddlePadMat = new THREE.MeshStandardMaterial({ color: '#8C2D19', roughness: 0.78 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#D4A843', roughness: 0.35, metalness: 0.6 });

  const padGeo = getOrBuildSdfHorseGearGeo(
    'horse_pad',
    [
      {
        kind: 'capsule',
        a: [-0.26, 0, 0],
        b: [0.26, 0, 0],
        startRadius: 0.25,
        midRadius: 0.28,
        endRadius: 0.25,
        oval: [0.2, 1.0],
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.42, 0.12, 0.36],
    0.03,
    18
  );
  const seatGeo = getOrBuildSdfHorseGearGeo(
    'horse_seat',
    [
      {
        kind: 'ellipsoid',
        a: [0, 0, 0],
        b: [0.23, 0.055, 0.22],
        startRadius: 0.1,
        midRadius: 0.1,
        endRadius: 0.1,
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [-0.14, 0.055, -0.19],
        b: [0.14, 0.055, -0.19],
        startRadius: 0.048,
        midRadius: 0.062,
        endRadius: 0.048,
        curvature: 0.02,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [-0.11, 0.048, 0.19],
        b: [0.11, 0.048, 0.19],
        startRadius: 0.052,
        midRadius: 0.068,
        endRadius: 0.052,
        curvature: 0.02,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.32, 0.18, 0.32],
    0.035,
    18
  );
  const strapGeo = getOrBuildSdfHorseGearGeo(
    'horse_stirrup_strap',
    [
      {
        kind: 'capsule',
        a: [0, -0.19, 0],
        b: [0, 0.19, 0],
        startRadius: 0.022,
        midRadius: 0.026,
        endRadius: 0.022,
        oval: [0.78, 1.05],
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.06, 0.25, 0.06],
    0.015,
    12
  );
  const cheekStrapGeo = getOrBuildSdfHorseGearGeo(
    'horse_cheek_strap',
    [
      {
        kind: 'capsule',
        a: [0, -0.12, 0],
        b: [0, 0.12, 0],
        startRadius: 0.014,
        midRadius: 0.016,
        endRadius: 0.014,
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.04, 0.18, 0.04],
    0.01,
    10
  );
  const headReinGeo = getOrBuildSdfHorseGearGeo(
    'horse_head_rein',
    [
      {
        kind: 'capsule',
        a: [0, 0, -0.15],
        b: [0, 0, 0.15],
        startRadius: 0.014,
        midRadius: 0.015,
        endRadius: 0.014,
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.04, 0.04, 0.21],
    0.01,
    10
  );

  const pad = new THREE.Mesh(padGeo, saddlePadMat);
  pad.position.set(0, 0.305, -0.02);
  pad.castShadow = true;
  const seatBase = new THREE.Mesh(seatGeo, saddleMat);
  seatBase.position.set(0, 0.34, -0.03);
  seatBase.castShadow = true;
  for (const side of [-1, 1] as const) {
    const strap = new THREE.Mesh(strapGeo, saddleMat);
    strap.position.set(side * 0.32, 0.09, 0.02);
    const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 10), brassMat);
    stirrup.position.set(side * 0.32, -0.14, 0.02);
    stirrup.rotation.y = Math.PI * 0.5;
    saddleGrp.add(strap, stirrup);

    const reinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.09, 0.46, 0.18),
      new THREE.Vector3(side * 0.11, 0.45, 0.34),
      new THREE.Vector3(side * 0.13, 0.54, 0.52),
    ]);
    const reinTube = new THREE.Mesh(
      new THREE.TubeGeometry(reinCurve, 10, 0.015, 6, false),
      saddleMat
    );
    reinTube.castShadow = true;
    saddleGrp.add(reinTube);
  }
  const reinLoop = new THREE.Mesh(
    new THREE.TorusGeometry(0.10, 0.014, 6, 12, Math.PI),
    saddleMat
  );
  reinLoop.rotation.x = -Math.PI * 0.35;
  reinLoop.position.set(0, 0.46, 0.22);
  saddleGrp.add(pad, seatBase, reinLoop);
  bodyBone.add(saddleGrp);

  const bridleGrp = new THREE.Group();
  bridleGrp.visible = opts.showEquipment;
  const noseBand = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.015, 6, 12), saddleMat);
  noseBand.position.set(0, -0.18, 0.27);
  noseBand.rotation.x = Math.PI * 0.16;
  const cheekStrapL = new THREE.Mesh(cheekStrapGeo, saddleMat);
  cheekStrapL.position.set(-0.125, -0.04, 0.14);
  cheekStrapL.rotation.x = 0.62;
  const cheekStrapR = cheekStrapL.clone();
  cheekStrapR.position.x = 0.125;
  bridleGrp.add(noseBand, cheekStrapL, cheekStrapR);
  for (const side of [-1, 1] as const) {
    const bitRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.009, 6, 10), brassMat);
    bitRing.position.set(side * 0.12, -0.18, 0.26);
    bitRing.rotation.y = Math.PI * 0.5;
    const headRein = new THREE.Mesh(headReinGeo, saddleMat);
    headRein.position.set(side * 0.125, -0.09, 0.10);
    headRein.rotation.x = -0.58;
    bridleGrp.add(bitRing, headRein);
  }
  headBone.add(bridleGrp);

  const skinnedMesh = new THREE.SkinnedMesh(horseGeo, sharedSdfHorseMat);
  skinnedMesh.name = 'OrganicSdfHorse';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  root.add(skinnedMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([
    bodyBone,
    neckBone,
    headBone,
    tailBone,
    legFL,
    legFR,
    legBL,
    legBR,
  ]);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);

  if (opts.mode === 'pasture') {
    root.userData.freePastureHorse = {
      bodyGrp: bodyBone as unknown as THREE.Group,
      saddleGrp,
      bridleGrp,
      neckPivot: neckBone as unknown as THREE.Group,
      headPivot: headBone as unknown as THREE.Group,
      tailPivot: tailBone as unknown as THREE.Group,
      legFL: legFL as unknown as THREE.Group,
      legFR: legFR as unknown as THREE.Group,
      legBL: legBL as unknown as THREE.Group,
      legBR: legBR as unknown as THREE.Group,
      phase: opts.phase,
    };
  }

  return {
    root,
    headPivot: (opts.mode === 'tethered' ? neckBone : headBone) as unknown as THREE.Group,
    tailPivot: tailBone as unknown as THREE.Group,
  };
}

/**
 * Builds the exact organic SDF saddled horse mesh (with leather saddle, stirrups, bridle & reins)
 * for Motion Maker preview when authoring the Hero's `rideHorse` posture.
 */
export function buildStudioRidingHorseMesh(): {
  root: THREE.Group;
  headPivot: THREE.Group;
  tailPivot: THREE.Group;
} {
  const root = new THREE.Group();
  const res = populateOrganicSdfHorse(root, {
    coatHex: '#7A3E1D',
    maneHex: '#24140B',
    saddleHex: '#4B2816',
    hasBlaze: true,
    hasSock: true,
    phase: 0,
    showEquipment: true,
    mode: 'pasture',
  });
  root.scale.setScalar(1.04);
  return res;
}

// ------------------------------------------------------------------------------------------------
// ORGANIC SDF VILLAGE DOG (7-bone Marching Cubes SkinnedMesh for Collie, Terrier, Golden & Pomeranian)
// ------------------------------------------------------------------------------------------------
type SdfDogBreed = 'collie' | 'terrier' | 'golden' | 'pomeranian';
const sdfDogGeometryCache = new Map<string, THREE.BufferGeometry>();
let sharedSdfDogMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfDogEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfDogSpecMat: THREE.MeshBasicMaterial | null = null;
let sharedSdfDogTongueMat: THREE.MeshStandardMaterial | null = null;

function getOrBuildOrganicSdfDogGeometry(
  coatHex: string,
  patchHex: string,
  breed: SdfDogBreed
): THREE.BufferGeometry {
  const key = `${coatHex.toLowerCase()}|${patchHex.toLowerCase()}|${breed}`;
  const cached = sdfDogGeometryCache.get(key);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const coat = hexToRgb(coatHex);
  const patch = hexToRgb(patchHex);
  const ruffGold = hexToRgb('#F2BE72');
  const noseDark = hexToRgb('#111827');
  const innerEar = hexToRgb('#E7A4A6');
  const mouthDark = hexToRgb('#2A1215');

  // Bones: 0=Body, 1=Head, 2=Tail, 3=LegFL, 4=LegFR, 5=LegBL, 6=LegBR
  if (breed === 'pomeranian') {
    const pomPrims: SdfPrimitive[] = [
      // 1. Compact, plump fluffy torso + hindquarters fur fringes (DogBody = 0)
      {
        kind: 'capsule',
        a: [0, 0.34, -0.13],
        b: [0, 0.345, 0.135],
        oval: [1.06, 1.02],
        startRadius: 0.142,
        midRadius: 0.156,
        endRadius: 0.152,
        curvature: 0.008,
        blendScale: 0.72,
        color: coat,
        boneA: 0,
      },
      // Billowing creamy-white chest ruff / mane cascading down chest & neck
      {
        kind: 'ellipsoid',
        a: [0, 0.345, 0.17],
        b: [0.155, 0.155, 0.135],
        startRadius: 0.155,
        midRadius: 0.155,
        endRadius: 0.155,
        curvature: 0,
        blendScale: 0.65,
        color: patch,
        boneA: 0,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.255, 0.175],
        b: [0.115, 0.095, 0.095],
        startRadius: 0.1,
        midRadius: 0.1,
        endRadius: 0.1,
        curvature: 0,
        blendScale: 0.55,
        color: patch,
        boneA: 0,
      },
      // Neck bridge DogBody (0) -> DogHead (1)
      {
        kind: 'capsule',
        a: [0, 0.38, 0.15],
        b: [0, 0.48, 0.225],
        startRadius: 0.135,
        midRadius: 0.128,
        endRadius: 0.12,
        curvature: 0.015,
        blendScale: 0.6,
        color: patch,
        boneA: 0,
        boneB: 1,
        boneLerp: 0.65,
      },
      // 2. Round fluffy Pomeranian skull, crown tuft, short dainty cream muzzle, nose & smile (DogHead = 1)
      {
        kind: 'ellipsoid',
        a: [0, 0.508, 0.235],
        b: [0.148, 0.142, 0.138],
        startRadius: 0.144,
        midRadius: 0.144,
        endRadius: 0.144,
        curvature: 0,
        blendScale: 0.58,
        color: coat,
        boneA: 1,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.568, 0.225],
        b: [0.112, 0.085, 0.105],
        startRadius: 0.095,
        midRadius: 0.095,
        endRadius: 0.095,
        curvature: 0,
        blendScale: 0.45,
        color: coat,
        boneA: 1,
      },
      {
        kind: 'capsule',
        a: [0, 0.472, 0.305],
        b: [0, 0.468, 0.388],
        oval: [1.08, 0.88],
        startRadius: 0.062,
        midRadius: 0.052,
        endRadius: 0.042,
        curvature: 0,
        blendScale: 0.35,
        color: patch,
        boneA: 1,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.486, 0.402],
        b: [0.025, 0.021, 0.021],
        startRadius: 0.022,
        midRadius: 0.022,
        endRadius: 0.022,
        curvature: 0,
        blendScale: 0.16,
        color: noseDark,
        boneA: 1,
      },
      {
        kind: 'capsule',
        op: 'sub',
        a: [-0.032, 0.445, 0.365],
        b: [0.032, 0.445, 0.365],
        startRadius: 0.013,
        midRadius: 0.016,
        endRadius: 0.013,
        curvature: -0.022,
        blendScale: 0.14,
        color: mouthDark,
        boneA: 1,
      },
    ];

    // Symmetrical Pomeranian cheek puffs, shoulder ruff puffs, eye dimples & small upright triangle ears
    for (const side of [-1, 1] as const) {
      pomPrims.push(
        {
          kind: 'ellipsoid',
          a: [side * 0.075, 0.32, -0.11],
          b: [0.115, 0.125, 0.115],
          startRadius: 0.115,
          midRadius: 0.115,
          endRadius: 0.115,
          curvature: 0,
          blendScale: 0.55,
          color: ruffGold,
          boneA: 0,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.095, 0.38, 0.16],
          b: [0.095, 0.105, 0.095],
          startRadius: 0.095,
          midRadius: 0.095,
          endRadius: 0.095,
          curvature: 0,
          blendScale: 0.5,
          color: patch,
          boneA: 0,
          boneB: 1,
          boneLerp: 0.45,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.102, 0.495, 0.245],
          b: [0.082, 0.082, 0.082],
          startRadius: 0.08,
          midRadius: 0.08,
          endRadius: 0.08,
          curvature: 0,
          blendScale: 0.45,
          color: ruffGold,
          boneA: 1,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.056, 0.456, 0.302],
          b: [0.062, 0.055, 0.062],
          startRadius: 0.058,
          midRadius: 0.058,
          endRadius: 0.058,
          curvature: 0,
          blendScale: 0.4,
          color: patch,
          boneA: 1,
        },
        {
          kind: 'ellipsoid',
          op: 'sub',
          a: [side * 0.058, 0.532, 0.348],
          b: [0.02, 0.02, 0.018],
          startRadius: 0.018,
          midRadius: 0.018,
          endRadius: 0.018,
          curvature: 0,
          blendScale: 0.12,
          color: coat,
          boneA: 1,
        },
        // Small upright fuzzy triangular Pomeranian ears
        {
          kind: 'capsule',
          a: [side * 0.082, 0.59, 0.21],
          b: [side * 0.098, 0.695, 0.228],
          oval: [0.95, 0.72],
          startRadius: 0.044,
          midRadius: 0.033,
          endRadius: 0.015,
          curvature: 0.02,
          blendScale: 0.22,
          color: coat,
          boneA: 1,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.086, 0.635, 0.236],
          b: [0.018, 0.032, 0.014],
          startRadius: 0.018,
          midRadius: 0.018,
          endRadius: 0.018,
          curvature: 0,
          color: innerEar,
          boneA: 1,
          colorOnly: true,
        }
      );
    }

    // 3. Four short fluffy toy legs + cream paws (bones 3..6)
    const pomLegs: { boneIdx: number; lx: number; lz: number; isBack: boolean }[] = [
      { boneIdx: 3, lx: -0.088, lz: 0.13, isBack: false },
      { boneIdx: 4, lx: 0.088, lz: 0.13, isBack: false },
      { boneIdx: 5, lx: -0.088, lz: -0.13, isBack: true },
      { boneIdx: 6, lx: 0.088, lz: -0.13, isBack: true },
    ];
    for (const leg of pomLegs) {
      pomPrims.push(
        {
          kind: 'capsule',
          a: [leg.lx, 0.30, leg.lz],
          b: [leg.lx, 0.068, leg.lz],
          startRadius: leg.isBack ? 0.052 : 0.045,
          midRadius: 0.04,
          endRadius: 0.034,
          curvature: leg.isBack ? -0.018 : 0.008,
          blendScale: 0.34,
          color: coat,
          boneA: leg.boneIdx,
          boneB: 0,
          boneLerp: 0.18,
        },
        {
          kind: 'ellipsoid',
          a: [leg.lx, 0.046, leg.lz + 0.02],
          b: [0.044, 0.031, 0.052],
          startRadius: 0.04,
          midRadius: 0.04,
          endRadius: 0.04,
          curvature: 0,
          blendScale: 0.22,
          color: patch,
          boneA: leg.boneIdx,
        }
      );
    }

    // 4. Big fluffy cream-gold curled-over-the-back Pomeranian plume tail (DogTail = 2)
    pomPrims.push(
      {
        kind: 'capsule',
        a: [0, 0.41, -0.155],
        b: [0, 0.615, -0.125],
        startRadius: 0.058,
        midRadius: 0.085,
        endRadius: 0.095,
        curvature: -0.05,
        blendScale: 0.35,
        color: ruffGold,
        boneA: 2,
        boneB: 0,
        boneLerp: 0.12,
      },
      {
        kind: 'capsule',
        a: [0, 0.605, -0.12],
        b: [0, 0.575, -0.005],
        startRadius: 0.098,
        midRadius: 0.112,
        endRadius: 0.088,
        curvature: 0.04,
        blendScale: 0.35,
        color: patch,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.65, -0.095],
        b: [0.105, 0.078, 0.092],
        startRadius: 0.092,
        midRadius: 0.092,
        endRadius: 0.092,
        curvature: 0,
        blendScale: 0.32,
        color: patch,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        a: [-0.048, 0.59, -0.075],
        b: [0.085, 0.095, 0.095],
        startRadius: 0.088,
        midRadius: 0.088,
        endRadius: 0.088,
        curvature: 0,
        blendScale: 0.32,
        color: patch,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        a: [0.048, 0.59, -0.075],
        b: [0.085, 0.095, 0.095],
        startRadius: 0.088,
        midRadius: 0.088,
        endRadius: 0.088,
        curvature: 0,
        blendScale: 0.32,
        color: patch,
        boneA: 2,
      }
    );

    const evaluator = new SdfFieldEvaluator(pomPrims, 0.052);
    const sdfResult = polygonizeSdfToGeometry(evaluator, 7, 46, false);
    sdfDogGeometryCache.set(key, sdfResult.geometry);
    return sdfResult.geometry;
  }

  // Bones: 0=Body, 1=Head, 2=Tail, 3=LegFL, 4=LegFR, 5=LegBL, 6=LegBR
  const prims: SdfPrimitive[] = [
    // 1. Torso ribcage -> tucked waist -> rounded hindquarters (bound to DogBody = 0)
    {
      kind: 'capsule',
      a: [0, 0.36, -0.18],
      b: [0, 0.36, 0.19],
      oval: [0.95, 1.04],
      startRadius: 0.135,
      midRadius: 0.145,
      endRadius: 0.15,
      curvature: 0.01,
      blendScale: 0.72,
      color: coat,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.35, 0.185],
      b: [0.142, 0.148, 0.14],
      startRadius: 0.142,
      midRadius: 0.142,
      endRadius: 0.142,
      curvature: 0,
      blendScale: 0.65,
      color: breed === 'collie' ? patch : coat,
      boneA: 0,
    },
    // Smooth neck bridge DogBody (0) -> DogHead (1)
    {
      kind: 'capsule',
      a: [0, 0.39, 0.18],
      b: [0, 0.49, 0.27],
      startRadius: 0.115,
      midRadius: 0.108,
      endRadius: 0.105,
      curvature: 0.02,
      blendScale: 0.6,
      color: breed === 'collie' ? patch : coat,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.72,
    },

    // 2. Sculpted skull, cheek puffs, tapered muzzle & wet nose (bound to DogHead = 1)
    {
      kind: 'ellipsoid',
      a: [0, 0.51, 0.28],
      b: [0.132, 0.128, 0.142],
      startRadius: 0.132,
      midRadius: 0.132,
      endRadius: 0.132,
      curvature: 0,
      blendScale: 0.56,
      color: coat,
      boneA: 1,
    },
    {
      kind: 'capsule',
      a: [0, 0.475, 0.35],
      b: [0, 0.472, 0.465],
      oval: [1.05, 0.9],
      startRadius: 0.072,
      midRadius: 0.06,
      endRadius: 0.052,
      curvature: 0,
      blendScale: 0.4,
      color: patch,
      boneA: 1,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.492, 0.488],
      b: [0.032, 0.026, 0.026],
      startRadius: 0.028,
      midRadius: 0.028,
      endRadius: 0.028,
      curvature: 0,
      blendScale: 0.2,
      color: noseDark,
      boneA: 1,
    },
    // Friendly carved smile recess below muzzle
    {
      kind: 'capsule',
      op: 'sub',
      a: [-0.034, 0.448, 0.43],
      b: [0.034, 0.448, 0.43],
      startRadius: 0.012,
      midRadius: 0.014,
      endRadius: 0.012,
      curvature: -0.02,
      blendScale: 0.14,
      color: mouthDark,
      boneA: 1,
    },
  ];

  // Collie facial blaze stripe
  if (breed === 'collie') {
    prims.push({
      kind: 'capsule',
      a: [0, 0.56, 0.35],
      b: [0, 0.50, 0.43],
      startRadius: 0.024,
      midRadius: 0.026,
      endRadius: 0.028,
      curvature: 0,
      color: patch,
      boneA: 1,
      colorOnly: true,
    });
  }

  // Symmetrical dog cheek puffs, eye socket dimples & breed-distinct ears
  for (const side of [-1, 1] as const) {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [side * 0.072, 0.468, 0.325],
        b: [0.068, 0.062, 0.068],
        startRadius: 0.065,
        midRadius: 0.065,
        endRadius: 0.065,
        curvature: 0,
        blendScale: 0.45,
        color: breed === 'collie' ? patch : coat,
        boneA: 1,
      },
      {
        kind: 'ellipsoid',
        op: 'sub',
        a: [side * 0.068, 0.545, 0.382],
        b: [0.022, 0.022, 0.02],
        startRadius: 0.02,
        midRadius: 0.02,
        endRadius: 0.02,
        curvature: 0,
        blendScale: 0.14,
        color: coat,
        boneA: 1,
      }
    );

    if (breed === 'collie') {
      // Perked semi-tipped shepherd ears
      prims.push(
        {
          kind: 'capsule',
          a: [side * 0.078, 0.585, 0.255],
          b: [side * 0.105, 0.695, 0.29],
          oval: [0.75, 1.15],
          startRadius: 0.042,
          midRadius: 0.036,
          endRadius: 0.016,
          curvature: 0.08,
          blendScale: 0.26,
          color: coat,
          boneA: 1,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.088, 0.635, 0.29],
          b: [0.016, 0.036, 0.014],
          startRadius: 0.018,
          midRadius: 0.018,
          endRadius: 0.018,
          curvature: 0,
          color: innerEar,
          boneA: 1,
          colorOnly: true,
        }
      );
    } else {
      // Soft folded/floppy terrier & golden retriever ears
      prims.push({
        kind: 'capsule',
        a: [side * 0.105, 0.56, 0.27],
        b: [side * 0.132, 0.445, 0.305],
        oval: [0.65, 1.25],
        startRadius: 0.038,
        midRadius: 0.045,
        endRadius: 0.028,
        curvature: -0.08,
        blendScale: 0.24,
        color: coat,
        boneA: 1,
      });
    }
  }

  // 3. Four contoured canine legs + sculpted paws (bones 3..6)
  const dogLegs: { boneIdx: number; lx: number; lz: number; isBack: boolean }[] = [
    { boneIdx: 3, lx: -0.095, lz: 0.18, isBack: false },
    { boneIdx: 4, lx: 0.095, lz: 0.18, isBack: false },
    { boneIdx: 5, lx: -0.095, lz: -0.18, isBack: true },
    { boneIdx: 6, lx: 0.095, lz: -0.18, isBack: true },
  ];
  for (const leg of dogLegs) {
    prims.push(
      {
        kind: 'capsule',
        a: [leg.lx, 0.33, leg.lz],
        b: [leg.lx, 0.068, leg.lz],
        startRadius: leg.isBack ? 0.058 : 0.048,
        midRadius: 0.042,
        endRadius: 0.036,
        curvature: leg.isBack ? -0.025 : 0.01,
        blendScale: 0.36,
        color: coat,
        boneA: leg.boneIdx,
        boneB: 0,
        boneLerp: 0.18,
      },
      {
        kind: 'ellipsoid',
        a: [leg.lx, 0.045, leg.lz + 0.022],
        b: [0.046, 0.032, 0.056],
        startRadius: 0.042,
        midRadius: 0.042,
        endRadius: 0.042,
        curvature: 0,
        blendScale: 0.24,
        color: patch,
        boneA: leg.boneIdx,
      }
    );
  }

  // 4. Sweeping happy wagging canine tail (bound to DogTail = 2)
  prims.push({
    kind: 'capsule',
    a: [0, 0.435, -0.25],
    b: [0, 0.62, -0.42],
    startRadius: 0.04,
    midRadius: 0.048,
    endRadius: 0.028,
    curvature: 0.14,
    blendScale: 0.3,
    color: breed === 'collie' ? patch : coat,
    boneA: 2,
    boneB: 0,
    boneLerp: 0.15,
  });

  const evaluator = new SdfFieldEvaluator(prims, 0.055);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 7, 42, false);
  sdfDogGeometryCache.set(key, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfVillageDog(
  root: THREE.Group,
  opts: {
    coatHex: string;
    patchHex: string;
    collarHex: string;
    breed: SdfDogBreed;
    phase: number;
  }
): THREE.Group {
  if (!sharedSdfDogMat) {
    sharedSdfDogMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.02,
    });
  }
  if (!sharedSdfDogEyeMat) {
    sharedSdfDogEyeMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.14 });
  }
  if (!sharedSdfDogSpecMat) {
    sharedSdfDogSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }
  if (!sharedSdfDogTongueMat) {
    sharedSdfDogTongueMat = new THREE.MeshStandardMaterial({ color: '#F472B6', roughness: 0.38 });
  }

  const isPom = opts.breed === 'pomeranian';
  const dogGeo = getOrBuildOrganicSdfDogGeometry(opts.coatHex, opts.patchHex, opts.breed);

  // 7-bone canine skeleton matching world rest poses
  const bodyBone = new THREE.Bone();
  bodyBone.name = 'DogBody';
  bodyBone.position.set(0, 0.36, 0);

  const headBone = new THREE.Bone();
  headBone.name = 'DogHead';
  headBone.position.set(0, isPom ? 0.145 : 0.15, isPom ? 0.235 : 0.28);

  const tailBone = new THREE.Bone();
  tailBone.name = 'DogTail';
  tailBone.position.set(0, isPom ? 0.06 : 0.08, isPom ? -0.15 : -0.25);

  const legX = isPom ? 0.088 : 0.095;
  const legZ = isPom ? 0.13 : 0.18;

  const legFL = new THREE.Bone();
  legFL.name = 'DogLegFL';
  legFL.position.set(-legX, -0.04, legZ);

  const legFR = new THREE.Bone();
  legFR.name = 'DogLegFR';
  legFR.position.set(legX, -0.04, legZ);

  const legBL = new THREE.Bone();
  legBL.name = 'DogLegBL';
  legBL.position.set(-legX, -0.04, -legZ);

  const legBR = new THREE.Bone();
  legBR.name = 'DogLegBR';
  legBR.position.set(legX, -0.04, -legZ);

  bodyBone.add(headBone, tailBone, legFL, legFR, legBL, legBR);
  root.add(bodyBone);

  // Leather collar + shiny brass tag parented to DogBody (omit on Pomeranian so the fluffy cream mane shines)
  if (!isPom) {
    const collarMat = new THREE.MeshStandardMaterial({ color: opts.collarHex, roughness: 0.45 });
    const tagMat = new THREE.MeshStandardMaterial({ color: '#FACC15', metalness: 0.8, roughness: 0.25 });
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.022, 6, 14), collarMat);
    collar.rotation.x = Math.PI * 0.38;
    collar.position.set(0, 0.08, 0.25);
    const tag = new THREE.Mesh(getOrBuildSdfAnimalOrbGeo(0.024, 9), tagMat);
    tag.position.set(0, -0.02, 0.33);
    bodyBone.add(collar, tag);
  }

  // Glossy dark eyes + specular catchlights parented to DogHead
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(isPom ? 0.024 : 0.023, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.008, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfDogEyeMat);
    eye.position.set(side * (isPom ? 0.058 : 0.068), isPom ? 0.026 : 0.035, isPom ? 0.118 : 0.105);
    const spec = new THREE.Mesh(specGeo, sharedSdfDogSpecMat);
    spec.position.set(side * 0.006, 0.007, 0.018);
    eye.add(spec);
    headBone.add(eye);
  }

  // Smiling happy pink Pomeranian tongue peeking from beneath the cream muzzle
  let tongueMesh: THREE.Mesh | undefined;
  if (isPom) {
    tongueMesh = new THREE.Mesh(getOrBuildSdfAnimalOrbGeo(0.02, 9), sharedSdfDogTongueMat);
    tongueMesh.scale.set(1.05, 0.55, 1.25);
    tongueMesh.rotation.x = 0.28;
    tongueMesh.position.set(0, -0.064, 0.138);
    headBone.add(tongueMesh);
  }

  const skinnedMesh = new THREE.SkinnedMesh(dogGeo, sharedSdfDogMat);
  skinnedMesh.name = 'OrganicSdfVillageDog';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  root.add(skinnedMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([
    bodyBone,
    headBone,
    tailBone,
    legFL,
    legFR,
    legBL,
    legBR,
  ]);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);

  root.userData.wanderingDog = {
    headPivot: headBone as unknown as THREE.Group,
    tailPivot: tailBone as unknown as THREE.Group,
    legFL: legFL as unknown as THREE.Group,
    legFR: legFR as unknown as THREE.Group,
    legBL: legBL as unknown as THREE.Group,
    legBR: legBR as unknown as THREE.Group,
    tongueMesh,
    phase: opts.phase,
  };
  return root;
}




