/**
 * Display names that follow the panel language (QA8, T43 start; client B-5).
 *
 * The API returns English values with their Persian and Arabic names next to
 * them; the interface showed the English one whatever the panel language
 * ("Technology / Software", "Other"). Keep every such lookup here so a new
 * language is added in one place.
 */

export interface LocalizedName {
  name: string
  name_fa?: string | null
  name_ar?: string | null
}

export type PanelLanguage = 'en' | 'ar' | 'fa'

function languageCode(lang: string | null | undefined): PanelLanguage {
  const code = String(lang || 'en').split('-')[0]
  return code === 'fa' || code === 'ar' ? code : 'en'
}

/** An industry's name in the panel language; English when it has none. */
export function industryLabel(
  industry: LocalizedName | null | undefined,
  lang: string | null | undefined,
): string {
  if (!industry) return ''
  const code = languageCode(lang)
  const local = code === 'fa' ? industry.name_fa : code === 'ar' ? industry.name_ar : null
  return local?.trim() || industry.name
}
