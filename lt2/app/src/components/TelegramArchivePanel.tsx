import { useCallback, useEffect, useRef, useState } from 'react'
import { Archive, RefreshCw, Send, Trash2 } from 'lucide-react'
import { Badge, Button, Card, SectionTitle, useToast } from './ui'
import { isGasEnabled } from '../lib/gas'
import { formatDate } from '../lib/utils'
import {
  ARCHIVE_KIND_LABELS,
  archiveSettingKey,
  cleanupOrphanArtifacts,
  getTelegramArchive,
  processTelegramArchiveQueue,
  setTelegramArchiveSettings,
  type ArchiveKind,
  type ArchiveOverview,
} from '../lib/telegramArchive'

const KINDS: ArchiveKind[] = ['GENERATED', 'FINANCE', 'MASTER', 'SHIPPING', 'AUDIT']

const statusTone = (status: string): 'green' | 'red' | 'amber' | 'slate' =>
  status === 'SENT' ? 'green' : status === 'FAILED' ? 'red' : status === 'PENDING' ? 'amber' : 'slate'
const statusLabel = (status: string): string =>
  status === 'SENT' ? 'Terkirim' : status === 'FAILED' ? 'Gagal' : status === 'PENDING' ? 'Menunggu' : status === 'SKIPPED' ? 'Dilewati' : 'Tercatat'

/**
 * Pengaturan + status Arsip Telegram (Owner): saklar per jenis, hitungan
 * terkirim/menunggu/gagal, antrean pesan teks, dan riwayat terakhir.
 * Topik dibuat otomatis server saat kiriman pertama tiap jenis/event.
 */
