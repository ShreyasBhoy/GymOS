import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowDown, ArrowUp, EyeOff, ExternalLink, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { contentSchema } from '../../lib/schemas'
import { publicUrl, uploadPublicImage } from '../../lib/storage'
import { friendlyError } from '../../lib/errors'
import { Alert, Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, PageLoader, Textarea, useToast } from '../../components/ui'

const SECTIONS = {
  hero: { label: 'Home banner', single: true, titleLabel: 'Headline', bodyLabel: 'Sub-headline', image: true, hint: 'The first thing visitors see.' },
  about: { label: 'About us', single: true, titleLabel: 'Heading', bodyLabel: 'Your story', image: true },
  facilities: { label: 'Facilities', titleLabel: 'Facility name', bodyLabel: 'Description', image: true },
  trainers: { label: 'Trainers', titleLabel: 'Trainer name', bodyLabel: 'Speciality / bio', image: true },
  testimonials: { label: 'Testimonials', titleLabel: 'Member name', bodyLabel: 'What they said', image: false },
  gallery: { label: 'Photo gallery', titleLabel: 'Caption', bodyLabel: null, image: true },
}

function ItemModal({ open, onClose, section, item, count }) {
  const { gym } = useAuth(); const toast = useToast(); const qc = useQueryClient(); const meta = SECTIONS[section] || {}
  const [error, setError] = useState(''); const [image, setImage] = useState(null); const [busy, setBusy] = useState(false); const fileRef = useRef(null)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(contentSchema) })
  useEffect(() => { if (open) { setError(''); setImage(item?.image_path || null); reset({ section, title: item?.title || '', body: item?.body || '', is_visible: item?.is_visible ?? true }) } }, [open, item, section, reset])
  const upload = async (file) => { if (!file) return; setBusy(true); try { setImage(await uploadPublicImage(gym.id, section, file)) } catch (e) { setError(friendlyError(e)) } finally { setBusy(false) } }
  const submit = async (v) => {
    setError('')
    if (section === 'gallery' && !image) return setError('Please add a photo.')
    if (section !== 'gallery' && !v.title && !v.body) return setError('Please enter some text.')
    const row = { section, title: v.title || null, body: v.body || null, image_path: image, is_visible: v.is_visible }
    const { error } = item ? await supabase.from('website_content').update(row).eq('id', item.id) : await supabase.from('website_content').insert({ ...row, sort_order: count })
    if (error) return setError(friendlyError(error))
    toast.success('Saved'); qc.invalidateQueries({ queryKey: ['website-content'] }); qc.invalidateQueries({ queryKey: ['public-site'] }); onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={`${item ? 'Edit' : 'Add'} · ${meta.label}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={handleSubmit(submit)} loading={isSubmitting}>Save</Button></>}>
      <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
        {error && <Alert tone="bad">{error}</Alert>}
        <Field label={meta.titleLabel} error={errors.title?.message}>{(p) => <Input {...p} {...register('title')} />}</Field>
        {meta.bodyLabel && <Field label={meta.bodyLabel} error={errors.body?.message}>{(p) => <Textarea {...p} rows={4} {...register('body')} />}</Field>}
        {meta.image && (
          <div className="flex items-center gap-4">
            {image ? <img src={publicUrl(image)} alt="" className="h-20 w-28 rounded-lg border border-line object-cover" /> : <span className="flex h-20 w-28 items-center justify-center rounded-lg border border-dashed border-line bg-raised text-muted"><ImagePlus className="h-6 w-6" /></span>}
            <div><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
              <Button type="button" variant="secondary" size="sm" loading={busy} onClick={() => fileRef.current?.click()}>{image ? 'Change photo' : 'Add photo'}</Button>
              {image && section !== 'gallery' && <Button type="button" variant="ghost" size="sm" onClick={() => setImage(null)}>Remove</Button>}</div>
          </div>
        )}
        <Checkbox label="Visible on the website" {...register('is_visible')} />
      </form>
    </Modal>
  )
}

export default function WebsiteEditor() {
  const { gym } = useAuth(); const toast = useToast(); const qc = useQueryClient()
  const [modal, setModal] = useState(null); const [del, setDel] = useState(null)
  const q = useQuery({ queryKey: ['website-content'], queryFn: async () => { const { data, error } = await supabase.from('website_content').select('*').order('sort_order').order('created_at'); if (error) throw error; return data } })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['website-content'] }); qc.invalidateQueries({ queryKey: ['public-site'] }) }
  const move = async (items, i, dir) => {
    const a = items[i], b = items[i + dir]; if (!a || !b) return
    const r = await Promise.all([supabase.from('website_content').update({ sort_order: b.sort_order === a.sort_order ? i + dir : b.sort_order }).eq('id', a.id), supabase.from('website_content').update({ sort_order: a.sort_order === b.sort_order ? i : a.sort_order }).eq('id', b.id)])
    const err = r.find((x) => x.error)?.error; if (err) return toast.error(friendlyError(err)); refresh()
  }
  const remove = async () => { const { error } = await supabase.from('website_content').delete().eq('id', del.id); if (error) return toast.error(friendlyError(error)); toast.success('Removed'); setDel(null); refresh() }
  if (q.isLoading) return <PageLoader />
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />

  return (
    <div className="max-w-4xl space-y-5">
      <Alert>Membership plans and prices on your website come from <b>Plans</b>. Contact details and colours come from <b>Gym profile</b>. <a className="inline-flex items-center gap-1 text-accent underline" href={`/g/${gym.slug}`} target="_blank" rel="noreferrer">Open your website<ExternalLink className="h-3 w-3" /></a></Alert>
      {Object.entries(SECTIONS).map(([key, meta]) => {
        const items = q.data.filter((c) => c.section === key)
        const canAdd = !meta.single || items.length === 0
        return (
          <Card key={key}>
            <CardHeader title={meta.label} subtitle={meta.hint} actions={canAdd && <Button size="sm" variant="secondary" onClick={() => setModal({ section: key, item: null, count: items.length })}><Plus className="h-4 w-4" />Add</Button>} />
            {items.length === 0 ? <EmptyState title="Nothing here yet" text={key === 'hero' || key === 'about' ? 'A starter text was created when your gym was set up.' : 'This section stays hidden on your website until you add something.'} /> : (
              <ul className="divide-y divide-line">
                {items.map((it, i) => (
                  <li key={it.id} className="flex items-center gap-3 px-5 py-3">
                    {it.image_path ? <img src={publicUrl(it.image_path)} alt="" className="h-12 w-16 shrink-0 rounded-md border border-line object-cover" /> : null}
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{it.title || (it.body || '').slice(0, 60) || 'Untitled'}</p>{it.body && it.title && <p className="truncate text-xs text-muted">{it.body}</p>}</div>
                    {!it.is_visible && <Badge><EyeOff className="h-3 w-3" />Hidden</Badge>}
                    {!meta.single && <div className="flex"><Button size="sm" variant="ghost" disabled={i === 0} onClick={() => move(items, i, -1)} aria-label="Move up"><ArrowUp className="h-4 w-4" /></Button><Button size="sm" variant="ghost" disabled={i === items.length - 1} onClick={() => move(items, i, 1)} aria-label="Move down"><ArrowDown className="h-4 w-4" /></Button></div>}
                    <Button size="sm" variant="ghost" onClick={() => setModal({ section: key, item: it, count: items.length })} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => setDel(it)} aria-label="Delete"><Trash2 className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )
      })}
      {modal && <ItemModal open onClose={() => setModal(null)} section={modal.section} item={modal.item} count={modal.count} />}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={remove} danger title="Remove this item?" confirmLabel="Remove">It will disappear from your website.</ConfirmDialog>
    </div>
  )
}
