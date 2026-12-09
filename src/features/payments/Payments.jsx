import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Download, Search, Wallet } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { cleanSearch } from '../../lib/hooks'
import { formatINR } from '../../lib/money'
import { addDays, formatDate, formatDateTime, monthStart, todayInTz } from '../../lib/dates'
import { downloadCsv, downloadXlsx, toRupees } from '../../lib/export'
import { friendlyError } from '../../lib/errors'
import { useReceiptDownloader } from '../../lib/receipt'
import { RecordPaymentModal, METHODS, methodLabel } from '../members/modals'
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Input, Modal, PageHeader, PageLoader, Pagination, Select, StatCard, StatusBadge, Table, Tabs, useDebounced, useToast } from '../../components/ui'

const PAGE = 25

function usePayFlow() {
  const toast = useToast()
  const [member, setMember] = useState(null); const [mships, setMships] = useState([]); const [open, setOpen] = useState(false)
  const start = async (m) => {
    const { data, error } = await supabase.from('membership_summary_v').select('*').eq('member_id', m.id).order('end_date', { ascending: false })
    if (error) return toast.error(friendlyError(error))
    setMember({ id: m.id, full_name: m.full_name }); setMships(data); setOpen(true)
  }
  const modal = member && <RecordPaymentModal open={open} onClose={() => setOpen(false)} member={member} memberships={mships} />
  return { start, modal }
}

function MemberPicker({ open, onClose, onPick }) {
  const [text, setText] = useState(''); const s = useDebounced(cleanSearch(text), 250)
  const q = useQuery({ queryKey: ['members', 'pick', s], enabled: open && s.length >= 2,
    queryFn: async () => { const { data, error } = await supabase.from('member_list_v').select('id, full_name, member_code, phone, status, pending_paise').eq('status', 'active').or(`full_name.ilike.%${s}%,phone.ilike.%${s}%,member_code.ilike.%${s}%`).limit(8); if (error) throw error; return data } })
  useEffect(() => { if (!open) setText('') }, [open])
  return (
    <Modal open={open} onClose={onClose} title="Who is paying?">
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><Input className="pl-9" autoFocus placeholder="Search name, phone or member ID" value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className="mt-3 divide-y divide-line rounded-lg border border-line">
        {s.length < 2 ? <p className="p-4 text-sm text-muted">Type at least 2 characters.</p> : q.isLoading ? <p className="p-4 text-sm text-muted">Searching…</p> : q.isError ? <p className="p-4 text-sm text-bad">{friendlyError(q.error)}</p> : q.data.length === 0 ? <p className="p-4 text-sm text-muted">No active member found.</p> :
          q.data.map((m) => (
            <button key={m.id} onClick={() => onPick(m)} className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-raised">
              <div><p className="text-sm font-medium">{m.full_name}</p><p className="text-xs text-muted">{m.member_code} · {m.phone}</p></div>
              {m.pending_paise > 0 ? <Badge tone="warn">{formatINR(m.pending_paise)} due</Badge> : <Badge>No dues</Badge>}
            </button>))}
      </div>
    </Modal>
  )
}

