import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { gstSchema, policiesSchema, rulesSchema } from '../../lib/schemas'
import { friendlyError } from '../../lib/errors'
import { Alert, Button, Card, Checkbox, Field, Input, Textarea, useToast } from '../../components/ui'

function useSave(schema, toPatch) {
  const { gym, settings, refreshMe } = useAuth(); const toast = useToast(); const qc = useQueryClient(); const [error, setError] = useState('')
  const form = useForm({ resolver: zodResolver(schema) })
  const save = form.handleSubmit(async (v) => {
    setError('')
    const { error } = await supabase.from('gym_settings').update(toPatch(v)).eq('gym_id', gym.id)
    if (error) return setError(friendlyError(error))
    toast.success('Saved'); refreshMe(); qc.invalidateQueries({ queryKey: ['public-site'] }); qc.invalidateQueries({ queryKey: ['audit'] })
  })
  return { ...form, save, error, settings }
}

function Footer({ f }) { return <div className="flex justify-end"><Button type="submit" loading={f.formState.isSubmitting} disabled={!f.formState.isDirty}>Save changes</Button></div> }

function Rules() {
  const f = useSave(rulesSchema, (v) => v)
  useEffect(() => { const s = f.settings; f.reset({ reminder_days: s.reminder_days, grace_days: s.grace_days, member_prefix: s.member_prefix, receipt_prefix: s.receipt_prefix }) }, [f.settings]) // eslint-disable-line
  const { register, formState: { errors } } = f
  return (
    <form onSubmit={f.save} noValidate className="max-w-3xl space-y-6">
      {f.error && <Alert tone="bad">{f.error}</Alert>}
      <Card className="p-5 sm:p-6">
        <h2 className="mb-1 text-sm font-semibold">Membership expiry</h2>
        <p className="mb-4 text-xs text-muted">Statuses on the Members page and dashboard are calculated from these numbers.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="“Expiring soon” reminder (days before expiry)" error={errors.reminder_days?.message} hint="Members show as Expiring soon during this window.">{(p) => <Input {...p} type="number" min="0" max="60" {...register('reminder_days')} />}</Field>
          <Field label="Grace period (days after expiry)" error={errors.grace_days?.message} hint="Members can still check in during the grace period.">{(p) => <Input {...p} type="number" min="0" max="30" {...register('grace_days')} />}</Field>
        </div>
      </Card>
      <Card className="p-5 sm:p-6">
        <h2 className="mb-1 text-sm font-semibold">Attendance rule</h2>
        <p className="text-sm text-muted">Each member can check in <b className="text-ink">once per day</b>. This is a fixed rule in this version and is enforced by the database. It is stored as a setting so future releases can allow more.</p>
      </Card>
      <Card className="p-5 sm:p-6">
        <h2 className="mb-1 text-sm font-semibold">Numbering</h2>
        <p className="mb-4 text-xs text-muted">Changing a prefix only affects <b>new</b> member IDs and receipts. Numbers are sequential and never reused.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Member ID prefix" error={errors.member_prefix?.message} hint="Example: GYM-0001">{(p) => <Input {...p} className="uppercase" {...register('member_prefix')} />}</Field>
          <Field label="Receipt prefix" error={errors.receipt_prefix?.message} hint="Example: RCP/2026-27/0001">{(p) => <Input {...p} className="uppercase" {...register('receipt_prefix')} />}</Field>
        </div>
      </Card>
      <Footer f={f} />
    </form>
  )
}

function Gst() {
  const f = useSave(gstSchema, (v) => ({ gst_enabled: v.gst_enabled, legal_name: v.legal_name || null, gstin: v.gstin || null, gst_rate_percent: v.gst_rate_percent, receipt_footer: v.receipt_footer || null }))
  useEffect(() => { const s = f.settings; f.reset({ gst_enabled: s.gst_enabled, legal_name: s.legal_name || '', gstin: s.gstin || '', gst_rate_percent: s.gst_rate_percent, receipt_footer: s.receipt_footer || '' }) }, [f.settings]) // eslint-disable-line
  const { register, watch, formState: { errors } } = f; const on = watch('gst_enabled')
  return (
    <form onSubmit={f.save} noValidate className="max-w-3xl space-y-6">
      {f.error && <Alert tone="bad">{f.error}</Alert>}
      <Card className="p-5 sm:p-6">
        <h2 className="mb-1 text-sm font-semibold">GST on receipts</h2>
        <p className="mb-4 text-xs text-muted">Plan prices are treated as <b>GST-inclusive</b>. With GST on, each receipt shows the taxable value and tax split. Receipts that were already issued never change.</p>
        <Checkbox label="Issue GST receipts" {...register('gst_enabled')} />
        {on && (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Legal / business name" error={errors.legal_name?.message}>{(p) => <Input {...p} {...register('legal_name')} />}</Field>
            <Field label="GSTIN" required error={errors.gstin?.message}>{(p) => <Input {...p} className="uppercase" maxLength={15} {...register('gstin')} />}</Field>
            <Field label="GST rate (%)" error={errors.gst_rate_percent?.message} hint="Confirm the right rate and service code with your accountant.">{(p) => <Input {...p} type="number" step="0.01" min="0" max="28" {...register('gst_rate_percent')} />}</Field>
          </div>
        )}
        <Field label="Receipt footer text" error={errors.receipt_footer?.message} className="mt-5">{(p) => <Input {...p} placeholder="Thank you for training with us." {...register('receipt_footer')} />}</Field>
      </Card>
      <Alert tone="warn" title="Please check with your accountant">Receipt format, GST rate, service code and invoice numbering rules should be confirmed by a qualified accountant before you rely on them for tax filing.</Alert>
      <Footer f={f} />
    </form>
  )
}

function Policies() {
  const f = useSave(policiesSchema, (v) => v)
  useEffect(() => { const s = f.settings; f.reset({ policy_version: s.policy_version, privacy_policy_text: s.privacy_policy_text || '', terms_text: s.terms_text || '' }) }, [f.settings]) // eslint-disable-line
  const { register, formState: { errors } } = f
  return (
    <form onSubmit={f.save} noValidate className="max-w-3xl space-y-6">
      {f.error && <Alert tone="bad">{f.error}</Alert>}
      <Alert tone="warn" title="Have these reviewed">The starting text is only a draft. Replace it with a privacy policy and terms reviewed by a lawyer (India’s Digital Personal Data Protection Act, 2023). Raise the version number whenever the meaning changes; each member’s consent records the version they agreed to.</Alert>
      <Card className="space-y-4 p-5 sm:p-6">
        <Field label="Policy version" error={errors.policy_version?.message} className="max-w-[10rem]">{(p) => <Input {...p} {...register('policy_version')} />}</Field>
        <Field label="Privacy policy" error={errors.privacy_policy_text?.message}>{(p) => <Textarea {...p} rows={10} {...register('privacy_policy_text')} />}</Field>
        <Field label="Terms of service" error={errors.terms_text?.message}>{(p) => <Textarea {...p} rows={8} {...register('terms_text')} />}</Field>
      </Card>
      <Footer f={f} />
    </form>
  )
}

export default function SettingsForms({ which }) {
  return which === 'rules' ? <Rules /> : which === 'gst' ? <Gst /> : <Policies />
}
