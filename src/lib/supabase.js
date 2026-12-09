import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY

/** True when .env.local has been filled in. The app shows a setup screen otherwise. */
export const isConfigured = Boolean(url && anon && !url.includes('YOUR-PROJECT'))

// Only the public "anon" key is ever used in the browser. Real protection is Row Level Security.
export const supabase = isConfigured
  ? createClient(url, anon, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null

export const DEFAULT_GYM_SLUG = (import.meta.env.VITE_DEFAULT_GYM_SLUG || '').trim().toLowerCase()
