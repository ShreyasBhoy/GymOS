import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { UserPlus } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { staffInviteSchema } from '../../lib/schemas'
import { friendlyError } from '../../lib/errors'
import { formatDate as fmtDate } from '../../lib/dates'
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, PageLoader, useToast } from '../../components/ui'

function InviteModal({ open, onClose }) {
  const toast = useToast(); const qc = useQueryClient(); const [error, setError] = useState('')
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(staffInviteSchema) })
  const submit = async (v) => {
    setError('')
    const { data, error } = await supabase.functions.invoke('invite-staff', { body: v })
    let msg = data?.error
    if (error && !msg) { try { msg = (await error.context?.json())?.error } catch { /* ignore */ } msg = msg || error.message }
    if (msg) return setError(msg)
    toast.success(data?.message || 'Invitation sent'); qc.invalidateQueries({ queryKey: ['team'] }); reset(); onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title="Invite a staff member" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={handleSubmit(submit)} loading={isSubmitting}>Send invitation</Button></>}>
      <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
        {error && <Alert tone="bad">{error}</Alert>}
        <p className="text-sm text-muted">They get an email with a link to set a password. Staff can register members, assign memberships, record payments and mark attendance. They cannot issue refunds, manage plans, staff or settings.</p>
        <Field label="Full name" required error={errors.full_name?.message}>{(p) => <Input {...p} {...register('full_name')} />}</Field>
        <Field label="Email" required error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="off" {...register('email')} />}</Field>
      </form>
    </Modal>
  )
}

export default function Team() {
  const { session } = useAuth(); const toast = useToast(); const qc = useQueryClient()
  const [invite, setInvite] = useState(false); const [target, setTarget] = useState(null)
  const q = useQuery({ queryKey: ['team'], queryFn: async () => {
    const { data: gu, error } = await supabase.from('gym_users').select('id,user_id,role,active,created_at').order('created_at'); if (error) throw error
    const { data: pr, error: e2 } = await supabase.from('profiles').select('id,full_name,email').in('id', gu.map((g) => g.user_id)); if (e2) throw e2
    const m = Object.fromEntries(pr.map((p) => [p.id, p])); return gu.map((g) => ({ ...g, name: m[g.user_id]?.full_name, email: m[g.user_id]?.email }))
  } })
  const toggle = async () => {
    const { error } = await supabase.from('gym_users').update({ active: !target.active }).eq('id', target.id)
    if (error) return toast.error(friendlyError(error))
    toast.success(target.active ? 'Access removed' : 'Access restored'); setTarget(null); qc.invalidateQueries({ queryKey: ['team'] })
  }
  if (q.isLoading) return <PageLoader />
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />
  return (
    <div className="max-w-3xl space-y-5">
      <Card>
        <CardHeader title="Your team" subtitle="Everyone who can sign in to this gym" actions={<Button size="sm" onClick={() => setInvite(true)}><UserPlus className="h-4 w-4" />Invite staff</Button>} />
        {q.data.length === 0 ? <EmptyState title="No team yet" /> : (
          <ul className="divide-y divide-line">
            {q.data.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{u.name || u.email || 'Pending'}</p><p className="truncate text-xs text-muted">{u.email} · added {fmtDate(u.created_at)}</p></div>
                <Badge tone={u.role === 'owner' ? 'accent' : 'neutral'}>{u.role === 'owner' ? 'Owner' : 'Staff'}</Badge>
                {!u.active && <Badge tone="bad">Access removed</Badge>}
                {u.role !== 'owner' && u.user_id !== session?.user?.id && <Button size="sm" variant="secondary" onClick={() => setTarget(u)}>{u.active ? 'Remove access' : 'Restore'}</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <InviteModal open={invite} onClose={() => setInvite(false)} />
      <ConfirmDialog open={!!target} onClose={() => setTarget(null)} onConfirm={toggle} danger={target?.active} title={target?.active ? 'Remove access?' : 'Restore access?'} confirmLabel={target?.active ? 'Remove access' : 'Restore'}>
        {target?.active ? `${target?.name || target?.email} will no longer be able to use this gym. Everything they recorded stays in the history.` : `${target?.name || target?.email} will be able to sign in again.`}
      </ConfirmDialog>
    </div>
  )
}
