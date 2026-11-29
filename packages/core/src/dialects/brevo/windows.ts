import { zonedDayRange, zonedToday } from './days'

// Day windows of the Brevo statistics routes (#169, D306): `startDate`/`endDate`, else the
// past `days` days including today, else the route's default, all in the workspace timezone.

const DAY_MS = 86_400_000

/** `day` moved by `n` calendar days. */
export const shiftDay = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)

export interface DayWindow {
  /** First and last calendar day, both included. */
  start: string
  end: string
  /** `[since, until)` instants of those days. */
  since: Date
  until: Date
}

export function resolveDayWindow(
  query: { startDate?: string; endDate?: string; days?: number },
  defaultDays: number,
  timeZone: string,
  now: Date,
): DayWindow {
  let start = query.startDate
  let end = query.endDate
  if (!start || !end) {
    end = zonedToday(now, timeZone)
    start = shiftDay(end, -((query.days ?? defaultDays) - 1))
  }
  return { start, end, ...zonedDayRange(start, end, timeZone) }
}

/** Every calendar day of the window, oldest first. */
export function daysOf(window: Pick<DayWindow, 'start' | 'end'>): string[] {
  const days: string[] = []
  for (let day = window.start; day <= window.end; day = shiftDay(day, 1)) days.push(day)
  return days
}
