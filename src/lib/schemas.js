import { z } from 'zod'
import { normalizePhone } from './format'
import { rupeesToPaise } from './money'

const phone = z.string().trim().min(1, 'Phone number is required')
  .transform(normalizePhone).refine((v) => /^\+?[0-9]{7,15}$/.test(v), 'Enter a valid phone number (7–15 digits)')
const optionalPhone = z.string().trim().transform(normalizePhone).refine((v) => v === '' || /^\+?[0-9]{7,15}$/.test(v), 'Enter a valid phone number')
const optionalEmail = z.string().trim()
  .max(254, 'Email must not exceed 254 characters')
  .refine((v) => v === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Enter a valid email')
const amount = (label, { allowZero = false } = {}) => z.string().trim().min(1, `${label} is required`)
  .refine((v) => rupeesToPaise(v) !== null, 'Enter a valid amount, e.g. 1500 or 1500.50')
  .refine((v) => { const p = rupeesToPaise(v); return p !== null && (allowZero ? p >= 0 : p > 0) }, allowZero ? 'Cannot be negative' : 'Must be more than zero')

export const memberSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter the full name').max(100),
  phone,
  email: optionalEmail,
  address: z.string().trim().max(300, 'Max 300 characters'),
  emergency_contact_name: z.string().trim().max(100),
  emergency_contact_phone: optionalPhone,
  joined_on: z.string().min(1, 'Joining date is required'),
  consent: z.boolean().optional(),
})
export const memberCreateSchema = memberSchema.refine((v) => v.consent === true, { path: ['consent'], message: 'Consent must be confirmed to register a member' })

export const planSchema = z.object({
  name: z.string().trim().min(2, 'Enter a plan name').max(80),
  description: z.string().trim().max(300),
  duration_value: z.coerce.number({ invalid_type_error: 'Enter a number' }).int('Whole number').min(1, 'At least 1').max(1200),
  duration_unit: z.enum(['day', 'month']),
  price: amount('Price', { allowZero: true }),
  joining_fee: amount('Joining fee', { allowZero: true }),
  sort_order: z.coerce.number().int().min(0).max(999),
  is_active: z.boolean(),
  show_on_website: z.boolean(),
})

export const paymentSchema = (maxPaise) => z.object({
  membership_id: z.string().min(1, 'Choose a membership'),
  amount: amount('Amount').refine((v) => rupeesToPaise(v) <= maxPaise, `Cannot be more than the pending balance`),
  method: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'other']),
  reference: z.string().trim().max(100),
  note: z.string().trim().max(300),
})

export const refundSchema = (maxPaise) => z.object({
  amount: amount('Amount').refine((v) => rupeesToPaise(v) <= maxPaise, 'Cannot be more than what is left to refund'),
  method: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'other']),
  reason: z.string().trim().min(3, 'Enter a reason (at least 3 characters)').max(300),
})
export const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Enter a reason (at least 3 characters)').max(300) })

export const enquirySchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(100),
  phone,
  email: optionalEmail,
  message: z.string().trim().max(1000, 'Max 1000 characters'),
  plan_id: z.string().optional(),
  website: z.string().optional(), // honeypot - real people never fill this
})

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})
export const passwordSchema = z.object({
  password: z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number'),
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })

export const staffInviteSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter the staff member’s name').max(100),
  email: z.string().trim().min(1, 'Enter an email').email('Enter a valid email'),
})

export const gymProfileSchema = z.object({
  name: z.string().trim().min(2, 'Enter the gym name').max(100),
  tagline: z.string().trim().max(160),
  address: z.string().trim().max(300),
  city: z.string().trim().max(80),
  phone: optionalPhone,
  email: optionalEmail,
  whatsapp_number: optionalPhone,
  upi_id: z.string().trim().max(80).refine((v) => v === '' || /^[\w.\-]{2,}@[A-Za-z]{2,}$/.test(v), 'Enter a valid UPI ID, e.g. gym@okhdfc'),
  support_contact: z.string().trim().max(120),
  privacy_contact: z.string().trim().max(120),
  map_embed_url: z.string().trim().max(1200),
  primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #39ff6e'),
})
export const rulesSchema = z.object({
  reminder_days: z.coerce.number().int().min(0, '0–60').max(60, '0–60'),
  grace_days: z.coerce.number().int().min(0, '0–30').max(30, '0–30'),
  member_prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, '2–6 letters or numbers'),
  receipt_prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, '2–6 letters or numbers'),
})
export const gstSchema = z.object({
  gst_enabled: z.boolean(),
  legal_name: z.string().trim().max(150),
  gstin: z.string().trim().toUpperCase(),
  gst_rate_percent: z.coerce.number().min(0).max(28),
  receipt_footer: z.string().trim().max(300),
}).refine((v) => !v.gst_enabled || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.gstin), { path: ['gstin'], message: 'Enter a valid 15-character GSTIN' })
export const policiesSchema = z.object({
  policy_version: z.string().trim().min(1, 'Required').max(20),
  privacy_policy_text: z.string().trim().max(20000),
  terms_text: z.string().trim().max(20000),
})
export const contentSchema = z.object({
  section: z.enum(['hero', 'about', 'facilities', 'trainers', 'testimonials', 'gallery']),
  title: z.string().trim().max(120),
  body: z.string().trim().max(2000),
  is_visible: z.boolean(),
})
