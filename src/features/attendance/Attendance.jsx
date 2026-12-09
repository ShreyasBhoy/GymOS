import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, Download, Search, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { cleanSearch, useMemberPhotos } from '../../lib/hooks'
import { addDays, formatDate, formatTime, monthStart, todayInTz } from '../../lib/dates'
import { downloadCsv, downloadXlsx } from '../../lib/export'
import { friendlyError } from '../../lib/errors'
import { useRefreshData } from '../../lib/receipt'
import { useCheckIn } from './checkin'
import { Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Input, PageHeader, PageLoader, StatusBadge, Table, Tabs, useDebounced, useToast } from '../../components/ui'

function CheckInBox({ checkin, today }) {
  const [text, setText] = useState('')
  const s = useDebounced(cleanSearch(text), 250)
  const q = useQuery({
    queryKey: ['members', 'quick', s], enabled: s.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase.from('member_list_v').select('id, full_name, member_code, phone, photo_path, status, membership_status, membership_end, days_left')
        .or(`full_name.ilike.%${s}%,phone.ilike.%${s}%,member_code.ilike.%${s}%`).order('full_name').limit(8)
      if (error) throw error; return data
    },
  })
  const todays = useQuery({ queryKey: ['attendance', 'ids', today], queryFn: async () => { const { data, error } = await supabase.from('attendance').select('member_id').eq('check_in_date', today); if (error) throw error; return new Set(data.map((x) => x.member_id)) } })
  const photos = useMemberPhotos(q.data?.map((m) => m.photo_path))

  return (
    <Card className="mb-6">
      <CardHeader title="Check in a member" subtitle="Search by name, phone or member ID. One check-in per member per day." />
      <div className="p-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input className="pl-9" autoFocus placeholder="Start typing…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search member to check in" />
        </div>
        {s.length >= 2 && (
          <div className="mt-3 divide-y divide-line rounded-lg border border-line">
            {q.isLoading ? <div className="p-4 text-sm text-muted">Searching…</div> : q.isError ? <div className="p-4 text-sm text-bad">{friendlyError(q.error)}</div> : q.data.length === 0 ? <div className="p-4 text-sm text-muted">No member found. <Link to="/app/members/new" className="text-accent underline">Register a new member</Link></div> :
              q.data.map((m) => {
                const done = todays.data?.has(m.id)
                const inactive = m.status === 'inactive'
                return (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <Link to={`/app/members/${m.id}`} className="flex min-w-0 items-center gap-3">
                      <Avatar name={m.full_name} src={photos[m.photo_path]} size="sm" />
                      <div className="min-w-0"><p className="truncate text-sm font-medium">{m.full_name}</p><p className="text-xs text-muted">{m.member_code} · {m.phone}</p></div>
                    </Link>
                    <div className="flex items-center gap-3">
                      {inactive ? <StatusBadge status="inactive" /> : <StatusBadge status={m.membership_status} />}
                      {done ? <Badge tone="ok">Checked in today</Badge> : <Button size="sm" disabled={inactive} loading={checkin.busy} onClick={async () => { if (await checkin.run({ id: m.id, name: m.full_name })) setText('') }}>Check in</Button>}
                    </div>
                  </div>
                )
              })}
          </div>
        )}
      </div>
    </Card>
  )
}

