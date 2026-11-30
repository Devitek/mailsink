import type { ConnectionKind, RateLimitProfile, RateLimitSettings } from '@mailsink/contracts'
import type { SettingsLayer } from '../simulation/settings-resolver'
import { brevoRouteLimit, type RouteLimit } from './brevo-profile'

export interface RequestLimitInput {
  connection: { id: string; kind: ConnectionKind; rateLimitProfile: RateLimitProfile | null }
  /** Effective custom limit and the layer it comes from (settings resolver). */
  rateLimit: RateLimitSettings | null
  rateLimitFrom: SettingsLayer
  method: string
  pathname: string
}

/** The bucket a request spends a token from (D7) and its settings; null = unlimited. */
export interface RequestLimit {
  key: string
  settings: RateLimitSettings | null
}

const OVERRIDES = new Set<SettingsLayer>(['connection_override', 'workspace_override'])

/** Provider tables by connection kind; Resend joins here with its half of #173. */
const PROFILES: Partial<
  Record<
    ConnectionKind,
    (method: string, pathname: string, profile: RateLimitProfile) => RouteLimit | null
  >
> = { brevo: brevoRouteLimit }

/**
 * Which limit applies to a request (D331): an override's `rateLimit` (a test scenario) wins;
 * else the connection's provider profile, per route; else the custom limit of the
 * connection or workspace (D90). A route the profile does not cover keeps the custom limit.
 */
export function requestRateLimit(input: RequestLimitInput): RequestLimit {
  const { connection } = input
  const custom = { key: connection.id, settings: input.rateLimit }
  if (OVERRIDES.has(input.rateLimitFrom) || !connection.rateLimitProfile) return custom
  const route = PROFILES[connection.kind]?.(
    input.method,
    input.pathname,
    connection.rateLimitProfile,
  )
  return route ? { key: `${connection.id}:${route.bucket}`, settings: route.settings } : custom
}
