import { useState } from 'react'
import { ArrowRight, Camera, Heart, MessageSquareQuote, Quote, Search, Send, Sparkles, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, Textarea, useToast } from '../../components/ui'
import { uid, validateTestimonial } from '../../lib/utils'

export function Testimoni() {
  const { state, saveTestimonial } = useStore()
  const toast = useToast()
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [body, setBody] = useState('')
  const [formError, setFormError] = useState('')
  const [sent, setSent] = useState(false)

  const approved = state.testimonials.filter((t) => t.status === 'APPROVED')
  const totalPendaftar = state.registrations.length
  const totalEvent = state.events.length
  const totalPemenang = state.winners.length

  const onSubmit = () => {
    if (!name.trim()) { setFormError('Nama wajib diisi.'); return }
    const check = validateTestimonial(body)
    if (!check.ok) { setFormError(check.message ?? 'Testimoni tidak valid.'); return }
    const event = state.events.find((e) => e.status === 'OPEN') ?? state.events[state.events.length - 1]
    const result = saveTestimonial({
      id: uid('tst'),
      eventId: event?.id ?? 0,
      name: name.trim(),
      role: role.trim() || 'Orang tua peserta',
      eventLabel: event ? `Event Ke-${event.eventNumber}` : '',
      body: body.trim(),
      status: 'PENDING',
    })
    if (!result.ok) { setFormError(result.message); toast(result.message, 'error'); return }
    setFormError('')
    setSent(true)
    setName(''); setRole(''); setBody('')
    toast('Testimoni terkirim dan menunggu moderasi panitia.')
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="rounded-2xl border border-[var(--line)] bg-white px-6 py-8 sm:px-9">
        <Badge tone="amber"><Sparkles size={12} /> Kata Mereka</Badge>
        <h1 className="mt-4 max-w-2xl font-display text-3xl font-bold leading-tight text-slate-900 sm:text-4xl">
          Cerita bahagia keluarga Laksha Tuah
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-500">
          Dari pendaftaran sampai sertifikat, semua jadi lebih sederhana. Ini pengalaman para orang tua dan pemenang kita.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/public/daftar" className="btn-primary">Daftar Sekarang <ArrowRight size={16} /></Link>
          <Link to="/public/status" className="btn-ghost"><Search size={16} /> Cek Status</Link>
        </div>
        <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
          <Heart size={13} fill="currentColor" /> Dibuat untuk keluarga, oleh keluarga.
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Pendaftar', value: totalPendaftar, icon: Camera, tone: 'text-brand-600 bg-brand-50' },
          { label: 'Seri Event', value: totalEvent, icon: Sparkles, tone: 'text-violet-600 bg-violet-50' },
          { label: 'Pemenang', value: totalPemenang, icon: Heart, tone: 'text-emerald-600 bg-emerald-50' },
        ].map((s) => (
          <Card key={s.label} className="!p-4 text-center">
            <span className={`mx-auto flex h-9 w-9 items-center justify-center rounded-xl ${s.tone}`}><s.icon size={17} /></span>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900">{s.value}</p>
            <p className="text-[11px] font-medium text-slate-500">{s.label}</p>
          </Card>
        ))}
      </div>

      <div>
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 sm:text-2xl">Testimoni Peserta</h2>
            <p className="mt-1 text-sm text-slate-500">Testimoni asli dari orang tua dan pemenang yang sudah dimoderasi panitia.</p>
          </div>
          <Badge tone="slate">{approved.length} testimoni</Badge>
        </div>
        {approved.length === 0 ? (
          <EmptyState
            icon={<MessageSquareQuote size={28} />}
            title="Belum ada testimoni"
            description="Belum ada testimoni yang disetujui panitia. Jadilah yang pertama membagikan pengalaman Anda di bawah ini."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {approved.map((t) => (
              <Card key={t.id} className="relative flex flex-col !p-5 transition duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_-20px_rgba(15,23,42,0.4)]">
                <Quote size={26} className="absolute right-4 top-4 text-brand-100" />
                <div className="flex items-center gap-1 text-amber-400">
                  {Array.from({ length: 5 }, (_, i) => <Star key={i} size={12} fill="currentColor" />)}
                </div>
                <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600">“{t.body}”</p>
                <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                    {t.name.charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-800">{t.name}</p>
                    <p className="truncate text-[11px] text-slate-500">{t.role}{t.eventLabel ? ` · ${t.eventLabel}` : ''}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Card>
        <h2 className="font-display text-xl font-bold text-slate-900">Bagikan pengalaman Anda</h2>
        <p className="mt-1 text-sm text-slate-500">Testimoni Anda tampil di sini setelah disetujui panitia. Tulis minimal 4 kata yang bermakna tentang pengalaman Anda.</p>
        {sent && (
          <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Terima kasih! Testimoni Anda terkirim dan menunggu moderasi panitia.</p>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Input label="Nama *" value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Nama Anda" />
          <Input label="Peran" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Contoh: Orang tua peserta Baby" />
        </div>
        <div className="mt-3">
          <Textarea label="Testimoni *" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Ceritakan pengalaman Anda mengikuti Laksha Tuah Photo Contest..." />
        </div>
        {formError && <p className="mt-2 text-[11px] font-medium text-rose-600" role="alert">{formError}</p>}
        <Button className="mt-3" onClick={onSubmit}><Send size={14} /> Kirim testimoni</Button>
      </Card>

      <div className="rounded-2xl border border-brand-100 bg-brand-50/60 px-6 py-8 text-center sm:px-10">
        <h2 className="font-display text-2xl font-bold text-slate-900">Siap jadi bagian dari cerita ini?</h2>
        <p className="mt-2 text-sm text-slate-600">Daftar sekarang, semua langkahnya sudah disiapkan untuk Anda.</p>
        <Link to="/public/daftar" className="btn-primary mt-5 inline-flex">Mulai Pendaftaran <ArrowRight size={16} /></Link>
      </div>
    </div>
  )
}
