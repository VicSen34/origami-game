/**
 * Numerical policy (architecture §3.5). Coordinates are doubles in the unit
 * square, compared with one global epsilon.
 *
 * EPS is used for welding and side tests: a vertex closer than EPS to a fold
 * line counts as on it, which is also the thinnest sliver a fold can leave.
 * TOL is the looser tolerance the invariant checks allow for error that
 * accumulates over many composed transforms.
 */
export const EPS = 1e-9;
export const TOL = 1e-7;

export const near = (a: number, b: number, eps = EPS): boolean => Math.abs(a - b) <= eps;
