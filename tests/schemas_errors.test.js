import { describe, it, expect } from 'vitest'
import { memberCreateSchema, paymentSchema, enquirySchema, gstSchema, passwordSchema, planSchema, gymProfileSchema } from '../src/lib/schemas'
import { friendlyError, errorCode } from '../src/lib/errors'
import { cleanMapUrl, waLink, normalizePhone, getPrivacyContact } from '../src/lib/format'

const goodMember = { full_name: 'Aarav Shah', phone: '98765 43210', email: '', address: '', emergency_contact_name: '', emergency_contact_phone: '', joined_on: '2026-11-01', consent: true }
const goodGymProfile = {
  name: 'Iron Pulse',
  tagline: '',
  address: '',
  city: '',
  phone: '',
  email: '',
  whatsapp_number: '',
  upi_id: '',
  support_contact: '',
  privacy_contact: '',
  map_embed_url: '',
  primary_color: '#39ff6e',
}
describe('form validation', () => {
    it('accepts a valid privacy contact', () => {
    const r = gymProfileSchema.safeParse({
      ...goodGymProfile,
      privacy_contact: 'privacy@example.com',
    })
    expect(r.success).toBe(true)
    expect(r.data.privacy_contact).toBe('privacy@example.com')
  })

  it('allows an empty privacy contact', () => {
    const r = gymProfileSchema.safeParse(goodGymProfile)
    expect(r.success).toBe(true)
    expect(r.data.privacy_contact).toBe('')
  })

  it('trims whitespace from privacy contact', () => {
    const r = gymProfileSchema.safeParse({
      ...goodGymProfile,
      privacy_contact: '  privacy@example.com  ',
    })
    expect(r.success).toBe(true)
    expect(r.data.privacy_contact).toBe('privacy@example.com')
  })

  it('accepts a privacy contact of exactly 120 characters', () => {
    expect(gymProfileSchema.safeParse({
      ...goodGymProfile,
      privacy_contact: 'x'.repeat(120),
    }).success).toBe(true)
  })

  it('rejects a privacy contact exceeding 120 characters', () => {
    const r = gymProfileSchema.safeParse({
      ...goodGymProfile,
      privacy_contact: 'x'.repeat(121),
    })
    expect(r.success).toBe(false)
    expect(r.error.issues.some(
      (issue) => issue.path[0] === 'privacy_contact'
    )).toBe(true)
  })
  it('accepts a valid member and cleans the phone', () => {
    const r = memberCreateSchema.safeParse(goodMember)
    expect(r.success).toBe(true)
    expect(r.data.phone).toBe('9876543210')
  })
  it('requires consent and a valid phone', () => {
    expect(memberCreateSchema.safeParse({ ...goodMember, consent: false }).success).toBe(false)
    expect(memberCreateSchema.safeParse({ ...goodMember, phone: 'abc' }).success).toBe(false)
    expect(memberCreateSchema.safeParse({ ...goodMember, email: 'nope' }).success).toBe(false)
  })
  it('limits a payment to the pending balance', () => {
    const s = paymentSchema(50000)
    const base = { membership_id: 'x', method: 'cash', reference: '', note: '' }
    expect(s.safeParse({ ...base, amount: '500' }).success).toBe(true)
    expect(s.safeParse({ ...base, amount: '500.01' }).success).toBe(false)
    expect(s.safeParse({ ...base, amount: '0' }).success).toBe(false)
    expect(s.safeParse({ ...base, amount: '12.345' }).success).toBe(false)
  })
  it('validates plans', () => {
    const ok = { name: 'Monthly', description: '', duration_value: '1', duration_unit: 'month', price: '1500', joining_fee: '0', sort_order: '0', is_active: true, show_on_website: true }
    expect(planSchema.safeParse(ok).success).toBe(true)
    expect(planSchema.safeParse({ ...ok, duration_value: '0' }).success).toBe(false)
    expect(planSchema.safeParse({ ...ok, price: '-1' }).success).toBe(false)
  })
  it('requires a GSTIN only when GST is on', () => {
    const base = { legal_name: '', gstin: '', gst_rate_percent: 18, receipt_footer: '' }
    expect(gstSchema.safeParse({ ...base, gst_enabled: false }).success).toBe(true)
    expect(gstSchema.safeParse({ ...base, gst_enabled: true }).success).toBe(false)
    expect(gstSchema.safeParse({ ...base, gst_enabled: true, gstin: '27abcde1234f1z5' }).success).toBe(true)
  })
  it('checks passwords', () => {
    expect(passwordSchema.safeParse({ password: 'abc12345', confirm: 'abc12345' }).success).toBe(true)
    expect(passwordSchema.safeParse({ password: 'short1', confirm: 'short1' }).success).toBe(false)
    expect(passwordSchema.safeParse({ password: 'abcdefgh', confirm: 'abcdefgh' }).success).toBe(false)
    expect(passwordSchema.safeParse({ password: 'abc12345', confirm: 'abc12346' }).success).toBe(false)
  })
  it('enquiry form needs name and phone', () => {
    expect(enquirySchema.safeParse({ name: 'Ravi', phone: '9876543210', email: '', message: '' }).success).toBe(true)
    expect(enquirySchema.safeParse({ name: 'R', phone: '1', email: '', message: '' }).success).toBe(false)
  })
})

