import * as THREE from 'three';
import type { SpeechVisemeFrame } from '../../utils/audio/gibberishSpeech';
import {
  attachTeethSpeechMorphTargets,
  attachTongueSpeechMorphTargets,
} from './mouthInternalsBuilder';
import {
  MOUTH_MORPH_TARGET_NAMES,
  type MouthMorphMetrics,
  type MouthMorphTargetName,
} from './mouthRecessGeometry';

interface MorphBinding {
  mesh: THREE.Mesh;
  indices: Record<MouthMorphTargetName, number>;
  /** Fallback external GLB blendshape indices (e.g. ARKit / VRM jawOpen / mouthSmile). */
  fallbackOpenIdx: number;
  fallbackSmileIdx: number;
  fallbackRoundIdx: number;
  fallbackWideIdx: number;
}

export interface MouthAnimTargets {
  morphBindings: MorphBinding[];
  lowerTeeth: THREE.Object3D | null;
  lowerTeethRestPos: THREE.Vector3;
  lowerTeethRestRotX: number;
  upperTeeth: THREE.Object3D | null;
  upperTeethRestPos: THREE.Vector3;
  upperTeethRestRotX: number;
  tongue: THREE.Object3D | null;
  tongueRestPos: THREE.Vector3;
  tongueRestRotX: number;
  metrics: MouthMorphMetrics;
  fallbackFlatMouth: THREE.Object3D | null;
  fallbackFlatMouthRestScale: THREE.Vector3;
  fallbackFlatMouthRestPosY: number;
  fallbackJawBone: THREE.Bone | null;
  fallbackJawRestRotX: number;
  // Smoothed state (zero per-frame allocations)
  curClose: number;
  curOpenAh: number;
  curRoundOo: number;
  curWideEe: number;
  curSmile: number;
  curSnarl: number;
  hasActiveTarget: boolean;
}

const DEFAULT_METRICS: MouthMorphMetrics = {
  halfWidth: 0.048,
  dropHeight: 0.024,
  openTravel: 0.028,
  closeTravel: 0.023,
  safeDepth: 0.036,
  vCorner: 0.01,
  effSmile: 0.006,
  roundness: 2.0,
};

function findFallbackMorphIndex(
  dict: Record<string, number>,
  patterns: readonly string[]
): number {
  for (const [key, idx] of Object.entries(dict)) {
    const low = key.toLowerCase();
    for (const pat of patterns) {
      if (low === pat || low.includes(pat)) return idx;
    }
  }
  return -1;
}

function hasNativeMouthMorphs(geo: THREE.BufferGeometry): boolean {
  const posMorphs = geo.morphAttributes?.position;
  if (!posMorphs || posMorphs.length === 0) return false;
  return posMorphs.some((attr) =>
    MOUTH_MORPH_TARGET_NAMES.includes(attr.name as MouthMorphTargetName)
  );
}

/**
 * Discovers all speech-animatable mouth structures on a character root:
 * 1. Sculpted 3D recessed mouth morph targets on `OrganicBodyMesh` (or GLB blendshapes)
 * 2. 3D `Mouth3DLowerTeeth`, `Mouth3DUpperTeeth`, and `Mouth3DTongue` inside `Mouth3DCavityContents`
 *    (including auto-attaching the 6 lip-sync morph targets on older pre-exported GLB meshes)
 * 3. Legacy flat `CharOpenMouth` / `CharMouth` fallback
 * 4. Monster/creature `Jaw` bone fallback
 */
