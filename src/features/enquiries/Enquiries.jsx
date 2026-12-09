import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageCircle, MessageSquareText, Phone, UserPlus } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { usePlans } from '../../lib/hooks'
import { formatDateTime } from '../../lib/dates'
import { waLink } from '../../lib/format'
import { friendlyError } from '../../lib/errors'
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Modal, PageHeader, PageLoader, Select, Tabs, Textarea, useToast, Field } from '../../components/ui'

const STATUS = { new: ['accent', 'New'], contacted: ['info', 'Contacted'], interested: ['ok', 'Interested'], not_interested: ['neutral', 'Not interested'], converted: ['ok', 'Converted'] }

function NotesModal({ enquiry, onClose }) {
  const qc = useQueryClient(); const toast = useToast()
  const [status, setStatus] = useState(enquiry?.status); const [notes, setNotes] = useState(enquiry?.notes || ''); const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const { error } = await supabase.from('enquiries').update({ status, notes: notes || null }).eq('id', enquiry.id)
    setBusy(false)
    if (error) return toast.error(friendlyError(error))
    toast.success('Enquiry updated'); qc.invalidateQueries({ queryKey: ['enquiries'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onClose()
  }
  return (
    <Modal open={!!enquiry} onClose={onClose} title={`Follow up · ${enquiry?.name}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></>}>
      <div className="space-y-4">
        <Field label="Status">{(p) => <Select {...p} value={status} onChange={(e) => setStatus(e.target.value)}>{Object.entries(STATUS).filter(([k]) => k !== 'converted' || enquiry?.status === 'converted').map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</Select>}</Field>
        <Field label="Notes" hint="Call outcome, next follow-up date…">{(p) => <Textarea {...p} rows={4} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />}</Field>
      </div>
    </Modal>
  )
}

export default function Enquiries() {
  const { gym, timezone } = useAuth()
  const [filter, setFilter] = useState('open'); const [edit, setEdit] = useState(null)
  const plans = usePlans()
  const q = useQuery({ queryKey: ['enquiries'], queryFn: async () => { const { data, error } = await supabase.from('enquiries').select('*').order('created_at', { ascending: false }).limit(500); if (error) throw error; return data } })
  const planName = (id) => plans.data?.find((p) => p.id === id)?.name
  const rows = (q.data || []).filter((e) => filter === 'all' ? true : filter === 'open' ? ['new', 'contacted', 'interested'].includes(e.status) : e.status === filter)
  const count = (f) => (q.data || []).filter((e) => f === 'open' ? ['new', 'contacted', 'interested'].includes(e.status) : e.status === f).length

  return (
    <>
      <PageHeader title="Enquiries" subtitle="People who asked to join from your website" />
      <Tabs value={filter} onChange={setFilter} tabs={[
        { id: 'open', label: `Open (${count('open')})` }, { id: 'new', label: `New (${count('new')})` }, { id: 'converted', label: 'Converted' }, { id: 'not_interested', label: 'Not interested' }, { id: 'all', label: 'All' },
      ]} />
      {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : rows.length === 0 ? (
        <Card><EmptyState icon={MessageSquareText} title="No enquiries here" text={q.data.length === 0 ? `Enquiries sent from your website (/g/${gym.slug}) will appear here.` : 'Nothing matches this tab.'} /></Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((e) => {
            const [tone, label] = STATUS[e.status]
            const wa = waLink(e.phone, `Hi ${e.name.split(' ')[0]}, thanks for your enquiry at ${gym.name}.`)
            return (
              <Card key={e.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="truncate font-display text-base font-semibold">{e.name}</p><p className="text-xs text-muted">{formatDateTime(e.created_at, timezone)}</p></div>
                  <Badge tone={tone}>{label}</Badge>
                </div>
                <p className="mt-3 text-sm"><a href={`tel:${e.phone}`} className="inline-flex items-center gap-1.5 hover:text-accent"><Phone className="h-3.5 w-3.5" />{e.phone}</a>{e.email && <span className="ml-3 break-all text-muted">{e.email}</span>}</p>
                {planName(e.interested_plan_id) && <p className="mt-2 text-xs text-muted">Interested in: <span className="text-ink">{planName(e.interested_plan_id)}</span></p>}
                {e.message && <p className="mt-3 rounded-lg bg-raised/60 p-3 text-sm text-ink/90">{e.message}</p>}
                {e.notes && <p className="mt-3 border-l-2 border-accent/50 pl-3 text-sm text-muted">{e.notes}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  {wa && <a href={wa} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary"><MessageCircle className="h-4 w-4" />WhatsApp</Button></a>}
                  <Button size="sm" variant="secondary" onClick={() => setEdit(e)}>Update status</Button>
                  {e.status === 'converted' && e.converted_member_id ? <Link to={`/app/members/${e.converted_member_id}`}><Button size="sm" variant="ghost">View member</Button></Link>
                    : <Link to={`/app/members/new?enquiry=${e.id}`}><Button size="sm"><UserPlus className="h-4 w-4" />Add as member</Button></Link>}
                </div>
              </Card>
            )
          })}
        </div>
      )}
      {edit && <NotesModal enquiry={edit} onClose={() => setEdit(null)} />}
    </>
  )
}
