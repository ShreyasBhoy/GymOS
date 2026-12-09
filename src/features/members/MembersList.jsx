import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Search, UserPlus, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { cleanSearch, STATUS_FILTERS, useMemberPhotos } from '../../lib/hooks'
import { formatINR } from '../../lib/money'
import { formatDate } from '../../lib/dates'
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, StatusBadge, Table, useDebounced, PageLoader } from '../../components/ui'

const PAGE = 25

export default function MembersList() {
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const [search, setSearch] = useState(params.get('q') || '')
  const [page, setPage] = useState(0)
  const status = params.get('status') || ''
  const dues = params.get('dues') === '1'
  const debounced = useDebounced(search)

  useEffect(() => setPage(0), [debounced, status, dues])
  const setParam = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p, { replace: true }) }

  const q = useQuery({
    queryKey: ['members', debounced, status, dues, page],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      let req = supabase.from('member_list_v').select('*', { count: 'exact' })
      const s = cleanSearch(debounced)
      if (s) req = req.or(`full_name.ilike.%${s}%,phone.ilike.%${s}%,member_code.ilike.%${s}%`)
      if (status === 'inactive') req = req.eq('status', 'inactive')
      else if (status) req = req.eq('status', 'active').eq('membership_status', status)
      if (dues) req = req.gt('pending_paise', 0)
      const { data, count, error } = await req.order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1)
      if (error) throw error
      return { rows: data, total: count ?? 0 }
    },
  })
  const photos = useMemberPhotos(q.data?.rows.map((r) => r.photo_path))

  const columns = [
    { key: 'name', header: 'Member', render: (m) => (
      <div className="flex items-center gap-3"><Avatar name={m.full_name} src={photos[m.photo_path]} size="sm" />
        <div className="min-w-0"><p className="truncate font-medium">{m.full_name}</p><p className="text-xs text-muted">{m.member_code}</p></div></div>) },
    { key: 'phone', header: 'Phone', hide: 'hidden md:table-cell', render: (m) => <span className="tabular-nums">{m.phone}</span> },
    { key: 'plan', header: 'Plan', hide: 'hidden lg:table-cell', render: (m) => m.plan_name || <span className="text-muted">—</span> },
    { key: 'st', header: 'Status', render: (m) => m.status === 'inactive' ? <StatusBadge status="inactive" /> : <StatusBadge status={m.membership_status} /> },
    { key: 'exp', header: 'Expires', hide: 'hidden sm:table-cell', render: (m) => m.membership_end ? <div><p>{formatDate(m.membership_end)}</p>{m.membership_status !== 'none' && m.days_left >= 0 && <p className="text-xs text-muted">{m.days_left}d left</p>}</div> : <span className="text-muted">—</span> },
    { key: 'due', header: 'Dues', align: 'right', render: (m) => m.pending_paise > 0 ? <span className="font-medium text-warn">{formatINR(m.pending_paise)}</span> : <span className="text-muted">—</span> },
  ]

  return (
    <>
      <PageHeader title="Members" subtitle="Search, filter and manage everyone at your gym" actions={<Link to="/app/members/new"><Button><UserPlus className="h-4 w-4" />Register member</Button></Link>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input className="pl-9" placeholder="Search name, phone or member ID" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search members" />
          </div>
          <Select className="w-full sm:w-48" value={status} onChange={(e) => setParam('status', e.target.value)} aria-label="Filter by status">
            {STATUS_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </Select>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
            <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={dues} onChange={(e) => setParam('dues', e.target.checked ? '1' : '')} />Has dues
          </label>
        </div>
        {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.rows.length === 0 ? (
          <EmptyState icon={Users} title={debounced || status || dues ? 'No members match these filters' : 'No members yet'}
            text={debounced || status || dues ? 'Try a different search or clear the filters.' : 'Register your first member to get started.'}
            action={!(debounced || status || dues) && <Link to="/app/members/new"><Button>Register member</Button></Link>} />
        ) : (
          <>
            <Table columns={columns} rows={q.data.rows} onRowClick={(m) => nav(`/app/members/${m.id}`)} />
            <Pagination page={page} pageSize={PAGE} total={q.data.total} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  )
}
