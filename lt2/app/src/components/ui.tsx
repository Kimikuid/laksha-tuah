import { Children, createContext, isValidElement, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type ChangeEvent as ReactChangeEvent, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Copy, Info, KeyRound, X, XCircle } from 'lucide-react'
import { handleImgError } from '../features/public/imgFallback'
import { useLocation } from 'react-router-dom'
import { parseDeepLink, tabAwalDariUrl } from '../lib/deepLink'

/** Deep-link fokus: scroll ke elemen `data-fokus="<id>"` lalu sorot
 *  sebentar (ring emas) supaya mata langsung ketemu tempatnya. */
export const useFokusSorot = (fokus?: string) => {
  useEffect(() => {
    if (!fokus || typeof document === 'undefined') return
    const t = setTimeout(() => {
      const el = document.querySelector(`[data-fokus="${CSS.escape(fokus)}"]`)
      if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.classList.add('fokus-sorot')
      setTimeout(() => el.classList.remove('fokus-sorot'), 2600)
    }, 350)
    return () => clearTimeout(t)
  }, [fokus])
}

/** Tab PanelTabs yang mengikuti parameter `tab` di URL (deep-link
 *  Wizard Setup): tab awal dari URL, dan bila parameter berubah saat
 *  halaman sudah terbuka tab ikut berganti. Tanpa parameter valid,
 *  tab bawaan halaman; ketuk manual tetap bebas. */
export const useTabDariUrl = <T extends string>(valid: readonly T[], fallback: T) => {
  const location = useLocation()
  const [tab, setTab] = useState<T>(() => tabAwalDariUrl(location.search, valid, fallback))
  const tabParam = parseDeepLink(location.search).tab
  useEffect(() => {
    if (tabParam && (valid as readonly string[]).includes(tabParam)) setTab(tabParam as T)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam])
  return [tab, setTab] as const
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'dark' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
}

export const Button = ({ variant = 'primary', size = 'md', className = '', children, ...props }: BtnProps) => {
  const styles = { primary: 'btn-primary', dark: 'btn-dark', ghost: 'btn-ghost', danger: 'btn-danger' }
  return (
    <button className={`btn ${styles[variant]} ${size === 'sm' ? 'px-3 py-1.5 text-xs' : ''} ${className}`} {...props}>
      {children}
    </button>
  )
}

export const Card = ({ children, className = '', dense = false }: { children: ReactNode; className?: string; dense?: boolean }) => (
  <div className={`card ${dense ? 'p-3' : 'p-3.5 sm:p-5'} ${className}`}>{children}</div>
)

