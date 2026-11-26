/**
 * Display names that follow the panel language (QA8, T43 start; client B-5).
 *
 * The API returns English values with their Persian and Arabic names next to
 * them; the interface showed the English one whatever the panel language
 * ("Technology / Software", "Other"). Keep every such lookup here so a new
 * language is added in one place.
 */
import type { TKey } from './translations'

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

// ── Channel roles (QA8, B-14) ──────────────────────────────

/**
 * What a platform does in the channel mix. The recommender used to word the
 * role freely, in English whatever the campaign language ("Demand Capture" in
 * a Persian campaign). A code carries no language and the panel names it.
 * The server sends the codes since QA8; for an older result they are read
 * from the wording, with the same markers the server uses.
 */
export type PlatformRoleCode =
  | 'demand_generation'
  | 'demand_capture'
  | 'lead_qualification'
  | 'retargeting'
  | 'brand_awareness'
  | 'conversion'
  | 'engagement'

export const PLATFORM_ROLE_CODES: readonly PlatformRoleCode[] = [
  'demand_generation',
  'demand_capture',
  'lead_qualification',
  'retargeting',
  'brand_awareness',
  'conversion',
  'engagement',
]

// Usual wording of each role in English, Persian and Arabic. English words
// match whole, so that removing a role's name from its wording ("Demand
// Generation") leaves nothing behind.
const PLATFORM_ROLE_MARKERS: Record<PlatformRoleCode, string> = {
  demand_generation: '\\bdemand[\\s-]*gen\\w*\\b|\\blead[\\s-]*gen\\w*\\b|تولید تقاضا|ساخت تقاضا|ایجاد تقاضا|خلق تقاضا|الطلب',
  demand_capture: '\\bdemand[\\s-]*captur\\w*\\b|گرفتن تقاضا|گیری تقاضا|جذب تقاضا|گیرنده|التقاط',
  lead_qualification: '\\blead[\\s-]*qualif\\w*\\b|صلاحیت‌?سنجی|کیفیت‌?سنجی سرنخ|تأهیل|تاهیل',
  retargeting: '\\bretarget\\w*\\b|\\bre-?marketing\\b|ریتارگت|بازاریابی مجدد|هدف‌?گیری مجدد|استهداف مجدد|[إا]عادة الاستهداف',
  brand_awareness: '\\bawareness\\b|آگاهی|الوعی',
  conversion: '\\bconvers(?:ion|e)\\b|تبدیل|التحویل|تحویل',
  engagement: '\\bengag\\w*\\b|تعامل|التفاعل',
}

function roleMarker(code: PlatformRoleCode, flags: string): RegExp {
  return new RegExp(PLATFORM_ROLE_MARKERS[code], flags)
}

/**
 * The catalog roles of a platform: those the server sent plus those its free
 * wording names, in catalog order — the same reading the server applies.
 */
export function platformRoleCodes(
  codes: unknown,
  role: string | null | undefined,
): PlatformRoleCode[] {
  const sent = new Set(
    Array.isArray(codes)
      ? codes.map((code) => String(code).trim().toLowerCase()).filter((code) => (PLATFORM_ROLE_CODES as readonly string[]).includes(code))
      : [],
  )
  const text = String(role ?? '')
  return PLATFORM_ROLE_CODES.filter(
    (code) => sent.has(code) || roleMarker(code, 'i').test(text),
  ) as PlatformRoleCode[]
}

export function platformRoleLabelKey(code: PlatformRoleCode): TKey {
  return `platform.role.${code}` as TKey
}

/**
 * Whether the role's free wording says more than the names of its catalog
 * roles. "Demand Generation و Lead Qualification" only repeats the codes and
 * is left out; "Primary conversion driver" adds "primary driver" and stays.
 */
export function roleWordingAddsDetail(role: string | null | undefined): boolean {
  let rest = String(role ?? '')
  for (const code of PLATFORM_ROLE_CODES) rest = rest.replace(roleMarker(code, 'gi'), ' ')
  // A lone "و" (and) is a connector, not detail.
  return rest.split(/[\s\p{P}\p{S}]+/u).some((word) => word.length >= 2)
}
