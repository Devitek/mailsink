import { formatDefault } from './go-time'
import { type TimeValue, toText, type Zone } from './values'

export interface FilterEnv {
  /** Send time (`time_now`) in the workspace zone. */
  now: TimeValue
  zone: Zone
  random: () => number
}

/** `arg` is undefined when the filter has no `:argument`. */
export type FilterFn = (value: unknown, arg: unknown, env: FilterEnv) => unknown

/** A filter that cannot apply to its input: the output tag is printed verbatim. */
export class FilterError extends Error {}

export const text = (value: unknown) => toText(value, formatDefault)

export function intArg(arg: unknown, fallback?: number): number {
  if (arg === undefined && fallback !== undefined) return fallback
  const n = typeof arg === 'number' ? arg : Number(text(arg))
  if (!Number.isInteger(n)) throw new FilterError('expected an integer argument')
  return n
}
