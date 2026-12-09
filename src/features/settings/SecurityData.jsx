import { useEffect, useState } from 'react'
import { Download, ShieldCheck } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { downloadCsv, downloadXlsx } from '../../lib/export'
import { friendlyError } from '../../lib/errors'
import { Alert, Badge, Button, Card, Field, Input, Spinner, useToast } from '../../components/ui'

function Mfa() {
  const toast = useToast(); const [factors, setFactors] = useState(null); const [enrol, setEnrol] = useState(null); const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  const load = async () => { const { data } = await supabase.auth.mfa.listFactors(); setFactors((data?.totp || []).filter((f) => f.status === 'verified')) }
  useEffect(() => { load() }, [])
  const start = async () => { setError(''); setBusy(true); const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `GymOS ${Date.now()}` }); setBusy(false); if (error) return setError(friendlyError(error)); setEnrol(data) }
  const verify = async () => {
    setBusy(true); setError('')
    const { data: ch, error: e1 } = await supabase.auth.mfa.challenge({ factorId: enrol.id })
    if (e1) { setBusy(false); return setError(friendlyError(e1)) }
    const { error: e2 } = await supabase.auth.mfa.verify({ factorId: enrol.id, challengeId: ch.id, code: code.trim() })
    setBusy(false); if (e2) return setError('That code did not match. Check the code in your app and try again.')
    toast.success('Two-step sign-in is on'); setEnrol(null); setCode(''); load()
  }
  const cancel = async () => { if (enrol) await supabase.auth.mfa.unenroll({ factorId: enrol.id }); setEnrol(null); setCode('') }
  const remove = async (id) => { const { error } = await supabase.auth.mfa.unenroll({ factorId: id }); if (error) return toast.error(friendlyError(error)); toast.success('Two-step sign-in turned off'); load() }
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-1 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-accent" /><h2 className="text-sm font-semibold">Two-step sign-in (optional)</h2></div>
      <p className="mb-4 text-sm text-muted">Adds a 6-digit code from an authenticator app (Google Authenticator, Authy, 1Password) when you sign in. Recommended for owners.</p>
      {error && <Alert tone="bad" className="mb-3">{error}</Alert>}
      {factors === null ? <Spinner /> : enrol ? (
        <div className="space-y-4">
          <p className="text-sm">Scan this QR code with your authenticator app, then type the 6-digit code it shows.</p>
          <img src={enrol.totp.qr_code} alt="QR code" className="h-44 w-44 rounded-lg bg-white p-2" />
          <p className="break-all text-xs text-muted">Can’t scan? Enter this key manually: <span className="font-mono text-ink">{enrol.totp.secret}</span></p>
          <Field label="6-digit code">{(p) => <Input {...p} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="max-w-[10rem]" />}</Field>
          <div className="flex gap-2"><Button onClick={verify} loading={busy} disabled={code.length !== 6}>Turn on</Button><Button variant="ghost" onClick={cancel}>Cancel</Button></div>
        </div>
      ) : factors.length ? (
        <div className="flex items-center gap-3"><Badge tone="good">On</Badge><Button size="sm" variant="secondary" onClick={() => remove(factors[0].id)}>Turn off</Button></div>
      ) : <Button variant="secondary" onClick={start} loading={busy}>Set up</Button>}
    </Card>
  )
}

async function fetchAll(table, order = 'created_at') {
  const out = []; const size = 1000
  for (let from = 0; ; from += size) {
    const { data, error } = await supabase.from(table).select('*').order(order).order('id').range(from, from + size - 1)
    if (error) throw error
    out.push(...data); if (data.length < size) break
  }
  return out
}
const money = (p) => (p == null ? '' : p / 100)
const col = (header, key, fn) => ({ header, value: (r) => (fn ? fn(r[key], r) : r[key]) })
const DATASETS = {
  members: { label: 'Members', table: 'member_list_v', cols: [col('Member ID', 'member_code'), col('Name', 'full_name'), col('Phone', 'phone'), col('Email', 'email'), col('Address', 'address'), col('Emergency contact', 'emergency_contact_name'), col('Emergency phone', 'emergency_contact_phone'), col('Joined on', 'joined_on'), col('Status', 'status'), col('Membership', 'membership_status'), col('Plan', 'plan_name'), col('Membership end', 'membership_end'), col('Consent at', 'consent_at'), col('Consent version', 'consent_version')] },
  memberships: { label: 'Memberships', table: 'memberships', cols: [col('Member ref', 'member_id'), col('Plan', 'plan_name'), col('Start', 'start_date'), col('End', 'end_date'), col('Price (Rs)', 'price_paise', money), col('Joining fee (Rs)', 'joining_fee_paise', money), col('Total due (Rs)', 'total_due_paise', money), col('Created', 'created_at')] },
  payments: { label: 'Payments ledger', table: 'payments_v', order: 'occurred_at', cols: [col('Receipt/credit no.', 'receipt_number'), col('Date', 'occurred_at'), col('Type', 'kind'), col('Member ID', 'member_code'), col('Member', 'member_name'), col('Plan', 'plan_name'), col('Amount (Rs)', 'amount_paise', money), col('Taxable (Rs)', 'taxable_paise', money), col('GST (Rs)', 'tax_paise', money), col('GST rate %', 'gst_rate_percent'), col('Method', 'method'), col('Reference', 'reference'), col('Reason', 'reason'), col('Note', 'note'), col('Recorded by', 'recorded_by_name')] },
  attendance: { label: 'Attendance', table: 'attendance_v', order: 'check_in_at', cols: [col('Date', 'check_in_date'), col('Time', 'check_in_at'), col('Member ID', 'member_code'), col('Member', 'member_name'), col('Method', 'method'), col('Override', 'override'), col('Override reason', 'override_reason')] },
  enquiries: { label: 'Enquiries', table: 'enquiries', cols: [col('Received', 'created_at'), col('Name', 'name'), col('Phone', 'phone'), col('Email', 'email'), col('Message', 'message'), col('Status', 'status'), col('Notes', 'notes'), col('Source', 'source')] },
}

function Exports() {
  const { gym } = useAuth(); const toast = useToast(); const [busy, setBusy] = useState('')
  const run = async (key, fmt) => {
    const d = DATASETS[key]; setBusy(key + fmt)
    try {
      const rows = await fetchAll(d.table, d.order); const name = `${gym.slug}-${key}-${new Date().toISOString().slice(0, 10)}`
      if (fmt === 'csv') downloadCsv(rows, d.cols, name); else await downloadXlsx(rows, d.cols, name, d.label)
      toast.success(`${rows.length} rows exported`)
    } catch (e) { toast.error(friendlyError(e)) } finally { setBusy('') }
  }
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="mb-1 text-sm font-semibold">Export your data</h2>
      <p className="mb-4 text-sm text-muted">Your data belongs to you. Download complete copies any time for your accountant or your own backup.</p>
      <ul className="divide-y divide-line">
        {Object.entries(DATASETS).map(([k, d]) => (
          <li key={k} className="flex items-center justify-between gap-3 py-2.5"><span className="text-sm">{d.label}</span>
            <span className="flex gap-2"><Button size="sm" variant="secondary" loading={busy === k + 'csv'} onClick={() => run(k, 'csv')}><Download className="h-3.5 w-3.5" />CSV</Button><Button size="sm" variant="secondary" loading={busy === k + 'xlsx'} onClick={() => run(k, 'xlsx')}><Download className="h-3.5 w-3.5" />Excel</Button></span></li>
        ))}
      </ul>
    </Card>
  )
}

export default function SecurityData() { return <div className="max-w-3xl space-y-6"><Mfa /><Exports /></div> }
