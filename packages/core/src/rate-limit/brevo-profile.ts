import type { RateLimitProfile, RateLimitSettings, RateLimitTier } from '@mailsink/contracts'

/** The limit of one route: its bucket (shared by the routes of a row) and its settings. */
export interface RouteLimit {
  bucket: string
  settings: RateLimitSettings
}

type Row = 'send' | 'list' | 'sms' | 'events' | 'orders' | 'products' | 'smtp' | 'contacts'
type Group = Row | 'loyalty' | 'other'

const RPS = (limit: number) => ({ limit, windowSeconds: 1 })
const RPH = (limit: number) => ({ limit, windowSeconds: 3600 })

/**
 * The three tables of developers.brevo.com/docs/api-limits (checked 30/11/2026). Where a row
 * gives both RPS and RPH, they are the same sustained rate: one bucket in RPS.
 */
const LIMITS: Record<RateLimitTier, Record<Group, RateLimitSettings>> = {
  general: {
    send: RPS(1000),
    list: RPS(2),
    sms: RPS(150),
    events: RPS(10),
    orders: RPS(5),
    products: RPS(2),
    smtp: RPH(300),
    contacts: RPS(10),
    loyalty: RPH(600),
    other: RPH(100),
  },
  advanced: {
    send: RPS(2000),
    list: RPS(3),
    sms: RPS(200),
    events: RPS(20),
    orders: RPS(10),
    products: RPS(4),
    smtp: RPH(600),
    contacts: RPS(20),
    loyalty: RPH(1200),
    other: RPH(200),
  },
  extended: {
    send: RPS(6000),
    list: RPH(18_000),
    sms: RPS(250),
    events: RPS(60),
    orders: RPS(15),
    products: RPH(21_600),
    smtp: RPH(1800),
    contacts: RPS(60),
    loyalty: RPH(100_000),
    other: RPH(600),
  },
}

/** Routes with a dedicated row, by `METHOD /path` below `/v3`. */
const EXACT: Record<string, Row> = {
  'POST /smtp/email': 'send',
  'GET /smtp/blockedContacts': 'send',
  'GET /smtp/emails': 'list',
  'POST /transactionalSMS/send': 'sms',
  'POST /events': 'events',
  'POST /orders/status': 'orders',
  'POST /products': 'products',
}

/** « All endpoints under » rows, by first path segment below `/v3`. */
const UNDER: Record<string, Group> = { smtp: 'smtp', contacts: 'contacts', loyalty: 'loyalty' }

function groupOf(method: string, path: string): Group {
  const exact = EXACT[`${method.toUpperCase()} ${path}`]
  if (exact) return exact
  return UNDER[path.split('/')[1] ?? ''] ?? 'other'
}

/**
 * Brevo's documented limit of a request (#173): the row of its route in the profile tier,
 * every window divided by `timeScale`. Keyed by route pattern, so a new Brevo route gets its
 * row (or « all other endpoints ») without being listed. Null outside `/v3/…`.
 */
export function brevoRouteLimit(
  method: string,
  pathname: string,
  profile: RateLimitProfile,
): RouteLimit | null {
  const match = /\/v3(\/.+?)\/?$/.exec(pathname)
  if (!match?.[1]) return null
  const group = groupOf(method, match[1])
  const { limit, windowSeconds } = LIMITS[profile.tier][group]
  return {
    bucket: `brevo:${group}`,
    settings: { limit, windowSeconds: windowSeconds / profile.timeScale },
  }
}
