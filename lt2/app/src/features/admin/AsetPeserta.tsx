import { useMemo, useState } from 'react'
import { Check, ClipboardCopy, Download, Heart, Image as ImageIcon, Loader2, MessageCircle, Package, Pencil, Sparkles, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { downloadDataUrl, formatBiayaRibu, getEvent, isApprovedStatus, padNumber, totalEngagement } from '../../lib/utils'
import { buildParticipantCaption } from '../../lib/publication'
import { downloadZip, GENERIC_FALLBACK_LABEL, isGenericFallbackTemplate } from '../../lib/canvasEngine'
import { renderFramePng } from '../../lib/protoEngine/render'
import { makeFrameInfo } from '../../lib/protoEngine/frameInfo'
import { resolveArtwork } from '../../lib/assetStore'
import { fetchPhotoDataUrl, resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { PhotoImg } from '../../components/PhotoImg'
import { GeneratedThumb } from '../../components/GeneratedThumb'
import { FabricDesignEditor } from '../../components/FabricDesignEditor'
import { buildRowsDetailed, downloadTypeZip, effectiveTemplate, generateType, loadRenderSetup, templateHasMaster, TEMPLATE_LABELS, valuesOf } from '../../lib/assetGenerator'
import { renderPsdPngFromParsedDetailed } from '../../lib/psdEngine'
import { designBadgeLabel, designForTemplate } from '../../assets/masterPsd'
import type { EventTemplate, GeneratedDesign, Registration } from '../../types'

export function AsetPeserta() {
  const { state, markPosted, saveGeneratedDesign, removeGeneratedDesign, updateEngagement } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [busy, setBusy] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState('')
  const [summary, setSummary] = useState('')
  const [engagement, setEngagement] = useState<Record<string, { likes: number; comments: number }>>({})
  const [editingDesign, setEditingDesign] = useState<GeneratedDesign | null>(null)
  const event = getEvent(state.events, eventId)
  // Desain aktif event dipakai di sini: baris tersimpan (dengan designId
  // dari Template Designer) bila ada; bila belum ada, baris sintetis
  // Route A dengan desain default (Maroon) — event lama tetap bisa
  // download/generate tanpa Owner memasang dulu di Designer.
  const template = effectiveTemplate(event, 'PARTICIPANT_FRAME')
  const approved = useMemo(() => state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status)), [state.registrations, eventId])
  const generated = (state.generatedDesigns ?? []).filter((d) => d.eventId === eventId && d.templateType === 'PARTICIPANT_FRAME')

  if (!template) return <Card><p className="text-sm text-slate-500">Template frame peserta belum tersedia.</p></Card>

  // A1/C3: foto peserta di mode GAS tidak punya URL (rawPhotoUrl '') —
  // resolve dulu lewat proksi getPhoto sebelum render/generate.
  const resolvePhotoUrl = async (p: { id: string; rawPhotoUrl?: string }) => {
    if (p.rawPhotoUrl) return p.rawPhotoUrl
    return fetchPhotoDataUrl(p.id)
  }

  // Frame Peserta (mesin prototipe, Fase 1): render langsung dari
  // FrameInput — tanpa master PSD / renderTemplateDetailed. Mengembalikan
  // bentuk yang sama dengan render lama supaya downloadOne/downloadAll
  // tidak berubah: foto gagal melempar (ditangkap pemanggil).
  // §B10: desain hasil upload dirender dari master-nya (jalur lama).
  const renderOne = async (reg: Registration, photoUrl: string, tpl: EventTemplate = template!) => {
    const activeDesign = designForTemplate(tpl)
    if (activeDesign?.custom) {
      const setup = await loadRenderSetup(tpl)
      const tokenValues = valuesOf(reg, state, reg.childFullName)
      const values: Record<string, string> = {}
      for (const [token, layer] of Object.entries(setup.mapping)) {
        if (token !== 'foto' && layer && tokenValues[token] !== undefined) values[layer] = tokenValues[token]
      }
      const photoSlot = setup.slots[0]
      const photoList = photoSlot?.layer ? [{ layerName: photoSlot.layer, dataUrl: photoUrl }] : []
      const dataUrl = (await renderPsdPngFromParsedDetailed(setup.master, values, photoList, { fontOverrides: tpl.layoutConfig?.layerFonts })).dataUrl
      return { dataUrl, photoFailed: false, usedGenericFallback: false }
    }
    const variant = activeDesign?.id === 'pink' ? 'pink' : 'maroon'
    // Panel info dari data asli (sama seperti valuesOf di assetGenerator).
    const pkg = event?.packages.find((p) => p.id === reg.packageId)
    const fee = pkg?.price ?? reg.finalAmount ?? reg.originalAmount ?? 0
    const dataUrl = await renderFramePng({
      photoDataUrl: photoUrl,
      name: reg.childFullName,
      sub: `#${padNumber(reg.participantNumber ?? 0)}${reg.category ? ` • ${reg.category}` : ''}`,
      variant,
      layerFonts: tpl.layoutConfig?.layerFonts,
      info: makeFrameInfo(
        event?.theme ?? '',
        state.prizes.filter((p) => p.eventId === eventId),
        formatBiayaRibu(fee),
        event ?? null,
        reg.ageDisplay ?? '',
        reg.domicile ?? '',
      ),
    })
    return { dataUrl, photoFailed: false, usedGenericFallback: false }
  }

  const downloadAll = async (reg: Registration) => {
    setBusy(reg.id)
    try {
      const files: { name: string; dataUrl: string }[] = []
      const failedPhotos: string[] = []
      let usedFallback = false
      for (let i = 0; i < reg.photos.length; i++) {
        const p = reg.photos[i]!
        const url = await resolvePhotoUrl(p)
        if (!url) { failedPhotos.push(`foto ke-${p.photoIndex}`); continue }
        const r = await renderOne(reg, url)
        if (r.photoFailed) { failedPhotos.push(`foto ke-${p.photoIndex}`); continue }
        if (r.usedGenericFallback) usedFallback = true
        files.push({
          name: `${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}-${String.fromCharCode(65 + i)}.png`,
          dataUrl: r.dataUrl,
        })
      }
      if (!files.length) { toast('Semua foto gagal dimuat — frame tidak dibuat.', 'error'); return }
      await downloadZip(files, `frame-${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}.zip`)
      toast(`${files.length} frame berhasil diunduh.${failedPhotos.length ? ` Gagal: ${failedPhotos.join(', ')}.` : ''}${usedFallback ? ` ${GENERIC_FALLBACK_LABEL}.` : ''}`, failedPhotos.length || usedFallback ? 'error' : 'success')
    } catch { toast('Gagal merender frame.', 'error') }
    finally { setBusy(null) }
  }

  const downloadOne = async (reg: Registration, photo: Registration['photos'][number], index: number) => {
    setBusy(`${reg.id}-${index}`)
    try {
      const url = await resolvePhotoUrl(photo)
      if (!url) { toast('Foto gagal dimuat — frame tidak dibuat.', 'error'); return }
      // Mesin prototipe: foto gagal melempar (ditangkap di bawah).
      // Render pertama memuat foto lewat proksi — bisa puluhan detik;
      // sukses WAJIB diberi toast (unduhan di HP masuk folder Unduhan
      // tanpa umpan balik lain) dan overlay WAJIB tetap terlihat selama
      // membuat (di HP tidak ada hover).
      const r = await renderOne(reg, url)
      if (r.photoFailed) { toast('Foto gagal dimuat — frame tidak dibuat.', 'error'); return }
      downloadDataUrl(r.dataUrl, `${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}-${String.fromCharCode(65 + index)}.png`)
      toast(
        r.usedGenericFallback
          ? `${GENERIC_FALLBACK_LABEL} — frame tetap diunduh.`
          : 'Frame berhasil diunduh — cek folder Unduhan di perangkat.',
        r.usedGenericFallback ? 'info' : 'success',
      )
    } catch { toast('Gagal merender frame.', 'error') }
    finally { setBusy(null) }
  }

  const generateAll = async () => {
    // Route A: master bawaan di situs sudah cukup — tidak wajib upload dulu.
    if (!templateHasMaster(template)) { toast('Template ini belum memakai master PSD.', 'error'); return }
    if (!approved.length) { toast('Belum ada peserta terdaftar.', 'error'); return }
    setGenerating(true)
    setSummary('')
    try {
      // A1: foto di-resolve dulu (mode GAS: rawPhotoUrl kosong) agar
      // buildRows tidak memakai URL kosong.
      const resolvedRegs = await resolveRegistrationPhotos(approved)
      const resolvedState = {
        ...state,
        registrations: state.registrations.map((r) => resolvedRegs.find((x) => x.id === r.id) ?? r),
      }
      const { rows, skipped } = buildRowsDetailed(resolvedState, eventId, 'PARTICIPANT_FRAME')
      // A11: actor diteruskan agar generatedBy berisi nama pelaku.
      const { files, failed, warnings } = await generateType(template, rows, saveGeneratedDesign, (d, t, title) => {
        setProgress(`${d}/${t} · ${title}`)
      }, {
        actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf',
        // Panel info frame: hadiah + IG event asli.
        prizes: state.prizes.filter((p) => p.eventId === eventId),
        event: event ?? null,
      })
      if (files.length) await downloadTypeZip('PARTICIPANT_FRAME', files)
      const parts = [
        `${files.length}/${rows.length} berhasil`,
        failed.length ? `gagal: ${failed.join(', ')}` : '',
        skipped.length ? `dilewati: ${skipped.map((s) => s.title).join(', ')}` : '',
        warnings.length ? `peringatan: ${warnings.join('; ')}` : '',
      ].filter(Boolean)
      setSummary(parts.join(' · '))
      toast(`${files.length} desain berhasil digenerate.`, failed.length ? 'error' : 'success')
    } catch (error) {
      setSummary(error instanceof Error ? error.message : 'Gagal generate.')
      toast('Gagal generate.', 'error')
    } finally {
      setGenerating(false); setProgress('')
    }
  }

  const downloadDesign = async (design: GeneratedDesign) => {
    const url = await resolveArtwork(design.pngKey)
    if (url) downloadDataUrl(url, `${design.title.replace(/\s+/g, '-')}-${design.templateType.toLowerCase()}.png`)
  }

  const downloadPsd = async (design: GeneratedDesign) => {
    if (!design.psdKey) return
    const url = await resolveArtwork(design.psdKey)
    if (url) downloadDataUrl(url, `${design.title.replace(/\s+/g, '-')}.psd`)
  }

  const copyCaption = (reg: Registration) => {
    if (!event) return
    navigator.clipboard?.writeText(buildParticipantCaption(reg, event)).then(
      () => toast('Caption baku SOP disalin.'),
      () => toast('Gagal menyalin caption.', 'error'),
    )
  }

  const engagementOf = (reg: Registration) => engagement[reg.id] ?? { likes: reg.likes ?? 0, comments: reg.comments ?? 0 }

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle title="Aset Peserta" subtitle="Render frame peserta otomatis, salin caption, dan tandai sudah diposting" action={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button size="sm" onClick={generateAll} disabled={generating || !templateHasMaster(template) || !approved.length}>
              {generating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {generating ? 'Menggenerate...' : 'Generate Semua'}
            </Button>
          </div>
        } />
        {(progress || summary) && (
          <div className="mb-3 space-y-2">
            {progress && <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-800">{progress}</p>}
            {summary && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{summary}</p>}
          </div>
        )}
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">Frame dibuat otomatis saat peserta ditandai Diposting di Verifikasi — hasilnya muncul di bawah, tanpa perlu menekan Generate Semua.</p>
        {/* A6: label jujur bila template memakai fallback generik (master
            PSD tidak termuat) — hasil unduhan bukan desain master. */}
        {isGenericFallbackTemplate(template) && !templateHasMaster(template) && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">{GENERIC_FALLBACK_LABEL} — unduh frame memakai desain sederhana sampai master PSD dipasang di halaman Template.</p>
        )}
        {approved.length === 0 ? (
          <EmptyState icon={<ImageIcon size={28} />} title="Belum ada peserta disetujui" description="Approve pendaftar di halaman Verifikasi untuk menghasilkan aset." />
        ) : (
          <div className="space-y-3">
            {approved.map((reg) => (
              <Card key={reg.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-100 font-display text-lg font-bold text-brand-700">{padNumber(reg.participantNumber ?? 0)}</div>
                    <div>
                      <p className="font-semibold text-slate-800">{reg.childFullName} <Badge tone={reg.category === 'BABY' ? 'purple' : 'blue'}>{reg.category}</Badge></p>
                      <p className="text-xs text-slate-400">{reg.instagramHandle} · {reg.photos.length} foto · {reg.ageDisplay}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="ghost" onClick={() => copyCaption(reg)}><ClipboardCopy size={14} /> Caption</Button>
                    <Button size="sm" variant="ghost" onClick={async () => { const res = await markPosted(reg.id); toast(res.message, res.ok ? 'success' : 'error') }} disabled={reg.isPostedToIg}>
                      {reg.isPostedToIg ? <><Check size={14} /> Diposting</> : 'Tandai Posted'}
                    </Button>
                    <Button size="sm" onClick={() => downloadAll(reg)} disabled={busy === reg.id}>
                      {busy === reg.id ? <Loader2 size={14} className="animate-spin" /> : <Package size={14} />} Download ZIP
                    </Button>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 px-3 py-2">
                  <span className="flex items-center gap-1 text-xs font-semibold text-slate-600"><Heart size={13} className="text-rose-500" /> Interaksi IG (Best Popular)</span>
                  <Input label="Like" type="number" min={0} className="w-24" value={engagementOf(reg).likes} onChange={(e) => setEngagement((prev) => ({ ...prev, [reg.id]: { ...engagementOf(reg), likes: Number(e.target.value) } }))} />
                  <Input label="Komentar" type="number" min={0} className="w-24" value={engagementOf(reg).comments} onChange={(e) => setEngagement((prev) => ({ ...prev, [reg.id]: { ...engagementOf(reg), comments: Number(e.target.value) } }))} />
                  <Button size="sm" variant="ghost" onClick={async () => { const v = engagementOf(reg); const res = await updateEngagement(reg.id, v.likes, v.comments); toast(res.message, res.ok ? 'success' : 'error') }}>Simpan</Button>
                  <span className="flex items-center gap-1 text-xs text-slate-500"><MessageCircle size={13} /> Total {totalEngagement(engagementOf(reg))}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {reg.photos.map((p, i) => (
                    <div key={p.id} className="group relative">
                      {/* C3: thumbnail lewat proksi getPhoto. */}
                      <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-24 w-20 rounded-lg border border-slate-200 object-cover" />
                      {/* Overlay tampil saat hover DI DESKTOP, tapi WAJIB tetap
                          terlihat selama frame sedang dibuat — di HP tidak ada
                          hover sehingga spinner + status tidak boleh hilang. */}
                      <div className={`absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-lg bg-slate-900/60 text-white transition ${busy === `${reg.id}-${i}` ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                        <button title="Download frame ini" disabled={busy === `${reg.id}-${i}`} onClick={() => downloadOne(reg, p, i)} className="flex items-center gap-1 rounded-md bg-white/20 px-2 py-1 text-[11px] font-semibold hover:bg-white/30 disabled:opacity-70">
                          {busy === `${reg.id}-${i}` ? <><Loader2 size={13} className="animate-spin" /> Membuat…</> : <><Download size={13} /> Frame</>}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        )}
        {generated.length > 0 && (
          <div className="mt-6 border-t border-slate-100 pt-4">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700"><Sparkles size={15} /> Hasil Generate ({generated.length})</p>
            <div className="space-y-2">
              {generated.map((design) => {
                const designSuffix = designBadgeLabel(design.templateType, design.designId, design.designLabel)
                return (
                <div key={design.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 p-3">
                  <GeneratedThumb pngKey={design.pngKey} alt={`Hasil generate — ${design.title}`} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{design.title} <Badge tone="slate">{TEMPLATE_LABELS[design.templateType]}{designSuffix ? ` — ${designSuffix}` : ''}</Badge></span>
                  {/* A11: status PSD per desain (pending/ready/failed). */}
                  <Badge tone={design.psdStatus === 'ready' ? 'green' : design.psdStatus === 'failed' ? 'red' : 'amber'}>
                    PSD: {design.psdStatus === 'ready' ? 'siap' : design.psdStatus === 'failed' ? 'gagal' : 'menunggu'}
                  </Badge>
                  {design.generatedBy && <span className="text-[11px] text-slate-400">{design.generatedBy}</span>}
                  <Button size="sm" variant="ghost" onClick={() => setEditingDesign(design)}><Pencil size={14} /> Edit</Button>
                  <Button size="sm" variant="ghost" onClick={() => downloadDesign(design)}><Download size={14} /> PNG</Button>
                  {design.psdKey && <Button size="sm" variant="ghost" onClick={() => downloadPsd(design)}><Download size={14} /> PSD</Button>}
                  <Button size="sm" variant="ghost" onClick={() => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}><Trash2 size={14} /></Button>
                </div>
                )
              })}
            </div>
          </div>
        )}
      </Card>
      <FabricDesignEditor design={editingDesign} onClose={() => setEditingDesign(null)} />
    </div>
  )
}
