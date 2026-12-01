import { Camera, Crown, ShieldCheck, UserRound, ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/store'
import { roleHome } from '../components/Layout'
import type { Role } from '../types'

const cards: { role: Exclude<Role, 'PUBLIC'> | 'PUBLIC'; icon: typeof Crown; title: string; desc: string; className: string }[] = [
  { role: 'PUBLIC', icon: UserRound, title: 'Portal Publik', desc: 'Daftar, klaim kupon, cek status, unduh sertifikat.', className: 'bg-emerald-50 text-emerald-700' },
  { role: 'ADMIN', icon: ShieldCheck, title: 'Admin Operasional', desc: 'Verifikasi, input manual, generate aset & pengiriman.', className: 'bg-blue-50 text-blue-700' },
  { role: 'OWNER', icon: Crown, title: 'Owner Control Center', desc: 'Event, template, penjurian, histori & keuangan.', className: 'bg-brand-50 text-brand-700' },
]

export function Login() {
  const { login, setRole } = useStore()
  const navigate = useNavigate()

  const enter = (role: Role) => {
    if (role === 'PUBLIC') setRole('PUBLIC')
    else login(role)
    navigate(roleHome[role])
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--canvas)] p-5">
      <div className="w-full max-w-4xl">
        <div className="mb-10 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-500 text-white">
            <Camera size={32} />
          </div>
          <h1 className="font-display text-3xl font-bold text-slate-900 sm:text-4xl">Laksha Tuah Photo Contest Studio</h1>
          <p className="mt-2 text-sm text-slate-500">Pilih peran untuk masuk ke ruang kerja (mode demo — tanpa password)</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {cards.map(({ role, icon: Icon, title, desc, className }) => (
            <button key={role} onClick={() => enter(role)} className="group rounded-2xl border border-[var(--line)] bg-white p-6 text-left transition hover:-translate-y-0.5 hover:border-brand-300">
              <div className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl ${className}`}>
                <Icon size={22} />
              </div>
              <h2 className="font-display text-lg font-bold text-slate-900">{title}</h2>
              <p className="mt-2 min-h-[42px] text-sm leading-relaxed text-slate-500">{desc}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 group-hover:gap-2">
                Masuk <ArrowRight size={14} />
              </span>
            </button>
          ))}
        </div>
        <p className="mt-8 text-center text-xs text-slate-400">Prototype interaktif · data tersimpan di browser (localStorage)</p>
      </div>
    </div>
  )
}
