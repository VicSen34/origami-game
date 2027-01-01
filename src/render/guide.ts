import { FOLD_OVERLAY, GUIDE } from '../data/interaction';
import type { Vec2 } from '../fold';
import type { Guide } from '../game/guide';
import type { ScreenPoint } from '../input/gestures';

/**
 * The next step, drawn over the paper (GDD §4.4, §5): where to take hold of
 * it (pulsing), which way to drag, and the crease that makes. An SVG over the
 * canvas, like the loupe: the pulse is CSS, so an idle paper still draws no
 * frames, and the marks keep their size on screen.
 */
export class GuideLayer {
  private readonly svg = element('svg', { class: 'guide' });
  private guide: Pick<Guide, 'grabs' | 'arrows' | 'crease'> | null = null;
  /** Hidden while the paper moves or is being folded. */
  visible = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly toScreen: (p: Vec2) => ScreenPoint,
  ) {
    // Right after the canvas: under the UI, and never in the way of a touch.
    canvas.after(this.svg);
  }

  set(guide: Pick<Guide, 'grabs' | 'arrows' | 'crease'> | null): void {
    if (guide === this.guide) return;
    this.guide = guide;
    this.svg.replaceChildren();
    if (!guide) return;
    for (const _ of guide.crease?.segments ?? []) this.svg.append(element('line', { class: 'guide-crease-edge' }), element('line', { class: 'guide-crease' }));
    for (const _ of guide.arrows) this.svg.append(element('path', { class: 'guide-arrow-edge' }), element('path', { class: 'guide-arrow' }));
    guide.grabs.forEach((_, i) => this.svg.append(element('circle', { class: i === 0 ? 'guide-grab first' : 'guide-grab', r: String(GUIDE.grabRadiusPx) })));
  }

  /** Put the marks where the camera sees them; call with every frame. */
  render(): void {
    const g = this.guide;
    this.svg.style.display = g && this.visible ? '' : 'none';
    if (!g || !this.visible) return;
    const nodes = [...this.svg.children];
    for (const { a, b } of g.crease?.segments ?? []) {
      const [p, q] = [this.toScreen(a), this.toScreen(b)];
      const valley = g.crease!.sense === 'valley';
      const color = valley ? FOLD_OVERLAY.valleyColor : FOLD_OVERLAY.mountainColor;
      const ends = { x1: p.x, y1: p.y, x2: q.x, y2: q.y };
      attributes(nodes.shift()!, ends);
      attributes(nodes.shift()!, { ...ends, stroke: `#${color.toString(16)}`, 'stroke-dasharray': valley ? GUIDE.valleyDash : GUIDE.mountainDash });
    }
    for (const { from, to } of g.arrows) {
      const d = arrowPath(this.toScreen(from), this.toScreen(to));
      attributes(nodes.shift()!, { d });
      attributes(nodes.shift()!, { d });
    }
    for (const p of g.grabs) {
      const s = this.toScreen(p);
      attributes(nodes.shift()!, { cx: s.x, cy: s.y });
    }
  }
}

/** A bowed arrow, as in folding diagrams, from the edge of the grab ring to the target. */
function arrowPath(from: ScreenPoint, to: ScreenPoint): string {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const len = Math.hypot(dx, dy) || 1;
  // Bow to the side that is higher on screen.
  const side = dx > 0 || (dx === 0 && dy > 0) ? 1 : -1;
  const c = { x: (from.x + to.x) / 2 + (dy * GUIDE.arrowBow * side), y: (from.y + to.y) / 2 - (dx * GUIDE.arrowBow * side) };
  const out = Math.hypot(c.x - from.x, c.y - from.y) || 1;
  const start = { x: from.x + ((c.x - from.x) / out) * GUIDE.grabRadiusPx, y: from.y + ((c.y - from.y) / out) * GUIDE.grabRadiusPx };
  const angle = Math.atan2(to.y - c.y, to.x - c.x);
  const head = Math.min(GUIDE.arrowHeadPx, len / 3);
  const wing = (turn: number) => `${to.x - head * Math.cos(angle + turn)} ${to.y - head * Math.sin(angle + turn)}`;
  return `M${start.x} ${start.y}Q${c.x} ${c.y} ${to.x} ${to.y}M${wing(0.5)}L${to.x} ${to.y}L${wing(-0.5)}`;
}

function element(name: string, attrs: Record<string, string>): SVGElement {
  const e = document.createElementNS('http://www.w3.org/2000/svg', name);
  attributes(e, attrs);
  return e;
}

function attributes(e: Element, attrs: Record<string, string | number>): void {
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
}
