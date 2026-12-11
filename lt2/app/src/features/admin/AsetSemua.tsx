import { useMemo, useState } from 'react'
import { Download, Loader2, Package, Pencil, Sparkles, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { cleanupOrphanArtwork, resolveArtwork } from '../../lib/assetStore'
import { GeneratedThumb } from '../../components/GeneratedThumb'
import { FabricDesignEditor } from '../../components/FabricDesignEditor'
import { resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { buildRowsDetailed, downloadAllZip, downloadTypeZip, effectiveTemplate, generateType, templateHasMaster, TEMPLATE_LABELS } from '../../lib/assetGenerator'
import { designBadgeLabel, designLabelForTemplate, designsForType, isBundledAssetKey } from '../../assets/masterPsd'
import { getEvent } from '../../lib/utils'
import { isAwardType } from '../../lib/protoEngine/awardDesign'
import { isGridType } from '../../lib/protoEngine/gridDesign'
import { isBannerType } from '../../lib/protoEngine/bannerDesign'
import type { GeneratedDesign, TemplateType } from '../../types'

const TYPES = Object.keys(TEMPLATE_LABELS) as TemplateType[]

// A12: ZIP disimpan sebagai Blob (bukan data URL base64) di state React —
// base64 PNG utuh di state menduplikasi memori berkali lipat. Konversi ke
// dataUrl hanya sesaat saat mengunduh.
const dataUrlToBlob = async (dataUrl: string): Promise<Blob> => (await fetch(dataUrl)).blob()
const blobToDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})
type ZipEntry = { name: string; blob: Blob }
const toZipFiles = async (entries: ZipEntry[]) => Promise.all(entries.map(async (e) => ({ name: e.name, dataUrl: await blobToDataUrl(e.blob) })))

