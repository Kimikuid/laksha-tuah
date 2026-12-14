import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpCircle, Award, Bell, Camera, Check, CheckCircle2, Clock3, Copy, Download, Hash, Heart, ImagePlus, Loader2, MapPin, MessageCircle, PackageCheck, Pencil, Search, Share2, ShieldCheck, Sparkles, Truck, XCircle } from 'lucide-react'
import { useStore, type StatusLookupResult, type WinnerAddressInput } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, Lightbox, Select, Textarea, useToast, type LightboxImage } from '../../components/ui'
import { qrisImageSrc, resolveArtwork } from '../../lib/assetStore'
import { PhotoImg } from '../../components/PhotoImg'
import { resolvePhotoUrls, resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { isGasEnabled, isInstagramPostUrl, normalizePostUrl, readFileAsDataUrl, resizeImageToJpeg, uploadPhotoToGas, uploadTestimonialMediaToGas, validateTestimonialMediaFile } from '../../lib/gas'
import { categoryLabel, eventIg, eventIgLink, eventWa, eventWaLink, formatBiayaRibu, formatDate, isApprovedStatus, padNumber, REGISTRATION_STAGES, rupiah, SOP_STATUS_LABELS, stageIndex, totalEngagement, validateTestimonial, validateWaNumber } from '../../lib/utils'
import { frameShareAvailability, frameShareFileName, frameShareText, frameVariantFromDesignId } from '../../lib/shareFrame'
import { participantCertificateAvailability, PARTICIPANT_CERTIFICATE_PREDICATE, participantCertificateFileName } from '../../lib/participantCertificate'
import { OfflineBanner } from './OfflineBanner'
import { upgradeMaxAdditionalPhotos } from '../../lib/packageUpgrade'
import { readLastRegistration } from '../../lib/lastRegistration'
import { normalizePaymentMethodType, paymentMethodTypeLabel } from '../../lib/paymentMethod'
import type { Registration } from '../../types'

/** Label pendek tiap tahap SOP untuk layar sempit (m26): label panjang
 *  ("Menunggu Verifikasi", "Selesai / Hadiah Terkirim") membungkus 2–3
 *  baris di grid 5 kolom HP. Label lengkap tetap tampil di ≥sm. */
const SHORT_STAGE_LABELS = ['Verifikasi', 'Terdaftar', 'Diposting', 'Dinilai', 'Selesai']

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

const emptyAddress: WinnerAddressInput = { recipientName: '', streetAddress: '', districtCity: '', postalCode: '', recipientPhone: '' }

/** Validasi nomor HP Indonesia — satu helper + satu pesan dengan server (M21). */
function isValidIdPhone(v: string): boolean {
  return validateWaNumber(v).ok
}

/**
 * Bagian pemenang di Cek Status — hanya dirender bila lookup cocok-persis
 * mengembalikan winnerInfo (peserta ini pemenang yang sudah diumumkan):
 * status pengiriman + nomor resi (TRANSFERRED/SHIPPED), dan formulir
 * "Lengkapi Alamat Pengiriman" yang bisa diedit sampai fulfillment
 * COMPLETED. Alamat tersimpan tidak pernah ditampilkan sebagai teks di
 * halaman — hanya terisi di dalam field formulir milik pemenang sendiri.
 */
function WinnerSection({ res, query: _query, onRefresh }: { res: StatusLookupResult; query: string; onRefresh: () => Promise<void> }) {
  // ADAPTASI PORT (W3) — kolisi submitWinnerAddress: live
  // `(query, registrationId, { streetAddress, ... })` async; lt2
  // `(winnerId, wa, { addressLine, ... })` sinkron. winnerId dicari dari
  // state.winners lewat registrationId, wa = WA pendaftaran terkait,
  // streetAddress dipetakan ke addressLine (WinnerAddressInput lt2 di
  // lib/utils.ts). Hasilnya objek sinkron { ok, message } — tanpa await.
  const { state, submitWinnerAddress } = useStore()
  const toast = useToast()
  const info = res.winnerInfo
  const [form, setForm] = useState<WinnerAddressInput>(() => info?.address ?? emptyAddress)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [justSaved, setJustSaved] = useState(false)
  if (!info) return null

  const submit = async () => {
    const f: WinnerAddressInput = {
      recipientName: form.recipientName.trim(),
      streetAddress: form.streetAddress.trim(),
      districtCity: form.districtCity.trim(),
      postalCode: form.postalCode.trim(),
      recipientPhone: form.recipientPhone.trim(),
    }
    if (!f.recipientName || !f.streetAddress || !f.districtCity || !f.postalCode || !f.recipientPhone) {
      setError('Semua field wajib diisi.')
      return
    }
    if (!/^\d{5}$/.test(f.postalCode)) {
      setError('Kode pos harus 5 digit angka.')
      return
    }
    if (!isValidIdPhone(f.recipientPhone)) {
      setError('Nomor HP penerima tidak valid. Gunakan nomor HP Indonesia yang aktif (contoh: 081234567890).')
      return
    }
    setError('')
    setSaving(true)
    const winner = state.winners.find((w) => w.registrationId === res.registration.id)
    if (!winner) {
      setSaving(false)
      setError('Data pemenang tidak ditemukan.')
      return
    }
    const result = await submitWinnerAddress(winner.id, res.registration.whatsappNumber, {
      recipientName: f.recipientName,
      addressLine: f.streetAddress,
      districtCity: f.districtCity,
      postalCode: f.postalCode,
      recipientPhone: f.recipientPhone,
    })
    setSaving(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    setJustSaved(true)
    setEditing(false)
    // M24: submitWinnerAddress kini async dan menunggu jawaban server —
    // toast sukses berarti server sudah mengonfirmasi alamat tersimpan.
    toast(result.message || 'Alamat pengiriman tersimpan.')
    await onRefresh()
  }

  const winPhoto = res.registration.photos.find((p) => p.id === info.selectedPhotoId) ?? res.registration.photos[0]
  // m18: foto pemenang hanya boleh diklaim sebagai foto pemenang bila
  // selectedPhotoId benar-benar cocok dengan foto peserta; bila hanya
  // jatuh ke photos[0] (C10 belum diperbaiki di mapper), caption harus
  // netral — jangan klaim foto itu yang memenangkan predikat.
  const isWinningPhoto = !!info.selectedPhotoId && res.registration.photos.some((p) => p.id === info.selectedPhotoId)

  return (
    <div className="mt-3 space-y-2.5">
      {/* Spanduk pemenang: foto kemenangan selalu tampil bersama predikatnya. */}
      <div className="flex items-center gap-3 rounded-xl border border-gold-300 bg-gold-50 px-3 py-3 sm:px-4">
        {winPhoto && <PhotoImg photoId={winPhoto.id} src={winPhoto.rawPhotoUrl} alt={`Foto pemenang ${res.registration.childFullName}`} className="photo-frame-sm h-16 w-[52px] shrink-0 object-cover sm:h-20 sm:w-16" />}
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-gold-600"><Sparkles size={12} /> Selamat, Anda pemenang!</p>
          <p className="mt-0.5 break-words font-display text-sm font-bold leading-snug text-slate-900 sm:text-base">{info.awardTitle}</p>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-500 sm:text-xs">{isWinningPhoto ? 'Foto di samping adalah foto yang memenangkan predikat ini.' : 'Foto peserta — foto pemenang yang dipilih panitia belum tersedia di sini.'}</p>
        </div>
      </div>
      {(info.fulfillmentStatus === 'TRANSFERRED' || info.fulfillmentStatus === 'SHIPPED' || info.fulfillmentStatus === 'COMPLETED') && (
        <div className="rounded-xl border border-gold-300 bg-gold-50 px-3 py-3 sm:px-4">
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-gold-800 sm:text-sm">
            {info.fulfillmentStatus === 'COMPLETED' ? <PackageCheck size={15} /> : <Truck size={15} />}
            {info.fulfillmentStatus === 'TRANSFERRED' && 'Hadiah sudah ditransfer'}
            {info.fulfillmentStatus === 'SHIPPED' && 'Hadiah sedang dikirim'}
            {info.fulfillmentStatus === 'COMPLETED' && 'Pengiriman hadiah selesai'}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-gold-800/80 sm:text-[13px]">
            {info.fulfillmentStatus === 'TRANSFERRED' && 'Panitia sudah memproses pengiriman hadiah Anda. Pantau halaman ini untuk nomor resi bila hadiah dikirim sebagai paket.'}
            {info.fulfillmentStatus === 'SHIPPED' && 'Paket hadiah Anda sudah diserahkan ke ekspedisi dan sedang dalam perjalanan.'}
            {info.fulfillmentStatus === 'COMPLETED' && 'Seluruh hadiah sudah tuntas dikirim. Terima kasih sudah berpartisipasi!'}
          </p>
          {info.trackingNumber && info.fulfillmentStatus !== 'TRANSFERRED' && (
            <p className="mt-1.5 text-[12px] text-gold-800 sm:text-[13px]">Nomor resi: <strong className="font-mono">{info.trackingNumber}</strong></p>
          )}
        </div>
      )}

      {info.addressLocked ? (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-3 sm:px-4">
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-slate-700 sm:text-sm"><MapPin size={15} className="text-brand-600" /> Alamat sudah dikirim</p>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-500 sm:text-[13px]">Pengiriman hadiah sudah selesai sehingga alamat tidak bisa diubah lagi. Bila ada kendala, hubungi panitia lewat WhatsApp.</p>
        </div>
      ) : info.addressSubmitted && !editing ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 sm:px-4">
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-emerald-800 sm:text-sm"><CheckCircle2 size={15} /> Alamat tersimpan — hadiah akan dikirim ke alamat ini</p>
          {info.addressSubmittedAt && (
            <p className="mt-1 text-[12px] text-emerald-700 sm:text-[13px]">Terakhir disimpan {formatDate(info.addressSubmittedAt, true)}. Alamat lengkap hanya terlihat oleh panitia.</p>
          )}
          <Button size="sm" variant="ghost" className="mt-2.5" onClick={() => { setJustSaved(false); setEditing(true) }}>
            <Pencil size={13} /> Ubah alamat
          </Button>
        </div>
      ) : (
        <div className="rounded-xl border border-brand-200 bg-brand-50/60 px-3 py-3 sm:px-4">
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-brand-800 sm:text-sm"><MapPin size={15} /> Lengkapi Alamat Pengiriman</p>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-600 sm:text-[13px]">
            Selamat, Anda pemenang <strong>{info.awardTitle}</strong>! Isi alamat lengkap agar panitia bisa mengirim hadiah ke rumah Anda. Alamat ini hanya terlihat oleh panitia dan bisa diubah sampai pengiriman selesai.
          </p>
          {justSaved && (
            <p className="mt-2 flex items-center gap-1.5 text-[12px] font-semibold text-emerald-700"><CheckCircle2 size={13} /> Alamat tersimpan di perangkat — sedang disinkronkan ke server.</p>
          )}
          <div className="mt-2.5 space-y-2">
            <Input label="Nama penerima" value={form.recipientName} onChange={(e) => setForm({ ...form, recipientName: e.target.value })} placeholder="Nama orang yang menerima paket" />
            <Textarea label="Alamat lengkap" value={form.streetAddress} onChange={(e) => setForm({ ...form, streetAddress: e.target.value })} placeholder="Jalan, nomor rumah, RT/RW, kelurahan/desa" rows={2} />
            {/* m26: 1 kolom di HP — kecamatan + kode pos tidak lagi
                berdempetan di layar sempit. */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input label="Kecamatan / kota" value={form.districtCity} onChange={(e) => setForm({ ...form, districtCity: e.target.value })} placeholder="Kecamatan, kota/kabupaten" />
              <Input label="Kode pos" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value.replace(/\D/g, '').slice(0, 5) })} placeholder="5 digit angka" inputMode="numeric" />
            </div>
            <Input label="Nomor HP penerima" value={form.recipientPhone} onChange={(e) => setForm({ ...form, recipientPhone: e.target.value })} placeholder="Contoh: 081234567890" inputMode="tel" />
          </div>
          {error && <p className="mt-2 text-[12px] font-medium text-rose-600" role="alert">{error}</p>}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void submit()} disabled={saving}>
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} {saving ? 'Menyimpan…' : 'Simpan alamat'}
            </Button>
            {info.addressSubmitted && (
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>Batal</Button>
            )}
          </div>
        </div>
      )}
      {info.fulfillmentStatus === 'COMPLETED' && (
        <WinnerTestimonialForm res={res} testimonialToken={res.testimonialToken} onRefresh={onRefresh} />
      )}
    </div>
  )
}

