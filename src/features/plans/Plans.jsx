import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../app/AuthProvider'
import { usePlans } from '../../lib/hooks'
import { planSchema } from '../../lib/schemas'
import { formatINR, paiseToInput, rupeesToPaise } from '../../lib/money'
import { durationLabel } from '../../lib/dates'
import { friendlyError } from '../../lib/errors'
import { useRefreshData } from '../../lib/receipt'
import { useQueryClient } from '@tanstack/react-query'
import { Alert, Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, PageHeader, PageLoader, Select, Table, Textarea, useToast } from '../../components/ui'

function PlanModal({ open, onClose, plan }) {
  const toast = useToast(); const qc = useQueryClient(); const [error, setError] = useState('')
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(planSchema) })
  useEffect(() => {
    if (!open) return
    setError('')
    reset(plan ? {
      name: plan.name, description: plan.description || '', duration_value: plan.duration_value, duration_unit: plan.duration_unit,
      price: paiseToInput(plan.price_paise), joining_fee: paiseToInput(plan.joining_fee_paise), sort_order: plan.sort_order, is_active: plan.is_active, show_on_website: plan.show_on_website,
    } : { name: '', description: '', duration_value: 1, duration_unit: 'month', price: '', joining_fee: '0', sort_order: 0, is_active: true, show_on_website: true })
  }, [open, plan, reset])
  const submit = async (v) => {
    setError('')
    const row = { name: v.name, description: v.description || null, duration_value: v.duration_value, duration_unit: v.duration_unit, price_paise: rupeesToPaise(v.price), joining_fee_paise: rupeesToPaise(v.joining_fee), sort_order: v.sort_order, is_active: v.is_active, show_on_website: v.show_on_website }
    const { error } = plan ? await supabase.from('membership_plans').update(row).eq('id', plan.id) : await supabase.from('membership_plans').insert(row)
    if (error) return setError(friendlyError(error))
    toast.success(plan ? 'Plan updated' : 'Plan created'); qc.invalidateQueries({ queryKey: ['plans'] }); qc.invalidateQueries({ queryKey: ['public-site'] }); onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={plan ? 'Edit plan' : 'New membership plan'} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={handleSubmit(submit)} loading={isSubmitting}>Save plan</Button></>}>
      <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
        {error && <Alert tone="bad">{error}</Alert>}
        {plan && <Alert>Price changes apply to <b>new</b> memberships only. Memberships already sold keep the price they were sold at.</Alert>}
        <Field label="Plan name" required error={errors.name?.message}>{(p) => <Input {...p} placeholder="e.g. Monthly, Quarterly, Annual" {...register('name')} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Duration" required error={errors.duration_value?.message}>{(p) => <Input {...p} type="number" min="1" {...register('duration_value')} />}</Field>
          <Field label="Unit">{(p) => <Select {...p} {...register('duration_unit')}><option value="month">Month(s)</option><option value="day">Day(s)</option></Select>}</Field>
          <Field label="Price (₹)" required error={errors.price?.message} hint="What the member pays for this plan.">{(p) => <Input {...p} inputMode="decimal" {...register('price')} />}</Field>
          <Field label="Joining fee (₹)" error={errors.joining_fee?.message} hint="Charged once, on a member’s first plan.">{(p) => <Input {...p} inputMode="decimal" {...register('joining_fee')} />}</Field>
        </div>
        <Field label="Short description" error={errors.description?.message}>{(p) => <Textarea {...p} rows={2} placeholder="Shown on your website" {...register('description')} />}</Field>
        <Field label="Display order" error={errors.sort_order?.message} hint="Lower numbers appear first.">{(p) => <Input {...p} type="number" min="0" className="!w-28" {...register('sort_order')} />}</Field>
        <div className="space-y-2.5">
          <Checkbox label="Active (can be sold to members)" {...register('is_active')} />
          <Checkbox label="Show on the public website" {...register('show_on_website')} />
        </div>
      </form>
    </Modal>
  )
}

export default function Plans() {
  const q = usePlans(); const toast = useToast(); const qc = useQueryClient()
  const [edit, setEdit] = useState(undefined); const [del, setDel] = useState(null)
  const remove = async () => {
    const { error } = await supabase.from('membership_plans').delete().eq('id', del.id)
    if (error) { setDel(null); return toast.error(error.code === '23503' ? 'This plan has been sold to members, so it cannot be deleted. Turn off “Active” to retire it instead.' : friendlyError(error)) }
    toast.success('Plan deleted'); setDel(null); qc.invalidateQueries({ queryKey: ['plans'] }); qc.invalidateQueries({ queryKey: ['public-site'] })
  }
  const cols = [
    { key: 'n', header: 'Plan', render: (p) => <div><p className="font-medium">{p.name}</p>{p.description && <p className="max-w-xs truncate text-xs text-muted">{p.description}</p>}</div> },
    { key: 'd', header: 'Duration', render: (p) => durationLabel(p.duration_value, p.duration_unit) },
    { key: 'p', header: 'Price', align: 'right', render: (p) => <span className="font-semibold">{formatINR(p.price_paise)}</span> },
    { key: 'j', header: 'Joining fee', align: 'right', hide: 'hidden sm:table-cell', render: (p) => p.joining_fee_paise ? formatINR(p.joining_fee_paise) : <span className="text-muted">—</span> },
    { key: 's', header: 'Status', render: (p) => <div className="flex flex-wrap gap-1.5">{p.is_active ? <Badge tone="ok">Active</Badge> : <Badge>Retired</Badge>}{p.is_active && p.show_on_website && <Badge tone="info">On website</Badge>}</div> },
    { key: 'a', header: '', align: 'right', render: (p) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(p)} aria-label={`Edit ${p.name}`}><Pencil className="h-4 w-4" /></Button><Button size="sm" variant="ghost" onClick={() => setDel(p)} aria-label={`Delete ${p.name}`}><Trash2 className="h-4 w-4" /></Button></div> },
  ]
  return (
    <>
      <PageHeader title="Membership plans" subtitle="These prices appear on your website and when you assign memberships" actions={<Button onClick={() => setEdit(null)}><Plus className="h-4 w-4" />New plan</Button>} />
      <Card>
        {q.isLoading ? <PageLoader /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.length === 0 ? (
          <EmptyState icon={Tags} title="No plans yet" text="Create the plans you sell, for example Monthly, Quarterly and Annual." action={<Button onClick={() => setEdit(null)}>Create your first plan</Button>} />
        ) : <Table columns={cols} rows={q.data} />}
      </Card>
      <PlanModal open={edit !== undefined} onClose={() => setEdit(undefined)} plan={edit || null} />
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={remove} danger title="Delete this plan?" confirmLabel="Delete">
        “{del?.name}” will be removed. Plans that were already sold cannot be deleted; retire them instead.
      </ConfirmDialog>
    </>
  )
}
