// Shrinks a glTF binary (.glb) so it fits the 300 KB model budget, using only core glTF and
// KHR_mesh_quantization, which three.js's GLTFLoader reads without a decoder:
// - keeps only the animations named with --keep, renamed to their short names ("Idle");
// - normals as 8-bit, texture coordinates as 16-bit, joints and weights as 8-bit;
// - skinned positions as 16-bit, with the dequantizing scale folded into the skin's
//   inverse bind matrices (three.js ignores a skinned mesh's node transform, as glTF says);
// - animation rotations as 16-bit;
// - drops everything nothing refers to any more.
// Usage: node scripts/pack-model.mjs <in.glb> <out.glb> --keep Idle,Walk,Run
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output, flag, keepList] = process.argv.slice(2);
if (!input || !output || flag !== '--keep' || !keepList) {
  console.error('Usage: node scripts/pack-model.mjs <in.glb> <out.glb> --keep Idle,Walk,Run');
  process.exit(1);
}
const keep = keepList.split(',').map((s) => s.trim()).filter(Boolean);

const FLOAT = 5126;
const BYTE = 5120;
const UBYTE = 5121;
const SHORT = 5122;
const USHORT = 5123;
const UINT = 5125;
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES = { [BYTE]: 1, [UBYTE]: 1, [SHORT]: 2, [USHORT]: 2, [UINT]: 4, [FLOAT]: 4 };

// --- Read the GLB.
const glb = readFileSync(input);
if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error(`${input} is not a GLB file`);
const jsonLength = glb.readUInt32LE(12);
const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
const binStart = 20 + jsonLength + 8;
const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLength));
if (json.buffers.length !== 1) throw new Error('Only single-buffer GLB files are supported');

/** An accessor's values as plain numbers, ignoring normalization (raw component values). */
function readAccessor(index) {
  const a = json.accessors[index];
  const view = json.bufferViews[a.bufferView];
  const n = COMPONENTS[a.type];
  const size = BYTES[a.componentType];
  const stride = view.byteStride ?? n * size;
  const base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Float64Array(a.count * n);
  for (let i = 0; i < a.count; i++) {
    for (let c = 0; c < n; c++) {
      const at = base + i * stride + c * size;
      let v;
      switch (a.componentType) {
        case FLOAT: v = dv.getFloat32(at, true); break;
        case BYTE: v = dv.getInt8(at); break;
        case UBYTE: v = dv.getUint8(at); break;
        case SHORT: v = dv.getInt16(at, true); break;
        case USHORT: v = dv.getUint16(at, true); break;
        case UINT: v = dv.getUint32(at, true); break;
        default: throw new Error(`Unknown component type ${a.componentType}`);
      }
      out[i * n + c] = v;
    }
  }
  return { values: out, count: a.count, n, accessor: a };
}

// --- The new buffer: every view 4-byte aligned.
const chunks = [];
let binLength = 0;
const newViews = [];
const newAccessors = [];
/** Placeholder view index for pooled accessors, fixed once the pool is written. */
const POOL = -1;
const pool = [];
let poolLength = 0;
function addView(bytes, extra = {}) {
  const pad = (4 - (binLength % 4)) % 4;
  if (pad) {
    chunks.push(Buffer.alloc(pad));
    binLength += pad;
  }
  newViews.push({ buffer: 0, byteOffset: binLength, byteLength: bytes.length, ...extra });
  chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  binLength += bytes.length;
  return newViews.length - 1;
}
/**
 * Writes values as `componentType`, padding each element to `stride` bytes, and adds an accessor.
 * `vertex` views get a byteStride and a target, as glTF wants for vertex attributes.
 */
