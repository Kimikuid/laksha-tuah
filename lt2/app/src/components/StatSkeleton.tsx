import { Loader2 } from 'lucide-react'

/**
 * Skeleton kartu statistik (temuan review 2026-12-10 — angka berubah-ubah
 * saat load): dipakai Dashboard Owner/Admin untuk angka yang BELUM final
 * — saat hidrasi ulang berjalan, atau saat potongan pendaftaran lokal
 * belum lengkap (iringan ringkasan server belum cocok) sehingga omzet /
 * hitungan dari potongan itu akan salah bila ditampilkan. Angka parsial
 * TIDAK PERNAH ditampilkan sebagai angka final; sebagai gantinya kartu
 * skeleton + label "Memuat…" yang jelas. Bentuknya meniru StatCard
 * (ui.tsx) supaya layout tidak bergeser saat angka asli tiba.
 */
export function StatCardSkeleton({ label, sub = 'Memuat…' }: { label: string; sub?: string }) {
  return (
    <div role="status" aria-label={`${sub} ${label}`} className="card flex items-center gap-2.5 p-2.5 sm:gap-3 sm:p-5">
      <div className="h-8 w-8 shrink-0 animate-pulse rounded-lg bg-slate-200 sm:h-11 sm:w-11 sm:rounded-xl" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-[10px] font-medium leading-tight text-slate-500 sm:text-xs">{label}</p>
        <div className="h-5 w-16 animate-pulse rounded bg-slate-200 sm:h-7" aria-hidden="true" />
        <p className="text-[10px] leading-tight text-slate-400 sm:text-xs">{sub}</p>
      </div>
    </div>
  )
}

/** Pil kecil "Memperbarui data…" — hidrasi ulang berjalan di latar
 *  sementara angka lama (server, sudah terverifikasi) tetap tampil. */
export function RefreshingPill() {
  return (
    <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-200">
      <Loader2 size={12} className="animate-spin" /> Memperbarui data…
    </span>
  )
}
