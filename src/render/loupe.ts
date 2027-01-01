import * as THREE from 'three';
import type { Vec2 } from '../fold';
import { FOLD_INPUT } from '../data/interaction';
import type { ScreenPoint } from '../input/gestures';
import { toWorld } from './paperLayout';

/**
 * Magnifier bubble for touch (GDD §4.2): shows the paper under the finger at
 * 2×, always straight from above (GDD §4.6), floating above the finger so the
 * finger does not cover it. A second small canvas with its own renderer,
 * round by CSS.
 */
export class Loupe {
  private readonly wrap: HTMLDivElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.001, 5);
  private target: { paper: Vec2; screen: ScreenPoint } | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly main: THREE.PerspectiveCamera,
    private readonly toScreen: (p: Vec2) => ScreenPoint,
  ) {
    this.wrap = document.createElement('div');
    this.wrap.className = 'loupe';
    this.wrap.hidden = true;
    const size = FOLD_INPUT.loupe.sizePx;
    this.wrap.style.width = this.wrap.style.height = `${size}px`;
    host.append(this.wrap);
  }

  get visible(): boolean {
    return this.target !== null;
  }

  show(target: { paper: Vec2; screen: ScreenPoint } | null): void {
    this.target = target;
    this.wrap.hidden = target === null;
  }

  /** Draw the bubble; call after the main render. */
  render(scene: THREE.Scene, height: number): void {
    const t = this.target;
    if (!t) return;
    const { sizePx, magnification, offsetPx } = FOLD_INPUT.loupe;
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ antialias: true });
      this.renderer.shadowMap.enabled = true;
      this.renderer.toneMapping = THREE.NeutralToneMapping;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.setSize(sizePx, sizePx);
      this.wrap.append(this.renderer.domElement);
    }

    // Float above the finger, kept on screen.
    const w = this.host.clientWidth;
    let left = t.screen.x - sizePx / 2;
    let top = t.screen.y - offsetPx - sizePx / 2;
    left = Math.min(Math.max(4, left), w - sizePx - 4);
    if (top < 4) top = t.screen.y + offsetPx - sizePx / 2; // no room above: go below
    this.wrap.style.transform = `translate(${left}px, ${top}px)`;

    // Scale: the main view's pixels per metre at that point, times the magnification.
    const centre = toWorld(t.paper, height);
    const a = this.toScreen(t.paper);
    const b = this.toScreen({ x: t.paper.x + 0.01, y: t.paper.y });
    const c = this.toScreen({ x: t.paper.x, y: t.paper.y + 0.01 });
    const pxPerView = Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - a.x, c.y - a.y)) / 0.01;
    // One view unit is the paper's side in metres.
    const pxPerMetre = pxPerView / (toWorld({ x: 1, y: 0 }, 0).x - toWorld({ x: 0, y: 0 }, 0).x);
    const half = sizePx / 2 / (pxPerMetre * magnification);
    this.camera.left = this.camera.bottom = -half;
    this.camera.right = this.camera.top = half;
    this.camera.updateProjectionMatrix();

    // Straight down, turned like the main camera so the bubble matches the view.
    const forward = this.main.getWorldDirection(new THREE.Vector3());
    const up = new THREE.Vector3(forward.x, 0, forward.z);
    if (up.lengthSq() < 1e-4) up.set(this.main.up.x, 0, this.main.up.z);
    up.normalize();
    this.camera.position.set(centre.x, centre.y + 1, centre.z);
    this.camera.up.copy(up);
    this.camera.lookAt(centre.x, centre.y, centre.z);
    this.renderer.render(scene, this.camera);
  }
}
