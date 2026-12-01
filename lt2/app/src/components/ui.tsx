import { createContext, useCallback, useContext, useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { CheckCircle2, Info, X, XCircle } from 'lucide-react'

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

export const Select = ({ label, className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) => (
  <label className="block">
    {label && <span className="label">{label}</span>}
    <select className={`input ${className}`} {...props}>{children}</select>
  </label>
)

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
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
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
