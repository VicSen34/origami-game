import * as THREE from 'three';
import type { PaperState } from '../fold';
import { PAPER } from '../data/scene';
import type { Layout } from './paperLayout';

/**
 * The paper as one mesh (architecture §4.1): a non-indexed BufferGeometry
 * rebuilt from a Layout whenever it changes (a few hundred triangles), with
 * two material groups, the coloured front and the white back. Both use the
 * crease texture, painted in paper space, so marks stay on the paper however
 * it is folded.
 */
export class PaperMesh {
  readonly mesh: THREE.Mesh;
  private readonly creases: CreaseTexture | null;
  private readonly front: THREE.MeshStandardMaterial;
  private readonly back: THREE.MeshStandardMaterial;

  constructor() {
    this.creases = CreaseTexture.create();
    const map = this.creases?.texture ?? null;
    this.front = new THREE.MeshStandardMaterial({ color: PAPER.frontColor, roughness: PAPER.roughness, map });
    this.back = new THREE.MeshStandardMaterial({ color: PAPER.backColor, roughness: PAPER.roughness, map });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), [this.front, this.back]);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    // The geometry changes every frame of an animation; its bounds are not kept up to date.
    this.mesh.frustumCulled = false;
    this.mesh.name = 'paper';
  }

  /** Repaint the crease marks for a state (cheap to call repeatedly with the same state). */
  setCreases(state: PaperState): void {
    this.creases?.draw(state);
  }

  setLayout(layout: Layout): void {
    const front: number[][] = [[], [], []];
    const back: number[][] = [[], [], []];
    const target = (side: 'front' | 'back') => (side === 'front' ? front : back);

    for (const panel of layout.panels) {
      const { points, uv } = panel;
      // Fan triangulation; panels are convex.
      for (let i = 1; i + 1 < points.length; i++) {
        const tri = [0, i, i + 1];
        const [pos, nrm, tex] = target(panel.a);
        pushTriangle(pos, nrm, tex, tri.map((k) => points[k]), tri.map((k) => uv[k]));
        const rev = [0, i + 1, i];
        const [pos2, nrm2, tex2] = target(panel.b);
        pushTriangle(pos2, nrm2, tex2, rev.map((k) => points[k]), rev.map((k) => uv[k]));
      }
    }

    const geometry = new THREE.BufferGeometry();
    const frontCount = front[0].length / 3;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...front[0], ...back[0]], 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute([...front[1], ...back[1]], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([...front[2], ...back[2]], 2));
    geometry.addGroup(0, frontCount, 0);
    geometry.addGroup(frontCount, back[0].length / 3, 1);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
  }
}

function pushTriangle(
  pos: number[],
  nrm: number[],
  tex: number[],
  p: { x: number; y: number; z: number }[],
  uv: { x: number; y: number }[],
): void {
  const ux = p[1].x - p[0].x;
  const uy = p[1].y - p[0].y;
  const uz = p[1].z - p[0].z;
  const vx = p[2].x - p[0].x;
  const vy = p[2].y - p[0].y;
  const vz = p[2].z - p[0].z;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len === 0) return; // degenerate sliver: nothing to draw
  nx /= len;
  ny /= len;
  nz /= len;
  for (let k = 0; k < 3; k++) {
    pos.push(p[k].x, p[k].y, p[k].z);
    nrm.push(nx, ny, nz);
    tex.push(uv[k].x, uv[k].y);
  }
}

/**
 * Crease marks painted on a canvas in paper space: folded creases a little
 * darker than the marks of unfolded ones, and a faint line at the borders. The colour multiplies the
 * material's, so white leaves the paper as it is.
 */
class CreaseTexture {
  readonly texture: THREE.CanvasTexture;
  private drawn: PaperState | null = null;

  private constructor(private readonly ctx: CanvasRenderingContext2D) {
    this.texture = new THREE.CanvasTexture(ctx.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  /** Null where there is no canvas (headless runs). */
  static create(): CreaseTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PAPER.creaseTextureSize;
    const ctx = canvas.getContext('2d');
    return ctx ? new CreaseTexture(ctx) : null;
  }

  draw(state: PaperState): void {
    if (state === this.drawn) return;
    this.drawn = state;
    const { ctx } = this;
    const size = ctx.canvas.width;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.lineCap = 'round';
    ctx.lineWidth = PAPER.creaseWidth;
    for (const e of state.edges) {
      // Borders get a faint line too, so the cut edge of a flap lying on paper reads (GDD §4.5: misalignment shows).
      const alpha = e.assignment === 'B' ? PAPER.borderAlpha : e.assignment === 'F' ? PAPER.markAlpha : PAPER.creaseAlpha;
      ctx.strokeStyle = `rgba(60, 45, 35, ${alpha})`;
      const a = state.vertices[e.vertices[0]];
      const b = state.vertices[e.vertices[1]];
      ctx.beginPath();
      // Paper y is up; canvas y is down (the texture is flipped back on upload).
      ctx.moveTo(a.x * size, (1 - a.y) * size);
      ctx.lineTo(b.x * size, (1 - b.y) * size);
      ctx.stroke();
    }
    this.texture.needsUpdate = true;
  }
}
