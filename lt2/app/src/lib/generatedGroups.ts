import type { GeneratedDesign, Registration, TemplateType } from '../types'
import { padNumber } from './utils'

/**
 * Pengelompokan Hasil Generate jadi "folder" per peserta
 * (laporan user 2026-12-11: 100 peserta Anti Zonk × 10 foto = 1000 baris
 * datar membuat pusing). Murni + teruji; komponen folder ada di
 * components/GeneratedResults.tsx.
 */

export interface GeneratedGroup {
  /** Kunci stabil folder (registrationId, atau `tanpa-peserta:<jenis>`). */
  key: string
  registrationId?: string
  /** Nama peserta (dari pendaftaran; bila pendaftaran hilang, dari judul hasil). */
  name: string
  participantNumber?: number
  /** Event pemilik hasil (dari desain) — untuk label Event Ke-N. */
  eventId?: number
  /** false bila peserta hasil ini bukan peserta event aktif yang
   *  sedang dibuka (hasil lama / pendaftaran sudah tidak ada). */
  isActiveEventParticipant: boolean
  designs: GeneratedDesign[]
  /** Berapa hasil yang PSD-nya sudah siap. */
  psdReady: number
  /** Berapa hasil yang PSD-nya gagal. */
  psdFailed: number
}

/** Urutan alami judul: "Foto 2" sebelum "Foto 10". */
const naturalCompare = (a: string, b: string): number =>
  a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })

/** Nama peserta dari judul hasil ("Edo · Foto 1" → "Edo"). */
const nameFromTitle = (title: string): string => {
  const cut = title.split('·')[0]?.trim()
  return cut || title
}

export const groupGeneratedDesigns = (
  designs: GeneratedDesign[],
  registrations: Pick<Registration, 'id' | 'childFullName' | 'participantNumber' | 'eventId'>[],
  activeEventId?: number,
  typeLabels?: Partial<Record<TemplateType, string>>,
): GeneratedGroup[] => {
  const regById = new Map(registrations.map((r) => [r.id, r]))
  const byKey = new Map<string, GeneratedGroup>()
  for (const design of designs) {
    const key = design.registrationId ?? `tanpa-peserta:${design.templateType}`
    let group = byKey.get(key)
    if (!group) {
      const reg = design.registrationId ? regById.get(design.registrationId) : undefined
      group = {
        key,
        registrationId: design.registrationId,
        name: reg?.childFullName
          ?? (design.registrationId ? nameFromTitle(design.title) : (typeLabels?.[design.templateType] ?? design.title)),
        participantNumber: reg?.participantNumber,
        eventId: design.eventId,
        isActiveEventParticipant: activeEventId === undefined
          ? true
          : design.eventId === activeEventId && (!design.registrationId || reg?.eventId === activeEventId),
        designs: [],
        psdReady: 0,
        psdFailed: 0,
      }
      byKey.set(key, group)
    }
    group.designs.push(design)
    if (design.psdStatus === 'ready') group.psdReady += 1
    if (design.psdStatus === 'failed') group.psdFailed += 1
  }
  const groups = [...byKey.values()]
  for (const group of groups) {
    group.designs.sort((a, b) => naturalCompare(a.title, b.title) || a.createdAt.localeCompare(b.createdAt))
  }
  // Folder peserta dulu menurut nomor peserta (tanpa nomor sesudahnya,
  // menurut nama); folder tanpa peserta (banner/grid) paling akhir.
  groups.sort((a, b) => {
    const aNoReg = a.registrationId ? 0 : 1
    const bNoReg = b.registrationId ? 0 : 1
    if (aNoReg !== bNoReg) return aNoReg - bNoReg
    const aNum = a.participantNumber ?? Number.POSITIVE_INFINITY
    const bNum = b.participantNumber ?? Number.POSITIVE_INFINITY
    if (aNum !== bNum) return aNum - bNum
    return naturalCompare(a.name, b.name)
  })
  return groups
}

/**
 * Saring folder menurut pencarian: nama peserta, nomor peserta
 * ("4", "004", "#004" semua menemukan #004), atau judul hasil.
 */
export const filterGeneratedGroups = (groups: GeneratedGroup[], query: string): GeneratedGroup[] => {
  const q = query.trim().toLowerCase()
  if (!q) return groups
  const qNumber = q.replace(/^#/, '')
  const isNumberQuery = /^\d+$/.test(qNumber)
  return groups.filter((group) => {
    if (group.name.toLowerCase().includes(q)) return true
    if (isNumberQuery && group.participantNumber !== undefined) {
      if (padNumber(group.participantNumber) === padNumber(Number(qNumber))) return true
      if (String(group.participantNumber) === String(Number(qNumber))) return true
    }
    return group.designs.some((d) => d.title.toLowerCase().includes(q)) || `event ke-${group.eventId ?? ''}`.includes(q)
  })
}

/**
 * Folder yang terbuka secara default: hanya bila hasil sedikit
 * (≤ 12 hasil) — daftar panjang (100 peserta) mulai tertutup semua
 * supaya halaman ringan dan tidak me-render 1000 thumbnail.
 */
export const defaultOpenGroupKeys = (groups: GeneratedGroup[]): Set<string> => {
  const total = groups.reduce((sum, g) => sum + g.designs.length, 0)
  if (total > 12) return new Set()
  return new Set(groups.map((g) => g.key))
}
