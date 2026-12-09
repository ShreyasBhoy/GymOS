import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Clock, Mail, MapPin, Menu, MessageCircle, Phone, Quote, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { publicUrl } from '../../lib/storage'
import { formatINR } from '../../lib/money'
import { durationLabel } from '../../lib/dates'
import { cleanMapUrl, onAccent, waLink } from '../../lib/format'
import { enquirySchema } from '../../lib/schemas'
import { friendlyError } from '../../lib/errors'
import { applyAccent } from '../../app/AuthProvider'
import { Alert, Button, Field, Input, PageLoader, Select, Textarea, cx } from '../../components/ui'

export function usePublicSite(slug) {
  return useQuery({
    queryKey: ['public-site', slug],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_public_site', { p_slug: slug })
      if (error) throw error
      return data
    },
  })
}

const SECTION_LABEL = { about: 'About', facilities: 'Facilities', trainers: 'Trainers', plans: 'Membership', testimonials: 'Stories', gallery: 'Gallery', contact: 'Contact' }

function SectionTitle({ eyebrow, title, text }) {
  return (
    <div className="mb-10 max-w-2xl">
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-accent">{eyebrow}</p>
      <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {text && <p className="mt-3 text-muted">{text}</p>}
    </div>
  )
}

function EnquiryForm({ slug, plans, presetPlan, gymName }) {
  const [done, setDone] = useState(false); const [error, setError] = useState('')
  const { register, handleSubmit, setValue, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(enquirySchema), defaultValues: { name: '', phone: '', email: '', message: '', plan_id: '', website: '' },
  })
  useEffect(() => { if (presetPlan) setValue('plan_id', presetPlan) }, [presetPlan, setValue])
  const onSubmit = async (v) => {
    setError('')
    const { error } = await supabase.rpc('submit_enquiry', {
      p_slug: slug, p_name: v.name, p_phone: v.phone, p_email: v.email || null, p_message: v.message || null,
      p_plan_id: v.plan_id || null, p_honeypot: v.website || null,
    })
    if (error) return setError(friendlyError(error))
    setDone(true); reset()
  }
  if (done) {
    return (
      <div className="rounded-2xl border border-accent/30 bg-accent/5 p-8 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-accent" />
        <h3 className="mt-4 text-xl font-bold">Thank you — we got your enquiry!</h3>
        <p className="mt-2 text-sm text-muted">The {gymName} team will contact you shortly.</p>
        <Button variant="secondary" className="mt-6" onClick={() => setDone(false)}>Send another</Button>
      </div>
    )
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 rounded-2xl border border-line bg-surface p-6 sm:p-8">
      {error && <Alert tone="bad">{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" required error={errors.name?.message}>{(p) => <Input {...p} autoComplete="name" {...register('name')} />}</Field>
        <Field label="Phone number" required error={errors.phone?.message}>{(p) => <Input {...p} type="tel" autoComplete="tel" inputMode="tel" {...register('phone')} />}</Field>
      </div>
      <Field label="Email (optional)" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}</Field>
      {plans.length > 0 && (
        <Field label="Plan you are interested in (optional)">
          {(p) => <Select {...p} {...register('plan_id')}><option value="">Not sure yet</option>{plans.map((pl) => <option key={pl.id} value={pl.id}>{pl.name} — {formatINR(pl.price_paise)}</option>)}</Select>}
        </Field>
      )}
      <Field label="Message (optional)" error={errors.message?.message}>{(p) => <Textarea {...p} placeholder="Tell us your goals or ask a question" {...register('message')} />}</Field>
      {/* honeypot: hidden from people, bots fill it in */}
      <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" {...register('website')} /></label></div>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Send enquiry</Button>
      <p className="text-center text-xs text-muted">By sending this you agree that the gym may contact you about your enquiry.</p>
    </form>
  )
}

