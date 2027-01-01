import { PAPER } from '../data/scene';
import { edgeKey, facePolygon, planeToView, showsFrontUp, type PaperState } from '../fold';
import { t } from '../i18n';

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** The result diagram of the step card (GDD §10.1): the folded paper from above, painted from the bottom layer up. */
export function Diagram({ state }: { state: PaperState }) {
  const sense = new Map(state.edges.map((e) => [edgeKey(...e.vertices), e.assignment]));
  // Screen coordinates: y down.
  const faces = state.faces.map((_, f) => facePolygon(state, f).map((q) => planeToView(state, q)).map((q) => ({ x: q.x, y: 1 - q.y })));
  const all = faces.flat();
  const [x0, x1] = [Math.min(...all.map((q) => q.x)), Math.max(...all.map((q) => q.x))];
  const [y0, y1] = [Math.min(...all.map((q) => q.y)), Math.max(...all.map((q) => q.y))];
  const size = Math.max(x1 - x0, y1 - y0) * 1.08;
  const viewBox = [(x0 + x1 - size) / 2, (y0 + y1 - size) / 2, size, size].join(' ');
  const order = state.flipped ? [...state.order].reverse() : state.order;
  return (
    <svg class="diagram" viewBox={viewBox} role="img" aria-label={t('juego.diagram')}>
      {order.map((f) => {
        const pts = faces[f];
        const ids = state.faces[f].vertices;
        return (
          <g key={f}>
            <polygon points={pts.map((q) => `${q.x},${q.y}`).join(' ')} fill={css(showsFrontUp(state, f) !== state.flipped ? PAPER.frontColor : PAPER.backColor)} />
            {pts.map((a, i) => {
              const b = pts[(i + 1) % pts.length];
              const mark = sense.get(edgeKey(ids[i], ids[(i + 1) % ids.length])) === 'F';
              return <line key={i} class={mark ? 'diagram-mark' : 'diagram-edge'} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
            })}
          </g>
        );
      })}
    </svg>
  );
}
