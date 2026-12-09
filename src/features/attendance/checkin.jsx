import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { errorCode, friendlyError } from '../../lib/errors'
import { useRefreshData } from '../../lib/receipt'
import { Alert, Button, Field, Modal, Textarea, useToast } from '../../components/ui'

/**
 * One check-in per member per day (enforced by the database).
 * Returns { run(member), element }. Render `element` once in the page.
 * If the membership is not valid, the owner can override with a reason; staff get a clear message.
 */
export function useCheckIn(onDone) {
  const { isOwner } = useAuth()
  const toast = useToast(); const refresh = useRefreshData()
  const [busy, setBusy] = useState(false)
  const [override, setOverride] = useState(null)       // { id, name }
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')

  const call = async (member, ov, why) => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('check_in', { p_member_id: member.id, p_override: ov, p_reason: ov ? why : null })
    setBusy(false)
    if (!error) { toast.success(`${member.name} checked in`); refresh(); onDone?.(); setOverride(null); setReason(''); return true }
    if (errorCode(error) === 'membership_expired' && isOwner && !ov) { setOverride(member); return false }
    if (ov) { setErr(friendlyError(error)); return false }
    toast.error(errorCode(error) === 'membership_expired' ? `${member.name} has no valid membership today. Renew it, or ask the owner to override.` : friendlyError(error))
    return false
  }

  const element = (
    <Modal open={!!override} onClose={() => setOverride(null)} title="Membership is not valid today"
      footer={<><Button variant="ghost" onClick={() => setOverride(null)}>Cancel</Button><Button loading={busy} disabled={reason.trim().length < 3} onClick={() => call(override, true, reason)}>Check in anyway</Button></>}>
      <div className="space-y-4">
        <Alert tone="warn">{override?.name} has no active membership today. As the owner you can allow this check-in; the reason is saved on the record.</Alert>
        {err && <Alert tone="bad">{err}</Alert>}
        <Field label="Reason" required>{(p) => <Textarea {...p} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Paid cash, will be recorded tomorrow" />}</Field>
      </div>
    </Modal>
  )
  return { run: (member) => call(member, false), busy, element }
}
