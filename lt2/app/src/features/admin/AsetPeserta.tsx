import { useMemo, useState } from 'react'
import { Check, ClipboardCopy, Download, Heart, Image as ImageIcon, Loader2, MessageCircle, Package, Sparkles, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { downloadDataUrl, getEvent, isApprovedStatus, padNumber, totalEngagement } from '../../lib/utils'
import { buildParticipantCaption } from '../../lib/publication'
import { downloadZip, renderTemplate } from '../../lib/canvasEngine'
import { resolveArtwork } from '../../lib/assetStore'
import { buildRows, downloadTypeZip, generateType } from '../../lib/assetGenerator'
import type { GeneratedDesign, Registration } from '../../types'

export function AsetPeserta() {
  const { state, markPosted, saveGeneratedDesign, removeGeneratedDesign, updateEngagement } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [busy, setBusy] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState('')
  const [summary, setSummary] = useState('')
  const [engagement, setEngagement] = useState<Record<string, { likes: number; comments: number }>>({})
  const event = getEvent(state.events, eventId)
  const template = event?.templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')
  const approved = useMemo(() => state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status)), [state.registrations, eventId])
  const generated = (state.generatedDesigns ?? []).filter((d) => d.eventId === eventId && d.templateType === 'PARTICIPANT_FRAME')

  if (!template) return <Card><p className="text-sm text-slate-500">Template frame peserta belum tersedia.</p></Card>

  const renderOne = async (reg: Registration, photoUrl: string) => renderTemplate({
    template, photoUrl,
    data: {
      nama_anak: reg.childFullName,
      nomor_peserta: `#${padNumber(reg.participantNumber ?? 0)}`,
      kategori: reg.category,
      tema_event: event?.theme ?? '',
    },
  })

  const downloadAll = async (reg: Registration) => {
    setBusy(reg.id)
    try {
      const files = await Promise.all(reg.photos.map(async (p, i) => ({
        name: `${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}-${String.fromCharCode(65 + i)}.png`,
        dataUrl: await renderOne(reg, p.rawPhotoUrl),
      })))
      await downloadZip(files, `frame-${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}.zip`)
      toast(`${files.length} frame berhasil diunduh.`)
    } catch { toast('Gagal merender frame.', 'error') }
    setBusy(null)
  }

  const downloadOne = async (reg: Registration, url: string, index: number) => {
    setBusy(`${reg.id}-${index}`)
    try {
      const dataUrl = await renderOne(reg, url)
      downloadDataUrl(dataUrl, `${padNumber(reg.participantNumber ?? 0)}-${reg.childFullName.replace(/\s+/g, '-')}-${String.fromCharCode(65 + index)}.png`)
    } catch { toast('Gagal merender frame.', 'error') }
    setBusy(null)
  }

  const generateAll = async () => {
    if (!template.photopea?.assetKey) { toast('Template ini belum memakai master PSD.', 'error'); return }
    if (!approved.length) { toast('Belum ada peserta terdaftar.', 'error'); return }
    setGenerating(true)
    setSummary('')
    try {
      const rows = buildRows(state, eventId, 'PARTICIPANT_FRAME')
      const { files, failed, psdPending } = await generateType(template, rows, saveGeneratedDesign, (d, t, title) => {
        setProgress(`${d}/${t} · ${title}`)
      })
      if (files.length) await downloadTypeZip('PARTICIPANT_FRAME', files)
      setSummary(`${files.length}/${rows.length} berhasil${failed.length ? ` · gagal: ${failed.join(', ')}` : ''}${psdPending ? ' · PSD editable menyusul di latar belakang (lihat Hasil Generate).' : ''}`)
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
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Aset Peserta" subtitle="Render frame peserta otomatis, salin caption, dan tandai sudah diposting" action={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button size="sm" onClick={generateAll} disabled={generating || !template.photopea || !approved.length}>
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
        {approved.length === 0 ? (
          <EmptyState icon={<ImageIcon size={28} />} title="Belum ada peserta disetujui" description="Approve pendaftar di halaman Verifikasi untuk menghasilkan aset." />
        ) : (
          <div className="space-y-4">
            {approved.map((reg) => (
              <Card key={reg.id} className="!p-4">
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
                    <Button size="sm" variant="ghost" onClick={() => { markPosted(reg.id); toast('Ditandai sudah diposting.') }} disabled={reg.isPostedToIg}>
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
                  <Button size="sm" variant="ghost" onClick={() => { const v = engagementOf(reg); updateEngagement(reg.id, v.likes, v.comments); toast(`Interaksi ${reg.childFullName} disimpan.`) }}>Simpan</Button>
                  <span className="flex items-center gap-1 text-xs text-slate-500"><MessageCircle size={13} /> Total {totalEngagement(engagementOf(reg))}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {reg.photos.map((p, i) => (
                    <div key={p.id} className="group relative">
                      <img src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-24 w-20 rounded-[9px] border-[3px] border-[#7C1D3E] object-cover outline outline-2 outline-[#BD8A24]" />
                      <button title="Download frame ini" onClick={() => downloadOne(reg, p.rawPhotoUrl, i)} className="absolute inset-0 flex items-center justify-center rounded-lg bg-slate-900/60 text-white opacity-0 transition group-hover:opacity-100">
                        {busy === `${reg.id}-${i}` ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                      </button>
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
              {generated.map((design) => (
                <div key={design.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 p-3">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{design.title} <Badge tone="slate">{design.templateType}</Badge></span>
                  <Button size="sm" variant="ghost" onClick={() => downloadDesign(design)}><Download size={14} /> PNG</Button>
                  {design.psdKey && <Button size="sm" variant="ghost" onClick={() => downloadPsd(design)}><Download size={14} /> PSD</Button>}
                  <Button size="sm" variant="ghost" onClick={() => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}><Trash2 size={14} /></Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
