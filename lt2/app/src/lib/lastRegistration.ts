/**
 * Penanda lokal pendaftaran terakhir yang baru dikirim dari perangkat
 * ini. Sesudah submit sukses, Cek Status langsung membuka pendaftaran
 * itu (lookup nomor WA yang baru dipakai — data yang sama seperti
 * pencarian biasa) tanpa peserta mengetik ulang nomornya. Refresh
 * tetap membuka karena penanda tersimpan; peserta tetap bisa mencari
 * pendaftaran lain. Aksi sensitif (upgrade/tambah foto) tetap meminta
 * WA + tanggal lahir seperti sebelumnya — penanda ini tidak memberi
 * hak apa pun, hanya kata kunci pencarian yang sudah diketahui pemilik
 * perangkat.
 */
export interface LastRegistrationMarker {
  whatsapp: string
  eventId: number
  at: string
}

const KEY = 'laksha-last-registration'

export const saveLastRegistration = (marker: LastRegistrationMarker): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(marker))
  } catch {
    /* penyimpanan lokal tidak tersedia — abaikan */
  }
}

export const readLastRegistration = (): LastRegistrationMarker | null => {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LastRegistrationMarker>
    if (!parsed.whatsapp || typeof parsed.whatsapp !== 'string') return null
    return {
      whatsapp: parsed.whatsapp,
      eventId: Number(parsed.eventId) || 0,
      at: typeof parsed.at === 'string' ? parsed.at : '',
    }
  } catch {
    return null
  }
}

export const clearLastRegistration = (): void => {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* abaikan */
  }
}
