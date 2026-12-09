import { lazy, Suspense } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { Dumbbell } from 'lucide-react'
import { DEFAULT_GYM_SLUG, isConfigured } from './lib/supabase'
import { AuthProvider } from './app/AuthProvider'
import { RequireAuth, RequireOwner } from './app/guards'
import AppShell from './components/AppShell'
import { PageLoader, Button } from './components/ui'
import { ForgotPassword, Login, SetPassword } from './features/auth/AuthPages'

// Pages are loaded on demand so the first screen is fast (especially on phones)
const PublicSite = lazy(() => import('./features/public/PublicSite'))
const PolicyPage = lazy(() => import('./features/public/PolicyPage'))
const Dashboard = lazy(() => import('./features/dashboard/Dashboard'))
const MembersList = lazy(() => import('./features/members/MembersList'))
const MemberForm = lazy(() => import('./features/members/MemberForm'))
const MemberProfile = lazy(() => import('./features/members/MemberProfile'))
const Plans = lazy(() => import('./features/plans/Plans'))
const Payments = lazy(() => import('./features/payments/Payments'))
const Attendance = lazy(() => import('./features/attendance/Attendance'))
const Enquiries = lazy(() => import('./features/enquiries/Enquiries'))
const Reports = lazy(() => import('./features/reports/Reports'))
const Settings = lazy(() => import('./features/settings/Settings'))
const AuditLog = lazy(() => import('./features/audit/AuditLog'))
const Help = lazy(() => import('./features/help/Help'))

function SetupNeeded() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="card max-w-xl p-8">
        <h1 className="text-2xl font-bold">Almost there — connect Supabase</h1>
        <p className="mt-2 text-sm text-muted">GymOS needs your Supabase project details. This takes about 5 minutes:</p>
        <ol className="mt-5 list-decimal space-y-2 pl-5 text-sm text-ink/90">
          <li>Copy <code className="rounded bg-raised px-1.5 py-0.5">.env.example</code> to <code className="rounded bg-raised px-1.5 py-0.5">.env.local</code>.</li>
          <li>Paste your Supabase <b>Project URL</b> and <b>anon public key</b> (Supabase → Project Settings → API).</li>
          <li>Run the 5 SQL files from <code className="rounded bg-raised px-1.5 py-0.5">supabase/migrations</code> in order (SQL Editor), if you have not already.</li>
          <li>Restart <code className="rounded bg-raised px-1.5 py-0.5">npm run dev</code>.</li>
        </ol>
        <p className="mt-5 text-sm text-muted">Full instructions are in the README.</p>
      </div>
    </div>
  )
}

function Home() {
  if (DEFAULT_GYM_SLUG) return <Navigate to={`/g/${DEFAULT_GYM_SLUG}`} replace />
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
      <span className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-[#06110a]"><Dumbbell className="h-7 w-7" /></span>
      <h1 className="text-4xl font-bold tracking-tight">GymOS</h1>
      <p className="mt-3 max-w-md text-muted">Gym management for owners and staff. Visit your gym’s website at <code className="rounded bg-raised px-1.5 py-0.5 text-ink">/g/your-gym</code>.</p>
      <Link to="/login" className="mt-8"><Button size="lg">Staff sign in</Button></Link>
    </div>
  )
}

function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <p className="font-display text-6xl font-bold text-accent">404</p>
      <p className="mt-3 text-muted">We could not find that page.</p>
      <Link to="/" className="mt-6"><Button variant="secondary">Go home</Button></Link>
    </div>
  )
}

export default function App() {
  if (!isConfigured) return <SetupNeeded />
  return (
    <AuthProvider>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/g/:slug" element={<PublicSite />} />
          <Route path="/g/:slug/privacy" element={<PolicyPage kind="privacy" />} />
          <Route path="/g/:slug/terms" element={<PolicyPage kind="terms" />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<SetPassword />} />
          <Route path="/accept-invite" element={<SetPassword invite />} />

          <Route path="/app" element={<RequireAuth />}>
            <Route element={<AppShell />}>
              <Route index element={<Dashboard />} />
              <Route path="members" element={<MembersList />} />
              <Route path="members/new" element={<MemberForm />} />
              <Route path="members/:id" element={<MemberProfile />} />
              <Route path="members/:id/edit" element={<MemberForm />} />
              <Route path="attendance" element={<Attendance />} />
              <Route path="payments" element={<Payments />} />
              <Route path="enquiries" element={<Enquiries />} />
              <Route path="help" element={<Help />} />
              <Route element={<RequireOwner />}>
                <Route path="plans" element={<Plans />} />
                <Route path="reports" element={<Reports />} />
                <Route path="audit" element={<AuditLog />} />
                <Route path="settings" element={<Settings />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </AuthProvider>
  )
}
