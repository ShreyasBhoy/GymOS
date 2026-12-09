import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { History } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { formatDateTime } from '../../lib/dates'
import { Badge, Card, CardHeader, EmptyState, ErrorState, Modal, PageHeader, PageLoader, Pagination, Select, Table } from '../../components/ui'

const PAGE = 30
const TABLES = [['', 'Everything'], ['payments', 'Payments'], ['members', 'Members'], ['memberships', 'Memberships'], ['membership_plans', 'Plans'], ['attendance', 'Attendance'], ['gym_settings', 'Settings'], ['gym_users', 'Team'], ['gyms', 'Gym']]
const LABEL = Object.fromEntries(TABLES)
const NAME = (r) => r.new_data?.full_name || r.old_data?.full_name || r.new_data?.name || r.old_data?.name || r.new_data?.receipt_number || ''

/** A short plain-language list of what changed. */
function changes(r) {
  if (r.action === 'INSERT') return 'Created'
  if (r.action === 'DELETE') return 'Deleted'
  const o = r.old_data || {}, n = r.new_data || {}
  const keys = Object.keys(n).filter((k) => k !== 'updated_at' && JSON.stringify(o[k]) !== JSON.stringify(n[k]))
  return keys.length ? keys.join(', ') : 'Updated'
}

export default function AuditLog() {
  const { timezone } = useAuth(); const [table, setTable] = useState(''); const [page, setPage] = useState(0); const [view, setView] = useState(null)
  const q = useQuery({
    queryKey: ['audit', table, page], placeholderData: (p) => p,
    queryFn: async () => { let req = supabase.from('audit_v').select('*', { count: 'exact' }); if (table) req = req.eq('table_name', table); const { data, count, error } = await req.order('id', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1); if (error) throw error; return { rows: data, total: count ?? 0 } },
  })
  return (
    <>
      <PageHeader title="Audit log" subtitle="A permanent record of who changed what. Entries cannot be edited or deleted." />
      <Card>
        <CardHeader title="Activity" actions={<Select className="!w-auto" value={table} onChange={(e) => { setTable(e.target.value); setPage(0) }} aria-label="Filter">{TABLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>} />
        {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.rows.length === 0 ? <EmptyState icon={History} title="No activity yet" /> : (
          <><Table onRowClick={setView} columns={[
            { key: 't', header: 'When', render: (r) => <span className="whitespace-nowrap text-xs text-muted">{formatDateTime(r.created_at, timezone)}</span> },
            { key: 'w', header: 'Who', render: (r) => r.actor_name || r.actor_email || <span className="text-muted">System</span> },
            { key: 'a', header: 'Action', render: (r) => <Badge tone={r.action === 'INSERT' ? 'ok' : r.action === 'DELETE' ? 'bad' : 'info'}>{r.action === 'INSERT' ? 'Created' : r.action === 'DELETE' ? 'Deleted' : 'Changed'}</Badge> },
            { key: 'o', header: 'What', render: (r) => <div><p className="font-medium">{LABEL[r.table_name] || r.table_name}{NAME(r) && <span className="font-normal text-muted"> · {NAME(r)}</span>}</p><p className="max-w-xs truncate text-xs text-muted">{changes(r)}</p></div> },
          ]} rows={q.data.rows} /><Pagination page={page} pageSize={PAGE} total={q.data.total} onPage={setPage} /></>
        )}
      </Card>
      <Modal open={!!view} onClose={() => setView(null)} title="Change details" size="lg">
        {view && <div className="grid gap-4 md:grid-cols-2">
          {['old_data', 'new_data'].map((k) => <div key={k}><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{k === 'old_data' ? 'Before' : 'After'}</p><pre className="max-h-96 overflow-auto rounded-lg bg-raised p-3 text-xs">{view[k] ? JSON.stringify(view[k], null, 2) : '—'}</pre></div>)}
        </div>}
      </Modal>
    </>
  )
}
