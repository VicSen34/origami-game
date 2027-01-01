import { describe, expect, it } from 'vitest';
import { checkInvariants } from './invariants';
import { current, replay } from './history';
import { SEQUENCES } from './sequences';
import { IDENTITY } from './geometry';
import type { PaperState } from './state';

/** The checker must notice broken states, or the property tests prove nothing. */
describe('checkInvariants catches', () => {
  const book = current(replay(SEQUENCES.book));
  const blintz = current(replay(SEQUENCES.blintz));
  const broken = (s: PaperState, patch: Partial<PaperState>) => checkInvariants({ ...s, ...patch });

  it('a torn crease', () => {
    const faces = book.faces.map((f, i) => (i === 0 ? { ...f, transform: { ...IDENTITY, e: 0.2 } } : f));
    expect(broken(book, { faces }).join()).toMatch(/torn/);
  });

  it('a stacking order that contradicts the creases', () => {
    expect(broken(book, { order: [...book.order].reverse() }).join()).toMatch(/assignment disagrees/);
  });

  it('a wrong assignment, and a fold marked flat', () => {
    const swapped = book.edges.map((e) => (e.assignment === 'V' ? { ...e, assignment: 'M' as const } : e));
    expect(broken(book, { edges: swapped }).length).toBeGreaterThan(0);
    const flat = book.edges.map((e) => (e.assignment === 'V' ? { ...e, assignment: 'F' as const } : e));
    expect(broken(book, { edges: flat }).join()).toMatch(/flat mark but/);
  });

  it('a face slipped between a crease’s two faces', () => {
    // Blintz: the centre square must stay below all four flaps; move it to the top.
    const centre = blintz.faces.findIndex((f) => f.vertices.length === 4);
    const order = [...blintz.order.filter((f) => f !== centre)];
    order.splice(2, 0, centre);
    expect(broken(blintz, { order }).length).toBeGreaterThan(0);
  });

  it('a bad order and missing area', () => {
    expect(broken(book, { order: [0, 0] }).join()).toMatch(/order/);
    expect(broken(book, { faces: book.faces.slice(0, 1), order: [0] }).join()).toMatch(/area|edges/);
  });

  it('a non-isometric transform', () => {
    const faces = book.faces.map((f, i) => (i === 1 ? { ...f, transform: { ...f.transform, a: 2 } } : f));
    expect(broken(book, { faces }).join()).toMatch(/isometry/);
  });
});
