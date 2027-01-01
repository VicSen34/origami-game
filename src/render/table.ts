import * as THREE from 'three';
import { TABLE } from '../data/scene';

/** Small deterministic random generator, so the table looks the same every time. */
function rng(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/**
 * Wood grain painted on a canvas in greys; it multiplies the table colour.
 * Grain runs along x and tiles in both directions. Null where there is no
 * canvas (headless runs).
 */
function grainTexture(size: number): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const random = rng(4242);
  const grey = (v: number, a: number) => `rgba(${v},${v},${v},${a})`;
  ctx.fillStyle = grey(215, 1);
  ctx.fillRect(0, 0, size, size);

  // Long wavy fibres. Each wave's period divides the width, so the tile repeats without a seam.
  for (let i = 0; i < 260; i++) {
    const y0 = random() * size;
    const amplitude = 1 + random() * 6;
    const cycles = 1 + Math.floor(random() * 3);
    const phase = random() * Math.PI * 2;
    const dark = random() < 0.35;
    ctx.strokeStyle = dark ? grey(130 + random() * 50, 0.12 + random() * 0.18) : grey(235 + random() * 20, 0.25);
    ctx.lineWidth = 0.6 + random() * (dark ? 2.2 : 1.4);
    for (const wrap of [-size, 0, size]) {
      ctx.beginPath();
      for (let x = 0; x <= size; x += 4) {
        const y = y0 + wrap + Math.sin((x / size) * Math.PI * 2 * cycles + phase) * amplitude;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  // Fine pores.
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = grey(90 + random() * 60, 0.18);
    ctx.fillRect(random() * size, random() * size, 1 + random() * 3, 0.6);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** The wooden table top. Its upper surface is the plane y = 0. */
export function createTable(): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(TABLE.width, TABLE.thickness, TABLE.depth);
  const map = grainTexture(TABLE.textureSize);
  // Keep the grain square: the same repeat per metre in both directions.
  map?.repeat.set(TABLE.textureRepeat, (TABLE.textureRepeat * TABLE.depth) / TABLE.width);
  const material = new THREE.MeshStandardMaterial({ color: TABLE.color, roughness: TABLE.roughness, map });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = -TABLE.thickness / 2;
  mesh.receiveShadow = true;
  mesh.name = 'table';
  return mesh;
}
