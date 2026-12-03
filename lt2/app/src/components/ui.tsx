import { Children, Fragment, createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ChangeEvent, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { Check, CheckCircle2, ChevronDown, Info, X, XCircle } from 'lucide-react'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'dark' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
}

export const Button = ({ variant = 'primary', size = 'md', className = '', children, ...props }: BtnProps) => {
  const styles = { primary: 'btn-primary', dark: 'btn-dark', ghost: 'btn-ghost', danger: 'btn-danger' }
  return (
    <button className={`${styles[variant]} ${size === 'sm' ? '!px-3 !py-1.5 !text-xs' : ''} ${className}`} {...props}>
      {children}
    </button>
  )
}

export const Card = ({ children, className = '', dense = false }: { children: ReactNode; className?: string; dense?: boolean }) => (
  <div className={`card ${dense ? 'p-3.5' : 'p-5'} ${className}`}>{children}</div>
)

export const SectionTitle = ({ title, subtitle, action, dense = false }: { title: string; subtitle?: string; action?: ReactNode; dense?: boolean }) => (
  <div className={`${dense ? 'mb-2.5' : 'mb-5'} flex flex-wrap items-end justify-between gap-3`}>
    <div>
      <h2 className={`font-display font-bold text-slate-900 ${dense ? 'text-base' : 'text-xl'}`}>{title}</h2>
      {subtitle && <p className={`mt-1 text-slate-500 ${dense ? 'text-[11px]' : 'text-sm'}`}>{subtitle}</p>}
    </div>
    {action}
  </div>
)

const tone: Record<string, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  red: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  blue: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  slate: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
  purple: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200',
}

export const Badge = ({ children, tone: t = 'slate' }: { children: ReactNode; tone?: keyof typeof tone }) => (
  <span className={`chip ${tone[t]}`}>{children}</span>
)

export const MetricBar = ({ label, detail, value, max, color = 'bg-brand-500' }: { label: string; detail?: string; value: number; max: number; color?: string }) => (
  <div>
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="font-semibold text-slate-700">{label}</span>
      {detail && <span className="text-right text-slate-500">{detail}</span>}
    </div>
    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
      <div role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className={`h-full rounded-full ${color}`} style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </div>
  </div>
)

