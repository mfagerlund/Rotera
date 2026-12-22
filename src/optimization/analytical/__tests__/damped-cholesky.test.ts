import { DampedCholesky } from '../damped-cholesky';

describe('DampedCholesky', () => {
  it('solves (A + lambda I) x = b from the lower triangle', () => {
    // A + I = [[5, 2, 0], [2, 6, 1], [0, 1, 4]], x = [1, -2, 3]
    const JtJ = new Float64Array([4, 0, 0, 2, 5, 0, 0, 1, 3]);
    const x = new Float64Array(3);

    expect(new DampedCholesky(3).solve(JtJ, 1, new Float64Array([1, -7, 10]), x)).toBe(true);

    expect(x[0]).toBeCloseTo(1, 12);
    expect(x[1]).toBeCloseTo(-2, 12);
    expect(x[2]).toBeCloseTo(3, 12);
  });

  it('reports a matrix that is not positive definite', () => {
    const singular = new Float64Array([1, 0, 1, 1]);
    const x = new Float64Array(2);
    const solver = new DampedCholesky(2);

    expect(solver.solve(singular, 0, new Float64Array([1, 1]), x)).toBe(false);
    expect(solver.solve(singular, 1e-3, new Float64Array([1, 1]), x)).toBe(true);
  });
});
