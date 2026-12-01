import type { Role } from '../types'

const LABEL: Record<Role, string> = { PUBLIC: 'Publik', ADMIN: 'Admin', OWNER: 'Owner' }

export function RoleSwitcher({ role, onChange, compact = false }: { role: Role; onChange: (role: Role) => void; compact?: boolean }) {
  if (compact) {
    return (
      <select aria-label="Ganti peran demo" value={role} onChange={(e) => onChange(e.target.value as Role)} className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] font-semibold text-slate-600 lg:hidden">
        {(Object.keys(LABEL) as Role[]).map((r) => <option key={r} value={r}>{LABEL[r]}</option>)}
      </select>
    )
  }
  return (
    <div className="grid grid-cols-3 gap-1">
      {(Object.keys(LABEL) as Role[]).map((r) => (
        <button
          key={r}
          onClick={() => onChange(r)}
          aria-pressed={role === r}
          className={`rounded-lg px-1 py-2 text-[11px] font-semibold transition ${role === r ? 'bg-brand-500 text-slate-950' : 'bg-white/5 text-slate-400 hover:bg-white/10'}`}
        >
          {LABEL[r]}
        </button>
      ))}
    </div>
  )
}
