import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Download } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { usePlans } from '../../lib/hooks'
import { addDays, computeEndDate, diffDays, durationLabel, formatDate, todayInTz } from '../../lib/dates'
import { formatINR, paiseToInput, rupeesToPaise } from '../../lib/money'
import { errorCode, friendlyError } from '../../lib/errors'
import { paymentSchema, reasonSchema, refundSchema } from '../../lib/schemas'
import { useReceiptDownloader, useRefreshData } from '../../lib/receipt'
import { Alert, Button, Checkbox, Field, Input, Modal, Select, Textarea, useToast } from '../../components/ui'

export const METHODS = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['bank_transfer', 'Bank transfer'], ['other', 'Other']]
export const methodLabel = (m) => METHODS.find((x) => x[0] === m)?.[1] || m

/* ------------------------------------------------------------------ Assign / renew */
export function AssignMembershipModal({ open, onClose, member, onDone }) {
  const { isOwner, timezone } = useAuth()
  const toast = useToast(); const refresh = useRefreshData()
  const plans = usePlans({ activeOnly: true })
  const mships = useQuery({
    queryKey: ['memberships', member.id], enabled: open,
    queryFn: async () => { const { data, error } = await supabase.from('membership_summary_v').select('*').eq('member_id', member.id).order('end_date', { ascending: false }); if (error) throw error; return data },
  })
  const today = todayInTz(timezone)
  const last = mships.data?.find((m) => m.status !== 'cancelled')

  const defaultStart =
    last && last.end_date >= today
      ? addDays(last.end_date, 1)
      : today
  const [planId, setPlanId] = useState(''); const [start, setStart] = useState(''); const [waive, setWaive] = useState(false)
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false)

  useEffect(() => { if (open) { setPlanId(''); setWaive(false); setError('') } }, [open])
  useEffect(() => { if (open && mships.data) setStart(defaultStart) }, [open, mships.data, defaultStart])

  const plan = plans.data?.find((p) => p.id === planId)
  const isFirst = mships.data && mships.data.length === 0
  const fee = plan && isFirst && !waive ? plan.joining_fee_paise : 0
  const end = plan && start ? computeEndDate(start, plan.duration_value, plan.duration_unit) : null

  const submit = async () => {
    setBusy(true); setError('')
    const { error } = await supabase.rpc('assign_membership', { p_member_id: member.id, p_plan_id: planId, p_start_date: start, p_waive_joining_fee: waive })
    setBusy(false)
    if (error) return setError(friendlyError(error))
    toast.success(last ? 'Membership renewed' : 'Membership assigned'); refresh(); onDone?.(); onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={last ? `Renew membership · ${member.full_name}` : `Assign membership · ${member.full_name}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy} disabled={!planId || !start}>{last ? 'Renew' : 'Assign'} membership</Button></>}>
      <div className="space-y-4">
        {error && <Alert tone="bad">{error}</Alert>}
        {plans.isError && <Alert tone="bad">{friendlyError(plans.error)}</Alert>}
        {plans.data?.length === 0 && <Alert tone="warn" title="No active plans yet">{isOwner ? 'Create a plan under Plans first.' : 'Ask the owner to create a membership plan.'}</Alert>}
        <Field label="Plan" required>
          {(p) => <Select {...p} value={planId} onChange={(e) => setPlanId(e.target.value)}>
            <option value="">Choose a plan…</option>
            {plans.data?.map((pl) => <option key={pl.id} value={pl.id}>{pl.name} — {durationLabel(pl.duration_value, pl.duration_unit)} — {formatINR(pl.price_paise)}</option>)}
          </Select>}
        </Field>
        <Field label="Start date" hint={last && last.end_date >= today ? 'Starts the day after the current membership ends.' : undefined}>
          {(p) => <Input {...p} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}
        </Field>
        {isOwner && plan && isFirst && plan.joining_fee_paise > 0 && <Checkbox label="Waive the joining fee" checked={waive} onChange={(e) => setWaive(e.target.checked)} />}
        {plan && end && (
          <div className="rounded-lg border border-line bg-raised/60 p-4 text-sm">
            <div className="flex justify-between py-1"><span className="text-muted">Runs</span><span>{formatDate(start)} → {formatDate(end)}</span></div>
            <div className="flex justify-between py-1"><span className="text-muted">Plan price</span><span>{formatINR(plan.price_paise)}</span></div>
            {fee > 0 && <div className="flex justify-between py-1"><span className="text-muted">Joining fee (first membership)</span><span>{formatINR(fee)}</span></div>}
            <div className="mt-1 flex justify-between border-t border-line pt-2 font-semibold"><span>Total due</span><span>{formatINR(plan.price_paise + fee)}</span></div>
            <p className="mt-2 text-xs text-muted">The price is saved with this membership. Later price changes will not affect it. The database makes the final date calculation.</p>
          </div>
        )}
      </div>
    </Modal>
  )
}

/* ------------------------------------------------------------------ Record payment */
export function RecordPaymentModal({ open, onClose, member, memberships, presetMembershipId, onDone }) {
  const { isOwner } = useAuth()
  const toast = useToast(); const refresh = useRefreshData(); const download = useReceiptDownloader()
  const payable = useMemo(() => (memberships || []).filter((m) => m.pending_paise > 0), [memberships])
  const keyRef = useRef(crypto.randomUUID())
  const [error, setError] = useState(''); const [dup, setDup] = useState(false); const [done, setDone] = useState(null)
  const [msId, setMsId] = useState('')
  const ms = payable.find((m) => m.id === msId)
  const max = ms?.pending_paise ?? 0

  const { register, handleSubmit, reset, setValue, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: (values, ctx, opts) => zodResolver(paymentSchema(max))(values, ctx, opts),
    defaultValues: { membership_id: '', amount: '', method: 'cash', reference: '', note: '' },
  })

  useEffect(() => {
    if (!open) return
    keyRef.current = crypto.randomUUID(); setError(''); setDup(false); setDone(null)
    const first = payable.find((m) => m.id === presetMembershipId) || payable[0]
    setMsId(first?.id || '')
    reset({ membership_id: first?.id || '', amount: first ? paiseToInput(first.pending_paise) : '', method: 'cash', reference: '', note: '' })
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (v, allowDuplicate = false) => {
    setError('')
    if (allowDuplicate) keyRef.current = crypto.randomUUID()
    const { data, error } = await supabase.rpc('record_payment', {
      p_membership_id: v.membership_id, p_amount_paise: rupeesToPaise(v.amount), p_method: v.method,
      p_idempotency_key: keyRef.current, p_reference: v.reference || null, p_note: v.note || null, p_allow_duplicate: allowDuplicate,
    })
    if (error) { if (errorCode(error) === 'possible_duplicate') { setDup(true); return } return setError(friendlyError(error)) }
    setDup(false); setDone(data); refresh(); onDone?.(data)
  }

  if (done) {
    return (
      <Modal open={open} onClose={onClose} title="Payment recorded" size="sm" footer={<Button onClick={onClose}>Done</Button>}>
        <div className="text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-ok" />
          <p className="mt-3 text-lg font-semibold">{formatINR(done.amount_paise)} received</p>
          <p className="text-sm text-muted">Receipt {done.receipt_number}</p>
          <Button variant="secondary" className="mt-5" onClick={() => download(done.id)}><Download className="h-4 w-4" />Download receipt</Button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal open={open} onClose={onClose} title={`Record payment · ${member.full_name}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={handleSubmit((v) => submit(v, false))} loading={isSubmitting} disabled={payable.length === 0 || dup}>Record payment</Button></>}>
      {payable.length === 0 ? <Alert tone="ok" title="Nothing pending">This member has no unpaid balance. Assign or renew a membership to create a new due.</Alert> : (
        <form onSubmit={handleSubmit((v) => submit(v, false))} className="space-y-4" noValidate>
          {error && <Alert tone="bad">{error}</Alert>}
          {dup && (
            <Alert tone="warn" title="This looks like a duplicate">
            A payment with the same amount and method was recorded for this membership in the last 2 minutes.

            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setDup(false)}>
                Cancel
              </Button>

              {isOwner ? (
                <Button size="sm" onClick={handleSubmit((v) => submit(v, true))}>
                  Record anyway
                </Button>
              ) : (
                <p className="text-sm text-muted self-center">
                  Only gym owners can override duplicate-payment protection.
                </p>
              )}
            </div>
          </Alert>
          )}
          <Field label="For membership" error={errors.membership_id?.message}>
            {(p) => <Select {...p} {...register('membership_id', { onChange: (e) => { setMsId(e.target.value); const m = payable.find((x) => x.id === e.target.value); setValue('amount', m ? paiseToInput(m.pending_paise) : '') } })}>
              {payable.map((m) => <option key={m.id} value={m.id}>{m.plan_name} ({formatDate(m.start_date)} – {formatDate(m.end_date)}) · pending {formatINR(m.pending_paise)}</option>)}
            </Select>}
          </Field>
          {ms && (
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-raised/60 p-2.5"><p className="text-muted">Total due</p><p className="mt-0.5 font-semibold">{formatINR(ms.total_due_paise)}</p></div>
              <div className="rounded-lg bg-raised/60 p-2.5"><p className="text-muted">Paid</p><p className="mt-0.5 font-semibold text-ok">{formatINR(ms.paid_paise)}</p></div>
              <div className="rounded-lg bg-raised/60 p-2.5"><p className="text-muted">Pending</p><p className="mt-0.5 font-semibold text-warn">{formatINR(ms.pending_paise)}</p></div>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount received (₹)" required error={errors.amount?.message} hint="Partial payments are fine.">{(p) => <Input {...p} inputMode="decimal" {...register('amount')} />}</Field>
            <Field label="Method" error={errors.method?.message}>{(p) => <Select {...p} {...register('method')}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
          </div>
          <Field label="Reference (optional)" hint="UPI transaction ID, cheque number…" error={errors.reference?.message}>{(p) => <Input {...p} {...register('reference')} />}</Field>
          <Field label="Note (optional)" error={errors.note?.message}>{(p) => <Input {...p} {...register('note')} />}</Field>
        </form>
      )}
    </Modal>
  )
}

/* ------------------------------------------------------------------ Refund (owner) */
export function RefundModal({ open, onClose, payment, refundable, onDone }) {
  const toast = useToast(); const refresh = useRefreshData()
  const keyRef = useRef(crypto.randomUUID()); const [error, setError] = useState('')
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: (v, c, o) => zodResolver(refundSchema(refundable))(v, c, o), defaultValues: { amount: '', method: 'cash', reason: '' },
  })
  useEffect(() => { if (open) { keyRef.current = crypto.randomUUID(); setError(''); reset({ amount: paiseToInput(refundable), method: payment?.method || 'cash', reason: '' }) } }, [open]) // eslint-disable-line
  const submit = async (v) => {
    setError('')
    const { error } = await supabase.rpc('record_refund', { p_payment_id: payment.id, p_amount_paise: rupeesToPaise(v.amount), p_method: v.method, p_reason: v.reason, p_idempotency_key: keyRef.current })
    if (error) return setError(friendlyError(error))
    toast.success('Refund recorded'); refresh(); onDone?.(); onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title="Refund payment" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={handleSubmit(submit)} loading={isSubmitting}>Record refund</Button></>}>
      <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
        <Alert>Original payment {payment?.receipt_number}: {payment && formatINR(payment.amount_paise)}. You can still refund up to <b>{formatINR(refundable)}</b>. A refund returns money but keeps the membership’s due settled. The original payment is never changed; a credit note is created.</Alert>
        {error && <Alert tone="bad">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Refund amount (₹)" error={errors.amount?.message}>{(p) => <Input {...p} inputMode="decimal" {...register('amount')} />}</Field>
          <Field label="Paid back by">{(p) => <Select {...p} {...register('method')}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
        </div>
        <Field label="Reason" required error={errors.reason?.message}>{(p) => <Textarea {...p} rows={2} {...register('reason')} />}</Field>
      </form>
    </Modal>
  )
}

