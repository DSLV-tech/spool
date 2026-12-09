import * as THREE from 'three';

/** Quanto resta visibile un oggetto che copre Spool. */
const FADED = 0.22;
/** Velocità della dissolvenza (per secondo, esponenziale). */
const RATE = 9;

interface Faded {
  original: THREE.Material | THREE.Material[];
  clones: THREE.Material[];
  opacity: number;
  covering: boolean;
}

/**
 * Gli oggetti fra la camera e Spool diventano trasparenti. La camera evita i collider (`FollowCamera`), ma molti
 * oggetti si vedono senza avere un collider (la macchina da cucire sullo sfondo, gli spilli) e certe pareti stanno
 * proprio alle spalle di Spool (si sale stretti al manichino): lì non c'è un punto da cui guardare, allora si guarda
 * attraverso. Si sfuma una copia del materiale, così gli altri oggetti che lo condividono restano com'erano.
 */
export class Occlusion {
  private readonly ray = new THREE.Raycaster();
  private readonly box = new THREE.Box3();
  private readonly hit = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly faded = new Map<THREE.Mesh, Faded>();

  /** `skip`: oggetti che non si sfumano mai (Spool, la scia, il fantasma, le particelle). */
  constructor(private readonly skip: THREE.Object3D[]) {}

  update(scene: THREE.Scene, camera: THREE.Camera, spool: THREE.Vector3, dt: number): void {
    // Verso il centro di Spool: gli ultimi 60 cm non contano (è la superficie su cui sta o a cui è appoggiato).
    this.target.copy(spool).y += 0.7;
    const from = camera.position;
    const length = from.distanceTo(this.target) - 0.6;
    for (const f of this.faded.values()) f.covering = false;
    if (length > 0) {
      this.ray.set(from, this.target.clone().sub(from).normalize());
      this.ray.far = length;
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || !o.visible) return;
        if (this.skip.some((s) => s === o || isAncestor(s, o))) return;
        const materials = Array.isArray(o.material) ? o.material : [o.material];
        if (!this.faded.has(o) && materials.some((m) => m.transparent)) return;
        // Prima la scatola (costa poco), poi i triangoli.
        this.box.setFromObject(o);
        const near = this.ray.ray.intersectBox(this.box, this.hit);
        if (!near || from.distanceTo(near) > length) return;
        if (this.ray.intersectObject(o, false).length === 0) return;
        this.cover(o).covering = true;
      });
    }
    const k = 1 - Math.exp(-dt * RATE);
    for (const [mesh, f] of this.faded) {
      f.opacity += ((f.covering ? FADED : 1) - f.opacity) * k;
      if (!f.covering && f.opacity > 0.98) {
        mesh.material = f.original;
        for (const c of f.clones) c.dispose();
        this.faded.delete(mesh);
        continue;
      }
      for (const c of f.clones) c.opacity = f.opacity;
    }
  }

  /** Al cambio di livello: la scena vecchia se ne va, con i suoi materiali. */
  clear(): void {
    for (const [mesh, f] of this.faded) {
      mesh.material = f.original;
      for (const c of f.clones) c.dispose();
    }
    this.faded.clear();
  }

  private cover(mesh: THREE.Mesh): Faded {
    const known = this.faded.get(mesh);
    if (known) return known;
    const original = mesh.material;
    const clones = (Array.isArray(original) ? original : [original]).map((m) => {
      const c = m.clone();
      c.transparent = true;
      c.depthWrite = false;
      return c;
    });
    mesh.material = Array.isArray(original) ? clones : clones[0]!;
    const f: Faded = { original, clones, opacity: 1, covering: true };
    this.faded.set(mesh, f);
    return f;
  }
}

function isAncestor(root: THREE.Object3D, o: THREE.Object3D): boolean {
  for (let p = o.parent; p; p = p.parent) if (p === root) return true;
  return false;
}
