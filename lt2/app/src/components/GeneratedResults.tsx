import { useMemo, useState } from 'react'
import { Archive, ChevronDown, ChevronRight, Download, Folder, Loader2, Package, Pencil, Search, Trash2 } from 'lucide-react'
import { Badge, Button, useToast } from './ui'
import { GeneratedThumb } from './GeneratedThumb'
import { resolveArtwork } from '../lib/assetStore'
import { downloadZip } from '../lib/canvasEngine'
import { TEMPLATE_LABELS } from '../lib/assetGenerator'
import { designBadgeLabel } from '../assets/masterPsd'
import { padNumber } from '../lib/utils'
import { defaultOpenGroupKeys, filterGeneratedGroups, groupGeneratedDesigns, type GeneratedGroup } from '../lib/generatedGroups'
import type { GeneratedDesign, Registration } from '../types'
import { archiveGeneratedDesign, readLocalArchiveMarks, type LocalArchiveMark } from '../lib/telegramArchive'

interface GeneratedResultsProps {
  designs: GeneratedDesign[]
  registrations: Pick<Registration, 'id' | 'childFullName' | 'participantNumber' | 'eventId'>[]
  /** Event aktif yang sedang dibuka + daftar event untuk label Event Ke-N. */
  activeEventId?: number
  events?: { id: number; eventNumber: number }[]
  /** Teks kosong bila belum ada hasil sama sekali. */
  emptyText: string
  /** Sembunyikan tombol Edit per desain bila mengembalikan false. */
  canEdit?: (design: GeneratedDesign) => boolean
  onEdit: (design: GeneratedDesign) => void
  onDownloadPng: (design: GeneratedDesign) => void
  onDownloadPsd: (design: GeneratedDesign) => void
  onDelete: (design: GeneratedDesign) => void
}

const fileBase = (design: GeneratedDesign): string =>
  design.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'hasil'

/**
 * Daftar Hasil Generate sebagai folder per peserta (laporan user
 * 2026-12-11): 100 peserta Anti Zonk = 100 folder ringkas, bukan 1000
 * baris. Folder tertutup tidak me-render thumbnail sama sekali, jadi
 * halaman tetap ringan. Pencarian nama/nomor di atas; folder hasil
 * pencarian terbuka otomatis. ZIP PNG/PSD per peserta dari tombol di
 * kepala folder.
 */
