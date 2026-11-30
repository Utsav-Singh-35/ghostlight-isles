import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BLOOM, GRADE, normalizeTint, shadowTint } from './grade';

const finishVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// The same steps as gradeLinear(), neutralToneMap() and toSrgb() in grade.ts, in the same order.
const finishFragment = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uAspect;
uniform float uCorner;
uniform float uTime;
uniform float uExposure;
uniform vec3 uShadowTint;
uniform vec3 uHighlightTint;
uniform float uShadowWeight;
uniform float uHighlightWeight;
uniform float uShadowEnd;
uniform float uHighlightStart;
uniform float uHighlightEnd;
uniform float uSatLow;
uniform float uSatHigh;
uniform float uSatLumaEnd;
uniform float uContrast;
uniform float uPivot;
uniform float uVignette;
uniform float uGrain;
uniform float uAberration;
varying vec2 vUv;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 grade(vec3 c) {
  c *= uExposure;
  float l0 = luma(c);
  if (l0 <= 1e-9) return vec3(0.0);
  float ws = (1.0 - smoothstep(0.0, uShadowEnd, l0)) * uShadowWeight;
  float wh = smoothstep(uHighlightStart, uHighlightEnd, l0) * uHighlightWeight;
  c *= mix(vec3(1.0), uShadowTint, ws) * mix(vec3(1.0), uHighlightTint, wh);
  float sat = mix(uSatLow, uSatHigh, smoothstep(0.02, uSatLumaEnd, l0));
  float l = luma(c);
  c = max(mix(vec3(l), c, sat), 0.0);
  float l1 = luma(c);
  float lc = uPivot * pow(l0 / uPivot, uContrast);
  return l1 > 1e-9 ? c * (lc / l1) : vec3(0.0);
}

vec3 neutral(vec3 color) {
  const float startCompression = 0.8 - 0.04;
  const float desaturation = 0.15;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < startCompression) return color;
  float d = 1.0 - startCompression;
  float newPeak = 1.0 - d * d / (peak + d - startCompression);
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), g);
}

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 fromCentre = vUv - 0.5;
  vec2 centred = fromCentre * uAspect;
  float r2 = dot(centred, centred);
  // A slight colour fringe toward the edges, as old lenses give.
  vec2 shift = fromCentre * uAberration * r2 * 3.0;
  vec3 col = vec3(texture2D(tDiffuse, vUv + shift).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - shift).b);
  col = grade(col);
  float edge = smoothstep(0.4, 1.05, sqrt(r2) / uCorner);
  col *= 1.0 - uVignette * edge;
  col = toSrgb(neutral(col));
  // Film grain, which also dithers the night sky's gradients so they don't band.
  float n = hash12(gl_FragCoord.xy + vec2(fract(uTime * 7.31) * 913.0, fract(uTime * 3.17) * 571.0)) - 0.5;
  col += n * uGrain * (1.0 - 0.6 * luma(col));
  gl_FragColor = vec4(col, 1.0);
}`;

/** The finishing pass: colour fringe, grade, vignette, tone mapping, sRGB and grain, in one draw. */
class FinishPass extends Pass {
  readonly uniforms: Record<string, THREE.IUniform>;
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor() {
    super();
    this.uniforms = {
      tDiffuse: { value: null },
      uAspect: { value: new THREE.Vector2(1, 1) },
      uCorner: { value: Math.SQRT1_2 },
      uTime: { value: 0 },
      uExposure: { value: GRADE.exposure },
      uShadowTint: { value: new THREE.Vector3(...shadowTint(0)) },
      uHighlightTint: { value: new THREE.Vector3(...normalizeTint(GRADE.highlightTint)) },
      uShadowWeight: { value: GRADE.shadowWeight },
      uHighlightWeight: { value: GRADE.highlightWeight },
      uShadowEnd: { value: GRADE.shadowEnd },
      uHighlightStart: { value: GRADE.highlightStart },
      uHighlightEnd: { value: GRADE.highlightEnd },
      uSatLow: { value: GRADE.satLow },
      uSatHigh: { value: GRADE.satHigh },
      uSatLumaEnd: { value: GRADE.satLumaEnd },
      uContrast: { value: GRADE.contrast },
      uPivot: { value: GRADE.pivot },
      uVignette: { value: GRADE.vignette },
      uGrain: { value: GRADE.grain },
      uAberration: { value: GRADE.aberration },
    };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: finishVertex, fragmentShader: finishFragment, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.material);
  }

  override setSize(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    (this.uniforms.uAspect!.value as THREE.Vector2).set(aspect, 1);
    this.uniforms.uCorner!.value = Math.hypot(aspect * 0.5, 0.5);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.uniforms.tDiffuse!.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.material.dispose();
    this.quad.dispose();
  }
}

/** True when this renderer can draw into half-float targets, which bloom and the grade need. */
export function supportsPostFx(renderer: THREE.WebGLRenderer): boolean {
  return renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
}

/**
 * The High setting's picture: the scene into a 4x multisampled half-float target, bloom on the
 * bright things, then the finishing pass to the screen. Low never builds one.
 */
export class PostFx {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly finish: FinishPass;
  private readonly target: THREE.WebGLRenderTarget;
  private pixelRatio = 1;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    private readonly stillGrain: boolean,
  ) {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.target.texture.name = 'cinematic.scene';
    this.composer = new EffectComposer(renderer, this.target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    this.composer.addPass(this.bloom);
    this.finish = new FinishPass();
    this.composer.addPass(this.finish);
  }

  /** Matches the canvas: CSS pixels and the renderer's pixel ratio. Bloom works at half that. */
  setSize(width: number, height: number, pixelRatio: number): void {
    this.pixelRatio = pixelRatio;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloom.setSize(Math.max(1, Math.round(width * pixelRatio * BLOOM.resolution)), Math.max(1, Math.round(height * pixelRatio * BLOOM.resolution)));
  }

  /** How red the night is, 0 to 1: under the Blood Moon the shadows lean crimson. */
  setBlood(amount: number): void {
    (this.finish.uniforms.uShadowTint!.value as THREE.Vector3).set(...shadowTint(amount));
  }

  render(dt: number, time: number): void {
    this.finish.uniforms.uTime!.value = this.stillGrain ? 0 : time;
    this.composer.render(dt);
  }

  get resolution(): number {
    return this.pixelRatio;
  }

  dispose(): void {
    this.bloom.dispose();
    this.finish.dispose();
    this.composer.dispose();
    this.target.dispose();
    void this.renderer;
  }
}
