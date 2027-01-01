import * as THREE from 'three';
import type { Vec2 } from '../fold';
import { FOLD_OVERLAY } from '../data/interaction';
import type { OverlayState } from '../input/foldInput';
import { toWorld } from './paperLayout';

/**
 * Marks drawn over the paper while folding: the crease the fold would make
 * (dashed for valley, dash-dot for mountain, GDD §4.2), the pencil line, and
 * snap markers. Always on top, so the target stays visible under the flap.
 */
export class FoldOverlay {
  readonly group = new THREE.Group();
  private readonly valley = lineMaterial(FOLD_OVERLAY.valleyColor);
  private readonly mountain = lineMaterial(FOLD_OVERLAY.mountainColor);
  private readonly pencil = lineMaterial(FOLD_OVERLAY.pencilColor);
  private readonly markerGeometry = new THREE.RingGeometry(FOLD_OVERLAY.markerRadius * 0.55, FOLD_OVERLAY.markerRadius, 24);
  private readonly markerMaterial = new THREE.MeshBasicMaterial({
    color: FOLD_OVERLAY.markerColor,
    depthTest: false,
    transparent: true,
    side: THREE.DoubleSide,
  });

  constructor() {
    this.group.renderOrder = 10;
    this.group.name = 'fold-overlay';
  }

  /** Height to draw at: just above the paper's top layer. */
  set(o: OverlayState, height: number): void {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      if (child instanceof THREE.Mesh && child.geometry !== this.markerGeometry) child.geometry.dispose();
    }
    if (o.crease) {
      const dotted = o.crease.sense === 'mountain';
      this.group.add(segmentsMesh(o.crease.segments, height, dotted, dotted ? this.mountain : this.valley));
    }
    if (o.pencil) this.group.add(segmentsMesh(o.pencil, height, false, this.pencil, true));
    for (const m of o.markers) {
      const ring = new THREE.Mesh(this.markerGeometry, this.markerMaterial);
      const w = toWorld(m, height);
      ring.position.set(w.x, w.y, w.z);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 11;
      this.group.add(ring);
    }
  }
}

function lineMaterial(color: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, side: THREE.DoubleSide });
}

/**
 * Flat ribbons (WebGL lines are one pixel wide), with the dash pattern
 * written into the geometry: dash, gap (valley) or dash, gap, dot, gap
 * (mountain), or solid.
 */
function segmentsMesh(
  segments: { a: Vec2; b: Vec2 }[],
  height: number,
  dashDot: boolean,
  material: THREE.MeshBasicMaterial,
  solid = false,
): THREE.Mesh {
  const { dash, gap, dot, lineWidth } = FOLD_OVERLAY;
  const pattern = solid ? [Infinity] : dashDot ? [dash, gap, dot, gap] : [dash, gap];
  const positions: number[] = [];
  for (const s of segments) {
    const a = toWorld(s.a, height);
    const b = toWorld(s.b, height);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len === 0) continue;
    const ux = (b.x - a.x) / len;
    const uz = (b.z - a.z) / len;
    const nx = -uz * (lineWidth / 2);
    const nz = ux * (lineWidth / 2);
    let t = 0;
    let k = 0;
    while (t < len) {
      const t1 = Math.min(len, t + pattern[k % pattern.length]);
      if (k % 2 === 0) {
        const x0 = a.x + ux * t;
        const z0 = a.z + uz * t;
        const x1 = a.x + ux * t1;
        const z1 = a.z + uz * t1;
        positions.push(
          x0 - nx, height, z0 - nz, x1 - nx, height, z1 - nz, x1 + nx, height, z1 + nz,
          x0 - nx, height, z0 - nz, x1 + nx, height, z1 + nz, x0 + nx, height, z0 + nz,
        );
      }
      t = t1;
      k++;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 10;
  return mesh;
}
