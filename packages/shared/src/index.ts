export * from './rng';
export * from './types';

export function deepClone<T>(value: T): T {
  return structuredClone(value);
}
