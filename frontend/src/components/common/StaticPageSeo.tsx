import SeoHead from './SeoHead'
import seoPages from '@/data/seoPages.json'

type SeoEntry = { title: string; description: string; noindex?: boolean }
const PAGES = seoPages as Record<string, SeoEntry>

/** Título y descripción de Google para páginas fijas (definidos en src/data/seoPages.json). */
export default function StaticPageSeo({ path }: { path: string }) {
  const meta = PAGES[path]
  if (!meta) return null
  return (
    <SeoHead
      title={meta.title}
      description={meta.description}
      canonical={`https://www.caperucitas.com${path}`}
      noindex={meta.noindex}
    />
  )
}