function addAccessor(values, count, type, componentType, { normalized = false, vertex = false, indices = false, min, max } = {}) {
  const n = COMPONENTS[type];
  const size = BYTES[componentType];
  const element = n * size;
  const stride = vertex ? Math.ceil(element / 4) * 4 : element;
  const bytes = new Uint8Array(stride * count);
  const dv = new DataView(bytes.buffer);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < n; c++) {
      const at = i * stride + c * size;
      const v = values[i * n + c];
      switch (componentType) {
        case FLOAT: dv.setFloat32(at, v, true); break;
        case BYTE: dv.setInt8(at, v); break;
        case UBYTE: dv.setUint8(at, v); break;
        case SHORT: dv.setInt16(at, v, true); break;
        case USHORT: dv.setUint16(at, v, true); break;
        case UINT: dv.setUint32(at, v, true); break;
      }
    }
  }
  let accessor;
  if (vertex || indices) {
    const view = addView(bytes, vertex ? { byteStride: stride, target: 34962 } : { target: 34963 });
    accessor = { bufferView: view, componentType, count, type };
  } else {
    // Animation and skin data share one view: fewer views, a smaller file.
    poolLength += (4 - (poolLength % 4)) % 4;
    accessor = { bufferView: POOL, byteOffset: poolLength, componentType, count, type };
    pool.push({ at: poolLength, bytes });
    poolLength += bytes.length;
  }
  if (normalized) accessor.normalized = true;
  if (min) accessor.min = min;
  if (max) accessor.max = max;
  newAccessors.push(accessor);
  return newAccessors.length - 1;
}
/** Copies an accessor unchanged (but tightly packed, into the new buffer). */
function copyAccessor(index, opts = {}) {
  const { values, count, accessor } = readAccessor(index);
  return addAccessor(values, count, accessor.type, accessor.componentType, {
    normalized: accessor.normalized === true,
    min: accessor.min,
    max: accessor.max,
    ...opts,
  });
}

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
const minMax = (values, n) => {
  const min = new Array(n).fill(Infinity);
  const max = new Array(n).fill(-Infinity);
  for (let i = 0; i < values.length; i++) {
    const c = i % n;
    if (values[i] < min[c]) min[c] = values[i];
    if (values[i] > max[c]) max[c] = values[i];
  }
  return { min, max };
};

// --- Which skin each mesh uses, so skinned positions can be quantized safely.
const skinOfMesh = new Map();
for (const node of json.nodes) {
  if (node.mesh === undefined) continue;
  if (node.skin === undefined) skinOfMesh.set(node.mesh, skinOfMesh.has(node.mesh) ? 'mixed' : null);
  else skinOfMesh.set(node.mesh, skinOfMesh.has(node.mesh) && skinOfMesh.get(node.mesh) !== node.skin ? 'mixed' : node.skin);
}
const meshesOfSkin = new Map();
for (const [mesh, skin] of skinOfMesh) if (typeof skin === 'number') meshesOfSkin.set(skin, [...(meshesOfSkin.get(skin) ?? []), mesh]);
/** Per skin: the dequantizing transform folded into its inverse bind matrices. */
const skinDequant = new Map();

// --- Meshes.
for (const [meshIndex, mesh] of json.meshes.entries()) {
  const skin = skinOfMesh.get(meshIndex);
  const quantizePositions = typeof skin === 'number' && meshesOfSkin.get(skin).length === 1 && mesh.primitives.length === 1;
  for (const prim of mesh.primitives) {
    if (prim.targets) throw new Error('Morph targets are not supported');
    const attrs = {};
    for (const [name, index] of Object.entries(prim.attributes)) {
      const { values, count, accessor } = readAccessor(index);
      if (name === 'POSITION' && quantizePositions && accessor.componentType === FLOAT) {
        const { min, max } = minMax(values, 3);
        const center = min.map((m, c) => (m + max[c]) / 2);
        const half = min.map((m, c) => Math.max((max[c] - m) / 2, 1e-9));
        const q = new Float64Array(values.length);
        for (let i = 0; i < values.length; i++) q[i] = clampInt(((values[i] - center[i % 3]) / half[i % 3]) * 32767, -32767, 32767);
        const b = minMax(q, 3);
        attrs[name] = addAccessor(q, count, 'VEC3', SHORT, { normalized: true, vertex: true, min: b.min, max: b.max });
        skinDequant.set(skin, { center, half });
      } else if (name === 'POSITION') {
        attrs[name] = copyAccessor(index, { vertex: true });
      } else if (name === 'NORMAL' && accessor.componentType === FLOAT) {
        const q = new Float64Array(values.length);
        for (let i = 0; i < count; i++) {
          const x = values[i * 3];
          const y = values[i * 3 + 1];
          const z = values[i * 3 + 2];
          const len = Math.hypot(x, y, z) || 1;
          q[i * 3] = clampInt((x / len) * 127, -127, 127);
          q[i * 3 + 1] = clampInt((y / len) * 127, -127, 127);
          q[i * 3 + 2] = clampInt((z / len) * 127, -127, 127);
        }
        attrs[name] = addAccessor(q, count, 'VEC3', BYTE, { normalized: true, vertex: true });
      } else if (name.startsWith('TEXCOORD_') && accessor.componentType === FLOAT && values.every((v) => v >= 0 && v <= 1)) {
        const q = values.map((v) => clampInt(v * 65535, 0, 65535));
        attrs[name] = addAccessor(q, count, 'VEC2', USHORT, { normalized: true, vertex: true });
      } else if (name.startsWith('JOINTS_') && values.every((v) => v < 256)) {
        attrs[name] = addAccessor(values, count, 'VEC4', UBYTE, { vertex: true });
      } else if (name.startsWith('WEIGHTS_') && accessor.componentType === FLOAT) {
        const q = new Float64Array(values.length);
        for (let i = 0; i < count; i++) {
          const w = [0, 1, 2, 3].map((c) => values[i * 4 + c]);
          const sum = w.reduce((s, v) => s + v, 0) || 1;
          const scaled = w.map((v) => Math.round((v / sum) * 255));
          // Rounding can leave the sum off 255: the heaviest weight takes the difference.
          const heaviest = scaled.indexOf(Math.max(...scaled));
          scaled[heaviest] += 255 - scaled.reduce((s, v) => s + v, 0);
          scaled.forEach((v, c) => (q[i * 4 + c] = v));
        }
        attrs[name] = addAccessor(q, count, 'VEC4', UBYTE, { normalized: true, vertex: true });
      } else {
        attrs[name] = copyAccessor(index, { vertex: true });
      }
    }
    prim.attributes = attrs;
    if (prim.indices !== undefined) {
      const { values, count } = readAccessor(prim.indices);
      const max = values.reduce((m, v) => Math.max(m, v), 0);
      prim.indices = addAccessor(values, count, 'SCALAR', max < 65536 ? USHORT : UINT, { indices: true });
    }
  }
}