export function AsetSemua() {
  const { state, saveGeneratedDesign, removeGeneratedDesign } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [busy, setBusy] = useState('')
  const [done, setDone] = useState(0)
  const [total, setTotal] = useState(0)
  const [label, setLabel] = useState('')
  const [zips, setZips] = useState<Partial<Record<TemplateType, ZipEntry[]>>>({})
  const [summary, setSummary] = useState('')
  const [filterType, setFilterType] = useState('ALL')
  const [filterQuery, setFilterQuery] = useState('')
  const [confirmCleanup, setConfirmCleanup] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [editingDesign, setEditingDesign] = useState<GeneratedDesign | null>(null)
  const event = getEvent(state.events, eventId)
  const designs = (state.generatedDesigns ?? []).filter((d) =>
    d.eventId === eventId
    && (filterType === 'ALL' || d.templateType === filterType)
    && (!filterQuery || d.title.toLowerCase().includes(filterQuery.toLowerCase())),
  )

  // Baris template efektif: baris tersimpan bila ada, bila belum ada tapi
  // jenisnya punya master bawaan (Route A) dipakai baris sintetis — event
  // lama yang dibuat sebelum jenis itu didaftarkan tetap bisa generate
  // tanpa Owner memasang dulu di Template Designer.
  const types = useMemo(() => TYPES.map((type) => {
    const template = effectiveTemplate(event, type)
    // Alasan baris dilewati ikut dihitung supaya kartu bisa menjelaskan
    // kenapa jumlahnya 0 / tombol nonaktif — bukan diam tanpa sebab
    // (temuan live 2026-12-11: poster pemenang 0 aset tanpa penjelasan).
    const detailed = template ? buildRowsDetailed(state, eventId, type) : { rows: [], skipped: [] }
    return { type, template, rows: detailed.rows.length, skipped: detailed.skipped }
  }), [event, state, eventId])

  const runType = async (type: TemplateType) => {
    const template = effectiveTemplate(event, type)
    // Route A: master bawaan di situs sudah cukup — tidak wajib upload dulu.
    if (!template || !templateHasMaster(template)) { toast(`${TEMPLATE_LABELS[type]}: template belum tersedia.`, 'error'); return }
    // A1: foto di-resolve dulu (mode GAS: rawPhotoUrl kosong).
    const resolvedRegs = await resolveRegistrationPhotos(state.registrations.filter((r) => r.eventId === eventId))
    const resolvedState = {
      ...state,
      registrations: state.registrations.map((r) => resolvedRegs.find((x) => x.id === r.id) ?? r),
    }
    const { rows, skipped } = buildRowsDetailed(resolvedState, eventId, type)
    if (!rows.length) { toast(`${TEMPLATE_LABELS[type]}: tidak ada data yang digenerate.${skipped.length ? ` Dilewati: ${skipped.map((s) => `${s.title} (${s.reason})`).join('; ')}.` : ''}`, 'info'); return }
    setBusy(type); setDone(0); setTotal(rows.length); setLabel(TEMPLATE_LABELS[type]); setSummary('')
    try {
      // A11: actor diteruskan agar generatedBy berisi nama pelaku.
      const { files, failed, warnings } = await generateType(template, rows, saveGeneratedDesign, (d, t, title) => {
        setDone(d); setTotal(t); setLabel(`${TEMPLATE_LABELS[type]} · ${title}`)
      }, { actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf', event: event ?? null, prizes: state.prizes.filter((p) => p.eventId === eventId) })
      const zipEntries = await Promise.all(files.map(async (f) => ({ name: f.name, blob: await dataUrlToBlob(f.dataUrl) })))
      setZips((prev) => ({ ...prev, [type]: zipEntries }))
      const parts = [
        `${TEMPLATE_LABELS[type]}: ${files.length}/${rows.length} berhasil`,
        failed.length ? `gagal: ${failed.join(', ')}` : '',
        skipped.length ? `dilewati: ${skipped.map((s) => s.title).join(', ')}` : '',
        warnings.length ? `peringatan: ${warnings.join('; ')}` : '',
      ].filter(Boolean)
      setSummary(parts.join(' · '))
      toast(`${files.length} aset ${TEMPLATE_LABELS[type]} siap.`, failed.length ? 'error' : 'success')
    } catch (error) {
      setSummary(error instanceof Error ? error.message : 'Gagal generate.')
      toast('Gagal generate.', 'error')
    } finally { setBusy(''); setLabel('') }
  }

  const runAll = async () => {
    setSummary('')
    const configured = types.filter((t) => t.template && templateHasMaster(t.template) && t.rows > 0)
    if (!configured.length) { toast('Belum ada master PSD + data yang siap.', 'error'); return }
    const notes: string[] = []
    // A1: foto di-resolve sekali untuk semua jenis (mode GAS).
    const resolvedRegs = await resolveRegistrationPhotos(state.registrations.filter((r) => r.eventId === eventId))
    const resolvedState = {
      ...state,
      registrations: state.registrations.map((r) => resolvedRegs.find((x) => x.id === r.id) ?? r),
    }
    for (const item of configured) {
      const template = item.template!
      const { rows, skipped } = buildRowsDetailed(resolvedState, eventId, item.type)
      setBusy(item.type); setDone(0); setTotal(rows.length); setLabel(TEMPLATE_LABELS[item.type])
      try {
        const { files, failed, warnings } = await generateType(template, rows, saveGeneratedDesign, (d, t, title) => {
          setDone(d); setTotal(t); setLabel(`${TEMPLATE_LABELS[item.type]} · ${title}`)
        }, { actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf', event: event ?? null, prizes: state.prizes.filter((p) => p.eventId === eventId) })
        const zipEntries = await Promise.all(files.map(async (f) => ({ name: f.name, blob: await dataUrlToBlob(f.dataUrl) })))
        setZips((prev) => ({ ...prev, [item.type]: zipEntries }))
        notes.push(`${TEMPLATE_LABELS[item.type]}: ${files.length}/${rows.length}${failed.length ? ` (gagal ${failed.length})` : ''}${skipped.length ? ` (dilewati ${skipped.length})` : ''}${warnings.length ? ` (peringatan ${warnings.length})` : ''}`)
      } catch (error) {
        notes.push(`${TEMPLATE_LABELS[item.type]}: gagal (${error instanceof Error ? error.message : 'error'})`)
      }
    }
    setBusy(''); setLabel(''); setSummary(notes.join(' · '))
    toast('Semua aset selesai diproses.')
  }

  const download = async (design: GeneratedDesign, key: 'pngKey' | 'psdKey') => {
    const url = await resolveArtwork(design[key])
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = `${design.title.replace(/[^a-z0-9]+/gi, '-')}-${design.templateType.toLowerCase()}.${key === 'pngKey' ? 'png' : 'psd'}`
    document.body.appendChild(a); a.click(); a.remove()
  }

  // A3: hapus blob yatim (file di IndexedDB yang tidak lagi dirujuk desain
  // hasil generate, slide, QRIS, atau master PSD mana pun) — hanya atas
  // perintah eksplisit, setelah semua data termuat, agar tidak ada file
  // hidup yang ikut terhapus saat hidrasi belum selesai.
  const cleanupOrphans = async () => {
    setCleaning(true)
    try {
      const known = new Set<string>()
      for (const d of state.generatedDesigns ?? []) {
        if (d.pngKey) known.add(d.pngKey)
        if (d.psdKey) known.add(d.psdKey)
      }
      for (const s of state.homeSlides ?? []) if (s.imageKey) known.add(s.imageKey)
      for (const e of state.events) {
        if (e.qrisImageKey) known.add(e.qrisImageKey)
        for (const t of e.templates ?? []) if (t.photopea?.assetKey) known.add(t.photopea.assetKey)
      }
      for (const m of state.paymentMethods ?? []) if (m.qrisImageKey) known.add(m.qrisImageKey)
      const { removed } = await cleanupOrphanArtwork([...known])
      toast(removed.length ? `${removed.length} file yatim dihapus.` : 'Tidak ada file yatim.', removed.length ? 'success' : 'info')
    } catch {
      toast('Gagal membersihkan file yatim.', 'error')
    } finally {
      setCleaning(false)
      setConfirmCleanup(false)
    }
  }

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle title="Generate Semua Aset" subtitle="Owner upload master PSD per jenis; admin tinggal generate & download per ZIP" action={
          <div className="flex flex-wrap gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button size="sm" onClick={runAll} disabled={!!busy}><Sparkles size={14} /> Generate Semua</Button>
            <Button size="sm" variant="ghost" onClick={async () => {
              const groups = await Promise.all(TYPES.filter((type) => zips[type]?.length).map(async (type) => ({ type, files: await toZipFiles(zips[type]!) })))
              await downloadAllZip(groups)
            }} disabled={!Object.values(zips).some((files) => files?.length)}>
              <Package size={14} /> Unduh Semua (ZIP)
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmCleanup(true)} disabled={cleaning}>
              <Trash2 size={14} /> {cleaning ? 'Membersihkan…' : 'Bersihkan file yatim'}
            </Button>
          </div>
        } />
        {busy && (
          <div className="mt-4 rounded-xl bg-brand-50 p-3">
            <p className="text-xs font-semibold text-brand-800">{label} — {done}/{total}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-brand-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
          </div>
        )}
        {summary && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{summary}</p>}

        <div className="mt-5 grid gap-2 md:grid-cols-2">
          {types.map((item) => (
            <div key={item.type} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-800">{TEMPLATE_LABELS[item.type]}</p>
                <p className="text-[11px] text-slate-400">{item.rows} aset · {item.template ? (item.template.photopea?.assetKey ? (isBundledAssetKey(item.template.photopea.assetKey) ? 'master bawaan' : 'master siap') : 'master bawaan') : 'master belum di-upload'}{designsForType(item.type, item.template?.layoutConfig).length > 1 && item.template ? ` · Desain: ${designLabelForTemplate(item.template)}` : ''}</p>
                {item.skipped.length > 0 && (
                  <p className="mt-0.5 text-[11px] leading-snug text-amber-700">
                    Dilewati: {item.skipped.map((s) => s.reason).join(' ')}
                  </p>
                )}
              </div>
              <Button size="sm" variant="ghost" onClick={() => runType(item.type)} disabled={!!busy || !item.template || !templateHasMaster(item.template) || !item.rows}><Loader2 size={13} className={busy === item.type ? 'animate-spin' : 'hidden'} /> Generate</Button>
              {zips[item.type]?.length ? <Button size="sm" onClick={async () => downloadTypeZip(item.type, await toZipFiles(zips[item.type]!))}><Package size={13} /> ZIP</Button> : null}
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle title="Hasil Generate" subtitle={`${designs.length} aset tersimpan untuk Event Ke-${event?.eventNumber ?? '-'}`} />
        <div className="mb-4 flex flex-wrap gap-2">
          <Select className="w-52" value={filterType} onChange={(e) => setFilterType(e.target.value)}>
            <option value="ALL">Semua jenis</option>
            {TYPES.map((type) => <option key={type} value={type}>{TEMPLATE_LABELS[type]}</option>)}
          </Select>
          <Input className="max-w-xs flex-1" value={filterQuery} onChange={(e) => setFilterQuery(e.target.value)} placeholder="Cari nama peserta..." />
        </div>
        {designs.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada aset. Upload master PSD di menu Template lalu klik Generate Semua.</p>
        ) : (
          <div className="space-y-2">
            {designs.map((design) => {
              const designSuffix = designBadgeLabel(design.templateType, design.designId, design.designLabel)
              return (
              <div key={design.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 p-3">
                <GeneratedThumb pngKey={design.pngKey} alt={`Hasil generate — ${design.title}`} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{design.title} <Badge tone="slate">{TEMPLATE_LABELS[design.templateType]}{designSuffix ? ` — ${designSuffix}` : ''}</Badge></span>
                {/* A11: status PSD + pelaku per desain. */}
                <Badge tone={design.psdStatus === 'ready' ? 'green' : design.psdStatus === 'failed' ? 'red' : 'amber'}>
                  PSD: {design.psdStatus === 'ready' ? 'siap' : design.psdStatus === 'failed' ? 'gagal' : 'menunggu'}
                </Badge>
                {design.generatedBy && <span className="text-[11px] text-slate-400">{design.generatedBy}</span>}
                {(design.templateType === 'PARTICIPANT_FRAME' || design.templateType === 'WINNER_SINGLE_FRAME' || isAwardType(design.templateType) || isGridType(design.templateType) || isBannerType(design.templateType)) && (
                  <Button size="sm" variant="ghost" onClick={() => setEditingDesign(design)}><Pencil size={13} /> Edit</Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => download(design, 'pngKey')}><Download size={13} /> PNG</Button>
                {design.psdKey && <Button size="sm" variant="ghost" onClick={() => download(design, 'psdKey')}><Download size={13} /> PSD</Button>}
                <Button size="sm" variant="ghost" onClick={() => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}><Trash2 size={13} /></Button>
              </div>
              )
            })}
          </div>
        )}
      </Card>
      <ConfirmDialog
        open={confirmCleanup}
        onClose={() => setConfirmCleanup(false)}
        title="Bersihkan file yatim?"
        message="File gambar/PSD di penyimpanan browser yang tidak lagi dirujuk desain hasil generate, slide, QRIS, atau master PSD mana pun akan dihapus permanen."
        confirmLabel="Ya, bersihkan"
        danger
        onConfirm={() => void cleanupOrphans()}
      />
      <FabricDesignEditor design={editingDesign} onClose={() => setEditingDesign(null)} />
    </div>
  )
}