export default function PublicSite() {
  const { slug } = useParams()
  const q = usePublicSite(slug)
  const [menu, setMenu] = useState(false)
  const [presetPlan, setPresetPlan] = useState('')
  const site = q.data

  useEffect(() => {
    if (!site) return
    applyAccent(site.settings.primary_color)
    document.title = `${site.gym.name}${site.settings.tagline ? ' — ' + site.settings.tagline : ''}`
    return () => applyAccent('#39ff6e')
  }, [site])

  const by = useMemo(() => {
    const g = {}
    for (const c of site?.content || []) (g[c.section] ||= []).push(c)
    return g
  }, [site])

  if (q.isLoading) return <PageLoader label="Loading…" />
  if (q.isError) return <div className="flex min-h-screen items-center justify-center p-6 text-center"><div><p className="font-display text-xl font-bold">We could not load this page</p><p className="mt-2 text-sm text-muted">{friendlyError(q.error)}</p><Button className="mt-5" variant="secondary" onClick={() => q.refetch()}>Try again</Button></div></div>
  if (!site) return <div className="flex min-h-screen items-center justify-center p-6 text-center"><div><p className="font-display text-6xl font-bold text-accent">404</p><p className="mt-3 text-muted">We could not find a gym at this address.</p></div></div>

  const { gym, settings, plans } = site
  const logo = publicUrl(settings.logo_path)
  const hero = by.hero?.[0]
  const wa = waLink(settings.whatsapp_number, `Hi ${gym.name}, I would like to know more about membership.`)
  const map = cleanMapUrl(settings.map_embed_url)
  const hasContact = settings.address || settings.phone || settings.email || map
  const nav = [
    by.about && 'about', by.facilities && 'facilities', by.trainers && 'trainers', 'plans',
    by.testimonials && 'testimonials', by.gallery && 'gallery', hasContact && 'contact',
  ].filter(Boolean)
  const go = (id) => { setMenu(false); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }) }

  return (
    <div className="min-h-screen bg-bg">
      {/* nav */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <a href="#top" className="flex items-center gap-2.5">
            {logo ? <img src={logo} alt="" className="h-9 w-9 rounded-lg object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent font-display font-bold" style={{ color: onAccent(settings.primary_color) }}>{gym.name[0]}</span>}
            <span className="font-display text-lg font-bold tracking-tight">{gym.name}</span>
          </a>
          <nav className="hidden items-center gap-6 md:flex" aria-label="Sections">
            {nav.map((id) => <button key={id} onClick={() => go(id)} className="text-sm text-muted transition-colors hover:text-ink">{SECTION_LABEL[id]}</button>)}
            <Button size="sm" onClick={() => go('join')}>Join now</Button>
          </nav>
          <button className="rounded-lg p-2 text-muted hover:bg-raised md:hidden" onClick={() => setMenu(!menu)} aria-label="Menu">{menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
        {menu && (
          <div className="border-t border-line px-4 pb-4 md:hidden">
            {nav.map((id) => <button key={id} onClick={() => go(id)} className="block w-full py-3 text-left text-sm text-muted">{SECTION_LABEL[id]}</button>)}
            <Button className="mt-2 w-full" onClick={() => go('join')}>Join now</Button>
          </div>
        )}
      </header>

      {/* hero */}
      <section id="top" className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(60% 50% at 80% 0%, rgb(var(--accent) / 0.16), transparent 70%)',
          }}
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-2">

          {/* Left column: Text and buttons */}
          <div>
            {settings.city && (
              <p className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted">
                <MapPin className="h-3.5 w-3.5 text-accent" />
                {settings.city}
              </p>
            )}

            <h1 className="max-w-xl text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              {hero?.title || gym.name}
            </h1>

            {(hero?.body || settings.tagline) && (
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">
                {hero?.body || settings.tagline}
              </p>
            )}

            <div className="mt-9 flex flex-wrap gap-3">
              <Button size="lg" onClick={() => go('join')}>
                Join now
              </Button>

              {wa && (
                <a href={wa} target="_blank" rel="noreferrer">
                  <Button size="lg" variant="secondary">
                    <MessageCircle className="h-5 w-5" />
                    WhatsApp us
                  </Button>
                </a>
              )}
            </div>
          </div>

          {/* Right column: Gym photograph */}
          {hero?.image_path && (
            <div className="flex items-center justify-center">
              <img
                src={publicUrl(hero.image_path)}
                alt={`${gym.name} gym`}
                className="max-h-[560px] w-full rounded-2xl border border-line object-contain"
              />
            </div>
          )}

        </div>
      </section>

      {by.about && (
        <section id="about" className="scroll-mt-20 border-t border-line py-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2">
            <div>
              <SectionTitle eyebrow="About us" title={by.about[0].title || `About ${gym.name}`} />
              {by.about.map((a) => <p key={a.id} className="mb-4 whitespace-pre-line text-muted last:mb-0">{a.body}</p>)}
            </div>
            {by.about.find((a) => a.image_path) && <img src={publicUrl(by.about.find((a) => a.image_path).image_path)} alt="" className="aspect-[4/3] w-full rounded-2xl border border-line object-cover" />}
          </div>
        </section>
      )}

      {by.facilities && (
        <section id="facilities" className="scroll-mt-20 border-t border-line py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionTitle eyebrow="Facilities" title="Everything you need to train" />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {by.facilities.map((f) => (
                <div key={f.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
                  {f.image_path && <img src={publicUrl(f.image_path)} alt="" loading="lazy" className="aspect-[16/10] w-full object-cover" />}
                  <div className="p-5"><h3 className="font-display text-lg font-semibold">{f.title}</h3>{f.body && <p className="mt-2 text-sm text-muted">{f.body}</p>}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {by.trainers && (
        <section id="trainers" className="scroll-mt-20 border-t border-line py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionTitle eyebrow="Trainers" title="Meet the team" />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {by.trainers.map((t) => (
                <div key={t.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
                  {t.image_path ? <img src={publicUrl(t.image_path)} alt={t.title || ''} loading="lazy" className="aspect-square w-full object-cover" />
                    : <div className="flex aspect-square items-center justify-center bg-raised font-display text-5xl font-bold text-muted">{(t.title || '?')[0]}</div>}
                  <div className="p-4"><h3 className="font-display font-semibold">{t.title}</h3>{t.body && <p className="mt-1 text-sm text-muted">{t.body}</p>}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* plans: ALWAYS read from the database - nothing here is hardcoded */}
      <section id="plans" className="scroll-mt-20 border-t border-line py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionTitle eyebrow="Membership" title="Choose your plan" text="Simple pricing. Pick a plan and send an enquiry, we will take care of the rest." />
          {plans.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line p-10 text-center text-muted">Membership plans will be announced soon. Send an enquiry and we will share the latest offers.</div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((p, i) => (
                <div key={p.id} className={cx('flex flex-col rounded-2xl border bg-surface p-6', i === Math.floor((plans.length - 1) / 2) && plans.length > 2 ? 'border-accent/50 shadow-[0_0_0_1px_rgb(var(--accent)/0.25)]' : 'border-line')}>
                  <p className="text-sm font-medium text-muted">{durationLabel(p.duration_value, p.duration_unit)}</p>
                  <h3 className="mt-1 font-display text-xl font-bold">{p.name}</h3>
                  <p className="mt-4 font-display text-4xl font-bold tracking-tight">{formatINR(p.price_paise)}</p>
                  {p.joining_fee_paise > 0 && <p className="mt-1 text-xs text-muted">+ {formatINR(p.joining_fee_paise)} one-time joining fee</p>}
                  {p.description && <p className="mt-4 flex-1 text-sm text-muted">{p.description}</p>}
                  <Button className="mt-6 w-full" variant="secondary" onClick={() => { setPresetPlan(p.id); go('join') }}>Choose {p.name}</Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {by.testimonials && (
        <section id="testimonials" className="scroll-mt-20 border-t border-line py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionTitle eyebrow="Member stories" title="What our members say" />
            <div className="grid gap-5 md:grid-cols-3">
              {by.testimonials.map((t) => (
                <figure key={t.id} className="rounded-2xl border border-line bg-surface p-6">
                  <Quote className="h-6 w-6 text-accent" />
                  <blockquote className="mt-3 text-sm leading-relaxed text-ink/90">{t.body}</blockquote>
                  {t.title && <figcaption className="mt-4 text-sm font-semibold text-muted">— {t.title}</figcaption>}
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {by.gallery && (
        <section id="gallery" className="scroll-mt-20 border-t border-line py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionTitle eyebrow="Gallery" title="Inside the gym" />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {by.gallery.filter((g) => g.image_path).map((g) => <img key={g.id} src={publicUrl(g.image_path)} alt={g.title || ''} loading="lazy" className="aspect-[4/3] w-full rounded-xl border border-line object-cover" />)}
            </div>
          </div>
        </section>
      )}

      {hasContact && (
        <section id="contact" className="scroll-mt-20 border-t border-line py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionTitle eyebrow="Contact us" title="Come visit us" />
            <div className="grid gap-8 lg:grid-cols-5">
              <div className="space-y-5 lg:col-span-2">
                {(settings.address || settings.city) && <div className="flex gap-3"><MapPin className="mt-0.5 h-5 w-5 shrink-0 text-accent" /><p className="text-sm text-ink/90">{[settings.address, settings.city].filter(Boolean).join(', ')}</p></div>}
                {settings.phone && <div className="flex gap-3"><Phone className="mt-0.5 h-5 w-5 shrink-0 text-accent" /><a href={`tel:${settings.phone}`} className="text-sm hover:text-accent">{settings.phone}</a></div>}
                {settings.email && <div className="flex gap-3"><Mail className="mt-0.5 h-5 w-5 shrink-0 text-accent" /><a href={`mailto:${settings.email}`} className="break-all text-sm hover:text-accent">{settings.email}</a></div>}
                {wa && <a href={wa} target="_blank" rel="noreferrer" className="inline-block"><Button variant="secondary"><MessageCircle className="h-4 w-4" />Chat on WhatsApp</Button></a>}
              </div>
              {map && <iframe title="Map" src={map} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-72 w-full rounded-2xl border border-line lg:col-span-3 lg:h-80" />}
            </div>
          </div>
        </section>
      )}

      <section id="join" className="scroll-mt-20 border-t border-line py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2">
          <div>
            <SectionTitle eyebrow="Join now" title="Start your journey today" text="Leave your details and the team will get back to you." />
            <div className="flex items-center gap-2 text-sm text-muted"><Clock className="h-4 w-4 text-accent" />We usually reply the same day.</div>
          </div>
          <EnquiryForm slug={slug} plans={plans} presetPlan={presetPlan} gymName={gym.name} />
        </div>
      </section>

      <footer className="border-t border-line py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-muted sm:px-6">
          <p>© {new Date().getFullYear()} {gym.name}</p>
          <div className="flex gap-5">
            <Link to={`/g/${slug}/privacy`} className="hover:text-ink">Privacy policy</Link>
            <Link to={`/g/${slug}/terms`} className="hover:text-ink">Terms</Link>
            <Link to="/login" className="hover:text-ink">Staff login</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
