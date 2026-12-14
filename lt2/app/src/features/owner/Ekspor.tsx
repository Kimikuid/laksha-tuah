import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, DatabaseBackup, Download, FileSpreadsheet, RotateCcw, ShieldCheck } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, SectionTitle, Select, useToast } from '../../components/ui'
import { couponValueLabel, formatDate, formatWaDisplay, prizeGiftLabel, registrationStatusLabel } from '../../lib/utils'
import { couponDisplayStatusLabel, couponViews } from '../../lib/couponView'
import type { ContestEvent } from '../../types'
import { TelegramArchivePanel } from '../../components/TelegramArchivePanel'

const csvCell = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const toCsv = (headers: string[], rows: unknown[][]): string =>
  [headers, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n')

function downloadText(text: string, filename: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([`﻿${text}`], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

const stamp = () => new Date().toISOString().slice(0, 10)

// Label Indonesia untuk CSV — enum mentah tidak ikut terunduh.
const INTAKE_LABEL: Record<string, string> = { PUBLIC: 'Pendaftaran mandiri', ADMIN_MANUAL: 'Input manual Admin' }
const FULFILLMENT_LABEL: Record<string, string> = {
  PENDING: 'Menunggu', PACKING: 'Dikemas', SHIPPED: 'Dikirim', DELIVERED: 'Terkirim', COMPLETED: 'Selesai', TRANSFERRED: 'Uang ditransfer',
}
const PRIZE_TYPE_LABEL: Record<string, string> = {
  TROPHY: 'Piala', CASH: 'Uang tunai', CERTIFICATE: 'Piagam/sertifikat', GIFT: 'Hadiah barang', OTHER: 'Lainnya',
}
const CERTIFICATE_LABEL: Record<string, string> = { NONE: 'Tidak ada', E_CERTIFICATE: 'E-sertifikat', PHYSICAL: 'Piagam fisik', PIAGAM: 'Piagam fisik' }
const COST_STATUS_LABEL: Record<string, string> = { PLANNED: 'Direncanakan', PURCHASED: 'Sudah dibeli', PAID: 'Sudah dibayar' }

export function Ekspor() {
  const { state, setActiveEvent, recordExport, resetData, gasEnabled, gasExportBackup } = useStore()
  const toast = useToast()
  const navigate = useNavigate()
  const activeEvent = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  // Pilihan event satu sumber global (activeEventId).
  const eventId = state.activeEventId ?? activeEvent?.id ?? 0
  const setEventId = setActiveEvent
  const event: ContestEvent | undefined = state.events.find((e) => e.id === eventId) ?? activeEvent
  const [busy, setBusy] = useState('')
  const [backupConfirmed, setBackupConfirmed] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [resetOpen, setResetOpen] = useState(false)
  const [resetting, setResetting] = useState(false)

  const regs = useMemo(
    () => (event ? state.registrations.filter((r) => r.eventId === event.id) : []),
    [state.registrations, event],
  )
  const winners = useMemo(
    () => (event ? state.winners.filter((w) => w.eventId === event.id) : []),
    [state.winners, event],
  )

  if (!event) {
    return (
      <Card>
        <SectionTitle title="Ekspor & Cadangan" subtitle="Belum ada event — buat event dulu di Manajemen Event, lalu ekspor tersedia di sini." />
      </Card>
    )
  }
  const ev = event

  const exportCsv = async (section: string, filename: string, csv: string) => {
    setBusy(section)
    downloadText(csv, filename)
    const res = await recordExport(section)
    setBusy('')
    if (res.ok) toast(`Ekspor ${section} diunduh & tercatat.`)
    else toast(`File terunduh, tetapi pencatatan ekspor gagal: ${res.message}`, 'error')
  }

  const exports: { section: string; label: string; desc: string; count: number; build: () => string }[] = [
    {
      section: 'Pendaftar',
      label: 'Pendaftar (CSV)',
      desc: 'Semua pendaftar event terpilih dengan status, paket, dan pembayaran.',
      count: regs.length,
      build: () => toCsv(
        ['Nomor Peserta', 'Nama Anak', 'Tanggal Lahir', 'Usia', 'Kategori', 'Domisili', 'Instagram', 'WhatsApp', 'Paket', 'Harga Awal', 'Diskon', 'Total Bayar', 'Metode Bayar', 'Status', 'Sumber', 'Like IG', 'Komentar IG', 'Tanggal Daftar'],
        regs.map((r) => {
          const pkg = ev.packages.find((p) => p.id === r.packageId)
          const method = state.paymentMethods.find((m) => m.id === r.paymentMethodId)
          return [
            r.participantNumber ?? '', r.childFullName, r.birthDate, r.ageDisplay, r.category, r.domicile,
            r.instagramHandle, formatWaDisplay(r.whatsappNumber), pkg?.packageName ?? '', r.originalAmount, r.discountAmount,
            r.finalAmount, method?.label ?? r.paymentMethodLabel ?? 'Tidak tercatat', registrationStatusLabel(r.status), INTAKE_LABEL[r.intakeSource] ?? 'Pendaftaran mandiri',
            r.likes ?? 0, r.comments ?? 0, r.createdAt,
          ]
        }),
      ),
    },
    {
      section: 'Pemenang',
      label: 'Pemenang (CSV)',
      desc: 'Pemenang event terpilih dengan predikat, hadiah, dan status pengiriman.',
      count: winners.length,
      build: () => toCsv(
        ['Predikat', 'Kelompok', 'Kategori', 'Nama Anak', 'Nomor Peserta', 'Hadiah Tertaut', 'Uang Tunai', 'Status Pengiriman', 'Nomor Resi', 'Alamat Kirim'],
        winners.map((w) => {
          const reg = state.registrations.find((r) => r.id === w.registrationId)
          return [
            w.awardTitle, w.awardGroup, w.categoryScope, reg?.childFullName ?? '', reg?.participantNumber ?? '',
            w.prizeTitle ?? '', w.cashPrize, FULFILLMENT_LABEL[w.fulfillmentStatus] ?? 'Menunggu', w.trackingNumber, w.shippingAddress,
          ]
        }),
      ),
    },
    {
      section: 'Hadiah',
      label: 'Daftar Hadiah (CSV)',
      desc: 'Hadiah event terpilih beserta jenis dan modal tertautnya.',
      count: state.prizes.filter((p) => p.eventId === ev.id).length,
      build: () => toCsv(
        ['Nama Hadiah', 'Jenis', 'Detail Hadiah', 'Uang Tunai', 'Sertifikat', 'Kategori', 'Kelompok', 'Dipakai Pemenang', 'Item Biaya Tertaut', 'Total Modal Tertaut'],
        state.prizes.filter((p) => p.eventId === ev.id).map((p) => [
          p.title, PRIZE_TYPE_LABEL[p.prizeType] ?? 'Hadiah', prizeGiftLabel(p), p.cashAmount, CERTIFICATE_LABEL[p.certificate] ?? p.certificate, p.categoryScope, p.awardGroup,
          p.usageCount, p.linkedCostCount, p.linkedCostTotal,
        ]),
      ),
    },
    {
      section: 'Paket',
      label: 'Paket Pendaftaran (CSV)',
      desc: 'Paket event terpilih dengan harga, kuota, benefit, dan jumlah pemakaian.',
      count: ev.packages.length,
      build: () => toCsv(
        ['Nama Paket', 'Kode', 'Kelompok', 'Harga', 'Kuota Foto', 'Piala', 'Benefit', 'Aktif', 'Unggulan', 'Pemakaian'],
        ev.packages.map((p) => [
          p.packageName, p.packageCode, p.groupLabel, p.price, p.photoQuota, p.trophyText ?? '',
          p.benefits.join(' | '), p.isActive ? 'Ya' : 'Tidak', p.isFeatured ? 'Ya' : 'Tidak', p.usageCount,
        ]),
      ),
    },
    {
      section: 'Keuangan',
      label: 'Keuangan & Buku Biaya (CSV)',
      desc: 'Buku biaya modal event terpilih — harga modal, status beli, dan link pembelian.',
      count: state.costItems.filter((c) => c.eventId === ev.id).length,
      build: () => toCsv(
        ['Nama Item', 'Kategori', 'Hadiah Tertaut', 'Jumlah', 'Harga Satuan', 'Basis', 'Gram per Unit', 'Total Biaya', 'Status', 'Link Pembelian', 'Catatan'],
        state.costItems.filter((c) => c.eventId === ev.id).map((c) => {
          const prize = state.prizes.find((p) => p.id === c.prizeId)
          return [
            c.name, c.category, prize?.title ?? '', c.quantity, c.unitCost, c.unitBasis,
            c.gramsPerUnit ?? '', c.totalCost, COST_STATUS_LABEL[c.status] ?? c.status, c.purchaseUrl ?? '', c.notes ?? '',
          ]
        }),
      ),
    },
    {
      section: 'Kupon',
      label: 'Kupon & Voucher (CSV)',
      desc: 'Semua kupon (kelolaan Owner + retensi undian) dengan status dan pemakaiannya.',
      count: couponViews(state).length,
      build: () => toCsv(
        ['Kode', 'Jenis', 'Nilai', 'Cakupan Paket', 'Terpakai', 'Limit', 'Kedaluwarsa', 'Status', 'Dari Event', 'Pemilik (retensi)'],
        couponViews(state).map((c) => [
          c.couponCode,
          c.kind === 'LEGACY' ? 'Retensi undian/publikasi' : c.kind === 'GOLDEN_TICKET' ? 'Golden Ticket' : 'Voucher Potongan',
          couponValueLabel(c),
          !c.appliesToPackageIds || c.appliesToPackageIds.length === 0
            ? 'Semua paket'
            : state.events.flatMap((e) => e.packages).filter((p) => c.appliesToPackageIds?.includes(p.id)).map((p) => p.packageName).join(', '),
          c.usedCount, c.usageLimit ?? 'Tanpa limit', c.expiresAt ?? '', couponDisplayStatusLabel(c.displayStatus),
          c.issuedFromEventId ?? '', c.kind === 'LEGACY' ? `${c.ownerChildName} (${c.ownerInstagram})` : '',
        ]),
      ),
    },
  ]

  const downloadFullBackup = async () => {
    setBusy('CADANGAN_PENUH')
    // OC-1: di mode GAS, cadangan penuh diambil dari server
    // (gasExportBackup — snapshot yang sudah disanitasi, OWNER-only),
    // bukan dirakit dari state lokal (bisa memuat field sensitif).
    if (gasEnabled) {
      try {
        const { filename, content } = await gasExportBackup()
        downloadText(content, filename, 'application/json;charset=utf-8')
        const res = await recordExport('CADANGAN_PENUH')
        setBusy('')
        if (res.ok) {
          setBackupConfirmed(true)
          toast('Cadangan penuh (dari server) diunduh & tercatat — langkah reset berikutnya terbuka.')
        } else {
          toast(`File terunduh, tetapi pencatatan ekspor gagal: ${res.message}`, 'error')
        }
      } catch (e) {
        setBusy('')
        toast(`Gagal mengunduh cadangan dari server: ${e instanceof Error ? e.message : 'error tak dikenal'}`, 'error')
      }
      return
    }
    const payload = {
      dieksporPada: new Date().toISOString(),
      event: { id: ev.id, nomor: ev.eventNumber, judul: ev.title, tema: ev.theme, status: ev.status },
      pendaftar: regs,
      pemenang: winners,
      hadiah: state.prizes.filter((p) => p.eventId === ev.id),
      paket: ev.packages,
      metodePembayaran: state.paymentMethods.filter((m) => m.eventId === ev.id),
      bukuBiaya: state.costItems.filter((c) => c.eventId === ev.id),
      kupon: couponViews(state),
      pengumumanTampil: state.announcements,
    }
    downloadText(JSON.stringify(payload, null, 2), `cadangan-laksha-event-${ev.eventNumber}-${stamp()}.json`, 'application/json;charset=utf-8')
    const res = await recordExport('CADANGAN_PENUH')
    setBusy('')
    if (res.ok) {
      setBackupConfirmed(true)
      toast('Cadangan penuh diunduh & tercatat — langkah reset berikutnya terbuka.')
    } else {
      toast(`File terunduh, tetapi pencatatan ekspor gagal: ${res.message}`, 'error')
    }
  }

  const canReset = backupConfirmed && confirmText.trim().toUpperCase() === 'RESET'

  const doReset = async () => {
    setResetting(true)
    const res = await resetData('RESET')
    setResetting(false)
    setResetOpen(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast('Data direset. Atur kata sandi Owner baru lewat setup awal.')
    navigate('/login')
  }

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle
          title="Ekspor Data Event"
          subtitle="Unduh data live event sebagai CSV — bukan contoh: isinya persis data server saat ini"
          action={state.lastExportAt ? <Badge tone="blue">Ekspor terakhir: {formatDate(state.lastExportAt, true)}{state.lastExportSection ? ` (${state.lastExportSection})` : ''}</Badge> : <Badge tone="slate">Belum pernah ekspor</Badge>}
        />
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Select label="Event yang diekspor" value={ev.id} onChange={(e) => setEventId(Number(e.target.value))} className="w-56">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber} — {e.theme}</option>)}
          </Select>
          <p className="text-[11px] leading-relaxed text-slate-500">Setiap unduhan dicatat waktunya di server dan tampil di halaman ini.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {exports.map((x) => (
            <div key={x.section} className="flex flex-col rounded-xl border border-[var(--line)] p-3">
              <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900"><FileSpreadsheet size={15} className="text-brand-600" /> {x.label}</p>
              <p className="mt-0.5 flex-1 text-[11px] leading-relaxed text-slate-500">{x.desc}</p>
              <p className="mt-1 text-[11px] font-semibold text-slate-600">{x.count} baris data</p>
              <Button size="sm" variant="ghost" className="mt-2" disabled={busy === x.section || x.count === 0} onClick={() => void exportCsv(x.section, `laksha-${x.section.toLowerCase()}-event-${ev.eventNumber}-${stamp()}.csv`, x.build())}>
                <Download size={13} /> {busy === x.section ? 'Menyiapkan…' : x.count === 0 ? 'Belum ada data' : 'Unduh CSV'}
              </Button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-brand-50 p-3 sm:flex-row sm:items-center">
          <p className="flex min-w-0 flex-1 items-start gap-2 text-xs leading-relaxed text-brand-900">
            <DatabaseBackup size={16} className="mt-0.5 shrink-0" />
            <span><strong>Cadangan penuh (JSON)</strong> — satu berkas berisi pendaftar, pemenang, hadiah, paket, metode bayar, buku biaya, dan kupon event ini{gasEnabled ? ' (diambil dari server, sudah disanitasi)' : ''}. Unduh ini sebelum reset data.</span>
          </p>
          <Button onClick={() => void downloadFullBackup()} disabled={busy === 'CADANGAN_PENUH'}>
            <Download size={14} /> {busy === 'CADANGAN_PENUH' ? 'Menyiapkan…' : 'Unduh cadangan penuh'}
          </Button>
        </div>
      </Card>

      <TelegramArchivePanel />

      {/* OM-15: reset TIDAK tersedia di mode GAS (tidak ada aksi reset di
          server) — kartunya disembunyikan, bukan hanya dinonaktifkan. */}
      {!gasEnabled && (
      <Card className="border-rose-200">
        <SectionTitle title="Reset Data (Zona Berbahaya)" subtitle="Reset tidak bisa jalan diam-diam: wajib cadangan dulu, konfirmasi ketik, dan sesi Owner" />
        <div className="space-y-2.5">
          <div className={`flex items-start gap-2 rounded-xl p-3 text-xs leading-relaxed ${backupConfirmed ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
            {backupConfirmed ? <ShieldCheck size={15} className="mt-0.5 shrink-0" /> : <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
            <span>
              <strong>Langkah 1 — Cadangan.</strong>{' '}
              {backupConfirmed
                ? 'Cadangan penuh sesi ini sudah diunduh dan tercatat. Anda juga bisa memakai ekspor terakhir bila masih baru.'
                : 'Unduh cadangan penuh di bagian atas halaman ini terlebih dahulu. Tombol reset hanya aktif setelah cadangan diunduh pada sesi ini.'}
              {state.lastExportAt && <> Ekspor terakhir tercatat: {formatDate(state.lastExportAt, true)} ({state.lastExportSection}).</>}
            </span>
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-xs leading-relaxed text-slate-600">
            <input type="checkbox" checked={backupConfirmed} onChange={(e) => setBackupConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c1d3e]" />
            Saya sudah mengunduh cadangan penuh dan memahami bahwa reset menghapus <strong>seluruh</strong> pendaftar, pemenang, kupon, pengumuman, dan pengaturan — lalu mengembalikan aplikasi ke Event Ke-1 awal (akun staf kembali tanpa password, diatur ulang lewat setup awal).
          </label>
          <div className="max-w-xs">
            <Input label="Langkah 2 — Ketik RESET untuk membuka tombol reset" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="RESET" disabled={!backupConfirmed} />
          </div>
          <Button variant="danger" disabled={!canReset || resetting} onClick={() => setResetOpen(true)}>
            <RotateCcw size={14} /> {resetting ? 'Mereset…' : 'Reset semua data'}
          </Button>
          {!canReset && <p className="text-[11px] text-slate-400">Tombol aktif setelah cadangan dikonfirmasi dan kata RESET diketik persis. Server juga memeriksa ulang sesi Owner + kata konfirmasi ini.</p>}
        </div>
      </Card>
      )}

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Yakin reset SEMUA data?"
        message="Seluruh data event, pendaftar, pemenang, kupon, dan akun staf akan dihapus dan diganti keadaan awal Event Ke-1. Tindakan ini tidak bisa dibatalkan — pastikan cadangan penuh sudah tersimpan di perangkat Anda."
        confirmLabel="Ya, reset semuanya"
        danger
        onConfirm={() => void doReset()}
      />
    </div>
  )
}
