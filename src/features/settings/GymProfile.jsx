import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ImagePlus } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { gymProfileSchema } from '../../lib/schemas'
import { cleanMapUrl } from '../../lib/format'
import { publicUrl, uploadPublicImage } from '../../lib/storage'
import { friendlyError } from '../../lib/errors'
import { Alert, Button, Card, Field, Input, Textarea, useToast } from '../../components/ui'

export default function GymProfile() {
  const { gym, settings, refreshMe } = useAuth(); const toast = useToast(); const qc = useQueryClient()
  const [error, setError] = useState(''); const [logo, setLogo] = useState(settings.logo_path); const [busy, setBusy] = useState(false); const fileRef = useRef(null)
  const { register, handleSubmit, reset, watch, formState: { errors, isSubmitting, isDirty } } = useForm({ resolver: zodResolver(gymProfileSchema) })
  useEffect(() => reset({
    name: gym.name, tagline: settings.tagline || '', address: settings.address || '', city: settings.city || '', phone: settings.phone || '', email: settings.email || '',
    whatsapp_number: settings.whatsapp_number || '', upi_id: settings.upi_id || '', support_contact: settings.support_contact || '', privacy_contact: settings.privacy_contact || '', map_embed_url: settings.map_embed_url || '', primary_color: settings.primary_color,
  }), [gym, settings, reset])

  const mapRaw = watch('map_embed_url'); const color = watch('primary_color')
  const onSave = async (v) => {
    setError('')
    if (v.map_embed_url && !cleanMapUrl(v.map_embed_url)) return setError('The map link must be a Google Maps embed. In Google Maps choose Share → Embed a map → copy the HTML.')
    const { name, ...rest } = v
    const patch = { ...Object.fromEntries(Object.entries(rest).map(([k, x]) => [k, x === '' ? null : x])), primary_color: v.primary_color, map_embed_url: v.map_embed_url ? cleanMapUrl(v.map_embed_url) : null }
    const r1 = await supabase.from('gyms').update({ name }).eq('id', gym.id)
    const r2 = await supabase.from('gym_settings').update(patch).eq('gym_id', gym.id)
    const err = r1.error || r2.error
    if (err) return setError(friendlyError(err))
    toast.success('Gym profile saved'); refreshMe(); qc.invalidateQueries({ queryKey: ['public-site'] })
  }
  const onLogo = async (file) => {
    if (!file) return
    setBusy(true)
    try {
      const path = await uploadPublicImage(gym.id, 'logo', file)
      const { error } = await supabase.from('gym_settings').update({ logo_path: path }).eq('gym_id', gym.id)
      if (error) throw error
      setLogo(path); toast.success('Logo updated'); refreshMe(); qc.invalidateQueries({ queryKey: ['public-site'] })
    } catch (e) { toast.error(friendlyError(e)) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={handleSubmit(onSave)} noValidate className="max-w-3xl space-y-6">
      {error && <Alert tone="bad">{error}</Alert>}
      <Card className="p-5 sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Branding</h2>
        <div className="mb-5 flex items-center gap-4">
          {logo ? <img src={publicUrl(logo)} alt="Logo" className="h-16 w-16 rounded-xl border border-line object-cover" /> : <span className="flex h-16 w-16 items-center justify-center rounded-xl border border-dashed border-line bg-raised text-muted"><ImagePlus className="h-6 w-6" /></span>}
          <div><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => onLogo(e.target.files?.[0])} />
            <Button type="button" variant="secondary" size="sm" loading={busy} onClick={() => fileRef.current?.click()}>{logo ? 'Change logo' : 'Upload logo'}</Button>
            <p className="mt-1.5 text-xs text-muted">Square images look best. Saved immediately.</p></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Gym name" required error={errors.name?.message}>{(p) => <Input {...p} {...register('name')} />}</Field>
          <Field label="Tagline" error={errors.tagline?.message}>{(p) => <Input {...p} placeholder="Strength. Community. Results." {...register('tagline')} />}</Field>
          <Field label="Website accent colour" error={errors.primary_color?.message} hint="Used for buttons and highlights on your public website.">
            {(p) => <div className="flex gap-2"><input type="color" value={/^#[0-9a-fA-F]{6}$/.test(color || '') ? color : '#39ff6e'} onChange={(e) => reset({ ...watch(), primary_color: e.target.value }, { keepDirty: true })} className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-raised p-1" aria-label="Pick colour" /><Input {...p} {...register('primary_color')} /></div>}
          </Field>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Contact details (shown on your website)</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Address" error={errors.address?.message} className="sm:col-span-2">{(p) => <Textarea {...p} rows={2} {...register('address')} />}</Field>
          <Field label="City" error={errors.city?.message}>{(p) => <Input {...p} {...register('city')} />}</Field>
          <Field label="Phone" error={errors.phone?.message}>{(p) => <Input {...p} type="tel" {...register('phone')} />}</Field>
          <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" {...register('email')} />}</Field>
          <Field
            label="Privacy contact"
            error={errors.privacy_contact?.message}
            hint="Public contact for privacy questions and personal data requests. Leave blank to use your gym email."
          >
            {(p) => <Input {...p} placeholder="privacy@example.com" {...register('privacy_contact')} />}
          </Field>
          <Field label="WhatsApp number" error={errors.whatsapp_number?.message} hint="With country code if not India, e.g. +4477…">{(p) => <Input {...p} type="tel" {...register('whatsapp_number')} />}</Field>
          <Field label="Google Maps embed" error={errors.map_embed_url?.message} className="sm:col-span-2" hint="Google Maps → Share → Embed a map → copy the HTML and paste it here.">{(p) => <Textarea {...p} rows={2} {...register('map_embed_url')} />}</Field>
          {mapRaw && cleanMapUrl(mapRaw) && <iframe title="Map preview" src={cleanMapUrl(mapRaw)} className="h-48 w-full rounded-xl border border-line sm:col-span-2" loading="lazy" />}
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="mb-4 text-sm font-semibold">Internal</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Gym UPI ID" error={errors.upi_id?.message} hint="For your own reference when recording UPI payments.">{(p) => <Input {...p} placeholder="gym@okhdfc" {...register('upi_id')} />}</Field>
          <Field label="Support contact for your team" error={errors.support_contact?.message} hint="Shown on the Help page.">{(p) => <Input {...p} {...register('support_contact')} />}</Field>
        </div>
      </Card>
      <div className="flex justify-end"><Button type="submit" loading={isSubmitting} disabled={!isDirty}>Save changes</Button></div>
    </form>
  )
}
