import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  CameraRegistration,
  ProCoachId,
  ProGhostSample,
  ProSwingPathSample,
  Vec3,
} from './proGhostModels';

const MODEL_URL = '/models/pro_tennis_athlete.glb';

interface CoachVisualPalette {
  shirt: number;
  shorts: number;
  skin: number;
  hair: number;
  accent: number;
  rim: number;
  racketFrame: number;
  shoulderScale: number;
  armScale: number;
  legScale: number;
}

const COACH_PALETTES: Record<ProCoachId, CoachVisualPalette> = {
  federer: {
    shirt: 0x16324f,
    shorts: 0x0f172a,
    skin: 0x9ec5e8,
    hair: 0x243447,
    accent: 0x38bdf8,
    rim: 0x7dd3fc,
    racketFrame: 0x38bdf8,
    shoulderScale: 1.0,
    armScale: 0.98,
    legScale: 1.0,
  },
  alcaraz: {
    shirt: 0x243314,
    shorts: 0x111827,
    skin: 0xc2d88a,
    hair: 0x1f2937,
    accent: 0xd4f032,
    rim: 0xe6f97a,
    racketFrame: 0xd4f032,
    shoulderScale: 1.05,
    armScale: 1.04,
    legScale: 1.06,
  },
  nadal: {
    shirt: 0x4a2013,
    shorts: 0x141923,
    skin: 0xe0a58a,
    hair: 0x231f20,
    accent: 0xea6a3d,
    rim: 0xfb923c,
    racketFrame: 0xea6a3d,
    shoulderScale: 1.08,
    armScale: 1.12,
    legScale: 1.05,
  },
  ferrero: {
    shirt: 0x143824,
    shorts: 0x0f172a,
    skin: 0x9bd6b4,
    hair: 0x1e293b,
    accent: 0x22c55e,
    rim: 0x4ade80,
    racketFrame: 0x22c55e,
    shoulderScale: 0.97,
    armScale: 0.97,
    legScale: 0.98,
  },
};

interface FresnelMaterialEntry {
  mat: THREE.MeshStandardMaterial;
  baseOpacityMul: number;
  uniforms: {
    uRimColor: { value: THREE.Color };
    uRimStrength: { value: number };
  };
}

interface SwingPathRig {
  coachId: ProCoachId;
  group: THREE.Group;
  previewMesh: THREE.Mesh;
  activeMesh: THREE.Mesh;
  activeGeo: THREE.TubeGeometry;
  activeMat: THREE.MeshStandardMaterial;
  previewMat: THREE.MeshBasicMaterial;
  beadMesh: THREE.Mesh;
  beadMat: THREE.MeshBasicMaterial;
  curve: THREE.CatmullRomCurve3;
  tubularSegments: number;
  radialSegments: number;
}

export interface Render3DGhostParams {
  width: number;
  height: number;
  cameraReg: CameraRegistration;
  azimuthOffsetDeg: number;
  ghostFrame: ProGhostSample | null;
  ghostOpacity: number;
  swingPaths: ProSwingPathSample[];
  activeStrokeProgress: number;
  emphasizedCoach: ProCoachId | null;
}

const REST_LEN = {
  upperArm: 0.185,
  forearm: 0.175,
  thigh: 0.245,
  shin: 0.235,
};

