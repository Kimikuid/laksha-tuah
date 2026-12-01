import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Camera, Check, CheckCircle2, Clock3, Download, Hash, Heart, Loader2, MessageCircle, Search, Sparkles, XCircle } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, useToast } from '../../components/ui'
import { downloadCertificate } from '../../lib/certificate'
import { resolveArtwork } from '../../lib/assetStore'
import { formatDate, getEvent, isApprovedStatus, normalizeHandle, OFFICIAL_IG, OFFICIAL_WA, padNumber, REGISTRATION_STAGES, SOP_STATUS_LABELS, stageIndex, totalEngagement } from '../../lib/utils'
import type { Registration } from '../../types'

const statusInfo: Record<Registration['status'], { label: string; tone: 'amber' | 'green' | 'red' | 'blue' | 'purple' | 'slate'; icon: typeof Clock3 }> = {
  PENDING_VERIFY: { label: 'Menunggu Verifikasi', tone: 'amber', icon: Clock3 },
  REGISTERED: { label: 'Terdaftar', tone: 'green', icon: CheckCircle2 },
  PUBLISHED: { label: 'Sudah Diposting', tone: 'blue', icon: Camera },
  JUDGED: { label: 'Dinilai', tone: 'purple', icon: Sparkles },
  FULFILLED: { label: 'Selesai / Hadiah Terkirim', tone: 'green', icon: CheckCircle2 },
  REJECTED: { label: 'Ditolak', tone: 'red', icon: XCircle },
}

/** 5 tahap SOP (Bagian II butir 2): Menunggu Verifikasi → Terdaftar → Sudah Diposting → Dinilai → Selesai. */
const timeline = REGISTRATION_STAGES.map((s) => s.label)