// --- Skins: fold the dequantizing transform into the inverse bind matrices.
for (const [skinIndex, skinDef] of json.skins.entries()) {
  if (skinDef.inverseBindMatrices === undefined) continue;
  const { values, count } = readAccessor(skinDef.inverseBindMatrices);
  const dq = skinDequant.get(skinIndex);
  if (dq) {
    // IBM' = IBM · M, with M = translate(center) · scale(half): column-major 4×4 matrices.
    const M = [dq.half[0], 0, 0, 0, 0, dq.half[1], 0, 0, 0, 0, dq.half[2], 0, dq.center[0], dq.center[1], dq.center[2], 1];
    for (let k = 0; k < count; k++) {
      const A = values.slice(k * 16, k * 16 + 16);
      for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 4; row++) {
          let s = 0;
          for (let i = 0; i < 4; i++) s += A[i * 4 + row] * M[col * 4 + i];
          values[k * 16 + col * 4 + row] = s;
        }
      }
    }
  }
  skinDef.inverseBindMatrices = addAccessor(values, count, 'MAT4', FLOAT);
}

// --- Animations: keep the named ones; rotations as 16-bit.
// Exporters write "Armature|Armature|Idle|Armature|Idle", cut at 80 characters: the first
// part that isn't the armature's name is the whole animation name.
const shortName = (name) => {
  const parts = String(name).split('|').filter((p) => p && !/Armature$/.test(p));
  return parts[0] ?? name;
};
const REST = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
const restValue = (node, path) => node[path] ?? REST[path];
const kept = [];
let dropped = 0;
for (const anim of json.animations ?? []) {
  const name = shortName(anim.name);
  if (!keep.includes(name)) continue;
  const inputs = new Map();
  const channels = [];
  const samplers = [];
  for (const channel of anim.channels) {
    const sampler = anim.samplers[channel.sampler];
    const path = channel.target.path;
    const { values, count, n, accessor } = readAccessor(sampler.output);
    const scale = accessor.normalized ? (accessor.componentType === SHORT ? 1 / 32767 : accessor.componentType === BYTE ? 1 / 127 : 1) : 1;
    const first = Array.from(values.slice(0, n), (v) => v * scale);
    const constant = sampler.interpolation !== 'CUBICSPLINE' && values.every((v, i) => Math.abs(v * scale - first[i % n]) < 1e-6);
    const rest = restValue(json.nodes[channel.target.node], path);
    // A track that holds the bone still at its rest pose does nothing: three.js blends back
    // to the rest pose for any bone a clip leaves out.
    if (constant && first.every((v, i) => Math.abs(v - rest[i]) < 1e-5)) {
      dropped++;
      continue;
    }
    const out = {};
    if (sampler.interpolation && sampler.interpolation !== 'LINEAR') out.interpolation = sampler.interpolation;
    let keys = values;
    let keyCount = count;
    if (constant) {
      // A bone held still somewhere else needs one key, not a whole track.
      const t = readAccessor(sampler.input).values[0];
      out.input = addAccessor([t], 1, 'SCALAR', FLOAT, { min: [t], max: [t] });
      keys = values.slice(0, n);
      keyCount = 1;
    } else {
      // Samplers often share one time track: write it once.
      if (!inputs.has(sampler.input)) inputs.set(sampler.input, copyAccessor(sampler.input));
      out.input = inputs.get(sampler.input);
    }
    if (path === 'rotation' && accessor.componentType === FLOAT) {
      out.output = addAccessor(keys.map((v) => clampInt(v * 32767, -32767, 32767)), keyCount, 'VEC4', SHORT, { normalized: true });
    } else {
      out.output = addAccessor(keys, keyCount, accessor.type, accessor.componentType, { normalized: accessor.normalized === true });
    }
    samplers.push(out);
    channels.push({ sampler: samplers.length - 1, target: channel.target });
  }
  kept.push({ name, channels, samplers });
}
if (dropped) console.log(`dropped ${dropped} animation tracks that only held a bone at rest`);
const missing = keep.filter((name) => !kept.some((a) => a.name === name));
if (missing.length) throw new Error(`No animation named ${missing.join(', ')}`);
json.animations = kept.sort((a, b) => keep.indexOf(a.name) - keep.indexOf(b.name));