/** Ambil token magic link testimoni dari query URL (?t=...). Murni. */
export const testimonialTokenFromSearch = (search: string): string => {
  try {
    return (new URLSearchParams(search).get('t') ?? '').trim()
  } catch {
    return ''
  }
}

/**
 * Keadaan form testimoni pemenang — form hanya terbuka lewat magic link
 * (token). Dari pencarian biasa form tidak pernah muncul, diganti pesan
 * link WA. Murni (untuk unit test).
 */
export const testimonialFormState = (
  testimonialStatus: string,
  testimonialToken?: string,
): 'form' | 'waiting' | 'shown' | 'needs-link' => {
  if (testimonialStatus === 'PENDING') return 'waiting'
  if (testimonialStatus === 'APPROVED') return 'shown'
  return testimonialToken ? 'form' : 'needs-link'
}

/**
 * Formulir "Kirim Testimoni" — hanya untuk pemenang yang hadiahnya sudah
 * COMPLETED. Teks boleh kosong bila ada media; media (foto/video, maks.
 * 10 MB) diunggah dulu lewat uploadTestimonialMedia lalu diserahkan
 * referensinya ke submitWinnerTestimonial (server memvalidasi ulang:
 * Winner COMPLETED, token magic link cocok, satu testimoni PENDING/APPROVED
 * per pendaftaran, postUrl harus postingan/reel Instagram). Status testimoni
 * dibaca dari lookup — PENDING/APPROVED menggantikan formulir dengan catatan.
 */