/* ------------------------------------------------------------------ Reverse (owner) */
export function ReverseModal({ open, onClose, payment, onDone }) {
  const toast = useToast(); const refresh = useRefreshData()
  const keyRef = useRef(crypto.randomUUID()); const [error, setError] = useState('')
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(reasonSchema), defaultValues: { reason: '' } })
  useEffect(() => { if (open) { keyRef.current = crypto.randomUUID(); setError(''); reset({ reason: '' }) } }, [open]) // eslint-disable-line
  const submit = async (v) => {
    setError('')
    const { error } = await supabase.rpc('reverse_payment', { p_payment_id: payment.id, p_reason: v.reason, p_idempotency_key: keyRef.current })
    if (error) return setError(friendlyError(error))
    toast.success('Payment reversed. You can now record the correct payment.'); refresh(); onDone?.(); onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title="Reverse payment entered in error" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={handleSubmit(submit)} loading={isSubmitting}>Reverse payment</Button></>}>
      <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
        <Alert tone="warn">Use this only for a payment that was <b>recorded by mistake</b> (wrong member, wrong amount). It cancels the full {payment && formatINR(payment.amount_paise)} ({payment?.receipt_number}) and re-opens the pending balance. No money is returned. If money was actually handed back, use Refund instead.</Alert>
        {error && <Alert tone="bad">{error}</Alert>}
        <Field label="What went wrong?" required error={errors.reason?.message}>{(p) => <Textarea {...p} rows={2} {...register('reason')} />}</Field>
      </form>
    </Modal>
  )
}