export function Status() {
  const { state } = useStore()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [downloadingId, setDownloadingId] = useState('')

  const results = useMemo(() => {
    const q = submitted.trim().toLowerCase()
    if (!q) return []
    const handle = normalizeHandle(q)
    return state.registrations.filter((r) =>
      r.whatsappNumber.includes(q) ||
      normalizeHandle(r.instagramHandle) === handle ||
      r.childFullName.toLowerCase().includes(q) ||
      (typeof r.participantNumber === 'number' && String(r.participantNumber) === q) ||
      (typeof r.participantNumber === 'number' && padNumber(r.participantNumber) === q),
    )
  }, [submitted, state.registrations])

  const activeStep = (status: Registration['status']) => status === 'REJECTED' ? 1 : stageIndex(status) + 1

  const onDownload = async (registration: Registration) => {
    setDownloadingId(registration.id)
    try {
      const generated = (state.generatedDesigns ?? []).find((d) => d.templateType === 'E_CERTIFICATE' && d.registrationId === registration.id)
      if (generated) {
        const url = await resolveArtwork(generated.pngKey)
        if (url) {
          const a = document.createElement('a')
          a.href = url
          a.download = `e-sertifikat-${registration.childFullName.replace(/\s+/g, '-')}.png`
          document.body.appendChild(a); a.click(); a.remove()
          toast('E-Sertifikat dari template Owner diunduh.')
          return
        }
      }
      const ok = await downloadCertificate(state, registration, 'Sertifikat Partisipasi', registration.photos[0]?.rawPhotoUrl)
      toast(ok ? 'E-Sertifikat siap cetak (300 DPI) diunduh.' : 'Template sertifikat belum tersedia.', ok ? 'success' : 'error')
    } catch {
      toast('Gagal membuat sertifikat.', 'error')
    } finally { setDownloadingId('') }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="rounded-2xl border border-[var(--line)] bg-white px-6 py-7 sm:px-8">
        <Badge tone="amber"><Sparkles size={12} /> Lacak Pendaftaran</Badge>
        <h1 className="mt-3 font-display text-2xl font-bold text-slate-900 sm:text-3xl">Cek Status Pendaftaran</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-500">
          Cari berdasarkan nomor WhatsApp, akun Instagram, nama anak, atau nomor peserta.
        </p>
      </div>

      <Card className="!p-5 sm:!p-6">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input className="flex-1" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setSubmitted(query)} placeholder="Contoh: 081234567890 / @cintaaulia / 001" />
          <div className="flex items-end"><Button onClick={() => setSubmitted(query)} className="w-full sm:w-auto"><Search size={16} /> Cari Status</Button></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { label: 'Contoh: 081234567890', value: '081234567890' },
            { label: 'Contoh: @cintaaulia', value: '@cintaaulia' },
            { label: 'Contoh: 001', value: '001' },
          ].map((e) => (
            <button key={e.label} onClick={() => { setQuery(e.value); setSubmitted(e.value) }} className="chip bg-slate-100 text-[11px] text-slate-500 transition hover:bg-brand-50 hover:text-brand-600">
              {e.label}
            </button>
          ))}
        </div>
      </Card>

      {submitted && results.length > 0 && (
        <p className="px-1 text-xs text-slate-500">Ditemukan <strong className="text-brand-600">{results.length}</strong> pendaftaran untuk “{submitted}”.</p>
      )}

      {submitted && results.length === 0 && (
        <EmptyState
          icon={<Search size={28} />}
          title="Data tidak ditemukan"
          description="Pastikan kata kunci sesuai dengan data yang Anda daftarkan."
        />
      )}

      <div className="space-y-4">
        {results.map((r: Registration) => {
          const info = statusInfo[r.status]
          const Icon = info.icon
          const event = getEvent(state.events, r.eventId)
          const certificateReleased = event?.status === 'ANNOUNCED' || event?.status === 'ARCHIVED'
          const current = activeStep(r.status)
          return (
            <Card key={r.id} className="!p-5 sm:!p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 font-display text-lg font-bold text-brand-700">
                    {r.childFullName.charAt(0)}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-bold text-slate-900">{r.childFullName}</h3>
                      <Badge tone={r.category === 'BABY' ? 'purple' : 'blue'}>{r.category}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">Event Ke-{event?.eventNumber} · {r.ageDisplay} · {r.domicile} · {r.instagramHandle}</p>
                  </div>
                </div>
                <Badge tone={info.tone}><Icon size={13} /> {info.label}</Badge>
              </div>

              {isApprovedStatus(r.status) && (
                <div className="mt-5 rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-700"><Hash size={14} /> Nomor Peserta</p>
                  <p className="mt-1 font-display text-4xl font-bold text-slate-900">#{padNumber(r.participantNumber ?? 0)}</p>
                  <p className="mt-1 text-xs text-slate-500">Berlaku untuk seluruh {r.photos.length} foto dalam paket ini.</p>
                  {r.status !== 'PENDING_VERIFY' && (
                    <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="flex items-center gap-1"><Heart size={13} className="text-rose-500" /> {r.likes ?? 0} like</span>
                      <span className="flex items-center gap-1"><MessageCircle size={13} className="text-brand-500" /> {r.comments ?? 0} komentar</span>
                      <span>· Total interaksi {totalEngagement(r)} (Best Popular)</span>
                    </p>
                  )}
                  {certificateReleased ? (
                    <Button size="sm" className="mt-3 w-full" onClick={() => onDownload(r)} disabled={downloadingId === r.id}>
                      {downloadingId === r.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                      {downloadingId === r.id ? 'Menyiapkan...' : 'Unduh E-Sertifikat (300 DPI)'}
                    </Button>
                  ) : (
                    <p className="mt-3 text-[11px] text-slate-500">E-Sertifikat tersedia setelah pemenang diumumkan.</p>
                  )}
                </div>
              )}

              {r.status === 'REJECTED' && (
                <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">Alasan: {r.rejectionReason ?? 'Tidak memenuhi ketentuan.'}</p>
              )}

              <div className="relative mt-5 grid gap-2 sm:grid-cols-5">
                <div className="pointer-events-none absolute left-6 right-6 top-5 h-0.5 bg-slate-200 sm:left-10 sm:right-10" />
                {timeline.map((step, i) => {
                  const done = i < current
                  const active = i === current - 1 && r.status === 'PENDING_VERIFY'
                  const failed = i === 1 && r.status === 'REJECTED'
                  return (
                    <div key={step} className={`relative flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${failed ? 'border-rose-200 bg-rose-50 text-rose-700' : done ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : active ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-slate-50 text-slate-400'}`}>
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${failed ? 'bg-rose-500 text-white' : done ? 'bg-emerald-500 text-white' : active ? 'bg-amber-500 text-white' : 'bg-slate-200'}`}>
                        {failed ? <XCircle size={12} /> : done ? <Check size={12} /> : i + 1}
                      </span>
                      {step}
                    </div>
                  )
                })}
              </div>
              <p className="mt-3 text-xs text-slate-500">Tahap saat ini: <strong className="text-slate-700">{SOP_STATUS_LABELS[r.status]}</strong></p>

              <p className="mt-4 text-xs text-slate-500">Didaftarkan {formatDate(r.createdAt, true)}.</p>

              {r.photos.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.photos.map((p) => <img key={p.id} src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-16 w-14 rounded-lg border border-slate-200 object-cover" />)}
                </div>
              )}
            </Card>
          )
        })}
      </div>

      {!submitted && (
        <Card className="flex flex-wrap items-center justify-between gap-3 !p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Camera size={18} /></span>
            <div>
              <p className="text-sm font-semibold text-slate-800">Belum mendaftar?</p>
              <p className="text-xs text-slate-500">Lengkapi formulir 4 langkah, tanpa perlu scroll panjang.</p>
            </div>
          </div>
          <Link to="/public/daftar" className="btn-primary">Daftar Sekarang <ArrowRight size={15} /></Link>
        </Card>
      )}

      <p className="pb-4 text-center text-xs text-slate-400">
        Ingin tahu pengalaman peserta lain? <Link to="/public/testimoni" className="font-semibold text-brand-600 underline">Baca testimoni</Link>
        {' '}· Butuh bantuan? WA {OFFICIAL_WA} · IG {OFFICIAL_IG}
      </p>
    </div>
  )
}