export function WinnerTestimonialForm({ res, testimonialToken, onRefresh }: { res: StatusLookupResult; testimonialToken?: string; onRefresh: () => Promise<void> }) {
  const { submitWinnerTestimonial } = useStore()
  const toast = useToast()
  const info = res.winnerInfo
  const [name, setName] = useState('')
  const [body, setBody] = useState('')
  const [postUrl, setPostUrl] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  if (!info) return null
  const formState = testimonialFormState(info.testimonialStatus, testimonialToken)
  if (formState === 'waiting') {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 sm:px-4">
        <p className="flex items-center gap-1.5 text-[13px] font-bold text-amber-800 sm:text-sm"><Clock3 size={15} /> Testimoni menunggu persetujuan</p>
        <p className="mt-1 text-[12px] leading-relaxed text-amber-800/80 sm:text-[13px]">Terima kasih! Testimoni Anda sedang ditinjau Owner dan akan tampil di halaman Testimoni setelah disetujui.</p>
      </div>
    )
  }
  if (formState === 'shown') {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 sm:px-4">
        <p className="flex items-center gap-1.5 text-[13px] font-bold text-emerald-800 sm:text-sm"><CheckCircle2 size={15} /> Testimoni Anda sudah tampil</p>
        <p className="mt-1 text-[12px] leading-relaxed text-emerald-800/80 sm:text-[13px]">Terima kasih sudah berbagi! Testimoni Anda bisa dilihat di halaman Testimoni.</p>
        <Link to="/public/testimoni" className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-800 underline sm:text-[13px]">Lihat halaman Testimoni</Link>
      </div>
    )
  }
  if (formState === 'needs-link') {
    return (
      <div className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-3 sm:px-4">
        <p className="flex items-center gap-1.5 text-[13px] font-bold text-slate-700 sm:text-sm"><MessageCircle size={15} /> Kirim Testimoni</p>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-500 sm:text-[13px]">Link testimoni dikirim via WA oleh panitia setelah hadiah diterima. Buka link itu untuk mengirim testimoni Anda — demi keamanan, form testimoni hanya bisa dibuka lewat link tersebut.</p>
      </div>
    )
  }
  const onPickFile = (f: File | null) => {
    setError('')
    if (!f) { setFile(null); setPreviewUrl(''); return }
    const check = validateTestimonialMediaFile(f)
    if (!check.ok) { setError(check.message ?? 'File tidak valid.'); return }
    setFile(f)
    setPreviewUrl(URL.createObjectURL(f))
  }
  const submit = async () => {
    const trimmedName = name.trim()
    if (trimmedName.length < 2 || trimmedName.length > 100) { setError('Nama harus 2–100 karakter.'); return }
    const trimmedBody = body.trim()
    if (trimmedBody) {
      const check = validateTestimonial(trimmedBody)
      if (!check.ok) { setError(check.message ?? 'Testimoni tidak valid.'); return }
    }
    if (!trimmedBody && !file) { setError('Tulis testimoni atau lampirkan foto/video.'); return }
    const normalizedUrl = postUrl ? normalizePostUrl(postUrl) : ''
    if (normalizedUrl && !isInstagramPostUrl(normalizedUrl)) { setError('Link postingan harus berupa URL postingan atau reel Instagram (instagram.com/p/... atau /reel/...).'); return }
    setError('')
    setSending(true)
    try {
      let mediaRef: { mediaType: 'photo' | 'video'; mediaFileId: string; mediaMessageId: number; mediaChatId: number | string } | null = null
      if (file) {
        const check = validateTestimonialMediaFile(file)
        if (!check.ok || !check.mediaType) { setError(check.message ?? 'File tidak valid.'); setSending(false); return }
        const dataUrl = check.mediaType === 'photo' ? await resizeImageToJpeg(file) : await readFileAsDataUrl(file)
        mediaRef = await uploadTestimonialMediaToGas(dataUrl, { registrationId: res.registration.id, eventId: res.registration.eventId, mediaType: check.mediaType, fileName: file.name, testimonialToken })
      }
      const result = await submitWinnerTestimonial({
        registrationId: res.registration.id,
        eventId: res.registration.eventId,
        name: trimmedName,
        body: trimmedBody,
        mediaType: mediaRef?.mediaType,
        mediaFileId: mediaRef?.mediaFileId,
        mediaMessageId: mediaRef?.mediaMessageId,
        mediaChatId: mediaRef?.mediaChatId,
        postUrl: normalizedUrl,
        testimonialToken,
      })
      setSending(false)
      if (!result.ok) { setError(result.message); return }
      toast(result.message)
      await onRefresh()
    } catch (e) {
      setSending(false)
      setError(e instanceof Error ? e.message : 'Gagal mengirim testimoni.')
    }
  }
  return (
    <div className="rounded-xl border border-brand-200 bg-brand-50/60 px-3 py-3 sm:px-4">
      <p className="flex items-center gap-1.5 text-[13px] font-bold text-brand-800 sm:text-sm"><MessageCircle size={15} /> Kirim Testimoni</p>
      <p className="mt-1 text-[12px] leading-relaxed text-slate-600 sm:text-[13px]">
        Hadiah sudah Anda terima — ceritakan pengalaman Anda! Testimoni bisa berupa tulisan, foto, atau video, dan akan tampil di halaman Testimoni setelah disetujui Owner.
      </p>
      <div className="mt-2.5 space-y-2">
        <Input label="Nama Anda" value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Ibu Sari" />
        <Textarea label="Cerita Anda (opsional bila ada foto/video)" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Ceritakan pengalaman mengikuti Laksha Tuah…" rows={3} />
        <div>
          <label className="mb-1 block text-[12px] font-semibold text-slate-700">Foto / video (opsional, maks. 10 MB)</label>
          <input
            type="file"
            accept="image/*,video/*"
            onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
            className="w-full text-[12px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-100 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-brand-800"
          />
          {file && previewUrl && (
            <div className="mt-2 flex items-start gap-2">
              {file.type.startsWith('video/') ? (
                <video src={previewUrl} controls className="h-24 w-auto rounded-lg border border-[var(--line)] object-contain" />
              ) : (
                <img src={previewUrl} alt="Pratinjau media testimoni" className="h-24 w-auto rounded-lg border border-[var(--line)] object-contain" />
              )}
              <div className="min-w-0">
                <p className="break-words text-[12px] text-slate-600">{file.name}</p>
                <Button size="sm" variant="ghost" className="mt-1" onClick={() => onPickFile(null)}>Hapus file</Button>
              </div>
            </div>
          )}
        </div>
        <Input label="Link postingan Instagram Anda (opsional)" value={postUrl} onChange={(e) => setPostUrl(e.target.value)} placeholder="instagram.com/p/..." inputMode="url" />
      </div>
      {error && <p className="mt-2 text-[12px] font-medium text-rose-600" role="alert">{error}</p>}
      <div className="mt-2.5">
        <Button size="sm" onClick={() => void submit()} disabled={sending}>
          {sending ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} {sending ? 'Mengirim…' : 'Kirim testimoni'}
        </Button>
      </div>
    </div>
  )
}

/**
 * Bagikan frame peserta (2026-12-12) — hanya untuk pendaftaran yang
 * sudah disetujui; tombol aktif sesudah foto diposting panitia.
 * Gambar frame dirender ulang di perangkat peserta memakai mesin
 * prototipe yang sama dengan generate Admin (hasil generate Admin
 * hanya ada di browser Admin, tidak di server): foto peserta sendiri
 * dari lookup ini + varian desain event dari server. Bagikan memakai
 * Web Share API dengan file (di HP bisa langsung ke IG Story/
 * WhatsApp); bila tidak didukung, PNG diunduh dan teks ajakan siap
 * disalin.
 */
export function ShareFrameSection({ res }: { res: StatusLookupResult }) {
  const { state } = useStore()
  const toast = useToast()
  const r = res.registration
  const [photoIdx, setPhotoIdx] = useState(0)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  if (!isApprovedStatus(r.status)) return null
  const availability = frameShareAvailability({
    status: r.status, designId: res.frameDesignId, photoCount: r.photos.length,
  })
  const shareText = frameShareText({ childName: r.childFullName, eventNumber: res.eventNumber })

  const renderFramePng = async (): Promise<Blob> => {
    const photo = r.photos[Math.min(photoIdx, r.photos.length - 1)]
    const [resolved] = await resolvePhotoUrls([photo])
    if (!resolved?.rawPhotoUrl) throw new Error('Foto belum bisa dimuat. Coba lagi sebentar.')
    const [{ createProtoFrame, exportProtoPng }, { makeFrameInfo }] = await Promise.all([
      import('../../lib/protoEngine/render'),
      import('../../lib/protoEngine/frameInfo'),
    ])
    const event = state.events.find((e) => e.id === r.eventId)
    const handle = await createProtoFrame(document.createElement('canvas'), {
      photoDataUrl: resolved.rawPhotoUrl,
      name: r.childFullName,
      sub: r.participantNumber ? `#${padNumber(r.participantNumber)} • ${categoryLabel(r.category)}` : `Event Ke-${res.eventNumber}`,
      variant: frameVariantFromDesignId(res.frameDesignId),
      info: makeFrameInfo(
        res.eventTheme,
        (state.prizes ?? []).filter((p) => p.eventId === r.eventId),
        formatBiayaRibu(res.packagePrice),
        event ? { ...event, igHandle: res.eventIgHandle || event.igHandle } : null,
        r.ageDisplay ? `Usia : ${r.ageDisplay}` : '',
        r.domicile ? `Domisili : ${r.domicile}` : '',
      ),
    })
    try {
      const dataUrl = exportProtoPng(handle)
      const blob = await (await fetch(dataUrl)).blob()
      return blob
    } finally {
      handle.dispose()
    }
  }

  const downloadBlob = (blob: Blob) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = frameShareFileName(r.childFullName, r.participantNumber)
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  const onShare = async () => {
    if (busy) return
    setBusy(true)
    try {
      const blob = await renderFramePng()
      const file = new File([blob], frameShareFileName(r.childFullName, r.participantNumber), { type: 'image/png' })
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean
        share?: (data: { files?: File[]; text?: string; title?: string }) => Promise<void>
      }
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], text: shareText, title: 'Frame Laksha Tuah Photo Contest' })
      } else {
        downloadBlob(blob)
        toast('Frame diunduh — bagikan ke IG Story/WhatsApp, teks ajakannya bisa disalin di bawah.')
      }
    } catch (e) {
      // Pengguna membatalkan lembar bagikan bukan error.
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        toast(e instanceof Error ? e.message : 'Gagal membuat frame. Coba lagi sebentar.', 'error')
      }
    } finally {
      setBusy(false)
    }
  }

  const onCopyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
      toast('Teks ajakan tersalin.')
    } catch {
      toast('Tidak bisa menyalin otomatis di perangkat ini.', 'error')
    }
  }

  return (
    <div className="mt-2.5 rounded-xl border border-brand-200 bg-brand-50/60 px-3 py-3 sm:px-4">
      <p className="flex items-center gap-1.5 text-[13px] font-bold text-brand-800 sm:text-sm"><Share2 size={15} /> Bagikan Frame Peserta</p>
      {availability.available ? (
        <>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-600 sm:text-[13px]">
            Foto sudah diposting panitia — bagikan frame-nya ke IG Story atau WhatsApp dan ajak keluarga memberi like &amp; komentar!
          </p>
          {r.photos.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Pilih foto untuk frame">
              {r.photos.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => setPhotoIdx(i)}
                  aria-label={`Pakai foto ${p.photoIndex} untuk frame`}
                  aria-pressed={photoIdx === i}
                  className={`app-press overflow-hidden rounded-lg border-2 ${photoIdx === i ? 'border-brand-600' : 'border-transparent opacity-70'}`}
                >
                  <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-12 w-10 object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void onShare()} disabled={busy}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />}
              {busy ? 'Menyiapkan frame…' : 'Bagikan Frame'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void onCopyText()}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Teks tersalin' : 'Salin teks ajakan'}
            </Button>
          </div>
        </>
      ) : (
        <p className="mt-1 text-[12px] leading-relaxed text-slate-500 sm:text-[13px]">{availability.reason}</p>
      )}
    </div>
  )
}

