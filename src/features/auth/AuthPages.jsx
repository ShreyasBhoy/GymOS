import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Dumbbell } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { loginSchema, passwordSchema } from '../../lib/schemas'
import { friendlyError } from '../../lib/errors'
import { useAuth, applyAccent } from '../../app/AuthProvider'
import { Alert, Button, Field, Input, PageLoader } from '../../components/ui'

function AuthLayout({ title, subtitle, children, footer }) {
  useEffect(() => { applyAccent('#39ff6e'); document.title = 'Sign in · GymOS' }, [])
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-[#06110a]"><Dumbbell className="h-5 w-5" /></span>
          <span className="font-display text-2xl font-bold tracking-tight">GymOS</span>
        </div>
        <div className="card p-6 sm:p-7">
          <h1 className="text-xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <p className="mt-5 text-center text-sm text-muted">{footer}</p>}
      </div>
    </div>
  )
}

/** 6-digit authenticator code step (only when the account has two-factor turned on) */
function MfaStep({ onDone }) {
  const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const verify = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const { data: f, error: e1 } = await supabase.auth.mfa.listFactors(); if (e1) throw e1
      const factor = f.totp?.[0]; if (!factor) throw new Error('No authenticator is set up.')
      const { data: ch, error: e2 } = await supabase.auth.mfa.challenge({ factorId: factor.id }); if (e2) throw e2
      const { error: e3 } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: ch.id, code: code.trim() }); if (e3) throw e3
      onDone()
    } catch (e) { setErr(e.message?.includes('Invalid') ? 'That code is not correct. Try the newest code.' : friendlyError(e)) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={verify} className="space-y-4" noValidate>
      <Alert>Enter the 6-digit code from your authenticator app.</Alert>
      <Field label="Authentication code" error={err}>{(p) => <Input {...p} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />}</Field>
      <Button type="submit" className="w-full" loading={busy} disabled={code.length !== 6}>Verify</Button>
    </form>
  )
}

export function Login() {
  const { session, loading } = useAuth()
  const nav = useNavigate(); const loc = useLocation()
  const [error, setError] = useState(''); const [mfa, setMfa] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(loginSchema) })
  const dest = loc.state?.from || '/app'

  const onSubmit = async (v) => {
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: v.email, password: v.password })
    if (error) return setError(friendlyError(error))
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2') return setMfa(true)
    nav(dest, { replace: true })
  }

  if (loading) return <PageLoader />
  if (session && !mfa) return <Navigate to={dest} replace />
  return (
    <AuthLayout title={mfa ? 'Two-step verification' : 'Welcome back'} subtitle={mfa ? undefined : 'Sign in to manage your gym.'}
      footer={<Link to="/" className="hover:text-ink">← Back to home</Link>}>
      {mfa ? <MfaStep onDone={() => nav(dest, { replace: true })} /> : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error && <Alert tone="bad">{error}</Alert>}
          <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" placeholder="you@gym.com" {...register('email')} />}</Field>
          <Field label="Password" error={errors.password?.message}>{(p) => <Input {...p} type="password" autoComplete="current-password" {...register('password')} />}</Field>
          <Button type="submit" className="w-full" loading={isSubmitting}>Sign in</Button>
          <p className="text-center text-sm"><Link to="/forgot-password" className="text-muted hover:text-accent">Forgot your password?</Link></p>
        </form>
      )}
    </AuthLayout>
  )
}

export function ForgotPassword() {
  const [sent, setSent] = useState(false); const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(loginSchema.pick({ email: true })) })
  const onSubmit = async ({ email }) => {
    setError('')
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
    if (error) return setError(friendlyError(error))
    setSent(true)
  }
  return (
    <AuthLayout title="Reset your password" subtitle="We will email you a link to choose a new password." footer={<Link to="/login" className="hover:text-ink">← Back to sign in</Link>}>
      {sent ? <Alert tone="ok" title="Check your email">If an account exists for that address, a reset link is on its way.</Alert> : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error && <Alert tone="bad">{error}</Alert>}
          <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}</Field>
          <Button type="submit" className="w-full" loading={isSubmitting}>Send reset link</Button>
        </form>
      )}
    </AuthLayout>
  )
}

/** Used for both "accept invite" and "reset password": the emailed link signs the user in, then they choose a password. */
export function SetPassword({ invite }) {
  const { session, loading, clearRecovery } = useAuth()
  const nav = useNavigate(); const [error, setError] = useState(''); const [waited, setWaited] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(passwordSchema) })
  useEffect(() => { const t = setTimeout(() => setWaited(true), 2500); return () => clearTimeout(t) }, [])
  const onSubmit = async ({ password }) => {
    setError('')
    const { error } = await supabase.auth.updateUser({ password })
    if (error) return setError(friendlyError(error))
    clearRecovery(); nav('/app', { replace: true })
  }
  if (loading || (!session && !waited)) return <PageLoader label="Checking your link…" />
  return (
    <AuthLayout title={invite ? 'Welcome to the team' : 'Choose a new password'} subtitle={invite ? 'Set a password to activate your account.' : undefined}>
      {!session ? <Alert tone="bad" title="This link has expired or was already used">Ask the gym owner for a new invitation, or use “Forgot your password?” on the sign-in page.</Alert> : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error && <Alert tone="bad">{error}</Alert>}
          <Field label="New password" hint="At least 8 characters, with a letter and a number." error={errors.password?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...register('password')} />}</Field>
          <Field label="Confirm password" error={errors.confirm?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...register('confirm')} />}</Field>
          <Button type="submit" className="w-full" loading={isSubmitting}>Save password</Button>
        </form>
      )}
    </AuthLayout>
  )
}
