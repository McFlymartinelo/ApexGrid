/** Time helpers of the result animations: every value is a function of `t`. */
export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

export function mix(from: number, to: number, ratio: number): number {
  return from + (to - from) * ratio;
}

export function easeOut(value: number): number {
  return 1 - (1 - clamp(value)) ** 3;
}

export function easeInOut(value: number): number {
  const x = clamp(value);
  return x * x * (3 - 2 * x);
}
