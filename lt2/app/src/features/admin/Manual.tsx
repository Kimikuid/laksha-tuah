import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { UserPlus } from 'lucide-react'
import { UploadPhotoGrid } from '../../components/UploadPhotoGrid'
import { useStore } from '../../store/store'
import { Button, Card, ConfirmDialog, Input, SectionTitle, Select } from '../../components/ui'
import { BirthDateInput } from '../../features/public/Daftar'
import { useToast } from '../../components/ui'
import { belowPhotoQuotaMessage, birthDateBoundsForEvent, categoryLabel, checkCooldown, checkPhotoQuota, classifyAge, enabledCategoriesOf, normalizeHandle, readFileAsDataURL, registrationAgeError, rupiah, uid, validateBirthDate, validateWaNumber } from '../../lib/utils'
import type { Registration, RegistrationPhoto } from '../../types'

const PAYMENT_METHODS: Registration['paymentMethod'][] = ['QRIS', 'TRANSFER', 'EWALLET']

export function Manual() {
  const { state, submitManualRegistrationAsync } = useStore()
  const toast = useToast()
  const event = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  const fileRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [isTwin, setIsTwin] = useState(false)
  const [twinName, setTwinName] = useState('')
  const [birth, setBirth] = useState('')
  const [domicile, setDomicile] = useState('')
  const [handle, setHandle] = useState('')
  // MA-15: nomor WhatsApp default KOSONG — jangan isi nomor contoh yang
  // bisa terkirim sebagai data asli bila Admin lupa menggantinya.
  const [whatsapp, setWhatsapp] = useState('')
  const [packageId, setPackageId] = useState<number>(event?.packages.find((p) => p.isActive)?.id ?? event?.packages[0]?.id ?? 0)
  const [paymentMethod, setPaymentMethod] = useState<Registration['paymentMethod']>('QRIS')
  const [photos, setPhotos] = useState<string[]>([])
  const [proof, setProof] = useState('')
  const proofRef = useRef<HTMLInputElement>(null)

  // BUG-1 (uji live 2026-12-05): packageId hanya diinisialisasi sekali saat
  // mount — saat event aktif berganti, packageId tetap paket event lama
  // sehingga submit ditolak ("Paket tidak ditemukan atau tidak aktif").
  // Reset paket + foto + bukti setiap kali event yang dikelola berganti.
  const eventId = event?.id
  useEffect(() => {
    if (!event) return
    setPackageId(event.packages.find((p) => p.isActive)?.id ?? event.packages[0]?.id ?? 0)
    setPhotos([])
    setProof('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId])

  if (!event) return <Card><p className="text-sm text-slate-500">Belum ada event aktif.</p></Card>
  const activePackages = event.packages.filter((p) => p.isActive)
  const pkg = activePackages.find((p) => p.id === packageId) ?? activePackages[0]
  if (!pkg) return <Card><p className="text-sm text-slate-500">Paket pendaftaran belum tersedia untuk event ini.</p></Card>
  // M20: klasifikasi usia memakai tanggal BUKA event (bukan hari ini).
  const enabledCategories = enabledCategoriesOf(event)
  const openEnabled = enabledCategories.includes('OPEN')
  const participantWord = openEnabled ? 'Peserta' : 'Anak'
  const age = birth ? classifyAge(birth, new Date(event.openDate), { babyMaxMonths: event.babyMaxMonths, kidsMaxMonths: event.kidsMaxMonths, enabledCategories }) : null
  const birthBounds = birthDateBoundsForEvent(event)

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    const urls: string[] = []
    for (const f of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { toast(`Format ${f.name} tidak didukung.`, 'error'); continue }
      if (f.size > 10 * 1024 * 1024) { toast(`Ukuran ${f.name} melebihi 10 MB.`, 'error'); continue }
      urls.push(await readFileAsDataURL(f))
    }
    setPhotos((prev) => [...prev, ...urls].slice(0, pkg.photoQuota))
    e.target.value = ''
  }

  const displayName = isTwin && twinName.trim() ? `${name.trim()} & ${twinName.trim()} (Kembar)` : name.trim()

  const [submitting, setSubmitting] = useState(false)
  const [confirmBelowQuota, setConfirmBelowQuota] = useState(false)

  const submit = async (confirmedBelowQuota = false) => {
    if (submitting) return
    // MA-13: validasi sama seperti server (WA, tanggal lahir, usia).
    if (!name.trim() || !birth || !domicile.trim() || !normalizeHandle(handle) || !whatsapp.trim()) { toast('Lengkapi biodata wajib.', 'error'); return }
    const waCheck = validateWaNumber(whatsapp)
    if (!waCheck.ok) { toast(waCheck.message ?? 'Nomor WhatsApp tidak valid.', 'error'); return }
    const birthCheck = validateBirthDate(birth)
    if (!birthCheck.ok) { toast(birthCheck.message ?? 'Tanggal lahir tidak valid.', 'error'); return }
    if (isTwin && !twinName.trim()) { toast('Nama anak kembar kedua wajib diisi.', 'error'); return }
    const ageError = age ? registrationAgeError(age, enabledCategories) : null
    if (ageError) { toast(ageError, 'error'); return }
    const cooldown = checkCooldown(name, handle, event.eventNumber, state.winners, state.events, state.registrations)
    if (cooldown.blocked) { toast(cooldown.message ?? 'Pendaftar sedang menjalani masa jeda.', 'error'); return }
    // Kuota foto = maksimal: di bawah kuota boleh, minta konfirmasi dulu.
    const qc = checkPhotoQuota(photos.length, pkg.photoQuota)
    if (!qc.ok) { toast(qc.message ?? `Unggah maksimal ${pkg.photoQuota} foto.`, 'error'); return }
    if (!confirmedBelowQuota && belowPhotoQuotaMessage(photos.length, pkg.photoQuota)) { setConfirmBelowQuota(true); return }
    const regPhotos: RegistrationPhoto[] = photos.map((url, i) => ({ id: uid('photo'), photoIndex: i + 1, rawPhotoUrl: url, isShortlisted: false }))
    setSubmitting(true)
    // MA-13/14: intake manual async via submitManualRegistrationAsync —
    // sukses hanya bila server menjawab ok; paymentMethodKind dipetakan
    // ke bentuk server (QRIS/Bank/E-Wallet).
    const paymentMethodKind = paymentMethod === 'TRANSFER' ? 'Bank' : paymentMethod === 'EWALLET' ? 'E-Wallet' : 'QRIS'
    const res = await submitManualRegistrationAsync({
      id: uid('reg'), eventId: event.id, childFullName: displayName, birthDate: birth,
      ageDisplay: age?.ageDisplay ?? '', category: age?.category ?? 'BABY',
      domicile: domicile.trim(), instagramHandle: `@${normalizeHandle(handle)}`, whatsappNumber: whatsapp.trim(),
      // BUG-1: kirim paket yang DITAMPILKAN (pkg), bukan state packageId —
      // packageId bisa basi bila event berganti sebelum Select disentuh.
      packageId: pkg.id, originalAmount: pkg.price, discountAmount: 0, finalAmount: pkg.price, paymentMethod,
      paymentProofUrl: proof || undefined, intakeSource: 'ADMIN_MANUAL', status: 'PENDING_VERIFY', isPostedToIg: false,
      createdAt: new Date().toISOString(), photos: regPhotos,
    }, paymentMethodKind)
    setSubmitting(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast('Pendaftar manual ditambahkan ke antrean verifikasi.')
    setName(''); setIsTwin(false); setTwinName(''); setBirth(''); setDomicile(''); setHandle(''); setWhatsapp(''); setPhotos([]); setProof('')
  }

  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <Card>
        <SectionTitle title="Input Manual (WA/DM)" subtitle="Daftarkan peserta yang mengirim berkas lewat WhatsApp atau DM Instagram" />
        <label className="mb-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-gold-200 bg-gold-50/70 p-3">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c1d3e]" checked={isTwin} onChange={(e) => setIsTwin(e.target.checked)} aria-label="Anak kembar — daftarkan sebagai satu" />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm font-bold text-slate-900">Anak kembar — daftarkan sebagai satu</span>
            <span className="mt-0.5 block break-words text-xs leading-relaxed text-slate-600">Sepasang kembar jadi satu entri: satu paket, satu nomor peserta, harga tetap satu paket (bukan per anak).</span>
          </span>
        </label>
        <div className="grid gap-4 md:grid-cols-2">
          <Input label={isTwin ? `Nama ${participantWord} Kembar Pertama *` : `Nama Lengkap ${participantWord} *`} value={name} onChange={(e) => setName(e.target.value)} />
          {isTwin && <Input label={`Nama ${participantWord} Kembar Kedua *`} value={twinName} onChange={(e) => setTwinName(e.target.value)} />}
          <BirthDateInput label="Tanggal Lahir *" value={birth} min={birthBounds.min} max={birthBounds.max}
            minError={`Usia terlalu tua untuk kategori yang dibuka (${enabledCategories.map(categoryLabel).join(', ')}).`}
            maxError={enabledCategories.includes('BABY') ? 'Tanggal lahir tidak boleh di masa depan.' : `Usia terlalu muda untuk kategori yang dibuka (${enabledCategories.map(categoryLabel).join(', ')}).`}
            onChange={(iso) => setBirth(iso)} />
          <Input label="Domisili *" value={domicile} onChange={(e) => setDomicile(e.target.value)} />
          <Input label="Akun Instagram *" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@username" />
          <Input label="Nomor WhatsApp *" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
          <div>
            <Select label="Paket" value={pkg.id} onChange={(e) => setPackageId(Number(e.target.value))}>
              {activePackages.map((p) => <option key={p.id} value={p.id}>{p.packageName} · {rupiah(p.price)} ({p.photoQuota} foto)</option>)}
            </Select>
            <p className="mt-1 text-[11px] font-semibold text-brand-700">Paket terpilih: {pkg.packageName} — {rupiah(pkg.price)} untuk {pkg.photoQuota} foto.</p>
          </div>
          <Select label="Metode Pembayaran" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as Registration['paymentMethod'])}>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
        </div>
        {age && <p className={`mt-3 text-sm ${age.eligible ? 'text-slate-500' : 'font-semibold text-rose-600'}`}>Kategori otomatis: <strong>{!enabledCategories.includes(age.category) ? <s>{categoryLabel(age.category)}</s> : categoryLabel(age.category)}</strong> · {age.ageDisplay}{age.eligible ? '' : ` · ${registrationAgeError(age, enabledCategories)}`}</p>}
      </Card>

      <Card>
        <SectionTitle title="Foto & Bukti" subtitle={`Maksimal ${pkg.photoQuota} foto · JPG/PNG/WEBP`} />
        <UploadPhotoGrid
          photos={photos.map((url, i) => ({ id: `${i}-${url.slice(0, 32)}`, src: url, name: `Foto ${i + 1}` }))}
          quota={pkg.photoQuota}
          onRemove={(i) => setPhotos((prev) => prev.filter((_, idx) => idx !== i))}
          onAdd={() => fileRef.current?.click()}
        />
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

      <div className="flex justify-end"><Button onClick={() => void submit()} disabled={submitting} className="px-8"><UserPlus size={16} /> {submitting ? 'Menyimpan…' : 'Tambah Pendaftar'}</Button></div>
      <ConfirmDialog
        open={confirmBelowQuota}
        title="Foto belum penuh"
        message={belowPhotoQuotaMessage(photos.length, pkg.photoQuota) ?? ''}
        confirmLabel={`Ya, simpan ${photos.length} foto`}
        onConfirm={() => void submit(true)}
        onClose={() => setConfirmBelowQuota(false)}
      />
    </div>
  )
}
