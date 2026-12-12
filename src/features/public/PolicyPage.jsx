import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { usePublicSite } from './PublicSite'
import { applyAccent } from '../../app/AuthProvider'
import { PageLoader } from '../../components/ui'
import { getPrivacyContact } from '../../lib/format'

export default function PolicyPage({ kind }) {
  const { slug } = useParams()
  const q = usePublicSite(slug)
  useEffect(() => { if (q.data) { applyAccent(q.data.settings.primary_color); return () => applyAccent('#39ff6e') } }, [q.data])
  if (q.isLoading) return <PageLoader />
  if (!q.data) return <div className="p-10 text-center text-muted">Not found.</div>
  const { gym, policies, settings } = q.data
  const privacyContact = getPrivacyContact(settings)
  const title = kind === 'privacy' ? 'Privacy policy' : 'Terms of service'
  const text = kind === 'privacy' ? policies.privacy : policies.terms
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link to={`/g/${slug}`} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />Back to {gym.name}</Link>
      <h1 className="mt-6 text-3xl font-bold">{title}</h1>
      <p className="mt-1 text-sm text-muted">{gym.name} · version {policies.version}</p>
      <div className="mt-8 whitespace-pre-line rounded-2xl border border-line bg-surface p-6 text-sm leading-relaxed text-ink/90">{text || 'This document has not been published yet.'}</div>
      {privacyContact && <p className="mt-6 text-sm text-muted">Questions or requests about your data: {privacyContact}</p>}
    </div>
  )
}