/* ------------------------------------------------------------------ Extend / end early (owner) */
export function AdjustEndModal({ open, onClose, membership, onDone }) {
  const { timezone } = useAuth(); const toast = useToast(); const refresh = useRefreshData()
  const [mode, setMode] = useState('extend'); const [days, setDays] = useState('7'); const [reason, setReason] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setMode('extend'); setDays('7'); setReason(''); setError('') } }, [open])
  const today = todayInTz(timezone)
  const n = Number(days)
  const newEnd = !membership ? null : mode === 'extend' ? (n >= 1 ? addDays(membership.end_date, n) : null) : (today < membership.start_date ? membership.start_date : addDays(today, -1) < membership.start_date ? membership.start_date : addDays(today, -1))
  const submit = async () => {
    setBusy(true); setError('')
    const { error } = await supabase.rpc('adjust_membership_end', { p_membership_id: membership.id, p_new_end: newEnd, p_reason: reason })
    setBusy(false)
    if (error) return setError(friendlyError(error))
    toast.success('Membership updated'); refresh(); onDone?.(); onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title="Adjust membership dates" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy} disabled={!newEnd || reason.trim().length < 3}>Save change</Button></>}>
      {membership && (
        <div className="space-y-4">
          {error && <Alert tone="bad">{error}</Alert>}
          <p className="text-sm text-muted">{membership.plan_name} · currently {formatDate(membership.start_date)} → {formatDate(membership.end_date)}</p>
          <Field label="Action">{(p) => <Select {...p} value={mode} onChange={(e) => setMode(e.target.value)}><option value="extend">Extend (give extra days)</option><option value="end">End membership early (after cancellation)</option></Select>}</Field>
          {mode === 'extend' && <Field label="Extra days" hint="Whole days, for example 7">{(p) => <Input {...p} type="number" min="1" max="365" value={days} onChange={(e) => setDays(e.target.value)} />}</Field>}
          {newEnd && <div className="rounded-lg bg-raised/60 p-3 text-sm">New end date: <b>{formatDate(newEnd)}</b>{mode === 'end' && <span className="text-muted"> (yesterday, so it counts as expired today)</span>}</div>}
          <Field label="Reason" required hint="Saved in the audit log.">{(p) => <Textarea {...p} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        </div>
      )}
    </Modal>
  )
}

