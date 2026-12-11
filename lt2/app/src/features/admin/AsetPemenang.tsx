import { useState } from 'react'
import { Award, Download, Grid3X3, Loader2, Pencil, Sparkles, Sticker, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { GeneratedThumb } from '../../components/GeneratedThumb'
import { FabricDesignEditor } from '../../components/FabricDesignEditor'
import { downloadDataUrl, getEvent, isApprovedStatus, padNumber } from '../../lib/utils'
import { downloadZip, GENERIC_FALLBACK_LABEL, isGenericFallbackTemplate, renderGrid20Detailed, renderTemplateDetailed, withDpi } from '../../lib/canvasEngine'
import { designEngine, designForTemplate } from '../../assets/masterPsd'
import { isAwardType, type AwardType } from '../../lib/protoEngine/awardDesign'
import { renderAwardPng, renderGridPng } from '../../lib/protoEngine/render'
import { GRID_DEFS } from '../../lib/protoEngine/gridDesign'
import { formatTanggalSertifikat } from '../../lib/protoEngine/generateAward'
import { fetchPhotoDataUrl, resolveRegistrationPhotos } from '../../lib/gasPhoto'
import { resolveArtwork } from '../../lib/assetStore'
import { buildRowsDetailed, downloadTypeZip, effectiveTemplate, generateType, gridWinnerEntries, templateHasMaster } from '../../lib/assetGenerator'
import { designBadgeLabel } from '../../assets/masterPsd'
import type { GeneratedDesign, Registration, Winner } from '../../types'

export function AsetPemenang() {
  const { state, saveGeneratedDesign, removeGeneratedDesign } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0)
  const [busy, setBusy] = useState('')
  const [summary, setSummary] = useState('')
  const [editingDesign, setEditingDesign] = useState<GeneratedDesign | null>(null)
  const event = getEvent(state.events, eventId)
  const winners = state.winners.filter((w) => w.eventId === eventId)
  // Auto-generate: poster yang dibuat otomatis saat pemenang diterbitkan
  // masuk antrean yang sama dengan hasil generate manual di bawah.
  const generated = (state.generatedDesigns ?? []).filter((d) => d.eventId === eventId && d.templateType === 'WINNER_SINGLE_FRAME')
  const antiZonk = state.registrations.filter((r) => {
    if (r.eventId !== eventId || !isApprovedStatus(r.status)) return false
    return event?.packages.find((p) => p.id === r.packageId)?.includesTrophy === true
  })

  const tpl = (type: Parameters<typeof renderTemplateDetailed>[0]['template']['templateType']) => effectiveTemplate(event, type)
  const regOf = (w: Winner) => state.registrations.find((r) => r.id === w.registrationId)
  // C3: foto pemenang sebagai OBJEK (bukan URL mentah) agar render memakai
  // PhotoImg / proksi getPhoto; URL di-resolve saat generate/unduh.
  const photoOf = (w: Winner) => {
    const reg = regOf(w)
    return reg?.photos.find((p) => p.id === w.selectedPhotoId) ?? reg?.photos[0]
  }
  const resolvePhotoUrl = async (p: { id: string; rawPhotoUrl?: string } | undefined) => {
    if (!p) return undefined
    if (p.rawPhotoUrl) return p.rawPhotoUrl
    return fetchPhotoDataUrl(p.id) ?? undefined
  }
  const dataOf = (w: Winner) => {
    const reg = regOf(w)
    return {
      nama_anak: reg?.childFullName ?? '',
      nomor_peserta: `#${padNumber(reg?.participantNumber ?? 0)}`,
      kategori: w.categoryScope === 'ALL' ? (reg?.category ?? '') : w.categoryScope,
      predikat_juara: w.awardTitle,
      tema_event: event?.theme ?? '',
      usia: reg?.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
      domisili: reg?.domicile ? `Domisili : ${reg.domicile}` : '',
    }
  }

  /** BUG-3 (uji live 2026-12-05): toast sukses hanya bila fn benar-benar
   *  menghasilkan aset — fn mengembalikan false bila tidak ada yang dibuat
   *  (bukan throw), supaya "berhasil dibuat" tidak muncul berdampingan
   *  dengan "Tidak ada yang bisa dibuat." */
  const run = async (key: string, label: string, fn: () => Promise<boolean>) => {
    setBusy(key)
    try {
      const made = await fn()
      if (made) toast(`${label} berhasil dibuat.`)
    } catch { toast(`Gagal membuat ${label.toLowerCase()}.`, 'error') }
    setBusy('')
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

  // A7/A8: batch per baris — bukan Promise.all all-or-nothing. Baris
  // gagal (foto hilang, render gagal) TIDAK masuk ZIP; ringkasan per
  // baris ditampilkan di bawah tombol. A1: foto di-resolve dulu lewat
  // getPhoto (mode GAS: rawPhotoUrl kosong).
  const batch = async (type: 'WINNER_SINGLE_FRAME' | 'E_CERTIFICATE'): Promise<boolean> => {
    const template = tpl(type)
    if (!template) { toast('Template tidak tersedia.', 'error'); return false }
    // Route A: master bawaan di situs sudah cukup — tidak wajib upload dulu.
    if (!templateHasMaster(template)) { toast('Master PSD belum terpasang — pasang master di halaman Template dulu.', 'error'); return false }
    const resolvedRegs = await resolveRegistrationPhotos(state.registrations.filter((r) => r.eventId === eventId))
    const resolvedState = {
      ...state,
      registrations: state.registrations.map((r) => resolvedRegs.find((x) => x.id === r.id) ?? r),
    }
    const { rows, skipped } = buildRowsDetailed(resolvedState, eventId, type)
    if (!rows.length) {
      setSummary(skipped.length ? `Tidak ada yang bisa dibuat — dilewati: ${skipped.map((s) => `${s.title} (${s.reason})`).join('; ')}` : 'Belum ada pemenang.')
      toast('Tidak ada yang bisa dibuat.', 'info')
      return false
    }
    const { files, failed, warnings } = await generateType(template, rows, saveGeneratedDesign, () => {}, { actor: state.currentUser?.name ?? state.currentUser?.email ?? 'staf', event: event ?? null })
    if (files.length) await downloadTypeZip(type, files)
    const parts = [
      `${files.length}/${rows.length} berhasil`,
      failed.length ? `gagal: ${failed.join(', ')}` : '',
      skipped.length ? `dilewati: ${skipped.map((s) => `${s.title} (${s.reason})`).join('; ')}` : '',
      warnings.length ? `peringatan: ${warnings.join('; ')}` : '',
    ].filter(Boolean)
    setSummary(parts.join(' · '))
    if (!files.length) throw new Error(parts.join(' · ') || 'Gagal generate.')
    return true
  }

  const registrationData = (reg: Registration) => ({
    nama_anak: reg.childFullName,
    nomor_peserta: `#${padNumber(reg.participantNumber ?? 0)}`,
    kategori: reg.category,
    predikat_juara: 'PESERTA ANTI ZONK',
    tema_event: event?.theme ?? '',
    usia: reg.ageDisplay ? `Usia : ${reg.ageDisplay}` : '',
    domisili: reg.domicile ? `Domisili : ${reg.domicile}` : '',
  })

  // A8: stiker dirender per item dengan try/catch — satu stiker gagal
  // tidak menggagalkan semuanya; foto gagal tidak masuk ZIP.
  const addSticker = async (
    files: { name: string; dataUrl: string }[],
    failed: string[],
    trophyType: Winner['trophyType'],
    name: string,
    photo: { id: string; rawPhotoUrl?: string } | undefined,
    data: Record<string, string>,
  ) => {
    if (!trophyType) return
    const template = tpl(`TROPHY_STICKER_${trophyType}` as Parameters<typeof renderTemplateDetailed>[0]['template']['templateType'])
    if (!template) return
    try {
      const photoUrl = await resolvePhotoUrl(photo)
      if (!photoUrl) { failed.push(`Stiker ${trophyType} — ${name}: foto tidak ditemukan.`); return }
      // Fase 3: desain bawaan stiker → mesin prototipe; upload → jalur lama.
      const activeDesign = designForTemplate(template)
      if (isAwardType(template.templateType) && activeDesign && designEngine(activeDesign) === 'proto') {
        const png = await renderAwardPng(template.templateType as AwardType, {
          photoDataUrl: photoUrl,
          name: data.nama_anak ?? name,
          predicate: data.predikat_juara ?? '',
          nomor: data.nomor_peserta ?? '',
          kategori: data.kategori ?? '',
          tema: data.tema_event ?? '',
          usia: data.usia ?? '',
          domisili: data.domisili ?? '',
          tanggal: formatTanggalSertifikat(event?.announcementDate),
          eventLabel: event ? `Event Ke-${event.eventNumber}` : undefined,
          layerFonts: template.layoutConfig?.layerFonts,
        })
        files.push({
          name: `stiker-${trophyType}-${name.replace(/\s+/g, '-')}.png`,
          dataUrl: withDpi(png, 300),
        })
        return
      }
      const r = await renderTemplateDetailed({ template, photoUrl, data, dpi: 300 })
      if (r.photoFailed) { failed.push(`Stiker ${trophyType} — ${name}: foto gagal dimuat.`); return }
      files.push({
        name: `stiker-${trophyType}-${name.replace(/\s+/g, '-')}.png`,
        dataUrl: r.dataUrl,
      })
    } catch (err) {
      failed.push(`Stiker ${trophyType} — ${name}: ${err instanceof Error ? err.message : 'gagal render.'}`)
    }
  }

  const downloadStickers = async (): Promise<boolean> => {
    const files: { name: string; dataUrl: string }[] = []
    const failed: string[] = []
    for (const w of winners.filter((x) => x.trophyType)) {
      await addSticker(files, failed, w.trophyType, regOf(w)?.childFullName ?? w.awardTitle, photoOf(w), dataOf(w))
    }
    for (const reg of antiZonk) {
      const trophyType = event?.packages.find((p) => p.id === reg.packageId)?.trophyType
      await addSticker(files, failed, trophyType, reg.childFullName, reg.photos[0], registrationData(reg))
    }
    if (!files.length) {
      setSummary(failed.length ? `Stiker gagal: ${failed.join('; ')}` : 'Template stiker belum tersedia.')
      toast('Template stiker belum tersedia atau semua stiker gagal.', 'info')
      return false
    }
    await downloadZip(files, `stiker-piala-event-${event?.eventNumber}.zip`)
    setSummary(`${files.length} stiker berhasil${failed.length ? ` · gagal: ${failed.join('; ')}` : ''}`)
    return true
  }

  const downloadGrid = async (group: 'GOLDEN_TICKET' | 'VOUCHER_EXTRA'): Promise<boolean> => {
    const template = tpl(group === 'GOLDEN_TICKET' ? 'GRID_20_GOLDEN_TICKET' : 'GRID_20_VOUCHER')
    if (!template) { toast('Template grid tidak tersedia.', 'error'); return false }
    // A8: foto yang tidak bisa di-resolve dikeluarkan dari grid sebelum
    // render; indeks yang gagal dilaporkan eksplisit.
    const candidates = winners.filter((w) => w.awardGroup === group).slice(0, 20)
    const urls: string[] = []
    const failedNames: string[] = []
    for (const w of candidates) {
      const url = await resolvePhotoUrl(photoOf(w))
      if (url) urls.push(url)
      else failedNames.push(regOf(w)?.childFullName ?? w.awardTitle)
    }
    if (!urls.length) { toast('Belum ada pemenang pada kategori ini atau semua fotonya gagal dimuat.', 'info'); return false }
    // Fase 3 Tahap B: desain bawaan grid → mesin prototipe. Urutan sel
    // dari gridWinnerEntries (sumber sama dengan generate): foto terpilih
    // yang hilang TIDAK diam-diam diganti foto pertama — selnya kosong +
    // dilaporkan. Posisi sel dipertahankan (string kosong), tidak dipadatkan.
    const activeDesign = designForTemplate(template)
    if (activeDesign && designEngine(activeDesign) === 'proto') {
      const gridType = template.templateType === 'GRID_20_VOUCHER' ? 'GRID_20_VOUCHER' as const : 'GRID_20_GOLDEN_TICKET' as const
      const { entries, skipped } = gridWinnerEntries(state, eventId, gridType)
      const cellUrls: string[] = []
      const skippedNames: string[] = skipped.map((sk) => sk.reason)
      for (const entry of entries) {
        const photo = entry.reg.photos.find((ph) => ph.id === entry.photoId)
        const url = await resolvePhotoUrl(photo)
        if (!url) skippedNames.push(`${entry.reg.childFullName} (foto gagal dimuat)`)
        cellUrls.push(url ?? '')
      }
      const { dataUrl, failedCells } = await renderGridPng(gridType, {
        photoDataUrls: cellUrls,
        title: GRID_DEFS[gridType].defaultTitle,
        tema: event?.theme ?? '',
        eventLabel: event ? `Event Ke-${event.eventNumber}` : undefined,
        layerFonts: template.layoutConfig?.layerFonts,
      })
      if (failedCells.length || skippedNames.length) {
        setSummary(`Grid ${group === 'GOLDEN_TICKET' ? 'Golden Ticket' : 'Voucher'}: sel kosong ${failedCells.map((i) => i + 1).join(', ')}.${skippedNames.length ? ` Dilewati: ${skippedNames.join('; ')}.` : ''}`)
        toast('Sebagian sel grid kosong — lihat ringkasan.', 'error')
      }
      downloadDataUrl(dataUrl, `grid-20-${group.toLowerCase()}-event-${event?.eventNumber}.png`)
      return true
    }
    const { dataUrl, failedIndexes } = await renderGrid20Detailed(template, urls, group === 'GOLDEN_TICKET' ? '20 GOLDEN TICKET' : '20 JUARA TAMBAHAN', event?.theme ?? '')
    if (failedIndexes.length) {
      setSummary(`Grid ${group === 'GOLDEN_TICKET' ? 'Golden Ticket' : 'Voucher'}: ${failedIndexes.length} foto gagal dimuat (posisi ${failedIndexes.map((i) => i + 1).join(', ')}) — selnya kosong di gambar.${failedNames.length ? ` Foto tidak ditemukan: ${failedNames.join(', ')}.` : ''}`)
      toast(`${failedIndexes.length} foto gagal dimuat di grid.`, 'error')
    }
    downloadDataUrl(dataUrl, `grid-20-${group.toLowerCase()}-event-${event?.eventNumber}.png`)
    return true
  }

  return (
    <div className="space-y-3">
      <Card dense>
        <SectionTitle dense title="Aset Pemenang & Fulfillment" subtitle="Poster individu, grid 20, sertifikat, dan stiker cetak piala" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-40">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        {winners.length === 0 && antiZonk.length === 0 ? (
          <EmptyState icon={<Award size={28} />} title="Belum ada pemenang" description="Terbitkan pemenang di panel penjurian Owner terlebih dahulu." />
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {[
                { id: 'poster', label: 'Poster Pemenang (ZIP)', icon: Download, fn: () => batch('WINNER_SINGLE_FRAME') },
                { id: 'cert', label: 'E-Sertifikat (ZIP)', icon: Award, fn: () => batch('E_CERTIFICATE') },
                { id: 'sticker', label: 'Stiker Piala (ZIP)', icon: Sticker, fn: downloadStickers },
                { id: 'gt', label: 'Grid 20 Golden Ticket', icon: Grid3X3, fn: () => downloadGrid('GOLDEN_TICKET') },
                { id: 'vo', label: 'Grid 20 Voucher', icon: Grid3X3, fn: () => downloadGrid('VOUCHER_EXTRA') },
              ].map((a) => (
                <Button key={a.id} size="sm" variant={a.id === 'poster' ? 'primary' : 'ghost'} disabled={!!busy || (a.id !== 'sticker' && winners.length === 0)} onClick={() => run(a.id, a.label, a.fn)}>
                  {busy === a.id ? <Loader2 size={14} className="animate-spin" /> : <a.icon size={14} />} {a.label}
                </Button>
              ))}
            </div>
            {/* A6: label jujur bila template poster/sertifikat memakai
                fallback generik (master PSD tidak termuat). */}
            {(tpl('WINNER_SINGLE_FRAME') && isGenericFallbackTemplate(tpl('WINNER_SINGLE_FRAME')!) && !templateHasMaster(tpl('WINNER_SINGLE_FRAME')!)) && (
              <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">{GENERIC_FALLBACK_LABEL} — poster memakai desain sederhana sampai master PSD dipasang di halaman Template.</p>
            )}
            {summary && <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{summary}</p>}
            <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">Poster pemenang dibuat otomatis saat Owner menerbitkan pemenang di Penjurian — hasilnya muncul di bawah, tanpa perlu menekan tombol di atas.</p>
            <div className="grid gap-2 md:grid-cols-2">
              {winners.map((w) => {
                const reg = regOf(w)
                const photo = photoOf(w)
                return (
                  <div key={w.id} className="flex items-start gap-2.5 rounded-xl border border-slate-100 p-2.5">
                    {photo && <PhotoImg photoId={photo.id} src={photo.rawPhotoUrl} alt={reg?.childFullName ?? 'Foto pemenang'} className="photo-frame-sm h-14 w-12 shrink-0 object-cover" />}
                    <div className="min-w-0 flex-1">
                      {/* Predikat & nama tidak lagi dipotong truncate dalam
                          satu baris sempit: predikat di baris sendiri, nama
                          peserta di bawahnya, status menyatu di baris meta
                          agar kolom kanan tidak menjepit teks. */}
                      <p className="break-words text-[13px] font-semibold leading-snug text-slate-800">{w.awardTitle}</p>
                      <p className="mt-px break-words text-xs leading-snug text-slate-600">{reg?.childFullName}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] leading-snug text-slate-400">
                        <span>{w.awardGroup.replace(/_/g, ' ')}</span>
                        <span aria-hidden="true" className="text-slate-300">•</span>
                        <span>{w.categoryScope}</span>
                        <Badge tone={w.fulfillmentStatus === 'COMPLETED' ? 'green' : 'amber'}>{w.fulfillmentStatus}</Badge>
                        {w.trackingNumber && <span>Resi {w.trackingNumber}</span>}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
            {generated.length > 0 && (
              <div className="mt-6 border-t border-slate-100 pt-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700"><Sparkles size={15} /> Hasil Generate ({generated.length})</p>
                <div className="space-y-2">
                  {generated.map((design) => {
                    const designSuffix = designBadgeLabel(design.templateType, design.designId, design.designLabel)
                    return (
                      <div key={design.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 p-3">
                        <GeneratedThumb pngKey={design.pngKey} alt={`Hasil generate — ${design.title}`} />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{design.title} <Badge tone="slate">Poster Pemenang{designSuffix ? ` — ${designSuffix}` : ''}</Badge></span>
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
          </>
        )}
      </Card>
      <FabricDesignEditor design={editingDesign} onClose={() => setEditingDesign(null)} />
    </div>
  )
}
