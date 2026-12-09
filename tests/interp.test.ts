import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Motion } from '../src/interp';

describe('interpolazione fra i passi', () => {
  it('disegna a metà strada e poi rimette la posa vera', () => {
    const o = new THREE.Object3D();
    const motion = new Motion([o]);
    motion.save(); // primo passo dopo la partenza: non vale ancora
    o.position.set(1, 0, 0);
    motion.save();
    o.position.set(3, 0, 0);
    o.rotation.y = Math.PI / 2;
    motion.blend(0.5);
    expect(o.position.x).toBeCloseTo(2);
    expect(o.rotation.y).toBeCloseTo(Math.PI / 4);
    motion.restore();
    expect(o.position.x).toBe(3);
    expect(o.rotation.y).toBeCloseTo(Math.PI / 2);
  });

  it('dopo una partenza il primo passo non si interpola', () => {
    const o = new THREE.Object3D();
    const motion = new Motion([o]);
    motion.save();
    motion.save();
    motion.reset();
    motion.save(); // posa vecchia, di prima della partenza
    o.position.set(50, 0, 0);
    motion.blend(0.5);
    expect(o.position.x).toBe(50);
    motion.restore();
    motion.save();
    o.position.set(52, 0, 0);
    motion.blend(0.5);
    expect(o.position.x).toBeCloseTo(51);
  });
});
