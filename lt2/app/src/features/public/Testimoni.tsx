import { useState, type FormEvent } from 'react'
import { ArrowRight, Camera, ExternalLink, Heart, PenLine, Quote, Search, Sparkles, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Input, Select, Textarea, useToast } from '../../components/ui'
import { TestimonialMedia } from '../../components/TestimonialMedia'
import { OfflineBanner } from './OfflineBanner'
import { isTestEventTitle } from '../../lib/utils'
import type { AppState } from '../../types'

/**
 * Statistik publik halaman Testimoni — definisi yang sama dipakai
 * komponen di bawah. Hanya event NON-TEST yang dihitung; pemenang hanya
 * dari event non-TEST yang sudah diumumkan (yang tampil di Pemenang).
 * Berbeda dari Dashboard (staf) yang menghitung SEMUA event termasuk
 * TEST/DRAFT — selisih itu disengaja, bukan bug hitung.
 */
export const publicTestimonialStats = (state: AppState): { totalPendaftar: number; totalEvent: number; totalPemenang: number } => {
  const publicEvents = state.events.filter((e) => !isTestEventTitle(e.title))
  const totalPendaftar = publicEvents.reduce(
    (s, e) => s + (e.totalRegistrations ?? state.registrations.filter((r) => r.eventId === e.id).length),
    0,
  )
  const totalEvent = publicEvents.length
  const announcedPublicIds = new Set(
    publicEvents.filter((e) => e.status === 'ANNOUNCED' || e.status === 'ARCHIVED').map((e) => e.id),
  )
  return {
    totalPendaftar,
    totalEvent,
    totalPemenang: state.winners.filter((w) => announcedPublicIds.has(w.eventId)).length,
  }
}

