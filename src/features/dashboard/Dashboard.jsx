import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, CalendarCheck, CalendarClock, IndianRupee, TrendingUp, UserCheck, UserPlus, Users, Wallet } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { formatCompactINR, formatINR } from '../../lib/money'
import { formatDate, formatDateTime, monthLabel } from '../../lib/dates'
import { Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton, StatCard, Badge } from '../../components/ui'

const ACCENT = '#39ff6e'
const GRID = '#232830'
const tip = { contentStyle: { background: '#13161a', border: '1px solid #262b31', borderRadius: 10, fontSize: 12 }, cursor: { fill: 'rgba(255,255,255,0.04)' }, labelStyle: { color: '#8b95a1' } }

function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'], refetchInterval: 60_000,
    queryFn: async () => { const { data, error } = await supabase.rpc('dashboard_stats'); if (error) throw error; return data },
  })
}

export default function Dashboard() {
  const { isOwner, profile, gym } = useAuth()
  const nav = useNavigate()
  const q = useDashboard()
  const d = q.data
  const first = (profile?.full_name || '').split(' ')[0]
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  const actions = (
    <>
      <Link to="/app/attendance"><Button variant="secondary"><CalendarCheck className="h-4 w-4" />Check in</Button></Link>
      <Link to="/app/members/new"><Button><UserPlus className="h-4 w-4" />Register member</Button></Link>
    </>
  )

  if (q.isLoading) {
    return (
      <>
        <PageHeader title={`${greet}${first ? ', ' + first : ''}`} subtitle={gym.name} />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-[118px]" />)}</div>
        <div className="mt-6 grid gap-4 lg:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
      </>
    )
  }
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} title="Could not load the dashboard" />

  const att = d.attendance_series.map((x) => ({ ...x, label: formatDate(x.date).slice(0, 6) }))
  const rev = (d.revenue_series || []).map((x) => ({ ...x, label: monthLabel(x.month), rupees: x.net_paise }))
  const plans = d.plan_distribution
  const empty = d.total_members === 0

  return (
    <>
      <PageHeader title={`${greet}${first ? ', ' + first : ''}`} subtitle={`${gym.name} · ${formatDate(d.today)}`} actions={actions} />

      {empty && (
        <Card className="mb-6 border-accent/30 bg-accent/5">
          <EmptyState icon={UserPlus} title="Your gym is ready — add your first member"
            text={isOwner ? 'Start by creating your membership plans, then register members and record their payments.' : 'Register your first member to get started.'}
            action={<div className="flex gap-2">{isOwner && <Link to="/app/plans"><Button variant="secondary">Create plans</Button></Link>}<Link to="/app/members/new"><Button>Register member</Button></Link></div>} />
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total members" value={d.total_members} icon={Users} hint={`${d.active_members} not deactivated`} onClick={() => nav('/app/members')} />
        <StatCard label="Valid memberships" value={d.members_with_valid_membership} icon={UserCheck} tone="ok" hint="Active, expiring or in grace" onClick={() => nav('/app/members?status=active')} />
        <StatCard label="Expiring soon" value={d.expiring_soon} icon={CalendarClock} tone="warn" hint="Within the reminder window" onClick={() => nav('/app/members?status=expiring_soon')} />
        <StatCard label="Expired memberships" value={d.expired_memberships} icon={AlertTriangle} tone="bad" hint="Need renewal" onClick={() => nav('/app/members?status=expired')} />
        <StatCard label="Today’s attendance" value={d.today_attendance} icon={CalendarCheck} onClick={() => nav('/app/attendance')} />
        <StatCard label="New this month" value={d.new_registrations_month} icon={UserPlus} hint="Registrations" />
        <StatCard label="Pending payments" value={formatINR(d.pending_paise)} icon={Wallet} tone="warn" hint="Dues from active members" onClick={() => nav('/app/members?dues=1')} />
        {isOwner
          ? <StatCard label="Revenue this month" value={formatINR(d.monthly_revenue_paise)} icon={IndianRupee} hint="Payments minus refunds" onClick={() => nav('/app/reports')} />
          : <StatCard label="Active members" value={d.active_members} icon={TrendingUp} tone="info" />}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-2 sm:mt-6 sm:gap-5">
        {isOwner && (
          <Card>
            <CardHeader
              title="Revenue"
              subtitle="Net collected over the last 6 months"
            />

            <div className="h-56 px-2 pb-4 pt-5 sm:h-64 sm:px-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={rev}
                  margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                >
                  <CartesianGrid
                    stroke={GRID}
                    vertical={false}
                    strokeDasharray="3 5"
                  />

                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#929B9D', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickMargin={10}
                  />

                  <YAxis
                    tickFormatter={formatCompactINR}
                    tick={{ fill: '#929B9D', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickMargin={8}
                    width={56}
                  />

                  <Tooltip
                    {...tip}
                    formatter={(value) => [formatINR(value), 'Net revenue']}
                  />

                  <Bar
                    dataKey="rupees"
                    radius={[7, 7, 2, 2]}
                    maxBarSize={42}
                    background={{ fill: 'rgba(255,255,255,0.025)', radius: 7 }}
                  >
                    {rev.map((_, i) => (
                      <Cell
                        key={i}
                        fill={i === rev.length - 1 ? ACCENT : '#315B40'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}
        <Card className={isOwner ? '' : 'lg:col-span-2'}>
          <CardHeader
            title="Attendance"
            subtitle="Daily check-ins over the last 14 days"
          />

          <div className="h-56 px-2 pb-4 pt-5 sm:h-64 sm:px-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={att}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="attg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={ACCENT} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={ACCENT} stopOpacity={0.01} />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  stroke={GRID}
                  vertical={false}
                  strokeDasharray="3 5"
                />

                <XAxis
                  dataKey="label"
                  tick={{ fill: '#929B9D', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickMargin={10}
                  interval="preserveStartEnd"
                />

                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#929B9D', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickMargin={8}
                  width={32}
                />

                <Tooltip {...tip} formatter={(value) => [value, 'Check-ins']} />

                <Area
                  type="monotone"
                  dataKey="count"
                  stroke={ACCENT}
                  strokeWidth={2.5}
                  fill="url(#attg)"
                  activeDot={{
                    r: 5,
                    fill: ACCENT,
                    stroke: '#15191C',
                    strokeWidth: 2,
                  }}
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 sm:gap-5">
        <Card>
          <CardHeader
            title="Membership distribution"
            subtitle="Valid memberships by plan"
          />

          {plans.length === 0 ? (
            <EmptyState
              title="No active memberships yet"
              text="Assign a plan to a member to see the split."
            />
          ) : (
            <div className="space-y-5 p-5">
              {plans.map((p) => {
                const max = Math.max(...plans.map((x) => x.count))
                const percentage = max > 0 ? (p.count / max) * 100 : 0

                return (
                  <div key={p.plan}>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <span className="truncate text-sm font-medium text-ink">
                        {p.plan}
                      </span>

                      <span className="shrink-0 rounded-lg border border-line bg-raised px-2.5 py-1 text-xs font-semibold tabular-nums text-ink">
                        {p.count}
                      </span>
                    </div>

                    <div className="h-2.5 overflow-hidden rounded-full bg-raised">
                      <div
                        className="h-full rounded-full bg-accent shadow-[0_0_12px_rgb(var(--accent)/0.2)] transition-all duration-700"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Upcoming expiries"
            subtitle="Members who need renewal follow-up"
            actions={
              <Link
                to="/app/members?status=expiring_soon"
                className="text-xs font-semibold text-accent transition-colors hover:text-accent/80"
              >
                View all →
              </Link>
            }
          />

          {d.upcoming_expiries.length === 0 ? (
            <EmptyState
              title="Nothing expiring soon"
              text="Members who are close to expiry will show up here."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {d.upcoming_expiries.map((m) => (
                <li key={m.id}>
                  <Link
                    to={`/app/members/${m.id}`}
                    className="group flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-raised/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-accent">
                        {m.full_name}
                      </p>

                      <p className="mt-1 truncate text-xs text-muted">
                        {m.plan_name}
                        <span className="mx-1.5 text-line">·</span>
                        Ends {formatDate(m.membership_end)}
                      </p>
                    </div>

                    <Badge tone="warn" className="shrink-0">
                      {m.days_left === 0 ? 'Today' : `${m.days_left}d left`}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>


      <Card>
        <CardHeader
          title="Recent registrations"
          subtitle="Your newest gym members"
          actions={
            <Link
              to="/app/members"
              className="text-xs font-semibold text-accent transition-colors hover:text-accent/80"
            >
              All members →
            </Link>
          }
        />

        {d.recent_registrations.length === 0 ? (
          <EmptyState title="No members yet" />
        ) : (
          <ul className="divide-y divide-line/70">
            {d.recent_registrations.map((m) => (
              <li key={m.id}>
                <Link
                  to={`/app/members/${m.id}`}
                  className="group flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-raised/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-accent">
                      {m.full_name}
                    </p>

                    <p className="mt-1 text-xs text-muted">
                      {m.member_code}
                    </p>
                  </div>

                  <span className="shrink-0 rounded-lg border border-line bg-raised px-2.5 py-1.5 text-[11px] font-medium text-muted">
                    {formatDate(m.joined_on)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      </div>


    {isOwner && (
      <Card className="mt-6">
        <CardHeader
          title="Recent payments"
          subtitle="Latest payment activity"
          actions={
            <Link
              to="/app/payments"
              className="text-xs font-semibold text-accent transition-colors hover:text-accent/80"
            >
              All payments →
            </Link>
          }
        />

        {d.recent_payments.length === 0 ? (
          <EmptyState
            title="No payments recorded yet"
            text="Payments you record will appear here."
          />
        ) : (
          <ul className="divide-y divide-line/70">
            {d.recent_payments.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-raised/40"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">
                    {p.full_name}
                    <span className="ml-1.5 font-normal text-muted">
                      · {p.member_code}
                    </span>
                  </p>

                  <p className="mt-1 truncate text-xs text-muted">
                    {p.receipt_number}
                    <span className="mx-1.5 text-line">·</span>
                    {formatDateTime(p.occurred_at)}
                  </p>
                </div>

                <span
                  className={
                    p.kind === 'payment'
                      ? 'shrink-0 rounded-lg border border-ok/20 bg-ok/10 px-3 py-1.5 text-sm font-bold tabular-nums text-ok'
                      : 'shrink-0 rounded-lg border border-bad/20 bg-bad/10 px-3 py-1.5 text-sm font-bold tabular-nums text-bad'
                  }
                >
                  {p.kind === 'payment' ? '+' : '−'}
                  {formatINR(p.amount_paise)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    )}

    </>
  )
}
