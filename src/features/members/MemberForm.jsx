import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Camera, ExternalLink, UserRound } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { memberCreateSchema, memberSchema } from '../../lib/schemas'
import { friendlyError } from '../../lib/errors'
import { todayInTz } from '../../lib/dates'
import { normalizePhone } from '../../lib/format'
import { uploadMemberPhoto } from '../../lib/storage'
import { useMember, useMemberPhotos } from '../../lib/hooks'
import { useRefreshData } from '../../lib/receipt'
import { Alert, Avatar, Button, Card, Checkbox, ErrorState, Field, Input, PageHeader, PageLoader, Textarea, useDebounced, useToast } from '../../components/ui'

export default function MemberForm() {
  const { id } = useParams(); const editing = !!id
  const [params] = useSearchParams()
  const nav = useNavigate(); const toast = useToast(); const refresh = useRefreshData()
  const { gym, settings, timezone } = useAuth()
  const existing = useMember(id)
  const enquiryId = params.get('enquiry')
  const enquiry = useQuery({ queryKey: ['enquiry', enquiryId], enabled: !!enquiryId && !editing,
    queryFn: async () => { const { data, error } = await supabase.from('enquiries').select('*').eq('id', enquiryId).maybeSingle(); if (error) throw error; return data } })
  const photos = useMemberPhotos(existing.data ? [existing.data.photo_path] : [])
  const [file, setFile] = useState(null); const [preview, setPreview] = useState(null)
  const [error, setError] = useState(''); const fileRef = useRef(null)

  const { register, handleSubmit, reset, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(editing ? memberSchema : memberCreateSchema),
    defaultValues: { full_name: '', phone: '', email: '', address: '', emergency_contact_name: '', emergency_contact_phone: '', joined_on: todayInTz(timezone), consent: false },
  })

  useEffect(() => {
    if (editing && existing.data) {
      const m = existing.data
      reset({ full_name: m.full_name, phone: m.phone, email: m.email || '', address: m.address || '', emergency_contact_name: m.emergency_contact_name || '', emergency_contact_phone: m.emergency_contact_phone || '', joined_on: m.joined_on, consent: true })
    }
  }, [editing, existing.data, reset])
  useEffect(() => {
    if (enquiry.data) reset((v) => ({ ...v, full_name: enquiry.data.name, phone: enquiry.data.phone, email: enquiry.data.email || '' }))
  }, [enquiry.data, reset])
  useEffect(() => { if (!file) return setPreview(null); const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u) }, [file])

  // gentle duplicate warning (not a block: families can share a phone)
  const phone = useDebounced(normalizePhone(watch('phone')), 400)
  const dup = useQuery({
    queryKey: ['dup-phone', phone, id], enabled: /^\+?[0-9]{7,15}$/.test(phone),
    queryFn: async () => { let q = supabase.from('members').select('id, full_name, member_code').eq('phone', phone).limit(3); if (id) q = q.neq('id', id); const { data } = await q; return data || [] },
  })

  const onSubmit = async (v) => {
    setError('')
    try {
      const fields = {
        full_name: v.full_name, phone: v.phone, email: v.email || null, address: v.address || null,
        emergency_contact_name: v.emergency_contact_name || null, emergency_contact_phone: v.emergency_contact_phone || null, joined_on: v.joined_on,
      }
      let member
      if (editing) {
        const { data, error } = await supabase.from('members').update(fields).eq('id', id).select().single()
        if (error) throw error; member = data
      } else {
        const { data, error } = await supabase.from('members').insert({ ...fields, consent_at: new Date().toISOString(), consent_version: settings.policy_version }).select().single()
        if (error) throw error; member = data
      }
      if (file) {
        try {
          const path = await uploadMemberPhoto(gym.id, member.id, file)
          const { error } = await supabase.from('members').update({ photo_path: path }).eq('id', member.id)
          if (error) throw error
        } catch (e) { toast.error(`Member saved, but the photo could not be uploaded: ${friendlyError(e)}`) }
      }
      if (enquiry.data) await supabase.from('enquiries').update({ status: 'converted', converted_member_id: member.id }).eq('id', enquiry.data.id)
      refresh(); toast.success(editing ? 'Member updated' : `${member.full_name} registered as ${member.member_code}`)
      nav(`/app/members/${member.id}${editing ? '' : '?assign=1'}`, { replace: true })
    } catch (e) { setError(friendlyError(e)) }
  }

  if (editing && existing.isLoading) return <PageLoader />
  if (editing && (existing.isError || !existing.data)) return <ErrorState error={existing.error || new Error('Member not found.')} />
  const shownPhoto = preview || photos[existing.data?.photo_path]

  return (
    <>
      <PageHeader title={editing ? 'Edit member' : 'Register member'} subtitle={editing ? existing.data.member_code : 'A member ID is created automatically'} />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mx-auto max-w-3xl space-y-6">
        {error && <Alert tone="bad">{error}</Alert>}
        {enquiry.data && <Alert tone="info">Details filled in from the website enquiry by {enquiry.data.name}. The enquiry will be marked as converted.</Alert>}

        <Card className="p-5 sm:p-6">
          <div className="mb-6 flex items-center gap-4">
            {shownPhoto ? <Avatar name={watch('full_name')} src={shownPhoto} size="lg" /> : <span className="flex h-20 w-20 items-center justify-center rounded-full border border-dashed border-line bg-raised text-muted"><UserRound className="h-8 w-8" /></span>}
            <div>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()}><Camera className="h-4 w-4" />{shownPhoto ? 'Change photo' : 'Add photo'}</Button>
              <p className="mt-1.5 text-xs text-muted">JPG, PNG or WebP. Resized automatically and stored privately.</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" required error={errors.full_name?.message} className="sm:col-span-2">{(p) => <Input {...p} autoComplete="off" {...register('full_name')} />}</Field>
            <Field label="Phone number" required error={errors.phone?.message}>{(p) => <Input {...p} type="tel" inputMode="tel" {...register('phone')} />}</Field>
            <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" {...register('email')} />}</Field>
            {dup.data?.length > 0 && (
              <div className="sm:col-span-2"><Alert tone="warn" title="This phone number is already used">
                {dup.data.map((d) => <Link key={d.id} to={`/app/members/${d.id}`} target="_blank" className="mr-3 inline-flex items-center gap-1 underline">{d.full_name} ({d.member_code})<ExternalLink className="h-3 w-3" /></Link>)}
                <span className="block text-xs text-muted">You can still save, for example if family members share a number.</span></Alert></div>
            )}
            <Field label="Address" error={errors.address?.message} className="sm:col-span-2">{(p) => <Textarea {...p} rows={2} {...register('address')} />}</Field>
            <Field label="Joining date" required error={errors.joined_on?.message}>{(p) => <Input {...p} type="date" {...register('joined_on')} />}</Field>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="mb-4 text-sm font-semibold">Emergency contact</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contact name" error={errors.emergency_contact_name?.message}>{(p) => <Input {...p} {...register('emergency_contact_name')} />}</Field>
            <Field label="Contact phone" error={errors.emergency_contact_phone?.message}>{(p) => <Input {...p} type="tel" {...register('emergency_contact_phone')} />}</Field>
          </div>
        </Card>

        {!editing && (
          <Card className="p-5 sm:p-6">
            <Checkbox label={<>The member has read and agrees to the gym’s <Link className="text-accent underline" target="_blank" to={`/g/${gym.slug}/privacy`}>privacy policy</Link> (version {settings.policy_version}) and consents to their details being stored.</>} {...register('consent')} />
            {errors.consent && <p role="alert" className="mt-2 text-xs text-bad">{errors.consent.message}</p>}
          </Card>
        )}

        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" onClick={() => nav(-1)}>Cancel</Button>
          <Button type="submit" loading={isSubmitting}>{editing ? 'Save changes' : 'Register member'}</Button>
        </div>
      </form>
    </>
  )
}
