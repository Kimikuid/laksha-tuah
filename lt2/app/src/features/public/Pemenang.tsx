import { useEffect, useState } from 'react'
import { Award, Download, Trophy } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, SectionTitle, Select, useToast } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { awardGroupLabel, categoryLabel, certificateLabel, getEvent, isTestEventTitle, padNumber, rupiah, winnerTrophyLabel } from '../../lib/utils'
import { fetchPhotoDataUrl } from '../../lib/gasPhoto'
import { OfflineBanner } from './OfflineBanner'
import type { Registration, Winner } from '../../types'

export function Pemenang() {
  const { state } = useStore()
  const toast = useToast()
  // Review 2026-12-10 — halaman ini PUBLIK, jadi event TEST tidak boleh
  // tampil di sini: pemenang/judul event uji bukan data publik (aturan
  // yang sama sudah berlaku di daftar event Beranda, Galeri, dan
  // pengumuman — OM-34). Keputusan 2026-12-05 yang dulu memasukkan TEST
  // ke daftar announced dicabut untuk halaman publik: verifikasi alur
  // penuh Mode Uji dilakukan lewat Laporan Uji / Penjurian staf, bukan
  // lewat halaman publik. Dampak live: Event Ke-2 (ANNOUNCED berlabel
  // TEST) tidak lagi ditawarkan; pemenang yang Dashboard hitung (4)
  // berasal dari event-event TEST/DRAFT yang memang tidak diumumkan —
  // jadi halaman ini jujur menampilkan "Belum ada pemenang diumumkan"
  // sampai ada event NON-TEST yang diumumkan. Itu bukan bug halaman ini,
  // melainkan definisi Dashboard (staf, semua event) vs publik.
  // Default: event ANNOUNCED/ARCHIVED non-TEST terbaru yang punya
  // pemenang; bila belum ada yang punya pemenang, event non-TEST terbaru
  // yang sudah diumumkan; bila tidak ada sama sekali, 0 (empty state).
  const announced = state.events.filter(
    (e) => (e.status === 'ANNOUNCED' || e.status === 'ARCHIVED') && !isTestEventTitle(e.title),
  )
  const winnerCountByEvent = (eventId: number) => state.winners.filter((w) => w.eventId === eventId).length
  const defaultEventId = (() => {
    const withWinners = announced.filter((e) => winnerCountByEvent(e.id) > 0)
    const pool = withWinners.length > 0 ? withWinners : announced
    if (pool.length === 0) return 0
    return [...pool].sort((a, b) => b.eventNumber - a.eventNumber)[0].id
  })()
  const [eventId, setEventId] = useState<number>(defaultEventId)
  // Pilihan bisa basi bila daftar announced berubah setelah mount
  // (mis. hidrasi ulang): kembalikan ke default yang valid, jangan
  // biarkan halaman terkunci di event yang tidak ada / TEST.
  useEffect(() => {
    if (!announced.some((e) => e.id === eventId)) setEventId(defaultEventId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [announced.length, defaultEventId])
  const event = getEvent(state.events, eventId)
  const winners = state.winners.filter((w) => w.eventId === eventId)
  // m25: tombol E-Sertifikat hanya tampil bila sertifikat memang bisa
  // dibuat — ada template E_CERTIFICATE di event, atau ada hasil generate
  // E_CERTIFICATE untuk pemenang itu. Tanpa template, downloadCertificate
  // mengembalikan false dan pengguna hanya mendapat toast error.
  const hasCert = (w: Winner) =>
    (event?.templates ?? []).some((t) => t.templateType === 'E_CERTIFICATE') ||
    (state.generatedDesigns ?? []).some((d) => d.templateType === 'E_CERTIFICATE' && d.registrationId === w.registrationId)

  return (
    <div className="mx-auto max-w-5xl space-y-2.5">
      <OfflineBanner />
      <Card dense>
        <SectionTitle dense title="Pengumuman Pemenang" subtitle="E-sertifikat peserta diunduh dari Cek Status setelah foto diposting panitia; tombol E-Sertifikat di kartu ini khusus pemenang (bila template tersedia)" action={
          announced.length ? (
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-44" aria-label="Pilih event pemenang">
            {[...announced].sort((a, b) => b.eventNumber - a.eventNumber).map((e) => {
              const n = winnerCountByEvent(e.id)
              return <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}{n > 0 ? ` · ${n} pemenang` : ''}</option>
            })}
          </Select>
          ) : undefined
        } />
        {winners.length === 0 ? (
          <EmptyState icon={<Award size={28} />} title="Belum ada pemenang diumumkan" description="Hasil penjurian akan tampil di sini setelah Owner menerbitkan pemenang." />
        ) : (
          <div className="grid gap-2 md:grid-cols-2">
            {winners.map((w) => {
              // Data peserta datang tergabung di baris pemenang dari server
              // (nama, IG, foto terpilih) — halaman publik tidak lagi membaca
              // daftar pendaftaran lengkap yang khusus staf.
              // ADAPTASI PORT (W3): Winner.selectedPhotoId lt2 boleh null
              // (live: string) — `?? ''` agar cocok ke RegistrationPhoto.id.
              const photoUrl = w.selectedPhotoUrl
              const reg: Registration = {
                id: w.registrationId,
                eventId: w.eventId,
                participantNumber: w.participantNumber,
                childFullName: w.childFullName ?? '',
                birthDate: '',
                ageDisplay: w.ageDisplay ?? '',
                category: w.category ?? 'BABY',
                domicile: w.domicile ?? '',
                instagramHandle: w.instagramHandle ?? '',
                whatsappNumber: '',
                packageId: 0,
                originalAmount: 0,
                discountAmount: 0,
                finalAmount: 0,
                intakeSource: 'SELF_SERVICE',
                status: 'FULFILLED',
                isPostedToIg: true,
                createdAt: '',
                photos: photoUrl ? [{ id: w.selectedPhotoId ?? '', photoIndex: 1, rawPhotoUrl: photoUrl, isShortlisted: false }] : [],
              }
              const prizeSegments = [
                w.cashPrize > 0 ? `Hadiah ${rupiah(w.cashPrize)}` : null,
                winnerTrophyLabel(w) || null,
                w.prizeCertificate ? certificateLabel(w.prizeCertificate) : null,
              ].filter((s): s is string => !!s)
              return (
                <Card key={w.id} className="border-gold-200 border-t-[3px] border-t-gold-400 p-2.5">
                  <div className="flex items-start gap-2.5">
                    {/* m26: foto lebih besar di HP (sebelumnya hanya 56 px);
                        m35: pemenang tanpa foto mendapat placeholder
                        berbingkai, bukan kartu tanpa foto. */}
                    {/* C3/C10: foto pemenang lewat proksi getPhoto
                        (selectedPhotoId); selectedPhotoUrl kosong di mode GAS. */}
                    {(w.selectedPhotoId || photoUrl) ? (
                      <PhotoImg photoId={w.selectedPhotoId} src={photoUrl || undefined} alt={w.childFullName ?? 'Pemenang'} className="photo-frame-sm h-20 w-16 shrink-0 object-cover sm:h-24 sm:w-20" />
                    ) : (
                      <span className="flex h-20 w-16 shrink-0 flex-col items-center justify-center rounded-lg border-2 border-dashed border-gold-300 bg-gold-50 text-gold-500 sm:h-24 sm:w-20" aria-label="Foto pemenang belum tersedia">
                        <Trophy size={18} />
                        <span className="mt-1 px-1 text-center text-[8px] font-bold leading-tight">Foto belum tersedia</span>
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <Badge tone={w.awardGroup === 'MAIN_CATEGORY' ? 'amber' : w.awardGroup === 'GIVEAWAY_LUCKY' ? 'purple' : 'blue'}>{awardGroupLabel(w.awardGroup)}</Badge>
                      <h3 className="mt-1 break-words font-display text-sm font-bold leading-snug text-slate-900 sm:text-base">{w.awardTitle}</h3>
                      <p className="mt-0.5 break-words text-xs leading-snug text-slate-600 sm:text-[13px]">{w.childFullName}</p>
                      {/* Uji live 2026-12-05: kartu pemenang publik tidak
                          menampilkan nomor peserta sama sekali (hanya nama,
                          itu pun kosong bila data dari listWinners tidak
                          membawa nama — lihat mapGasWinnerListItemToLocal).
                          Tampilkan nomor + kategori dengan format yang sama
                          seperti di Cek Status / Galeri: #007 · KIDS. */}
                      {typeof w.participantNumber === 'number' && (
                        <p className="mt-0.5 text-[11px] font-semibold leading-snug text-slate-500">#{padNumber(w.participantNumber)}{w.category ? ` · ${categoryLabel(w.category)}` : ''}</p>
                      )}
                      {w.instagramHandle && <p className="break-words text-[11px] leading-snug text-slate-400">{w.instagramHandle}</p>}
                      {/* Detail hadiah per segmen utuh: tiap frasa (nominal,
                          piala, sertifikat) membungkus sebagai satu kesatuan,
                          tidak terpotong di tengah frasa. m2: label sertifikat
                          dibaca dari data pemenang (certificateLabel) — bila
                          tidak ada segmen hadiah sama sekali, jangan tampilkan
                          "E-Piagam" hardcode. */}
                      {prizeSegments.length > 0 && (
                        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-snug text-slate-500">
                          {prizeSegments.map((seg, i) => (
                            <span key={seg} className="inline-flex items-center gap-1.5">
                              {i > 0 && <span aria-hidden="true" className="text-slate-300">•</span>}
                              <span className="whitespace-nowrap">{seg}</span>
                            </span>
                          ))}
                        </p>
                      )}
                      {w.notes && <p className="mt-0.5 break-words text-[11px] italic leading-snug text-slate-400">{w.notes}</p>}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <span className="flex min-w-0 items-center gap-1 text-[11px] text-slate-400"><Trophy size={12} className="shrink-0" /> <span className="truncate">Tema: {event?.theme}</span></span>
                    {hasCert(w) && <Button size="sm" variant="ghost" className="shrink-0" onClick={async () => {
                      // C3: foto sertifikat di-resolve lewat getPhoto dari
                      // selectedPhotoId — selectedPhotoUrl kosong di GAS.
                      const url = photoUrl || (w.selectedPhotoId ? await fetchPhotoDataUrl(w.selectedPhotoId) ?? undefined : undefined)
                      const { downloadCertificate } = await import('../../lib/certificate')
                      const ok = await downloadCertificate(state, reg, w.awardTitle, url)
                      toast(ok ? 'E-Sertifikat siap cetak (300 DPI) diunduh.' : 'Template sertifikat belum tersedia.', ok ? 'success' : 'error')
                    }}><Download size={14} /> E-Sertifikat</Button>}
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </Card>
    </div>
  )
}
