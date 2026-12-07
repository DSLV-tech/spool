import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mergeStatic } from '../src/merge';

const box = (material: THREE.Material, x: number): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  m.position.x = x;
  return m;
};

describe('unione degli oggetti fermi', () => {
  it('unisce i cloni uguali, porta trasformazioni e ripetizione della texture nei vertici, lascia stare chi si muove', () => {
    const scene = new THREE.Scene();
    const texture = new THREE.Texture();
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    const a = new THREE.MeshStandardMaterial({ color: '#ff0000', map: texture.clone() });
    a.map!.repeat.set(2, 1);
    const b = new THREE.MeshStandardMaterial({ color: '#ff0000', map: texture.clone() });
    const group = new THREE.Group();
    group.position.y = 5;
    group.add(box(a, 10));
    scene.add(group, box(b, -10));
    const moving = box(a.clone(), 0);
    const recolored = new THREE.MeshStandardMaterial({ color: '#ff0000' });
    scene.add(moving, box(recolored, 3), box(recolored, 4));

    const result = mergeStatic(scene, new Set([moving]), new Set([recolored]), new Set());

    // Il mobile resta com'è; i due col materiale che cambia colore restano separati.
    expect(moving.parent).toBe(scene);
    expect(scene.children.filter((c) => (c as THREE.Mesh).material === recolored)).toHaveLength(2);
    const merged = scene.children.filter((c) => c.name.startsWith('uniti: ')) as THREE.Mesh[];
    expect(merged).toHaveLength(1);
    expect(result).toEqual({ before: 4, after: 3 });
    // Il gruppo vuoto se n'è andato.
    expect(group.parent).toBeNull();

    const geo = merged[0]!.geometry;
    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.toArray()).toEqual([-10.5, -0.5, -0.5]);
    expect(geo.boundingBox!.max.toArray()).toEqual([10.5, 5.5, 0.5]);
    // Il primo cubo aveva la texture ripetuta 2 volte in u: le sue UV arrivano a 2, la texture unita a 1.
    const uv = geo.attributes.uv!;
    let maxU = 0;
    for (let i = 0; i < 24; i++) maxU = Math.max(maxU, uv.getX(i));
    expect(maxU).toBe(2);
    expect((merged[0]!.material as THREE.MeshStandardMaterial).map!.repeat.toArray()).toEqual([1, 1]);
  });
});
