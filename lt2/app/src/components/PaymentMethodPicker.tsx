import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, Download, Landmark, Maximize2, QrCode, Search, Wallet, X } from 'lucide-react'
import { Button, Lightbox } from './ui'
import { qrisImageSrc } from '../lib/assetStore'
import { normalizePaymentMethodType, paymentMethodTypeLabel } from '../lib/paymentMethod'
import { rupiah } from '../lib/utils'
import type { PaymentMethodType } from '../types'

/**
 * Pemilih metode pembayaran bersama (Daftar + upgrade paket di Cek
 * Status) — satu tampilan, satu perilaku:
 * - kartu radio ringkas, yang terpilih jelas bercentang;
 * - QRIS terpilih: gambar ketuk = perbesar, tombol Unduh QRIS (peserta
 *   di HP yang sama tidak bisa scan layarnya sendiri — simpan gambar
 *   lalu scan dari galeri di aplikasi bank/e-wallet), nominal + salin;
 * - DANA/BNI terpilih: nomor besar + Salin nomor, nominal + salin.
 */

export interface PickerPaymentMethod {
  id: string
  /** kind/type mentah dari server/state; dinormalisasi di sini. */
  kind: unknown
  label: string
  accountNumber?: string
  accountName?: string
  qrisImageKey?: string
  /** Urutan tampil yang diatur Owner (kecil = lebih dulu). */
  sortOrder?: number
}

export interface NormalizedPickerMethod extends PickerPaymentMethod { type: PaymentMethodType; index: number }

const GROUP_ORDER: PaymentMethodType[] = ['QRIS', 'EWALLET', 'TRANSFER']
export const PAYMENT_GROUP_LABEL: Record<PaymentMethodType, string> = {
  QRIS: 'QRIS', EWALLET: 'E-Wallet', TRANSFER: 'Transfer Bank',
}

/** Normalisasi + urutkan sesuai sortOrder Owner (stabil untuk seri). */
export const normalizePickerMethods = (methods: PickerPaymentMethod[]): NormalizedPickerMethod[] =>
  methods
    .map((m, index) => ({ ...m, index, type: normalizePaymentMethodType(m.kind, m.label) }))
    .sort((a, b) => (a.sortOrder ?? a.index + 1) - (b.sortOrder ?? b.index + 1) || a.index - b.index)

/** Kelompokkan per jenis; urutan Owner dihormati di dalam kelompok. */
export const groupPickerMethods = (methods: NormalizedPickerMethod[]) =>
  GROUP_ORDER
    .map((type) => ({ type, label: PAYMENT_GROUP_LABEL[type], methods: methods.filter((m) => m.type === type) }))
    .filter((g) => g.methods.length > 0)

/** Cari metode: label, jenis, nomor, nama pemilik (tanpa peka huruf). */
export const filterPickerMethods = (methods: NormalizedPickerMethod[], query: string) => {
  const q = query.trim().toLowerCase()
  if (!q) return methods
  return methods.filter((m) => [m.label, PAYMENT_GROUP_LABEL[m.type], paymentMethodTypeLabel(m.type), m.accountNumber ?? '', m.accountName ?? '']
    .join(' ').toLowerCase().includes(q))
}

const TYPE_ICON: Record<PaymentMethodType, typeof QrCode> = {
  QRIS: QrCode,
  TRANSFER: Landmark,
  EWALLET: Wallet,
}

/** Salin teks: Clipboard API, cadangan textarea untuk browser lama. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* jatuh ke cadangan di bawah */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export const qrisDownloadFileName = (url: string, label: string): string => {
  const ext = /\.(png|jpe?g|webp)(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase().replace('jpeg', 'jpg') ?? 'jpg'
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'qris'
  return `${slug}.${ext}`
}

/** Unduh gambar QRIS; bila fetch gagal, buka gambar di tab baru. */
export async function downloadQrisImage(url: string, label: string): Promise<boolean> {
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(String(res.status))
    const blob = await res.blob()
    const objectUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = objectUrl
    a.download = qrisDownloadFileName(url, label)
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(objectUrl), 4000)
    return true
  } catch {
    try {
      window.open(url, '_blank', 'noopener')
      return true
    } catch {
      return false
    }
  }
}

function CopyButton({ text, label, copiedLabel = 'Tersalin', ariaLabel }: {
  text: string
  label: string
  copiedLabel?: string
  ariaLabel?: string
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const onCopy = async () => {
    const ok = await copyTextToClipboard(text)
    setState(ok ? 'copied' : 'failed')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 2000)
  }
  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={() => void onCopy()}
      aria-label={ariaLabel ?? label}
      className={state === 'copied' ? '!bg-emerald-500 !text-white' : undefined}
    >
      {state === 'copied' ? <Check size={13} /> : <Copy size={13} />}
      {state === 'copied' ? copiedLabel : state === 'failed' ? 'Gagal menyalin' : label}
    </Button>
  )
}

