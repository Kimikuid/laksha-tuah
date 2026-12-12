import { useSearchParams } from 'react-router-dom'
import { Award, Camera, Package } from 'lucide-react'
import { AsetPeserta } from './AsetPeserta'
import { AsetPemenang } from './AsetPemenang'
import { AsetSemua } from './AsetSemua'

/**
 * Menu gabungan "Aset & Generate" (rapikan audit 3 ruang 2026-12-12):
 * tiga menu aset lama jadi satu halaman bertab — Peserta (frame, caption,
 * Tandai Posted, engagement), Pemenang (poster/grid/sertifikat/stiker),
 * dan Semua Jenis (15 jenis, ZIP, hasil semua, file yatim). Isi tiap tab
 * adalah komponen halaman lama apa adanya; yang hilang hanya menu/rute
 * terpisah. Tab aktif di query ?tab=peserta|pemenang|semua supaya rute
 * lama dan badge perhatian bisa menaut langsung ke tab yang relevan.
 */
export type AsetTab = 'peserta' | 'pemenang' | 'semua'

const TABS: { id: AsetTab; label: string; icon: typeof Camera }[] = [
  { id: 'peserta', label: 'Peserta', icon: Camera },
  { id: 'pemenang', label: 'Pemenang', icon: Award },
  { id: 'semua', label: 'Semua Jenis', icon: Package },
]

export function AsetGabungan() {
  const [searchParams, setSearchParams] = useSearchParams()
  const raw = searchParams.get('tab')
  const tab: AsetTab = raw === 'pemenang' || raw === 'semua' ? raw : 'peserta'
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[var(--line)] bg-white p-1" role="tablist" aria-label="Jenis aset">
        {TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSearchParams({ tab: t.id }, { replace: true })}
              className={`app-press flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition-colors duration-200 sm:text-sm ${active ? 'bg-brand-700 text-white shadow-[0_6px_16px_-8px_rgba(94,20,46,0.6)]' : 'text-slate-500 hover:bg-brand-50 hover:text-brand-700'}`}
            >
              <t.icon size={15} /> {t.label}
            </button>
          )
        })}
      </div>
      {tab === 'peserta' && <AsetPeserta />}
      {tab === 'pemenang' && <AsetPemenang />}
      {tab === 'semua' && <AsetSemua />}
    </div>
  )
}
