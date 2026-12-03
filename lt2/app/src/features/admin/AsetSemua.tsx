import { useMemo, useState } from 'react'
import { Download, Loader2, Package, Sparkles, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Input, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { resolveArtwork } from '../../lib/assetStore'
import { buildRows, downloadAllZip, downloadTypeZip, generateType, TEMPLATE_LABELS } from '../../lib/assetGenerator'
import { getEvent } from '../../lib/utils'
import type { GeneratedDesign, TemplateType } from '../../types'

const TYPES = Object.keys(TEMPLATE_LABELS) as TemplateType[]

export function AsetSemua() {
  const { state, saveGeneratedDesign, removeGeneratedDesign } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [busy, setBusy] = useState('')
  const [done, setDone] = useState(0)
  const [total, setTotal] = useState(0)
  const [label, setLabel] = useState('')
  const [zips, setZips] = useState<Partial<Record<TemplateType, { name: string; dataUrl: string }[]>>>({})
  const [summary, setSummary] = useState('')
  const [filterType, setFilterType] = useState('ALL')
  const [filterQuery, setFilterQuery] = useState('')
  const event = getEvent(state.events, eventId)
  const designs = (state.generatedDesigns ?? []).filter((d) =>
    d.eventId === eventId
    && (filterType === 'ALL' || d.templateType === filterType)
    && (!filterQuery || d.title.toLowerCase().includes(filterQuery.toLowerCase())),
  )

  const types = useMemo(() => TYPES.map((type) => {
    const template = event?.templates.find((t) => t.templateType === type)
    return { type, template, rows: template ? buildRows(state, eventId, type).length : 0 }
  }), [event, state, eventId])

  const runType = async (type: TemplateType) => {
    const template = event?.templates.find((t) => t.templateType === type)
    if (!template?.photopea?.assetKey) { toast(`${TEMPLATE_LABELS[type]}: master PSD belum di-upload.`, 'error'); return }
    const rows = buildRows(state, eventId, type)
    if (!rows.length) { toast(`${TEMPLATE_LABELS[type]}: tidak ada data yang digenerate.`, 'info'); return }
    setBusy(type); setDone(0); setTotal(rows.length); setLabel(TEMPLATE_LABELS[type]); setSummary('')
    try {
      const { files, failed, psdPending } = await generateType(template, rows, saveGeneratedDesign, (d, t, title) => {
        setDone(d); setTotal(t); setLabel(`${TEMPLATE_LABELS[type]} · ${title}`)
      })
      setZips((prev) => ({ ...prev, [type]: files }))
      setSummary(`${TEMPLATE_LABELS[type]}: ${files.length}/${rows.length} berhasil${failed.length ? ` · gagal: ${failed.join(', ')}` : ''}${psdPending ? ' · PSD editable menyusul di latar belakang.' : ''}`)
      toast(`${files.length} aset ${TEMPLATE_LABELS[type]} siap.`, failed.length ? 'error' : 'success')
    } catch (error) {
      setSummary(error instanceof Error ? error.message : 'Gagal generate.')
      toast('Gagal generate.', 'error')
    } finally { setBusy(''); setLabel('') }
  }

  const runAll = async () => {
    setSummary('')
    const configured = types.filter((t) => t.template?.photopea?.assetKey && t.rows > 0)
    if (!configured.length) { toast('Belum ada master PSD + data yang siap.', 'error'); return }
    const notes: string[] = []
    for (const item of configured) {
      const template = item.template!
      const rows = buildRows(state, eventId, item.type)
      setBusy(item.type); setDone(0); setTotal(rows.length); setLabel(TEMPLATE_LABELS[item.type])
      try {
        const { files, failed } = await generateType(template, rows, saveGeneratedDesign, (d, t, title) => {
          setDone(d); setTotal(t); setLabel(`${TEMPLATE_LABELS[item.type]} · ${title}`)
        })
        setZips((prev) => ({ ...prev, [item.type]: files }))
        notes.push(`${TEMPLATE_LABELS[item.type]}: ${files.length}/${rows.length}${failed.length ? ` (gagal ${failed.length})` : ''}`)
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

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Generate Semua Aset" subtitle="Owner upload master PSD per jenis; admin tinggal generate & download per ZIP" action={
          <div className="flex flex-wrap gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button size="sm" onClick={runAll} disabled={!!busy}><Sparkles size={14} /> Generate Semua</Button>
            <Button size="sm" variant="ghost" onClick={() => downloadAllZip(TYPES.filter((type) => zips[type]?.length).map((type) => ({ type, files: zips[type]! })))} disabled={!Object.values(zips).some((files) => files?.length)}>
              <Package size={14} /> Unduh Semua (ZIP)
            </Button>
          </div>
        } />
        {busy && (
          <div className="mt-4 rounded-xl bg-brand-50 p-3">
            <p className="text-xs font-semibold text-brand-800">{label} — {done}/{total}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-brand-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
          </div>
        )}
        <p className="mt-3 text-xs leading-relaxed text-slate-500">PNG dirender lokal dari master PSD dan langsung jadi ZIP; PSD editable disimpan menyusul di Hasil Generate.</p>
        {summary && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{summary}</p>}

        <div className="mt-5 grid gap-2 md:grid-cols-2">
          {types.map((item) => (
            <div key={item.type} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-800">{TEMPLATE_LABELS[item.type]}</p>
                <p className="text-[11px] text-slate-400">{item.rows} aset · {item.template?.photopea?.assetKey ? 'master siap' : 'master belum di-upload'}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => runType(item.type)} disabled={!!busy || !item.template?.photopea?.assetKey || !item.rows}><Loader2 size={13} className={busy === item.type ? 'animate-spin' : 'hidden'} /> Generate</Button>
              {zips[item.type]?.length ? <Button size="sm" onClick={() => downloadTypeZip(item.type, zips[item.type]!)}><Package size={13} /> ZIP</Button> : null}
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
            {designs.map((design) => (
              <div key={design.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 p-3">
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{design.title} <Badge tone="slate">{TEMPLATE_LABELS[design.templateType]}</Badge></span>
                <Button size="sm" variant="ghost" onClick={() => download(design, 'pngKey')}><Download size={13} /> PNG</Button>
                {design.psdKey && <Button size="sm" variant="ghost" onClick={() => download(design, 'psdKey')}><Download size={13} /> PSD</Button>}
                <Button size="sm" variant="ghost" onClick={() => { removeGeneratedDesign(design.id); toast('Hasil dihapus.') }}><Trash2 size={13} /></Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
