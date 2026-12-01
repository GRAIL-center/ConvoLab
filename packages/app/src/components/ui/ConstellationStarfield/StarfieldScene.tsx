import { useFrame, useThree } from '@react-three/fiber';
import { type RefObject, useMemo, useRef } from 'react';
import {
  type Group,
  Matrix4,
  Plane,
  Ray,
  Raycaster,
  type ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { measureCorners, type OutlineState } from './outlineDom';
import { MAX_OUTLINES } from './outlineTargets';
import { StarInstances } from './StarInstances';
import { createStarfieldUniforms } from './starfieldShader';

export type PointerBridge = {
  clientX: number;
  clientY: number;
  overHero: boolean;
  dragging: boolean;
  lastX: number;
  lastY: number;
  yaw: number;
  pitch: number;
};

/** Soft local breakup under the cursor — strong enough to feel, not a full dissolve. */
const PULL_STRENGTH = 0.38;
/** The word fills this share of its band, so it sits as a quiet lead-in to the headline. */
const WORD_SCALE = 0.58;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Where the word should sit, in CSS pixels relative to the canvas. */
export type WordBox = {
  left: number;
  top: number;
  width: number;
  height: number;
  align: 'start' | 'center';
};

type StarfieldSceneProps = {
  morphTargetRef: RefObject<number>;
  pointerRef: RefObject<PointerBridge>;
  reducedMotionRef: RefObject<boolean>;
  wordBoxRef: RefObject<WordBox | null>;
  outlinesRef: RefObject<OutlineState | null>;
  dark: boolean;
};

export function StarfieldScene({
  morphTargetRef,
  pointerRef,
  reducedMotionRef,
  wordBoxRef,
  outlinesRef,
  dark,
}: StarfieldSceneProps) {
  const cornersPx = useMemo(() => new Float32Array(MAX_OUTLINES * 8), []);
  const groupRef = useRef<Group>(null);
  const materialRef = useRef<ShaderMaterial>(null);
  const halfHeightRef = useRef(0);
  const morph = useRef(morphTargetRef.current ?? 0);
  const { camera, gl, size, viewport } = useThree();
  const uniforms = useMemo(() => createStarfieldUniforms(), []);
  const raycaster = useMemo(() => new Raycaster(), []);
  const ndc = useMemo(() => new Vector2(), []);
  const inverse = useMemo(() => new Matrix4(), []);
  const localRay = useMemo(() => new Ray(), []);
  const hitPoint = useMemo(() => new Vector3(), []);
  const plane = useMemo(() => new Plane(new Vector3(0, 0, 1), 0), []);

  useFrame((_, delta) => {
    const reduced = reducedMotionRef.current === true;
    const target = morphTargetRef.current ?? 0;
    // Slow glide so pin-toggle and scroll release feel continuous, not stepped.
    if (reduced) morph.current = target;
    else morph.current += (target - morph.current) * (1 - Math.exp(-delta * 0.95));

    // ShaderMaterial keeps its own uniform objects. Write those, not the
    // object passed into the JSX, or the GPU never sees the morph.
    const live = materialRef.current?.uniforms;
    if (live) {
      live.uMorph.value = morph.current;
      if (!reduced) live.uTime.value += delta;
      live.uReduced.value = reduced ? 1 : 0;
      live.uDark.value = dark ? 1 : 0;
      live.uViewport.value.set(viewport.width, viewport.height);
      live.uSize.value = Math.min(viewport.width, viewport.height) * 0.0045;

      const box = wordBoxRef.current;
      const halfHeight = halfHeightRef.current;
      if (box && halfHeight > 0 && size.width > 0 && size.height > 0) {
        const halfWidthPx = Math.min(box.width / 2, box.height / 2 / halfHeight) * WORD_SCALE;
        const centerX = box.align === 'start' ? box.left + halfWidthPx : box.left + box.width / 2;
        const centerY = box.top + box.height / 2;
        const unitsPerPx = viewport.width / size.width;
        live.uWordScale.value = halfWidthPx * unitsPerPx;
        const wordHeightPx = halfWidthPx * halfHeight * 2;
        live.uRepelRadius.value = clamp(wordHeightPx * 0.45, 18, 42) * unitsPerPx;
        live.uWordCenter.value.set(
          (centerX / size.width - 0.5) * viewport.width,
          (0.5 - centerY / size.height) * viewport.height
        );
      }
    }

    // Outlined elements move (the phone straightens on scroll, the bubbles
    // drift), so their corners are re-read every frame while stars trace them.
    // Ease the corners toward the measured box so scroll tilt doesn't jitter.
    const outlines = outlinesRef.current;
    if (live && outlines && outlines.targets.length > 0 && morph.current < 0.999) {
      const origin = gl.domElement.getBoundingClientRect();
      if (origin.width > 0 && origin.height > 0) {
        measureCorners(outlines.targets, origin, cornersPx);
        const quad = live.uQuad.value as Vector2[];
        const cornerEase = reduced ? 1 : 1 - Math.exp(-delta * 12);
        for (let k = 0; k < outlines.targets.length * 4; k += 1) {
          const corner = quad[k];
          if (!corner) continue;
          const nextX = ((cornersPx[k * 2] ?? 0) / origin.width - 0.5) * viewport.width;
          const nextY = (0.5 - (cornersPx[k * 2 + 1] ?? 0) / origin.height) * viewport.height;
          if (corner.lengthSq() < 1e-8) corner.set(nextX, nextY);
          else {
            corner.x += (nextX - corner.x) * cornerEase;
            corner.y += (nextY - corner.y) * cornerEase;
          }
        }
      }
    }

    const pointer = pointerRef.current;
    const group = groupRef.current;
    if (!pointer || !group || !live) return;

    if (reduced) {
      pointer.yaw = 0;
      pointer.pitch = 0;
      group.rotation.set(0, 0, 0);
    } else if (!pointer.dragging) {
      const ease = 1 - Math.exp(-delta * 3.2);
      pointer.yaw += (0 - pointer.yaw) * ease;
      pointer.pitch += (0 - pointer.pitch) * ease;
      group.rotation.x = pointer.pitch;
      group.rotation.y = pointer.yaw;
    } else {
      group.rotation.x = pointer.pitch;
      group.rotation.y = pointer.yaw;
    }
    group.updateMatrixWorld();

    const rect = gl.domElement.getBoundingClientRect();
    const tracking = !reduced && pointer.overHero && rect.width > 0 && rect.height > 0;
    let hit: Vector3 | null = null;
    if (tracking) {
      ndc.set(
        ((pointer.clientX - rect.left) / rect.width) * 2 - 1,
        -((pointer.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      inverse.copy(group.matrixWorld).invert();
      localRay.copy(raycaster.ray).applyMatrix4(inverse);
      hit = localRay.intersectPlane(plane, hitPoint);
    }

    // Ease the effect in and out and let the pointer glide, so stars flow
    // around the cursor instead of snapping when it enters or leaves.
    const pull = live.uPull.value;
    if (hit) {
      if (pull < 0.02) live.uPointer.value.copy(hit);
      else live.uPointer.value.lerp(hit, 1 - Math.exp(-delta * 14));
    }
    const pullTarget = hit ? PULL_STRENGTH : 0;
    live.uPull.value = pull + (pullTarget - pull) * (1 - Math.exp(-delta * 7));
  });

  return (
    <group ref={groupRef}>
      <StarInstances
        uniforms={uniforms}
        materialRef={materialRef}
        halfHeightRef={halfHeightRef}
        outlinesRef={outlinesRef}
        dark={dark}
      />
    </group>
  );
}
