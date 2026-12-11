import { renderTemplate, withDpi } from './canvasEngine'
import { downloadDataUrl, padNumber } from './utils'
import { effectiveTemplate } from './assetGenerator'
import { designEngine, designForTemplate } from '../assets/masterPsd'
import { renderAwardPng } from './protoEngine/render'
import { formatTanggalSertifikat } from './protoEngine/generateAward'
import type { AppState, Registration } from '../types'

export const downloadCertificate = async (
  state: AppState,
  registration: Registration,
  title: string,
  photoUrl?: string,
): Promise<boolean> => {
  const event = state.events.find((e) => e.id === registration.eventId)
  // Baris tersimpan bila ada; bila belum, baris sintetis master bawaan
  // (Route A) — sertifikat publik tidak lagi gagal hanya karena Owner
  // belum membuka Template Designer.
  const template = effectiveTemplate(event, 'E_CERTIFICATE')
  if (!event || !template) return false
  const data = {
    predikat_juara: title,
    nama_anak: registration.childFullName,
    kategori: registration.category,
    nomor_peserta: `#${padNumber(registration.participantNumber ?? 0)}`,
    tema_event: event.theme,
  }
  // Fase 3: desain bawaan → mesin prototipe; desain upload → jalur lama.
  const activeDesign = designForTemplate(template)
  const url = activeDesign && designEngine(activeDesign) === 'proto'
    ? withDpi(await renderAwardPng('E_CERTIFICATE', {
      photoDataUrl: photoUrl,
      name: data.nama_anak,
      predicate: data.predikat_juara,
      nomor: data.nomor_peserta,
      kategori: data.kategori,
      tema: data.tema_event,
      tanggal: formatTanggalSertifikat(event.announcementDate),
      eventLabel: `Event Ke-${event.eventNumber}`,
      layerFonts: template.layoutConfig?.layerFonts,
    }), 300)
    : await renderTemplate({ template, photoUrl, data, dpi: 300 })
  const filename = `e-sertifikat-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${registration.childFullName.toLowerCase().replace(/\s+/g, '-')}.png`
  downloadDataUrl(url, filename)
  return true
}
