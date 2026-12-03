import { Select } from './ui'
import type { Role } from '../types'

const LABEL: Record<Role, string> = { PUBLIC: 'Publik', ADMIN: 'Admin', OWNER: 'Owner' }

/**
 * Pindah ruang satu ketuk: Publik / Admin / Owner.
 * Sesi disimpan di store: Owner yang masuk juga bisa pindah ke Admin tanpa
 * login ulang (setRole mempertahankan currentUser/sesi yang sama).
 */
export function RoleSwitcher({ role, onChange, compact = false }: { role: Role; onChange: (role: Role) => void; compact?: boolean }) {
  if (compact) {
    return (
      <Select aria-label="Ganti peran demo" value={role} onChange={(e) => onChange(e.target.value as Role)} className="w-28">
        {(Object.keys(LABEL) as Role[]).map((r) => <option key={r} value={r}>{LABEL[r]}</option>)}
      </Select>
    )
  }
  return (
    <div>
      <div className="grid grid-cols-3 gap-1" role="group" aria-label="Pindah ruang">
        {(Object.keys(LABEL) as Role[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => onChange(r)}
            aria-pressed={role === r}
            className={`rounded-lg px-1 py-2 text-[11px] font-semibold transition ${role === r ? 'bg-brand-500 text-white' : 'bg-white text-slate-500 hover:bg-brand-50 hover:text-brand-700'}`}
          >
            {LABEL[r]}
          </button>
        ))}
      </div>
      {role === 'OWNER' && (
        <p className="mt-1.5 text-[10px] leading-snug text-slate-400">Sesi Owner juga berlaku untuk Admin — tanpa login ulang.</p>
      )}
    </div>
  )
}