export function collectMouthAnimTargets(root: THREE.Object3D): MouthAnimTargets {
  const morphBindings: MorphBinding[] = [];
  const candidateMeshes: THREE.Mesh[] = [];
  let lowerTeeth: THREE.Object3D | null = null;
  let upperTeeth: THREE.Object3D | null = null;
  let tongue: THREE.Object3D | null = null;
  let fallbackFlatMouth: THREE.Object3D | null = null;
  let fallbackJawBone: THREE.Bone | null = null;
  let metrics: MouthMorphMetrics = { ...DEFAULT_METRICS };

  root.traverse((obj) => {
    if (obj.name === 'Mouth3DCavityContents' && obj.userData?.mouthMetrics) {
      metrics = { ...DEFAULT_METRICS, ...(obj.userData.mouthMetrics as Partial<MouthMorphMetrics>) };
    } else if (obj.name === 'Mouth3DLowerTeeth') {
      lowerTeeth = obj;
    } else if (obj.name === 'Mouth3DUpperTeeth') {
      upperTeeth = obj;
    } else if (obj.name === 'Mouth3DTongue') {
      tongue = obj;
    } else if (obj.name === 'CharOpenMouth' || (obj.name === 'CharMouth' && !fallbackFlatMouth)) {
      fallbackFlatMouth = obj;
    }

    if ((obj as THREE.Bone).isBone && !fallbackJawBone) {
      const low = obj.name.toLowerCase();
      if (low === 'jaw' || low === 'lowerjaw' || low.endsWith('_jaw') || low.includes('jawbone')) {
        fallbackJawBone = obj as THREE.Bone;
      }
    }

    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      if (mesh.geometry.userData?.mouthMetrics) {
        metrics = { ...DEFAULT_METRICS, ...(mesh.geometry.userData.mouthMetrics as Partial<MouthMorphMetrics>) };
      }
      candidateMeshes.push(mesh);
    }
  });

  // Ensure 3D teeth & tongue meshes always have the 6 lip-sync morph targets (even on pre-exported GLBs)
  const ensurePartMorphs = (obj: THREE.Object3D | null, kind: 'upperTeeth' | 'lowerTeeth' | 'tongue') => {
    const mesh = obj as THREE.Mesh | null;
    if (!mesh || !mesh.isMesh || !mesh.geometry) return;
    if (!hasNativeMouthMorphs(mesh.geometry)) {
      if (kind === 'upperTeeth') {
        attachTeethSpeechMorphTargets(mesh.geometry, metrics, false);
      } else if (kind === 'lowerTeeth') {
        attachTeethSpeechMorphTargets(mesh.geometry, metrics, true);
      } else {
        attachTongueSpeechMorphTargets(mesh.geometry, metrics);
      }
      mesh.updateMorphTargets();
    }
  };
  ensurePartMorphs(upperTeeth, 'upperTeeth');
  ensurePartMorphs(lowerTeeth, 'lowerTeeth');
  ensurePartMorphs(tongue, 'tongue');

  for (let i = 0; i < candidateMeshes.length; i++) {
    const mesh = candidateMeshes[i];
    const posMorphs = mesh.geometry.morphAttributes?.position;
    if (posMorphs && posMorphs.length > 0 && (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences)) {
      mesh.updateMorphTargets();
    }
    const dict = mesh.morphTargetDictionary;
    if (dict && mesh.morphTargetInfluences) {
      const indices: Record<MouthMorphTargetName, number> = {
        mouthClose: dict.mouthClose ?? -1,
        mouthOpenAh: dict.mouthOpenAh ?? -1,
        mouthRoundOo: dict.mouthRoundOo ?? -1,
        mouthWideEe: dict.mouthWideEe ?? -1,
        mouthSmile: dict.mouthSmile ?? -1,
        mouthSnarl: dict.mouthSnarl ?? -1,
      };
      const hasNative = MOUTH_MORPH_TARGET_NAMES.some((n) => indices[n] >= 0);
      const fallbackOpenIdx = hasNative
        ? -1
        : findFallbackMorphIndex(dict, ['jawopen', 'mouthopen', 'viseme_aa', 'aa', 'vrc.v_aa']);
      const fallbackSmileIdx = hasNative
        ? -1
        : findFallbackMorphIndex(dict, ['mouthsmile', 'smile', 'happy']);
      const fallbackRoundIdx = hasNative
        ? -1
        : findFallbackMorphIndex(dict, ['mouthfunnel', 'mouthpucker', 'viseme_ou', 'ou', 'oh']);
      const fallbackWideIdx = hasNative
        ? -1
        : findFallbackMorphIndex(dict, ['mouthstretch', 'viseme_ee', 'viseme_ih', 'ee']);

      if (
        hasNative ||
        fallbackOpenIdx >= 0 ||
        fallbackSmileIdx >= 0 ||
        fallbackRoundIdx >= 0 ||
        fallbackWideIdx >= 0
      ) {
        morphBindings.push({
          mesh,
          indices,
          fallbackOpenIdx,
          fallbackSmileIdx,
          fallbackRoundIdx,
          fallbackWideIdx,
        });
      }
    }
  }

  // Preserve original rest transforms in userData so repeated controller creations never drift
  const captureRest = (
    obj: THREE.Object3D | null
  ): { pos: THREE.Vector3; rotX: number; scale: THREE.Vector3 } => {
    if (!obj) {
      return {
        pos: new THREE.Vector3(),
        rotX: 0,
        scale: new THREE.Vector3(1, 1, 1),
      };
    }
    if (!obj.userData._mouthAnimRestPos) {
      obj.userData._mouthAnimRestPos = obj.position.clone();
      obj.userData._mouthAnimRestRotX = obj.rotation.x;
      obj.userData._mouthAnimRestScale = obj.scale.clone();
    }
    return {
      pos: (obj.userData._mouthAnimRestPos as THREE.Vector3).clone(),
      rotX: obj.userData._mouthAnimRestRotX as number,
      scale: (obj.userData._mouthAnimRestScale as THREE.Vector3).clone(),
    };
  };

  const lowerRest = captureRest(lowerTeeth);
  const upperRest = captureRest(upperTeeth);
  const tongueRest = captureRest(tongue);
  const flatRest = captureRest(fallbackFlatMouth);
  const jawRest = captureRest(fallbackJawBone);

  const hasActiveTarget =
    morphBindings.length > 0 ||
    upperTeeth !== null ||
    lowerTeeth !== null ||
    tongue !== null ||
    fallbackFlatMouth !== null ||
    fallbackJawBone !== null;

  return {
    morphBindings,
    lowerTeeth,
    lowerTeethRestPos: lowerRest.pos,
    lowerTeethRestRotX: lowerRest.rotX,
    upperTeeth,
    upperTeethRestPos: upperRest.pos,
    upperTeethRestRotX: upperRest.rotX,
    tongue,
    tongueRestPos: tongueRest.pos,
    tongueRestRotX: tongueRest.rotX,
    metrics,
    fallbackFlatMouth,
    fallbackFlatMouthRestScale: flatRest.scale,
    fallbackFlatMouthRestPosY: flatRest.pos.y,
    fallbackJawBone,
    fallbackJawRestRotX: jawRest.rotX,
    curClose: 0,
    curOpenAh: 0,
    curRoundOo: 0,
    curWideEe: 0,
    curSmile: 0,
    curSnarl: 0,
    hasActiveTarget,
  };
}

