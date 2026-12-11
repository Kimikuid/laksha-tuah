/**
 * Halaman publik Kebijakan Privasi + Syarat & Ketentuan (2026-12-12).
 * Isi statis dari lib/legalContent.ts. URL halaman ini dipakai untuk
 * Google Auth Platform → Branding (homepage + privacy policy URL)
 * supaya login Google staf bisa dipublikasikan.
 */
import { Link } from 'react-router-dom'
import { FileText, MessageCircle, ShieldCheck } from 'lucide-react'
import { Badge, Card } from '../../components/ui'
import {
  LEGAL_CONTACT_WA,
  LEGAL_CONTACT_WA_LINK,
  LEGAL_INSTAGRAM,
  LEGAL_UPDATED_AT,
  PRIVACY_SECTIONS,
  TERMS_SECTIONS,
  type LegalSection,
} from '../../lib/legalContent'
import { OfflineBanner } from './OfflineBanner'

function LegalPage({ kind, sections }: { kind: 'privasi' | 'syarat'; sections: LegalSection[] }) {
  const isPrivasi = kind === 'privasi'
  return (
    <div className="mx-auto max-w-3xl space-y-2.5 pb-4">
      <OfflineBanner />
      <div className="rounded-2xl border border-[var(--line)] bg-white px-3.5 py-3 sm:px-6 sm:py-4">
        <Badge tone="amber">
          {isPrivasi ? <ShieldCheck size={12} /> : <FileText size={12} />}{' '}
          {isPrivasi ? 'Privasi Peserta' : 'Aturan Lomba'}
        </Badge>
        <h1 className="mt-1.5 font-display text-lg font-bold text-slate-900 sm:mt-2 sm:text-2xl">
          {isPrivasi ? 'Kebijakan Privasi' : 'Syarat & Ketentuan'}
        </h1>
        <p className="mt-0.5 text-[11px] leading-snug text-slate-500 sm:mt-1 sm:text-[13px]">
          Laksha Tuah Photo Contest · Terakhir diperbarui {LEGAL_UPDATED_AT}
        </p>
      </div>

      <Card className="space-y-4 p-3.5 sm:p-6">
        {sections.map((section) => (
          <section key={section.heading}>
            <h2 className="font-display text-[15px] font-bold text-brand-800 sm:text-base">{section.heading}</h2>
            {section.paragraphs.map((p, i) => (
              <p key={i} className="mt-1.5 text-[13px] leading-relaxed text-slate-600 sm:text-sm">{p}</p>
            ))}
            {section.bullets && (
              <ul className="mt-1.5 space-y-1.5">
                {section.bullets.map((b, i) => (
                  <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-slate-600 sm:text-sm">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-gold-500" aria-hidden="true" />
                    <span className="min-w-0 flex-1">{b}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </Card>

      <Card className="p-3.5 sm:p-5">
        <p className="text-[13px] leading-relaxed text-slate-600 sm:text-sm">
          {isPrivasi ? (
            <>Baca juga <Link to="/public/syarat" className="font-semibold text-brand-700 underline">Syarat &amp; Ketentuan</Link> lomba.</>
          ) : (
            <>Baca juga <Link to="/public/privasi" className="font-semibold text-brand-700 underline">Kebijakan Privasi</Link> kami.</>
          )}
        </p>
        <a
          href={LEGAL_CONTACT_WA_LINK}
          target="_blank"
          rel="noreferrer"
          className="app-press mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-[13px] font-bold text-white shadow-sm transition hover:bg-brand-800"
        >
          <MessageCircle size={15} /> Tanya panitia via WhatsApp {LEGAL_CONTACT_WA}
        </a>
        <p className="mt-2 text-[11px] text-slate-500">Instagram resmi: {LEGAL_INSTAGRAM}</p>
      </Card>
    </div>
  )
}

export function Privasi() {
  return <LegalPage kind="privasi" sections={PRIVACY_SECTIONS} />
}

export function Syarat() {
  return <LegalPage kind="syarat" sections={TERMS_SECTIONS} />
}
