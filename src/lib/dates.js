// Dates are plain "YYYY-MM-DD" strings. "Today" is always the GYM's day (its timezone), not the browser's.

export function todayInTz(tz = 'Asia/Kolkata', now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

const toUtc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
const toIso = (dt) => dt.toISOString().slice(0, 10)

export function addDays(iso, n) { const d = toUtc(iso); d.setUTCDate(d.getUTCDate() + n); return toIso(d) }
export function diffDays(aIso, bIso) { return Math.round((toUtc(aIso) - toUtc(bIso)) / 86400000) }

/** start + N months, clamped to the end of a shorter month (31 Jan + 1 month = 28 Feb). Same as PostgreSQL. */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  const total = (y * 12 + (m - 1)) + n
  const ny = Math.floor(total / 12), nm = total % 12
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()
  return toIso(new Date(Date.UTC(ny, nm, Math.min(d, last))))
}

/** Must match public.compute_end_date() in the database (the database is the source of truth). */
export function computeEndDate(startIso, value, unit) {
  return unit === 'month' ? addDays(addMonths(startIso, value), -1) : addDays(startIso, value - 1)
}

export function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(toUtc(String(iso).slice(0, 10)))
}
export function formatDateTime(ts, tz = 'Asia/Kolkata') {
  if (!ts) return '—'
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: tz }).format(new Date(ts))
}
export function formatTime(ts, tz = 'Asia/Kolkata') {
  if (!ts) return '—'
  return new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: tz }).format(new Date(ts))
}
export const monthStart = (iso) => iso.slice(0, 7) + '-01'
export function monthLabel(ym) { return new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(toUtc(ym.slice(0, 7) + '-01')) }
export function durationLabel(value, unit) {
  if (unit === 'month') return value === 1 ? '1 month' : value % 12 === 0 ? `${value / 12} year${value / 12 > 1 ? 's' : ''}` : `${value} months`
  return value === 1 ? '1 day' : `${value} days`
}
