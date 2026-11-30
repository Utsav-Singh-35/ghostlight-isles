import fc from 'fast-check';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shadowRole, type MaterialInfo } from './shadows';

const LIT = ['MeshLambertMaterial', 'MeshPhongMaterial', 'MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshToonMaterial'];
const OTHER = ['MeshBasicMaterial', 'ShaderMaterial', 'RawShaderMaterial', 'PointsMaterial', 'SpriteMaterial', 'MeshDepthMaterial', 'LineBasicMaterial'];
const material: fc.Arbitrary<MaterialInfo> = fc.record({ type: fc.constantFrom(...LIT, ...OTHER), transparent: fc.boolean(), visible: fc.boolean() });

describe('cinematic-look spec: shadows', () => {
  // Feature: cinematic-look, Property 5. Validates: Requirements 3.1, 3.2
  it('Property 5: the dead cast no shadow', () => {
    fc.assert(
      fc.property(fc.array(material, { maxLength: 4 }), (materials) => {
        const solid = materials.length > 0 && materials.every((m) => m.visible && !m.transparent && LIT.includes(m.type));
        expect(shadowRole(materials)).toEqual({ cast: solid, receive: solid });
      }),
      { numRuns: 200 },
    );
  });

  it("the game's own materials take the roles the spec gives them", () => {
    const info = (m: THREE.Material) => [{ type: m.type, transparent: m.transparent, visible: m.visible }];
    // Ships, towers, walls and terrain: vertex-coloured Lambert.
    expect(shadowRole(info(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }))).cast).toBe(true);
    // A ghost ship and a ghost troop are see-through.
    expect(shadowRole(info(new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.55 }))).cast).toBe(false);
    // Lantern glass and glows are unlit; the sea and the sky are custom shaders.
    expect(shadowRole(info(new THREE.MeshBasicMaterial())).cast).toBe(false);
    expect(shadowRole(info(new THREE.ShaderMaterial())).receive).toBe(false);
  });
});
