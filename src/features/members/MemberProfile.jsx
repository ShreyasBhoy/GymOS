import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarCheck, Download, Mail, MapPin, MessageCircle, Pencil, Phone, Plus, RefreshCw, ShieldCheck, Wallet } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { useMember, useMemberPhotos } from '../../lib/hooks'
import { formatINR } from '../../lib/money'
import { diffDays, formatDate, formatDateTime, formatTime } from '../../lib/dates'
import { waLink } from '../../lib/format'
import { useReceiptDownloader, useRefreshData } from '../../lib/receipt'
import { useCheckIn } from '../attendance/checkin'
import { AdjustEndModal, AssignMembershipModal, RecordPaymentModal, RefundModal, ReverseModal, WaiveDuesModal, methodLabel } from './modals'
import { Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, PageLoader, StatusBadge, Table, Tabs, useToast } from '../../components/ui'
import { friendlyError } from '../../lib/errors'

function Row({ icon: Icon, children }) {
  return <div className="flex items-start gap-3 py-2 text-sm"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" /><div className="min-w-0 break-words">{children}</div></div>
}

export default function MemberProfile() {
  const { id } = useParams(); const nav = useNavigate(); const [params, setParams] = useSearchParams()
  const { isOwner, gym, timezone } = useAuth(); const toast = useToast(); const refresh = useRefreshData(); const download = useReceiptDownloader()
  const member = useMember(id)
  const [tab, setTab] = useState('overview')
  const [assign, setAssign] = useState(false); const [pay, setPay] = useState(null); const [adjust, setAdjust] = useState(null)
  const [refund, setRefund] = useState(null); const [reverse, setReverse] = useState(null); const [confirmStatus, setConfirmStatus] = useState(false); const [busy, setBusy] = useState(false)
  const [cancelBusy, setCancelBusy] = useState(false)
  const [waive, setWaive] = useState(null)
  const checkin = useCheckIn()
  const m = member.data
  const photos = useMemberPhotos(m ? [m.photo_path] : [])

  useEffect(() => { if (params.get('assign') === '1' && m) { setAssign(true); const p = new URLSearchParams(params); p.delete('assign'); setParams(p, { replace: true }) } }, [params, m, setParams])

  const mships = useQuery({ queryKey: ['memberships', id], enabled: !!id, queryFn: async () => { const { data, error } = await supabase.from('membership_summary_v').select('*').eq('member_id', id).order('end_date', { ascending: false }); if (error) throw error; return data } })
  const payments = useQuery({ queryKey: ['payments', 'member', id], enabled: !!id, queryFn: async () => { const { data, error } = await supabase.from('payments_v').select('*').eq('member_id', id).order('occurred_at', { ascending: false }).order('receipt_number', { ascending: false }); if (error) throw error; return data } })
  const att = useQuery({ queryKey: ['attendance', 'member', id], enabled: !!id, queryFn: async () => { const { data, error } = await supabase.from('attendance_v').select('*').eq('member_id', id).order('check_in_date', { ascending: false }).limit(90); if (error) throw error; return data } })

  const adjustedBy = useMemo(() => {
    const map = {}
    for (const p of payments.data || []) if (p.refund_of) map[p.refund_of] = (map[p.refund_of] || 0) + p.amount_paise
    return map
  }, [payments.data])

  if (member.isLoading) return <PageLoader />
  if (member.isError) return <ErrorState error={member.error} onRetry={member.refetch} />
  if (!m) return <ErrorState error={new Error('Member not found.')} title="Member not found" />

  const inactive = m.status === 'inactive'
  const current = mships.data?.find((x) => x.id === m.membership_id) || mships.data?.[0]
  const wa = waLink(m.phone, `Hi ${m.full_name.split(' ')[0]}, this is ${gym.name}.`)
  const monthPrefix = new Date().toISOString().slice(0, 7)
  const toggleStatus = async () => {
    setBusy(true)
    const { error } = await supabase.from('members').update({ status: inactive ? 'active' : 'inactive' }).eq('id', id)
    setBusy(false)
    if (error) return toast.error(friendlyError(error))
    toast.success(inactive ? 'Member reactivated' : 'Member deactivated'); setConfirmStatus(false); refresh()
  }

  const cancelMembership = async (membership) => {
    const reason = window.prompt(
      `Enter the cancellation reason for ${membership.plan_name}:`
    )

    if (reason === null) return

    if (reason.trim().length < 3) {
      return toast.error('Please enter a reason with at least 3 characters.')
    }

    const confirmed = window.confirm(
      'Are you sure you want to cancel this membership? This action cannot be undone.'
    )

    if (!confirmed) return

    setCancelBusy(true)

    const { error } = await supabase.rpc('cancel_membership', {
      p_membership_id: membership.id,
      p_reason: reason.trim(),
    })

    setCancelBusy(false)

    if (error) return toast.error(friendlyError(error))

    toast.success('Membership cancelled successfully')
    refresh()
  }

  const mshipCols = [
    { key: 'plan', header: 'Plan', render: (x) => <div><p className="font-medium">{x.plan_name}</p><p className="text-xs text-muted">{formatDate(x.start_date)} → {formatDate(x.end_date)}</p></div> },
    { key: 'st', header: 'Status', render: (x) => <StatusBadge status={x.status} /> },
    { key: 'due', header: 'Due', align: 'right', render: (x) => formatINR(x.total_due_paise) },
    { key: 'paid', header: 'Paid', align: 'right', render: (x) => <span className="text-ok">{formatINR(x.paid_paise)}</span> },
    { key: 'pend', header: 'Pending', align: 'right', render: (x) => x.pending_paise > 0 ? <span className="font-medium text-warn">{formatINR(x.pending_paise)}</span> : <span className="text-muted">—</span> },
    { key: 'act', header: '', align: 'right', render: (x) => (
      <div className="flex justify-end gap-1.5">
        {x.pending_paise > 0 && !inactive && <Button size="sm" onClick={() => setPay(x.id)}>Pay</Button>}
        {isOwner && x.pending_paise > 0 && (
          <Button
            size="sm"
            variant="danger"
            onClick={() => setWaive(x)}
          >
            Waive Dues
          </Button>
        )}
        {isOwner && x.status !== 'cancelled' && (
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setAdjust(x)}
            >
              Adjust
            </Button>

            <Button
              size="sm"
              variant="danger"
              disabled={cancelBusy}
              onClick={() => cancelMembership(x)}
            >
              Cancel
            </Button>
          </>
        )}
      </div>) },
  ]
  const payCols = [
    { key: 'rc', header: 'Receipt', render: (p) => <div><p className="font-medium tabular-nums">{p.receipt_number}</p><p className="text-xs text-muted">{formatDateTime(p.occurred_at, timezone)}</p></div> },
    { key: 'kind', header: 'Type', render: (p) => p.kind === 'payment' ? <Badge tone="ok">Payment</Badge> : p.kind === 'refund' ? <Badge tone="warn">Refund</Badge> : <Badge tone="bad">Reversal</Badge> },
    { key: 'meth', header: 'Method', hide: 'hidden sm:table-cell', render: (p) => <div>{methodLabel(p.method)}{p.reference && <p className="text-xs text-muted">{p.reference}</p>}{p.reason && <p className="text-xs text-muted">“{p.reason}”</p>}</div> },
    { key: 'amt', header: 'Amount', align: 'right', render: (p) => <span className={p.kind === 'payment' ? 'font-semibold text-ok' : 'font-semibold text-bad'}>{p.kind === 'payment' ? '' : '−'}{formatINR(p.amount_paise)}</span> },
    { key: 'act', header: '', align: 'right', render: (p) => {
      const left = p.amount_paise - (adjustedBy[p.id] || 0)
      return (
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => download(p.id)} aria-label={`Download ${p.receipt_number}`}><Download className="h-4 w-4" /></Button>
          {isOwner && p.kind === 'payment' && left > 0 && <Button size="sm" variant="ghost" onClick={() => setRefund({ p, left })}>Refund</Button>}
          {isOwner && p.kind === 'payment' && !adjustedBy[p.id] && <Button size="sm" variant="ghost" className="text-bad" onClick={() => setReverse(p)}>Reverse</Button>}
        </div>)
    } },
  ]

  return (
    <>
      <div className="card mb-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-5">
          <Avatar name={m.full_name} src={photos[m.photo_path]} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5"><h1 className="text-2xl font-bold">{m.full_name}</h1>{inactive ? <StatusBadge status="inactive" /> : <StatusBadge status={m.membership_status} />}</div>
            <p className="mt-1 text-sm text-muted">{m.member_code} · joined {formatDate(m.joined_on)}</p>
            {m.pending_paise > 0 && <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-warn/10 px-2 py-1 text-xs font-medium text-warn"><Wallet className="h-3.5 w-3.5" />{formatINR(m.pending_paise)} pending</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={inactive} loading={checkin.busy} onClick={() => checkin.run({ id: m.id, name: m.full_name })}><CalendarCheck className="h-4 w-4" />Check in</Button>
            <Button variant="secondary" disabled={inactive} onClick={() => setAssign(true)}>{mships.data?.length ? <><RefreshCw className="h-4 w-4" />Renew</> : <><Plus className="h-4 w-4" />Assign plan</>}</Button>
            <Button disabled={inactive} onClick={() => setPay(true)}><Wallet className="h-4 w-4" />Record payment</Button>
            <Link to={`/app/members/${id}/edit`}><Button variant="ghost"><Pencil className="h-4 w-4" />Edit</Button></Link>
          </div>
        </div>
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'billing', label: 'Memberships & payments' }, { id: 'attendance', label: 'Attendance' }]} />

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Current membership" />
            {!current ? <EmptyState title="No membership yet" text="Assign a plan to start this member’s membership." action={!inactive && <Button onClick={() => setAssign(true)}>Assign plan</Button>} /> : (
              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-display text-xl font-semibold">{current.plan_name}</p><p className="text-sm text-muted">{formatDate(current.start_date)} → {formatDate(current.end_date)}</p></div><StatusBadge status={current.status} /></div>
                {current.status !== 'expired' && current.status !== 'upcoming' && (() => {
                  const total = Math.max(1, diffDays(current.end_date, current.start_date) + 1)
                  const used = Math.min(total, Math.max(0, total - Math.max(0, current.days_left + 1)))
                  return <div className="mt-5"><div className="h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent" style={{ width: `${(used / total) * 100}%` }} /></div><p className="mt-2 text-xs text-muted">{current.days_left >= 0 ? `${current.days_left} day${current.days_left === 1 ? '' : 's'} left` : `Expired ${-current.days_left} days ago (grace period)`}</p></div>
                })()}
                <div className="mt-5 grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-lg bg-raised/60 p-3"><p className="text-xs text-muted">Total due</p><p className="mt-1 font-semibold">{formatINR(current.total_due_paise)}</p></div>
                  <div className="rounded-lg bg-raised/60 p-3"><p className="text-xs text-muted">Paid</p><p className="mt-1 font-semibold text-ok">{formatINR(current.paid_paise)}</p></div>
                  <div className="rounded-lg bg-raised/60 p-3"><p className="text-xs text-muted">Pending</p><p className="mt-1 font-semibold text-warn">{formatINR(current.pending_paise)}</p></div>
                </div>
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Details" />
            <div className="px-5 py-3">
              <Row icon={Phone}><a href={`tel:${m.phone}`} className="hover:text-accent">{m.phone}</a></Row>
              {m.email && <Row icon={Mail}><a href={`mailto:${m.email}`} className="hover:text-accent">{m.email}</a></Row>}
              {m.address && <Row icon={MapPin}>{m.address}</Row>}
              {m.emergency_contact_name || m.emergency_contact_phone ? <Row icon={Phone}><span className="text-xs text-muted">Emergency</span><br />{m.emergency_contact_name} {m.emergency_contact_phone}</Row> : null}
              <Row icon={ShieldCheck}><span className="text-xs text-muted">Consent recorded</span><br />{formatDateTime(m.consent_at, timezone)} · policy v{m.consent_version}</Row>
              <div className="flex flex-wrap gap-2 pt-3">
                {wa && <a href={wa} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary"><MessageCircle className="h-4 w-4" />WhatsApp</Button></a>}
                {isOwner && <Button size="sm" variant={inactive ? 'secondary' : 'danger'} onClick={() => setConfirmStatus(true)}>{inactive ? 'Reactivate' : 'Deactivate'}</Button>}
              </div>
            </div>
          </Card>
        </div>
      )}

      {tab === 'billing' && (
        <div className="space-y-4">
          <Card>
            <CardHeader title="Memberships" actions={!inactive && <Button size="sm" variant="secondary" onClick={() => setAssign(true)}><Plus className="h-4 w-4" />{mships.data?.length ? 'Renew' : 'Assign plan'}</Button>} />
            {mships.isLoading ? <PageLoader /> : mships.isError ? <ErrorState error={mships.error} onRetry={mships.refetch} /> : mships.data.length === 0 ? <EmptyState title="No memberships yet" /> : <Table columns={mshipCols} rows={mships.data} />}
          </Card>
          <Card>
            <CardHeader title="Payment history" subtitle="Entries are permanent. Mistakes are fixed with a refund or reversal." />
            {payments.isLoading ? <PageLoader /> : payments.isError ? <ErrorState error={payments.error} onRetry={payments.refetch} /> : payments.data.length === 0 ? <EmptyState icon={Wallet} title="No payments yet" /> : <Table columns={payCols} rows={payments.data} />}
          </Card>
        </div>
      )}

      {tab === 'attendance' && (
        <Card>
          <CardHeader title="Attendance" subtitle={att.data ? `${att.data.filter((a) => a.check_in_date.startsWith(monthPrefix)).length} visits this month · last 90 shown` : undefined} />
          {att.isLoading ? <PageLoader /> : att.isError ? <ErrorState error={att.error} onRetry={att.refetch} /> : att.data.length === 0 ? <EmptyState icon={CalendarCheck} title="No check-ins yet" /> : (
            <Table dense columns={[
              { key: 'd', header: 'Date', render: (a) => formatDate(a.check_in_date) },
              { key: 't', header: 'Time', render: (a) => formatTime(a.check_in_at, timezone) },
              { key: 'n', header: '', render: (a) => a.override ? <Badge tone="warn" className="">Override: {a.override_reason}</Badge> : null },
            ]} rows={att.data} />
          )}
        </Card>
      )}

      {checkin.element}
      <AssignMembershipModal open={assign} onClose={() => setAssign(false)} member={m} />
      <RecordPaymentModal open={!!pay} onClose={() => setPay(null)} member={m} memberships={mships.data} presetMembershipId={typeof pay === 'string' ? pay : undefined} />
      <AdjustEndModal open={!!adjust} onClose={() => setAdjust(null)} membership={adjust} />
      <WaiveDuesModal open={!!waive} onClose={() => setWaive(null)} membership={waive} />
      <RefundModal open={!!refund} onClose={() => setRefund(null)} payment={refund?.p} refundable={refund?.left || 0} />
      <ReverseModal open={!!reverse} onClose={() => setReverse(null)} payment={reverse} />
      <ConfirmDialog open={confirmStatus} onClose={() => setConfirmStatus(false)} onConfirm={toggleStatus} loading={busy} danger={!inactive}
        title={inactive ? 'Reactivate member?' : 'Deactivate member?'} confirmLabel={inactive ? 'Reactivate' : 'Deactivate'}>
        {inactive ? 'They will be able to check in and receive memberships again.' : 'Deactivated members cannot check in or receive new memberships. Their history is kept.'}
      </ConfirmDialog>
    </>
  )
}
