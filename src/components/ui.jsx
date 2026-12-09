import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react'
import { friendlyError } from '../lib/errors'

export const cx = clsx

/* ---------- Shared tones ---------- */
const TONES = {
  accent: 'border-accent/25 bg-accent/10 text-accent',
  ok: 'border-ok/25 bg-ok/10 text-ok',
  warn: 'border-warn/25 bg-warn/10 text-warn',
  bad: 'border-bad/25 bg-bad/10 text-bad',
  info: 'border-info/25 bg-info/10 text-info',
}

/* ---------- Badges ---------- */
export function Badge({ tone = 'accent', children, className }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none',
        TONES[tone] || TONES.accent,
        className
      )}
    >
      {children}
    </span>
  )
}

export function StatusBadge({ status }) {
  const normalized = String(status || '').toLowerCase()

  const labels = {
    active: 'Active',
    expiring_soon: 'Expiring soon',
    grace: 'Grace period',
    expired: 'Expired',
    inactive: 'Inactive',
    cancelled: 'Cancelled',
    pending: 'Pending',
    paid: 'Paid',
  }

  const tones = {
    active: 'ok',
    expiring_soon: 'warn',
    grace: 'warn',
    expired: 'bad',
    inactive: 'bad',
    cancelled: 'bad',
    pending: 'warn',
    paid: 'ok',
  }

  return (
    <Badge tone={tones[normalized] || 'info'}>
      {labels[normalized] || status || 'Unknown'}
    </Badge>
  )
}


/* ---------- Buttons ---------- */
const VARIANTS = {
  primary: 'bg-accent text-[#06110a] hover:brightness-110 active:brightness-95',
  secondary: 'border border-line bg-raised text-ink hover:border-muted/50 hover:bg-[#20252b]',
  ghost: 'text-muted hover:bg-raised hover:text-ink',
  danger: 'border border-bad/40 bg-bad/10 text-bad hover:bg-bad/20',
}
export const Button = forwardRef(function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, type = 'button', ...props }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading}
      className={cx('btn', VARIANTS[variant], size === 'sm' && '!px-3 !py-1.5 text-xs', size === 'lg' && '!px-6 !py-3 text-base', className)} {...props}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
})

/* ---------- Form fields ---------- */
export function Field({ label, error, hint, required, children, className }) {
  const id = useId()
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-muted">{label}{required && <span className="text-accent"> *</span>}</label>}
      {typeof children === 'function' ? children({ id, 'aria-invalid': !!error, 'aria-describedby': error ? id + '-err' : undefined }) : children}
      {hint && !error && <p className="mt-1 text-xs text-muted/80">{hint}</p>}
      {error && <p id={id + '-err'} role="alert" className="mt-1 text-xs text-bad">{error}</p>}
    </div>
  )
}
export const Input = forwardRef(function Input({ className, ...props }, ref) { return <input ref={ref} className={cx('input', className)} {...props} /> })
export const Textarea = forwardRef(function Textarea({ className, rows = 3, ...props }, ref) { return <textarea ref={ref} rows={rows} className={cx('input resize-y', className)} {...props} /> })
export const Select = forwardRef(function Select({ className, children, ...props }, ref) { return <select ref={ref} className={cx('input pr-8', className)} {...props}>{children}</select> })
export const Checkbox = forwardRef(function Checkbox({ label, className, ...props }, ref) {
  return (
    <label className={cx('flex cursor-pointer items-start gap-2.5 text-sm', className)}>
      <input ref={ref} type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-line bg-raised accent-[rgb(var(--accent))]" {...props} />
      <span className="text-ink/90">{label}</span>
    </label>
  )
})
/* ---------- Surfaces ---------- */
export function Card({ className, children, ...props }) {
  return (
    <div
      className={cx(
        'card overflow-hidden transition-colors duration-200',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, actions, className }) {
  return (
    <div
      className={cx(
        'flex flex-wrap items-center justify-between gap-3 border-b border-line/70 px-5 py-4 sm:px-6',
        className
      )}
    >
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {subtitle && (
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {subtitle}
          </p>
        )}
      </div>

      {actions && (
        <div className="shrink-0">
          {actions}
        </div>
      )}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-3xl">
          {title}
        </h1>

        {subtitle && (
          <p className="mt-1.5 text-sm text-muted">
            {subtitle}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </div>
  )
}
/* ---------- States ---------- */
export function Spinner({ className }) { return <Loader2 className={cx('h-5 w-5 animate-spin text-muted', className)} aria-label="Loading" /> }
export function PageLoader({ label = 'Loading…' }) { return <div className="flex min-h-[40vh] items-center justify-center gap-3 text-sm text-muted"><Spinner />{label}</div> }
export function Skeleton({ className }) { return <div className={cx('animate-pulse rounded-lg bg-raised', className)} /> }

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {Icon && <div className="mb-4 rounded-2xl border border-line bg-raised p-3 text-muted"><Icon className="h-6 w-6" /></div>}
      <p className="font-display text-base font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
export function ErrorState({ error, onRetry, title = 'Could not load this' }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 rounded-2xl border border-bad/30 bg-bad/10 p-3 text-bad"><AlertTriangle className="h-6 w-6" /></div>
      <p className="font-display text-base font-semibold">{title}</p>
      <p className="mt-1 max-w-md text-sm text-muted">{friendlyError(error)}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-5" onClick={onRetry}>Try again</Button>}
    </div>
  )
}
export function Alert({ tone = 'info', title, children, className }) {
  const Icon = tone === 'bad' ? XCircle : tone === 'warn' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : Info
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('flex gap-3 rounded-lg border p-3 text-sm', TONES[tone], className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="text-ink/90">{title && <p className="font-semibold text-ink">{title}</p>}{children}</div>
    </div>
  )
}

/** Wraps a react-query result: loader / error / empty / content */
export function QueryBoundary({ query, children, empty, skeleton }) {
  if (query.isLoading) return skeleton || <PageLoader />
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />
  if (empty && (query.data === null || (Array.isArray(query.data) && query.data.length === 0))) return empty
  return children(query.data)
}

/* ---------- Modal ---------- */
export function Modal({ open, onClose, title, children, footer, size = 'md', dismissable = true }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement
    const onKey = (e) => { if (e.key === 'Escape' && dismissable) onClose?.() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    ref.current?.querySelector('input,select,textarea,button')?.focus()
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.() }
  }, [open, onClose, dismissable])
  if (!open) return null
  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size]
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/70" onClick={dismissable ? onClose : undefined} />
      <div ref={ref} className={cx('relative flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-line bg-surface shadow-2xl sm:rounded-2xl', width)}>
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          {dismissable && <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-raised hover:text-ink" aria-label="Close"><X className="h-5 w-5" /></button>}
        </div>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-4">{footer}</div>}
      </div>
    </div>
  )
}