// --- Images stay as they are.
for (const image of json.images ?? []) {
  if (image.bufferView === undefined) continue;
  const v = json.bufferViews[image.bufferView];
  image.bufferView = addView(new Uint8Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0), v.byteLength));
}

// --- The pooled animation and skin data, as one view.
if (pool.length) {
  const bytes = new Uint8Array(poolLength);
  for (const { at, bytes: b } of pool) bytes.set(b, at);
  const view = addView(bytes);
  for (const a of newAccessors) if (a.bufferView === POOL) a.bufferView = view;
}

// --- Tidy the JSON: materials nothing uses, exporter notes, and float noise in node transforms.
const usedMaterials = [...new Set(json.meshes.flatMap((m) => m.primitives.map((p) => p.material)).filter((m) => m !== undefined))].sort((a, b) => a - b);
const materialIndex = new Map(usedMaterials.map((m, i) => [m, i]));
json.materials = usedMaterials.map((m) => {
  const { extras: _extras, ...rest } = json.materials[m];
  return rest;
});
for (const mesh of json.meshes) for (const p of mesh.primitives) if (p.material !== undefined) p.material = materialIndex.get(p.material);
const round = (v) => (Math.abs(v) < 1e-9 ? 0 : Number(v.toPrecision(7)));
for (const node of json.nodes) {
  delete node.extras;
  for (const path of ['translation', 'rotation', 'scale']) {
    if (!node[path]) continue;
    node[path] = node[path].map(round);
    if (node[path].every((v, i) => Math.abs(v - REST[path][i]) < 1e-7)) delete node[path];
  }
}
for (const mesh of json.meshes) delete mesh.extras;

// Nine significant digits give back the same 32-bit float.
const float32Text = (v) => Number(Math.fround(v).toPrecision(9));
for (const a of newAccessors) {
  if (a.componentType !== FLOAT) continue;
  if (a.min) a.min = a.min.map(float32Text);
  if (a.max) a.max = a.max.map(float32Text);
}
json.accessors = newAccessors;
json.bufferViews = newViews;
json.buffers = [{ byteLength: binLength }];
json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'KHR_mesh_quantization'])];
json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), 'KHR_mesh_quantization'])];
json.asset = { ...json.asset, generator: `${json.asset.generator ?? 'unknown'}, packed by scripts/pack-model.mjs` };

// --- Write the GLB.
const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
const jsonPadded = Buffer.concat([jsonBytes, Buffer.alloc((4 - (jsonBytes.length % 4)) % 4, 0x20)]);
const binBytes = Buffer.concat(chunks);
const binPadded = Buffer.concat([binBytes, Buffer.alloc((4 - (binBytes.length % 4)) % 4)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonPadded.length + 8 + binPadded.length, 8);
const chunkHeader = (length, type) => {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(length, 0);
  b.writeUInt32LE(type, 4);
  return b;
};
writeFileSync(output, Buffer.concat([header, chunkHeader(jsonPadded.length, 0x4e4f534a), jsonPadded, chunkHeader(binPadded.length, 0x004e4942), binPadded]));
console.log(`${output}: ${Math.round((12 + 16 + jsonPadded.length + binPadded.length) / 1024)} KB (was ${Math.round(glb.length / 1024)} KB), animations ${json.animations.map((a) => a.name).join(', ')}`);