export const SectionTitle = ({ title, subtitle, action, dense = false }: { title: string; subtitle?: string; action?: ReactNode; dense?: boolean }) => (
  <div className={`${dense ? 'mb-2' : 'mb-2.5 sm:mb-4'} flex flex-wrap items-end justify-between gap-2 sm:gap-3`}>
    <div className="min-w-[min(100%,220px)] flex-1">
      <h2 className={`break-words font-display font-bold text-slate-900 ${dense ? 'text-[15px] sm:text-base' : 'text-base sm:text-xl'}`}>{title}</h2>
      {subtitle && <p className={`mt-0.5 break-words leading-relaxed text-slate-500 ${dense ? 'text-[11px]' : 'text-[11px] sm:text-sm'}`}>{subtitle}</p>}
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

export const ConfirmDialog = ({ open, title, message, confirmLabel = 'Ya, lanjutkan', onConfirm, onClose, danger = false, children, confirmDisabled = false }: { open: boolean; title: string; message: string; confirmLabel?: string; onConfirm: () => void; onClose: () => void; danger?: boolean; children?: ReactNode; confirmDisabled?: boolean }) => (
  <Modal open={open} onClose={onClose} title={title}>
    <p className="text-[13px] leading-relaxed text-slate-600 sm:text-sm">{message}</p>
    {children}
    <div className="mt-4 flex justify-end gap-2 sm:mt-6">
      <Button variant="ghost" onClick={onClose}>Batal</Button>
      <Button variant={danger ? 'danger' : 'primary'} disabled={confirmDisabled} onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</Button>
    </div>
  </Modal>
)

export const Input = ({ label, hint, error, className = '', id, ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string; error?: string }) => {
  const inputId = id ?? (label ? `field-${label.replace(/\W+/g, '-').toLowerCase()}` : undefined)
  return (
    <label className="block">
      {label && <span className="label">{label}</span>}
      <input id={inputId} aria-invalid={!!error} aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined} className={`input ${error ? 'border-rose-400 ring-2 ring-rose-100' : ''} ${className}`} {...props} />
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

/* ===== Dropdown buatan (listbox kustom) =====
   Pengganti <select> bawaan browser untuk SEMUA pemilih utama aplikasi.
   Daftar opsi pada <select> asli dirender OS/browser di luar halaman,
   jadi tidak bisa diwarnai tema; di sini daftar opsi adalah panel HTML
   yang dirender lewat portal ke <body> (kelas .dropdown-panel /
   .dropdown-item di theme.css) sehingga tampilannya menyatu penuh
   dengan tema Laksha: panel membulat berbayang marun, opsi terpilih
   bercentang + latar brand-50, sorotan keyboard marun.
   API dipertahankan persis seperti <select> lama — pemanggil tetap
   menulis value + onChange yang membaca e.target.value dan <option>
   sebagai anak — jadi tidak ada titik pemakaian yang berubah.
   Perilaku: klik di luar / Escape menutup, panel mengikuti pemicu saat
   halaman bergeser, panah Atas/Bawah + Home/End menavigasi, Enter/
   Spasi memilih, ketikan huruf melompat ke opsi berawalan sama. */
interface ParsedOption { value: string; label: string; disabled: boolean }

const flattenOptionText = (node: ReactNode): string => {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(flattenOptionText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return flattenOptionText(node.props.children)
  return ''
}

export const Select = ({ label, className = '', children, value, onChange, disabled = false, id, 'aria-label': ariaLabel }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) => {
  const baseId = useId()
  const selectId = id ?? baseId
  const options = useMemo<ParsedOption[]>(() => {
    const out: ParsedOption[] = []
    Children.forEach(children, (child) => {
      if (!isValidElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>(child)) return
      if (child.type !== 'option') return
      const text = flattenOptionText(child.props.children)
      out.push({
        // Sama seperti <select> asli: tanpa value eksplisit, nilai opsi
        // adalah teksnya; nilai angka selalu menjadi string.
        value: child.props.value !== undefined ? String(child.props.value) : text,
        label: text,
        disabled: !!child.props.disabled,
      })
    })
    return out
  }, [children])

  const selectedIndex = useMemo(() => {
    const idx = options.findIndex((o) => o.value === String(value ?? ''))
    return idx >= 0 ? idx : 0
  }, [options, value])
  const selected = options[selectedIndex]

  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const typeaheadRef = useRef<{ buf: string; at: number }>({ buf: '', at: 0 })
  const suppressClickRef = useRef(false)

  const place = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    if (r.bottom < 0 || r.top > window.innerHeight) { setOpen(false); return }
    const width = Math.max(r.width, 160)
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    const estH = Math.min(options.length * 44 + 12, 296)
    const above = r.bottom + estH + 8 > window.innerHeight && r.top - estH - 8 > 0
    setPos(above ? { bottom: window.innerHeight - r.top + 6, left, width } : { top: r.bottom + 6, left, width })
  }, [options.length])

  // Sorotan tidak boleh melewati daftar opsi yang berubah saat panel terbuka.
  useEffect(() => {
    setHighlight((h) => Math.max(0, Math.min(h, options.length - 1)))
  }, [options.length])

  // Opsi yang disorot selalu terlihat: pada daftar panjang, panel
  // menggulir opsi sorotan ke dalam pandangan (saat panel dibuka
  // maupun saat sorotan berpindah lewat keyboard/ketikan).
  useEffect(() => {
    if (!open) return
    const items = panelRef.current?.querySelectorAll('[role="option"]')
    items?.[highlight]?.scrollIntoView({ block: 'nearest' })
  }, [open, highlight])

  // Panel mengikuti pemicu saat area konten/modal bergeser atau layar
  // berubah ukuran; ketukan di luar pemicu & panel menutupnya.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return
      setOpen(false)
    }
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    document.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open, place])

  const openPanel = () => {
    if (disabled) return
    setHighlight(selectedIndex)
    place()
    setOpen(true)
  }

  const pick = (opt: ParsedOption | undefined) => {
    if (!opt || opt.disabled) return
    setOpen(false)
    triggerRef.current?.focus()
    if (onChange && opt.value !== String(value ?? '')) {
      // Peristiwa sintetis berbentuk sama dengan onChange <select> asli:
      // semua pemanggil hanya membaca e.target.value.
      const ev = { target: { value: opt.value }, currentTarget: { value: opt.value } } as unknown as ReactChangeEvent<HTMLSelectElement>
      onChange(ev)
    }
  }

  const moveHighlight = (dir: 1 | -1) => {
    setHighlight((h) => {
      let next = h
      for (let i = 0; i < options.length; i++) {
        next = (next + dir + options.length) % options.length
        if (!options[next]?.disabled) break
      }
      return next
    })
  }

  const onTriggerClick = () => {
    // Klik sintetis sisa penekanan Enter/Spasi yang sudah memilih opsi
    // lewat keydown tidak boleh membuka panel lagi.
    if (suppressClickRef.current) { suppressClickRef.current = false; return }
    if (open) setOpen(false)
    else openPanel()
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openPanel() }
      return
    }
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); moveHighlight(1); break
      case 'ArrowUp': e.preventDefault(); moveHighlight(-1); break
      case 'Home': e.preventDefault(); setHighlight(Math.max(0, options.findIndex((o) => !o.disabled))); break
      case 'End': e.preventDefault(); setHighlight(options.map((o) => !o.disabled).lastIndexOf(true)); break
      case 'Enter':
      case ' ':
        e.preventDefault()
        suppressClickRef.current = true
        pick(options[highlight])
        break
      case 'Escape': e.preventDefault(); setOpen(false); break
      case 'Tab': setOpen(false); break
      default:
        if (e.key.length === 1) {
          const now = Date.now()
          const buf = now - typeaheadRef.current.at > 700 ? e.key.toLowerCase() : typeaheadRef.current.buf + e.key.toLowerCase()
          typeaheadRef.current = { buf, at: now }
          const idx = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(buf))
          if (idx >= 0) setHighlight(idx)
        }
    }
  }

  return (
    <div className="block min-w-0">
      {label && <span className="label" id={`${selectId}-label`} onClick={() => triggerRef.current?.focus()}>{label}</span>}
      <button
        ref={triggerRef}
        type="button"
        id={selectId}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${selectId}-listbox` : undefined}
        aria-activedescendant={open ? `${selectId}-opt-${highlight}` : undefined}
        aria-label={ariaLabel}
        aria-labelledby={!ariaLabel && label ? `${selectId}-label` : undefined}
        onClick={onTriggerClick}
        onKeyDown={onKeyDown}
        className={`input select-trigger ${className}`}
      >
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? ''}</span>
        <ChevronDown size={16} className={`shrink-0 text-brand-700 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && pos && createPortal(
        <div
          ref={panelRef}
          id={`${selectId}-listbox`}
          role="listbox"
          aria-label={ariaLabel ?? label}
          className="dropdown-panel animate-pop fit-scroll fixed z-[80] overflow-y-auto"
          style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, maxHeight: 288 }}
        >
          {options.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-slate-400">Tidak ada pilihan</p>
          ) : options.map((opt, i) => (
            <button
              key={`${opt.value}-${i}`}
              type="button"
              role="option"
              id={`${selectId}-opt-${i}`}
              aria-selected={i === selectedIndex}
              disabled={opt.disabled}
              data-active={i === selectedIndex}
              onClick={() => pick(opt)}
              onMouseEnter={() => setHighlight(i)}
              className={`dropdown-item ${i === highlight && i !== selectedIndex ? 'bg-brand-50/70' : ''} ${opt.disabled ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">{opt.label}</span>
              {i === selectedIndex && <Check size={14} className="shrink-0 text-brand-600" />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  )
}

export const Toggle = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) => (
  <button type="button" onClick={() => onChange(!checked)} aria-pressed={checked} className="flex items-center gap-3 text-sm text-slate-700">
    <span className={`relative h-6 w-11 shrink-0 rounded-full shadow-inner transition-colors duration-300 ${checked ? 'bg-brand-500' : 'bg-slate-300'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-300 ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </span>
    {label}
  </button>
)

export const Modal = ({ open, onClose, title, children, width = 'max-w-lg', fillHeight = false, fullScreen = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string; fillHeight?: boolean; fullScreen?: boolean }) => {
  const titleId = useId()
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  // Portal ke <body>: modal dirender dari dalam <main> yang punya konteks
  // tumpuk sendiri (animasi halaman), sehingga tanpa portal bilah navigasi
  // bawah ikut menimpa bagian bawah popup. Di level body, lapisan modal
  // menutupi seluruh layar termasuk navbar — seperti modal pada umumnya.
  // fillHeight: panel hampir setinggi layar dan berlayout kolom (header
  // tetap, isi mengisi sisa ruang) — dipakai editor layar penuh; isi yang
  // mengatur scroll-nya sendiri, bukan panel.
  // fullScreen (§B10, 2026-12-10): panel menutupi SELURUH layar
  // (h-[100dvh], tanpa radius/margin) — dipakai editor Frame Peserta +
  // editor lama supaya enak diedit di HP; portal ke body menutupi navbar
  // bawah, jadi tombol/nav tidak tertutup panel — panelnya sendiri yang
  // membawa header + tombol simpan di dalam layar.
  return createPortal(
    <div className={`animate-fade fixed inset-0 z-50 flex bg-brand-900/50 ${fullScreen ? 'items-stretch justify-center' : 'items-end justify-center sm:items-center sm:p-4'}`} onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={`animate-modal fit-scroll w-full ${fullScreen ? 'flex h-[100dvh] max-w-none flex-col overflow-hidden rounded-none bg-white p-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] shadow-2xl sm:p-4' : `${width} ${fillHeight ? 'flex h-[92dvh] flex-col overflow-hidden' : 'max-h-[92dvh] overflow-y-auto'} rounded-t-[1.75rem] bg-white p-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] shadow-2xl sm:rounded-3xl sm:p-6`}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex shrink-0 items-start justify-between gap-2 sm:mb-5">
          <h3 id={titleId} className="min-w-0 break-words font-display text-base font-bold [overflow-wrap:anywhere] sm:text-lg">{title}</h3>
          <button autoFocus onClick={onClose} aria-label="Tutup" className="app-press shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-brand-50 hover:text-brand-700"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/**
 * Panel kode pemulihan sekali tampil: kode besar monospace + tombol salin +
 * peringatan bahwa kode tidak akan ditampilkan lagi. Kode hanya hidup di
 * memori komponen pemanggil — tidak pernah disimpan ke localStorage/state
 * aplikasi. Pemanggil yang memutuskan wadahnya (kartu login / Modal Akun).
 */
export const RecoveryCodeDisplay = ({ code, note, doneLabel = 'Saya sudah menyimpannya', onDone }: { code: string; note: string; doneLabel?: string; onDone: () => void }) => {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch { /* perangkat tanpa clipboard — kode tetap terlihat di layar */ }
  }
  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 rounded-xl bg-gold-50 p-3 text-xs leading-relaxed text-gold-900">
        <KeyRound size={15} className="mt-0.5 shrink-0" />
        <span>{note}</span>
      </p>
      <div className="rounded-2xl border-2 border-dashed border-gold-300 bg-white p-4 text-center">
        <p className="label">Kode pemulihan Anda</p>
        <p className="mt-1 break-words font-mono text-xl font-bold tracking-wider text-slate-900 [overflow-wrap:anywhere]">{code}</p>
        <button
          type="button"
          onClick={() => void copy()}
          className={`app-press mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${copied ? 'bg-emerald-500 text-white' : 'bg-brand-50 text-brand-700 hover:bg-brand-100'}`}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Kode tersalin' : 'Salin kode'}
        </button>
      </div>
      <Button className="w-full" onClick={onDone}>{doneLabel}</Button>
    </div>
  )
}

export const EmptyState = ({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-alt)]/50 px-4 py-7 text-center sm:px-6 sm:py-10">
    {icon && <div aria-hidden="true" className="mb-2 text-slate-400">{icon}</div>}
    <p className="text-sm font-semibold text-slate-700 sm:text-base">{title}</p>
    {description && <p className="mt-1 max-w-sm text-xs text-slate-500 sm:text-sm">{description}</p>}
    {action && <div className="mt-3">{action}</div>}
  </div>
)

/** Angka statistik: menghitung naik dari 0 hanya saat pertama tampil.
 *  Bila nilainya berubah belakangan (mis. hidrasi GAS / refresh mengganti
 *  statistik), langsung tampilkan nilai baru — tanpa menghitung ulang dari
 *  0, supaya angka total hadiah tidak berkedip dan sempat terlihat salah
 *  (m10; dulu total Rp 425.000 teramati menghitung naik dari 0 di tiap
 *  kunjungan Beranda). */
export function AnimatedNumber({ value, format }: { value: number; format?: (n: number) => string }) {
  const [display, setDisplay] = useState(0)
  const frame = useRef<number>(0)
  const animatedOnceRef = useRef(false)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value)
      animatedOnceRef.current = true
      return
    }
    // Nilai berubah setelah animasi pertama (hidrasi/refresh): tampilkan
    // langsung, jangan animasikan ulang dari 0.
    if (animatedOnceRef.current) {
      setDisplay(value)
      return
    }
    animatedOnceRef.current = true
    // Titik awal diambil dari cap waktu frame pertama (bukan performance.now
    // di luar rAF): kedua jam bisa berbeda di tab latar/perangkat lambat,
    // yang dulu membuat progres negatif dan angka tampil kacau. Progres
    // selalu dijepit 0..1 dan hasil akhir persis `value`.
    let start: number | null = null
    const duration = 750
    const tick = (t: number) => {
      if (start === null) start = t
      const p = Math.min(1, Math.max(0, (t - start) / duration))
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(p >= 1 ? value : Math.min(value, Math.max(0, Math.round(value * eased))))
      if (p < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [value])
  return <>{format ? format(display) : display.toLocaleString('id-ID')}</>
}

export const StatCard = ({ label, value, sub, icon, animate = false }: { label: string; value: string | number; sub?: string; icon?: ReactNode; animate?: boolean }) => (
  <Card className="flex items-center gap-2.5 p-2.5 sm:gap-3 sm:p-5">
    {icon && <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 sm:h-11 sm:w-11 sm:rounded-xl">{icon}</div>}
    <div className="min-w-0">
      <p className="text-[10px] font-medium leading-tight text-slate-500 sm:text-xs">{label}</p>
      <p className="font-display text-lg font-bold leading-tight text-slate-900 sm:text-2xl">
        {animate && typeof value === 'number' ? <AnimatedNumber value={value} /> : value}
      </p>
      {sub && <p className="text-[10px] leading-tight text-slate-400 sm:text-xs">{sub}</p>}
    </div>
  </Card>
)

export interface LightboxImage { src: string; alt: string; caption?: string }

/** Penampil foto layar penuh: geser / panah / keyboard, dengan penghitung posisi. */
export function Lightbox({ images, index, onClose, onIndex }: { images: LightboxImage[]; index: number | null; onClose: () => void; onIndex: (i: number) => void }) {
  const touchX = useRef<number | null>(null)
  const count = images.length
  const go = useCallback((dir: number) => {
    if (index === null || count === 0) return
    onIndex((index + dir + count) % count)
  }, [index, count, onIndex])

  useEffect(() => {
    if (index === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [index, onClose, go])

  if (index === null || count === 0) return null
  const current = images[Math.min(index, count - 1)]
  if (!current) return null
  // Portal ke <body> (pola yang sama dengan Modal di atas): Lightbox
  // dirender dari dalam <main> yang punya konteks tumpuk sendiri (animasi
  // halaman), sehingga tanpa portal bilah navigasi bawah ikut menimpa
  // overlay dan caption.
  return createPortal(
    <div
      className="animate-fade fixed inset-0 z-[100] flex flex-col bg-slate-950/95 backdrop-blur-sm"
      role="dialog" aria-modal="true" aria-label="Pratinjau foto"
      onClick={onClose}
      onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current
        if (Math.abs(dx) > 48) go(dx < 0 ? 1 : -1)
        touchX.current = null
      }}
    >
      <div className="flex items-center justify-between px-4 pb-[env(safe-area-inset-top,0px)] pt-4 text-white">
        <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">{Math.min(index, count - 1) + 1} / {count}</span>
        <button onClick={onClose} aria-label="Tutup pratinjau" className="app-press flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"><X size={18} /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-2" onClick={(e) => e.stopPropagation()}>
        {/* m8: foto gagal muat di Lightbox menampilkan placeholder, bukan rusak. */}
        <img key={current.src} src={current.src} alt={current.alt} onError={handleImgError} className="animate-zoom max-h-full max-w-full rounded-xl object-contain shadow-2xl" />
        {count > 1 && (
          <>
            <button onClick={() => go(-1)} aria-label="Foto sebelumnya" className="app-press absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/25"><ChevronLeft size={20} /></button>
            <button onClick={() => go(1)} aria-label="Foto berikutnya" className="app-press absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/25"><ChevronRight size={20} /></button>
          </>
        )}
      </div>
      {current.caption && <p className="px-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] text-center text-sm font-medium text-white/85">{current.caption}</p>}
    </div>,
    document.body,
  )
}

/** Akordeon tanya-jawab: satu panel terbuka, transisi tinggi mulus. */
export function Accordion({ items }: { items: { title: string; content: ReactNode }[] }) {
  const [openIdx, setOpenIdx] = useState<number | null>(0)
  return (
    <div className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-white">
      {items.map((item, i) => {
        const open = openIdx === i
        return (
          <div key={item.title}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenIdx(open ? null : i)}
              className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors duration-200 md:px-4 md:py-3 ${open ? 'bg-brand-50/70' : 'hover:bg-brand-50/40'}`}
            >
              <span className={`text-xs font-bold leading-snug md:text-sm ${open ? 'text-brand-800' : 'text-slate-800'}`}>{item.title}</span>
              <ChevronDown size={16} className={`shrink-0 transition-transform duration-300 ${open ? 'rotate-180 text-brand-600' : 'text-slate-400'}`} />
            </button>
            <div className="acc-panel" data-open={open}>
              <div className="acc-inner">
                <div className="px-3 pb-3 text-[11px] leading-relaxed text-slate-600 md:px-4 md:text-[13px]">{item.content}</div>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export const Tabs = ({ tabs, active, onChange }: { tabs: { id: string; label: string; icon?: ReactNode; count?: number }[]; active: string; onChange: (id: string) => void }) => (
  <div className="no-scrollbar mb-2.5 flex gap-1 overflow-x-auto rounded-xl bg-[var(--surface-alt)] p-1" role="tablist">
    {tabs.map((tab) => {
      const isActive = active === tab.id
      return (
        <button
          key={tab.id}
          role="tab"
          aria-selected={isActive}
          onClick={() => onChange(tab.id)}
          className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors duration-200 active:scale-[0.97] sm:px-4 sm:py-2 sm:text-sm ${isActive ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-500 hover:bg-white/60 hover:text-slate-800'}`}
        >
          {tab.icon}{tab.label}
          {typeof tab.count === 'number' && (
            <span className={`animate-pop rounded-full px-1.5 py-px text-[10px] font-bold leading-tight ${isActive ? 'bg-brand-500 text-white' : 'bg-slate-200 text-slate-500'}`}>{tab.count}</span>
          )}
        </button>
      )
    })}
  </div>
)


/** Bilah tab panel lengket (pola Panel Penjurian, dipakai halaman
 *  berpanel banyak): ikon + label + badge sisa kerja, lengket di atas
 *  saat scroll. Panel pemakai tetap ter-mount (hidden) supaya keadaan
 *  tidak reset saat pindah tab. */
export interface PanelTabDef { id: string; label: string; icon: React.ComponentType<{ size?: number | string }>; badge?: string; hint?: string }
export const PanelTabs = ({ tabs, active, onChange, ariaLabel }: { tabs: PanelTabDef[]; active: string; onChange: (id: string) => void; ariaLabel: string }) => (
  <div className="sticky top-0 z-30 -mx-1 bg-[var(--canvas)]/95 px-1 py-1.5 backdrop-blur-sm">
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} role="tablist" aria-label={ariaLabel}>
      {tabs.map((t) => {
        const isActive = active === t.id
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-pressed={isActive}
            aria-label={`Tab ${t.label}`}
            onClick={() => onChange(t.id)}
            className={`app-press relative flex flex-col items-center gap-0.5 rounded-2xl border px-1 py-2.5 transition ${isActive ? 'border-brand-700 bg-brand-700 text-white shadow-sm' : 'border-[var(--line)] bg-white text-slate-600'}`}
          >
            <t.icon size={18} />
            <span className="text-[11px] font-bold leading-none">{t.label}</span>
            {t.hint && <span className={`hidden text-[9px] leading-tight sm:block ${isActive ? 'text-brand-100' : 'text-slate-400'}`}>{t.hint}</span>}
            {t.badge && (
              <span className={`absolute right-1 top-1 min-w-[18px] rounded-full px-1 py-0.5 text-center text-[9px] font-black leading-none ${isActive ? 'bg-gold-400 text-gold-900' : 'bg-brand-50 text-brand-700'}`}>{t.badge}</span>
            )}
          </button>
        )
      })}
    </div>
  </div>
)

type ToastKind = 'success' | 'error' | 'info'
interface ToastItem { id: number; kind: ToastKind; message: string; onClick?: () => void }
const ToastContext = createContext<(message: string, kind?: ToastKind, onClick?: () => void) => void>(() => {})

/** Maksimum toast bertumpuk; yang tertua digeser keluar. */
const MAX_TOASTS = 4

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<ToastItem[]>([])
  const timersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>())
  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id)
    if (timer) clearTimeout(timer)
    timersRef.current.delete(id)
    setItems((prev) => prev.filter((i) => i.id !== id))
  }, [])
  const show = useCallback((message: string, kind: ToastKind = 'success', onClick?: () => void) => {
    const duration = onClick ? 8000 : 3500
    setItems((prev) => {
      // Dedupe toast identik (temuan audit: "1 aset peserta gagal dibuat"
      // menumpuk 5–6 salinan): pesan+jenis yang sama dan masih tampil
      // tidak ditambah lagi — cukup segarkan timer + aksi ketuknya.
      const existing = prev.find((i) => i.message === message && i.kind === kind)
      if (existing) {
        const old = timersRef.current.get(existing.id)
        if (old) clearTimeout(old)
        timersRef.current.set(existing.id, setTimeout(() => dismiss(existing.id), duration))
        return prev.map((i) => (i.id === existing.id ? { ...i, onClick } : i))
      }
      const id = Date.now() + Math.random()
      timersRef.current.set(id, setTimeout(() => dismiss(id), duration))
      const next = [...prev, { id, kind, message, onClick }]
      // Batasi tumpukan: buang yang tertua (timer-nya ikut dibersihkan).
      while (next.length > MAX_TOASTS) {
        const dropped = next.shift() as ToastItem
        const timer = timersRef.current.get(dropped.id)
        if (timer) clearTimeout(timer)
        timersRef.current.delete(dropped.id)
      }
      return next
    })
  }, [dismiss])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="fixed bottom-[calc(var(--nav-h)+1rem+env(safe-area-inset-bottom,0px))] right-4 z-[60] flex w-[min(360px,90vw)] flex-col gap-2 sm:bottom-5 sm:right-5 print:hidden">
        {items.map((item) => (
          <div
            key={item.id}
            role={item.onClick ? 'button' : undefined}
            tabIndex={item.onClick ? 0 : undefined}
            onClick={item.onClick ? () => { item.onClick?.(); dismiss(item.id) } : undefined}
            onKeyDown={item.onClick ? (e) => { if (e.key === 'Enter') { item.onClick?.(); dismiss(item.id) } } : undefined}
            className={`animate-in flex items-start gap-3 rounded-xl bg-brand-900 px-4 py-3 text-sm text-white shadow-xl ${item.onClick ? 'cursor-pointer' : ''}`}
          >
            {item.kind === 'success' && <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-400" />}
            {item.kind === 'error' && <XCircle size={18} className="mt-0.5 shrink-0 text-rose-400" />}
            {item.kind === 'info' && <Info size={18} className="mt-0.5 shrink-0 text-blue-400" />}
            <span className="flex-1">{item.message}</span>
            <button aria-label="Tutup notifikasi" onClick={(e) => { e.stopPropagation(); dismiss(item.id) }} className="text-slate-400 hover:text-white"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
