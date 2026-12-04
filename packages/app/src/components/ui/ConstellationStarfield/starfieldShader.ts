import { Vector2, Vector3 } from 'three';
import { MAX_OUTLINES } from './outlineTargets';

export type StarfieldUniforms = {
  uMorph: { value: number };
  uTime: { value: number };
  uPointer: { value: Vector3 };
  uPull: { value: number };
  uSize: { value: number };
  uReduced: { value: number };
  uDark: { value: number };
  uViewport: { value: Vector2 };
  /** Word centre in world units. */
  uWordCenter: { value: Vector2 };
  /** World units per word-space unit (half the word's width). */
  uWordScale: { value: number };
  /** Radius, in world units, within which the formed word scatters from the cursor. */
  uRepelRadius: { value: number };
  /** Corners of each outline (top-left, top-right, bottom-right, bottom-left) in world units. */
  uQuad: { value: Vector2[] };
};

export function createStarfieldUniforms(): StarfieldUniforms {
  return {
    uMorph: { value: 0 },
    uTime: { value: 0 },
    uPointer: { value: new Vector3() },
    uPull: { value: 0 },
    uSize: { value: 0.04 },
    uReduced: { value: 0 },
    uDark: { value: 0 },
    uViewport: { value: new Vector2(12, 8) },
    uWordCenter: { value: new Vector2(0, 2.5) },
    uWordScale: { value: 4 },
    uRepelRadius: { value: 0.8 },
    uQuad: { value: Array.from({ length: MAX_OUTLINES * 4 }, () => new Vector2()) },
  };
}

export const starfieldVertexShader = /* glsl */ `
attribute vec3 aAmbient;
attribute vec3 aTarget;
attribute float aSeed;
attribute float aGlyph;
attribute vec3 aRelease;

uniform float uMorph;
uniform float uTime;
uniform vec3 uPointer;
uniform float uPull;
uniform float uSize;
uniform float uReduced;
uniform float uDark;
uniform vec2 uViewport;
uniform vec2 uWordCenter;
uniform float uWordScale;
uniform float uRepelRadius;
uniform vec2 uQuad[${MAX_OUTLINES * 4}];

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  // Staggered, smootherstep flight so the word dissolves and reassembles as a
  // long soft wave instead of a hard swap.
  float start = aSeed * 0.42;
  float raw = smoothstep(start, 0.58 + aSeed * 0.42, uMorph);
  float t = raw * raw * raw * (raw * (raw * 6.0 - 15.0) + 10.0);
  float motion = uPull * (1.0 - uReduced);

  vec3 amb = aAmbient;
  amb.x *= uViewport.x * 1.15;
  amb.y *= uViewport.y * 1.1;
  amb.z *= 4.0;

  vec3 word = aTarget;
  word.xy = word.xy * uWordScale + uWordCenter;
  word.z *= 0.45;

  // Released word stars trace an element on the page: u and v across its
  // box, mapped through the four corners measured this frame. Stars with no
  // outline stay parked on the word until one appears, never as free dust.
  float traced = aRelease.z > -0.5 ? 1.0 : 0.0;
  vec3 released = word;
  if (traced > 0.5) {
    int slot = int(aRelease.z + 0.5) * 4;
    vec2 top = mix(uQuad[slot], uQuad[slot + 1], aRelease.x);
    vec2 bottom = mix(uQuad[slot + 3], uQuad[slot + 2], aRelease.x);
    released = vec3(mix(top, bottom, aRelease.y), aAmbient.z * 0.08);
  }

  // Arc the flight: lift toward the camera and drift slightly sideways so the
  // path reads as a constellation moving, not a linear lerp.
  float flight = t * (1.0 - t) * 4.0;
  vec3 settled = mix(released, word, t);
  vec2 travel = word.xy - released.xy;
  float travelLen = length(travel);
  vec2 perp = travelLen > 1e-4
    ? vec2(-travel.y, travel.x) / travelLen
    : vec2(0.0, 1.0);
  settled.xy += perp * (aSeed - 0.5) * flight * travelLen * 0.14;
  settled.z += flight * (0.28 + 0.22 * aSeed) * (1.0 - uReduced);
  vec3 center = mix(amb, settled, aGlyph);

  // Word and outline stars part around the cursor, swirl a little and lift
  // toward the camera, then spring back once it moves on.
  vec2 away = center.xy - uPointer.xy;
  float dist = length(away);
  float falloff = exp(-(dist * dist) / (uRepelRadius * uRepelRadius));
  float repel = motion * aGlyph * falloff * mix(traced * 0.6, 1.0, t);
  vec2 dir = dist > 1e-4 ? away / dist : vec2(0.0, 1.0);
  vec2 swirl = vec2(-dir.y, dir.x) * (aSeed - 0.5);
  center.xy += (dir + swirl * 0.5) * repel * uRepelRadius * 0.4;
  center.z += repel * (0.2 + 0.5 * aSeed);

  vec4 mv = viewMatrix * modelMatrix * vec4(center, 1.0);
  // Word and outline stars are fine-grained so they read as type and line work.
  float size = uSize * (0.6 + 0.8 * aSeed) * mix(1.0, 0.72, aGlyph * max(t, traced)) * (1.0 + repel * 0.3);
  // Stars scale with the short side of the view, so on portrait phones the
  // outlines would come out half as fine as on desktop; bring them back up.
  float portrait = clamp(uViewport.y / uViewport.x - 1.0, 0.0, 1.0);
  float tracing = traced * aGlyph * (1.0 - t);
  size *= 1.0 + 0.8 * portrait * tracing;
  // Soften mid-flight so the swarm reads as motion, not hard dots teleporting.
  size *= 1.0 + 0.18 * flight;
  mv.xy += position.xy * size;

  gl_Position = projectionMatrix * mv;
  vUv = uv;

  float band = fract(aSeed * 17.0);
  vec3 base = mix(vec3(0.102, 0.098, 0.086), vec3(0.949, 0.937, 0.906), uDark);
  vec3 gold = vec3(0.808, 0.722, 0.533);
  vec3 teal = mix(vec3(0.196, 0.510, 0.471), vec3(0.561, 0.710, 0.682), uDark);
  vColor = base;
  if (band > 0.94) vColor = gold;
  else if (band > 0.88) vColor = teal;
  // Disturbed stars warm toward gold so the cursor leaves a visible wake.
  vColor = mix(vColor, gold, repel * 0.35);

  // Only the word and the outlines draw; free-floating dust is never shown.
  float shimmer = mix(1.0, 0.75 + 0.25 * sin(uTime * 2.2 + aSeed * 40.0), (1.0 - uReduced) * traced * (1.0 - t));
  float glyphPresence = mix(traced * shimmer * 1.35, 1.1, t);
  // Keep mid-flight stars faintly visible so the arc doesn't pop in and out.
  glyphPresence = max(glyphPresence, flight * 0.55 * mix(traced, 1.0, t));
  float presence = aGlyph > 0.5 ? glyphPresence : 0.0;
  float strength = mix(0.55, 1.0, uDark);
  vAlpha = min(1.0, presence * strength * (0.3 + 0.45 * aSeed) * (1.0 + repel * 0.9));
}
`;

export const starfieldFragmentShader = /* glsl */ `
uniform float uDark;

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  float dist = length(vUv - vec2(0.5));
  float disc = smoothstep(0.5, 0.12, dist);
  float alpha = disc * vAlpha;
  if (alpha < 0.02) discard;
  // Additive glow on the dark sky; plain alpha ink on the light background.
  vec3 rgb = mix(vColor, vColor * alpha, uDark);
  gl_FragColor = vec4(rgb, alpha);
}
`;
