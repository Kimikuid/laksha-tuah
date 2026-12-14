/**
 * Kelola Font — halaman Owner (rute /owner/font).
 *
 * Owner mengunggah font sendiri (TTF/OTF/WOFF/WOFF2, maks 2 MB) → server
 * (GAS action uploadFont) menyimpannya ke repo GitHub
 * `public/fonts/` → Pages deploy (~2 menit) → font tersedia di SEMUA
 * perangkat dan bisa dipilih per text layer di Template Designer.
 *
 * Segera-pakai: setelah upload berhasil, font langsung dimuat dari byte
 * yang di-upload (FontFace dari blob) di perangkat ini; perangkat lain
 * menunggu deploy selesai — statusnya "Menunggu deploy (~2 menit)"
 * sampai URL Pages-nya mengembalikan 200.
 *
 * Hanya font gratis/milik sendiri — repo GitHub-nya publik. Font variabel
 * diterima (ditandai "Variabel"); browser memakai rentang bobotnya.
 * Hapus font DITOLAK bila ada template yang masih memakai family itu.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Type, Upload, Trash2, RefreshCw, CheckCircle2, Clock3, Info } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, SectionTitle, Select, useToast } from '../../components/ui'
import { gasDeleteFont, gasUploadFont, isGasEnabled } from '../../lib/gas'
import {
  BUILTIN_FONT_FILES,
  detectVariableFont,
  fontFamilyError,
  fontUsageByFamily,
  formatFontBytes,
  loadFontRegistry,
  refreshFontStatuses,
  registerLocalFont,
  suggestFamilyName,
  validateFontFile,
  type FontEntry,
  type FontFormat,
} from '../../lib/fonts'

const WEIGHTS = ['400', '500', '600', '700', '800', '900'] as const

const bytesToBase64 = (bytes: Uint8Array): string => {
  let s = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return btoa(s)
}

export const Font = () => {
  const { state } = useStore()
  const toast = useToast()
  const [fonts, setFonts] = useState<FontEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [family, setFamily] = useState('')
  const [weight, setWeight] = useState<string>('400')
  const [formError, setFormError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [toDelete, setToDelete] = useState<FontEntry | null>(null)
  const [deleting, setDeleting] = useState(false)

  const usage = useMemo(
    () => fontUsageByFamily(state.events.flatMap((e) => e.templates), Object.fromEntries(state.events.flatMap((e) => e.templates).map((t) => [t.templateType, t.templateType]))),
    [state.events],
  )

  const load = async () => {
    setLoading(true)
    try {
      setFonts(await loadFontRegistry())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onPickFile = (picked: File | null) => {
    setFile(picked)
    setFormError('')
    if (!picked) return
    setFamily((prev) => prev || suggestFamilyName(picked.name))
    const err = validateFontFile(picked.name, picked.size)
    if (err) setFormError(err)
  }

  const onUpload = async () => {
    if (!file) { setFormError('Pilih file font dulu.'); return }
    const fileErr = validateFontFile(file.name, file.size)
    if (fileErr) { setFormError(fileErr); return }
    const famErr = fontFamilyError(family)
    if (famErr) { setFormError(famErr); return }
    setFormError('')
    setUploading(true)
    try {
      const arrayBuf = await file.arrayBuffer()
      const buf = new Uint8Array(arrayBuf)
      const format = (file.name.split('.').pop() ?? '').toLowerCase() as FontFormat
      const variable = detectVariableFont(buf, format)
      const res = await gasUploadFont(file.name, family.trim(), weight, bytesToBase64(buf))
      // Segera-pakai: muat dari byte yang di-upload di perangkat ini.
      await registerLocalFont({ ...res.font, variable }, arrayBuf)
      toast('Font berhasil diunggah. Di perangkat ini langsung bisa dipakai; perangkat lain menunggu deploy selesai (~2 menit).')
      setFile(null)
      setFamily('')
      setWeight('400')
      // Arsip font ke Telegram (latar belakang; gagal tidak menggagalkan upload).
      void import('../../lib/telegramArchive').then(async (m) => {
        const arc = await m.archiveTelegramFile({
          kind: 'MASTER', fileName: file.name,
          subject: `Font ${family.trim()} ${weight} · ${new Date().toISOString().slice(0, 10)}`,
          mimeType: file.type || 'application/octet-stream',
          base64: await m.blobToBase64(file),
        })
        if (arc.status !== 'SENT') toast(arc.message, 'error')
      }).catch(() => undefined)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal mengunggah font.')
    } finally {
      setUploading(false)
    }
  }

  const onCheckStatus = async () => {
    setChecking(true)
    try {
      setFonts(await refreshFontStatuses())
      toast('Status font diperiksa ulang.')
    } finally {
      setChecking(false)
    }
  }

  const onDelete = async () => {
    if (!toDelete) return
    setDeleting(true)
    try {
      const res = await gasDeleteFont(toDelete.family)
      toast(res.message || `Font '${toDelete.family}' dihapus.`)
      setToDelete(null)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus font.')
    } finally {
      setDeleting(false)
    }
  }

  const deleteBlocked = (font: FontEntry): string[] => usage[font.family] ?? []

  return (
    <div className="space-y-4">
      <SectionTitle
        title="Kelola Font"
        subtitle="Unggah font sendiri untuk dipakai di template. Font tersimpan permanen di GitHub dan tersedia di semua perangkat setelah deploy."
        action={<Button variant="ghost" size="sm" onClick={onCheckStatus} disabled={checking || loading}><RefreshCw size={16} /> Periksa status</Button>}
      />
      <p className="text-xs font-medium text-slate-500">
        Font yang sudah terunggah dipilih per layer/unit teks di{' '}
        <Link to="/owner/template" className="font-bold text-brand-700 underline">Template Designer</Link>.
      </p>

      {!isGasEnabled() && (
        <Card className="border-amber-200 bg-amber-50 text-sm text-amber-800">
          <p className="flex gap-2"><Info size={16} className="mt-0.5 shrink-0" /> Mode lokal — penyimpanan font butuh backend Google Apps Script. Daftar di bawah hanya menampilkan font bawaan.</p>
        </Card>
      )}

      <Card>
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-800"><Upload size={16} /> Unggah font baru</h3>
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          Format TTF / OTF / WOFF / WOFF2, maks 2 MB per file. Hanya font gratis atau milik sendiri — repositori GitHub-nya publik.
          Setelah upload, font langsung bisa dipakai di perangkat ini; perangkat lain menunggu deploy Pages selesai (~2 menit).
        </p>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_120px]">
          <Input
            label="File font"
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
            hint={file ? `${file.name} · ${formatFontBytes(file.size)}` : 'Pilih file font dari perangkat.'}
          />
          <Input
            label="Nama family"
            value={family}
            onChange={(e) => setFamily(e.target.value)}
            placeholder={file ? suggestFamilyName(file.name) : 'Contoh: Poppins'}
            hint="Huruf, angka, spasi, dan tanda hubung saja."
          />
          <Select label="Bobot" value={weight} onChange={(e) => setWeight(e.target.value)}>
            {WEIGHTS.map((w) => <option key={w} value={w}>{w}</option>)}
          </Select>
        </div>
        {formError && <p className="mt-2 text-xs text-red-600">{formError}</p>}
        <div className="mt-3">
          <Button onClick={onUpload} disabled={uploading || !file || !isGasEnabled()}>
            <Upload size={16} /> {uploading ? 'Mengunggah…' : 'Unggah font'}
          </Button>
        </div>
      </Card>

      <Card>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800"><Type size={16} /> Daftar font ({fonts.length})</h3>
        {loading ? (
          <p className="text-sm text-slate-500">Memuat daftar font…</p>
        ) : fonts.length === 0 ? (
          <EmptyState title="Belum ada font" description="Font bawaan tidak termuat. Periksa koneksi lalu tekan Periksa status." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {fonts.map((font) => {
              const blocked = deleteBlocked(font)
              const isBuiltin = font.source === 'builtin'
              return (
                <li key={font.family} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="truncate text-sm font-semibold text-slate-800" style={{ fontFamily: `'${font.family}', sans-serif` }}>
                      {font.family}
                      {font.variable && <Badge tone="purple">Variabel</Badge>}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {font.file} · {font.format.toUpperCase()} · bobot {font.weight} · {formatFontBytes(font.sizeBytes ?? 0)}
                      {font.uploadedAt ? ` · diunggah ${new Date(font.uploadedAt).toLocaleDateString('id-ID')}` : ''}
                      {blocked.length > 0 && ` · dipakai ${blocked.length} template`}
                    </p>
                  </div>
                  {isBuiltin ? (
                    <Badge>Bawaan</Badge>
                  ) : (
                    <>
                      {font.status === 'active' ? (
                        <Badge tone="green"><CheckCircle2 size={12} /> Aktif</Badge>
                      ) : (
                        <Badge tone="amber"><Clock3 size={12} /> Menunggu deploy</Badge>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (blocked.length > 0) {
                            toast(`Font '${font.family}' masih dipakai ${blocked.length} template (${blocked.join(', ')}). Ubah dulu font template itu di Template Designer.`)
                            return
                          }
                          setToDelete(font)
                        }}
                      >
                        <Trash2 size={15} /> Hapus
                      </Button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <p className="mt-3 text-xs leading-relaxed text-slate-400">
          Font bawaan ({BUILTIN_FONT_FILES.length} family) tidak bisa dihapus. Font yang masih dipakai template tidak bisa dihapus — ubah dulu
          font layer template itu di Template Designer. Status "Menunggu deploy" berarti file sudah tersimpan di GitHub tapi Pages belum selesai
          deploy; tekan "Periksa status" untuk memeriksa ulang.
        </p>
      </Card>

      <ConfirmDialog
        open={!!toDelete}
        title={toDelete ? `Hapus font '${toDelete.family}'?` : 'Hapus font?'}
        message={toDelete ? `File ${toDelete.file} akan dihapus dari GitHub dan dari daftar font. Font ini tidak dipakai template mana pun.` : ''}
        confirmLabel={deleting ? 'Menghapus…' : 'Ya, hapus font'}
        danger
        onConfirm={onDelete}
        onClose={() => setToDelete(null)}
      />
    </div>
  )
}