export function Testimoni() {
  const { state, submitTestimonial } = useStore()
  const toast = useToast()
  const { totalPendaftar, totalEvent, totalPemenang } = publicTestimonialStats(state)
  // M11 + OM-34: hanya testimoni APPROVED yang tampil, dan bukan
  // testimoni dummy Mode Uji (seed menulis eventLabel 'Event Uji').
  const approved = state.testimonials.filter((t) => t.status === 'APPROVED' && t.eventLabel !== 'Event Uji' && !isTestEventTitle(t.eventLabel))
  // CTA mengikuti status event: "Daftar" hanya ditawarkan saat ada event
  // yang pendaftarannya benar-benar terbuka; selain itu arahkan ke
  // halaman pemenang / cek status yang relevan.
  const openEvent = state.events.find((e) => e.status === 'OPEN')
  const announcedEvent = state.events.find((e) => e.status === 'ANNOUNCED' || e.status === 'ARCHIVED')
  const cta = openEvent
    ? { to: '/public/daftar', label: 'Daftar Sekarang' }
    : announcedEvent
      ? { to: '/public/pemenang', label: 'Lihat Pemenang' }
      : { to: '/public/status', label: 'Cek Status' }
  const [name, setName] = useState('')
  const [role, setRole] = useState('Orang tua peserta')
  const [eventLabel, setEventLabel] = useState('')
  const [quote, setQuote] = useState('')
  const [sending, setSending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const wordCount = quote.trim().split(/\s+/).filter(Boolean).length
    if (!name.trim() || !eventLabel.trim() || wordCount < 4 || quote.trim().length < 30) {
      toast('Isi nama, event, dan cerita (minimal 4 kata / 30 karakter) dulu ya.', 'error')
      return
    }
    setSending(true)
    const res = await submitTestimonial({ name: name.trim(), role, eventLabel: eventLabel.trim(), quote: quote.trim() })
    setSending(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast(res.message)
    setName(''); setEventLabel(''); setQuote('')
  }

  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <OfflineBanner />
      <div className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3.5 sm:px-7 sm:py-5">
        <Badge tone="amber"><Sparkles size={12} /> Kata Mereka</Badge>
        <h1 className="mt-2 max-w-2xl font-display text-xl font-bold leading-tight text-slate-900 sm:mt-3 sm:text-3xl">
          Cerita bahagia keluarga Laksha Tuah
        </h1>
        <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-slate-500 sm:mt-2 sm:text-sm">
          Semua testimoni di halaman ini dikirim langsung oleh peserta lewat formulir di bawah dan diterbitkan setelah disetujui Owner.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-4 sm:gap-2.5">
          <Link to={cta.to} className="btn-primary">{cta.label} <ArrowRight size={16} /></Link>
          <Link to="/public/status" className="btn-ghost"><Search size={16} /> Cek Status</Link>
          <span className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
            <Heart size={13} fill="currentColor" /> Dibuat untuk keluarga, oleh keluarga.
          </span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: 'Pendaftar', value: totalPendaftar, icon: Camera, tone: 'text-brand-600 bg-brand-50' },
          { label: 'Seri Event', value: totalEvent, icon: Sparkles, tone: 'text-violet-600 bg-violet-50' },
          { label: 'Pemenang', value: totalPemenang, icon: Heart, tone: 'text-emerald-600 bg-emerald-50' },
        ].map((s) => (
          <Card key={s.label} className="p-3 text-center sm:p-4">
            <span className={`mx-auto flex h-8 w-8 items-center justify-center rounded-xl sm:h-9 sm:w-9 ${s.tone}`}><s.icon size={16} /></span>
            <p className="mt-1.5 font-display text-xl font-bold text-slate-900 sm:text-2xl">{s.value}</p>
            <p className="text-[11px] font-medium text-slate-500">{s.label}</p>
          </Card>
        ))}
      </div>

      <div>
        <div className="mb-2.5">
          <h2 className="font-display text-lg font-bold text-slate-900 sm:text-2xl">Testimoni Peserta</h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">Dikirim peserta lewat formulir di bawah dan sudah disetujui Owner.</p>
        </div>
        {approved.length === 0 ? (
          // Review 2026-12-10: daftar kosong tidak perlu kartu besar —
          // satu baris ajakan ringkas sudah cukup; formulir + ajakan di
          // bawah tetap tampil rapi.
          <p className="rounded-xl border border-dashed border-[var(--line)] bg-white px-3 py-2.5 text-center text-xs leading-relaxed text-slate-500 sm:text-sm">
            Belum ada testimoni yang diterbitkan — jadilah yang pertama lewat formulir di bawah.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {approved.map((t) => (
              <Card key={t.id} className="relative flex flex-col p-3.5 md:p-4">
                <Quote size={26} className="absolute right-4 top-4 text-brand-100" />
                <div className="flex items-center gap-1 text-amber-400">
                  {Array.from({ length: 5 }, (_, i) => <Star key={i} size={12} fill="currentColor" />)}
                </div>
                {t.mediaType && (
                  <TestimonialMedia testimonialId={t.id} mediaType={t.mediaType} alt={`Testimoni ${t.name}`} className="mt-3 h-56 w-full overflow-hidden rounded-xl bg-slate-100" />
                )}
                {t.quote && <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600">“{t.quote}”</p>}
                {t.postUrl && (
                  <a href={t.postUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-brand-700 underline">
                    <ExternalLink size={12} /> Lihat postingan di akun pemenang
                  </a>
                )}
                <div className="mt-4 flex items-center gap-2.5 border-t border-slate-100 pt-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                    {t.name.charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-800">{t.name}</p>
                    <p className="truncate text-[11px] text-slate-500">{t.role} · {t.eventLabel}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Card className="p-3.5 sm:p-4">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 sm:text-lg"><PenLine size={17} className="text-brand-600" /> Bagikan pengalaman Anda</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">Ceritakan pengalaman keluarga Anda mengikuti Laksha Tuah Photo Contest. Testimoni tampil di halaman ini setelah disetujui Owner.</p>
        <form onSubmit={(e) => void submit(e)} className="mt-3 grid gap-2.5 sm:grid-cols-2">
          <Input label="Nama Anda" value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Ibu Rina" />
          <Input label="Event yang diikuti" value={eventLabel} onChange={(e) => setEventLabel(e.target.value)} placeholder="Contoh: Event Ke-1" />
          {/* Pilihan peran disamakan dengan whitelist server (submitTestimonial):
              peran di luar daftar ini akan dinormalisasi server menjadi
              'Orang tua peserta' — tampilkan langsung yang aslinya. */}
          <Select label="Sebagai" value={role} onChange={(e) => setRole(e.target.value)}>
            <option>Orang tua peserta</option>
            <option>Peserta</option>
            <option>Keluarga peserta</option>
            <option>Penonton</option>
          </Select>
          <div className="sm:col-span-2">
            <Textarea label="Cerita Anda" value={quote} onChange={(e) => setQuote(e.target.value)} placeholder="Tulis pengalaman Anda di sini…" rows={3} />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={sending} className="w-full sm:w-auto">{sending ? 'Mengirim…' : 'Kirim testimoni'}</Button>
            <span className="ml-2 text-[11px] text-slate-400">Minimal 4 kata (30 karakter) · Status awal: menunggu persetujuan Owner.</span>
          </div>
        </form>
      </Card>

      <div className="rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-4 text-center sm:px-8 sm:py-5">
        <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl">{openEvent ? 'Siap jadi bagian dari cerita ini?' : 'Sudah pernah ikut Laksha Tuah?'}</h2>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm">{openEvent ? 'Daftar sekarang, semua langkahnya sudah disiapkan untuk Anda.' : 'Bagikan pengalaman keluarga Anda lewat formulir testimoni di atas, atau lihat hasil event terakhir.'}</p>
        <Link to={cta.to} className="btn-primary mt-3 inline-flex sm:mt-4">{openEvent ? 'Mulai Pendaftaran' : cta.label} <ArrowRight size={16} /></Link>
      </div>
    </div>
  )
}
