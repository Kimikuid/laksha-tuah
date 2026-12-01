import { ArrowRight, Camera, Heart, Quote, Search, Sparkles, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/store'
import { Badge, Card } from '../../components/ui'

interface Testimonial {
  name: string
  role: string
  event: string
  quote: string
  color: string
}

const TESTIMONIALS: Testimonial[] = [
  {
    name: 'Ibu Rina',
    role: 'Orang tua peserta Baby',
    event: 'Event Ke-2',
    quote: 'Dulu saya edit satu per satu sampai lupa waktu. Sekarang cukup upload foto, frame jadi otomatis. Waktunya jauh lebih hemat.',
    color: 'bg-rose-50 text-rose-600',
  },
  {
    name: 'Ayah Dimas',
    role: 'Orang tua peserta Kids',
    event: 'Event Ke-3',
    quote: 'Pendaftarannya gampang banget, tinggal ikut langkahnya. Bukti pembayaran juga langsung kelihatan jelas di aplikasi.',
    color: 'bg-blue-50 text-blue-600',
  },
  {
    name: 'Ibu Maya',
    role: 'Pemenang Golden Ticket',
    event: 'Event Ke-3',
    quote: 'Kupon dari event sebelumnya langsung terdeteksi waktu daftar. Anak saya bisa ikut lagi tanpa biaya tambahan.',
    color: 'bg-emerald-50 text-emerald-600',
  },
  {
    name: 'Ayah Fajar',
    role: 'Orang tua peserta Baby',
    event: 'Event Ke-2',
    quote: 'Nomor peserta langsung keluar setelah verifikasi. Tinggal cek status, nggak perlu chat panitia terus.',
    color: 'bg-violet-50 text-violet-600',
  },
  {
    name: 'Ibu Sari',
    role: 'Penerima E-Sertifikat',
    event: 'Event Ke-2',
    quote: 'Sertifikatnya bagus dan bisa langsung diunduh sendiri. Simpan di galeri, cetak juga tetap tajam.',
    color: 'bg-amber-50 text-brand-600',
  },
  {
    name: 'Ayah Bagus',
    role: 'Orang tua peserta Kids',
    event: 'Event Ke-3',
    quote: 'Anak senang lihat fotonya masuk frame resmi. Proses dari daftar sampai pengumuman jadi jauh lebih rapi.',
    color: 'bg-sky-50 text-sky-600',
  },
]

export function Testimoni() {
  const { state } = useStore()
  const totalPendaftar = state.registrations.length
  const totalEvent = state.events.length
  const totalPemenang = state.winners.length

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
            <p className="mt-1 text-sm text-slate-500">Ilustrasi pengalaman orang tua dan pemenang lomba.</p>
          </div>
          <Badge tone="slate">Contoh tampilan</Badge>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {TESTIMONIALS.map((t) => (
            <Card key={t.name} className="relative flex flex-col !p-5 transition duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_-20px_rgba(15,23,42,0.4)]">
              <Quote size={26} className="absolute right-4 top-4 text-brand-100" />
              <div className="flex items-center gap-1 text-amber-400">
                {Array.from({ length: 5 }, (_, i) => <Star key={i} size={12} fill="currentColor" />)}
              </div>
              <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600">“{t.quote}”</p>
              <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-4">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${t.color} text-sm font-bold`}>
                  {t.name.replace('Ibu ', '').replace('Ayah ', '').charAt(0)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-800">{t.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{t.role} · {t.event}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-brand-100 bg-brand-50/60 px-6 py-8 text-center sm:px-10">
        <h2 className="font-display text-2xl font-bold text-slate-900">Siap jadi bagian dari cerita ini?</h2>
        <p className="mt-2 text-sm text-slate-600">Daftar sekarang, semua langkahnya sudah disiapkan untuk Anda.</p>
        <Link to="/public/daftar" className="btn-primary mt-5 inline-flex">Mulai Pendaftaran <ArrowRight size={16} /></Link>
      </div>
    </div>
  )
}
