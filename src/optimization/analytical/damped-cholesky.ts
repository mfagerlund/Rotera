/**
 * Solves the damped normal equations (J^T J + lambda * I) x = b by dense Cholesky.
 *
 * Projects have on the order of 100 variables, where a flat dense factorization is far cheaper
 * than any sparse or iterative method. The workspace is allocated once per solve.
 */
export class DampedCholesky {
  private readonly L: Float64Array;

  constructor(private readonly n: number) {
    this.L = new Float64Array(n * n);
  }

  /**
   * @param JtJ Row-major n×n matrix; only the lower triangle is read
   * @param x Receives the solution
   * @returns false when the damped matrix is not numerically positive definite; x is then undefined
   */
  solve(JtJ: Float64Array, lambda: number, b: Float64Array, x: Float64Array): boolean {
    const { n, L } = this;

    for (let i = 0; i < n; i++) {
      const rowI = i * n;
      let diagonal = JtJ[rowI + i] + lambda;
      for (let j = 0; j < i; j++) {
        const rowJ = j * n;
        let sum = JtJ[rowI + j];
        for (let k = 0; k < j; k++) sum -= L[rowI + k] * L[rowJ + k];
        const value = sum / L[rowJ + j];
        L[rowI + j] = value;
        diagonal -= value * value;
      }
      if (!(diagonal > 0)) return false;
      L[rowI + i] = Math.sqrt(diagonal);
    }

    // L y = b
    for (let i = 0; i < n; i++) {
      const rowI = i * n;
      let sum = b[i];
      for (let j = 0; j < i; j++) sum -= L[rowI + j] * x[j];
      x[i] = sum / L[rowI + i];
    }

    // L^T x = y, by rows of L to stay sequential in memory
    for (let i = n - 1; i >= 0; i--) {
      const rowI = i * n;
      const value = x[i] / L[rowI + i];
      x[i] = value;
      for (let j = 0; j < i; j++) x[j] -= L[rowI + j] * value;
    }

    return true;
  }
}
