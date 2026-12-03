import { useState } from 'react'
import { AlertTriangle, Download, FileJson, FileSpreadsheet, RotateCcw } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { downloadDataUrl, formatDate } from '../../lib/utils'
import type { ExportSection } from '../../lib/exportData'

const SECTIONS: { id: ExportSection; label: string; desc: string }[] = [
  { id: 'registrations', label: 'Pendaftaran (CSV)', desc: 'Semua pendaftar event terpilih' },
  { id: 'winners', label: 'Pemenang (CSV)', desc: 'Pemenang, alamat, dan status pengiriman' },
  { id: 'costs', label: 'Buku Biaya (CSV)', desc: 'Baris buku biaya modal' },
  { id: 'finance', label: 'Keuangan (CSV)', desc: 'Ringkasan P&L dari buildFinance' },
]

export function Ekspor() {
  const { state, exportCsv, exportBackup, resetData } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(0)
  const [resetStep, setResetStep] = useState<'idle' | 'confirm' | 'type'>('idle')
  const [backupConfirmed, setBackupConfirmed] = useState(false)
  const [typed, setTyped] = useState('')
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)

  const downloadCsv = (section: ExportSection) => {
    const { filename, content } = exportCsv(section, eventId)
    downloadDataUrl(`data:text/csv;charset=utf-8,${encodeURIComponent(content)}`, filename)
    toast(`CSV ${filename} diunduh.`)
  }

  const downloadBackup = () => {
    const { filename, content } = exportBackup()
    downloadDataUrl(`data:application/json;charset=utf-8,${encodeURIComponent(content)}`, filename)
    toast('Cadangan JSON lengkap diunduh.')
  }

  const doReset = () => {
    resetData()
    setResetStep('idle'); setBackupConfirmed(false); setTyped(''); setResetConfirmOpen(false)
    toast('Semua data direset ke data awal (seed).', 'info')
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle
          title="Ekspor & Cadangan"
          subtitle="Unduh data per seksi atau cadangan JSON lengkap — selalu buat cadangan sebelum mereset"
          action={<Badge tone="amber">Owner Only</Badge>}
        />
        {state.currentRole !== 'OWNER' && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">Anda masuk sebagai {state.currentRole}. Halaman ini khusus Owner; aksi sensitif memerlukan sesi Owner.</p>
        )}
        <p className="mb-4 text-sm text-slate-600">
          Ekspor terakhir: <strong>{state.appMeta?.lastExportAt ? formatDate(state.appMeta.lastExportAt, true) : 'belum pernah'}</strong>
        </p>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-52" aria-label="Pilih event untuk ekspor">
            <option value={0}>Semua Event</option>
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {SECTIONS.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><FileSpreadsheet size={18} /></span>
                <div><p className="text-sm font-semibold text-slate-800">{s.label}</p><p className="text-xs text-slate-400">{s.desc}</p></div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => downloadCsv(s.id)}><Download size={14} /> Unduh</Button>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle title="Cadangan JSON Lengkap" subtitle="Seluruh state aplikasi (event, pendaftar, pemenang, hadiah, biaya, kupon, konten, akun) dalam satu file JSON" />
        <Button onClick={downloadBackup}><FileJson size={16} /> Unduh Cadangan JSON</Button>
        <p className="mt-2 text-xs text-slate-400">Waktu ekspor terakhir tercatat otomatis setiap kali CSV atau cadangan diunduh.</p>
      </Card>

      <Card>
        <SectionTitle title="Reset Data" subtitle="Hapus semua data dan kembali ke data awal (seed). Tindakan ini tidak bisa dibatalkan." />
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-rose-800"><AlertTriangle size={16} /> Zona berbahaya</p>
          {resetStep === 'idle' && (
            <Button variant="danger" className="mt-3" onClick={() => setResetStep('confirm')}><RotateCcw size={15} /> Reset Semua Data…</Button>
          )}
          {resetStep === 'confirm' && (
            <div className="mt-3 space-y-3">
              <label className="flex items-start gap-2 text-sm text-rose-900">
                <input type="checkbox" className="mt-0.5" checked={backupConfirmed} onChange={(e) => setBackupConfirmed(e.target.checked)} />
                Saya sudah mengunduh cadangan JSON lengkap di atas.
              </label>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => { setResetStep('idle'); setBackupConfirmed(false) }}>Batal</Button>
                <Button variant="danger" disabled={!backupConfirmed} onClick={() => setResetStep('type')}>Lanjut</Button>
              </div>
            </div>
          )}
          {resetStep === 'type' && (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-rose-900">Ketik <strong>RESET</strong> untuk mengonfirmasi reset. Sesi Owner aktif diperlukan.</p>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="RESET" aria-label="Ketik RESET untuk konfirmasi" />
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => { setResetStep('idle'); setBackupConfirmed(false); setTyped('') }}>Batal</Button>
                <Button variant="danger" disabled={typed.trim() !== 'RESET'} onClick={() => setResetConfirmOpen(true)}>Reset Sekarang</Button>
              </div>
            </div>
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Reset semua data?"
        message="Seluruh data — event, pendaftar, pemenang, hadiah, biaya, kupon, konten, dan akun — akan dihapus dan diganti data awal. Pastikan cadangan JSON sudah diunduh."
        confirmLabel="Ya, reset semua"
        danger
        onConfirm={doReset}
      />
    </div>
  )
}