describe('error messages', () => {
  it('translates database codes', () => {
    expect(friendlyError({ message: 'exceeds_pending' })).toMatch(/pending balance/)
    expect(friendlyError({ message: 'already_checked_in' })).toMatch(/Already checked in/)
    expect(errorCode({ message: 'ERROR: owner_only' })).toBe('owner_only')
  })
  it('handles network and permission errors', () => {
    expect(friendlyError(new TypeError('Failed to fetch'))).toMatch(/Cannot reach the server/)
    expect(friendlyError({ code: '42501', message: 'x' })).toMatch(/permission/)
    expect(friendlyError({ message: 'Invalid login credentials' })).toMatch(/Incorrect email or password/)
  })
})

describe('helpers', () => {
  it('only allows Google Maps embeds', () => {
    expect(cleanMapUrl('<iframe src="https://www.google.com/maps/embed?pb=!1m18" width="600"></iframe>')).toBe('https://www.google.com/maps/embed?pb=!1m18')
    expect(cleanMapUrl('https://evil.example.com/maps/embed?x=1')).toBeNull()
    expect(cleanMapUrl('javascript:alert(1)')).toBeNull()
    expect(cleanMapUrl('')).toBeNull()
  })
  it('builds WhatsApp links', () => {
    expect(waLink('98765 43210', 'Hi there')).toBe('https://wa.me/919876543210?text=Hi%20there')
    expect(waLink('+44 7700 900123')).toBe('https://wa.me/447700900123')
    expect(waLink('')).toBeNull()
  })
  it('normalizes phones', () => expect(normalizePhone(' +91 (98765) 43-210 ')).toBe('+919876543210'))
})
describe('public privacy contact', () => {
  it('prioritizes the dedicated privacy contact', () => {
    expect(getPrivacyContact({
      privacy_contact: 'privacy@example.com',
      email: 'gym@example.com',
    })).toBe('privacy@example.com')
  })

  it('falls back to the public gym email', () => {
    expect(getPrivacyContact({
      privacy_contact: '',
      email: 'gym@example.com',
    })).toBe('gym@example.com')
  })

  it('handles whitespace correctly', () => {
    expect(getPrivacyContact({
      privacy_contact: '   ',
      email: '  gym@example.com  ',
    })).toBe('gym@example.com')
  })

  it('handles missing contact details safely', () => {
    expect(getPrivacyContact({})).toBeNull()
    expect(getPrivacyContact(null)).toBeNull()
    expect(getPrivacyContact(undefined)).toBeNull()
  })

  it('never falls back to internal support contact', () => {
    expect(getPrivacyContact({
      privacy_contact: null,
      email: null,
      support_contact: 'Internal staff support',
    })).toBeNull()
  })
})
describe('hardened enquiry validation', () => {
  const goodEnquiry = {
    name: 'Ravi Kumar',
    phone: '9876543210',
    email: '',
    message: '',
  }

  const maxEmail = 'a'.repeat(242) + '@example.com'
  const longEmail = 'a'.repeat(243) + '@example.com'

  it('accepts a name of exactly 100 characters', () => {
    expect(enquirySchema.safeParse({
      ...goodEnquiry,
      name: 'N'.repeat(100),
    }).success).toBe(true)
  })

  it('rejects a name below 2 characters', () => {
    expect(enquirySchema.safeParse({
      ...goodEnquiry,
      name: 'X',
    }).success).toBe(false)
  })

  it('rejects a name exceeding 100 characters', () => {
    expect(enquirySchema.safeParse({
      ...goodEnquiry,
      name: 'N'.repeat(101),
    }).success).toBe(false)
  })

  it('rejects an invalid email address', () => {
    expect(enquirySchema.safeParse({
      ...goodEnquiry,
      email: 'invalid-email',
    }).success).toBe(false)
  })

  it('accepts an email of exactly 254 characters', () => {
    expect(maxEmail.length).toBe(254)

    const r = enquirySchema.safeParse({
      ...goodEnquiry,
      email: maxEmail,
    })

    expect(r.success).toBe(true)
    expect(r.data.email).toBe(maxEmail)
  })

  it('rejects an email exceeding 254 characters', () => {
    expect(longEmail.length).toBe(255)

    const r = enquirySchema.safeParse({
      ...goodEnquiry,
      email: longEmail,
    })

    expect(r.success).toBe(false)
    expect(r.error.issues.some(
      (issue) => issue.path[0] === 'email'
    )).toBe(true)
  })

  it('accepts an empty optional email', () => {
    const r = enquirySchema.safeParse(goodEnquiry)

    expect(r.success).toBe(true)
    expect(r.data.email).toBe('')
  })

  it('trims whitespace from email addresses', () => {
    const r = enquirySchema.safeParse({
      ...goodEnquiry,
      email: '  ravi@example.com  ',
    })

    expect(r.success).toBe(true)
    expect(r.data.email).toBe('ravi@example.com')
  })

  it('normalizes formatted enquiry phone numbers', () => {
    const r = enquirySchema.safeParse({
      ...goodEnquiry,
      phone: '+91 (97000).00009',
    })

    expect(r.success).toBe(true)
    expect(r.data.phone).toBe('+919700000009')
  })

  it('accepts a message of exactly 1000 characters', () => {
    expect(enquirySchema.safeParse({
      ...goodEnquiry,
      message: 'x'.repeat(1000),
    }).success).toBe(true)
  })

  it('rejects a message exceeding 1000 characters', () => {
    expect(enquirySchema.safeParse({
      ...goodEnquiry,
      message: 'x'.repeat(1001),
    }).success).toBe(false)
  })

  it('applies the email length limit to member forms', () => {
    expect(memberCreateSchema.safeParse({
      ...goodMember,
      email: maxEmail,
    }).success).toBe(true)

    const r = memberCreateSchema.safeParse({
      ...goodMember,
      email: longEmail,
    })

    expect(r.success).toBe(false)
    expect(r.error.issues.some(
      (issue) => issue.path[0] === 'email'
    )).toBe(true)
  })

  it('applies the email length limit to gym profile forms', () => {
    expect(gymProfileSchema.safeParse({
      ...goodGymProfile,
      email: maxEmail,
    }).success).toBe(true)

    const r = gymProfileSchema.safeParse({
      ...goodGymProfile,
      email: longEmail,
    })

    expect(r.success).toBe(false)
    expect(r.error.issues.some(
      (issue) => issue.path[0] === 'email'
    )).toBe(true)
    
  })
})