import { Loader2 } from 'lucide-react'

/**
 * Keadaan editor saat pendaftaran pemilik desain belum/tidak ditemukan
 * (laporan user 2026-12-11: editor "kadang blank" — toolbar tampil tapi
 * kanvas + panel kosong putih total). Akar masalahnya: seluruh isi editor
 * digerbangi `reg && …` dan efek inisialisasi hanya bergantung pada
 * designId, jadi bila pendaftaran belum ada di state saat editor dibuka
 * (mis. hidrasi latar cache-first belum selesai menukar state), editor
 * tidak pernah mencoba lagi dan tidak menampilkan pesan apa pun.
 *
 * Komponen ini memastikan tidak pernah ada layar putih kosong: selama
 * data masih diperbarui tampil keadaan memuat; sesudahnya pesan jelas +
 * tombol Coba lagi. Editor juga kini menginisialisasi ulang otomatis
 * begitu pendaftarannya tiba di state (dependensi ownerId).
 */
export function EditorRegMissing({ refreshing, onRetry }: { refreshing: boolean; onRetry: () => void }) {
  if (refreshing) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-sm text-slate-500">
        <Loader2 size={20} className="animate-spin text-brand-500" />
        <span>Menyiapkan editor… memuat data peserta dari server.</span>
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="max-w-sm text-sm font-medium text-rose-700">
        Desain ini tidak bisa diedit — pendaftaran atau foto aslinya tidak ditemukan (mungkin sudah dihapus, atau data belum selesai dimuat).
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
      >
        Coba lagi
      </button>
      <p className="text-xs text-slate-400">Bila tetap gagal, tutup editor ini lalu buka lagi setelah data selesai dimuat.</p>
    </div>
  )
}
