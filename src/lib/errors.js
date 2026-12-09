// Database functions raise short codes (e.g. "exceeds_pending"). Turn them into plain language.
const MESSAGES = {
  not_authorized: 'Your account is not active for this gym. Please sign in again or contact the gym owner.',
  owner_only: 'Only the gym owner can do this.',
  member_not_found: 'Member not found.',
  member_inactive: 'This member is deactivated. Reactivate the member first.',
  plan_not_found: 'Membership plan not found.',
  plan_inactive: 'This plan is retired and cannot be sold. Choose an active plan.',
  membership_not_found: 'Membership not found.',
  payment_not_found: 'Payment not found.',
  overlapping_membership: 'This overlaps with another membership of the same member. Choose a different start date.',
  amount_invalid: 'Enter an amount greater than zero.',
  exceeds_pending: 'That is more than the pending balance. Enter the pending amount or less.',
  exceeds_refundable: 'That is more than what can still be refunded for this payment.',
  already_adjusted: 'This payment already has a refund or reversal, so it cannot be reversed.',
  possible_duplicate: 'A payment with the same amount and method was just recorded for this membership.',
  idempotency_conflict: 'This form was already submitted with different details. Close it and start again.',
  reason_required: 'Please enter a reason (at least 3 characters).',
  invalid_input: 'Some details are not valid. Please check and try again.',
  membership_expired: 'This member has no valid membership today.',
  already_checked_in: 'Already checked in today.',
  rate_limited: 'Too many requests. Please try again in a little while.',
  gym_not_found: 'Gym not found.',
  immutable_field: 'That field cannot be changed.',
  cannot_deactivate_self: 'You cannot deactivate your own account.',
  last_owner: 'A gym must always keep at least one active owner.',
  role_change_not_allowed: 'Roles cannot be changed here.',
  ledger_is_append_only: 'Financial records cannot be changed. Record a refund or reversal instead.',
  gst_needs_gstin: 'Enter a valid GSTIN before turning GST on.',
}

export function errorCode(err) {
  const msg = String(err?.message || '')
  return Object.keys(MESSAGES).find((k) => msg.includes(k)) || null
}

export function friendlyError(err) {
  if (!err) return 'Something went wrong.'
  const code = errorCode(err)
  if (code) return MESSAGES[code]
  const msg = String(err.message || err)
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return 'Cannot reach the server. Check your internet connection and try again.'
  if (/jwt expired|invalid jwt|refresh token/i.test(msg)) return 'Your session expired. Please sign in again.'
  if (err.code === '23505' || /duplicate key/i.test(msg)) return 'That already exists.'
  if (err.code === '42501' || /row-level security|permission denied/i.test(msg)) return 'You do not have permission to do that.'
  if (err.code === '23514' || /violates check constraint/i.test(msg)) return 'One of the values is not allowed. Please check the form.'
  if (err.code === '23503') return 'This record is still in use, so it cannot be removed. Deactivate it instead.'
  if (/invalid login credentials/i.test(msg)) return 'Incorrect email or password.'
  if (/email not confirmed/i.test(msg)) return 'Please confirm your email first (check your inbox).'
  return msg.length < 160 ? msg : 'Something went wrong. Please try again.'
}

/** Extra number sent by the database (e.g. remaining pending paise). */
export function errorDetail(err) { return err?.details || err?.detail || null }
