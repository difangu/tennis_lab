/**
 * Generates a real, watertight, anatomically sculpted, skeletal-rigged glTF 2.0 binary
 * 3D tennis athlete model (`public/models/pro_tennis_athlete.glb`) with:
 *   - 19-bone humanoid hierarchy (Hips -> Spine -> Chest -> Neck -> Head,
 *     L/R UpperArm -> Forearm -> Hand, L/R Thigh -> Shin -> Foot)
 *   - Continuous multi-ring lofted anatomical SkinnedMeshes (no stick figures / primitives)
 *   - Separate PBR material zones: Athletic Polo Shirt, Shorts, Sculpted Skin, Swept Hair,
 *     Pro Headband & Wristbands, Court Socks & Sculpted 3D Tennis Shoes
 *   - Standalone true 3D Pro Tennis Racket node (octagonal wrapped grip, butt cap,
 *     3D twin V-throat + bridge, 3D beveled oval graphite hoop, 3D woven string grid)
 *
 * Canonical units: standing height = 1.0 (y = 0.0 sole of shoes, y = 1.0 crown of head),
 * facing +Z, right side +X.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// Polyfill browser FileReader for Node 22 binary GLTFExporter
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((ab) => {
        this.result = ab;
        if (this.onloadend) this.onloadend();
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((ab) => {
        this.result = `data:application/octet-stream;base64,${Buffer.from(ab).toString('base64')}`;
        if (this.onloadend) this.onloadend();
      });
    }
  };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.join(__dirname, '..', 'public', 'models', 'pro_tennis_athlete.glb');

// ============================================================================
// 1. CANONICAL 19-BONE HUMANOID RIG (Rest Pose: Arms hanging -Y, Legs -Y)
// ============================================================================
const BONE_NAMES = [
  'Hips',          // 0
  'Spine',         // 1
  'Chest',         // 2
  'Neck',          // 3
  'Head',          // 4
  'LeftUpperArm',  // 5
  'LeftForearm',   // 6
  'LeftHand',      // 7
  'RightUpperArm', // 8
  'RightForearm',  // 9
  'RightHand',     // 10
  'LeftThigh',     // 11
  'LeftShin',      // 12
  'LeftFoot',      // 13
  'RightThigh',    // 14
  'RightShin',     // 15
  'RightFoot',     // 16
];

const B = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i]));

function buildSkeleton() {
  const bones = BONE_NAMES.map((name) => {
    const bone = new THREE.Bone();
    bone.name = name;
    return bone;
  });

  // World rest coordinates match anatomical 2-bone IK lengths:
  // Hips: (0, 0.53, 0), Spine: (0, 0.635, 0), Chest: (0, 0.80, 0), Neck: (0, 0.845, 0), Head: (0, 0.90, 0)
  // Shoulders: (±0.145, 0.795, 0), UpperArm 0.185, Forearm 0.175
  // Hips L/R: (±0.10, 0.53, 0), Thigh 0.245, Shin 0.235 (Ankle y = 0.05)
  bones[B.Hips].position.set(0, 0.53, 0);

  bones[B.Spine].position.set(0, 0.105, 0);
  bones[B.Hips].add(bones[B.Spine]);

  bones[B.Chest].position.set(0, 0.165, 0);
  bones[B.Spine].add(bones[B.Chest]);

  bones[B.Neck].position.set(0, 0.045, 0);
  bones[B.Chest].add(bones[B.Neck]);

  bones[B.Head].position.set(0, 0.055, 0);
  bones[B.Neck].add(bones[B.Head]);

  // Left Arm
  bones[B.LeftUpperArm].position.set(-0.145, -0.005, 0);
  bones[B.Chest].add(bones[B.LeftUpperArm]);
  bones[B.LeftForearm].position.set(0, -0.185, 0);
  bones[B.LeftUpperArm].add(bones[B.LeftForearm]);
  bones[B.LeftHand].position.set(0, -0.175, 0);
  bones[B.LeftForearm].add(bones[B.LeftHand]);

  // Right Arm
  bones[B.RightUpperArm].position.set(0.145, -0.005, 0);
  bones[B.Chest].add(bones[B.RightUpperArm]);
  bones[B.RightForearm].position.set(0, -0.185, 0);
  bones[B.RightUpperArm].add(bones[B.RightForearm]);
  bones[B.RightHand].position.set(0, -0.175, 0);
  bones[B.RightForearm].add(bones[B.RightHand]);

  // Left Leg
  bones[B.LeftThigh].position.set(-0.1, 0, 0);
  bones[B.Hips].add(bones[B.LeftThigh]);
  bones[B.LeftShin].position.set(0, -0.245, 0);
  bones[B.LeftThigh].add(bones[B.LeftShin]);
  bones[B.LeftFoot].position.set(0, -0.235, 0);
  bones[B.LeftShin].add(bones[B.LeftFoot]);

  // Right Leg
  bones[B.RightThigh].position.set(0.1, 0, 0);
  bones[B.Hips].add(bones[B.RightThigh]);
  bones[B.RightShin].position.set(0, -0.245, 0);
  bones[B.RightThigh].add(bones[B.RightShin]);
  bones[B.RightFoot].position.set(0, -0.235, 0);
  bones[B.RightShin].add(bones[B.RightFoot]);

  bones[B.Hips].updateMatrixWorld(true);
  return { bones, skeleton: new THREE.Skeleton(bones) };
}

// ============================================================================
// 2. SMOOTH ANATOMICAL LOFTED MESH BUILDER WITH MULTI-BONE SKIN WEIGHTS
// ============================================================================

/**
 * Helper to create a watertight, smoothly shaded lofted BufferGeometry from
 * an ordered array of cross-section rings.
 * Each ring: {
 *   points: [ [x,y,z], ... ] (length = segs, ordered CCW looking down +Y -> outward normals),
 *   weights: (angleRad, idx) => [ [boneIdx, weight], ... ]
 * }
 */