export function PaymentMethodPicker({ methods, selectedId, onSelect, amount, amountLabel = 'Nominal transfer', ariaLabel = 'Metode pembayaran' }: {
  methods: PickerPaymentMethod[]
  selectedId: string
  onSelect: (id: string) => void
  amount: number
  amountLabel?: string
  ariaLabel?: string
}) {
  const normalized = normalizePickerMethods(methods)
  const selected = normalized.find((m) => m.id === selectedId) ?? normalized[0]
  const many = normalized.length > 4
  const searchable = normalized.length > 6
  const [query, setQuery] = useState('')
  const [openGroups, setOpenGroups] = useState<Partial<Record<PaymentMethodType, boolean>>>({})
  const [qrisUrls, setQrisUrls] = useState<Record<string, string>>({})
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const qrisKeys = normalized.filter((m) => m.type === 'QRIS' && m.qrisImageKey).map((m) => `${m.id}:${m.qrisImageKey}`).join('|')

  useEffect(() => {
    let alive = true
    void Promise.all(normalized.filter((m) => m.type === 'QRIS' && m.qrisImageKey).map(async (m) => {
      const url = await qrisImageSrc(m.qrisImageKey)
      return url ? [m.id, url] as const : null
    })).then((pairs) => {
      if (alive) setQrisUrls(Object.fromEntries(pairs.filter(Boolean) as [string, string][]))
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrisKeys])

  // Kelompok metode terpilih selalu terbuka agar pilihan terlihat.
  const selectedType = selected?.type
  useEffect(() => {
    if (selectedType) setOpenGroups((g) => (g[selectedType] ? g : { ...g, [selectedType]: true }))
  }, [selectedType])

  if (!selected) return null
  const selectedQrisUrl = selected.type === 'QRIS' ? qrisUrls[selected.id] : undefined
  const amountText = String(Math.max(0, Math.round(amount)))
  const visible = searchable ? filterPickerMethods(normalized, query) : normalized
  const groups = groupPickerMethods(visible)
  const searching = searchable && query.trim().length > 0

  const onDownload = async () => {
    if (!selectedQrisUrl || downloading) return
    setDownloading(true)
    await downloadQrisImage(selectedQrisUrl, selected.label)
    setDownloading(false)
  }

  const renderMethod = (m: NormalizedPickerMethod) => {
    const active = selected.id === m.id
    const Icon = TYPE_ICON[m.type]
    return (
      <button
        key={m.id}
        type="button"
        role="radio"
        aria-checked={active}
        onClick={() => onSelect(m.id)}
        className={`app-press flex w-full items-center gap-2.5 rounded-xl border-2 px-2.5 text-left transition-colors duration-200 ${many ? 'min-h-11 py-1.5' : 'py-2'} ${active ? 'border-brand-700 bg-brand-50 shadow-[0_6px_16px_-10px_rgba(94,20,46,0.5)]' : 'border-[var(--line)] bg-white/70 hover:border-brand-200'}`}
      >
        {m.type === 'QRIS' && qrisUrls[m.id]
          ? <img src={qrisUrls[m.id]} alt={`QRIS ${m.label}`} className="h-9 w-9 shrink-0 rounded-md border border-slate-200 bg-white object-contain" />
          : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700"><Icon size={15} /></span>}
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[13px] font-bold leading-snug text-slate-800">
            {m.label}{!many && <span className="font-semibold text-slate-400"> · {paymentMethodTypeLabel(m.type)}</span>}
          </span>
          {(m.accountNumber || m.accountName) && (
            <span className="block break-words text-[12px] leading-snug text-slate-600">
              {m.accountNumber ? <strong className="font-mono">{m.accountNumber}</strong> : ''}
              {m.accountName ? `${m.accountNumber ? ' ' : ''}a.n. ${m.accountName}` : ''}
            </span>
          )}
        </span>
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${active ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 text-transparent'}`}>
          <Check size={11} strokeWidth={3.5} />
        </span>
      </button>
    )
  }

  return (
    <div>
      {searchable && (
        <div className="relative mb-1.5">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari metode, mis. BCA atau DANA"
            aria-label="Cari metode pembayaran"
            className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-white py-2 pl-8 pr-9 text-[13px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-brand-400"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Hapus pencarian" className="app-press absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-slate-400">
              <X size={14} />
            </button>
          )}
        </div>
      )}
      {!many ? (
        <div className="grid gap-1.5" role="radiogroup" aria-label={ariaLabel}>
          {normalized.map(renderMethod)}
        </div>
      ) : (
        <div className="max-h-[19rem] overflow-y-auto overscroll-contain pr-0.5" role="radiogroup" aria-label={ariaLabel}>
          {groups.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-3 py-3 text-center text-[12px] text-slate-500">
              Tidak ada metode yang cocok dengan “{query.trim()}”. Coba kata lain atau hapus pencarian.
            </p>
          ) : groups.map((g) => {
            const open = searching || !!openGroups[g.type]
            const hasSelected = g.methods.some((m) => m.id === selected.id)
            return (
              <div key={g.type} className="mb-1.5 last:mb-0">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenGroups((prev) => ({ ...prev, [g.type]: !open }))}
                  className="app-press sticky top-0 z-10 flex min-h-9 w-full items-center gap-1.5 rounded-lg bg-[#FAF6EF] px-2 py-1.5 text-left"
                >
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-brand-800">{g.label}</span>
                  <span className="rounded-full bg-brand-100 px-1.5 py-px text-[10px] font-bold text-brand-800">{g.methods.length}</span>
                  {hasSelected && !open && <span className="truncate text-[11px] font-semibold text-slate-500">· terpilih: {selected.label}</span>}
                  <ChevronDown size={14} className={`ml-auto shrink-0 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && <div className="grid gap-1.5 pt-1">{g.methods.map(renderMethod)}</div>}
              </div>
            )
          })}
        </div>
      )}
      {many && (
        <p className="mt-1 text-[11px] font-semibold text-slate-500" aria-live="polite">
          Terpilih: <span className="text-brand-800">{selected.label}</span> · {PAYMENT_GROUP_LABEL[selected.type]}
        </p>
      )}

      {selected.type === 'QRIS' ? (
        <div className="mt-2 rounded-xl bg-slate-50 p-2.5">
          <div className="flex items-start gap-2.5">
            {selectedQrisUrl ? (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label={`Perbesar QRIS ${selected.label}`}
                className="app-press relative shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                <img src={selectedQrisUrl} alt={`QRIS ${selected.label}`} className="h-28 w-24 object-contain" />
                <span className="absolute bottom-1 right-1 flex items-center gap-0.5 rounded-full bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  <Maximize2 size={10} /> Perbesar
                </span>
              </button>
            ) : (
              <span className="flex h-28 w-24 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-brand-300 text-brand-400"><QrCode size={26} /></span>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-slate-500">{amountLabel}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className="text-lg font-extrabold leading-tight text-brand-800">{rupiah(amount)}</strong>
                <CopyButton key={`${selected.id}-nominal`} text={amountText} label="Salin nominal" ariaLabel={`Salin nominal ${rupiah(amount)}`} />
              </div>
              {selected.qrisImageKey ? (
                <>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    Dari HP yang sama: <strong>unduh QRIS</strong>, lalu buka aplikasi bank/e-wallet → Scan → pilih gambar dari galeri.
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Button size="sm" onClick={() => void onDownload()} disabled={downloading || !selectedQrisUrl}>
                      <Download size={13} /> {downloading ? 'Mengunduh…' : 'Unduh QRIS'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setLightboxOpen(true)} disabled={!selectedQrisUrl}>
                      <Maximize2 size={13} /> Perbesar
                    </Button>
                  </div>
                </>
              ) : (
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  Gambar QRIS belum diunggah panitia — bayar sesuai keterangan metode atau hubungi admin.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-2 rounded-xl bg-slate-50 p-2.5">
          <p className="text-[12px] font-semibold text-slate-800">
            Bayar ke {selected.label}{selected.accountName ? ` a.n. ${selected.accountName}` : ''}
          </p>
          {selected.accountNumber && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="min-w-0 break-all font-mono text-lg font-extrabold tracking-wide text-slate-900">{selected.accountNumber}</span>
              <CopyButton key={`${selected.id}-nomor`} text={selected.accountNumber} label="Salin nomor" ariaLabel={`Salin nomor ${selected.label} ${selected.accountNumber}`} />
            </div>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--line)] pt-1.5">
            <span className="text-[11px] font-semibold text-slate-500">{amountLabel}</span>
            <strong className="text-base font-extrabold text-brand-800">{rupiah(amount)}</strong>
            <CopyButton key={`${selected.id}-nominal`} text={amountText} label="Salin nominal" ariaLabel={`Salin nominal ${rupiah(amount)}`} />
          </div>
        </div>
      )}

      {selectedQrisUrl && (
        <Lightbox
          images={[{ src: selectedQrisUrl, alt: `QRIS ${selected.label}`, caption: `${selected.label} — transfer ${rupiah(amount)}` }]}
          index={lightboxOpen ? 0 : null}
          onClose={() => setLightboxOpen(false)}
          onIndex={() => {}}
        />
      )}
    </div>
  )
}
