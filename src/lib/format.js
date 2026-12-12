// Small text helpers
export const digitsOnly = (s) => String(s || '').replace(/\D/g, '')

/** Phone used in the database: optional +, then 7-15 digits. */
export function normalizePhone(s) {
  const t = String(s || '').trim().replace(/[\s().-]/g, '')
  return t
}

/** WhatsApp click-to-chat link. A 10-digit number is assumed to be Indian (+91). */
export function waLink(number, text) {
  let d = digitsOnly(number)
  if (!d) return null
  if (d.length === 10) d = '91' + d
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

export function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?'
}

/** Accepts a pasted Google Maps <iframe> or plain URL and returns a safe embed URL, or null. */
export function cleanMapUrl(input) {
  if (!input) return null
  let url = String(input).trim()
  const m = url.match(/src=["']([^"']+)["']/i)
  if (m) url = m[1]
  url = url.replace(/&amp;/g, '&')
  return /^https:\/\/(www\.)?google\.com\/maps\/embed\?/i.test(url) || /^https:\/\/maps\.google\.com\/maps\?.*output=embed/i.test(url) ? url : null
}

export function hexToRgbChannels(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return '57 255 110'
  const n = parseInt(m[1], 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

/** Readable text colour (black/white) on top of the accent colour. */
export function onAccent(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return '#04120a'
  const n = parseInt(m[1], 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.55 ? '#06110a' : '#ffffff'
}
/** Public privacy contact, falling back only to the public gym email. */
export function getPrivacyContact(settings) {
  return settings?.privacy_contact?.trim()
    || settings?.email?.trim()
    || null
}
