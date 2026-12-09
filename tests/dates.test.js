import { describe, it, expect } from 'vitest'
import { computeEndDate, addMonths, addDays, diffDays, todayInTz, formatDate, durationLabel } from '../src/lib/dates'

// These expected values are the SAME ones asserted by the database tests (supabase/tests/03_...sql)
describe('membership end dates (must match public.compute_end_date)', () => {
  it.each([
    ['2026-01-01', 1, 'month', '2026-01-31'],
    ['2026-01-31', 1, 'month', '2026-02-27'],
    ['2026-01-15', 3, 'month', '2026-04-14'],
    ['2024-02-29', 12, 'month', '2025-02-27'],
    ['2026-12-15', 1, 'month', '2027-01-14'],
    ['2026-01-01', 30, 'day', '2026-01-30'],
  ])('%s + %i %s ends %s', (start, v, unit, end) => expect(computeEndDate(start, v, unit)).toBe(end))
})

describe('date helpers', () => {
  it('clamps months to the last day', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29')
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28')
  })
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('counts days between dates', () => {
    expect(diffDays('2026-02-01', '2026-01-01')).toBe(31)
    expect(diffDays('2026-01-01', '2026-01-02')).toBe(-1)
  })
  it('uses the gym timezone for "today"', () => {
    const t = new Date('2026-06-30T20:00:00Z')            // 01:30 on 1 July in India, still 30 June in New York
    expect(todayInTz('Asia/Kolkata', t)).toBe('2026-07-01')
    expect(todayInTz('America/New_York', t)).toBe('2026-06-30')
  })
  it('formats dates', () => {
    expect(formatDate('2026-11-05')).toMatch(/05 Nov 2026/)
    expect(formatDate(null)).toBe('—')
    expect(durationLabel(12, 'month')).toBe('1 year')
    expect(durationLabel(6, 'month')).toBe('6 months')
    expect(durationLabel(1, 'day')).toBe('1 day')
  })
})
