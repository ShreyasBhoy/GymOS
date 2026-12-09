import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BarChart3 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { formatCompactINR, formatINR } from '../../lib/money'
import { addDays, formatDate, monthLabel, monthStart, todayInTz } from '../../lib/dates'
import { downloadCsv, downloadXlsx, toRupees } from '../../lib/export'
import { Button, Card, CardHeader, EmptyState, ErrorState, Input, PageHeader, PageLoader, StatusBadge, Table, Tabs } from '../../components/ui'

const GRID = '#232830'
const tip = { contentStyle: { background: '#13161a', border: '1px solid #262b31', borderRadius: 10, fontSize: 12 }, cursor: { fill: 'rgba(255,255,255,0.04)' }, labelStyle: { color: '#8b95a1' } }

function ExportButtons({ rows, cols, name, sheet }) {
  if (!rows?.length) return null
  return <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => downloadCsv(rows, cols, name)}>CSV</Button><Button size="sm" variant="secondary" onClick={() => downloadXlsx(rows, cols, name, sheet)}>Excel</Button></div>
}

function RangePicker({ from, to, setFrom, setTo, max }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input type="date" className="!w-auto" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="From" />
      <span className="text-muted">to</span>
      <Input type="date" className="!w-auto" value={to} min={from} max={max} onChange={(e) => e.target.value && setTo(e.target.value)} aria-label="To" />
    </div>
  )
}

function Body({ q, empty, children }) {
  if (q.isLoading) return <PageLoader />
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />
  if (!q.data?.length) return <EmptyState icon={BarChart3} title={empty} />
  return children(q.data)
}