/**
 * E-Sertifikat peserta (2026-12-12) — semua peserta yang fotonya
 * sudah diposting bisa mengunduhnya dari Cek Status, tanpa menunggu
 * pengumuman pemenang. Render di perangkat peserta memakai mesin
 * sertifikat yang sama dengan Aset Admin/Owner (kategori
 * E_CERTIFICATE, predikat "Peserta"); hasil generate Admin di browser
 * ini dipakai bila ada. Belum diposting: tombol nonaktif + penjelasan.
 */
export function ParticipantCertificateSection({ res }: { res: StatusLookupResult }) {
  const { state } = useStore()
  const toast = useToast()
  const r = res.registration
  const [busy, setBusy] = useState(false)
  if (!isApprovedStatus(r.status)) return null
  const availability = participantCertificateAvailability(r.status)

  const onDownload = async () => {
    if (busy || !availability.available) return
    setBusy(true)
    try {
      const generated = (state.generatedDesigns ?? []).find((d) => d.templateType === 'E_CERTIFICATE' && d.registrationId === r.id)
      if (generated) {
        const url = await resolveArtwork(generated.pngKey)
        if (url) {
          const a = document.createElement('a')
          a.href = url
          a.download = participantCertificateFileName(r.childFullName, r.participantNumber)
          document.body.appendChild(a); a.click(); a.remove()
          toast('E-Sertifikat peserta diunduh.')
          return
        }
      }
      // Foto sertifikat di-resolve dulu lewat proksi getPhoto — di mode
      // GAS rawPhotoUrl kosong dan sertifikat akan tanpa foto.
      const [resolvedReg] = await resolveRegistrationPhotos([r])
      const photoUrl = resolvedReg?.photos[0]?.rawPhotoUrl ?? r.photos[0]?.rawPhotoUrl
      const { downloadCertificate } = await import('../../lib/certificate')
      const ok = await downloadCertificate(state, r, PARTICIPANT_CERTIFICATE_PREDICATE, photoUrl)
      toast(ok ? 'E-Sertifikat peserta siap cetak (300 DPI) diunduh.' : 'Template sertifikat belum tersedia — hubungi panitia.', ok ? 'success' : 'error')
    } catch {
      toast('Gagal membuat e-sertifikat. Coba lagi sebentar.', 'error')
    } finally { setBusy(false) }
  }

  return (
    <div className="mt-2.5 rounded-xl border border-gold-200 bg-gold-50/60 px-3 py-3 sm:px-4">
      <p className="flex items-center gap-1.5 text-[13px] font-bold text-brand-800 sm:text-sm"><Award size={15} /> E-Sertifikat Peserta</p>
      <p className="mt-1 text-[12px] leading-relaxed text-slate-600 sm:text-[13px]">
        {availability.available
          ? 'Foto sudah diposting panitia — unduh e-sertifikat peserta Event Ke-' + res.eventNumber + ' sebagai kenang-kenangan.'
          : availability.reason}
      </p>
      <div className="mt-2.5">
        <Button size="sm" onClick={() => void onDownload()} disabled={busy || !availability.available}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
          {busy ? 'Menyiapkan sertifikat…' : 'Unduh E-Sertifikat Peserta'}
        </Button>
      </div>
    </div>
  )
}

/**
 * Upgrade Paket (2026-12-13) — peserta terverifikasi naik ke paket
 * lebih mahal dengan hanya membayar selisihnya. Nilai paket awal penuh
 * dikreditkan (termasuk diskon kupon/promo yang sudah dipakai), jadi
 * sisa = harga paket tujuan - nilai paket awal. Peserta memilih paket
 * tujuan, melihat hitungannya, transfer sisa, lalu mengisi formulir
 * daftar-ulang khusus upgrade: bukti transfer + foto tambahan
 * (opsional, maks selisih kuota) sekaligus. Foto tambahan MENUNGGU —
 * tidak masuk lomba/galeri sebelum Admin memverifikasi semuanya di
 * menu Verifikasi; sesudah disetujui paket + foto resmi masuk
 * sekaligus, dan peserta tetap bisa menambah foto di sini sampai
 * kuota baru penuh.
 * Identitas = nomor WhatsApp yang sama seperti pendaftaran (wajib
 * diisi ulang bila pencarian memakai nomor peserta).
 */
