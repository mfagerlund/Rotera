/** Six decimals, to drop floating point noise from a converted length; never -0. */
export const round6 = (value: number): number => Math.round(value * 1e6) / 1e6 + 0