/* ------------------------------------------------------------------ Waive outstanding dues (owner) */
export function WaiveDuesModal({ open, onClose, membership, onDone }) {
  const toast = useToast()
  const refresh = useRefreshData()

  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setAmount(
        membership ? paiseToInput(membership.pending_paise) : ''
      )
      setReason('')
      setError('')
    }
  }, [open, membership])

  const submit = async () => {
    setError('')

    const amountPaise = rupeesToPaise(amount)

    if (!amountPaise || amountPaise <= 0) {
      return setError('Enter a valid waiver amount.')
    }

    if (amountPaise > membership.pending_paise) {
      return setError('Waiver cannot exceed the outstanding balance.')
    }

    if (reason.trim().length < 3) {
      return setError('Please enter a reason with at least 3 characters.')
    }

    setBusy(true)

    const { error } = await supabase.rpc('waive_membership_dues', {
      p_membership_id: membership.id,
      p_amount_paise: amountPaise,
      p_reason: reason.trim(),
    })

    setBusy(false)

    if (error) return setError(friendlyError(error))

    toast.success('Outstanding dues waived successfully')
    refresh()
    onDone?.()
    onClose()
  }

  if (!membership) return null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Waive outstanding dues"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={submit}
            loading={busy}
          >
            Approve waiver
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Alert tone="warn">
          This permanently waives part or all of the outstanding
          membership dues. This action cannot be undone.
        </Alert>

        {error && <Alert tone="bad">{error}</Alert>}

        <div className="rounded-lg bg-raised/60 p-3 text-sm">
          <p className="text-muted">Membership</p>
          <p className="font-semibold">{membership.plan_name}</p>

          <div className="mt-3 flex justify-between">
            <span className="text-muted">Outstanding balance</span>
            <b>{formatINR(membership.pending_paise)}</b>
          </div>
        </div>

        <Field label="Waiver amount (₹)" required>
          {(p) => (
            <Input
              {...p}
              type="number"
              min="0.01"
              step="0.01"
              max={paiseToInput(membership.pending_paise)}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          )}
        </Field>

        <Field
          label="Reason for waiver"
          required
          hint="This reason will be permanently recorded in the audit log."
        >
          {(p) => (
            <Textarea
              {...p}
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Example: Outstanding balance waived after membership cancellation."
            />
          )}
        </Field>

        <p className="text-xs text-muted">
          Remaining balance after waiver:{' '}
          <b>
            {formatINR(
              Math.max(
                0,
                membership.pending_paise - (rupeesToPaise(amount) || 0)
              )
            )}
          </b>
        </p>
      </div>
    </Modal>
  )
}