export function UpgradeSection({ res, onRefresh }: { res: StatusLookupResult; onRefresh: () => Promise<void> }) {
  const { submitPackageUpgrade, addUpgradePhotos } = useStore()
  const toast = useToast()
  const r = res.registration
  const info = res.upgrade
  const [open, setOpen] = useState(false)
  const [toPackageId, setToPackageId] = useState('')
  const [wa, setWa] = useState(r.whatsappNumber ?? '')
  const [childBirthDate, setChildBirthDate] = useState('')
  const [methodId, setMethodId] = useState('')
  const [qrisUrl, setQrisUrl] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [upgradePhotoFiles, setUpgradePhotoFiles] = useState<File[]>([])
  const [photoFiles, setPhotoFiles] = useState<File[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Penanda seketika sesudah mengajukan (lookup ulang mode lokal bisa
  // membaca state sebelum pengajuan tersimpan).
  const [justSubmitted, setJustSubmitted] = useState<{ toPackageName: string; amountDue: number; pendingPhotoCount: number } | null>(null)
  if (!info) return null
  const latest = info.latest
  const selected = info.options.find((o) => o.id === toPackageId) ?? info.options[0]
  const remainingPhotos = Math.max(0, info.photoQuota - info.photoCount)
  const maxAdditionalPhotos = selected ? upgradeMaxAdditionalPhotos(info.photoCount, selected.photoQuota) : 0
  const showForm = info.eligible && open
  const showAddPhotos = info.canAddPhotos && remainingPhotos > 0
  const selectedMethod = info.paymentMethods.find((m) => m.id === methodId) ?? info.paymentMethods[0]
  useEffect(() => {
    let alive = true
    void qrisImageSrc(selectedMethod?.qrisImageKey || undefined).then((url) => { if (alive) setQrisUrl(url ?? '') })
    return () => { alive = false }
  }, [selectedMethod?.qrisImageKey])

  const submitUpgrade = async () => {
    if (!selected) { setError('Pilih paket tujuan dulu.'); return }
    if (!selectedMethod) { setError('Metode pembayaran untuk event ini belum diatur Owner. Hubungi Admin lewat WhatsApp untuk upgrade paket.'); return }
    if (!wa.trim()) { setError('Isi nomor WhatsApp yang dipakai saat mendaftar.'); return }
    if (!childBirthDate) { setError('Isi tanggal lahir anak untuk verifikasi identitas.'); return }
    if (!proofFile) { setError('Unggah bukti transfer sisa pembayaran dulu.'); return }
    if (upgradePhotoFiles.length > maxAdditionalPhotos) {
      setError(`Foto tambahan maksimal ${maxAdditionalPhotos} foto untuk paket ${selected.name}. Kurangi pilihan fotomu.`)
      return
    }
    setError('')
    setBusy(true)
    try {
      const dataUrl = await resizeImageToJpeg(proofFile)
      let proofPhotoId = dataUrl
      let draftId = ''
      if (isGasEnabled()) {
        draftId = `upgrade-proof-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
        const uploaded = await uploadPhotoToGas(dataUrl, {
          caption: `Bukti upgrade paket ${r.childFullName}`,
          draftId, childName: r.childFullName, isPaymentProof: true,
          registrationId: r.id, whatsappNumber: wa.trim(), childBirthDate,
        })
        proofPhotoId = uploaded.photoId
      }
      // Foto tambahan formulir daftar-ulang: diunggah sebagai foto
      // MENUNGGU (topik staf khusus, bukan topik peserta/galeri) —
      // resmi masuk hanya sesudah Admin menyetujui pengajuan ini.
      let photoIds: string[] = []
      let photoDraftId = ''
      if (upgradePhotoFiles.length > 0) {
        const dataUrls: string[] = []
        for (const f of upgradePhotoFiles) dataUrls.push(await resizeImageToJpeg(f))
        photoIds = dataUrls
        if (isGasEnabled()) {
          photoDraftId = `upgrade-pending-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
          photoIds = []
          for (let i = 0; i < dataUrls.length; i++) {
            const uploaded = await uploadPhotoToGas(dataUrls[i], {
              caption: `Foto tambahan menunggu verifikasi upgrade ${r.childFullName}`,
              registrationId: r.id, whatsappNumber: wa.trim(), childBirthDate,
              draftId: photoDraftId, childName: r.childFullName,
              photoIndex: info.photoCount + i + 1,
            })
            photoIds.push(uploaded.photoId)
          }
        }
      }
      const result = await submitPackageUpgrade({
        registrationId: r.id, whatsappNumber: wa.trim(), childBirthDate,
        toPackageId: selected.id, proofPhotoId, draftId,
        paymentMethodId: selectedMethod.id, photoIds, photoDraftId,
      })
      setBusy(false)
      if (!result.ok) { setError(result.message); return }
      toast(result.message)
      setJustSubmitted({ toPackageName: selected.name, amountDue: result.amountDue ?? selected.amountDue, pendingPhotoCount: upgradePhotoFiles.length })
      setOpen(false)
      setProofFile(null)
      setUpgradePhotoFiles([])
      await onRefresh()
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : 'Gagal mengajukan upgrade. Coba lagi sebentar.')
    }
  }

  const submitPhotos = async () => {
    if (!wa.trim()) { setError('Isi nomor WhatsApp yang dipakai saat mendaftar.'); return }
    if (!childBirthDate) { setError('Isi tanggal lahir anak untuk verifikasi identitas.'); return }
    if (photoFiles.length === 0) { setError('Pilih foto yang mau ditambahkan dulu.'); return }
    if (photoFiles.length > remainingPhotos) {
      setError(`Kuota paketmu ${info.photoQuota} foto dan sudah terisi ${info.photoCount} foto — hanya bisa menambah ${remainingPhotos} foto lagi.`)
      return
    }
    setError('')
    setBusy(true)
    try {
      const dataUrls: string[] = []
      for (const f of photoFiles) dataUrls.push(await resizeImageToJpeg(f))
      let photoIds = dataUrls
      let draftId = ''
      if (isGasEnabled()) {
        draftId = `upgrade-photo-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
        photoIds = []
        for (let i = 0; i < dataUrls.length; i++) {
          const uploaded = await uploadPhotoToGas(dataUrls[i], {
            caption: `Foto tambahan ${r.childFullName}`,
            registrationId: r.id, whatsappNumber: wa.trim(), childBirthDate,
            draftId, childName: r.childFullName, photoIndex: info.photoCount + i + 1,
          })
          photoIds.push(uploaded.photoId)
        }
      }
      const result = await addUpgradePhotos({
        registrationId: r.id, whatsappNumber: wa.trim(), childBirthDate, photoIds, draftId,
      })
      setBusy(false)
      if (!result.ok) { setError(result.message); return }
      toast(result.message)
      setPhotoFiles([])
      await onRefresh()
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : 'Gagal menambah foto. Coba lagi sebentar.')
    }
  }

  return (
    <div className="mt-2.5 rounded-xl border border-brand-200 bg-brand-50/60 px-3 py-3 sm:px-4">
      <p className="flex items-center gap-1.5 text-[13px] font-bold text-brand-800 sm:text-sm"><ArrowUpCircle size={15} /> Upgrade Paket</p>
      <p className="mt-1 text-[12px] leading-relaxed text-slate-600 sm:text-[13px]">
        Paketmu sekarang <strong>{info.currentPackageName || r.packageName || '-'}</strong> ({info.photoCount}/{info.photoQuota} foto).
        Naik ke paket yang lebih tinggi cukup membayar selisihnya — nilai paket awalmu dikreditkan penuh
        {info.discountKept > 0 ? `, termasuk diskon ${rupiah(info.discountKept)} yang sudah kamu pakai` : ''}.
      </p>

      {(latest?.status === 'PENDING' || justSubmitted) && (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-[12px] leading-relaxed text-amber-900">
          <Clock3 size={14} className="mt-0.5 shrink-0" />
          <span>Pengajuan upgrade ke <strong>{latest?.status === 'PENDING' ? latest.toPackageName : justSubmitted?.toPackageName}</strong> (sisa {rupiah(latest?.status === 'PENDING' ? latest.amountDue : justSubmitted?.amountDue ?? 0)}) sedang menunggu verifikasi Admin. Paketmu berubah setelah disetujui.{(latest?.status === 'PENDING' ? latest.pendingPhotoCount : justSubmitted?.pendingPhotoCount ?? 0) > 0 ? ` ${(latest?.status === 'PENDING' ? latest.pendingPhotoCount : justSubmitted?.pendingPhotoCount)} foto tambahanmu ikut menunggu — resmi masuk lomba setelah disetujui, belum tampil di galeri.` : ''}</span>
        </p>
      )}
      {latest?.status === 'APPROVED' && (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-2 text-[12px] leading-relaxed text-emerald-900">
          <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
          <span>Upgrade ke <strong>{latest.toPackageName}</strong> sudah disetujui — paket dan kuota fotomu mengikuti paket baru, nomor peserta tetap sama.</span>
        </p>
      )}
      {latest?.status === 'REJECTED' && (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-rose-50 px-2.5 py-2 text-[12px] leading-relaxed text-rose-900">
          <XCircle size={14} className="mt-0.5 shrink-0" />
          <span>Pengajuan upgrade ke <strong>{latest.toPackageName}</strong> belum disetujui{latest.rejectionReason ? ` — alasan: ${latest.rejectionReason}` : ''}. Kamu bisa mengajukan lagi dengan bukti yang benar.</span>
        </p>
      )}

      {!info.eligible && !showAddPhotos && latest?.status !== 'PENDING' && (
        <p className="mt-2 text-[12px] leading-relaxed text-slate-500 sm:text-[13px]">{info.reason}</p>
      )}

      {info.eligible && !open && !justSubmitted && (
        <div className="mt-2.5">
          <Button size="sm" onClick={() => setOpen(true)}>
            <ArrowUpCircle size={14} /> Upgrade Paket — Bayar Selisih Saja
          </Button>
        </div>
      )}

      {showForm && selected && (
        <div className="mt-2.5 space-y-2.5">
          <Select
            label="Pilih paket tujuan"
            value={selected.id}
            onChange={(e) => setToPackageId(e.target.value)}
            aria-label="Pilih paket tujuan upgrade"
          >
            {info.options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} — {rupiah(o.price)} ({o.photoQuota} foto{o.trophyText ? ` + ${o.trophyText}` : ''})
              </option>
            ))}
          </Select>
          <div className="rounded-lg bg-white px-3 py-2.5 text-[12px] leading-relaxed text-slate-700 sm:text-[13px]">
            <p className="flex justify-between gap-2"><span>Harga {selected.name}</span><strong>{rupiah(selected.price)}</strong></p>
            <p className="flex justify-between gap-2"><span>Nilai paket awalmu ({info.currentPackageName})</span><span>− {rupiah(info.currentAmount)}</span></p>
            {info.discountKept > 0 && (
              <p className="text-[11px] text-slate-500">Sudah termasuk diskon {rupiah(info.discountKept)} yang kamu pakai saat daftar — diskonnya tetap berlaku, kupon tidak bisa dipakai ulang.</p>
            )}
            <p className="mt-1 flex justify-between gap-2 border-t border-[var(--line)] pt-1.5 text-[13px] sm:text-sm">
              <span className="font-bold">Sisa yang kamu transfer</span>
              <strong className="text-brand-800">{rupiah(selected.amountDue)}</strong>
            </p>
            <p className="text-[11px] text-slate-500">Sesudah disetujui: kuota {selected.photoQuota} foto{selected.trophyText ? ` dan hadiah paket ${selected.trophyText}` : ''} berlaku, nomor peserta tetap.</p>
          </div>
          <div className="space-y-1.5">
            <p className="text-[12px] font-semibold text-slate-700">Pilih metode pembayaran sisa {rupiah(selected.amountDue)}</p>
            {info.paymentMethods.length === 0 ? (
              <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-[12px] leading-relaxed text-amber-900">
                Metode pembayaran untuk event ini belum diatur Owner, jadi upgrade belum bisa diajukan dari sini. Hubungi Admin lewat WhatsApp ya.
              </p>
            ) : (
              <>
                <div className="grid gap-1.5" role="radiogroup" aria-label="Pilih metode pembayaran sisa upgrade">
                  {info.paymentMethods.map((m) => {
                    const active = selectedMethod?.id === m.id
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setMethodId(m.id)}
                        className={`app-press flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left ${active ? 'border-brand-600 bg-white ring-2 ring-brand-100' : 'border-[var(--line)] bg-white/70'}`}
                      >
                        <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${active ? 'border-brand-700' : 'border-slate-300'}`}>
                          {active && <span className="h-2 w-2 rounded-full bg-brand-700" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-[13px] font-bold text-slate-800">{m.label} <span className="font-semibold text-slate-400">· {paymentMethodTypeLabel(normalizePaymentMethodType(m.kind, m.label))}</span></span>
                          {(m.accountNumber || m.accountName) && (
                            <span className="block break-words text-[12px] text-slate-600">
                              {m.accountNumber ? <strong className="font-mono">{m.accountNumber}</strong> : ''}
                              {m.accountName ? ` a.n. ${m.accountName}` : ''}
                            </span>
                          )}
                        </span>
                        {active && <Check size={16} className="shrink-0 text-brand-700" />}
                      </button>
                    )
                  })}
                </div>
                {selectedMethod && normalizePaymentMethodType(selectedMethod.kind, selectedMethod.label) === 'QRIS' && selectedMethod.qrisImageKey && qrisUrl && (
                  <div className="rounded-xl bg-white px-3 py-2.5 text-center">
                    <img src={qrisUrl} alt={`QRIS ${selectedMethod.label}`} className="mx-auto max-h-56 w-auto rounded-lg" />
                    <p className="mt-1.5 text-[12px] text-slate-600">Scan QRIS ini, transfer sebesar <strong>{rupiah(selected.amountDue)}</strong></p>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="space-y-2 rounded-xl border border-brand-100 bg-white/70 px-3 py-2.5">
            <p className="flex items-start gap-1.5 text-[12px] leading-relaxed text-slate-600">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand-700" />
              <span><strong className="text-slate-800">Verifikasi identitas.</strong> Halaman status bisa dibuka siapa pun yang tahu nomor peserta, jadi untuk mengajukan upgrade kami perlu memastikan ini benar orang tua peserta. Isi nomor WhatsApp dan tanggal lahir anak persis seperti saat mendaftar.</span>
            </p>
            <Input
              label="Nomor WhatsApp saat mendaftar"
              value={wa}
              onChange={(e) => setWa(e.target.value)}
              placeholder="Contoh: 081234567890"
              inputMode="tel"
            />
            <Input
              label="Tanggal lahir anak"
              type="date"
              value={childBirthDate}
              onChange={(e) => setChildBirthDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-slate-700">Bukti transfer sisa {rupiah(selected.amountDue)}</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              className="w-full text-[12px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-100 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-brand-800"
            />
            {proofFile && <p className="mt-1 break-words text-[11px] text-slate-500">{proofFile.name}</p>}
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-slate-700">
              Foto tambahan untuk paket {selected.name} (opsional, maks {maxAdditionalPhotos} foto)
            </label>
            <p className="mb-1.5 text-[11px] leading-relaxed text-slate-500">
              Seperti daftar ulang khusus upgrade: isi sekalian foto barumu di sini. Foto
              menunggu verifikasi Admin bersama bukti transfer — belum masuk lomba/galeri,
              resmi masuk setelah upgrade disetujui. Boleh dikosongkan, foto bisa ditambah
              kemudian setelah disetujui.
            </p>
            <input
              type="file"
              accept="image/*"
              multiple
              aria-label="Foto tambahan upgrade"
              onChange={(e) => setUpgradePhotoFiles(Array.from(e.target.files ?? []).slice(0, maxAdditionalPhotos))}
              className="w-full text-[12px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-100 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-brand-800"
            />
            {upgradePhotoFiles.length > 0 && (
              <p className="mt-1 break-words text-[11px] text-slate-500">
                {upgradePhotoFiles.length} foto tambahan dipilih: {upgradePhotoFiles.map((f) => f.name).join(', ')}
              </p>
            )}
          </div>
          {error && <p className="text-[12px] font-medium text-rose-600" role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void submitUpgrade()} disabled={busy || !selectedMethod}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              {busy ? 'Mengirim…' : 'Ajukan Upgrade'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Batal</Button>
          </div>
        </div>
      )}

      {showAddPhotos && (
        <div className="mt-3 border-t border-brand-100 pt-2.5">
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-brand-800"><ImagePlus size={15} /> Tambah Foto</p>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-600 sm:text-[13px]">
            Kuota paketmu {info.photoQuota} foto, sudah terisi {info.photoCount} — kamu masih bisa menambah {remainingPhotos} foto lagi.
          </p>
          <div className="mt-2 space-y-2">
            <p className="flex items-start gap-1.5 text-[12px] leading-relaxed text-slate-600">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand-700" />
              <span><strong className="text-slate-800">Verifikasi identitas dulu.</strong> Supaya orang lain tidak bisa menambah foto atas nama peserta ini, isi nomor WhatsApp dan tanggal lahir anak persis seperti saat mendaftar.</span>
            </p>
            <Input
              label="Nomor WhatsApp saat mendaftar"
              value={wa}
              onChange={(e) => setWa(e.target.value)}
              placeholder="Contoh: 081234567890"
              inputMode="tel"
            />
            <Input
              label="Tanggal lahir anak"
              type="date"
              value={childBirthDate}
              onChange={(e) => setChildBirthDate(e.target.value)}
            />
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => setPhotoFiles(Array.from(e.target.files ?? []).slice(0, remainingPhotos))}
              className="w-full text-[12px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-100 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-brand-800"
            />
            {photoFiles.length > 0 && (
              <p className="text-[11px] text-slate-500">{photoFiles.length} foto dipilih: {photoFiles.map((f) => f.name).join(', ')}</p>
            )}
            {error && !showForm && <p className="text-[12px] font-medium text-rose-600" role="alert">{error}</p>}
            <Button size="sm" onClick={() => void submitPhotos()} disabled={busy || photoFiles.length === 0}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
              {busy ? 'Mengunggah…' : `Tambah ${photoFiles.length || ''} Foto`.trim()}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export function Status() {
  const { state, lookupStatus, resolveTestimonialToken } = useStore()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [results, setResults] = useState<StatusLookupResult[]>([])
  const [searching, setSearching] = useState(false)
  /** Nomor urut pencarian — jawaban dari pencarian lama yang datang
   *  terlambat (lookup GAS bisa ~30 dtk) tidak boleh menimpa hasil
   *  pencarian terbaru. */
  const searchSeqRef = useRef(0)
  const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(null)
  const [copiedId, setCopiedId] = useState('')
  // Magic link testimoni (?t=...): hasil resolve menggantikan pencarian
  // biasa — form testimoni hanya muncul dari jalur ini.
  const [tokenMode, setTokenMode] = useState(false)
  const [tokenState, setTokenState] = useState<{ token: string; status: 'idle' | 'loading' | 'error'; message: string }>({ token: '', status: 'idle', message: '' })

  // Resolve sekali saat halaman dibuka lewat magic link.
  useEffect(() => {
    const t = testimonialTokenFromSearch(searchParams.toString())
    if (!t) return
    let cancelled = false
    setTokenState({ token: t, status: 'loading', message: '' })
    resolveTestimonialToken(t)
      .then((result) => {
        if (cancelled) return
        setResults([result])
        setTokenMode(true)
        setTokenState({ token: t, status: 'idle', message: '' })
      })
      .catch((e) => {
        if (cancelled) return
        setResults([])
        setTokenState({ token: t, status: 'error', message: e instanceof Error ? e.message : 'Link testimoni tidak valid.' })
      })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Baru saja mendaftar dari perangkat ini: langsung buka status
  // pendaftaran itu tanpa mengetik nomor (penanda lokal dari Daftar).
  // Pencarian lain tetap tersedia lewat kolom di atas.
  useEffect(() => {
    if (testimonialTokenFromSearch(searchParams.toString())) return
    const marker = readLastRegistration()
    if (!marker) return
    setQuery(marker.whatsapp)
    void onSearch(marker.whatsapp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const copyNumber = async (r: Registration) => {
    const text = padNumber(r.participantNumber ?? 0)
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(r.id)
      toast(`Nomor peserta ${text} tersalin.`)
      setTimeout(() => setCopiedId(''), 2000)
    } catch {
      toast('Tidak bisa menyalin otomatis di perangkat ini.', 'error')
    }
  }

  // Pencarian berjalan di server dengan kecocokan PERSIS nomor WhatsApp
  // atau nomor peserta ("#001") — halaman ini tidak pernah menerima daftar
  // peserta, jadi data peserta lain tidak pernah sampai ke perangkat tamu.
  // Pencarian IG / nama TIDAK didukung (privasi).
  const onSearch = async (override?: string) => {
    const q = (override ?? query).trim()
    setSubmitted(q)
    setTokenMode(false)
    if (!q) { setResults([]); return }
    // Temuan review 2026-12-10: "Data tidak ditemukan" sempat tampil
    // padahal pencarian masih jalan (~30 dtk). Hasil lama dibersihkan
    // dulu supaya tidak menyesatkan, dan status "tidak ditemukan" hanya
    // boleh tampil bila pencarian SUDAH selesai (lihat render di bawah).
    const seq = searchSeqRef.current + 1
    searchSeqRef.current = seq
    setResults([])
    setSearching(true)
    try {
      const found = await lookupStatus(q)
      if (searchSeqRef.current !== seq) return
      setResults(found)
    } catch {
      if (searchSeqRef.current !== seq) return
      setResults([])
      toast('Pencarian gagal. Coba lagi sebentar.', 'error')
    } finally {
      if (searchSeqRef.current === seq) setSearching(false)
    }
  }

  // Muat ulang hasil lookup yang sama (dipakai setelah alamat pemenang
  // disimpan, agar status alamat & formulir langsung terbarui). Dalam
  // mode magic link, resolve ulang tokennya (bukan lookup pencarian).
  const refreshResults = async () => {
    if (tokenMode && tokenState.token) {
      try {
        setResults([await resolveTestimonialToken(tokenState.token)])
      } catch {
        /* hasil lama tetap tampil */
      }
      return
    }
    if (!submitted) return
    try {
      setResults(await lookupStatus(submitted))
    } catch {
      /* hasil lama tetap tampil */
    }
  }

  const activeStep = (status: Registration['status']) => stageIndex(status) + 1
  const activeEvent = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]

  return (
    <div className="mx-auto max-w-4xl space-y-2.5">
      <OfflineBanner />
      <div className="rounded-2xl border border-[var(--line)] bg-white px-3.5 py-3 sm:px-6 sm:py-4">
        <Badge tone="amber"><Sparkles size={12} /> Lacak Pendaftaran</Badge>
        <h1 className="mt-1.5 font-display text-lg font-bold text-slate-900 sm:mt-2 sm:text-2xl">Cek Status Pendaftaran</h1>
        <p className="mt-0.5 max-w-xl text-[11px] leading-snug text-slate-500 sm:mt-1 sm:text-[13px] sm:leading-relaxed">
          Cari berdasarkan nomor WhatsApp yang dipakai saat mendaftar, atau nomor peserta — harus sama persis.
        </p>
      </div>

      <Card className="p-3 sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input className="flex-1" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void onSearch()} placeholder="Contoh: 081234567890 atau #001" />
          <div className="flex items-end"><Button onClick={() => void onSearch()} disabled={searching} className="w-full sm:w-auto"><Search size={16} /> {searching ? 'Mencari…' : 'Cari Status'}</Button></div>
        </div>
        <p className="mt-2 text-[11px] leading-snug text-slate-400">Tekan Enter atau tombol Cari. Gunakan nomor WhatsApp persis seperti saat mendaftar, atau nomor peserta (contoh: #001) — pencarian nama anak tidak tersedia demi privasi peserta.</p>
      </Card>

      {tokenState.status === 'loading' && (
        <p className="flex items-center gap-2 px-1 text-xs text-slate-500"><Loader2 size={14} className="animate-spin" /> Membuka link testimoni…</p>
      )}

      {tokenState.status === 'error' && (
        <EmptyState
          icon={<XCircle size={28} />}
          title="Link testimoni tidak valid"
          description={tokenState.message || 'Link ini tidak bisa dipakai. Minta link baru ke panitia lewat WhatsApp.'}
        />
      )}

      {submitted && !searching && results.length > 0 && (
        <p className="px-1 text-xs text-slate-500">Ditemukan <strong className="text-brand-600">{results.length}</strong> pendaftaran untuk “{submitted}”.</p>
      )}

      {/* "Mencari…" tampil SELAMA pencarian berjalan; "Data tidak
          ditemukan" HANYA sesudah pencarian selesai tanpa hasil. */}
      {submitted && searching && (
        <p role="status" className="flex items-center gap-2 px-1 text-xs text-slate-500"><Loader2 size={14} className="animate-spin" /> Mencari “{submitted}”…</p>
      )}

      {submitted && !searching && results.length === 0 && (
        <EmptyState
          icon={<Search size={28} />}
          title="Data tidak ditemukan"
          description="Pastikan kata kunci sesuai dengan data yang Anda daftarkan."
        />
      )}

      <div className="space-y-2.5">
        {results.map((res) => {
          const r = res.registration
          const info = statusInfo[r.status]
          const Icon = info.icon
          const current = activeStep(r.status)
          return (
            <Card key={r.id} className="p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-xl flex h-11 w-11 shrink-0 items-center justify-center bg-brand-700 font-display text-base font-bold text-white sm:h-[52px] sm:w-[52px] sm:text-lg">
                    {r.childFullName.charAt(0)}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-base font-bold text-slate-900 sm:text-lg">{r.childFullName}</h3>
                      <Badge tone={r.category === 'BABY' ? 'purple' : r.category === 'OPEN' ? 'amber' : 'blue'}>{categoryLabel(r.category)}</Badge>
                    </div>
                    {/* Segmen kosong disembunyikan (domisili/IG bisa kosong
                        bila pendaftaran lama tidak mengisinya). */}
                    <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs">{[`Event Ke-${res.eventNumber}`, r.ageDisplay, r.domicile, r.instagramHandle].filter(Boolean).join(' · ')}</p>
                    {/* Paket + harga yang dibayar (dikirim server lookup). */}
                    {(r.packageName || r.finalAmount > 0) && (
                      <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs">{[r.packageName, r.finalAmount > 0 ? rupiah(r.finalAmount) : ''].filter(Boolean).join(' · ')}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <Badge tone={info.tone}><Icon size={13} /> {info.label}</Badge>
                  {/* Nomor peserta dobel antar event (by design) — nama event
                      selalu tampil di tiap hasil, bukan hanya di baris meta:
                      judul dari server (lookup) atau nomor event lokal. */}
                  <Badge tone="amber">{res.eventTitle || (res.eventNumber ? `Event Ke-${res.eventNumber}` : 'Event tidak diketahui')}</Badge>
                </div>
              </div>

              {isApprovedStatus(r.status) && (
                <div className="mt-2.5 rounded-2xl border border-brand-100 bg-brand-50/60 px-3 py-2.5 sm:mt-3 sm:px-4 sm:py-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-brand-700"><Hash size={13} /> Nomor peserta</p>
                  <div className="mt-0.5 flex items-center gap-2">
                    <p className="font-display text-2xl font-bold leading-none text-slate-900 sm:text-3xl">#{padNumber(r.participantNumber ?? 0)}</p>
                    <button onClick={() => void copyNumber(r)} aria-label={`Salin nomor peserta ${padNumber(r.participantNumber ?? 0)}`} className={`app-press flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${copiedId === r.id ? 'bg-emerald-500 text-white' : 'bg-white text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100'}`}>
                      {copiedId === r.id ? <Check size={12} /> : <Copy size={12} />} {copiedId === r.id ? 'Tersalin' : 'Salin'}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">Berlaku untuk seluruh {r.photos.length} foto dalam paket ini.</p>
                  {r.status !== 'PENDING_VERIFY' && (
                    <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="flex items-center gap-1"><Heart size={13} className="text-rose-500" /> {r.likes ?? 0} like</span>
                      <span className="flex items-center gap-1"><MessageCircle size={13} className="text-brand-500" /> {r.comments ?? 0} komentar</span>
                      <span>· Total interaksi {totalEngagement(r)} (Best Popular)</span>
                    </p>
                  )}
                </div>
              )}

              {r.status === 'REJECTED' ? (
                /* Status ditolak adalah keadaan akhir tersendiri — BUKAN
                   langkah "Terdaftar" yang gagal: tampilkan panel penolakan
                   yang jelas tanpa stepper tahapan. */
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-3 sm:px-4">
                  <p className="flex items-center gap-1.5 text-[13px] font-bold text-rose-800 sm:text-sm"><XCircle size={15} /> Pendaftaran ditolak</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-rose-700 sm:text-[13px]">Alasan: {r.rejectionReason ?? 'Tidak memenuhi ketentuan.'}</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-rose-700 sm:text-[13px]">Pendaftaran ini tidak pernah masuk tahap Terdaftar. Silakan perbaiki sesuai alasan di atas lalu daftar kembali, atau hubungi panitia lewat WhatsApp.</p>
                </div>
              ) : (
              <>
              <div className="relative mt-3 grid grid-cols-5 gap-1 sm:gap-2">
                <div className="pointer-events-none absolute left-6 right-6 top-5 hidden h-0.5 bg-brand-100 sm:block sm:left-10 sm:right-10" />
                {timeline.map((step, i) => {
                  // m17: hanya tahap SEBELUM tahap berjalan yang dicentang;
                  // tahap berjalan tampil sebagai aktif (bukan selesai).
                  // Pengecualian: FULFILLED adalah tahap akhir yang sudah
                  // tercapai, jadi semuanya centang.
                  const currentIdx = current - 1
                  const done = i < currentIdx || (r.status === 'FULFILLED' && i === currentIdx)
                  const active = i === currentIdx && r.status !== 'FULFILLED'
                  return (
                    <div key={step} className={`relative flex flex-col items-center gap-0.5 rounded-lg border px-1 py-1.5 text-center text-[9px] font-medium leading-tight sm:flex-row sm:gap-2 sm:rounded-xl sm:px-3 sm:py-2 sm:text-left sm:text-xs ${done ? 'border-brand-200 bg-brand-50 text-brand-800' : active ? 'border-gold-300 bg-gold-50 text-gold-800' : 'border-[var(--line)] bg-[var(--surface-alt)]/50 text-slate-400'}`}>
                      <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full sm:h-5 sm:w-5 ${done ? 'bg-brand-700 text-white' : active ? 'bg-gold-500 text-white' : 'bg-slate-200'}`}>
                        {done ? <Check size={11} /> : i + 1}
                      </span>
                      {/* m26: label pendek di HP, label lengkap di ≥sm. */}
                      <span className="sm:hidden">{SHORT_STAGE_LABELS[i] ?? step}</span>
                      <span className="hidden sm:inline">{step}</span>
                    </div>
                  )
                })}
              </div>
              <p className="mt-2 text-[11px] text-slate-500 sm:text-xs">Tahap saat ini: <strong className="text-slate-700">{SOP_STATUS_LABELS[r.status]}</strong> · Didaftarkan {formatDate(r.createdAt, true)}.</p>
              </>
              )}

              {res.winnerInfo && (
                <WinnerSection
                  key={`${r.id}-${res.winnerInfo.addressSubmittedAt ?? ''}-${res.winnerInfo.fulfillmentStatus}`}
                  res={res}
                  query={submitted}
                  onRefresh={refreshResults}
                />
              )}

              {(() => {
                const notifs = res.notifications
                if (notifs.length === 0) return null
                return (
                  <div className="mt-2.5 rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-2.5 sm:p-3">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 sm:text-xs"><Bell size={13} className="text-brand-600" /> Pemberitahuan untuk Anda</p>
                    <ul className="mt-1.5 space-y-1.5">
                      {notifs.slice(0, 5).map((n) => (
                        <li key={n.id} className="text-[11px] leading-relaxed text-slate-600 sm:text-xs">
                          <span className="font-semibold text-slate-800">{n.title}</span>
                          <span className="text-slate-400"> · {formatDate(n.createdAt, true)}</span>
                          <span className="block">{n.message}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })()}

              {r.photos.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {r.photos.map((p, i) => {
                    // Foto yang memenangkan predikat utama ditandai bingkai
                    // resmi Laksha + label emas agar pemenang langsung tahu
                    // foto mana yang menang.
                    const isWinningPhoto = !!res.winnerInfo && res.winnerInfo.selectedPhotoId === p.id
                    return (
                      <button key={p.id} onClick={async () => {
                        // C3: Lightbox butuh URL mentah — di mode GAS diisi
                        // lewat getPhoto saat dibuka.
                        const resolved = await resolvePhotoUrls(r.photos)
                        setLightbox({ images: resolved.map((x) => ({ src: x.rawPhotoUrl, alt: `${r.childFullName} foto ${x.photoIndex}`, caption: `${r.childFullName} · Foto ke-${x.photoIndex}${res.winnerInfo && res.winnerInfo.selectedPhotoId === x.id ? ' · Foto pemenang' : ''}` })), index: i })
                      }} aria-label={`Lihat besar foto ${p.photoIndex} milik ${r.childFullName}${isWinningPhoto ? ' (foto pemenang)' : ''}`} className={`app-press relative overflow-hidden ${isWinningPhoto ? 'photo-frame-sm' : 'rounded-lg border border-[var(--line)]'}`}>
                        {/* C3: foto lewat proksi getPhoto (PhotoImg). */}
                        <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-14 w-11 object-cover sm:h-[4.5rem] sm:w-14" />
                        {isWinningPhoto && <span className="absolute inset-x-0 bottom-0 bg-gold-400 py-px text-center text-[8px] font-bold tracking-wide text-gold-900">PEMENANG</span>}
                      </button>
                    )
                  })}
                </div>
              )}

              <ShareFrameSection res={res} />
              <ParticipantCertificateSection res={res} />
              <UpgradeSection res={res} onRefresh={refreshResults} />
            </Card>
          )
        })}
      </div>

      {!submitted && activeEvent?.status === 'OPEN' && (
        <Card className="flex flex-wrap items-center justify-between gap-2.5 p-3 sm:p-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 sm:h-10 sm:w-10"><Camera size={17} /></span>
            <div>
              <p className="text-sm font-semibold text-slate-800">Belum mendaftar?</p>
              <p className="text-xs text-slate-500">Lengkapi formulir 4 langkah, tanpa perlu scroll panjang.</p>
            </div>
          </div>
          <Link to="/public/daftar" className="btn-primary">Daftar Sekarang</Link>
        </Card>
      )}

      <p className="pb-4 text-center text-xs text-slate-400">
        Ingin tahu pengalaman peserta lain? <Link to="/public/testimoni" className="font-semibold text-brand-600 underline">Baca testimoni</Link>
        {' '}· Butuh bantuan?{' '}
        <a href={eventWaLink(activeEvent)} target="_blank" rel="noreferrer" className="font-semibold text-brand-600 underline">WA {eventWa(activeEvent)}</a>
        {' '}·{' '}
        <a href={eventIgLink(activeEvent)} target="_blank" rel="noreferrer" className="font-semibold text-brand-600 underline">IG {eventIg(activeEvent)}</a>
      </p>

      <Lightbox
        images={lightbox?.images ?? []}
        index={lightbox ? lightbox.index : null}
        onClose={() => setLightbox(null)}
        onIndex={(i) => setLightbox((prev) => (prev ? { ...prev, index: i } : prev))}
      />
    </div>
  )
}
