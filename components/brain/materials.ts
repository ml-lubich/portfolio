import * as THREE from "three"
import type { PullUniforms } from "./types"

/* ── Create pull-deform uniforms ──────────────────────────────────── */

export function createPullUniforms(): PullUniforms {
  return {
    uPullPoint: { value: new THREE.Vector3() },
    uPullStrength: { value: 0 },
    uPullRadius: { value: 0.35 },
  }
}

/* ── Inject GPU pull-displacement into Three.js material ──────────── */

export function injectPull(mat: THREE.Material, u: PullUniforms) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPullPoint = u.uPullPoint
    shader.uniforms.uPullStrength = u.uPullStrength
    shader.uniforms.uPullRadius = u.uPullRadius
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform vec3 uPullPoint;
        uniform float uPullStrength;
        uniform float uPullRadius;`
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
        {
          vec3 _dir = uPullPoint - transformed;
          float _d = length(_dir);
          if (_d < uPullRadius && _d > 0.001 && uPullStrength > 0.0) {
            float _f = 1.0 - _d / uPullRadius;
            _f *= _f;
            transformed += (_dir / _d) * _f * uPullStrength * 0.12;
          }
        }`
      )
  }
  mat.needsUpdate = true
}

/* ── 5-layer Gaussian orb glow shader (with pull displacement) ────── */

export function makeOrbMaterial(pull?: PullUniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uFade: { value: 0 },
      uSizeMul: { value: 380.0 },
      uPointGlowMul: { value: 1.0 },
      uPullPoint: pull?.uPullPoint ?? { value: new THREE.Vector3() },
      uPullStrength: pull?.uPullStrength ?? { value: 0 },
      uPullRadius: pull?.uPullRadius ?? { value: 0.35 },
    },
    vertexShader: /* glsl */ `
      attribute float size;
      attribute vec3 color;
      varying vec3 vColor;
      uniform float uSizeMul;
      uniform vec3 uPullPoint;
      uniform float uPullStrength;
      uniform float uPullRadius;
      void main() {
        vColor = color;
        vec3 pos = position;
        vec3 _dir = uPullPoint - pos;
        float _d = length(_dir);
        if (_d < uPullRadius && _d > 0.001 && uPullStrength > 0.0) {
          float _f = 1.0 - _d / uPullRadius;
          _f *= _f;
          pos += (_dir / _d) * _f * uPullStrength * 0.12;
        }
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = size * (uSizeMul / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFade;
      uniform float uPointGlowMul;
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;

        // Smooth gaussian layers — no hard edges
        float core   = exp(-d * d * 120.0);
        float inner  = exp(-d * d * 40.0)  * 0.85;
        float mid    = exp(-d * d * 14.0)  * 0.50;
        float outer  = exp(-d * d * 5.0)   * 0.28;
        float fringe = exp(-d * d * 2.0)   * 0.10;

        float intensity = core + inner + mid + outer + fringe;
        // Soft edge fade instead of hard discard boundary
        intensity *= smoothstep(0.5, 0.25, d);
        intensity *= 0.88 + 0.12 * sin(uTime * 5.0);
        intensity *= uFade;
        intensity *= uPointGlowMul;

        // Fringe is white, not the site's blue glow token: it is the widest and
        // dimmest of the five layers, so a blue one puts a cold cast on the
        // halo of every dot. josephheupler.com keeps all five monochrome-to-
        // blue-core. (components/three/neural-orb-demo.tsx keeps the blue
        // token — that demo is not the brain.)
        vec3 color = vec3(1.0, 1.0, 1.0) * fringe
                   + vec3(0.35, 0.65, 0.88) * (outer + mid)
                   + vec3(0.70, 0.82, 0.90) * inner
                   + vec3(0.92, 0.92, 0.94)  * core;
        color = min(color, vec3(1.0));

        gl_FragColor = vec4(color, intensity);
      }
    `,
  })
}

// Crisp 3D wireframe shading comes from the continuous base lines, translucent
// far side, and offset glow line in brain-wireframe.tsx. Avoid a per-line depth
// shader here: on the sparse mobile mesh it made the strands read disconnected.
