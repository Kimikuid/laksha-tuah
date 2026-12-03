import { AlertTriangle, RefreshCw } from 'lucide-react'
import { useStore } from '../../store/store'

/** Spanduk mode offline (M9): saat hidrasi GAS gagal, halaman publik
 *  menampilkan data cache/seed tanpa peringatan — pengguna melihat data
 *  yang salah namun tampak normal. Spanduk ini memberi tahu bahwa data
 *  mungkin tidak terbaru, dengan tombol muat ulang. Hanya tampil saat
 *  gasStatus === 'error'; read-only terhadap store (tidak mengubah apa
 *  pun). Dipakai semua halaman publik kecuali Daftar (yang sudah punya
 *  layar error + tombol coba lagi sendiri). */
export function OfflineBanner() {
  const { gasEnabled, gasStatus, gasError, gasRefresh } = useStore()
  if (!gasEnabled || gasStatus !== 'error') return null
  return (
    <div role="alert" className="mb-2.5 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-amber-900">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold leading-snug">Data mungkin tidak terbaru — Anda sedang melihat data terakhir yang tersimpan di perangkat.</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800/90">{gasError || 'Tidak bisa mengambil data terbaru dari server. Periksa koneksi internet Anda.'}</p>
      </div>
      <button
        type="button"
        onClick={() => void gasRefresh()}
        className="app-press flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100"
      >
        <RefreshCw size={12} /> Muat ulang
      </button>
    </div>
  )
}