export function TelegramArchivePanel() {
  const toast = useToast()
  const [data, setData] = useState<ArchiveOverview | null>(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(async (): Promise<ArchiveOverview | null> => {
    if (!isGasEnabled()) return null
    try {
      const next = await getTelegramArchive()
      setData(next)
      return next
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memuat status arsip Telegram.', 'error')
      return null
    }
  }, [toast])

  // Antrean PENDING tidak boleh macet menunggu tombol (pernah 1,75 jam):
  // saat panel dibuka dan tiap 60 detik selama masih ada antrean, proses
  // otomatis lalu muat ulang. Ref mencegah tumpang tindih; proses
  // otomatis tidak memunculkan toast berulang.
  const autoBusyRef = useRef(false)
  const pendingRef = useRef(0)
  const processPending = useCallback(async () => {
    if (autoBusyRef.current || pendingRef.current <= 0) return
    autoBusyRef.current = true
    try {
      await processTelegramArchiveQueue()
      const next = await load()
      pendingRef.current = next ? KINDS.reduce((n, k) => n + next.counts[k].pending, 0) : 0
    } catch {
      // Diam: status terakhir tetap tampil, dicoba lagi putaran berikut.
    } finally {
      autoBusyRef.current = false
    }
  }, [load])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const first = await load()
      if (cancelled || !first) return
      pendingRef.current = KINDS.reduce((n, k) => n + first.counts[k].pending, 0)
      void processPending()
    })()
    const timer = window.setInterval(() => { void processPending() }, 60000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [load, processPending])

  if (!isGasEnabled()) {
    return (
      <Card>
        <SectionTitle title="Arsip Telegram" subtitle="Mode lokal — arsip Telegram hanya berjalan di mode GAS." />
      </Card>
    )
  }

  const toggle = async (kind: ArchiveKind, value: boolean) => {
    const key = archiveSettingKey(kind)
    setBusy(kind)
    try {
      const res = await setTelegramArchiveSettings({ [key]: value })
      setData((d) => (d ? { ...d, settings: res.settings } : d))
      toast(res.message)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan saklar arsip.', 'error')
    } finally {
      setBusy('')
    }
  }

  const cleanupOrphans = async () => {
    setBusy('cleanup')
    try {
      const res = await cleanupOrphanArtifacts()
      toast(res.message)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal membersihkan sisa peserta terhapus.', 'error')
    } finally {
      setBusy('')
    }
  }

  const processQueue = async () => {
    setBusy('queue')
    try {
      const res = await processTelegramArchiveQueue()
      toast(res.message)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memproses antrean arsip.', 'error')
    } finally {
      setBusy('')
    }
  }

  return (
    <Card>
      <SectionTitle
        title="Arsip Telegram"
        subtitle="Hasil generate, laporan, master, bukti pengiriman, dan log audit terarsip rapi per topik berkode event. Topik dibuat otomatis saat kiriman pertama."
        action={
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" disabled={busy === 'cleanup'} onClick={() => void cleanupOrphans()}>
              <Trash2 size={13} /> Bersihkan sisa peserta terhapus
            </Button>
            <Button size="sm" variant="ghost" disabled={busy === 'queue'} onClick={() => void processQueue()}>
              <Send size={13} /> Proses antrean
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void load()}>
              <RefreshCw size={13} /> Muat ulang
            </Button>
          </div>
        }
      />
      {!data ? (
        <p className="text-sm text-slate-500">Memuat status arsip…</p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {KINDS.map((kind) => {
              const key = archiveSettingKey(kind)
              const c = data.counts[kind]
              return (
                <div key={kind} className="rounded-xl border border-[var(--line)] p-3">
                  <label className="flex cursor-pointer items-start justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">{ARCHIVE_KIND_LABELS[kind]}</span>
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c1d3e]"
                      checked={data.settings[key]}
                      disabled={busy === kind}
                      onChange={(e) => void toggle(kind, e.target.checked)}
                      aria-label={`Saklar arsip ${ARCHIVE_KIND_LABELS[kind]}`}
                    />
                  </label>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Terkirim {c.sent} · menunggu {c.pending} · gagal {c.failed} · dilewati {c.skipped}
                  </p>
                  <p className="mt-0.5 break-words text-[11px] text-slate-400 [overflow-wrap:anywhere]">Topik: {data.topics[kind]}</p>
                </div>
              )
            })}
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
            <Archive size={13} className="mt-0.5 shrink-0" />
            File yang sama tidak dikirim dobel (hash isi). Gagal tercatat dan bisa dikirim ulang dari tempatnya
            (Hasil Generate, Laporan Keuangan, Pengiriman). Alamat, tanggal lahir, dan nomor rekening peserta
            tidak pernah masuk arsip Telegram.
          </p>
          {data.recent.length === 0 && (
            <p className="mt-3 rounded-xl bg-slate-50 px-4 py-4 text-center text-xs text-slate-500">Belum ada arsip terkirim. Arsip pertama muncul di sini setelah generate, laporan, atau cadangan berjalan.</p>
          )}
          {data.recent.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 text-xs font-bold text-slate-700">Arsip terakhir</p>
              <ul className="divide-y divide-slate-100">
                {data.recent.slice(0, 10).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 py-1.5 text-xs">
                    <Badge tone={statusTone(r.status)}>{statusLabel(r.status)}</Badge>
                    <span className="min-w-0 flex-1 break-words text-slate-700 [overflow-wrap:anywhere]">
                      {r.fileName || r.caption.split('\n')[0]}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-400">{r.createdAt ? formatDate(r.createdAt, true) : ''}{r.attempts ? ` · ${r.attempts}× coba` : ''}</span>
                    {(r.status === 'PENDING' || r.status === 'FAILED') && (
                      <Button size="sm" variant="ghost" disabled={busy === 'queue'} onClick={() => void processQueue()}>
                        {r.status === 'PENDING' ? 'Proses sekarang' : 'Coba lagi'}
                      </Button>
                    )}
                    {r.status === 'PENDING' && !r.lastError && <span className="w-full text-[11px] text-amber-700">Antrean diproses otomatis saat panel dibuka dan tiap menit — atau tekan Proses sekarang.</span>}
                    {r.lastError && <span className="w-full text-[11px] text-red-600">Alasan: {r.lastError}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Card>
  )
}
