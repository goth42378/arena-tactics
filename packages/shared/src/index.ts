export * from './rng';
export * from './types';
export * from './actionPolicy';

export function deepClone<T>(value: T): T {
  return structuredClone(value);
}
