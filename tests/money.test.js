import { describe, it, expect } from 'vitest'
import { rupeesToPaise, paiseToInput, formatINR, formatRs, formatCompactINR, splitInclusiveGst } from '../src/lib/money'

describe('money', () => {
  it('parses rupee text to integer paise', () => {
    expect(rupeesToPaise('1500')).toBe(150000)
    expect(rupeesToPaise('1,500.50')).toBe(150050)
    expect(rupeesToPaise('₹ 99.9')).toBe(9990)
    expect(rupeesToPaise('0.07')).toBe(7)
    expect(rupeesToPaise('19.99')).toBe(1999)   // a float would give 1998.9999
  })
  it('rejects invalid amounts', () => {
    for (const bad of ['', 'abc', '-5', '1.234', '1e3', '12,3,4x', null, undefined]) expect(rupeesToPaise(bad)).toBeNull()
  })
  it('formats for inputs and display', () => {
    expect(paiseToInput(150000)).toBe('1500')
    expect(paiseToInput(150050)).toBe('1500.50')
    expect(formatINR(150050)).toBe('₹1,500.50')
    expect(formatINR(10000000)).toBe('₹1,00,000')
    expect(formatINR(null)).toBe('—')
    expect(formatRs(150050)).toBe('Rs. 1,500.50')
    expect(formatCompactINR(125000)).toBe('₹1.3k')
    expect(formatCompactINR(5000000)).toBe('₹50k')
  })
  it('splits GST-inclusive amounts exactly like the database', () => {
    expect(splitInclusiveGst(11800, 18)).toEqual({ taxable: 10000, tax: 1800 })
    expect(splitInclusiveGst(5900, 18)).toEqual({ taxable: 5000, tax: 900 })
    const { taxable, tax } = splitInclusiveGst(12345, 18)
    expect(taxable + tax).toBe(12345)
  })
})