/**
 * Smoothly applies the sampled `SpeechVisemeFrame` onto sculpted mouth morph targets,
 * synchronized 3D upper teeth, lower teeth & tongue, or fallback flat mouth / jaw bone.
 * Zero heap allocations per call.
 */
export function applySpeechVisemeToMouth(
  targets: MouthAnimTargets,
  frame: SpeechVisemeFrame,
  dt: number
): void {
  if (!targets.hasActiveTarget) return;

  const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

  const tgtClose = frame.isSpeaking ? THREE.MathUtils.clamp(frame.close, 0, 1) : 0;
  const tgtOpenAh = frame.isSpeaking ? THREE.MathUtils.clamp(frame.openAh, 0, 1) : 0;
  const tgtRoundOo = frame.isSpeaking ? THREE.MathUtils.clamp(frame.roundOo, 0, 1) : 0;
  const tgtWideEe = frame.isSpeaking ? THREE.MathUtils.clamp(frame.wideEe, 0, 1) : 0;
  const tgtSmile = frame.isSpeaking ? THREE.MathUtils.clamp(frame.smile, 0, 1) : 0;
  const tgtSnarl = frame.isSpeaking ? THREE.MathUtils.clamp(frame.snarl, 0, 1) : 0;

  // Snappy attack so consonant/vowel transitions read crisply; smooth release back to neutral
  const dampRate = (cur: number, tgt: number) => (tgt > cur ? 24 : 15);

  targets.curClose = THREE.MathUtils.damp(targets.curClose, tgtClose, dampRate(targets.curClose, tgtClose), safeDt);
  targets.curOpenAh = THREE.MathUtils.damp(targets.curOpenAh, tgtOpenAh, dampRate(targets.curOpenAh, tgtOpenAh), safeDt);
  targets.curRoundOo = THREE.MathUtils.damp(targets.curRoundOo, tgtRoundOo, dampRate(targets.curRoundOo, tgtRoundOo), safeDt);
  targets.curWideEe = THREE.MathUtils.damp(targets.curWideEe, tgtWideEe, dampRate(targets.curWideEe, tgtWideEe), safeDt);
  targets.curSmile = THREE.MathUtils.damp(targets.curSmile, tgtSmile, dampRate(targets.curSmile, tgtSmile), safeDt);
  targets.curSnarl = THREE.MathUtils.damp(targets.curSnarl, tgtSnarl, dampRate(targets.curSnarl, tgtSnarl), safeDt);

  // Snap tiny residuals cleanly to exact 0 when silent so resting pose stays pristine
  if (!frame.isSpeaking) {
    if (targets.curClose < 1e-4) targets.curClose = 0;
    if (targets.curOpenAh < 1e-4) targets.curOpenAh = 0;
    if (targets.curRoundOo < 1e-4) targets.curRoundOo = 0;
    if (targets.curWideEe < 1e-4) targets.curWideEe = 0;
    if (targets.curSmile < 1e-4) targets.curSmile = 0;
    if (targets.curSnarl < 1e-4) targets.curSnarl = 0;
  }

  // 1. Update GPU morph target influences on OrganicBodyMesh, Mouth3DUpperTeeth, Mouth3DLowerTeeth & Mouth3DTongue
  for (let i = 0; i < targets.morphBindings.length; i++) {
    const b = targets.morphBindings[i];
    const inf = b.mesh.morphTargetInfluences;
    if (!inf) continue;

    if (b.indices.mouthClose >= 0) inf[b.indices.mouthClose] = targets.curClose;
    if (b.indices.mouthOpenAh >= 0) inf[b.indices.mouthOpenAh] = targets.curOpenAh;
    if (b.indices.mouthRoundOo >= 0) inf[b.indices.mouthRoundOo] = targets.curRoundOo;
    if (b.indices.mouthWideEe >= 0) inf[b.indices.mouthWideEe] = targets.curWideEe;
    if (b.indices.mouthSmile >= 0) inf[b.indices.mouthSmile] = targets.curSmile;
    if (b.indices.mouthSnarl >= 0) inf[b.indices.mouthSnarl] = targets.curSnarl;

    // External GLB blendshape fallback
    if (b.fallbackOpenIdx >= 0) {
      inf[b.fallbackOpenIdx] = THREE.MathUtils.clamp(
        targets.curOpenAh * 0.95 + targets.curRoundOo * 0.45 + targets.curWideEe * 0.3 - targets.curClose * 0.5,
        0,
        1
      );
    }
    if (b.fallbackSmileIdx >= 0) {
      inf[b.fallbackSmileIdx] = targets.curSmile;
    }
    if (b.fallbackRoundIdx >= 0) {
      inf[b.fallbackRoundIdx] = targets.curRoundOo;
    }
    if (b.fallbackWideIdx >= 0) {
      inf[b.fallbackWideIdx] = targets.curWideEe;
    }
  }

  // 2. Synchronize sculpted 3D upper teeth, lower teeth & tongue rigid baseline inside Mouth3DCavityContents
  // (Coordinated with the per-vertex morph targets in attachTeethSpeechMorphTargets so rigid + morph = 100% lip tracking)
  const { openTravel, closeTravel, dropHeight } = targets.metrics;

  if (targets.upperTeeth) {
    const upperLiftY =
      targets.curOpenAh * (openTravel * 0.06) +
      targets.curRoundOo * (openTravel * 0.04) +
      targets.curWideEe * (dropHeight * 0.04) +
      targets.curSnarl * (openTravel * 0.05) -
      targets.curClose * (dropHeight * 0.05);
    const upperFwdZ =
      targets.curRoundOo * 0.0012 +
      targets.curOpenAh * 0.0005 -
      targets.curClose * 0.001;
    targets.upperTeeth.position.set(
      targets.upperTeethRestPos.x,
      targets.upperTeethRestPos.y + upperLiftY,
      targets.upperTeethRestPos.z + upperFwdZ
    );
    targets.upperTeeth.rotation.x =
      targets.upperTeethRestRotX - targets.curOpenAh * 0.04 + targets.curClose * 0.03;
  }

  // Lower jaw vertical displacement in mouth-local V (+Y is up, -Y is down)
  const lowerRigidDropY =
    targets.curOpenAh * (openTravel * 0.22) +
    targets.curRoundOo * (openTravel * 0.1) +
    targets.curSnarl * (openTravel * 0.06) -
    targets.curWideEe * (dropHeight * 0.03);
  const lowerRigidRiseClose = targets.curClose * Math.min(closeTravel * 0.2, dropHeight * 0.2);
  const netLowerRigidY = lowerRigidRiseClose - lowerRigidDropY;

  if (targets.lowerTeeth) {
    targets.lowerTeeth.position.set(
      targets.lowerTeethRestPos.x,
      targets.lowerTeethRestPos.y + netLowerRigidY,
      targets.lowerTeethRestPos.z -
        targets.curOpenAh * (openTravel * 0.04) +
        targets.curRoundOo * 0.001 -
        targets.curClose * 0.0012
    );
    targets.lowerTeeth.rotation.x =
      targets.lowerTeethRestRotX + targets.curOpenAh * 0.1 - targets.curClose * 0.04;
  }

  if (targets.tongue) {
    // Tongue drops with the floor of the jaw, lifts subtly on EE/OO articulation, and tucks slightly back when closed
    const fullJawDrop =
      targets.curOpenAh * openTravel * 0.72 +
      targets.curRoundOo * openTravel * 0.22 +
      targets.curSnarl * openTravel * 0.14;
    const fullJawRise = targets.curClose * Math.min(closeTravel * 0.36, dropHeight * 0.35);
    const tongueArticulateLift = targets.curWideEe * 0.0022 + targets.curRoundOo * 0.0012;
    const tongueY = (fullJawRise - fullJawDrop) * 0.65 + tongueArticulateLift;
    const tongueZ =
      targets.curOpenAh * 0.0018 +
      targets.curWideEe * 0.0015 -
      targets.curClose * 0.003 -
      targets.curRoundOo * 0.0016;
    targets.tongue.position.set(
      targets.tongueRestPos.x,
      targets.tongueRestPos.y + tongueY,
      targets.tongueRestPos.z + tongueZ
    );
    targets.tongue.rotation.x =
      targets.tongueRestRotX +
      targets.curOpenAh * 0.12 -
      targets.curWideEe * 0.1 -
      targets.curClose * 0.06;
  }

  // 3. Fallback for legacy non-recessed flat/open mouths (only when no sculpted morph targets exist)
  if (targets.morphBindings.length === 0 && targets.fallbackFlatMouth) {
    const openAmt = THREE.MathUtils.clamp(
      targets.curOpenAh * 0.85 + targets.curRoundOo * 0.4 + targets.curWideEe * 0.25,
      0,
      1
    );
    const scaleY = Math.max(0.22, 1 + openAmt * 0.75 - targets.curClose * 0.68);
    const scaleX = Math.max(0.55, 1 + targets.curWideEe * 0.28 + targets.curSmile * 0.14 - targets.curRoundOo * 0.34);
    targets.fallbackFlatMouth.scale.set(
      targets.fallbackFlatMouthRestScale.x * scaleX,
      targets.fallbackFlatMouthRestScale.y * scaleY,
      targets.fallbackFlatMouthRestScale.z
    );
    targets.fallbackFlatMouth.position.y =
      targets.fallbackFlatMouthRestPosY - openAmt * 0.008;
  }

  // 4. Fallback for monster/creature Jaw bone (only when no sculpted morph targets exist)
  if (targets.morphBindings.length === 0 && targets.fallbackJawBone) {
    const jawAngle =
      (targets.curOpenAh * 0.38 +
        targets.curRoundOo * 0.2 +
        targets.curWideEe * 0.14 +
        targets.curSnarl * 0.12) *
      (1 - targets.curClose * 0.85);
    targets.fallbackJawBone.rotation.x = targets.fallbackJawRestRotX + jawAngle;
  }
}