export default function Payments() {
  const { isOwner, timezone } = useAuth(); const download = useReceiptDownloader()
  const today = todayInTz(timezone)
  const [tab, setTab] = useState('history')
  const [from, setFrom] = useState(monthStart(today)); const [to, setTo] = useState(today)
  const [kind, setKind] = useState(''); const [method, setMethod] = useState(''); const [text, setText] = useState(''); const [page, setPage] = useState(0)
  const [picker, setPicker] = useState(false)
  const s = useDebounced(cleanSearch(text)); const flow = usePayFlow()
  useEffect(() => setPage(0), [from, to, kind, method, s])

  const q = useQuery({
    queryKey: ['payments', 'list', from, to, kind, method, s, page], placeholderData: (p) => p,
    queryFn: async () => {
      // dates are gym-local days; widen by a day on each side and trim by local date below is not needed:
      // occurred_at is compared against the local day boundaries converted with the gym timezone offset
      let req = supabase.from('payments_v').select('*', { count: 'exact' })
        .gte('occurred_at', `${from}T00:00:00${offset(timezone, from)}`).lt('occurred_at', `${addDays(to, 1)}T00:00:00${offset(timezone, addDays(to, 1))}`)
      if (kind) req = req.eq('kind', kind)
      if (method) req = req.eq('method', method)
      if (s) req = req.or(`member_name.ilike.%${s}%,member_code.ilike.%${s}%,receipt_number.ilike.%${s}%`)
      const { data, count, error } = await req.order('occurred_at', { ascending: false }).order('receipt_number', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1)
      if (error) throw error; return { rows: data, total: count ?? 0 }
    },
  })
  const summary = useQuery({ queryKey: ['payments', 'summary', from, to], enabled: isOwner,
    queryFn: async () => { const { data, error } = await supabase.rpc('collections_summary', { p_from: from, p_to: to }); if (error) throw error; return data } })
  const dues = useQuery({ queryKey: ['members', 'dues'], enabled: tab === 'dues',
    queryFn: async () => { const { data, error } = await supabase.from('member_list_v').select('id, full_name, member_code, phone, pending_paise, membership_status, membership_end').eq('status', 'active').gt('pending_paise', 0).order('pending_paise', { ascending: false }).limit(500); if (error) throw error; return data } })

  const exportAll = async (type) => {
    const { data, error } = await supabase.from('payments_v').select('*').gte('occurred_at', `${from}T00:00:00${offset(timezone, from)}`).lt('occurred_at', `${addDays(to, 1)}T00:00:00${offset(timezone, addDays(to, 1))}`).order('occurred_at').limit(10000)
    if (error) return
    const cols = [
      { header: 'Receipt no.', value: (r) => r.receipt_number }, { header: 'Date', value: (r) => formatDateTime(r.occurred_at, timezone) }, { header: 'Type', value: (r) => r.kind },
      { header: 'Member ID', value: (r) => r.member_code }, { header: 'Member', value: (r) => r.member_name }, { header: 'Plan', value: (r) => r.plan_name }, { header: 'Method', value: (r) => methodLabel(r.method) },
      { header: 'Amount (₹)', value: (r) => toRupees(r.kind === 'payment' ? r.amount_paise : -r.amount_paise) }, { header: 'Taxable (₹)', value: (r) => toRupees(r.taxable_paise) }, { header: 'GST (₹)', value: (r) => toRupees(r.tax_paise) },
      { header: 'Reference', value: (r) => r.reference || '' }, { header: 'Reason', value: (r) => r.reason || '' }, { header: 'Recorded by', value: (r) => r.recorded_by_name || '' },
    ]
    type === 'csv' ? downloadCsv(data, cols, `payments-${from}-to-${to}`) : downloadXlsx(data, cols, `payments-${from}-to-${to}`, 'Payments')
  }

  const cols = [
    { key: 'rc', header: 'Receipt', render: (p) => <div><p className="font-medium tabular-nums">{p.receipt_number}</p><p className="text-xs text-muted">{formatDateTime(p.occurred_at, timezone)}</p></div> },
    { key: 'm', header: 'Member', render: (p) => <Link to={`/app/members/${p.member_id}`} className="hover:text-accent"><p className="font-medium">{p.member_name}</p><p className="text-xs text-muted">{p.member_code} · {p.plan_name}</p></Link> },
    { key: 'k', header: 'Type', hide: 'hidden sm:table-cell', render: (p) => p.kind === 'payment' ? <Badge tone="ok">Payment</Badge> : p.kind === 'refund' ? <Badge tone="warn">Refund</Badge> : <Badge tone="bad">Reversal</Badge> },
    { key: 'mt', header: 'Method', hide: 'hidden md:table-cell', render: (p) => <div>{methodLabel(p.method)}{p.reference && <p className="text-xs text-muted">{p.reference}</p>}</div> },
    { key: 'a', header: 'Amount', align: 'right', render: (p) => <span className={p.kind === 'payment' ? 'font-semibold text-ok' : 'font-semibold text-bad'}>{p.kind === 'payment' ? '' : '−'}{formatINR(p.amount_paise)}</span> },
    { key: 'd', header: '', align: 'right', render: (p) => <Button size="sm" variant="ghost" onClick={() => download(p.id)} aria-label={`Download ${p.receipt_number}`}><Download className="h-4 w-4" /></Button> },
  ]

  return (
    <>
      <PageHeader title="Payments" subtitle="Record payments, print receipts and chase pending dues" actions={<Button onClick={() => setPicker(true)}><Wallet className="h-4 w-4" />Record payment</Button>} />

      {isOwner && summary.data && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Collected today" value={formatINR(summary.data.today_net_paise)} icon={Wallet} hint="Net of refunds" />
          <StatCard label="Collected this month" value={formatINR(summary.data.month_net_paise)} icon={Wallet} hint="Net of refunds" />
          <StatCard label="Selected period" value={formatINR(summary.data.range_net_paise)} icon={Wallet} tone="info" hint={`${summary.data.range_payment_count} payments`} />
          <StatCard label="Refunds & reversals" value={formatINR(summary.data.range_refunded_paise + summary.data.range_reversed_paise)} icon={Wallet} tone="warn" hint="In selected period" />
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'history', label: 'History' }, { id: 'dues', label: 'Pending dues' }]} />

      {tab === 'history' && (
        <Card>
          <div className="flex flex-wrap items-end gap-3 border-b border-line p-4">
            <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><Input className="pl-9" placeholder="Member or receipt no." value={text} onChange={(e) => setText(e.target.value)} aria-label="Search payments" /></div>
            <Input type="date" className="!w-auto" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="From date" />
            <Input type="date" className="!w-auto" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} aria-label="To date" />
            <Select className="!w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type"><option value="">All types</option><option value="payment">Payments</option><option value="refund">Refunds</option><option value="reversal">Reversals</option></Select>
            <Select className="!w-auto" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Method"><option value="">All methods</option>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
            {isOwner && <><Button variant="secondary" size="sm" onClick={() => exportAll('csv')}>CSV</Button><Button variant="secondary" size="sm" onClick={() => exportAll('xlsx')}>Excel</Button></>}
          </div>
          {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.rows.length === 0 ? <EmptyState icon={Wallet} title="No payments in this view" text="Change the dates or filters, or record a payment." /> : (
            <><Table columns={cols} rows={q.data.rows} /><Pagination page={page} pageSize={PAGE} total={q.data.total} onPage={setPage} /></>
          )}
        </Card>
      )}

      {tab === 'dues' && (
        <Card>
          <CardHeader title="Pending dues" subtitle={dues.data ? `${dues.data.length} member${dues.data.length === 1 ? '' : 's'} · total ${formatINR(dues.data.reduce((a, m) => a + m.pending_paise, 0))}` : undefined} />
          {dues.isLoading ? <PageLoader /> : dues.isError ? <ErrorState error={dues.error} onRetry={dues.refetch} /> : dues.data.length === 0 ? <EmptyState icon={Wallet} title="No pending dues" text="Everyone is paid up." /> : (
            <Table columns={[
              { key: 'm', header: 'Member', render: (m) => <Link to={`/app/members/${m.id}`} className="hover:text-accent"><p className="font-medium">{m.full_name}</p><p className="text-xs text-muted">{m.member_code} · {m.phone}</p></Link> },
              { key: 's', header: 'Membership', hide: 'hidden sm:table-cell', render: (m) => <StatusBadge status={m.membership_status} /> },
              { key: 'p', header: 'Pending', align: 'right', render: (m) => <span className="font-semibold text-warn">{formatINR(m.pending_paise)}</span> },
              { key: 'a', header: '', align: 'right', render: (m) => <Button size="sm" onClick={() => flow.start(m)}>Collect</Button> },
            ]} rows={dues.data} />
          )}
        </Card>
      )}

      <MemberPicker open={picker} onClose={() => setPicker(false)} onPick={(m) => { setPicker(false); flow.start(m) }} />
      {flow.modal}
    </>
  )
}

/** UTC offset like "+05:30" for a timezone on a given date (used to turn gym-local days into exact instants). */
function offset(tz, isoDate) {
  const d = new Date(`${isoDate}T12:00:00Z`)
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(d)
  const v = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT'
  const m = v.match(/GMT([+-]\d{2}):?(\d{2})?/)
  return m ? `${m[1]}:${m[2] || '00'}` : '+00:00'
}
