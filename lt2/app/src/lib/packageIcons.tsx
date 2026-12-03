import { Baby, Camera, Crown, Gem, Gift, Heart, Medal, Rocket, Sparkles, Star, Ticket, Trophy, type LucideIcon } from 'lucide-react';
import type { EventPackage } from '../types';

/**
 * Katalog ikon paket pendaftaran yang bisa dipilih Owner di Manajer Paket.
 * Kunci disimpan di kolom icon paket; ikon yang sama tampil di Beranda,
 * wizard Daftar, popup Detail Paket, dan Manajer Paket itu sendiri.
 */
export const PACKAGE_ICON_OPTIONS: { key: string; label: string; Icon: LucideIcon }[] = [
  { key: 'camera', label: 'Kamera', Icon: Camera },
  { key: 'sparkles', label: 'Kilau', Icon: Sparkles },
  { key: 'crown', label: 'Mahkota', Icon: Crown },
  { key: 'trophy', label: 'Piala', Icon: Trophy },
  { key: 'medal', label: 'Medali', Icon: Medal },
  { key: 'gift', label: 'Hadiah', Icon: Gift },
  { key: 'star', label: 'Bintang', Icon: Star },
  { key: 'heart', label: 'Hati', Icon: Heart },
  { key: 'gem', label: 'Permata', Icon: Gem },
  { key: 'ticket', label: 'Tiket', Icon: Ticket },
  { key: 'baby', label: 'Bayi', Icon: Baby },
  { key: 'rocket', label: 'Roket', Icon: Rocket },
]

const byKey = new Map(PACKAGE_ICON_OPTIONS.map((o) => [o.key, o.Icon]))

/** Teks piala efektif paket (teks bebas Owner, selain itu dari trophyType). */
function trophyTextOf(p: EventPackage): string {
  if (p.trophyText?.trim()) return p.trophyText.trim()
  return p.trophyType ? `Piala ${p.trophyType.replace('_LEGS', ' Kaki').replace('1_LEG', '1 Kaki')}` : ''
}

/**
 * Ikon efektif satu paket: pilihan Owner bila diatur, selain itu ikon
 * otomatis yang selama ini berlaku (lencana "Paling dipilih" → kilau,
 * piala 2 kaki → mahkota, paket berpiala → hadiah, lainnya kamera).
 */
export function packageIconFor(p: EventPackage): LucideIcon {
  if (p.icon && byKey.has(p.icon)) return byKey.get(p.icon) as LucideIcon
  if (p.isFeatured) return Sparkles
  if (/2 kaki/i.test(trophyTextOf(p))) return Crown
  if (p.includesTrophy) return Gift
  return Camera
}