export default function Attendance() {
  const { isOwner, timezone } = useAuth(); const toast = useToast(); const refresh = useRefreshData()
  const today = todayInTz(timezone)
  const [tab, setTab] = useState('day'); const [date, setDate] = useState(today); const [month, setMonth] = useState(monthStart(today).slice(0, 7))
  const [del, setDel] = useState(null)
  const checkin = useCheckIn()

  const day = useQuery({ queryKey: ['attendance', 'day', date], queryFn: async () => { const { data, error } = await supabase.from('attendance_v').select('*').eq('check_in_date', date).order('check_in_at', { ascending: false }); if (error) throw error; return data } })
  const monthQ = useQuery({
    queryKey: ['attendance', 'month', month], enabled: tab === 'month',
    queryFn: async () => {
      const from = month + '-01'; const to = addDays(new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10), 0)
      const { data, error } = await supabase.from('attendance_v').select('*').gte('check_in_date', from).lte('check_in_date', to).order('check_in_date').limit(5000)
      if (error) throw error; return data
    },
  })
  const photos = useMemberPhotos(day.data?.map((a) => a.photo_path))
  const byDay = useMemo(() => { const m = {}; for (const a of monthQ.data || []) m[a.check_in_date] = (m[a.check_in_date] || 0) + 1; return Object.entries(m).map(([d, c]) => ({ date: d, count: c })).sort((a, b) => b.date.localeCompare(a.date)) }, [monthQ.data])
  const byMember = useMemo(() => { const m = {}; for (const a of monthQ.data || []) { const k = a.member_id; m[k] ||= { id: k, name: a.member_name, code: a.member_code, count: 0 }; m[k].count++ } return Object.values(m).sort((a, b) => b.count - a.count) }, [monthQ.data])

  const remove = async () => {
    const { error } = await supabase.from('attendance').delete().eq('id', del.id)
    if (error) return toast.error(friendlyError(error))
    toast.success('Check-in removed'); setDel(null); refresh()
  }
  const cols = [{ header: 'Member ID', value: (r) => r.member_code }, { header: 'Name', value: (r) => r.member_name }, { header: 'Date', value: (r) => r.check_in_date }, { header: 'Time', value: (r) => formatTime(r.check_in_at, timezone) }, { header: 'Override reason', value: (r) => r.override_reason || '' }]

  return (
    <>
      <PageHeader title="Attendance" subtitle="Check members in and review who visited" />
      <CheckInBox checkin={checkin} today={today} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'day', label: 'Daily' }, { id: 'month', label: 'Monthly' }]} />

      {tab === 'day' && (
        <Card>
          <CardHeader title={date === today ? 'Today’s check-ins' : `Check-ins on ${formatDate(date)}`} subtitle={day.data ? `${day.data.length} member${day.data.length === 1 ? '' : 's'}` : undefined}
            actions={<div className="flex items-center gap-2"><Input type="date" className="!w-auto" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" />
              {day.data?.length > 0 && <Button size="sm" variant="secondary" onClick={() => downloadCsv(day.data, cols, `attendance-${date}`)}><Download className="h-4 w-4" />CSV</Button>}</div>} />
          {day.isLoading ? <PageLoader /> : day.isError ? <ErrorState error={day.error} onRetry={day.refetch} /> : day.data.length === 0 ? <EmptyState icon={CalendarCheck} title="No check-ins" text="Members you check in will appear here." /> : (
            <Table columns={[
              { key: 'm', header: 'Member', render: (a) => <Link to={`/app/members/${a.member_id}`} className="flex items-center gap-3"><Avatar name={a.member_name} src={photos[a.photo_path]} size="sm" /><div><p className="font-medium">{a.member_name}</p><p className="text-xs text-muted">{a.member_code}</p></div></Link> },
              { key: 't', header: 'Time', render: (a) => formatTime(a.check_in_at, timezone) },
              { key: 'o', header: '', render: (a) => a.override ? <Badge tone="warn">Override: {a.override_reason}</Badge> : null },
              { key: 'x', header: '', align: 'right', render: (a) => isOwner ? <Button size="sm" variant="ghost" aria-label="Remove check-in" onClick={() => setDel(a)}><Trash2 className="h-4 w-4" /></Button> : null },
            ]} rows={day.data} />
          )}
        </Card>
      )}

      {tab === 'month' && (
        <div className="space-y-4">
          <Card>
            <CardHeader title="Monthly attendance" subtitle={monthQ.data ? `${monthQ.data.length} check-ins · ${byMember.length} different members` : undefined}
              actions={<div className="flex items-center gap-2"><Input type="month" className="!w-auto" value={month} max={today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month" />
                {monthQ.data?.length > 0 && <><Button size="sm" variant="secondary" onClick={() => downloadCsv(monthQ.data, cols, `attendance-${month}`)}>CSV</Button><Button size="sm" variant="secondary" onClick={() => downloadXlsx(monthQ.data, cols, `attendance-${month}`, 'Attendance')}>Excel</Button></>}</div>} />
            {monthQ.isLoading ? <PageLoader /> : monthQ.isError ? <ErrorState error={monthQ.error} onRetry={monthQ.refetch} /> : byDay.length === 0 ? <EmptyState icon={CalendarCheck} title="No attendance this month" /> : (
              <div className="grid lg:grid-cols-2 lg:divide-x lg:divide-line">
                <Table dense columns={[{ key: 'd', header: 'Day', render: (r) => formatDate(r.date) }, { key: 'c', header: 'Check-ins', align: 'right', render: (r) => r.count }]} rows={byDay} rowKey={(r) => r.date} />
                <Table dense columns={[{ key: 'n', header: 'Most regular members', render: (r) => <Link to={`/app/members/${r.id}`} className="hover:text-accent">{r.name} <span className="text-xs text-muted">{r.code}</span></Link> }, { key: 'c', header: 'Visits', align: 'right', render: (r) => r.count }]} rows={byMember.slice(0, 15)} />
              </div>
            )}
          </Card>
        </div>
      )}

      {checkin.element}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={remove} danger title="Remove this check-in?" confirmLabel="Remove">
        {del?.member_name} will be able to check in again today. This is recorded in the audit log.
      </ConfirmDialog>
    </>
  )
}