function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
    grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.34)');
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function upgradeToFresnelHologram(
  mat: THREE.MeshStandardMaterial,
  baseOpacityMul: number,
  rimHex: number,
  rimStrength: number
): FresnelMaterialEntry {
  const uniforms = {
    uRimColor: { value: new THREE.Color(rimHex) },
    uRimStrength: { value: rimStrength },
  };

  mat.transparent = true;
  mat.depthWrite = false;
  mat.depthTest = true;
  mat.depthFunc = THREE.LessEqualDepth;
  mat.side = THREE.FrontSide;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimStrength;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 nView = normalize(vNormal);
        vec3 vDir = normalize(vViewPosition);
        float fresnel = pow(1.0 - clamp(abs(dot(nView, vDir)), 0.0, 1.0), 2.35);
        gl_FragColor.rgb += uRimColor * fresnel * uRimStrength;
        gl_FragColor.a = clamp(gl_FragColor.a + fresnel * 0.24, 0.0, 0.98);
        #include <dithering_fragment>
        `
      );
  };
  mat.customProgramCacheKey = () => 'strokelab-fresnel-pbr-v1';
  mat.needsUpdate = true;

  return { mat, baseOpacityMul, uniforms };
}

/**
 * Hardware-accelerated Three.js WebGL 3D Pro Ghost & 3D Swing Path Renderer.
 * Loads the real rigged glTF 2.0 binary athlete model (`/models/pro_tennis_athlete.glb`),
 * calibrates a real PerspectiveCamera to the video's court plane & viewing azimuth,
 * retargets the 17-bone skeleton per frame, and renders true depth-occluded 3D swing ribbons.
 */
export class ProGhost3DEngine {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rimLight: THREE.DirectionalLight;
  private keyLight: THREE.DirectionalLight;

  private athleteContainer: THREE.Group;
  private bones = new Map<string, THREE.Bone>();
  private racketGroup: THREE.Group | null = null;
  private shadowMesh: THREE.Mesh;
  private shadowTex: THREE.CanvasTexture;
  private gazeLine: THREE.Line;
  private gazePositions: Float32Array;
  private gazeMat: THREE.LineBasicMaterial;

  private materialEntries = new Map<string, FresnelMaterialEntry>();
  private swingPathsGroup: THREE.Group;
  private swingRigs: SwingPathRig[] = [];
  private lastPathsSignature = '';
  private activeCoachStyle: ProCoachId | null = null;

  private isModelLoaded = false;
  private isDisposed = false;
  private lastWidth = 0;
  private lastHeight = 0;

  // Reusable scratch math objects (zero allocations per frame)
  private readonly _vA = new THREE.Vector3();
  private readonly _vB = new THREE.Vector3();
  private readonly _vC = new THREE.Vector3();
  private readonly _vD = new THREE.Vector3();
  private readonly _xAxis = new THREE.Vector3();
  private readonly _yAxis = new THREE.Vector3();
  private readonly _zAxis = new THREE.Vector3();
  private readonly _mat4 = new THREE.Matrix4();
  private readonly _qWorld = new THREE.Quaternion();
  private readonly _qParentInv = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler();

  constructor(canvas: HTMLCanvasElement, onReady?: () => void) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      premultipliedAlpha: true,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.05, 50);

    // Three-point broadcast studio lighting for crisp 3D sculptural shading
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 1.35);
    hemi.position.set(0, 4, 0);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    this.keyLight.position.set(2.4, 4.2, 3.6);
    this.scene.add(this.keyLight);

    const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.85);
    fillLight.position.set(-2.8, 1.8, 2.2);
    this.scene.add(fillLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 2.4);
    this.rimLight.position.set(-1.6, 2.6, -3.4);
    this.scene.add(this.rimLight);

    this.athleteContainer = new THREE.Group();
    this.athleteContainer.visible = false;
    this.scene.add(this.athleteContainer);

    // Ground contact shadow disc on y = 0.002 court plane
    this.shadowTex = createSoftShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(0.62, 0.42);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.set(0, 0.002, 0);
    this.shadowMesh.renderOrder = 0;
    this.athleteContainer.add(this.shadowMesh);

    // Federer Quiet-Eye 3D gaze sight-line
    this.gazePositions = new Float32Array(6);
    const gazeGeo = new THREE.BufferGeometry();
    gazeGeo.setAttribute('position', new THREE.BufferAttribute(this.gazePositions, 3));
    this.gazeMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.gazeLine = new THREE.Line(gazeGeo, this.gazeMat);
    this.gazeLine.visible = false;
    this.gazeLine.renderOrder = 4;
    this.scene.add(this.gazeLine);

    this.swingPathsGroup = new THREE.Group();
    this.scene.add(this.swingPathsGroup);

    this.loadAthleteGLB(onReady);
  }

  private loadAthleteGLB(onReady?: () => void): void {
    const loader = new GLTFLoader();
    loader.load(
      MODEL_URL,
      (gltf) => {
        if (this.isDisposed) return;

        const root = gltf.scene;
        const depthPrepassMeshes: THREE.Object3D[] = [];
        const depthOnlyMat = new THREE.MeshBasicMaterial({
          colorWrite: false,
          depthWrite: true,
          side: THREE.FrontSide,
        });

        root.traverse((obj) => {
          if ((obj as THREE.Bone).isBone) {
            this.bones.set(obj.name, obj as THREE.Bone);
          }

          if (obj.name === 'ProTennisRacket3D') {
            this.racketGroup = obj as THREE.Group;
          }

          if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
            const skinned = obj as THREE.SkinnedMesh;
            skinned.frustumCulled = false;
            skinned.renderOrder = 2;

            const mat = skinned.material as THREE.MeshStandardMaterial;
            const matName = mat.name || skinned.name;
            const opacityMul =
              matName === 'Mat_Accent'
                ? 1.24
                : matName === 'Mat_Shirt' || matName === 'Mat_Shorts'
                  ? 1.12
                  : matName === 'Mat_Hair'
                    ? 1.15
                    : 0.96;
            const rimStrength = matName === 'Mat_Accent' ? 1.15 : 0.78;
            const entry = upgradeToFresnelHologram(mat, opacityMul, 0x38bdf8, rimStrength);
            this.materialEntries.set(matName, entry);

            // Paired GPU depth-prepass SkinnedMesh sharing the EXACT same Skeleton
            // Eliminates translucent limb self-overlap while preserving smooth 3D transparency!
            const depthClone = new THREE.SkinnedMesh(skinned.geometry, depthOnlyMat);
            depthClone.name = `${skinned.name}_DepthPrepass`;
            depthClone.bind(skinned.skeleton, skinned.bindMatrix);
            depthClone.frustumCulled = false;
            depthClone.renderOrder = 1;
            depthPrepassMeshes.push(depthClone);
          } else if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.frustumCulled = false;
            mesh.renderOrder = 3;
            const mat = mesh.material as THREE.MeshStandardMaterial;
            const matName = mat.name || mesh.name;
            const isStrings = matName === 'Mat_RacketStrings';
            const opacityMul = isStrings ? 0.85 : 1.32;
            const entry = upgradeToFresnelHologram(
              mat,
              opacityMul,
              0x38bdf8,
              isStrings ? 0.45 : 1.1
            );
            this.materialEntries.set(matName, entry);

            // Depth prepass for solid racket hoop/handle (skip fine strings so background peeks cleanly)
            if (!isStrings) {
              const dMesh = new THREE.Mesh(mesh.geometry, depthOnlyMat);
              dMesh.position.copy(mesh.position);
              dMesh.quaternion.copy(mesh.quaternion);
              dMesh.scale.copy(mesh.scale);
              dMesh.renderOrder = 1;
              mesh.parent?.add(dMesh);
            }
          }
        });

        for (const dm of depthPrepassMeshes) {
          root.add(dm);
        }

        // Re-parent 3D Tennis Racket directly under athleteContainer so we can place it
        // seamlessly onto either RightHand or LeftHand in exact world 3D space with zero scale shear!
        if (this.racketGroup) {
          this.racketGroup.removeFromParent();
          this.athleteContainer.add(this.racketGroup);
        }

        this.athleteContainer.add(root);
        this.isModelLoaded = true;
        onReady?.();
      },
      undefined,
      (err) => {
        console.error('Failed to load 3D athlete GLB model:', err);
      }
    );
  }

  public get ready(): boolean {
    return this.isModelLoaded;
  }

  private applyCoachStyling(coachId: ProCoachId, opacity: number): void {
    const pal = COACH_PALETTES[coachId];
    if (this.activeCoachStyle !== coachId) {
      this.activeCoachStyle = coachId;
      this.rimLight.color.setHex(pal.rim);
      this.gazeMat.color.setHex(pal.rim);

      const shirt = this.materialEntries.get('Mat_Shirt');
      if (shirt) {
        shirt.mat.color.setHex(pal.shirt);
        shirt.mat.emissive.setHex(pal.accent);
        shirt.mat.emissiveIntensity = 0.12;
        shirt.uniforms.uRimColor.value.setHex(pal.rim);
      }
      const shorts = this.materialEntries.get('Mat_Shorts');
      if (shorts) {
        shorts.mat.color.setHex(pal.shorts);
        shorts.mat.emissive.setHex(pal.accent);
        shorts.mat.emissiveIntensity = 0.06;
        shorts.uniforms.uRimColor.value.setHex(pal.rim);
      }
      const skin = this.materialEntries.get('Mat_Skin');
      if (skin) {
        skin.mat.color.setHex(pal.skin);
        skin.mat.emissive.setHex(pal.accent);
        skin.mat.emissiveIntensity = 0.1;
        skin.uniforms.uRimColor.value.setHex(pal.rim);
      }
      const hair = this.materialEntries.get('Mat_Hair');
      if (hair) {
        hair.mat.color.setHex(pal.hair);
        hair.uniforms.uRimColor.value.setHex(pal.rim);
      }
      const accent = this.materialEntries.get('Mat_Accent');
      if (accent) {
        accent.mat.color.setHex(pal.accent);
        accent.mat.emissive.setHex(pal.accent);
        accent.mat.emissiveIntensity = 0.36;
        accent.uniforms.uRimColor.value.setHex(pal.rim);
      }
      const frame = this.materialEntries.get('Mat_RacketFrame');
      if (frame) {
        frame.mat.color.setHex(pal.racketFrame);
        frame.mat.emissive.setHex(pal.racketFrame);
        frame.mat.emissiveIntensity = 0.34;
        frame.uniforms.uRimColor.value.setHex(pal.rim);
      }
      const grip = this.materialEntries.get('Mat_RacketGrip');
      if (grip) {
        grip.uniforms.uRimColor.value.setHex(pal.rim);
      }
      const strings = this.materialEntries.get('Mat_RacketStrings');
      if (strings) {
        strings.uniforms.uRimColor.value.setHex(pal.rim);
      }
    }

    // Update translucency smoothly based on Ghost Opacity control
    for (const entry of this.materialEntries.values()) {
      entry.mat.opacity = clamp(opacity * entry.baseOpacityMul, 0.12, 0.96);
    }
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = clamp(opacity * 0.56, 0.1, 0.65);
  }

  /**
   * Calibrates the real 3D PerspectiveCamera so world origin (0, 0, 0) projects to
   * exact normalized video coordinates (reg.anchorX, reg.groundY), standing height 1.0
   * fills reg.bodyHeight, and viewing yaw/pitch match the clip's camera angle.
   */
  private updateCamera(
    width: number,
    height: number,
    reg: CameraRegistration,
    azimuthDeg: number
  ): void {
    const aspect = width / Math.max(1, height);
    const fov = 34;
    this.camera.fov = fov;
    this.camera.aspect = aspect;

    const halfFovRad = degToRad(fov / 2);
    const safeH = clamp(reg.bodyHeight * 0.9, 0.22, 0.8);
    // Visible frustum height at origin = 1.0 / safeH => D = 1 / (2 * safeH * tan(fov/2))
    const dist = 1 / (2 * safeH * Math.tan(halfFovRad));

    const yaw = degToRad(azimuthDeg);
    const pitch = degToRad(reg.cameraPitchDeg);

    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    this.camera.position.set(dist * cosP * sinY, dist * sinP, dist * cosP * cosY);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);

    // Exact sub-pixel frustum offset aligning world (0,0,0) -> (anchorX, groundY)
    const xOff = (0.5 - reg.anchorX) * width;
    const yOff = (0.5 - reg.groundY) * height;
    this.camera.setViewOffset(width, height, xOff, yOff, width, height);
    this.camera.updateProjectionMatrix();

    // Keep key & rim lights aligned nicely relative to the viewing camera
    this.keyLight.position.set(
      this.camera.position.x * 0.7 + 2.0,
      this.camera.position.y + 3.2,
      this.camera.position.z * 0.7 + 1.4
    );
    this.rimLight.position.set(
      -this.camera.position.x * 0.9 - 1.2,
      2.6,
      -this.camera.position.z * 0.9 - 1.2
    );
  }

  /**
   * Aligns a limb bone (whose rest axis points along -Y) from `startW` to `endW`
   * using an anatomical `poleHintW` (+Z front direction) so limbs never gimbal-flip,
   * and sets child bone length along -Y without introducing parent scale shear.
   */
  private poseLimbSegment(
    bone: THREE.Bone,
    childBone: THREE.Bone | null,
    startW: THREE.Vector3,
    endW: THREE.Vector3,
    poleHintW: THREE.Vector3,
    restLen: number
  ): void {
    const parent = bone.parent;
    if (!parent) return;

    parent.updateMatrixWorld(true);
    parent.getWorldQuaternion(this._qParentInv).invert();

    // Bone local -Y points along (endW - startW) => local +Y points along (startW - endW)
    this._yAxis.subVectors(startW, endW);
    const dist = this._yAxis.length();
    if (dist < 1e-4) return;
    this._yAxis.divideScalar(dist);

    // Project poleHint onto plane perpendicular to yAxis -> local +Z
    this._zAxis.copy(poleHintW).addScaledVector(this._yAxis, -poleHintW.dot(this._yAxis));
    if (this._zAxis.lengthSq() < 1e-5) {
      this._zAxis.set(0, 0, 1).addScaledVector(this._yAxis, -this._yAxis.z);
      if (this._zAxis.lengthSq() < 1e-5) {
        this._zAxis.set(1, 0, 0).addScaledVector(this._yAxis, -this._yAxis.x);
      }
    }
    this._zAxis.normalize();

    // Right-handed orthonormal basis: X = Y x Z
    this._xAxis.crossVectors(this._yAxis, this._zAxis).normalize();
    this._zAxis.crossVectors(this._xAxis, this._yAxis).normalize();

    this._mat4.makeBasis(this._xAxis, this._yAxis, this._zAxis);
    this._qWorld.setFromRotationMatrix(this._mat4);

    bone.quaternion.copy(this._qParentInv).multiply(this._qWorld);
    bone.scale.set(1, 1, 1);

    if (childBone) {
      const clampedDist = clamp(dist, restLen * 0.82, restLen * 1.18);
      childBone.position.set(0, -clampedDist, 0);
    }

    bone.updateMatrixWorld(true);
  }

  /** Helper to convert Vec3 into THREE.Vector3 with optional left-handed X mirror */
  private setVec(target: THREE.Vector3, v: Vec3, sx: number): THREE.Vector3 {
    return target.set(v.x * sx, v.y, v.z);
  }

  /**
   * Drives the 17-bone rigged glTF SkinnedMesh and true 3D Tennis Racket
   * directly from the frame's real 3D biomechanical coordinates.
   */
  private poseAthleteSkeleton(ghost: ProGhostSample): void {
    const hips = this.bones.get('Hips');
    const spine = this.bones.get('Spine');
    const chest = this.bones.get('Chest');
    const neck = this.bones.get('Neck');
    const head = this.bones.get('Head');
    const lUpper = this.bones.get('LeftUpperArm');
    const lFore = this.bones.get('LeftForearm');
    const lHand = this.bones.get('LeftHand');
    const rUpper = this.bones.get('RightUpperArm');
    const rFore = this.bones.get('RightForearm');
    const rHand = this.bones.get('RightHand');
    const lThigh = this.bones.get('LeftThigh');
    const lShin = this.bones.get('LeftShin');
    const lFoot = this.bones.get('LeftFoot');
    const rThigh = this.bones.get('RightThigh');
    const rShin = this.bones.get('RightShin');
    const rFoot = this.bones.get('RightFoot');

    if (
      !hips || !spine || !chest || !neck || !head ||
      !lUpper || !lFore || !lHand || !rUpper || !rFore || !rHand ||
      !lThigh || !lShin || !lFoot || !rThigh || !rShin || !rFoot
    ) {
      return;
    }

    const w = ghost.world3D;
    const mirror = ghost.mirrorLeft;
    const sx = mirror ? -1 : 1;

    // 1. Root Hips position & pelvic yaw rotation
    const pelvisYaw = degToRad(ghost.poseAngles.pelvisYawDeg * sx);
    const torsoYaw = degToRad(ghost.poseAngles.torsoYawDeg * sx);
    const torsoPitch = degToRad(ghost.poseAngles.torsoPitchDeg);
    const torsoRoll = degToRad(ghost.poseAngles.torsoRollDeg * sx);

    hips.position.set(w.pelvis.x * sx, w.pelvis.y, w.pelvis.z);
    // Negative yaw in Y rotates +X (right hip/shoulder) toward -Z on unit turn!
    hips.quaternion.setFromEuler(this._euler.set(torsoPitch * 0.18, -pelvisYaw, torsoRoll * 0.15, 'YXZ'));
    hips.scale.set(1, 1, 1);
    hips.updateMatrixWorld(true);

    // 2. Spine (organic 45% lumbar twist between pelvis and shoulders -> real 3D X-Factor!)
    const spineYaw = pelvisYaw + (torsoYaw - pelvisYaw) * 0.45;
    hips.getWorldQuaternion(this._qParentInv).invert();
    this._qWorld.setFromEuler(
      this._euler.set(torsoPitch * 0.55, -spineYaw, torsoRoll * 0.45, 'YXZ')
    );
    spine.quaternion.copy(this._qParentInv).multiply(this._qWorld);
    spine.updateMatrixWorld(true);

    // 3. Chest (full thoracic shoulder orientation!)
    spine.getWorldQuaternion(this._qParentInv).invert();
    this._qWorld.setFromEuler(this._euler.set(torsoPitch, -torsoYaw, torsoRoll, 'YXZ'));
    chest.quaternion.copy(this._qParentInv).multiply(this._qWorld);
    chest.updateMatrixWorld(true);

    // 4. Neck & Head (Quiet-Eye gaze tracking!)
    const headW = this.setVec(new THREE.Vector3(), w.head, sx);
    const gazeW = this.setVec(new THREE.Vector3(), ghost.gaze3D, sx);
    const lookDir = this._vA.subVectors(gazeW, headW);
    if (lookDir.lengthSq() > 1e-4) {
      lookDir.normalize();
    } else {
      lookDir.set(0, 0, 1);
    }

    // Build natural upright head world rotation facing lookDir (+Z forward)
    const upRef = this._vB.set(0, 1, 0);
    this._zAxis.copy(lookDir);
    this._xAxis.crossVectors(upRef, this._zAxis);
    if (this._xAxis.lengthSq() < 1e-4) this._xAxis.set(1, 0, 0);
    else this._xAxis.normalize();
    this._yAxis.crossVectors(this._zAxis, this._xAxis).normalize();
    this._mat4.makeBasis(this._xAxis, this._yAxis, this._zAxis);
    const headWorldQ = new THREE.Quaternion().setFromRotationMatrix(this._mat4);

    // Blend Neck 45% toward head gaze so cervical spine turns smoothly
    const chestWorldQ = chest.getWorldQuaternion(new THREE.Quaternion());
    const neckWorldQ = chestWorldQ.clone().slerp(headWorldQ, 0.45);
    neck.quaternion.copy(chestWorldQ.clone().invert()).multiply(neckWorldQ);
    neck.updateMatrixWorld(true);

    head.quaternion.copy(neckWorldQ.clone().invert()).multiply(headWorldQ);
    head.updateMatrixWorld(true);

    // 5. Anatomical Left/Right Joint Targets (swapped when mirrored for left-handed players!)
    const tgtLeftShoulder = this.setVec(new THREE.Vector3(), mirror ? w.rShoulder : w.lShoulder, sx);
    const tgtLeftElbow = this.setVec(new THREE.Vector3(), mirror ? w.rElbow : w.lElbow, sx);
    const tgtLeftWrist = this.setVec(new THREE.Vector3(), mirror ? w.rWrist : w.lWrist, sx);

    const tgtRightShoulder = this.setVec(new THREE.Vector3(), mirror ? w.lShoulder : w.rShoulder, sx);
    const tgtRightElbow = this.setVec(new THREE.Vector3(), mirror ? w.lElbow : w.rElbow, sx);
    const tgtRightWrist = this.setVec(new THREE.Vector3(), mirror ? w.lWrist : w.rWrist, sx);

    const tgtLeftHip = this.setVec(new THREE.Vector3(), mirror ? w.rHip : w.lHip, sx);
    const tgtLeftKnee = this.setVec(new THREE.Vector3(), mirror ? w.rKnee : w.lKnee, sx);
    const tgtLeftAnkle = this.setVec(new THREE.Vector3(), mirror ? w.rAnkle : w.lAnkle, sx);
    const tgtLeftToe = this.setVec(new THREE.Vector3(), mirror ? w.rToe : w.lToe, sx);

    const tgtRightHip = this.setVec(new THREE.Vector3(), mirror ? w.lHip : w.rHip, sx);
    const tgtRightKnee = this.setVec(new THREE.Vector3(), mirror ? w.lKnee : w.rKnee, sx);
    const tgtRightAnkle = this.setVec(new THREE.Vector3(), mirror ? w.lAnkle : w.rAnkle, sx);
    const tgtRightToe = this.setVec(new THREE.Vector3(), mirror ? w.lToe : w.rToe, sx);

    // Chest forward vector in world space for natural elbow/knee pole hints
    const chestFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(chestWorldQ);
    const hipsWorldQ = hips.getWorldQuaternion(new THREE.Quaternion());
    const hipsFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(hipsWorldQ);

    // Helper: derive arm anterior pole vector from elbow bend plane (blended with chestFwd)
    const armPole = (sh: THREE.Vector3, el: THREE.Vector3, wr: THREE.Vector3) => {
      // Midpoint of shoulder->wrist minus elbow points toward inside/front of elbow bend!
      const mid = this._vC.addVectors(sh, wr).multiplyScalar(0.5).sub(el);
      if (mid.lengthSq() > 0.0008) {
        return mid.normalize().multiplyScalar(0.75).addScaledVector(chestFwd, 0.25).normalize();
      }
      return chestFwd.clone();
    };

    // 6. Pose Left & Right Arms
    const lArmPole = armPole(tgtLeftShoulder, tgtLeftElbow, tgtLeftWrist);
    const lShoulderW = lUpper.getWorldPosition(new THREE.Vector3());
    this.poseLimbSegment(lUpper, lFore, lShoulderW, tgtLeftElbow, lArmPole, REST_LEN.upperArm);
    const lElbowW = lFore.getWorldPosition(new THREE.Vector3());
    this.poseLimbSegment(lFore, lHand, lElbowW, tgtLeftWrist, lArmPole, REST_LEN.forearm);
    lHand.quaternion.identity();
    lHand.updateMatrixWorld(true);

    const rArmPole = armPole(tgtRightShoulder, tgtRightElbow, tgtRightWrist);
    const rShoulderW = rUpper.getWorldPosition(new THREE.Vector3());
    this.poseLimbSegment(rUpper, rFore, rShoulderW, tgtRightElbow, rArmPole, REST_LEN.upperArm);
    const rElbowW = rFore.getWorldPosition(new THREE.Vector3());
    this.poseLimbSegment(rFore, rHand, rElbowW, tgtRightWrist, rArmPole, REST_LEN.forearm);
    rHand.quaternion.identity();
    rHand.updateMatrixWorld(true);

    // 7. Pose Left & Right Legs + Court Shoes
    const legPole = (hp: THREE.Vector3, kn: THREE.Vector3, ak: THREE.Vector3, toe: THREE.Vector3) => {
      // Knee bends forward -> (kn - midpoint(hp, ak)) points along patella front!
      const kneeOut = this._vD.addVectors(hp, ak).multiplyScalar(0.5);
      kneeOut.subVectors(kn, kneeOut);
      const footFwd = new THREE.Vector3().subVectors(toe, ak);
      footFwd.y = 0;
      if (footFwd.lengthSq() > 1e-4) footFwd.normalize();
      else footFwd.copy(hipsFwd);
      if (kneeOut.lengthSq() > 0.0005) {
        return kneeOut.normalize().multiplyScalar(0.65).addScaledVector(footFwd, 0.35).normalize();
      }
      return footFwd;
    };

    const lLegPole = legPole(tgtLeftHip, tgtLeftKnee, tgtLeftAnkle, tgtLeftToe);
    const lHipW = lThigh.getWorldPosition(new THREE.Vector3());
    this.poseLimbSegment(lThigh, lShin, lHipW, tgtLeftKnee, lLegPole, REST_LEN.thigh);
    const lKneeW = lShin.getWorldPosition(new THREE.Vector3());
    this.poseLimbSegment(lShin, lFoot, lKneeW, tgtLeftAnkle, lLegPole, REST_LEN.shin);

    // Keep court shoe level on court facing forward along foot direction
    const lFootFwd = new THREE.Vector3().subVectors(tgtLeftToe, tgtLeftAnkle);
    lFootFwd.y = 0;
    if (lFootFwd.lengthSq() < 1e-4) lFootFwd.set(0, 0, 1);
    else lFootFwd.normalize();
    this.orientFootFlat(lFoot, lFootFwd);

    const rLegPole = legPole(tgtRightHip, tgtRightKnee, tgtRightAnkle, tgtRightToe);
    const rHipW = rThigh.getWorldPosition(new THREE.Vector3());
    this.poseLimbSegment(rThigh, rShin, rHipW, tgtRightKnee, rLegPole, REST_LEN.thigh);
    const rKneeW = rShin.getWorldPosition(new THREE.Vector3());
    this.poseLimbSegment(rShin, rFoot, rKneeW, tgtRightAnkle, rLegPole, REST_LEN.shin);

    const rFootFwd = new THREE.Vector3().subVectors(tgtRightToe, tgtRightAnkle);
    rFootFwd.y = 0;
    if (rFootFwd.lengthSq() < 1e-4) rFootFwd.set(0, 0, 1);
    else rFootFwd.normalize();
    this.orientFootFlat(rFoot, rFootFwd);

    // 8. Position & Orient True 3D Tennis Racket directly in hitting hand
    if (this.racketGroup) {
      const domHandBone = mirror ? lHand : rHand;
      const domHandW = domHandBone.getWorldPosition(new THREE.Vector3());
      // Anchor grip cleanly inside the hitting hand palm
      this.racketGroup.position.copy(domHandW);

      const rDir = new THREE.Vector3(
        ghost.racket3D.dir.x * sx,
        ghost.racket3D.dir.y,
        ghost.racket3D.dir.z
      ).normalize();
      const rNorm = new THREE.Vector3(
        ghost.racket3D.faceNormal.x * sx,
        ghost.racket3D.faceNormal.y,
        ghost.racket3D.faceNormal.z
      ).normalize();

      // Racket local +Y = shaft toward tip, +Z = string bed face normal, +X = hoop width
      this._yAxis.copy(rDir);
      this._zAxis.copy(rNorm).addScaledVector(this._yAxis, -rNorm.dot(this._yAxis));
      if (this._zAxis.lengthSq() < 1e-4) {
        this._zAxis.set(0, 0, 1).addScaledVector(this._yAxis, -this._yAxis.z);
      }
      this._zAxis.normalize();
      this._xAxis.crossVectors(this._yAxis, this._zAxis).normalize();
      this._zAxis.crossVectors(this._xAxis, this._yAxis).normalize();

      this._mat4.makeBasis(this._xAxis, this._yAxis, this._zAxis);
      this.racketGroup.quaternion.setFromRotationMatrix(this._mat4);
      this.racketGroup.scale.set(1, 1, 1);
      this.racketGroup.updateMatrixWorld(true);
    }

    // 9. Update Ground Contact Shadow directly under the 3D shoes
    const lAnkW = lFoot.getWorldPosition(new THREE.Vector3());
    const rAnkW = rFoot.getWorldPosition(new THREE.Vector3());
    const stanceSpan = Math.max(0.32, lAnkW.distanceTo(rAnkW) * 1.45);
    this.shadowMesh.position.set(
      (lAnkW.x + rAnkW.x) * 0.5,
      0.002,
      (lAnkW.z + rAnkW.z) * 0.5 + 0.03
    );
    this.shadowMesh.scale.set(stanceSpan / 0.5, 1, 1);

    // 10. Federer Signature Quiet-Eye 3D Gaze Ray during contact/extension window
    if (ghost.coachId === 'federer' && ghost.progress >= 0.44 && ghost.progress <= 0.74) {
      this.gazeLine.visible = true;
      const headCenterW = head.getWorldPosition(new THREE.Vector3());
      headCenterW.y += 0.03;
      this.gazePositions[0] = headCenterW.x;
      this.gazePositions[1] = headCenterW.y;
      this.gazePositions[2] = headCenterW.z;
      this.gazePositions[3] = gazeW.x;
      this.gazePositions[4] = gazeW.y;
      this.gazePositions[5] = gazeW.z;
      this.gazeLine.geometry.attributes.position.needsUpdate = true;
    } else {
      this.gazeLine.visible = false;
    }
  }

  private orientFootFlat(footBone: THREE.Bone, forwardDir: THREE.Vector3): void {
    const parent = footBone.parent;
    if (!parent) return;
    parent.getWorldQuaternion(this._qParentInv).invert();
    this._yAxis.set(0, 1, 0);
    this._zAxis.copy(forwardDir).normalize();
    this._xAxis.crossVectors(this._yAxis, this._zAxis).normalize();
    this._zAxis.crossVectors(this._xAxis, this._yAxis).normalize();
    this._mat4.makeBasis(this._xAxis, this._yAxis, this._zAxis);
    this._qWorld.setFromRotationMatrix(this._mat4);
    footBone.quaternion.copy(this._qParentInv).multiply(this._qWorld);
    footBone.updateMatrixWorld(true);
  }

  /** Rebuilds static 3D TubeGeometry ribbons only when clip/stroke/coaches change */
  private syncSwingPathRigs(paths: ProSwingPathSample[]): void {
    const sig = paths
      .map((p) => {
        const a = p.worldTipPts[0];
        const b = p.worldTipPts[Math.floor(p.worldTipPts.length / 2)];
        const c = p.worldTipPts[p.worldTipPts.length - 1];
        return `${p.coachId}:${p.worldTipPts.length}:${a?.x.toFixed(2)},${b?.y.toFixed(2)},${c?.z.toFixed(2)}`;
      })
      .join('|');

    if (sig === this.lastPathsSignature) return;
    this.lastPathsSignature = sig;

    // Cleanly dispose previous 3D ribbon geometries/materials
    for (const rig of this.swingRigs) {
      this.swingPathsGroup.remove(rig.group);
      rig.previewMesh.geometry.dispose();
      rig.previewMat.dispose();
      rig.activeGeo.dispose();
      rig.activeMat.dispose();
      rig.beadMesh.geometry.dispose();
      rig.beadMat.dispose();
    }
    this.swingRigs = [];

    const tubularSegments = 64;
    const radialSegments = 8;

    for (const path of paths) {
      if (path.worldTipPts.length < 3) continue;
      const pts = path.worldTipPts.map((pt) => new THREE.Vector3(pt.x, pt.y, pt.z));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const color = new THREE.Color(path.color);

      const group = new THREE.Group();

      // Subtle preview 3D curve across full stroke
      const previewGeo = new THREE.TubeGeometry(curve, tubularSegments, 0.0036, 6, false);
      const previewMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      });
      const previewMesh = new THREE.Mesh(previewGeo, previewMat);
      previewMesh.renderOrder = 3;
      group.add(previewMesh);

      // Glowing volumetric 3D active traced ribbon (animated via setDrawRange — zero allocations!)
      const activeGeo = new THREE.TubeGeometry(curve, tubularSegments, 0.0072, radialSegments, false);
      const activeMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.2,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const activeMesh = new THREE.Mesh(activeGeo, activeMat);
      activeMesh.renderOrder = 4;
      group.add(activeMesh);

      // Glowing 3D tempo tracer bead riding right at the active racket tip
      const beadGeo = new THREE.SphereGeometry(0.015, 14, 14);
      const beadMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      });
      const beadMesh = new THREE.Mesh(beadGeo, beadMat);
      beadMesh.renderOrder = 5;
      group.add(beadMesh);

      this.swingPathsGroup.add(group);
      this.swingRigs.push({
        coachId: path.coachId,
        group,
        previewMesh,
        activeMesh,
        activeGeo,
        activeMat,
        previewMat,
        beadMesh,
        beadMat,
        curve,
        tubularSegments,
        radialSegments,
      });
    }
  }

  private updateSwingPathProgress(
    activeProgress: number,
    emphasizedCoach: ProCoachId | null
  ): void {
    const startP = 0.14;
    const endP = 0.86;
    const normU = clamp((activeProgress - startP) / (endP - startP), 0, 1);

    for (const rig of this.swingRigs) {
      const isEmphasized = !emphasizedCoach || emphasizedCoach === rig.coachId;
      rig.previewMat.opacity = isEmphasized ? 0.34 : 0.12;
      rig.activeMat.opacity = isEmphasized ? 0.92 : 0.28;
      rig.beadMat.opacity = isEmphasized ? 0.98 : 0.32;

      const segsToDraw = Math.floor(normU * rig.tubularSegments);
      const indexCount = segsToDraw * rig.radialSegments * 6;
      rig.activeGeo.setDrawRange(0, indexCount);
      rig.activeMesh.visible = segsToDraw >= 1;

      const beadPt = rig.curve.getPoint(normU);
      rig.beadMesh.position.copy(beadPt);
      const beadScale = isEmphasized ? 1.15 : 0.72;
      rig.beadMesh.scale.setScalar(beadScale);
      rig.beadMesh.visible = activeProgress >= startP - 0.04;
    }
  }

  public render(params: Render3DGhostParams): void {
    if (this.isDisposed) return;

    const {
      width,
      height,
      cameraReg,
      azimuthOffsetDeg,
      ghostFrame,
      ghostOpacity,
      swingPaths,
      activeStrokeProgress,
      emphasizedCoach,
    } = params;

    if (width !== this.lastWidth || height !== this.lastHeight) {
      this.lastWidth = width;
      this.lastHeight = height;
      this.renderer.setSize(width, height, false);
    }

    const hasGhost = Boolean(ghostFrame && this.isModelLoaded);
    const hasPaths = swingPaths.length > 0;

    if (!hasGhost && !hasPaths) {
      this.renderer.clear();
      return;
    }

    const azimuth = ghostFrame
      ? ghostFrame.azimuthDeg
      : cameraReg.autoAzimuthDeg + azimuthOffsetDeg;
    this.updateCamera(width, height, cameraReg, azimuth);

    if (hasGhost && ghostFrame) {
      this.athleteContainer.visible = true;
      this.applyCoachStyling(ghostFrame.coachId, ghostOpacity);
      this.poseAthleteSkeleton(ghostFrame);
    } else {
      this.athleteContainer.visible = false;
      this.gazeLine.visible = false;
    }

    this.syncSwingPathRigs(swingPaths);
    this.updateSwingPathProgress(activeStrokeProgress, emphasizedCoach);

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.isDisposed = true;
    this.shadowTex.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
  }
}
