import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { hexToRgbChannels } from '../lib/format'

const AuthCtx = createContext(null)
export const useAuth = () => useContext(AuthCtx)

/**
 * Knows who is logged in and which gym/role they have.
 * The role is READ from the database (gym_users); it is never trusted from the browser.
 * Hiding buttons is only for convenience - the database refuses forbidden actions anyway.
 */
export function AuthProvider({ children }) {
  const qc = useQueryClient()
  const [session, setSession] = useState(undefined)   // undefined = still checking
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
  console.log(
    'GymOS current auth user ID:',
    data.session?.user?.id ?? 'No active session'
  )
  setSession(data.session ?? null)
})
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s ?? null)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') qc.clear()
    })
    return () => sub.subscription.unsubscribe()
  }, [qc])

  const uid = session?.user?.id
  const me = useQuery({
    queryKey: ['me', uid],
    enabled: !!uid,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: gu, error } = await supabase.from('gym_users')
        .select('role, active, gym:gyms(id, name, slug, timezone, status)').eq('user_id', uid).maybeSingle()
      if (error) throw error
      if (!gu || !gu.active || !gu.gym || gu.gym.status !== 'active') return { linked: false }
      const [{ data: settings, error: e2 }, { data: profile }] = await Promise.all([
        supabase.from('gym_settings').select('*').eq('gym_id', gu.gym.id).single(),
        supabase.from('profiles').select('full_name, email').eq('id', uid).maybeSingle(),
      ])
      if (e2) throw e2
      return { linked: true, role: gu.role, gym: gu.gym, settings, profile }
    },
  })

  const refreshMe = useCallback(() => qc.invalidateQueries({ queryKey: ['me'] }), [qc])
  const signOut = useCallback(async () => { await supabase.auth.signOut(); qc.clear() }, [qc])

  const value = useMemo(() => ({
    session, user: session?.user ?? null, loading: session === undefined || (!!uid && me.isLoading),
    meError: me.error, linked: !!me.data?.linked, role: me.data?.role ?? null, isOwner: me.data?.role === 'owner',
    gym: me.data?.gym ?? null, settings: me.data?.settings ?? null, profile: me.data?.profile ?? null,
    timezone: me.data?.gym?.timezone || 'Asia/Kolkata', recovery, clearRecovery: () => setRecovery(false), refreshMe, signOut,
  }), [session, uid, me.isLoading, me.data, me.error, recovery, refreshMe, signOut])

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

/** Apply a gym's accent colour to the whole page (public site + admin). */
export function applyAccent(hex) {
  document.documentElement.style.setProperty('--accent', hexToRgbChannels(hex))
}