export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = 'Confirm', danger, loading }) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <div className="text-sm text-muted">{children}</div>
    </Modal>
  )
}

/* ---------- Toasts ---------- */
const ToastCtx = createContext(null)
export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((tone, message) => {
    const id = Math.random().toString(36).slice(2)
    setItems((x) => [...x, { id, tone, message }])
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tone === 'bad' ? 7000 : 4000)
  }, [])
  const api = useMemo(() => ({
    success: (m) => push('ok', m), error: (e) => push('bad', typeof e === 'string' ? e : friendlyError(e)), info: (m) => push('info', m),
  }), [push])
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={cx('pointer-events-auto flex max-w-md items-start gap-2.5 rounded-lg border bg-surface px-4 py-3 text-sm shadow-xl', t.tone === 'bad' ? 'border-bad/40' : t.tone === 'ok' ? 'border-ok/40' : 'border-line')}>
            {t.tone === 'bad' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-bad" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

/* ---------- Data display ---------- */
/* ---------- Data display ---------- */
export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  tone = 'accent',
  to,
  onClick,
}) {
  const Tag = to || onClick ? 'button' : 'div'

  return (
    <Tag
      type={Tag === 'button' ? 'button' : undefined}
      onClick={onClick}
      className={cx(
        'group relative isolate w-full overflow-hidden rounded-2xl border border-line/80 bg-surface p-4 text-left shadow-card transition-all duration-300 sm:p-5',
        (to || onClick) &&
          'cursor-pointer hover:-translate-y-1 hover:border-accent/40 hover:shadow-elevated active:translate-y-0'
      )}
    >
      {/* Subtle background accent */}
      <div className="pointer-events-none absolute -right-10 -top-10 -z-10 h-28 w-28 rounded-full bg-accent/5 blur-3xl transition-all duration-500 group-hover:bg-accent/10" />

      {/* Label and icon */}
      <div className="flex items-start justify-between gap-3">
        <p className="pt-1 text-xs font-medium tracking-wide text-muted sm:text-[13px]">
          {label}
        </p>

        {Icon && (
          <span
            className={cx(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all duration-300 group-hover:scale-105',
              TONES[tone] || TONES.accent
            )}
          >
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
      </div>

      {/* Main value */}
      <div className="mt-5">
        <p className="break-words font-display text-[28px] font-bold leading-none tracking-tight text-ink sm:text-[32px]">
          {value}
        </p>

        {hint && (
          <p className="mt-2.5 truncate text-[11px] font-medium text-muted sm:text-xs">
            {hint}
          </p>
        )}
      </div>

      {/* Bottom accent line */}
      {(to || onClick) && (
        <div className="absolute bottom-0 left-0 h-[2px] w-0 bg-accent transition-all duration-300 group-hover:w-full" />
      )}
    </Tag>
  )
}
export function Table({ columns, rows, onRowClick, rowKey = (r) => r.id, dense }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-full border-collapse">
        <thead className="border-b border-line bg-raised/40">
          <tr>{columns.map((c) => <th key={c.key} className={cx('th', c.align === 'right' && '!text-right', c.hide && c.hide)}>{c.header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cx(onRowClick && 'cursor-pointer transition-colors hover:bg-raised/60')}>
              {columns.map((c) => <td key={c.key} className={cx('td', dense && '!py-2', c.align === 'right' && 'text-right tabular-nums', c.hide, c.className)}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cx('-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors', value === t.id ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink')}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Avatar({ name, src, size = 'md' }) {
  const s = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-20 w-20 text-xl' }[size]
  const ini = String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')
  return src
    ? <img src={src} alt="" className={cx('shrink-0 rounded-full border border-line object-cover', s)} />
    : <span className={cx('flex shrink-0 items-center justify-center rounded-full border border-line bg-raised font-semibold text-muted', s)}>{ini}</span>
}

export function Pagination({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
      <span>{page * pageSize + 1}–{Math.min(total, (page + 1) * pageSize)} of {total}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button size="sm" variant="secondary" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  )
}

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
