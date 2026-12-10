/**
 * Font mesin prototipe di atas registry aplikasi (tanpa Google Fonts).
 *
 * Prototipe memakai 5 family via Google Fonts CDN (Playfair Display,
 * Plus Jakarta Sans, Poppins, Caveat, Bebas Neue). Mesin baru HARUS memakai
 * set font aplikasi (BUILTIN_FONT_FILES + font upload Owner via
 * loadFontRegistry): Playfair Display, Montserrat, Poppins sudah bawaan;
 * Plus Jakarta Sans / Caveat / Bebas Neue TIDAK ada di bundle — desain
 * frame Fase 1 tidak membutuhkannya (judul/nama Playfair Display, sub
 * Montserrat, pita Playfair Display). Bila desain nanti butuh ketiganya:
 * Owner upload font (jalur Kelola Font) atau tambahkan sebagai builtin.
 */
import {
  BUILTIN_FONT_FILES, ensureFontLoaded, ensureRegistryFonts, resolveRegistryFamily,
  type FontEntry,
} from '../fonts'

export interface PsdFontRef {
  name: string
  type: 1
  fauxItalic: boolean
}

/** Family yang dipakai desain frame (dipastikan termuat sebelum render) —
 * termasuk Great Vibes (tema script) + Baloo 2 (biaya) dari layout Pink (§B7). */
export const PROTO_DESIGN_FAMILIES = ['Playfair Display', 'Montserrat', 'Poppins', 'Great Vibes', 'Baloo 2'] as const

/**
 * Pemetaan family+weight+italic objek Fabric → nama PostScript PSD.
 * Port psdFont() prototipe, tapi family diselesaikan lewat registry
 * aplikasi (bukan 5 family hardcode prototipe) dan akhiran bobot dipilih
 * dari file yang benar-benar ada di registry (mis. Baloo 2 → ExtraBold,
 * Montserrat 600 → SemiBold).
 */
export const psdFontFor = (
  o: { fontFamily?: string; fontWeight?: number | string; fontStyle?: string },
  entries: FontEntry[] = BUILTIN_FONT_FILES,
): PsdFontRef => {
  const raw = (o.fontFamily || '').split(',')[0].replace(/["']/g, '').trim()
  const family = resolveRegistryFamily(raw, entries) ?? raw
  const base = family.replace(/\s+/g, '')
  const weight = typeof o.fontWeight === 'number' ? o.fontWeight : o.fontWeight === 'bold' ? 700 : 400
  const bold = weight >= 700 || o.fontWeight === 'bold'
  const semi = weight === 600
  const italic = o.fontStyle === 'italic'
  if (base === 'BebasNeue') return { name: 'BebasNeue-Regular', type: 1, fauxItalic: italic }
  // Akhiran bobot: pilih dari file registry yang ada untuk family ini.
  const files = entries.filter((e) => e.family === family).map((e) => e.file)
  const hasSuffix = (suffix: string) => files.some((f) => f.includes(`-${suffix}.`))
  const candidates =
    weight >= 900 ? ['Black', 'ExtraBold', 'Bold']
    : weight >= 800 ? ['ExtraBold', 'Bold']
    : bold ? ['Bold']
    : semi ? ['SemiBold', 'Bold']
    : weight >= 500 ? ['Medium', 'Regular']
    : ['Regular']
  let suffix = candidates.find((c) => hasSuffix(c))
  if (!suffix) suffix = bold ? 'Bold' : semi ? 'SemiBold' : 'Regular'
  if (italic) suffix = suffix === 'Regular' ? 'Italic' : `${suffix}Italic`
  return { name: `${base}-${suffix}`, type: 1, fauxItalic: false }
}

/**
 * Pastikan font registry termuat + family desain frame siap dipakai.
 * Sama seperti ensureRegistryFonts, ditambah penegasan family desain.
 */
export const ensureProtoFonts = async (families: readonly string[] = PROTO_DESIGN_FAMILIES): Promise<void> => {
  await ensureRegistryFonts()
  await Promise.allSettled(families.map((f) => ensureFontLoaded(f)))
}

/** Family editor (stack CSS) untuk satu family registry. */
export const fontStackForFamily = (family: string): string => {
  const name = family.toLowerCase()
  if (/script|vibes|dancing|cursive/.test(name)) return `'${family}', cursive`
  if (/cinzel|garamond|playfair|serif/.test(name)) return `'${family}', Georgia, serif`
  return `'${family}', sans-serif`
}

/**
 * PostScript → keluarga font editor (port psdFontFamily prototipe).
 * Dipakai impor PSD: family dipetakan ke registry aplikasi, bukan 5
 * family prototipe; yang tidak dikenal disubstitusi + dilaporkan.
 */
export const psdFontFamily = (
  psName: string | undefined,
  entries: FontEntry[] = BUILTIN_FONT_FILES,
): { family: string; weight: number; style: 'normal' | 'italic'; substituted: boolean } => {
  const m = String(psName || '').replace(/["']/g, '').trim()
  const base = m.split('-')[0].replace(/\s+/g, '')
  const italic = /italic|oblique/i.test(m)
  const weight = /black|heavy/i.test(m) ? 900
    : /extrabold|ultrabold/i.test(m) ? 800
    : /semibold|demibold/i.test(m) ? 600
    : /bold/i.test(m) ? 800
    : /medium/i.test(m) ? 500
    : /light/i.test(m) ? 300 : 400
  const known: Record<string, string> = {
    PlayfairDisplay: '"Playfair Display", serif',
    Montserrat: 'Montserrat, sans-serif',
    Poppins: 'Poppins, sans-serif',
    Cinzel: 'Cinzel, serif',
    EBGaramond: '"EB Garamond", serif',
    DancingScript: '"Dancing Script", cursive',
    GreatVibes: '"Great Vibes", cursive',
    Baloo2: '"Baloo 2", sans-serif',
  }
  let family = known[base]
  let substituted = !family
  if (!family) {
    // Coba selesaikan lewat registry (font upload-an Owner).
    const resolved = resolveRegistryFamily(base, entries)
    if (resolved) {
      family = fontStackForFamily(resolved)
      substituted = false
    } else if (/playfair|cinzel|garamond|georgia|times|serif/i.test(m)) {
      family = '"Playfair Display", serif'
    } else if (/caveat|script|hand|vibes|dancing/i.test(m)) {
      family = '"Dancing Script", cursive'
    } else {
      // Pengganti umum prototipe (Plus Jakarta Sans) → Montserrat.
      family = 'Montserrat, sans-serif'
    }
  }
  return { family, weight, style: italic ? 'italic' : 'normal', substituted }
}
