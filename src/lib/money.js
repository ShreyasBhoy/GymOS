// Money is ALWAYS handled as integer paise (1 rupee = 100 paise). Never floats.

/** "1,500.50" -> 150050 ; returns null when the text is not a valid amount. */
export function rupeesToPaise(input) {
  if (input === null || input === undefined) return null
  const s = String(input).replace(/[,\s₹]|Rs\.?/gi, '')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const [whole, frac = ''] = s.split('.')
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2))
}

/** 150050 -> "1500.5" style string for form inputs ("1500.50"). */
export function paiseToInput(paise) {
  if (paise === null || paise === undefined) return ''
  const n = Number(paise)
  const whole = Math.trunc(n / 100)
  const frac = Math.abs(n % 100)
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`
}

const inrWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0, minimumFractionDigits: 0 })
const inrPaise = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 2 })
const inrFixed = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 150050 -> "₹1,500.50" */
export function formatINR(paise) {
  if (paise === null || paise === undefined || Number.isNaN(Number(paise))) return '—'
  const n = Number(paise)
  return (n % 100 === 0 ? inrWhole : inrPaise).format(n / 100)   // whole rupees stay clean; odd paise always show 2 digits
}

/** For PDFs (standard PDF fonts have no ₹ glyph): 150050 -> "Rs. 1,500.50" */
export function formatRs(paise) {
  return 'Rs. ' + inrFixed.format(Number(paise || 0) / 100)
}

/** Short form for chart axes: 1250000 -> "₹12.5k" */
export function formatCompactINR(paise) {
  const r = Number(paise || 0) / 100
  const abs = Math.abs(r)
  if (abs >= 10000000) return `₹${(r / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`
  if (abs >= 100000) return `₹${(r / 100000).toFixed(1).replace(/\.0$/, '')}L`
  if (abs >= 1000) return `₹${(r / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return `₹${Math.round(r)}`
}

/** GST-inclusive split, same rounding as the database function. */
export function splitInclusiveGst(amountPaise, ratePercent) {
  const taxable = Math.round((amountPaise * 100) / (100 + Number(ratePercent)))
  return { taxable, tax: amountPaise - taxable }
}
