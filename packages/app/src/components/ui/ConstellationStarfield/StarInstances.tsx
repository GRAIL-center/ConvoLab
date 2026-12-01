import { useFrame } from '@react-three/fiber';
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  type BufferGeometry,
  type InstancedBufferAttribute,
  type InstancedMesh,
  type Material,
  Matrix4,
  NormalBlending,
  type ShaderMaterial,
} from 'three';
import { buildConstellationTargets, canvasGlyphSampler } from './buildConstellationTargets';
import type { OutlineState } from './outlineDom';
import { buildOutlineRelease } from './outlineTargets';
import {
  type StarfieldUniforms,
  starfieldFragmentShader,
  starfieldVertexShader,
} from './starfieldShader';

const GLYPH_FONT = '500 220px Newsreader';

const meshArgs = (count: number) =>
  [undefined, undefined, count] as unknown as [BufferGeometry, Material, number];

export function StarInstances({
  uniforms,
  materialRef,
  halfHeightRef,
  outlinesRef,
  dark,
}: {
  uniforms: StarfieldUniforms;
  materialRef: RefObject<ShaderMaterial | null>;
  halfHeightRef: RefObject<number>;
  outlinesRef: RefObject<OutlineState | null>;
  dark: boolean;
}) {
  const data = useMemo(() => {
    const fontReady = typeof document !== 'undefined' && document.fonts?.check(GLYPH_FONT);
    const sampler = fontReady ? canvasGlyphSampler() : null;
    return buildConstellationTargets(sampler ? { sampleGlyphs: sampler } : {});
  }, []);
  const meshRef = useRef<InstancedMesh>(null);
  const release = useMemo(() => buildOutlineRelease(data.count, data.glyphCount, []), [data]);
  const outlineVersion = useRef(-1);

  // Re-lay the released stars whenever the set of outlined elements changes.
  useFrame(() => {
    const state = outlinesRef.current;
    if (!state || state.version === outlineVersion.current) return;
    const attribute = meshRef.current?.geometry.getAttribute('aRelease') as
      | InstancedBufferAttribute
      | undefined;
    if (!attribute) return;
    outlineVersion.current = state.version;
    const shapes = state.targets.map((target) => target.shape);
    (attribute.array as Float32Array).set(buildOutlineRelease(data.count, data.glyphCount, shapes));
    attribute.needsUpdate = true;
  });

  useLayoutEffect(() => {
    halfHeightRef.current = data.halfHeight;
    const mesh = meshRef.current;
    if (!mesh) return;
    const identity = new Matrix4();
    for (let i = 0; i < data.count; i += 1) mesh.setMatrixAt(i, identity);
    mesh.instanceMatrix.needsUpdate = true;
  }, [data, halfHeightRef]);

  // If Newsreader wasn't ready for the first build the bitmap word shows until
  // it loads; then the targets are resampled and written into the same buffer.
  useEffect(() => {
    let cancelled = false;
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    const load = fonts
      ? fonts.load(GLYPH_FONT).then(
          () => fonts.ready,
          () => fonts.ready
        )
      : Promise.resolve();

    load.then(() => {
      if (cancelled) return;
      const sampler = canvasGlyphSampler();
      if (!sampler) return;
      const next = buildConstellationTargets({ sampleGlyphs: sampler });
      const geometry = meshRef.current?.geometry;
      if (!geometry) return;
      const attribute = geometry.getAttribute('aTarget') as InstancedBufferAttribute | undefined;
      if (!attribute) return;
      (attribute.array as Float32Array).set(next.target);
      attribute.needsUpdate = true;
      halfHeightRef.current = next.halfHeight;
    });

    return () => {
      cancelled = true;
    };
  }, [halfHeightRef]);

  return (
    <instancedMesh ref={meshRef} args={meshArgs(data.count)} frustumCulled={false}>
      <planeGeometry args={[1, 1]}>
        <instancedBufferAttribute attach="attributes-aAmbient" args={[data.ambient, 3]} />
        <instancedBufferAttribute attach="attributes-aTarget" args={[data.target, 3]} />
        <instancedBufferAttribute attach="attributes-aSeed" args={[data.seed, 1]} />
        <instancedBufferAttribute attach="attributes-aGlyph" args={[data.glyph, 1]} />
        <instancedBufferAttribute attach="attributes-aRelease" args={[release, 3]} />
      </planeGeometry>
      <shaderMaterial
        ref={materialRef}
        vertexShader={starfieldVertexShader}
        fragmentShader={starfieldFragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={dark ? AdditiveBlending : NormalBlending}
        toneMapped={false}
      />
    </instancedMesh>
  );
}
