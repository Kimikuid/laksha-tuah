import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import { ImagePlus, UserPlus, Users, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Button, Card, Input, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import {
  checkCooldown, checkPhotoQuota, classifyAge, isDuplicateRegistration, normalizeHandle,
  readFileAsDataURL, rupiah, uid, validateAgeAtEvent, validateWaNumber,
} from '../../lib/utils'
import type { Registration, RegistrationPhoto } from '../../types'

interface PackageOption {
  key: string
  legacyId: number
  name: string
  price: number
  quota: number
}

export function Manual() {
  const { state, addRegistration } = useStore()
  const toast = useToast()
  const event = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  const fileRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [birth, setBirth] = useState('')
  const [domicile, setDomicile] = useState('')
  const [handle, setHandle] = useState('')
  const [whatsapp, setWhatsapp] = useState('081234567890')
  const [isTwin, setIsTwin] = useState(false)
  const [twinName, setTwinName] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [proof, setProof] = useState('')
  const proofRef = useRef<HTMLInputElement>(null)

  // Paket AKTIF saja — dari katalog Owner (fallback ke paket legacy bila katalog kosong).
  const packageOptions = useMemo<PackageOption[]>(() => {
    if (!event) return []
    const catalog = state.eventPackages.filter((p) => p.eventId === event.id && p.active)
    if (catalog.length) {
      return catalog
        .map((p) => {
          const code = p.id.replace(`cat-${event.id}-`, '')
          const legacy = event.packages.find((lp) => lp.packageCode === code)
          return legacy
            ? { key: p.id, legacyId: legacy.id, name: p.name, price: p.price, quota: p.photoQuota }
            : null
        })
        .filter((o): o is PackageOption => !!o)
    }
    return event.packages.map((p) => ({ key: `legacy-${p.id}`, legacyId: p.id, name: p.packageName, price: p.price, quota: p.photoQuota }))
  }, [event, state.eventPackages])

  const [packageKey, setPackageKey] = useState<string>(packageOptions[1]?.key ?? packageOptions[0]?.key ?? '')
  const pkg = packageOptions.find((p) => p.key === packageKey) ?? packageOptions[0]

  // Metode bayar dari katalog Owner (fallback ke 3 metode dasar).
  const paymentOptions = useMemo(() => {
    if (!event) return [] as { id: string | null; label: string; legacy: Registration['paymentMethod'] }[]
    const methods = state.paymentMethods.filter((m) => m.eventId === event.id && m.active)
    if (methods.length) {
      return methods.map((m) => ({
        id: m.id,
        label: `${m.label} (${m.kind === 'QRIS' ? 'QRIS' : m.kind === 'Bank' ? 'Transfer' : 'E-Wallet'})`,
        legacy: (m.kind === 'QRIS' ? 'QRIS' : m.kind === 'Bank' ? 'TRANSFER' : 'EWALLET') as Registration['paymentMethod'],
      }))
    }
    return (['QRIS', 'TRANSFER', 'EWALLET'] as Registration['paymentMethod'][]).map((m) => ({ id: null, label: m, legacy: m }))
  }, [event, state.paymentMethods])
  const [paymentKey, setPaymentKey] = useState<string>('')
  const payment = paymentOptions.find((p) => (p.id ?? p.legacy) === paymentKey) ?? paymentOptions[0]

  if (!event || !pkg) return <Card><p className="text-sm text-slate-500">Belum ada event aktif.</p></Card>
  const age = birth ? classifyAge(birth, new Date(event.openDate)) : null

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    const urls: string[] = []
    for (const f of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { toast(`Format ${f.name} tidak didukung.`, 'error'); continue }
      if (f.size > 10 * 1024 * 1024) { toast(`Ukuran ${f.name} melebihi 10 MB.`, 'error'); continue }
      urls.push(await readFileAsDataURL(f))
    }
    setPhotos((prev) => [...prev, ...urls].slice(0, pkg.quota))
    e.target.value = ''
  }

  const submit = () => {
    if (!name.trim() || !birth || !domicile.trim() || !normalizeHandle(handle) || !whatsapp.trim()) { toast('Lengkapi biodata wajib.', 'error'); return }
    const wa = validateWaNumber(whatsapp.trim())
    if (!wa.ok) { toast(wa.message ?? 'Nomor WhatsApp tidak valid.', 'error'); return }
    if (isDuplicateRegistration(state.registrations, event.id, name.trim(), handle)) {
      toast('Nama + Instagram ini sudah terdaftar di event ini.', 'error'); return
    }
    const ageCheck = validateAgeAtEvent(birth, event.openDate)
    if (!ageCheck.ok) { toast(ageCheck.message ?? 'Usia di luar rentang lomba (0–13 tahun).', 'error'); return }
    const quota = checkPhotoQuota(photos.length, pkg.quota)
    if (!quota.ok) { toast(quota.message ?? `Jumlah foto harus tepat ${pkg.quota}.`, 'error'); return }
    if (isTwin && !twinName.trim()) { toast('Isi nama anak kembar kedua.', 'error'); return }
    const cooldown = checkCooldown(name, handle, event.eventNumber, state.winners, state.events, state.registrations)
    if (cooldown.blocked) { toast(cooldown.message ?? 'Pendaftar sedang menjalani masa jeda.', 'error'); return }
    const regPhotos: RegistrationPhoto[] = photos.map((url, i) => ({ id: uid('photo'), photoIndex: i + 1, rawPhotoUrl: url, isShortlisted: false }))
    const ok = addRegistration({
      id: uid('reg'), eventId: event.id, childFullName: name.trim(), birthDate: birth,
      ageDisplay: age?.ageDisplay ?? '', category: age?.category ?? 'BABY',
      domicile: domicile.trim(), instagramHandle: `@${normalizeHandle(handle)}`, whatsappNumber: whatsapp.trim(),
      packageId: pkg.legacyId, originalAmount: pkg.price, discountAmount: 0, finalAmount: pkg.price,
      paymentMethod: payment.legacy,
      paymentMethodId: payment.id ?? null,
      paymentMethodLabel: payment.id ? payment.label : 'Lainnya',
      paymentProofUrl: proof || undefined, intakeSource: 'ADMIN_MANUAL', status: 'PENDING_VERIFY', isPostedToIg: false,
      isTwin: isTwin || undefined, twinName: isTwin ? twinName.trim() : undefined,
      createdAt: new Date().toISOString(), photos: regPhotos,
    })
    if (!ok) { toast('Pendaftaran gagal disimpan.', 'error'); return }
    toast('Pendaftar manual ditambahkan ke antrean verifikasi.')
    setName(''); setBirth(''); setDomicile(''); setHandle(''); setPhotos([]); setProof(''); setIsTwin(false); setTwinName('')
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card>
        <SectionTitle title="Input Manual (WA/DM)" subtitle="Daftarkan peserta yang mengirim berkas lewat WhatsApp atau DM Instagram" />
        <div className="grid gap-4 md:grid-cols-2">
          <Input label="Nama Lengkap Anak *" value={name} onChange={(e) => setName(e.target.value)} />
          <Input label="Tanggal Lahir *" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} />
          <Input label="Domisili *" value={domicile} onChange={(e) => setDomicile(e.target.value)} />
          <Input label="Akun Instagram *" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@username" />
          <Input label="Nomor WhatsApp *" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="08xxxxxxxxxx" />
          <Select label="Paket (aktif saja)" value={pkg.key} onChange={(e) => setPackageKey(e.target.value)}>
            {packageOptions.map((p) => <option key={p.key} value={p.key}>{p.name} · {rupiah(p.price)} ({p.quota} foto)</option>)}
          </Select>
          <Select label="Metode Pembayaran" value={payment.id ?? payment.legacy} onChange={(e) => setPaymentKey(e.target.value)}>
            {paymentOptions.map((m) => <option key={m.id ?? m.legacy} value={m.id ?? m.legacy}>{m.label}</option>)}
          </Select>
        </div>
        {age && <p className={`mt-3 text-sm ${age.eligible ? 'text-slate-500' : 'font-semibold text-rose-600'}`}>Kategori otomatis: <strong>{age.category}</strong> · {age.ageDisplay}{age.eligible ? '' : ' · Usia di luar rentang lomba'}</p>}

        <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--line)] bg-brand-50/50 p-3">
          <input type="checkbox" checked={isTwin} onChange={(e) => setIsTwin(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-500" />
          <span className="text-sm">
            <span className="flex items-center gap-1 font-semibold text-slate-700"><Users size={14} /> Anak kembar — daftarkan sebagai satu</span>
            <span className="text-xs text-slate-500">Satu entri, satu paket, satu nomor peserta, dan satu kuota foto untuk kedua anak.</span>
          </span>
        </label>
        {isTwin && (
          <div className="mt-3">
            <Input label="Nama Anak Kembar Kedua *" value={twinName} onChange={(e) => setTwinName(e.target.value)} placeholder="Nama saudara kembar" />
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="Foto & Bukti" subtitle={`Tepat ${pkg.quota} foto · JPG/PNG/WEBP · sudah ${photos.length}/${pkg.quota}`} />
        <div className="flex flex-wrap gap-3">
          {photos.map((url, i) => (
            <div key={i} className="relative h-28 w-24 overflow-hidden rounded-xl border-2 border-brand-500 outline outline-2 outline-gold-500/60">
              <img src={url} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
              <button onClick={() => setPhotos((prev) => prev.filter((_, idx) => idx !== i))} className="absolute right-1 top-1 rounded bg-rose-600/80 p-0.5 text-white"><X size={12} /></button>
            </div>
          ))}
          {photos.length < pkg.quota && <button onClick={() => fileRef.current?.click()} className="flex h-28 w-24 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-slate-400 hover:border-brand-400 hover:text-brand-500"><ImagePlus size={22} /><span className="text-[11px]">Tambah</span></button>}
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={onFiles} />
        <div className="mt-5 flex flex-wrap items-end gap-4">
          <Button variant="ghost" onClick={() => proofRef.current?.click()}>Unggah Bukti Transfer (opsional)</Button>
          {proof && <img src={proof} alt="Bukti" className="h-20 rounded-lg border" />}
          <input ref={proofRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            if (f.size > 10 * 1024 * 1024) { toast('Ukuran bukti maksimal 10 MB.', 'error'); return }
            setProof(await readFileAsDataURL(f))
          }} />
        </div>
      </Card>

      <div className="flex justify-end"><Button onClick={submit} className="px-8"><UserPlus size={16} /> Tambah Pendaftar</Button></div>
    </div>
  )
}
