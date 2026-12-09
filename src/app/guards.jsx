import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { ShieldAlert, LogOut } from 'lucide-react'
import { useAuth } from './AuthProvider'
import { Button, EmptyState, PageLoader, ErrorState } from '../components/ui'

export function RequireAuth() {
  const { session, loading, linked, meError, signOut, refreshMe } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="flex min-h-screen items-center justify-center"><PageLoader label="Loading your gym…" /></div>
  if (!session) return <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace />
  if (meError) return <div className="flex min-h-screen items-center justify-center"><ErrorState error={meError} onRetry={refreshMe} title="Could not load your account" /></div>
  if (!linked) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="card max-w-md">
          <EmptyState icon={ShieldAlert} title="No active gym on this account"
            text="Your login is not linked to an active gym, or your access was turned off. Ask the gym owner to check your account."
            action={<Button variant="secondary" onClick={signOut}><LogOut className="h-4 w-4" />Sign out</Button>} />
        </div>
      </div>
    )
  }
  return <Outlet />
}

export function RequireOwner() {
  const { isOwner } = useAuth()
  if (isOwner) return <Outlet />
  return (
    <div className="card mx-auto mt-10 max-w-md">
      <EmptyState icon={ShieldAlert} title="Owner access only" text="This page is available to the gym owner. Ask the owner if you need something from here." />
    </div>
  )
}
