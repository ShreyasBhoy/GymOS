import { useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import { useAuth } from '../app/AuthProvider'
import { downloadReceiptPdf } from './receiptPdf'
import { useToast } from '../components/ui'
import { friendlyError } from './errors'

/** After any money / membership / attendance change, refresh everything that shows it. */
export function useRefreshData() {
  const qc = useQueryClient()
  return () => ['member', 'members', 'memberships', 'payments', 'attendance', 'dashboard', 'enquiries', 'reports', 'audit']
    .forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
}

/** Returns a function that downloads the PDF receipt for a saved ledger row. */
export function useReceiptDownloader() {
  const { gym, settings, timezone } = useAuth()
  const toast = useToast()
  return async (paymentId) => {
    try {
      const { data: p, error } = await supabase.from('payments_v').select('*').eq('id', paymentId).single()
      if (error) throw error
      const { data: m } = await supabase.from('members').select('phone').eq('id', p.member_id).maybeSingle()
      await downloadReceiptPdf({ payment: p, gym, settings, timezone, memberPhone: m?.phone })
    } catch (e) { toast.error(friendlyError(e)) }
  }
}