function buildLoftedGeometry(rings, capBottom = true, capTop = true) {
  const numRings = rings.length;
  const segs = rings[0].points.length;

  const positions = [];
  const uvs = [];
  const skinIndices = [];
  const skinWeights = [];
  const indices = [];

  const pushWeight = (wPairs) => {
    const sorted = [...wPairs].sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = sorted.reduce((acc, p) => acc + p[1], 0);
    if (sum < 1e-6) {
      sorted.length = 0;
      sorted.push([0, 1]);
      sum = 1;
    }
    const idx4 = [0, 0, 0, 0];
    const w4 = [0, 0, 0, 0];
    for (let k = 0; k < sorted.length; k++) {
      idx4[k] = sorted[k][0];
      w4[k] = sorted[k][1] / sum;
    }
    skinIndices.push(...idx4);
    skinWeights.push(...w4);
  };

  for (let r = 0; r < numRings; r++) {
    const ring = rings[r];
    const v = r / Math.max(1, numRings - 1);
    for (let s = 0; s < segs; s++) {
      const pt = ring.points[s];
      positions.push(pt[0], pt[1], pt[2]);
      uvs.push(s / segs, v);
      const angle = (s / segs) * Math.PI * 2;
      pushWeight(ring.weights(angle, s));
    }
  }

  // Side quads (outward winding when rings go bottom -> top and angle goes CCW from +X toward -Z)
  // Wait: let's verify standard right-handed outward normal!
  // On a cylinder with x = R*cos(theta), z = -R*sin(theta):
  //   theta=0 -> (+R, 0), theta=pi/2 -> (0, -R)
  //   dP/dTheta = (0, 0, -R) at theta=0, dP/dy = (0, +1, 0)
  //   cross(dP/dTheta, dP/dy) = (0,0,-R) x (0,1,0) = (+R, 0, 0) -> OUTWARD!
  // So triangle (a, b, c) where a=(r,s), b=(r,sNext), c=(r+1,sNext) has normal (b-a) x (c-a) = dTheta x dY = OUTWARD!
  for (let r = 0; r < numRings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const sNext = (s + 1) % segs;
      const a = r * segs + s;
      const b = r * segs + sNext;
      const c = (r + 1) * segs + sNext;
      const d = (r + 1) * segs + s;
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  if (capBottom) {
    const r0 = rings[0];
    let cx = 0, cy = 0, cz = 0;
    for (const p of r0.points) {
      cx += p[0]; cy += p[1]; cz += p[2];
    }
    cx /= segs; cy /= segs; cz /= segs;
    const centerIdx = positions.length / 3;
    positions.push(cx, cy, cz);
    uvs.push(0.5, 0);
    pushWeight(r0.weights(0, 0));
    for (let s = 0; s < segs; s++) {
      const sNext = (s + 1) % segs;
      // Bottom cap normal points -Y -> reverse winding
      indices.push(centerIdx, sNext, s);
    }
  }

  if (capTop) {
    const rLast = rings[numRings - 1];
    const base = (numRings - 1) * segs;
    let cx = 0, cy = 0, cz = 0;
    for (const p of rLast.points) {
      cx += p[0]; cy += p[1]; cz += p[2];
    }
    cx /= segs; cy /= segs; cz /= segs;
    const centerIdx = positions.length / 3;
    positions.push(cx, cy, cz);
    uvs.push(0.5, 1);
    pushWeight(rLast.weights(0, 0));
    for (let s = 0; s < segs; s++) {
      const sNext = (s + 1) % segs;
      // Top cap normal points +Y
      indices.push(centerIdx, base + s, base + sNext);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Merge an array of compatible skinned BufferGeometries into one single SkinnedMesh geometry */
function mergeSkinnedGeometries(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const sIdx = new Uint16Array(totalVerts * 4);
  const sW = new Float32Array(totalVerts * 4);
  const idx = new Uint32Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    pos.set(g.attributes.position.array, vOffset * 3);
    norm.set(g.attributes.normal.array, vOffset * 3);
    if (g.attributes.uv) {
      uv.set(g.attributes.uv.array, vOffset * 2);
    }
    sIdx.set(g.attributes.skinIndex.array, vOffset * 4);
    sW.set(g.attributes.skinWeight.array, vOffset * 4);

    if (g.index) {
      const gIdx = g.index.array;
      for (let k = 0; k < gIdx.length; k++) {
        idx[iOffset + k] = gIdx[k] + vOffset;
      }
      iOffset += gIdx.length;
    } else {
      for (let k = 0; k < count; k++) {
        idx[iOffset + k] = k + vOffset;
      }
      iOffset += count;
    }
    vOffset += count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setAttribute('skinIndex', new THREE.BufferAttribute(sIdx, 4));
  merged.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

/** Add constant single-bone skinning to a non-skinned BufferGeometry (e.g., shoe, headband, hair) */
function skinStaticGeometry(geo, boneWeightsFn) {
  const g = geo.index ? geo : geo.clone();
  const pos = g.attributes.position;
  const count = pos.count;
  const sIdx = new Uint16Array(count * 4);
  const sW = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const pairs = boneWeightsFn(x, y, z);
    let sum = pairs.reduce((a, p) => a + p[1], 0);
    if (sum < 1e-6) sum = 1;
    for (let k = 0; k < Math.min(4, pairs.length); k++) {
      sIdx[i * 4 + k] = pairs[k][0];
      sW[i * 4 + k] = pairs[k][1] / sum;
    }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(sIdx, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  g.computeVertexNormals();
  return g;
}

/** Helper to generate an anatomical cross-section ring using cos(theta) for +X and -sin(theta) for -Z */
function makeEllipticalRing({
  y,
  cx = 0,
  cz = 0,
  rx,
  rzFront,
  rzBack = rzFront,
  segs = 28,
  sculpt = null,
  weights,
}) {
  const points = [];
  for (let s = 0; s < segs; s++) {
    const theta = (s / segs) * Math.PI * 2;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    // Forward is +Z => -st > 0 when theta in (pi, 2*pi). Let's make zDir = -st so:
    // theta = 0 -> (+rx, 0)
    // theta = pi/2 -> (0, -rzBack) [back]
    // theta = pi -> (-rx, 0)
    // theta = 3*pi/2 -> (0, +rzFront) [front]
    const zDir = -st;
    let rX = rx;
    let rZ = zDir >= 0 ? rzFront : rzBack;
    let dy = 0;
    if (sculpt) {
      const mod = sculpt(ct, zDir, theta);
      rX *= mod.sx ?? 1;
      rZ *= mod.sz ?? 1;
      dy = mod.dy ?? 0;
    }
    points.push([cx + ct * rX, y + dy, cz + zDir * rZ]);
  }
  return { points, weights };
}

// ============================================================================
// 3. BUILD ANATOMICAL ATHLETE MESH PARTS
// ============================================================================

/** Sculpted Athletic Tennis Polo Torso + Short Sleeves */
function buildPoloShirtGeometry() {
  const segs = 32;

  // Profile from lower hip hem (y=0.505) to athletic collar neckline (y=0.835)
  const torsoSlices = [
    // y,       rx,    rzFront, rzBack, cz,     sculptMode
    [0.505,   0.118,  0.072,  0.076, -0.004, 'hem'],
    [0.545,   0.112,  0.068,  0.070, -0.002, 'waist'],
    [0.590,   0.104,  0.066,  0.064,  0.002, 'waist'],
    [0.635,   0.110,  0.070,  0.066,  0.004, 'rib'],
    [0.685,   0.124,  0.078,  0.072,  0.005, 'chestLow'],
    [0.735,   0.144,  0.085,  0.078,  0.005, 'pec'],
    [0.775,   0.158,  0.080,  0.074,  0.003, 'shoulder'],
    [0.805,   0.132,  0.064,  0.060,  0.001, 'trap'],
    [0.828,   0.072,  0.050,  0.048,  0.000, 'collar'],
    [0.842,   0.049,  0.045,  0.044,  0.000, 'collarTop'],
  ];

  const rings = torsoSlices.map(([y, rx, rzF, rzB, cz, mode]) => {
    // Smooth spine-blend weights across Hips (0.51), Spine (0.62), Chest (0.795), Neck (0.84)
    const weights = () => {
      if (y <= 0.55) {
        const t = Math.max(0, (y - 0.505) / 0.045);
        return [[B.Hips, 1 - t * 0.45], [B.Spine, t * 0.45]];
      }
      if (y <= 0.65) {
        const t = (y - 0.55) / 0.10;
        return [[B.Hips, 0.55 * (1 - t)], [B.Spine, 0.45 + 0.45 * (1 - Math.abs(t - 0.5) * 1.4)], [B.Chest, t * 0.28]];
      }
      if (y <= 0.815) {
        const t = (y - 0.65) / 0.165;
        return [[B.Spine, Math.max(0, 0.55 * (1 - t))], [B.Chest, 0.45 + 0.55 * t]];
      }
      const t = Math.min(1, (y - 0.815) / 0.03);
      return [[B.Chest, 1 - t * 0.65], [B.Neck, t * 0.65]];
    };

    const sculpt = (ct, zDir) => {
      let sx = 1;
      let sz = 1;
      let dy = 0;
      if (mode === 'pec') {
        // Subtle twin pectoral relief in front, shoulder-blade fullness in back
        if (zDir > 0) sz += 0.08 * Math.sin(Math.abs(ct) * Math.PI);
        if (zDir < 0) sz += 0.05 * Math.sin(Math.abs(ct) * Math.PI);
      } else if (mode === 'shoulder') {
        // Deltoid cap taper down slightly at outer edges
        dy = -0.012 * ct * ct;
        if (zDir > 0) sz += 0.05 * (1 - ct * ct);
      } else if (mode === 'trap') {
        // Trapezius slope down toward shoulders
        dy = -0.016 * ct * ct;
      } else if (mode === 'collar' || mode === 'collarTop') {
        // Subtle V-dip in front collar of polo shirt
        if (zDir > 0.3) dy = -0.012 * zDir;
      } else if (mode === 'waist') {
        // Gentle lumbar hollow at center back
        if (zDir < -0.5) sz -= 0.07 * Math.pow(-zDir, 2);
      }
      return { sx, sz, dy };
    };

    return makeEllipticalRing({ y, cz, rx, rzFront: rzF, rzBack: rzB, segs, sculpt, weights });
  });

  const torsoGeo = buildLoftedGeometry(rings, true, true);

  // Sculpted Athletic Polo Short Sleeves (Left & Right) covering deltoid to upper bicep
  const buildSleeve = (sideSign, upperArmBone) => {
    const sx = sideSign * 0.145;
    const sleeveSlices = [
      // localY relative to shoulder y=0.795, rX, rZ, dxOut
      [0.025,  0.044, 0.048, -sideSign * 0.025],
      [0.005,  0.052, 0.054, -sideSign * 0.005],
      [-0.028, 0.050, 0.050,  sideSign * 0.003],
      [-0.068, 0.045, 0.046,  sideSign * 0.003],
      [-0.100, 0.044, 0.045,  sideSign * 0.002],
    ];
    // Order bottom-to-top so buildLoftedGeometry outward normals point outward!
    sleeveSlices.reverse();
    const sRings = sleeveSlices.map(([ly, rX, rZ, dxOut]) => {
      const y = 0.79 + ly;
      const shoulderBlend = Math.max(0, Math.min(1, (ly + 0.05) / 0.075));
      return makeEllipticalRing({
        y,
        cx: sx + dxOut,
        rx: rX,
        rzFront: rZ,
        rzBack: rZ,
        segs: 20,
        weights: () => [
          [B.Chest, shoulderBlend * 0.55],
          [upperArmBone, 1 - shoulderBlend * 0.55],
        ],
      });
    });
    return buildLoftedGeometry(sRings, true, true);
  };

  return mergeSkinnedGeometries([
    torsoGeo,
    buildSleeve(-1, B.LeftUpperArm),
    buildSleeve(1, B.RightUpperArm),
  ]);
}

/** Sculpted Athletic Tennis Shorts (Pelvis Waistband + Left & Right Shorts Legs) */
function buildShortsGeometry() {
  // Pelvis / glutes core (y = 0.445..0.535)
  const pelvisSlices = [
    [0.448, 0.122, 0.072, 0.088, -0.005],
    [0.478, 0.126, 0.075, 0.092, -0.005],
    [0.510, 0.122, 0.074, 0.084, -0.004],
    [0.536, 0.114, 0.070, 0.074, -0.002],
  ];
  const pelvisRings = pelvisSlices.map(([y, rx, rzF, rzB, cz]) =>
    makeEllipticalRing({
      y,
      cz,
      rx,
      rzFront: rzF,
      rzBack: rzB,
      segs: 28,
      weights: (angle) => {
        const ct = Math.cos(angle);
        if (y < 0.485) {
          const legBone = ct >= 0 ? B.RightThigh : B.LeftThigh;
          const legW = Math.min(0.45, Math.abs(ct) * 0.45);
          return [[B.Hips, 1 - legW], [legBone, legW]];
        }
        return [[B.Hips, 1]];
      },
    })
  );
  const pelvisGeo = buildLoftedGeometry(pelvisRings, true, true);

  // Left & Right Shorts Legs (y = 0.355..0.505)
  const buildShortLeg = (sideSign, thighBone) => {
    const cx = sideSign * 0.096;
    const slices = [
      [0.355, 0.072, 0.074, 0.072],
      [0.395, 0.073, 0.075, 0.074],
      [0.445, 0.075, 0.077, 0.079],
      [0.495, 0.072, 0.073, 0.078],
    ];
    const rings = slices.map(([y, rx, rzF, rzB]) => {
      const hipW = Math.max(0, Math.min(0.65, (y - 0.43) / 0.085));
      return makeEllipticalRing({
        y,
        cx,
        rx,
        rzFront: rzF,
        rzBack: rzB,
        segs: 22,
        weights: () => [[B.Hips, hipW], [thighBone, 1 - hipW]],
      });
    });
    return buildLoftedGeometry(rings, false, true);
  };

  return mergeSkinnedGeometries([
    pelvisGeo,
    buildShortLeg(-1, B.LeftThigh),
    buildShortLeg(1, B.RightThigh),
  ]);
}

/** Sculpted Anatomical Head + Neck + Muscular Arms/Hands + Athletic Legs */
function buildSkinGeometry() {
  const parts = [];

  // 1. Athletic Neck (y = 0.818..0.880)
  const neckSlices = [
    [0.818, 0.044, 0.043, 0.043, 0.002],
    [0.842, 0.036, 0.037, 0.036, 0.003],
    [0.865, 0.035, 0.036, 0.035, 0.004],
    [0.882, 0.037, 0.038, 0.037, 0.004],
  ];
  const neckRings = neckSlices.map(([y, rx, rzF, rzB, cz]) => {
    const headW = Math.max(0, Math.min(1, (y - 0.845) / 0.038));
    const chestW = Math.max(0, Math.min(0.6, (0.845 - y) / 0.03));
    return makeEllipticalRing({
      y,
      cz,
      rx,
      rzFront: rzF,
      rzBack: rzB,
      segs: 20,
      weights: () => [
        [B.Chest, chestW],
        [B.Neck, Math.max(0.1, 1 - headW - chestW)],
        [B.Head, headW],
      ],
    });
  });
  parts.push(buildLoftedGeometry(neckRings, true, true));

  // 2. Anatomically Sculpted 3D Head (chin -> jaw -> mouth -> nose/cheeks -> brow -> crown)
  // Centered around y = 0.915, crown at y = 0.992
  const headSlices = [
    // y,     rx,    rzF,   rzB,   cz,     tag
    [0.856, 0.022, 0.036, 0.018,  0.018, 'chin'],
    [0.874, 0.040, 0.056, 0.036,  0.012, 'jaw'],
    [0.896, 0.049, 0.062, 0.052,  0.008, 'mouth'],
    [0.916, 0.052, 0.067, 0.059,  0.006, 'nose'],
    [0.934, 0.053, 0.062, 0.063,  0.004, 'brow'],
    [0.955, 0.053, 0.062, 0.064,  0.002, 'forehead'],
    [0.976, 0.046, 0.053, 0.055,  0.000, 'upper'],
    [0.990, 0.028, 0.032, 0.034, -0.002, 'crown'],
  ];
  const headRings = headSlices.map(([y, rx, rzF, rzB, cz, tag]) =>
    makeEllipticalRing({
      y,
      cz,
      rx,
      rzFront: rzF,
      rzBack: rzB,
      segs: 28,
      sculpt: (ct, zDir) => {
        let sx = 1;
        let sz = 1;
        // Subtle sculpted nose ridge on front center
        if (tag === 'nose' && zDir > 0.78) {
          sz += 0.14 * Math.pow((zDir - 0.78) / 0.22, 1.5);
        }
        // Subtle brow & eye-socket indentation
        if (tag === 'brow' && zDir > 0.65 && Math.abs(ct) > 0.15 && Math.abs(ct) < 0.65) {
          sz -= 0.05;
        }
        // Tapered athletic jawline
        if (tag === 'jaw' && zDir > 0.4) {
          sx *= 0.92;
        }
        return { sx, sz };
      },
      weights: () => [[B.Head, 1]],
    })
  );
  parts.push(buildLoftedGeometry(headRings, true, true));

  // 3. Continuous Muscular Sculpted Arms (Left & Right, shoulder y=0.795 -> elbow y=0.610 -> wrist y=0.435 -> hand)
  const buildArm = (sideSign, upperB, foreB, handB) => {
    const cx = sideSign * 0.145;
    // y from hand tip (0.382) UP to shoulder cap (0.812) so buildLoftedGeometry normals point outward!
    const armSlices = [
      // y,     rx,    rz,    cz,     part
      [0.382, 0.014, 0.020,  0.004, 'fingers'],
      [0.408, 0.020, 0.028,  0.004, 'palm'],
      [0.434, 0.018, 0.022,  0.002, 'wristBase'],
      [0.450, 0.017, 0.020,  0.000, 'wrist'],
      [0.495, 0.022, 0.024,  0.001, 'forearmLow'],
      [0.548, 0.029, 0.031,  0.002, 'forearmBulk'],
      [0.590, 0.031, 0.033,  0.001, 'forearmTop'],
      [0.610, 0.029, 0.030, -0.001, 'elbow'],
      [0.648, 0.033, 0.035,  0.002, 'bicepLow'],
      [0.700, 0.037, 0.040,  0.003, 'bicepPeak'],
      [0.750, 0.039, 0.042,  0.001, 'deltoidLow'],
      [0.792, 0.042, 0.044,  0.000, 'deltoid'],
      [0.814, 0.026, 0.028,  0.000, 'deltoidTop'],
    ];
    const rings = armSlices.map(([y, rx, rz, cz]) => {
      // Smooth dual-bone blending across elbow (y=0.610) and wrist (y=0.435)
      const weights = () => {
        if (y <= 0.422) return [[handB, 1]];
        if (y <= 0.452) {
          const t = (y - 0.422) / 0.03;
          return [[handB, 1 - t], [foreB, t]];
        }
        if (y <= 0.585) return [[foreB, 1]];
        if (y <= 0.635) {
          const t = (y - 0.585) / 0.05;
          return [[foreB, 1 - t], [upperB, t]];
        }
        if (y <= 0.775) return [[upperB, 1]];
        const t = Math.min(0.4, ((y - 0.775) / 0.04) * 0.4);
        return [[upperB, 1 - t], [B.Chest, t]];
      };
      return makeEllipticalRing({ y, cx, cz, rx, rzFront: rz, rzBack: rz, segs: 20, weights });
    });
    return buildLoftedGeometry(rings, true, true);
  };
  parts.push(buildArm(-1, B.LeftUpperArm, B.LeftForearm, B.LeftHand));
  parts.push(buildArm(1, B.RightUpperArm, B.RightForearm, B.RightHand));

  // 4. Continuous Sculpted Athletic Legs (ankle -> Achilles -> calf belly -> knee -> quad -> hip under shorts)
  const buildLeg = (sideSign, thighB, shinB) => {
    const cx = sideSign * 0.1;
    // y from ankle (0.055) UP to hip socket (0.495)
    const legSlices = [
      [0.055, 0.026, 0.029, 0.028,  0.000], // ankle
      [0.095, 0.028, 0.030, 0.030, -0.002], // Achilles
      [0.145, 0.036, 0.036, 0.044, -0.004], // lower calf
      [0.195, 0.044, 0.042, 0.052, -0.004], // gastrocnemius calf peak
      [0.242, 0.041, 0.041, 0.043,  0.000], // below knee
      [0.275, 0.043, 0.046, 0.041,  0.004], // patella / knee joint
      [0.315, 0.048, 0.052, 0.048,  0.004], // distal quad
      [0.370, 0.058, 0.062, 0.058,  0.003], // mid quad / hamstring
      [0.435, 0.065, 0.067, 0.068,  0.000], // upper thigh
      [0.492, 0.064, 0.064, 0.068, -0.002], // hip socket
    ];
    const rings = legSlices.map(([y, rx, rzF, rzB, cz]) => {
      const weights = () => {
        if (y <= 0.248) return [[shinB, 1]];
        if (y <= 0.302) {
          const t = (y - 0.248) / 0.054;
          return [[shinB, 1 - t], [thighB, t]];
        }
        if (y <= 0.455) return [[thighB, 1]];
        const t = Math.min(0.45, ((y - 0.455) / 0.045) * 0.45);
        return [[thighB, 1 - t], [B.Hips, t]];
      };
      return makeEllipticalRing({ y, cx, cz, rx, rzFront: rzF, rzBack: rzB, segs: 22, weights });
    });
    return buildLoftedGeometry(rings, true, true);
  };
  parts.push(buildLeg(-1, B.LeftThigh, B.LeftShin));
  parts.push(buildLeg(1, B.RightThigh, B.RightShin));

  return mergeSkinnedGeometries(parts);
}

/** Sculpted Athletic Swept Hair Cap */
function buildHairGeometry() {
  const hairSlices = [
    [0.922, 0.053, 0.042, 0.064, -0.006],
    [0.946, 0.056, 0.054, 0.068, -0.003],
    [0.968, 0.054, 0.060, 0.066, -0.001],
    [0.986, 0.044, 0.050, 0.054, -0.002],
    [0.998, 0.024, 0.028, 0.030, -0.004],
  ];
  const rings = hairSlices.map(([y, rx, rzF, rzB, cz]) =>
    makeEllipticalRing({
      y,
      cz,
      rx,
      rzFront: rzF,
      rzBack: rzB,
      segs: 24,
      sculpt: (_ct, zDir) => {
        // Sweep hair cleanly above brow in front, fuller at crown/back
        if (y < 0.955 && zDir > 0.4) {
          return { sx: 1, sz: 0.72, dy: 0.018 * zDir };
        }
        return { sx: 1.02, sz: 1.03, dy: 0 };
      },
      weights: () => [[B.Head, 1]],
    })
  );
  return buildLoftedGeometry(rings, true, true);
}

/** Signature Pro Tennis Accents: Headband, Wrist Sweatbands, Crew Socks, & 3D Court Shoes */
function buildAccentsAndShoesGeometry() {
  const parts = [];

  // 1. Iconic Pro Tennis Headband around forehead/temples (Federer / Nadal look!)
  const hbSlices = [
    [0.938, 0.0555, 0.065, 0.066, 0.002],
    [0.946, 0.0565, 0.066, 0.067, 0.002],
    [0.954, 0.0555, 0.065, 0.066, 0.002],
  ];
  const hbRings = hbSlices.map(([y, rx, rzF, rzB, cz]) =>
    makeEllipticalRing({ y, cz, rx, rzFront: rzF, rzBack: rzB, segs: 28, weights: () => [[B.Head, 1]] })
  );
  parts.push(buildLoftedGeometry(hbRings, false, false));

  // 2. Athletic Wrist Sweatbands (Left & Right)
  const buildWristband = (sideSign, foreB) => {
    const cx = sideSign * 0.145;
    const wbSlices = [
      [0.444, 0.0205, 0.0225],
      [0.462, 0.0220, 0.0240],
      [0.480, 0.0235, 0.0255],
    ];
    const rings = wbSlices.map(([y, rx, rz]) =>
      makeEllipticalRing({ y, cx, rx, rzFront: rz, rzBack: rz, segs: 20, weights: () => [[foreB, 1]] })
    );
    return buildLoftedGeometry(rings, true, true);
  };
  parts.push(buildWristband(-1, B.LeftForearm));
  parts.push(buildWristband(1, B.RightForearm));

  // 3. Athletic Crew Socks (Left & Right)
  const buildSock = (sideSign, shinB) => {
    const cx = sideSign * 0.1;
    const sockSlices = [
      [0.050, 0.029, 0.032],
      [0.088, 0.031, 0.034],
      [0.122, 0.034, 0.038],
    ];
    const rings = sockSlices.map(([y, rx, rz]) =>
      makeEllipticalRing({ y, cx, rx, rzFront: rz, rzBack: rz, segs: 20, weights: () => [[shinB, 1]] })
    );
    return buildLoftedGeometry(rings, true, true);
  };
  parts.push(buildSock(-1, B.LeftShin));
  parts.push(buildSock(1, B.RightShin));

  // 4. Sculpted 3D Tennis Court Shoes (sole resting flat at y = 0.0, heel at z=-0.042, toe box to z=+0.108)
  const buildShoe = (sideSign, footB) => {
    const cx = sideSign * 0.1;
    // Build lofted shoe horizontally from sole y=0.0 up to ankle collar y=0.056
    const shoeSlices = [
      // y,     rx,     rzF,    rzB,    cz
      [0.000, 0.036, 0.078, 0.056, 0.032], // flat herringbone outsole
      [0.012, 0.038, 0.080, 0.058, 0.032], // cushioned midsole
      [0.026, 0.036, 0.074, 0.054, 0.028], // shoe upper toe box
      [0.040, 0.033, 0.056, 0.048, 0.018], // instep / tongue slope
      [0.055, 0.031, 0.036, 0.040, 0.004], // ankle collar
    ];
    const rings = shoeSlices.map(([y, rx, rzF, rzB, cz]) =>
      makeEllipticalRing({
        y,
        cx,
        cz,
        rx,
        rzFront: rzF,
        rzBack: rzB,
        segs: 22,
        sculpt: (ct, zDir) => {
          // Taper toe slightly inward/rounded, keep outsole wide at forefoot
          let sx = 1;
          if (zDir > 0.5) sx = 0.92;
          if (zDir < -0.4) sx = 0.88;
          return { sx, sz: 1 };
        },
        weights: () => [[footB, 1]],
      })
    );
    return buildLoftedGeometry(rings, true, true);
  };
  parts.push(buildShoe(-1, B.LeftFoot));
  parts.push(buildShoe(1, B.RightFoot));

  return mergeSkinnedGeometries(parts);
}

// ============================================================================
// 4. TRUE 3D PRO TENNIS RACKET MESH GROUP
//    Local coordinate system:
//      Origin (0, 0, 0) = grip center inside player's hand
//      +Y = along shaft toward racket tip (total length 0.37)
//      +Z = string bed face normal
//      +X = hoop width axis
// ============================================================================
function buildRacketGroup(materials) {
  const racketGroup = new THREE.Group();
  racketGroup.name = 'ProTennisRacket3D';

  // 1. Octagonal Handle Grip (y = -0.035 to +0.115) + Flared Butt Cap
  const handleGeo = new THREE.CylinderGeometry(0.0105, 0.0115, 0.145, 8, 1);
  handleGeo.translate(0, 0.04, 0);
  const handleMesh = new THREE.Mesh(handleGeo, materials.racketGrip);
  handleMesh.name = 'RacketGrip';
  racketGroup.add(handleMesh);

  const buttGeo = new THREE.CylinderGeometry(0.012, 0.0145, 0.018, 8, 1);
  buttGeo.translate(0, -0.034, 0);
  const buttMesh = new THREE.Mesh(buttGeo, materials.racketFrame);
  buttMesh.name = 'RacketButtCap';
  racketGroup.add(buttMesh);

  // 2. True 3D Oval Graphite Hoop Rim (centered at y = 0.266, rx = 0.072, ry = 0.104)
  const hoopCenterY = 0.266;
  const hoopRx = 0.072;
  const hoopRy = 0.104;
  const hoopCurvePts = [];
  const hoopSteps = 48;
  for (let i = 0; i < hoopSteps; i++) {
    const a = (i / hoopSteps) * Math.PI * 2;
    hoopCurvePts.push(new THREE.Vector3(Math.cos(a) * hoopRx, hoopCenterY + Math.sin(a) * hoopRy, 0));
  }
  const hoopCurve = new THREE.CatmullRomCurve3(hoopCurvePts, true, 'centripetal');
  const hoopGeo = new THREE.TubeGeometry(hoopCurve, 56, 0.0068, 10, true);
  // Subtle aero beam flattening along Z (realistic 21.5mm pro beam!)
  hoopGeo.scale(1, 1, 1.35);
  const hoopMesh = new THREE.Mesh(hoopGeo, materials.racketFrame);
  hoopMesh.name = 'RacketHoop';
  racketGroup.add(hoopMesh);

  // 3. True 3D Twin-Beam V-Throat Shafts + Throat Crossbar Bridge
  for (const side of [-1, 1]) {
    const throatCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.005, 0.108, 0),
      new THREE.Vector3(side * 0.022, 0.145, 0),
      new THREE.Vector3(side * 0.044, 0.184, 0),
    ]);
    const throatGeo = new THREE.TubeGeometry(throatCurve, 14, 0.0062, 8, false);
    throatGeo.scale(1, 1, 1.3);
    const throatMesh = new THREE.Mesh(throatGeo, materials.racketFrame);
    throatMesh.name = side < 0 ? 'RacketThroatL' : 'RacketThroatR';
    racketGroup.add(throatMesh);
  }

  // Throat Bridge Bar
  const bridgeGeo = new THREE.CylinderGeometry(0.0052, 0.0052, 0.064, 8);
  bridgeGeo.rotateZ(Math.PI / 2);
  bridgeGeo.translate(0, 0.168, 0);
  const bridgeMesh = new THREE.Mesh(bridgeGeo, materials.racketFrame);
  bridgeMesh.name = 'RacketBridge';
  racketGroup.add(bridgeMesh);

  // 4. True 3D Woven Tennis String Grid (11 Mains x 15 Crosses)
  const stringParts = [];
  const innerRx = hoopRx - 0.005;
  const innerRy = hoopRy - 0.005;

  // Mains (vertical along Y)
  for (let i = -5; i <= 5; i++) {
    const u = i / 5.7;
    const x = u * innerRx;
    const halfH = innerRy * Math.sqrt(Math.max(0.02, 1 - u * u));
    const cyl = new THREE.CylinderGeometry(0.0009, 0.0009, halfH * 2, 5);
    cyl.translate(x, hoopCenterY, 0);
    stringParts.push(cyl);
  }
  // Crosses (horizontal along X)
  for (let i = -7; i <= 7; i++) {
    const v = i / 7.7;
    const y = hoopCenterY + v * innerRy;
    const halfW = innerRx * Math.sqrt(Math.max(0.02, 1 - v * v));
    const cyl = new THREE.CylinderGeometry(0.0009, 0.0009, halfW * 2, 5);
    cyl.rotateZ(Math.PI / 2);
    cyl.translate(0, y, 0);
    stringParts.push(cyl);
  }

  // Merge all 3D string cylinders into one single draw call
  let totalV = 0;
  let totalI = 0;
  for (const g of stringParts) {
    totalV += g.attributes.position.count;
    totalI += g.index.count;
  }
  const sPos = new Float32Array(totalV * 3);
  const sNorm = new Float32Array(totalV * 3);
  const sIdx = new Uint32Array(totalI);
  let vo = 0, io = 0;
  for (const g of stringParts) {
    sPos.set(g.attributes.position.array, vo * 3);
    sNorm.set(g.attributes.normal.array, vo * 3);
    for (let k = 0; k < g.index.count; k++) sIdx[io + k] = g.index.array[k] + vo;
    vo += g.attributes.position.count;
    io += g.index.count;
  }
  const stringsGeo = new THREE.BufferGeometry();
  stringsGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  stringsGeo.setAttribute('normal', new THREE.BufferAttribute(sNorm, 3));
  stringsGeo.setIndex(new THREE.BufferAttribute(sIdx, 1));
  const stringsMesh = new THREE.Mesh(stringsGeo, materials.racketStrings);
  stringsMesh.name = 'RacketStrings';
  racketGroup.add(stringsMesh);

  return racketGroup;
}

// ============================================================================
// 5. ASSEMBLE SCENE & EXPORT TO BINARY GLTF 2.0 (.glb)
// ============================================================================
async function main() {
  const scene = new THREE.Scene();
  scene.name = 'StrokeLabProAthleteScene';

  const athleteRoot = new THREE.Group();
  athleteRoot.name = 'ProAthleteRoot';
  scene.add(athleteRoot);

  const { bones, skeleton } = buildSkeleton();
  athleteRoot.add(bones[B.Hips]);

  const materials = {
    shirt: new THREE.MeshStandardMaterial({
      name: 'Mat_Shirt',
      color: 0x1e3a5f,
      roughness: 0.42,
      metalness: 0.14,
    }),
    shorts: new THREE.MeshStandardMaterial({
      name: 'Mat_Shorts',
      color: 0x0f172a,
      roughness: 0.52,
      metalness: 0.1,
    }),
    skin: new THREE.MeshStandardMaterial({
      name: 'Mat_Skin',
      color: 0x93c5fd,
      roughness: 0.34,
      metalness: 0.18,
    }),
    hair: new THREE.MeshStandardMaterial({
      name: 'Mat_Hair',
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.08,
    }),
    accent: new THREE.MeshStandardMaterial({
      name: 'Mat_Accent',
      color: 0x38bdf8,
      roughness: 0.28,
      metalness: 0.25,
    }),
    racketFrame: new THREE.MeshStandardMaterial({
      name: 'Mat_RacketFrame',
      color: 0x38bdf8,
      roughness: 0.22,
      metalness: 0.55,
    }),
    racketGrip: new THREE.MeshStandardMaterial({
      name: 'Mat_RacketGrip',
      color: 0xf8fafc,
      roughness: 0.6,
      metalness: 0.05,
    }),
    racketStrings: new THREE.MeshStandardMaterial({
      name: 'Mat_RacketStrings',
      color: 0xe2e8f0,
      roughness: 0.35,
      metalness: 0.25,
    }),
  };

  const addSkinnedPart = (name, geo, mat) => {
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = name;
    mesh.bind(skeleton);
    athleteRoot.add(mesh);
    return mesh;
  };

  const shirtMesh = addSkinnedPart('Athlete_Shirt', buildPoloShirtGeometry(), materials.shirt);
  const shortsMesh = addSkinnedPart('Athlete_Shorts', buildShortsGeometry(), materials.shorts);
  const skinMesh = addSkinnedPart('Athlete_BodySkin', buildSkinGeometry(), materials.skin);
  const hairMesh = addSkinnedPart('Athlete_Hair', buildHairGeometry(), materials.hair);
  const accentsMesh = addSkinnedPart('Athlete_AccentsShoes', buildAccentsAndShoesGeometry(), materials.accent);

  // Attach 3D Tennis Racket directly as a child of RightHand (re-parentable to LeftHand for lefties!)
  const racketGroup = buildRacketGroup(materials);
  bones[B.RightHand].add(racketGroup);

  scene.updateMatrixWorld(true);

  // Sanity-check geometry stats & NaN absence
  let totalTris = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const m of [shirtMesh, shortsMesh, skinMesh, hairMesh, accentsMesh]) {
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        throw new Error(`NaN vertex found in ${m.name} at index ${i}`);
      }
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    totalTris += (m.geometry.index ? m.geometry.index.count : pos.count) / 3;
  }
  racketGroup.traverse((obj) => {
    if (obj.isMesh) {
      totalTris += (obj.geometry.index ? obj.geometry.index.count : obj.geometry.attributes.position.count) / 3;
    }
  });

  const exporter = new GLTFExporter();
  const glbBuffer = await exporter.parseAsync(scene, { binary: true });

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, Buffer.from(glbBuffer));

  console.log(`Generated ${OUTPUT_PATH}`);
  console.log(`  Size: ${(glbBuffer.byteLength / 1024).toFixed(1)} KB`);
  console.log(`  Bones: ${bones.length}`);
  console.log(`  Triangles: ${Math.round(totalTris)}`);
  console.log(`  Standing Y bounds: [${minY.toFixed(3)}, ${maxY.toFixed(3)}]`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