function Revenue() {
  const q = useQuery({ queryKey: ['reports', 'revenue'], queryFn: async () => { const { data, error } = await supabase.rpc('report_monthly_revenue', { p_months: 12 }); if (error) throw error; return data } })
  const chart = useMemo(() => (q.data || []).slice().reverse().map((r) => ({ label: monthLabel(r.month), Collected: r.collected_paise, Refunds: -(r.refunded_paise + r.reversed_paise) })), [q.data])
  const cols = [
    { header: 'Month', value: (r) => r.month.slice(0, 7) }, { header: 'Collected (₹)', value: (r) => toRupees(r.collected_paise) }, { header: 'Refunded (₹)', value: (r) => toRupees(r.refunded_paise) },
    { header: 'Reversed (₹)', value: (r) => toRupees(r.reversed_paise) }, { header: 'Net revenue (₹)', value: (r) => toRupees(r.net_paise) }, { header: 'Payments', value: (r) => Number(r.payment_count) },
  ]
  return (
    <Card>
      <CardHeader title="Monthly revenue" subtitle="Net revenue = payments − refunds − reversals, counted in the month each entry was made" actions={<ExportButtons rows={q.data} cols={cols} name="monthly-revenue" sheet="Revenue" />} />
      <Body q={q} empty="No payments recorded yet">{(rows) => (
        <>
          <div className="h-72 px-2 py-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} stackOffset="sign" margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#8b95a1', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={formatCompactINR} tick={{ fill: '#8b95a1', fontSize: 12 }} axisLine={false} tickLine={false} width={60} />
                <Tooltip {...tip} formatter={(v, n) => [formatINR(Math.abs(v)), n]} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#8b95a1' }} />
                <Bar dataKey="Collected" stackId="a" fill="#39ff6e" radius={[4, 4, 0, 0]} maxBarSize={40} />
                <Bar dataKey="Refunds" stackId="a" fill="#f87171" radius={[0, 0, 4, 4]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Table columns={[
            { key: 'm', header: 'Month', render: (r) => monthLabel(r.month) },
            { key: 'c', header: 'Collected', align: 'right', render: (r) => formatINR(r.collected_paise) },
            { key: 'r', header: 'Refunded', align: 'right', hide: 'hidden sm:table-cell', render: (r) => r.refunded_paise ? formatINR(r.refunded_paise) : '—' },
            { key: 'v', header: 'Reversed', align: 'right', hide: 'hidden sm:table-cell', render: (r) => r.reversed_paise ? formatINR(r.reversed_paise) : '—' },
            { key: 'n', header: 'Net revenue', align: 'right', render: (r) => <span className="font-semibold">{formatINR(r.net_paise)}</span> },
            { key: 'p', header: 'Payments', align: 'right', hide: 'hidden md:table-cell', render: (r) => r.payment_count },
          ]} rows={rows} rowKey={(r) => r.month} />
        </>
      )}</Body>
    </Card>
  )
}

function AttendanceReport({ today }) {
  const [from, setFrom] = useState(monthStart(today)); const [to, setTo] = useState(today)
  const q = useQuery({ queryKey: ['reports', 'attendance', from, to], queryFn: async () => { const { data, error } = await supabase.from('attendance_v').select('*').gte('check_in_date', from).lte('check_in_date', to).order('check_in_date', { ascending: false }).limit(10000); if (error) throw error; return data } })
  const daily = useMemo(() => { const m = {}; for (const a of q.data || []) m[a.check_in_date] = (m[a.check_in_date] || 0) + 1; return Object.entries(m).map(([date, count]) => ({ date, count })).sort((a, b) => b.date.localeCompare(a.date)) }, [q.data])
  const cols = [{ header: 'Date', value: (r) => r.check_in_date }, { header: 'Member ID', value: (r) => r.member_code }, { header: 'Name', value: (r) => r.member_name }, { header: 'Override', value: (r) => (r.override ? r.override_reason : '') }]
  return (
    <Card>
      <CardHeader title="Attendance" subtitle={q.data ? `${q.data.length} check-ins` : undefined} actions={<div className="flex flex-wrap items-center gap-3"><RangePicker {...{ from, to, setFrom, setTo }} max={today} /><ExportButtons rows={q.data} cols={cols} name={`attendance-${from}-to-${to}`} sheet="Attendance" /></div>} />
      <Body q={q} empty="No check-ins in this period">{() => <Table dense columns={[{ key: 'd', header: 'Date', render: (r) => formatDate(r.date) }, { key: 'c', header: 'Check-ins', align: 'right', render: (r) => r.count }]} rows={daily} rowKey={(r) => r.date} />}</Body>
    </Card>
  )
}

function Registrations({ today }) {
  const [from, setFrom] = useState(monthStart(today)); const [to, setTo] = useState(today)
  const q = useQuery({ queryKey: ['reports', 'registrations', from, to], queryFn: async () => { const { data, error } = await supabase.from('member_list_v').select('*').gte('joined_on', from).lte('joined_on', to).order('joined_on', { ascending: false }).limit(5000); if (error) throw error; return data } })
  const cols = [{ header: 'Member ID', value: (r) => r.member_code }, { header: 'Name', value: (r) => r.full_name }, { header: 'Phone', value: (r) => r.phone }, { header: 'Email', value: (r) => r.email || '' }, { header: 'Joined', value: (r) => r.joined_on }, { header: 'Plan', value: (r) => r.plan_name || '' }]
  return (
    <Card>
      <CardHeader title="New registrations" subtitle={q.data ? `${q.data.length} members joined` : undefined} actions={<div className="flex flex-wrap items-center gap-3"><RangePicker {...{ from, to, setFrom, setTo }} max={today} /><ExportButtons rows={q.data} cols={cols} name={`registrations-${from}-to-${to}`} sheet="Registrations" /></div>} />
      <Body q={q} empty="Nobody joined in this period">{(rows) => <Table columns={[
        { key: 'n', header: 'Member', render: (r) => <Link to={`/app/members/${r.id}`} className="hover:text-accent"><p className="font-medium">{r.full_name}</p><p className="text-xs text-muted">{r.member_code}</p></Link> },
        { key: 'p', header: 'Phone', hide: 'hidden sm:table-cell', render: (r) => r.phone }, { key: 'j', header: 'Joined', render: (r) => formatDate(r.joined_on) }, { key: 'pl', header: 'Plan', hide: 'hidden md:table-cell', render: (r) => r.plan_name || '—' },
      ]} rows={rows} />}</Body>
    </Card>
  )
}

function Expired() {
  const q = useQuery({ queryKey: ['reports', 'expired'], queryFn: async () => { const { data, error } = await supabase.from('member_list_v').select('*').eq('status', 'active').eq('membership_status', 'expired').order('membership_end', { ascending: false }).limit(5000); if (error) throw error; return data } })
  const cols = [{ header: 'Member ID', value: (r) => r.member_code }, { header: 'Name', value: (r) => r.full_name }, { header: 'Phone', value: (r) => r.phone }, { header: 'Last plan', value: (r) => r.plan_name || '' }, { header: 'Expired on', value: (r) => r.membership_end }, { header: 'Days since expiry', value: (r) => -r.days_left }]
  return (
    <Card>
      <CardHeader title="Expired memberships" subtitle="Active members whose latest membership has ended. Good list for renewal calls." actions={<ExportButtons rows={q.data} cols={cols} name="expired-memberships" sheet="Expired" />} />
      <Body q={q} empty="No expired memberships">{(rows) => <Table columns={[
        { key: 'n', header: 'Member', render: (r) => <Link to={`/app/members/${r.id}`} className="hover:text-accent"><p className="font-medium">{r.full_name}</p><p className="text-xs text-muted">{r.member_code} · {r.phone}</p></Link> },
        { key: 'p', header: 'Last plan', hide: 'hidden sm:table-cell', render: (r) => r.plan_name }, { key: 'e', header: 'Expired on', render: (r) => formatDate(r.membership_end) }, { key: 'd', header: 'Days ago', align: 'right', render: (r) => -r.days_left },
      ]} rows={rows} />}</Body>
    </Card>
  )
}

function Pending() {
  const q = useQuery({ queryKey: ['reports', 'pending'], queryFn: async () => { const { data, error } = await supabase.from('member_list_v').select('*').eq('status', 'active').gt('pending_paise', 0).order('pending_paise', { ascending: false }).limit(5000); if (error) throw error; return data } })
  const cols = [{ header: 'Member ID', value: (r) => r.member_code }, { header: 'Name', value: (r) => r.full_name }, { header: 'Phone', value: (r) => r.phone }, { header: 'Membership status', value: (r) => r.membership_status }, { header: 'Pending (₹)', value: (r) => toRupees(r.pending_paise) }]
  return (
    <Card>
      <CardHeader title="Pending payments" subtitle={q.data ? `${formatINR(q.data.reduce((a, r) => a + r.pending_paise, 0))} outstanding from ${q.data.length} members` : undefined} actions={<ExportButtons rows={q.data} cols={cols} name="pending-payments" sheet="Pending" />} />
      <Body q={q} empty="No pending payments">{(rows) => <Table columns={[
        { key: 'n', header: 'Member', render: (r) => <Link to={`/app/members/${r.id}`} className="hover:text-accent"><p className="font-medium">{r.full_name}</p><p className="text-xs text-muted">{r.member_code} · {r.phone}</p></Link> },
        { key: 's', header: 'Membership', hide: 'hidden sm:table-cell', render: (r) => <StatusBadge status={r.membership_status} /> }, { key: 'p', header: 'Pending', align: 'right', render: (r) => <span className="font-semibold text-warn">{formatINR(r.pending_paise)}</span> },
      ]} rows={rows} />}</Body>
    </Card>
  )
}

export default function Reports() {
  const { timezone } = useAuth(); const today = todayInTz(timezone)
  const [tab, setTab] = useState('revenue')
  return (
    <>
      <PageHeader title="Reports" subtitle="Download any report as Excel or CSV" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'revenue', label: 'Monthly revenue' }, { id: 'attendance', label: 'Attendance' }, { id: 'registrations', label: 'New registrations' }, { id: 'expired', label: 'Expired memberships' }, { id: 'pending', label: 'Pending payments' }]} />
      {tab === 'revenue' && <Revenue />}
      {tab === 'attendance' && <AttendanceReport today={today} />}
      {tab === 'registrations' && <Registrations today={today} />}
      {tab === 'expired' && <Expired />}
      {tab === 'pending' && <Pending />}
    </>
  )
}