export function GeneratedResults({ designs, registrations, emptyText, canEdit, onEdit, onDownloadPng, onDownloadPsd, onDelete, activeEventId, events }: GeneratedResultsProps) {
  const toast = useToast()
  const [query, setQuery] = useState('')
  // null = belum disentuh user → pakai default (terbuka hanya bila sedikit).
  const [openKeys, setOpenKeys] = useState<Set<string> | null>(null)
  const [zipping, setZipping] = useState<string | null>(null)
  const [archiveMarks, setArchiveMarks] = useState<Record<string, LocalArchiveMark>>(() => readLocalArchiveMarks())
  const [archiving, setArchiving] = useState<string | null>(null)

  const archiveDesign = async (design: GeneratedDesign, groupName: string) => {
    setArchiving(design.id)
    try {
      const res = await archiveGeneratedDesign(design, `${design.title} · ${groupName}`)
      setArchiveMarks(readLocalArchiveMarks())
      toast(res.message, res.status === 'SENT' ? 'success' : 'error')
    } finally {
      setArchiving(null)
    }
  }

  const groups = useMemo(
    () => groupGeneratedDesigns(designs, registrations, activeEventId, TEMPLATE_LABELS),
    [designs, registrations, activeEventId],
  )
  const visible = useMemo(() => filterGeneratedGroups(groups, query), [groups, query])
  const searching = query.trim().length > 0
  const effectiveOpen = openKeys ?? defaultOpenGroupKeys(groups)
  const isOpen = (group: GeneratedGroup) => searching || effectiveOpen.has(group.key)

  const toggle = (group: GeneratedGroup) => {
    setOpenKeys((prev) => {
      const next = new Set(prev ?? defaultOpenGroupKeys(groups))
      if (next.has(group.key)) next.delete(group.key)
      else next.add(group.key)
      return next
    })
  }

  const downloadGroupZip = async (group: GeneratedGroup, kind: 'png' | 'psd') => {
    const key = `${group.key}:${kind}`
    setZipping(key)
    try {
      const files: { name: string; dataUrl: string }[] = []
      const usedNames = new Set<string>()
      let missing = 0
      for (const design of group.designs) {
        const artworkKey = kind === 'png' ? design.pngKey : design.psdKey
        const url = artworkKey ? await resolveArtwork(artworkKey) : undefined
        if (!url) { missing += 1; continue }
        let name = `${fileBase(design)}.${kind}`
        let n = 2
        while (usedNames.has(name)) { name = `${fileBase(design)}-${n}.${kind}`; n += 1 }
        usedNames.add(name)
        files.push({ name, dataUrl: url })
      }
      if (!files.length) {
        toast(`Tidak ada file ${kind.toUpperCase()} ${group.name} yang tersimpan di browser ini.`, 'error')
        return
      }
      const zipBase = group.participantNumber !== undefined
        ? `${padNumber(group.participantNumber)}-${group.name.replace(/\s+/g, '-')}`
        : group.name.replace(/\s+/g, '-')
      await downloadZip(files, `${zipBase}-${kind}.zip`)
      toast(
        `${files.length} file ${kind.toUpperCase()} ${group.name} diunduh sebagai ZIP.${missing ? ` ${missing} tidak tersimpan di browser ini.` : ''}`,
        missing ? 'error' : 'success',
      )
    } catch {
      toast(`Gagal membuat ZIP ${kind.toUpperCase()} ${group.name}.`, 'error')
    } finally {
      setZipping(null)
    }
  }

  if (designs.length === 0) {
    return <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-sm leading-relaxed text-slate-500">{emptyText}</p>
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama atau nomor peserta…"
          aria-label="Cari hasil generate menurut nama atau nomor peserta"
          className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-brand-400"
        />
      </div>
      {visible.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-500">
          Tidak ada hasil untuk “{query.trim()}”. Coba nama atau nomor peserta lain.
        </p>
      ) : visible.map((group) => {
        const open = isOpen(group)
        const psdCount = group.designs.filter((d) => d.psdKey).length
        return (
          <div key={group.key} className="overflow-hidden rounded-xl border border-slate-200">
            <div className="bg-slate-50 px-3 py-2">
              <button
                type="button"
                onClick={() => toggle(group)}
                aria-expanded={open}
                className="flex min-h-11 w-full min-w-0 items-center gap-2 text-left"
              >
                {open ? <ChevronDown size={16} className="shrink-0 text-brand-600" /> : <ChevronRight size={16} className="shrink-0 text-brand-600" />}
                <Folder size={16} className="shrink-0 text-brand-500" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-800">
                    {group.participantNumber !== undefined ? `#${padNumber(group.participantNumber)} · ` : ''}{group.name}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    {group.designs.length} hasil · PSD siap {group.psdReady}/{group.designs.length}
                    {group.psdFailed > 0 ? ` · PSD gagal ${group.psdFailed}` : ''}
                    {group.eventId !== undefined ? ` · Event Ke-${events?.find((e) => e.id === group.eventId)?.eventNumber ?? group.eventId}` : ''}
                  </span>
                  {!group.isActiveEventParticipant && (
                    <span className="mt-1 inline-block"><Badge tone="amber">Bukan peserta event aktif — hasil lama, tidak dihapus</Badge></span>
                  )}
                </span>
              </button>
              {group.designs.length > 1 && (
                <span className="flex justify-end gap-1 pb-1">
                  <Button size="sm" variant="ghost" disabled={zipping !== null} onClick={() => void downloadGroupZip(group, 'png')}>
                    {zipping === `${group.key}:png` ? <Loader2 size={13} className="animate-spin" /> : <Package size={13} />} ZIP PNG
                  </Button>
                  {psdCount > 0 && (
                    <Button size="sm" variant="ghost" disabled={zipping !== null} onClick={() => void downloadGroupZip(group, 'psd')}>
                      {zipping === `${group.key}:psd` ? <Loader2 size={13} className="animate-spin" /> : <Package size={13} />} ZIP PSD
                    </Button>
                  )}
                </span>
              )}
            </div>
            {open && (
              <div className="space-y-2 p-2">
                {group.designs.map((design) => {
                  const designSuffix = designBadgeLabel(design.templateType, design.designId, design.designLabel)
                  return (
                    <div key={design.id} className="flex flex-col gap-2 rounded-xl border border-slate-100 p-3 sm:flex-row sm:flex-wrap sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                      <GeneratedThumb pngKey={design.pngKey} alt={`Hasil generate — ${design.title}`} />
                      <span className="min-w-0 flex-1 text-sm font-medium text-slate-800">
                        {design.title} <Badge tone="slate">{TEMPLATE_LABELS[design.templateType]}{designSuffix ? ` — ${designSuffix}` : ''}</Badge>
                      </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 pt-2 sm:border-t-0 sm:pt-0">
                      <Badge tone={design.psdStatus === 'ready' ? 'green' : design.psdStatus === 'failed' ? 'red' : 'amber'}>
                        PSD: {design.psdStatus === 'ready' ? 'siap' : design.psdStatus === 'failed' ? 'gagal' : 'menunggu'}
                      </Badge>
                      {archiveMarks[design.id] && (
                        <Badge tone={archiveMarks[design.id].status === 'SENT' ? 'green' : archiveMarks[design.id].status === 'FAILED' ? 'red' : 'slate'}>
                          Arsip Telegram: {archiveMarks[design.id].status === 'SENT' ? 'terkirim' : archiveMarks[design.id].status === 'FAILED' ? 'gagal' : 'dilewati'}
                        </Badge>
                      )}
                      <Button size="sm" variant="ghost" disabled={archiving === design.id} onClick={() => void archiveDesign(design, group.name)}>
                        {archiving === design.id ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
                        {archiveMarks[design.id]?.status === 'FAILED' ? 'Kirim ulang arsip' : 'Arsipkan'}
                      </Button>
                      {design.generatedBy && <span className="text-[11px] text-slate-400">{design.generatedBy}</span>}
                      {(!canEdit || canEdit(design)) && (
                        <Button size="sm" variant="ghost" onClick={() => onEdit(design)}><Pencil size={14} /> Edit</Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => onDownloadPng(design)}><Download size={14} /> PNG</Button>
                      {design.psdKey && <Button size="sm" variant="ghost" onClick={() => onDownloadPsd(design)}><Download size={14} /> PSD</Button>}
                      <Button size="sm" variant="ghost" aria-label={`Hapus ${design.title}`} onClick={() => onDelete(design)}><Trash2 size={14} /></Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
