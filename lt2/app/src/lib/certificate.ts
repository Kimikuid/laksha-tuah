import { renderTemplate } from './canvasEngine'
import { downloadDataUrl, padNumber } from './utils'
import type { AppState, Registration } from '../types'

export const downloadCertificate = async (
  state: AppState,
  registration: Registration,
  title: string,
  photoUrl?: string,
): Promise<boolean> => {
  const event = state.events.find((e) => e.id === registration.eventId)
  const template = event?.templates.find((t) => t.templateType === 'E_CERTIFICATE')
  if (!event || !template) return false
  const url = await renderTemplate({
    template,
    photoUrl,
    data: {
      predikat_juara: title,
      nama_anak: registration.childFullName,
      kategori: registration.category,
      nomor_peserta: `#${padNumber(registration.participantNumber ?? 0)}`,
      tema_event: event.theme,
    },
    dpi: 300,
  })
  const filename = `e-sertifikat-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${registration.childFullName.toLowerCase().replace(/\s+/g, '-')}.png`
  downloadDataUrl(url, filename)
  return true
}
