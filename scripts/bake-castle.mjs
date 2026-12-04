// Bakes vinish.dev's castle pieces (CC BY 4.0) into small flat-coloured GLBs for Last Light's citadel.
// Each piece becomes one primitive: positions, a colour per vertex from its material, and indices.
// Textures, UVs, normals and tangents are dropped: the game shades flat, and colours read at night.
// Usage: node scripts/bake-castle.mjs <dir with the original GLBs> public/models/vinish
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [from, to] = process.argv.slice(2);
if (!from || !to) {
  console.error('Usage: node scripts/bake-castle.mjs <in dir> <out dir>');
  process.exit(1);
}
const PIECES = ['curtain-wall', 'round-corner-tower', 'square-wall-tower'];
/** Colours by material name, sRGB: pale stone and a light coping so walls read at night (rendering steering). */
const COLOURS = {
  Stone: '#9C968A',
  Stone_Trim: '#CFC8B8',
  Roof_Slate: '#3A4150',
  Iron: '#2A2A30',
  Door_Wood: '#6A4426',
  Void: '#0B0D12',
};
const FALLBACK = '#9C968A';
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (hex) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));

const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const BYTES = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };

function read(path) {
  const glb = readFileSync(path);
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
  const binStart = 20 + jsonLength + 8;
  const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLength));
  const accessor = (index) => {
    const a = json.accessors[index];
    const view = json.bufferViews[a.bufferView];
    const n = SIZE[a.type];
    const size = BYTES[a.componentType];
    const stride = view.byteStride ?? n * size;
    const base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Array(a.count * n);
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < n; k++) {
        const at = base + i * stride + k * size;
        out[i * n + k] = a.componentType === 5126 ? bin.readFloatLE(at) : a.componentType === 5125 ? bin.readUInt32LE(at) : a.componentType === 5123 ? bin.readUInt16LE(at) : bin.readUInt8(at);
      }
    }
    return out;
  };
  return { json, accessor };
}

function bake(name) {
  const { json, accessor } = read(join(from, `${name}.glb`));
  const positions = [];
  const colours = [];
  const indices = [];
  // Every mesh node, with its transform (these pieces have one node and no transform; checked below).
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    if (node.translation || node.rotation || node.scale || node.matrix) throw new Error(`${name}: node ${node.name} has a transform; bake it first`);
    for (const p of json.meshes[node.mesh].primitives) {
      if ((p.mode ?? 4) !== 4) continue;
      const pos = accessor(p.attributes.POSITION);
      const material = json.materials?.[p.material]?.name ?? '';
      const [r, g, b] = rgb(COLOURS[material] ?? FALLBACK);
      const first = positions.length / 3;
      for (let i = 0; i < pos.length; i += 3) {
        positions.push(pos[i], pos[i + 1], pos[i + 2]);
        colours.push(r, g, b);
      }
      const idx = p.indices !== undefined ? accessor(p.indices) : Array.from({ length: pos.length / 3 }, (_, i) => i);
      for (const i of idx) indices.push(first + i);
    }
  }
  const count = positions.length / 3;
  const wide = count > 65535;
  // Binary: positions (float), colours (normalized bytes, padded to 4), indices.
  const posBytes = Buffer.alloc(count * 12);
  for (let i = 0; i < positions.length; i++) posBytes.writeFloatLE(positions[i], i * 4);
  const colBytes = Buffer.alloc(count * 4);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) colBytes.writeUInt8(Math.round(Math.min(1, Math.max(0, colours[i * 3 + k])) * 255), i * 4 + k);
    colBytes.writeUInt8(255, i * 4 + 3);
  }
  const idxBytes = Buffer.alloc(indices.length * (wide ? 4 : 2));
  indices.forEach((v, i) => (wide ? idxBytes.writeUInt32LE(v, i * 4) : idxBytes.writeUInt16LE(v, i * 2)));
  const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
  const parts = [pad(posBytes), pad(colBytes), pad(idxBytes)];
  const offsets = [0, parts[0].length, parts[0].length + parts[1].length];
  const bin = Buffer.concat(parts);
  const min = [0, 1, 2].map((k) => Math.min(...positions.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...positions.filter((_, i) => i % 3 === k)));
  const credit = json.asset?.copyright ?? `"${name}" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0`;
  const out = {
    asset: { version: '2.0', generator: 'Ghostlight Isles scripts/bake-castle.mjs', copyright: `${credit}; textures removed and recoloured with flat colours` },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ name: 'flat', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: offsets[0], byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[1], byteLength: colBytes.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[2], byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5121, normalized: true, count, type: 'VEC4' },
      { bufferView: 2, componentType: wide ? 5125 : 5123, count: indices.length, type: 'SCALAR' },
    ],
  };
  const jsonBytes = Buffer.from(JSON.stringify(out));
  const jsonChunk = Buffer.concat([jsonBytes, Buffer.alloc((4 - (jsonBytes.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + bin.length, 8);
  const chunk = (type, data) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, data]);
  };
  const file = Buffer.concat([header, chunk(0x4e4f534a, jsonChunk), chunk(0x004e4942, bin)]);
  writeFileSync(join(to, `${name}.glb`), file);
  console.log(`${name}.glb: ${count} vertices, ${indices.length / 3} triangles, ${(file.length / 1024).toFixed(0)} KB, bounds ${min.map((v) => v.toFixed(2))} to ${max.map((v) => v.toFixed(2))}`);
}

mkdirSync(to, { recursive: true });
for (const name of PIECES) bake(name);
