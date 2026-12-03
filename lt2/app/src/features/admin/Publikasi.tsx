import { useMemo, useState } from 'react'
import { ClipboardCopy, Download, Megaphone, MessageSquareText, Phone } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { downloadDataUrl, eventIg, eventWa, padNumber } from '../../lib/utils'
import { buildParticipantCaption, getCaptionCatalog, getSopPosters, renderPosterPng, type SopPoster } from '../../lib/publication'
import type { ContestEvent } from '../../types'

const posterPreview = (poster: SopPoster, event: ContestEvent) => {
  const small = poster.lines.length > 7
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#fdf6ec]">
      <div className="bg-brand-500 px-4 py-4 text-center text-white">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em]">Laksha Tuah Photo Contest</p>
        <p className="mt-1 text-xs font-semibold">Event Ke-{event.eventNumber} · Tema: {event.theme}</p>
        <p className="mt-0.5 text-[11px] opacity-90">{poster.waktuTayang}</p>
      </div>
      <div className="bg-white px-4 py-4">
        <p className="text-center font-display text-base font-bold leading-snug text-slate-900">{poster.headline}</p>
        <div className="mx-auto mt-2 h-1 w-12 rounded bg-brand-500" />
        <ul className={`mt-3 space-y-1.5 ${small ? 'text-[11px]' : 'text-xs'} leading-relaxed text-slate-600`}>
          {poster.lines.map((line, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[9px] font-bold text-brand-700">{poster.no}</span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 border-t border-slate-100 pt-3 text-center text-[11px] text-slate-400">
          WA {eventWa(event)} · {eventIg(event)}
        </p>
      </div>
    </div>
  )
}

export function Publikasi() {
  const { state } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [downloading, setDownloading] = useState('')
  const event = state.events.find((e) => e.id === eventId) ?? state.events[0]
  const posters = useMemo(() => (event ? getSopPosters(event, state.prizes) : []), [event, state.prizes])
  const catalog = useMemo(() => (event ? getCaptionCatalog(event, state.prizes) : []), [event, state.prizes])
  // mA-8: contoh caption hanya dari peserta yang fotonya SUDAH DIPOSTING
  // (PUBLISHED ke atas) — peserta REGISTERED yang belum diposting tidak
  // boleh jadi contoh caption publikasi.
  const sampleRegs = useMemo(
    () => state.registrations.filter((r) => r.eventId === eventId && r.status !== 'PENDING_VERIFY' && r.status !== 'REGISTERED' && r.status !== 'REJECTED' && r.participantNumber != null).slice(0, 3),
    [state.registrations, eventId],
  )

  if (!event) return <Card><p className="text-sm text-slate-500">Belum ada event.</p></Card>

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast(`${label} disalin.`),
      () => toast('Gagal menyalin.', 'error'),
    )
  }

  const downloadPoster = (poster: SopPoster) => {
    setDownloading(poster.id)
    try {
      const dataUrl = renderPosterPng(poster, event)
      downloadDataUrl(dataUrl, `poster-${poster.no}-${poster.id}-event-ke-${event.eventNumber}.png`)
      toast(`Poster "${poster.title}" diunduh (PNG 1080×1350).`)
    } catch {
      toast('Gagal merender poster.', 'error')
    }
    setDownloading('')
  }

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle
          title="Publikasi SOP"
          subtitle="7 poster SOP dan katalog caption 10 jenis postingan — siap unduh dan salin ke Instagram"
          action={
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
          }
        />
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-sm text-brand-900">
          <Phone size={15} />
          <span>
            Kontak resmi pendaftaran: <strong>WA {eventWa(event)}</strong> · DM Instagram <strong>{eventIg(event)}</strong>
          </span>
          <Badge tone="green">Event Ke-{event.eventNumber} · {event.theme}</Badge>
        </div>
      </Card>

      <Card>
        <SectionTitle title="7 Poster SOP" subtitle="Pratinjau sesuai isi SOP — unduh sebagai PNG 1080×1350 (rasio feed 4:5)" />
        {posters.length === 0 ? (
          <EmptyState title="Belum ada poster" description="Pilih event lain." />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {posters.map((poster) => (
              <div key={poster.id} className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-500 text-xs font-bold text-white">{poster.no}</span>
                    {poster.title}
                  </p>
                  <Badge tone="slate">{poster.waktuTayang}</Badge>
                </div>
                {posterPreview(poster, event)}
                <div className="flex gap-2">
                  <Button size="sm" className="flex-1" onClick={() => downloadPoster(poster)} disabled={downloading === poster.id}>
                    <Download size={14} /> Unduh PNG
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => copyText(poster.caption, 'Caption poster')}>
                    <ClipboardCopy size={14} /> Salin Caption
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="Katalog Caption" subtitle="10 jenis postingan SOP (Bagian III) — caption inti siap salin" />
        <div className="space-y-3">
          {catalog.map((item) => (
            <div key={item.no} className="rounded-xl border border-slate-100 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-100 text-xs font-bold text-brand-700">{item.no}</span>
                    {item.jenis}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{item.waktuTayang} · {item.elemenVisual}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => copyText(item.caption, `Caption "${item.jenis}"`)}>
                  <ClipboardCopy size={14} /> Salin
                </Button>
              </div>
              <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm leading-relaxed text-slate-700">{item.caption}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle
          title="Format Caption Baku Peserta"
          subtitle="Panduan Standar Template Caption Admin (SOP Bagian III) — dipakai otomatis di halaman Aset Peserta"
        />
        {sampleRegs.length === 0 ? (
          <EmptyState
            icon={<MessageSquareText size={28} />}
            title="Belum ada peserta terdaftar"
            description="Approve pendaftar di halaman Verifikasi untuk melihat contoh caption baku terisi data peserta."
          />
        ) : (
          <div className="space-y-3">
            {sampleRegs.map((reg) => (
              <div key={reg.id} className="rounded-xl border border-slate-100 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800">
                    #{padNumber(reg.participantNumber ?? 0)} · {reg.childFullName}
                  </p>
                  <Button size="sm" variant="ghost" onClick={() => copyText(buildParticipantCaption(reg, event), 'Caption peserta')}>
                    <ClipboardCopy size={14} /> Salin Caption
                  </Button>
                </div>
                <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm leading-relaxed text-slate-700">
                  {buildParticipantCaption(reg, event)}
                </p>
              </div>
            ))}
          </div>
        )}
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
          <Megaphone size={14} /> Semua caption memakai hashtag baku: #LakshaTuahPhotoContest #LombaFotoAnak #LombaFotoAnakIndonesia #BabyAndKidsPhotoContest #LombaFotoBayi
        </p>
      </Card>
    </div>
  )
}
