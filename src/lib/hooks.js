import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { signedMemberPhotoUrls } from './storage'

/** Signed (temporary) links for private member photos. Returns { [path]: url } */
export function useMemberPhotos(paths) {
  const key = [...new Set((paths || []).filter(Boolean))].sort()
  return useQuery({ queryKey: ['member-photos', key], enabled: key.length > 0, staleTime: 50 * 60_000, queryFn: () => signedMemberPhotoUrls(key) }).data || {}
}

export function usePlans({ activeOnly = false } = {}) {
  return useQuery({
    queryKey: ['plans', activeOnly],
    queryFn: async () => {
      let q = supabase.from('membership_plans').select('*').order('sort_order').order('price_paise')
      if (activeOnly) q = q.eq('is_active', true)
      const { data, error } = await q
      if (error) throw error
      return data
    },
  })
}

export function useMember(id) {
  return useQuery({
    queryKey: ['member', id], enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from('member_list_v').select('*').eq('id', id).maybeSingle()
      if (error) throw error
      return data
    },
  })
}

/** Remove characters that would break PostgREST filter syntax. */
export const cleanSearch = (s) => String(s || '').replace(/[,()*%\\]/g, ' ').trim()

export const STATUS_FILTERS = [
  { value: '', label: 'All members' }, { value: 'active', label: 'Active' }, { value: 'expiring_soon', label: 'Expiring soon' },
  { value: 'grace', label: 'In grace period' }, { value: 'expired', label: 'Expired' }, { value: 'upcoming', label: 'Starts soon' },
  { value: 'none', label: 'No membership' }, { value: 'inactive', label: 'Deactivated' },
]