/** Angka yang beranimasi halus menuju nilai baru (mis. total omzet di dashboard). */
export const AnimatedNumber = ({ value, format, duration = 600, className = '' }: { value: number; format?: (n: number) => string; duration?: number; className?: string }) => {
  const [shown, setShown] = useState(value)
  const prevRef = useRef(value)
  useEffect(() => {
    const from = prevRef.current
    prevRef.current = value
    if (from === value) { setShown(value); return }
    if (typeof requestAnimationFrame === 'undefined') { setShown(value); return }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = duration <= 0 ? 1 : Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(from + (value - from) * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return <span className={className}>{format ? format(Math.round(shown)) : String(Math.round(shown))}</span>
}

export const Accordion = ({ items, allowMultiple = false, className = '' }: {
  items: { id?: string; title: ReactNode; content: ReactNode; defaultOpen?: boolean }[]
  allowMultiple?: boolean
  className?: string
}) => {
  const [openIds, setOpenIds] = useState<string[]>(() => items.filter((i) => i.defaultOpen).map((i, idx) => i.id ?? `acc-${idx}`))
  const toggle = (id: string) => setOpenIds((prev) => {
    if (prev.includes(id)) return prev.filter((x) => x !== id)
    return allowMultiple ? [...prev, id] : [id]
  })
  return (
    <div className={className}>
      {items.map((item, idx) => {
        const id = item.id ?? `acc-${idx}`
        const open = openIds.includes(id)
        return (
          <div key={id} className="border-b border-[var(--line)] last:border-b-0">
            <button type="button" aria-expanded={open} onClick={() => toggle(id)} className="flex w-full items-center justify-between gap-3 py-3 text-left text-sm font-semibold text-slate-800">
              <span className="min-w-0">{item.title}</span>
              <ChevronDown size={16} className={`shrink-0 text-brand-500 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && <div className="pb-3 text-sm leading-relaxed text-slate-600">{item.content}</div>}
          </div>
        )
      })}
    </div>
  )
}

export const ConfirmDialog = ({ open, title, message, confirmLabel = 'Ya, lanjutkan', onConfirm, onClose, danger = false }: { open: boolean; title: string; message: string; confirmLabel?: string; onConfirm: () => void; onClose: () => void; danger?: boolean }) => (
  <Modal open={open} onClose={onClose} title={title}>
    <p className="text-sm leading-relaxed text-slate-600">{message}</p>
    <div className="mt-6 flex justify-end gap-2">
      <Button variant="ghost" onClick={onClose}>Batal</Button>
      <Button variant={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</Button>
    </div>
  </Modal>
)

export const Input = ({ label, hint, error, className = '', id, ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string; error?: string }) => {
  const inputId = id ?? (label ? `field-${label.replace(/\W+/g, '-').toLowerCase()}` : undefined)
  return (
    <label className="block">
      {label && <span className="label">{label}</span>}
      <input id={inputId} aria-invalid={!!error} aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined} className={`input ${error ? '!border-rose-400 !ring-rose-100' : ''} ${className}`} {...props} />
      {error ? <span id={`${inputId}-error`} className="mt-1 block text-[11px] font-medium text-rose-600">{error}</span>
        : hint ? <span id={`${inputId}-hint`} className="mt-1 block text-[11px] text-slate-400">{hint}</span> : null}
    </label>
  )
}

export const Textarea = ({ label, className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) => (
  <label className="block">
    {label && <span className="label">{label}</span>}
    <textarea className={`input min-h-[90px] resize-y ${className}`} {...props} />
  </label>
)

interface SelectOption { value: string; label: string; disabled?: boolean }

const textOf = (node: ReactNode): string => {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children)
  return ''
}

const collectOptions = (children: ReactNode): SelectOption[] => {
  const out: SelectOption[] = []
  const walk = (nodes: ReactNode) => {
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return
      if (child.type === Fragment) { walk((child.props as { children?: ReactNode }).children); return }
      if (child.type === 'option') {
        const props = child.props as { value?: string | number; disabled?: boolean; children?: ReactNode }
        out.push({ value: props.value === undefined ? textOf(props.children) : String(props.value), label: textOf(props.children), disabled: props.disabled })
      } else if (child.type === 'optgroup') {
        walk((child.props as { children?: ReactNode }).children)
      }
    })
  }
  walk(children)
  return out
}

/**
 * Select kustom (listbox) — API SAMA dengan <select> native lama (props
 * SelectHTMLAttributes + label, children berupa <option>), jadi semua pemanggil
 * lama tetap jalan tanpa perubahan. Panel opsi dirender sebagai panel HTML
 * bertema di dalam halaman (bukan dropdown native).
 */
export const Select = ({ label, className = '', children, id, name, disabled, value, defaultValue, onChange, onBlur, onFocus, required, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) => {
  const options = collectOptions(children)
  const [internal, setInternal] = useState(() => defaultValue === undefined ? (options[0]?.value ?? '') : String(defaultValue))
  const controlled = value !== undefined
  const current = controlled ? String(value) : internal
  const selected = options.find((o) => o.value === current)
  const [open, setOpen] = useState(false)
  const [flipUp, setFlipUp] = useState(false)
  const [highlight, setHighlight] = useState(-1)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listId = useId()
  const typeRef = useRef('')
  const typeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const computeFlip = useCallback(() => {
    const el = triggerRef.current
    if (!el || typeof window === 'undefined' || typeof el.getBoundingClientRect !== 'function') { setFlipUp(false); return }
    const rect = el.getBoundingClientRect()
    const estHeight = Math.min(options.length, 8) * 36 + 12
    setFlipUp(rect.bottom + estHeight > window.innerHeight && rect.top > estHeight)
  }, [options.length])

  const commit = (v: string) => {
    if (!controlled) setInternal(v)
    setOpen(false)
    setHighlight(-1)
    if (onChange) {
      const synthetic = { target: { value: v, name: name ?? '' }, currentTarget: { value: v, name: name ?? '' } } as unknown as ChangeEvent<HTMLSelectElement>
      onChange(synthetic)
    }
  }

  const moveHighlight = (dir: 1 | -1) => {
    if (options.length === 0) return
    setHighlight((prev) => {
      let next = prev
      for (let i = 0; i < options.length; i += 1) {
        next = (next + dir + options.length) % options.length
        if (!options[next].disabled) return next
      }
      return prev
    })
  }

  useEffect(() => {
    if (!open) return
    computeFlip()
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && e.target instanceof Node && !containerRef.current.contains(e.target)) setOpen(false)
    }
    const onScroll = () => computeFlip()
    const onResize = () => computeFlip()
    document.addEventListener('mousedown', onDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open, computeFlip])

  useEffect(() => () => { if (typeTimer.current) clearTimeout(typeTimer.current) }, [])

  const onTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) {
        setOpen(true)
        const idx = options.findIndex((o) => o.value === current && !o.disabled)
        setHighlight(idx >= 0 ? idx : 0)
      } else {
        moveHighlight(e.key === 'ArrowDown' ? 1 : -1)
      }
      return
    }
    if (e.key === 'Home') { e.preventDefault(); if (!open) setOpen(true); setHighlight(options.findIndex((o) => !o.disabled)); return }
    if (e.key === 'End') { e.preventDefault(); if (!open) setOpen(true); setHighlight(options.length - 1 - [...options].reverse().findIndex((o) => !o.disabled)); return }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (open && highlight >= 0 && options[highlight] && !options[highlight].disabled) commit(options[highlight].value)
      else setOpen(true)
      return
    }
    if (e.key === 'Escape') { setOpen(false); return }
    if (e.key.length === 1) {
      typeRef.current += e.key.toLowerCase()
      if (typeTimer.current) clearTimeout(typeTimer.current)
      typeTimer.current = setTimeout(() => { typeRef.current = '' }, 800)
      const idx = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(typeRef.current))
      if (idx >= 0) { if (!open) setOpen(true); setHighlight(idx) }
    }
  }

  const selectId = id ?? (label ? `select-${label.replace(/\W+/g, '-').toLowerCase()}` : undefined)
  return (
    <label className={`block ${className}`}>
      {label && <span className="label">{label}</span>}
      <span ref={containerRef} className="relative block">
        <button
          ref={triggerRef}
          type="button"
          id={selectId}
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listId}
          aria-activedescendant={open && highlight >= 0 ? `${listId}-${highlight}` : undefined}
          aria-label={rest['aria-label'] as string | undefined}
          disabled={disabled}
          onClick={() => { if (!disabled) { setOpen((o) => !o); if (!open) setHighlight(options.findIndex((o) => o.value === current)) } }}
          onKeyDown={onTriggerKeyDown}
          onBlur={(e) => onBlur?.(e as unknown as React.FocusEvent<HTMLSelectElement>)}
          onFocus={(e) => onFocus?.(e as unknown as React.FocusEvent<HTMLSelectElement>)}
          className="input flex w-full items-center justify-between gap-2 !py-2.5 pr-9 text-left disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="min-w-0 flex-1 truncate text-slate-800">{selected?.label ?? ''}</span>
          <ChevronDown size={16} className={`absolute right-3 top-1/2 -translate-y-1/2 text-brand-500 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && !disabled && (
          <ul
            id={listId}
            role="listbox"
            aria-label={label ?? rest['aria-label'] as string | undefined}
            className={`absolute left-0 right-0 z-50 max-h-72 overflow-y-auto rounded-xl border border-brand-200 bg-white p-1.5 shadow-[0_12px_32px_-8px_rgba(94,20,46,0.35)] ${flipUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === current
              const isHighlighted = idx === highlight
              return (
                <li
                  key={`${opt.value}-${idx}`}
                  id={`${listId}-${idx}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={opt.disabled}
                  onMouseEnter={() => { if (!opt.disabled) setHighlight(idx) }}
                  onMouseDown={(e) => { e.preventDefault(); if (!opt.disabled) commit(opt.value) }}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${opt.disabled ? 'cursor-not-allowed text-slate-300' : isHighlighted ? 'bg-brand-500 text-white' : isSelected ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-700 hover:bg-brand-50'}`}
                >
                  <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                  {isSelected && <Check size={15} className={`shrink-0 ${isHighlighted ? 'text-white' : 'text-brand-600'}`} />}
                </li>
              )
            })}
            {options.length === 0 && <li className="px-3 py-2 text-sm text-slate-400">Tidak ada pilihan</li>}
          </ul>
        )}
      </span>
      {/* Input tersembunyi agar nilai ikut terkirim bila Select dipakai di dalam <form>. */}
      <input type="hidden" name={name} value={current} required={required} readOnly aria-hidden="true" tabIndex={-1} />
    </label>
  )
}

export const Toggle = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) => (
  <button type="button" onClick={() => onChange(!checked)} className="flex items-center gap-3 text-sm text-slate-700">
    <span className={`relative h-6 w-11 rounded-full transition ${checked ? 'bg-brand-500' : 'bg-slate-300'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </span>
    {label}
  </button>
)

export const Modal = ({ open, onClose, title, children, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string }) => {
  const titleId = useId()
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('keydown', onKey)
    return () => { if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('keydown', onKey) }
  }, [open, onClose])
  if (!open) return null
  const node = (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={`w-full ${width} max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h3 id={titleId} className="font-display text-lg font-bold">{title}</h3>
          <button autoFocus onClick={onClose} aria-label="Tutup" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
  // Modal di-portal ke <body> agar tidak terjebak di dalam container ber-overflow.
  if (typeof document !== 'undefined' && document.body && typeof createPortal === 'function') {
    try { return createPortal(node, document.body) } catch { return node }
  }
  return node
}

export const EmptyState = ({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center">
    {icon && <div aria-hidden="true" className="mb-3 text-slate-400">{icon}</div>}
    <p className="font-semibold text-slate-700">{title}</p>
    {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
)

export const StatCard = ({ label, value, sub, icon }: { label: string; value: string | number; sub?: string; icon?: ReactNode }) => (
  <Card className="flex items-center gap-4">
    {icon && <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">{icon}</div>}
    <div>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="font-display text-2xl font-bold text-slate-900">{value}</p>
      {sub && <p className="text-xs text-slate-400">{sub}</p>}
    </div>
  </Card>
)

export const Tabs = ({ tabs, active, onChange }: { tabs: { id: string; label: string; icon?: ReactNode }[]; active: string; onChange: (id: string) => void }) => (
  <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
    {tabs.map((tab) => (
      <button
        key={tab.id}
        onClick={() => onChange(tab.id)}
        className={`flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${active === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
      >
        {tab.icon}{tab.label}
      </button>
    ))}
  </div>
)

type ToastKind = 'success' | 'error' | 'info'
interface ToastItem { id: number; kind: ToastKind; message: string }
const ToastContext = createContext<(message: string, kind?: ToastKind) => void>(() => {})

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<ToastItem[]>([])
  const show = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = Date.now() + Math.random()
    setItems((prev) => [...prev, { id, kind, message }])
    setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 3500)
  }, [])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="fixed bottom-[calc(var(--nav-h)+1rem+env(safe-area-inset-bottom,0px))] right-4 z-[60] flex w-[min(360px,90vw)] flex-col gap-2 sm:bottom-5 sm:right-5">
        {items.map((item) => (
          <div key={item.id} className="animate-in flex items-start gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-xl">
            {item.kind === 'success' && <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-400" />}
            {item.kind === 'error' && <XCircle size={18} className="mt-0.5 shrink-0 text-rose-400" />}
            {item.kind === 'info' && <Info size={18} className="mt-0.5 shrink-0 text-blue-400" />}
            <span className="flex-1">{item.message}</span>
            <button aria-label="Tutup notifikasi" onClick={() => setItems((prev) => prev.filter((i) => i.id !== item.id))} className="text-slate-400 hover:text-white"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
