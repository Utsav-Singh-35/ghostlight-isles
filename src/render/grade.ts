/**
 * The cinematic colour grade, as numbers and a CPU reference. The final post-processing pass
 * (src/render/postfx.ts) runs the same steps in GLSL, in the same order, from these constants:
 * exposure, split toning (cool moonlit shadows, crimson under the Blood Moon, warm highlights),
 * saturation by brightness, luminance-only contrast, Khronos PBR Neutral tone mapping and sRGB.
 * The reference lets property tests prove the grade never breaks the colour code: warm means
 * living, green means dead (see .kiro/specs/cinematic-look).
 */

export type Rgb = readonly [number, number, number];

export const GRADE = {
  exposure: 1.06,
  /** Shadows lean cool (moonlight); under the Blood Moon they lean crimson. Highlights lean warm. */
  shadowTint: [0.88, 1.0, 1.2] as Rgb,
  bloodTint: [1.3, 0.86, 0.88] as Rgb,
  highlightTint: [1.06, 1.0, 0.9] as Rgb,
  /** How far each tint goes at full weight. */
  shadowWeight: 0.5,
  highlightWeight: 0.3,
  /** Luminance below which a colour counts as shadow, and the range that counts as highlight. */
  shadowEnd: 0.22,
  highlightStart: 0.35,
  highlightEnd: 1.4,
  /** Saturation from the darks to the brights. */
  satLow: 0.84,
  satHigh: 1.08,
  satLumaEnd: 0.5,
  /** Contrast on luminance about a mid grey, so hues and saturation are untouched. */
  contrast: 1.08,
  pivot: 0.18,
  /** Screen effects (not in the CPU reference: they depend on where a pixel is). */
  vignette: 0.3,
  grain: 0.032,
  aberration: 0.0014,
} as const;

/** Bloom: only bright things glow (lanterns, ghost lights, flames, the moon, a flare). */
export const BLOOM = { strength: 0.6, radius: 0.55, threshold: 0.6, resolution: 0.5 } as const;

const LUMA: Rgb = [0.2126, 0.7152, 0.0722];

export function luma(c: Rgb): number {
  return c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A tint scaled to luminance 1, so it shifts hue without brightening or darkening. */
export function normalizeTint(t: Rgb): Rgb {
  const l = luma(t);
  return [t[0] / l, t[1] / l, t[2] / l];
}

/** The shadow tint for a Blood Moon amount from 0 (none) to 1 (full). */
export function shadowTint(blood: number): Rgb {
  const b = Math.min(1, Math.max(0, blood));
  const s = GRADE.shadowTint;
  const r = GRADE.bloodTint;
  return normalizeTint([mix(s[0], r[0], b), mix(s[1], r[1], b), mix(s[2], r[2], b)]);
}

/** The grade in linear light, before tone mapping. Mirrors `grade()` in postfx.ts. */
export function gradeLinear(input: Rgb, blood: number): Rgb {
  let c: [number, number, number] = [input[0] * GRADE.exposure, input[1] * GRADE.exposure, input[2] * GRADE.exposure];
  const l0 = luma(c);
  if (l0 <= 1e-9) return [0, 0, 0];
  const ts = shadowTint(blood);
  const th = normalizeTint(GRADE.highlightTint);
  const ws = (1 - smoothstep(0, GRADE.shadowEnd, l0)) * GRADE.shadowWeight;
  const wh = smoothstep(GRADE.highlightStart, GRADE.highlightEnd, l0) * GRADE.highlightWeight;
  c = [c[0] * mix(1, ts[0], ws) * mix(1, th[0], wh), c[1] * mix(1, ts[1], ws) * mix(1, th[1], wh), c[2] * mix(1, ts[2], ws) * mix(1, th[2], wh)];
  const sat = mix(GRADE.satLow, GRADE.satHigh, smoothstep(0.02, GRADE.satLumaEnd, l0));
  const l = luma(c);
  c = [Math.max(0, mix(l, c[0], sat)), Math.max(0, mix(l, c[1], sat)), Math.max(0, mix(l, c[2], sat))];
  // Toning and saturation keep the brightness the light had; contrast then works on it alone.
  const l1 = luma(c);
  const lc = GRADE.pivot * Math.pow(l0 / GRADE.pivot, GRADE.contrast);
  const k = l1 > 1e-9 ? lc / l1 : 0;
  return [c[0] * k, c[1] * k, c[2] * k];
}

/** Khronos PBR Neutral tone mapping, as three.js implements it. Keeps hues true. */
export function neutralToneMap(input: Rgb): Rgb {
  const start = 0.8 - 0.04;
  const desaturation = 0.15;
  let c: [number, number, number] = [input[0], input[1], input[2]];
  const x = Math.min(c[0], c[1], c[2]);
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c = [c[0] - offset, c[1] - offset, c[2] - offset];
  const peak = Math.max(c[0], c[1], c[2]);
  if (peak < start) return c;
  const d = 1 - start;
  const newPeak = 1 - (d * d) / (peak + d - start);
  c = [(c[0] * newPeak) / peak, (c[1] * newPeak) / peak, (c[2] * newPeak) / peak];
  const g = 1 - 1 / (desaturation * (peak - newPeak) + 1);
  return [mix(c[0], newPeak, g), mix(c[1], newPeak, g), mix(c[2], newPeak, g)];
}

/** Linear light to sRGB display values. */
export function toSrgb(c: Rgb): Rgb {
  const f = (v: number) => {
    const x = Math.min(1, Math.max(0, v));
    return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  };
  return [f(c[0]), f(c[1]), f(c[2])];
}

/** sRGB display values to linear light. */
export function fromSrgb(c: Rgb): Rgb {
  const f = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return [f(c[0]), f(c[1]), f(c[2])];
}

/** A hex colour such as '#FFB347' as linear light. */
export function hexToLinear(hex: string): Rgb {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return fromSrgb([((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]);
}

/** What a linear colour looks like on screen after the whole grade, at the centre of the picture. */
export function gradePixel(linear: Rgb, blood: number): Rgb {
  return toSrgb(neutralToneMap(gradeLinear(linear, blood)));
}

/** Hue in degrees, 0 to 360, of a display colour; NaN for greys. */
export function hue(c: Rgb): number {
  const [r, g, b] = c;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-6) return Number.NaN;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
