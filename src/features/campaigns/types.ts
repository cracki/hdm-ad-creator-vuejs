import type { TKey } from '@/shared/utils/translations'
import { campaignProgress } from './steps'
import { formatNumber, formatMoney } from '@/shared/utils/format'
import type { CampaignProgress } from './steps'

export type CampaignStatus = 'draft' | 'in_progress' | 'completed' | 'archived'
export type CampaignStepType = 'segmentation' | 'ppc_viability' | 'funnel' | 'content_strategy' | 'meta_ads' | 'google_ads' | 'linkedin_ads'
export type CampaignStepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'stale'
export type CampaignAdPlatform = 'meta' | 'google' | 'linkedin'
export type FunnelStage = 'TOFU' | 'MOFU' | 'BOFU'
/** Output language for all campaign-generated content (B9/M-M28). */
export type CampaignLanguage = 'en' | 'fa' | 'ar'

const FUNNEL_STAGE_LABEL_KEYS = {
  tofu: 'funnel.stage.tofu',
  mofu: 'funnel.stage.mofu',
  bofu: 'funnel.stage.bofu',
} as const

/**
 * Translation key of a funnel stage's display name for a raw stage value
 * ("tofu", "TOFU", "Awareness"); null when it is not a funnel stage.
 * The funnel page used to print the raw English value ("TOFU · Awareness",
 * a lowercase "tofu" chip) in every panel language (QA8, B-13).
 */
export function funnelStageLabelKey(stage: string | null | undefined): TKey | null {
  return funnelStageLabelKeys(stage)[0] ?? null
}

/**
 * Translation keys of every funnel stage a raw value names. A platform's
 * stage can cover two ("MOFU/BOFU"), which used to be shown as one bare
 * acronym in every panel language (QA8, B-14).
 */
export function funnelStageLabelKeys(stage: string | null | undefined): TKey[] {
  const value = String(stage ?? '').toLowerCase()
  const keys: TKey[] = []
  if (value.includes('tofu') || value.includes('awareness')) keys.push(FUNNEL_STAGE_LABEL_KEYS.tofu)
  if (value.includes('mofu') || value.includes('consideration')) keys.push(FUNNEL_STAGE_LABEL_KEYS.mofu)
  if (value.includes('bofu') || value.includes('conversion')) keys.push(FUNNEL_STAGE_LABEL_KEYS.bofu)
  return keys
}

export interface CampaignBrand {
  brand_uuid: string
  company_name: string
  website_url: string
  location: string | null
  selected_industry: { industry_uuid: string; name: string } | null
}

export interface Campaign {
  campaign_uuid: string
  brand: CampaignBrand | null
  brand_uuid?: string
  name: string
  status: CampaignStatus
  current_step: CampaignStepType
  /** Output language echoed everywhere by the backend (default 'en'). */
  language: CampaignLanguage
  total_budget: number | string | null
  currency: string
  segmentation_completed: boolean
  ppc_viability_completed: boolean
  funnel_completed: boolean
  content_strategy_completed: boolean
  meta_ads_completed: boolean
  google_ads_completed: boolean
  linkedin_ads_completed: boolean
  /**
   * OPTIONAL completion flags from newer serializers (QA4-img29/new5): absent
   * on older payloads, so readers must branch on `!== undefined`.
   */
  ad_generation_completed?: boolean
  visual_completed?: boolean
  review_completed?: boolean
  /**
   * Where the campaign stands in its nine steps, computed by the server
   * (QA8, T33). Absent on payloads from before it existed; `steps.ts`
   * then applies the same rule here.
   */
  progress?: CampaignProgress
  unavailable_platforms?: CampaignAdPlatform[]
  context_payload: Record<string, unknown>
  /** Reused brand-analysis data (M-H8); null until the backend computes it. */
  brand_context?: BrandContext | null
  summary: Record<string, unknown>
  steps_count: number
  created_at: string
  updated_at: string
}

// ── Reused brand-analysis context (M-H8) ───────────────────

export interface BrandContextPersona {
  segment: 'primary' | 'secondary' | string
  demographics?: unknown
  psychographics?: unknown
  pain_points?: string[] | null
  motivations?: string[] | null
  summary?: string | null
  /** Secondary segments sometimes carry `description` instead of `summary`. */
  description?: string | null
}

export interface BrandContext {
  available: boolean
  /**
   * Real backend shape (build_brand_context): the FULL target_audience object
   * — `{ primary: segment, secondary: segment }` — NOT a flat summary with
   * its own summary/pain_points/motivations. Personas below mirror the same
   * segments, so the panel renders them via the persona cards.
   */
  audience_summary?: Record<string, unknown> | null
  personas?: BrandContextPersona[] | null
  services?: string[] | null
}

/** Normalized read of campaign.brand_context — null when unavailable. */
export function resolveBrandContext(campaign: Pick<Campaign, 'brand_context'> | null | undefined): BrandContext | null {
  const bc = campaign?.brand_context
  return bc && bc.available ? bc : null
}

export interface CampaignCreatePayload {
  brand_uuid: string
  name?: string
  total_budget?: number
  currency?: string
  language?: CampaignLanguage
  context_payload?: Record<string, unknown>
}

export interface CampaignStep {
  campaign_step_uuid: string
  campaign: string
  step_type: CampaignStepType
  status: CampaignStepStatus
  request_payload: Record<string, unknown>
  input_snapshot: Record<string, unknown>
  response_payload: Record<string, unknown>
  summary: Record<string, unknown>
  started_at: string | null
  completed_at: string | null
  error_message: string | null
  /** Review decision persisted on the latest run ('' = not reviewed yet). */
  review_status?: 'approved' | 'rejected' | ''
  reject_reason?: string | null
  reviewed_at?: string | null
  created_at: string
  updated_at: string
}

export type CampaignAdReviewStatus = 'approved' | 'rejected'

export interface CampaignAd {
  campaign_ad_uuid: string
  campaign: string
  platform: CampaignAdPlatform
  funnel_stage: string | null
  persona: string | null
  funnel_context: Record<string, unknown>
  data: Record<string, unknown>
  /** Review decision persisted server-side on data; null = not reviewed yet. */
  review_status: CampaignAdReviewStatus | null
  reject_reason: string | null
  reviewed_at: string | null
  /** Platform character limits the backend approval gate applies (QA8, A31). */
  constraints?: Record<string, { min: number; max: number }>
  /** Allowed calls to action for this funnel stage in the campaign language. */
  allowed_ctas?: string[]
  /** How the current copy breaks its platform's limits (absent/empty = it fits). */
  constraint_violations?: Array<{ field: string; length: number; max: number; reason: string }>
  created_at: string
  updated_at: string
}

export interface AdsStrategyPayload {
  platform: CampaignAdPlatform
}

export interface GenerateAdPayload {
  persona_name: string
  funnel_stage: FunnelStage
  platform: CampaignAdPlatform
  quantity?: number
}

export type VisualAspectRatio = '1:1' | '2:3' | '3:2' | '4:7' | '7:4' | '4:5' | '9:16'
export type VisualQuality = 'auto' | 'low' | 'medium' | 'high'
export type VisualStatus = 'completed' | 'failed'

export interface GenerateVisualsPayload {
  ad_uuids: string[]
  aspect_ratio?: VisualAspectRatio
  quality?: VisualQuality
}

export interface GeneratedVisual {
  campaign_ad_uuid: string
  platform: string | null
  persona: string | null
  funnel_stage: string | null
  visual_id?: string
  aspect_ratio: string
  size: string
  quality: string
  visual_summary: string
  prompt?: string
  success: boolean
  visual_status: VisualStatus
  image_url: string | null
  content_type?: string | null
  file_size?: number
  generated_at?: string | null
  revised_prompt: string | null
  error: string | null
}

export interface AdGenerateResult {
  success: boolean
  campaign: Campaign
  ads: CampaignAd[]
}

export interface VisualGenerateResult {
  success: boolean
  campaign: Campaign
  generated_count: number
  results: GeneratedVisual[]
}

/** GET /campaigns/{uuid}/visuals/ — every persisted visual (success + failure). */
export interface CampaignVisualsListResult {
  success: boolean
  results: GeneratedVisual[]
}

export interface ClearAdsResult {
  success: boolean
  deleted_count: number
  campaign: Campaign
}

// ── Ad review / manual edit / refine (F13) ────────────────

export interface ReviewAdPayload {
  decision: 'approved' | 'rejected'
  /** Required when decision is "rejected"; must be absent when "approved". */
  reject_reason?: string
}

/** Manual copy edit (AdCopyEditor) — any subset, values must be non-blank. */
export interface PatchAdPayload {
  headline?: string
  primary_text?: string
  description?: string
  cta?: string
}

export interface RefineAdPayload {
  replacement?: boolean
  feedback: string
}

export interface CampaignAdsListResult {
  success: boolean
  ads: CampaignAd[]
}

export interface AdReviewResult {
  success: boolean
  ad: CampaignAd
}

export interface AdUpdateResult {
  success: boolean
  ad: CampaignAd
}

export interface AdRefineResult {
  success: boolean
  campaign: Campaign
  ad: CampaignAd
  ads: CampaignAd[]
}

export interface StepApproveResult {
  success: boolean
  campaign: Campaign
  step: CampaignStep
}

// ── Platform recommendation (F15/C5) ──────────────────────

export interface PlatformRecommendation {
  platform: CampaignAdPlatform
  /** 0–100 suitability score from the backend recommender. */
  suitability_score: number
  recommended: boolean
  rationale: string
  key_strengths: string[]
  risks: string[]
  requirements: string[]
  /** QA8 (A22): false when the brand's country cannot run ads there. */
  available?: boolean
  availability_note?: string
  /** Share of the campaign budget in percent (0–100); recommended platforms only. */
  budget_share?: number | null
}

/** One recommended platform's share of the campaign budget (QA8, A23). */
export interface PlatformBudgetAllocation {
  platform: CampaignAdPlatform
  /** Percent of the campaign total, 0–100. */
  budget_share: number
  /** In `currency`; present only when the campaign states both its budget and its currency. */
  amount?: number | null
  currency?: string | null
}

export interface PlatformBudgetFit {
  assessment: string
  notes: string
  /** The split as data, for the panel to word in its own language (QA8, A23). Absent on older results. */
  allocations?: PlatformBudgetAllocation[]
  suggested_channel_count: number | null
}

/** Platforms the brand's country cannot run ads on, with the reason (QA8). */
export interface PlatformMarketAvailability {
  country: string
  unavailable_platforms: string[]
  note: string
  all_unavailable: boolean
}

export interface PlatformRole {
  platform: CampaignAdPlatform
  /** Catalog roles (`PlatformRoleCode`), named by the panel in its own language (QA8, B-14). */
  role_codes?: string[] | null
  role: string
  funnel_stage: string
}

export interface PlatformChannelStrategy {
  summary: string
  platform_roles: PlatformRole[]
  cross_platform_relationships: string[]
}

export interface PlatformWarning {
  type: string
  message: string
  platform: string | null
}

/** POST /campaigns/{uuid}/recommend-platforms/ response, also persisted into context_payload. */
export interface PlatformRecommendationsResult {
  success: boolean
  campaign_uuid?: string
  recommendations: PlatformRecommendation[]
  budget_fit?: PlatformBudgetFit | null
  channel_strategy?: PlatformChannelStrategy | null
  warnings?: PlatformWarning[]
  market_availability?: PlatformMarketAvailability
}

/**
 * Read the persisted recommendation result off a campaign's context_payload
 * (the backend stores the recommend-platforms result there) — null when absent.
 */
export function getPlatformRecommendations(
  campaign: Pick<Campaign, 'context_payload'> | null | undefined,
): PlatformRecommendationsResult | null {
  const recs = (campaign?.context_payload as { platform_recommendations?: unknown } | undefined)
    ?.platform_recommendations
  if (!recs || typeof recs !== 'object') return null
  const result = recs as PlatformRecommendationsResult
  return Array.isArray(result.recommendations) && result.recommendations.length > 0 ? result : null
}

// ── Step review / refine (reject + feedback re-run) ────────

/** Body of POST /campaigns/{uuid}/steps/{step_type}/review/. */
export interface StepReviewPayload {
  decision: 'approved' | 'rejected'
  /** Required when decision is "rejected"; must be absent/empty when "approved". */
  reject_reason?: string
}

export interface StepReviewResult {
  success: boolean
  step: CampaignStep
}

/** Optional refinement feedback accepted by every step run endpoint (≤1000 chars). */
export interface StepRefineOptions {
  refinement_feedback?: string
}

export interface SegmentationRunPayload {
  business_type?: string
  location?: string
  country?: string
  city?: string
  product_description?: string
  include_deep_research?: boolean
  /** Selected persona names; empty/absent = target all personas (server-side filter). */
  personas?: string[]
  refinement_feedback?: string
}

export interface StepResult {
  campaign: Campaign
  step: CampaignStep
}

export interface AdsStrategyRun {
  campaign_step_uuid: string
  step_type: 'meta_ads' | 'google_ads' | 'linkedin_ads'
  platform: CampaignAdPlatform
  status: CampaignStepStatus
  request_payload: Record<string, unknown>
  response_payload: Record<string, unknown>
  summary: Record<string, unknown>
  started_at: string | null
  completed_at: string | null
  error_message: string | null
  created_at: string
  updated_at: string
}

export interface AdsStrategyListResponse {
  success: boolean
  strategies: AdsStrategyRun[]
}

// ── Tolerant ads-strategy read (QA5-img27) ─────────────────

/** step_type → ad platform (bare CampaignStep rows carry no `platform`). */
const STEP_TYPE_TO_PLATFORM: Record<string, CampaignAdPlatform> = {
  meta_ads: 'meta',
  google_ads: 'google',
  linkedin_ads: 'linkedin',
}

/** A ads-strategy run normalized for getStrategyBudgetSplit / views. */
export interface NormalizedStrategyRun {
  platform: string
  /** Step status carried through when the source row exposes one. */
  status?: string
  response_payload?: Record<string, unknown> | null
}

function normalizeStrategyRunList(list: unknown): NormalizedStrategyRun[] {
  if (!Array.isArray(list)) return []
  const runs: NormalizedStrategyRun[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const s = item as Record<string, any>
    const step = s.step && typeof s.step === 'object' ? (s.step as Record<string, any>) : null
    const platform =
      typeof s.platform === 'string' && s.platform
        ? s.platform
        : STEP_TYPE_TO_PLATFORM[String(s.step_type ?? step?.step_type ?? '')]
    if (!platform) continue // unknown step types (segmentation, …) are not ad strategies
    runs.push({
      platform,
      status: typeof s.status === 'string' ? s.status : step?.status,
      response_payload: (s.response_payload ?? step?.response_payload ?? null) as
        | Record<string, unknown>
        | null
        | undefined,
    })
  }
  return runs
}

/**
 * The backend's GET /campaigns/{uuid}/ads-strategy/ actually returns a BARE
 * ARRAY of CampaignStep objects — [{step_type: 'meta_ads', status,
 * response_payload: {success, data: {funnel_campaigns: […]}}}, …] — with NO
 * {strategies: […]} envelope and no `platform` field (QA5-img27: reading
 * `.strategies` yielded [] and the review budget split fell back to the
 * funnel-step default). This normalizer accepts all documented shapes:
 *   (a) the bare CampaignStep array — platform derived from step_type;
 *   (b) {strategies: […]} with flat runs (platform + response_payload) or
 *       nested {step: {response_payload}} rows;
 *   (c) null/undefined/anything else → [].
 */
export function normalizeStrategyRuns(raw: unknown): NormalizedStrategyRun[] {
  if (raw == null) return []
  if (Array.isArray(raw)) return normalizeStrategyRunList(raw)
  if (typeof raw === 'object') {
    const envelope = raw as { strategies?: unknown }
    if (Array.isArray(envelope.strategies)) return normalizeStrategyRunList(envelope.strategies)
  }
  return []
}

/**
 * Steps done and steps there are. A campaign always has the same nine steps
 * (QA8, T33); the count used to depend on how many platforms were selected,
 * so a campaign read "8/9" on one page and "9/10" on another. The rule
 * lives in `./steps`; these names stay for the callers that used them.
 */
export function getCampaignStepCounts(campaign: Campaign): { completed: number; total: number } {
  const { completed, total } = campaignProgress(campaign)
  return { completed, total }
}

export interface CampaignProgressData {
  completed: number
  total: number
  /** Math.round(completed / total × 100); 0 when total is 0. */
  percent: number
  /**
   * Every step but the last is done and the campaign is still open: it only
   * waits for the final "Complete" click. It reads at most 8 of 9 until then.
   */
  ready: boolean
}

export function getCampaignProgressData(campaign: Campaign): CampaignProgressData {
  const { completed, total, percent, current } = campaignProgress(campaign)
  return { completed, total, percent, ready: current === 'review' }
}

export function getCampaignProgress(campaign: Campaign): number {
  return campaignProgress(campaign).percent
}

export function areAllPlatformAdsComplete(campaign: Campaign): boolean {
  const ctx = campaign.context_payload as any
  const platforms: string[] = ctx?.selected_platforms ?? []
  if (platforms.length === 0) return false
  return platforms.every((p) => {
    const flag = `${p}_ads_completed` as keyof Campaign
    return campaign[flag]
  })
}

// ── PPC service cards (MOM 11.2 — expandable details) ─────

export interface PpcServiceDetailRow { labelKey: TKey; text: string }

/**
 * Normalized PPC service row (QA4-img14): the raw payload fields plus the
 * normalized `budgetShare` (percent 0–100) the backend stamps onto
 * services_bpc_scores / ppc_opportunity_ranking / ppc_blueprints entries.
 */
export type PpcServiceRow = Record<string, unknown> & { budgetShare?: number | null }

/**
 * Normalized budget share (percent 0–100) off a PPC service row: reads the
 * pre-normalized `budgetShare` or the raw `budget_share` / `budget_share_percent`
 * payload keys (numeric strings tolerated); null when absent/invalid.
 */
export function ppcServiceBudgetShare(svc: Record<string, unknown> | null | undefined): number | null {
  if (!svc || typeof svc !== 'object') return null
  const raw = (svc as Record<string, any>).budgetShare
    ?? (svc as Record<string, any>).budget_share
    ?? (svc as Record<string, any>).budget_share_percent
  const share = readFunnelBudgetShare(raw)
  return share == null ? null : Math.round(share * 10) / 10
}

function ppcDetailValue(v: unknown): string | null {
  if (v == null) return null
  if (typeof v === 'string') return v.trim() ? v.trim() : null
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) {
    const items = v.filter((x): x is string => typeof x === 'string' && !!x.trim())
    return items.length ? items.join(', ') : null
  }
  if (typeof v === 'object') {
    const entries = Object.entries(v as Record<string, unknown>).map(
      ([k, val]) => `${k}: ${typeof val === 'object' ? JSON.stringify(val) : String(val)}`,
    )
    return entries.length ? entries.join(' · ') : null
  }
  return null
}

/**
 * Detail rows for an expandable PPC service card (MOM 11.2): reads whatever
 * detail keys exist on the service object — the BPC-scores shape (`reasoning`,
 * `classification`), the opportunity-ranking shape (`priority_level`) and the
 * PPC-blueprint shape (`key_platforms`, `campaign_objective`, `key_risk`, …) —
 * and returns only the ones carrying a usable value. Labels are localized by
 * the caller via `t(row.labelKey)`.
 */
export function ppcServiceDetailRows(svc: Record<string, unknown> | null | undefined): PpcServiceDetailRow[] {
  if (!svc || typeof svc !== 'object') return []
  const rows: PpcServiceDetailRow[] = []
  const push = (labelKey: TKey, ...values: unknown[]) => {
    for (const v of values) {
      const text = ppcDetailValue(v)
      if (text) {
        rows.push({ labelKey, text })
        return
      }
    }
  }
  push('ppc.detail.priority', svc.priority_level, svc.priority)
  push('ppc.detail.platforms', svc.key_platforms, svc.recommended_platforms, svc.platforms)
  push('ppc.detail.objective', svc.campaign_objective, svc.objective)
  push('ppc.detail.valueProp', svc.unique_value_proposition, svc.value_proposition)
  push('ppc.detail.budget', svc.budget_allocation, svc.recommended_budget, svc.budget)
  const budgetShare = ppcServiceBudgetShare(svc)
  if (budgetShare != null) {
    // The share is stateable in money when the campaign carried a budget
    // (QA8, T40; A16): "40% · ۲۰٬۰۰۰٬۰۰۰ تومان".
    const amount = readBudgetAmount(svc)
    push(
      'ppc.budgetShareRow',
      amount ? `${formatNumber(budgetShare, 'fa')}% · ${amount}` : `${budgetShare}%`,
    )
  }
  push('ppc.detail.reasoning', svc.reasoning, svc.rationale, svc.notes, svc.analysis)
  push('ppc.detail.risk', svc.key_risk, svc.risk)
  return rows
}

/**
 * The budget amount the backend stamps on a service card (QA8, T40), worded
 * in Persian with its currency; null when the payload carries none.
 */
function readBudgetAmount(svc: Record<string, unknown>): string | null {
  const amount = Number(svc.budget_amount)
  const currency = String(svc.budget_currency ?? '').trim()
  if (!Number.isFinite(amount) || !currency) return null
  const worded = formatMoney(amount, currency, 'fa')
  return worded ?? `${formatNumber(amount, 'fa')} ${currency}`
}

/** Whether a service card has anything to reveal when expanded. */
export function hasPpcServiceDetails(svc: Record<string, unknown> | null | undefined): boolean {
  if (!svc || typeof svc !== 'object') return false
  if (typeof svc.description === 'string' && svc.description.trim()) return true
  if (Array.isArray(svc.pros) && svc.pros.length) return true
  if (Array.isArray(svc.cons) && svc.cons.length) return true
  return ppcServiceDetailRows(svc).length > 0
}

/**
 * Service list from a PPC viability payload: prefers the BPC scores, then the
 * opportunity ranking, then any services-like list. Each row is enriched with
 * its matching `ppc_blueprints` entry (joined by service name) so the
 * expandable cards can surface platform / objective / risk details, and with
 * its normalized `budgetShare` when the backend stamped one (QA4-img14).
 */
export function ppcServiceList(data: Record<string, unknown> | null | undefined): PpcServiceRow[] {
  if (!data || typeof data !== 'object') return []
  const d = data as Record<string, any>
  const svcs = d.brand_trust_analysis?.services_bpc_scores
    ?? d.strategic_prioritization?.ppc_opportunity_ranking
    ?? d.services
    ?? d.platforms
    ?? d.recommendations
    ?? []
  const items: unknown[] = Array.isArray(svcs) ? svcs : []
  return mergePpcBlueprints(
    items.filter((s): s is Record<string, unknown> => !!s && typeof s === 'object'),
    d,
  ).map((row) => {
    const budgetShare = ppcServiceBudgetShare(row)
    return budgetShare == null ? row : { ...row, budgetShare }
  })
}

/**
 * Join each service row with its matching `ppc_blueprints` entry (case-
 * insensitive on the service name) so expandable cards keep their platform /
 * objective / risk details whichever list the rows came from.
 */
export function mergePpcBlueprints(
  rows: Record<string, unknown>[],
  data: Record<string, unknown> | null | undefined,
): Record<string, unknown>[] {
  const blueprints = (data as Record<string, any> | null | undefined)?.strategic_prioritization?.ppc_blueprints
  if (!Array.isArray(blueprints) || !blueprints.length) return rows
  const byName = new Map(
    blueprints.map((b: any) => [String(b?.service ?? b?.name ?? '').toLowerCase(), b]),
  )
  return rows.map((row) => {
    const key = String((row as any).service ?? (row as any).name ?? '').toLowerCase()
    const bp = byName.get(key)
    return bp ? { ...bp, ...row } : row
  })
}

// ── Selected-only primary service cards (QA round 3 fix 4) ──

/** The services the user picked at campaign creation (context_payload). */
export function campaignSelectedServices(
  campaign: Pick<Campaign, 'context_payload'> | null | undefined,
): string[] {
  const raw = (campaign?.context_payload as { selected_services?: unknown } | undefined)?.selected_services
  if (!Array.isArray(raw)) return []
  return raw
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => s.trim())
}

function ppcRowName(row: Record<string, unknown>): string {
  return String((row as any).service ?? (row as any).name ?? '').trim().toLowerCase()
}

export interface PpcServiceSplit {
  /** The campaign's selected services — the PRIMARY cards. */
  primary: Record<string, unknown>[]
  /** Analyzed rows that were NOT selected — rendered collapsed. */
  others: Record<string, unknown>[]
}

/**
 * Split analyzed rows so the campaign's selected services become the primary
 * cards (matched case-insensitively by name); unmatched selections still get
 * a card (name only), and every other analyzed row moves to `others`.
 * With no selection, everything stays primary and `others` is empty.
 */
export function splitPpcServicesBySelected(
  rows: Record<string, unknown>[],
  selectedNames: string[],
): PpcServiceSplit {
  if (!selectedNames.length) return { primary: rows, others: [] }
  const byName = new Map(rows.map((row) => [ppcRowName(row), row]))
  const matched = new Set<string>()
  const primary = selectedNames.map((name) => {
    const row = byName.get(name.toLowerCase())
    if (row) {
      matched.add(ppcRowName(row))
      return row
    }
    return { name }
  })
  const others = rows.filter((row) => !matched.has(ppcRowName(row)))
  return { primary, others }
}

// ── Consistent "PPC Ready" counts (QA6-photo14, FE side) ──

export interface PpcReadyCounts {
  /** PPC-ready services per the run summary (ppc_ready_services). */
  ready: number
  /** Services the run ACTUALLY analyzed — the consistent denominator. */
  analyzed: number
}

/**
 * Truth-in-numbers for the "PPC Ready: X of Y" counter (QA6-photo14): the
 * summary's services_count can disagree with the run (it used to come from
 * the campaign's selected services while the numerator came from the analyzed
 * rows — "4 of 2"). Both numbers are derived from the SAME run: the analyzed
 * denominator is the PPC step's actual service list length, falling back to
 * the summary count only when the step payload has no list.
 */
export function getPpcReadyCounts(
  summary: { ppc_ready_services?: unknown; services_count?: unknown } | null | undefined,
  ppcStepPayload: Record<string, unknown> | null | undefined,
): PpcReadyCounts {
  const num = (v: unknown): number => {
    const n = Number(v)
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
  }
  const analyzed = ppcServiceList(ppcStepPayload).length || num(summary?.services_count)
  return { ready: num(summary?.ppc_ready_services), analyzed }
}

export function getCampaignStepStatuses(campaign: Campaign): Record<CampaignStepType, 'completed' | 'pending'> {
  return {
    segmentation: campaign.segmentation_completed ? 'completed' : 'pending',
    ppc_viability: campaign.ppc_viability_completed ? 'completed' : 'pending',
    funnel: campaign.funnel_completed ? 'completed' : 'pending',
    content_strategy: campaign.content_strategy_completed ? 'completed' : 'pending',
    meta_ads: campaign.meta_ads_completed ? 'completed' : 'pending',
    google_ads: campaign.google_ads_completed ? 'completed' : 'pending',
    linkedin_ads: campaign.linkedin_ads_completed ? 'completed' : 'pending',
  }
}

// ── Total budget + funnel split (F16) ─────────────────────

export interface BudgetPlanShare {
  /** Percent of the campaign's total budget. */
  percent: number
  /** In the campaign's currency; null when the campaign has no budget. */
  amount: number | null
}

export interface BudgetPlan {
  total_budget: number | null
  currency: string | null
  /** The selected platforms, largest share first. */
  platforms: (BudgetPlanShare & { platform: CampaignAdPlatform })[]
  /** The funnel step's split; empty before that step. */
  stages: (BudgetPlanShare & { stage: 'tofu' | 'mofu' | 'bofu' })[]
}

/**
 * The campaign's budget plan (QA8, T34; client A23, A60, A62).
 *
 * Three pages showed three splits for one campaign. The platform share came
 * off the recommendation's own split — which covers the recommended
 * platforms only — and the review page averaged the strategies' stage
 * splits, so it disagreed with the funnel step the user had approved.
 *
 * The server makes the plan (`CampaignSerializer.budget_plan`). For a payload
 * from before it existed the same rule is applied here: the selected
 * platforms weighted by suitability score (by their recorded share for a
 * result that kept no score; evenly with neither), and the stages as the
 * funnel step split them.
 */
export function campaignBudgetPlan(campaign: Campaign | null | undefined): BudgetPlan | null {
  if (!campaign) return null
  return carriedBudgetPlan((campaign as { budget_plan?: unknown }).budget_plan) ?? deriveBudgetPlan(campaign)
}

const PLAN_STAGES: Array<'tofu' | 'mofu' | 'bofu'> = ['tofu', 'mofu', 'bofu']
const PLAN_PLATFORMS: CampaignAdPlatform[] = ['meta', 'google', 'linkedin']

function planAmount(campaign: Campaign, percent: number): number | null {
  const total = Number(campaign.total_budget)
  return campaign.total_budget != null && Number.isFinite(total) ? Math.round(total * percent) / 100 : null
}

function planNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value
}

/** Whole percents summing to 100; the largest takes the rounding remainder. */
export function planPercents(weights: Record<string, number>): Record<string, number> {
  const keys = Object.keys(weights)
  const total = keys.reduce((sum, key) => sum + Math.max(0, weights[key]), 0)
  const base = keys.map((key) => ({ key, value: total > 0 ? (Math.max(0, weights[key]) / total) * 100 : 100 / keys.length }))
  const rounded = base.map((item) => ({ key: item.key, percent: Math.floor(item.value) }))
  let remainder = 100 - rounded.reduce((sum, item) => sum + item.percent, 0)
  for (const item of [...base].sort((a, b) => b.value - a.value)) {
    if (remainder <= 0) break
    rounded.find((it) => it.key === item.key)!.percent += 1
    remainder -= 1
  }
  return Object.fromEntries(rounded.map((item) => [item.key, item.percent]))
}

function carriedBudgetPlan(value: unknown): BudgetPlan | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as { platforms?: unknown; stages?: unknown; total_budget?: unknown; currency?: unknown }
  if (!Array.isArray(raw.platforms) || !Array.isArray(raw.stages)) return null
  const share = (item: unknown): BudgetPlanShare | null => {
    if (!item || typeof item !== 'object') return null
    const percent = planNumber((item as { percent?: unknown }).percent)
    if (percent == null) return null
    const amount = planNumber((item as { amount?: unknown }).amount)
    return { percent, amount }
  }
  const platforms: BudgetPlan['platforms'] = []
  for (const item of raw.platforms) {
    const platform = (item as { platform?: unknown })?.platform
    const entry = share(item)
    if (entry && (PLAN_PLATFORMS as unknown[]).includes(platform)) platforms.push({ ...entry, platform: platform as CampaignAdPlatform })
  }
  const stages: BudgetPlan['stages'] = []
  for (const item of raw.stages) {
    const stage = (item as { stage?: unknown })?.stage
    const entry = share(item)
    if (entry && (PLAN_STAGES as unknown[]).includes(stage)) stages.push({ ...entry, stage: stage as BudgetPlan['stages'][number]['stage'] })
  }
  return { total_budget: planNumber(raw.total_budget), currency: typeof raw.currency === 'string' ? raw.currency : null, platforms, stages }
}

function deriveBudgetPlan(campaign: Campaign): BudgetPlan {
  const selected = ((campaign.context_payload as { selected_platforms?: unknown } | undefined)?.selected_platforms)
  // In the platform order, so a rounding remainder lands where the server's does.
  const platforms = (Array.isArray(selected) ? selected : [])
    .map((p) => String(p ?? '').trim().toLowerCase())
    .filter((p, index, all): p is CampaignAdPlatform => (PLAN_PLATFORMS as string[]).includes(p) && all.indexOf(p) === index)
    .sort((a, b) => PLAN_PLATFORMS.indexOf(a) - PLAN_PLATFORMS.indexOf(b))
  const recommendations = (
    (campaign.context_payload as { platform_recommendations?: { recommendations?: unknown } } | undefined)
      ?.platform_recommendations?.recommendations
  )
  const scores: Record<string, number> = {}
  const shares: Record<string, number> = {}
  for (const item of Array.isArray(recommendations) ? recommendations : []) {
    const platform = String((item as { platform?: unknown })?.platform ?? '').trim().toLowerCase()
    if (!platforms.includes(platform as CampaignAdPlatform)) continue
    const score = planNumber((item as { suitability_score?: unknown })?.suitability_score)
    const share = planNumber((item as { budget_share?: unknown })?.budget_share)
    if (score != null && score > 0) scores[platform] = score
    if (share != null && share > 0) shares[platform] = share
  }
  const mean = Object.values(scores).reduce((a, b) => a + b, 0) / (Object.keys(scores).length || 1)
  // An older result kept its split as a map instead of on each recommendation.
  const recordedMap = (
    (campaign.context_payload as { platform_recommendations?: { budget_share?: unknown } } | undefined)
      ?.platform_recommendations?.budget_share
  )
  if (!Object.keys(scores).length && !Object.keys(shares).length && recordedMap && typeof recordedMap === 'object') {
    for (const [platform, value] of Object.entries(recordedMap as Record<string, unknown>)) {
      const share = planNumber(value)
      const key = platform.trim().toLowerCase()
      if (share != null && share > 0 && (PLAN_PLATFORMS as string[]).includes(key)) shares[key] = share
    }
  }
  const weights: Record<string, number> = {}
  for (const platform of platforms) {
    weights[platform] = Object.keys(scores).length ? (scores[platform] ?? mean) : (shares[platform] ?? 1)
  }
  const platformPercents = planPercents(weights)
  const funnel = (campaign.summary as { funnel?: Record<string, unknown> } | undefined)?.funnel
  const stageWeights: Record<string, number> = {}
  for (const stage of PLAN_STAGES) {
    const value = planNumber(funnel?.[`${stage}_budget_percentage`])
    if (value != null) stageWeights[stage] = Math.max(0, value)
  }
  const stagePercents = planPercents(stageWeights)
  return {
    total_budget: campaign.total_budget != null ? planNumber(Number(campaign.total_budget)) : null,
    currency: campaign.currency || null,
    platforms: Object.entries(platformPercents)
      .map(([platform, percent]) => ({ platform: platform as CampaignAdPlatform, percent, amount: planAmount(campaign, percent) }))
      .sort((a, b) => b.percent - a.percent),
    stages: Object.entries(stagePercents).map(([stage, percent]) => ({
      stage: stage as BudgetPlan['stages'][number]['stage'],
      percent,
      amount: planAmount(campaign, percent),
    })),
  }
}

/** "USD 1,000" style display for a campaign's total budget; null when unset. */
export function formatCampaignBudget(campaign: Pick<Campaign, 'total_budget' | 'currency'>): string | null {
  const amount = Number(campaign.total_budget)
  if (campaign.total_budget == null || !Number.isFinite(amount)) return null
  return `${campaign.currency || 'USD'} ${amount.toLocaleString()}`
}

export interface FunnelBudgetSplitEntry {
  percent: number
  /** total_budget × percent / 100 — null when the campaign has no budget set. */
  amount: number | null
}

/**
 * Funnel-stage budget split from campaign.summary.funnel percentages
 * (tofu/mofu/bofu_budget_percentage). Null when the funnel step hasn't
 * produced a split yet.
 */
export function getFunnelBudgetSplit(
  campaign: Pick<Campaign, 'summary' | 'total_budget' | 'currency'>,
): Record<'tofu' | 'mofu' | 'bofu', FunnelBudgetSplitEntry> | null {
  const funnel = (campaign.summary as { funnel?: Record<string, unknown> } | undefined)?.funnel
  if (!funnel) return null
  const read = (key: string): number | null => {
    const raw = funnel[`${key}_budget_percentage`]
    const n = Number(raw)
    return raw != null && Number.isFinite(n) ? n : null
  }
  const tofu = read('tofu')
  const mofu = read('mofu')
  const bofu = read('bofu')
  if (tofu == null && mofu == null && bofu == null) return null
  const total = Number(campaign.total_budget)
  const hasTotal = campaign.total_budget != null && Number.isFinite(total)
  const entry = (percent: number | null): FunnelBudgetSplitEntry => ({
    percent: percent ?? 0,
    // A missing stage percent is treated as a 0% share; round to 2 decimals
    amount: hasTotal ? Math.round(total * (percent ?? 0)) / 100 : null,
  })
  return { tofu: entry(tofu), mofu: entry(mofu), bofu: entry(bofu) }
}

// ── Funnel per-persona stage fields (additive backend contract) ──

/**
 * One stage×persona message inside funnel_context.persona_profiles[].messages.
 * `cta`, `kpi` and `budget_share` are ADDITIVE fields from FunnelResultSerializer —
 * older runs don't have them, so readers must treat them as optional/unknown.
 */
export interface FunnelPersonaStageMessage {
  headline_angle?: string | null
  body_approach?: string | null
  /** Call to action for this persona at this stage (string or { text }). */
  cta?: unknown
  /** Key performance indicator for this persona at this stage. */
  kpi?: unknown
  /** Percent (0–100) of that stage's budget allocated to this persona. */
  budget_share?: number | string | null
  [key: string]: unknown
}

export interface FunnelPersonaProfile {
  persona_name?: string | null
  persona_summary?: string | null
  messages?: Record<string, FunnelPersonaStageMessage | null | undefined>
}

/**
 * Defensive reader for the additive funnel text fields (cta / kpi): accepts a
 * plain string or a { text | value | name | description } object; null when
 * absent/empty so callers can hide the chip on older runs.
 */
export function readFunnelTextField(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() ? value : null
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['text', 'value', 'name', 'description']) {
      const candidate = record[key]
      if (typeof candidate === 'string' && candidate.trim()) return candidate
    }
  }
  return null
}

/** Defensive reader for budget_share: 0–100 number (numeric strings tolerated); null when absent/invalid. */
export function readFunnelBudgetShare(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  if (!Number.isFinite(n) || n < 0 || n > 100) return null
  return n
}

/**
 * Backend-computed content item count (content strategy payload's
 * content_pieces_count); null when absent so callers can fall back to counting
 * the rendered items themselves.
 */
export function readContentPiecesCount(data: unknown): number | null {
  const n = Number((data as { content_pieces_count?: unknown } | null | undefined)?.content_pieces_count)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null
}

// ── Strategy-derived budget split (QA round 3, MOM §12.4) ──
export interface StrategyPlatformShare {
  platform: string
  /** Normalized 0–100 share of the total budget. */
  share: number
}
export interface StrategyBudgetSplit {
  byStage: Record<'tofu' | 'mofu' | 'bofu', number>
  byPlatform: StrategyPlatformShare[]
}
/**
 * Platform budget weights off the persisted platform recommendation: a
 * `budget_share` map ({meta: 60, google: 40}) or per-recommendation
 * `budget_share` fields when present, else null (caller falls back to equal
 * weights).
 */
export function getPlatformBudgetShares(
  campaign: Pick<Campaign, 'context_payload'> | null | undefined,
): Record<string, number> | null {
  const recs = (campaign?.context_payload as {
    platform_recommendations?: {
      budget_share?: unknown
      recommendations?: { platform?: unknown; budget_share?: unknown }[]
    }
  } | undefined)?.platform_recommendations
  if (!recs) return null
  const collect = (pairs: [string, unknown][]): Record<string, number> | null => {
    const out: Record<string, number> = {}
    for (const [platform, value] of pairs) {
      if (typeof platform === 'string' && platform && typeof value === 'number' && Number.isFinite(value) && value > 0) {
        out[platform] = value
      }
    }
    return Object.keys(out).length ? out : null
  }
  if (recs.budget_share && typeof recs.budget_share === 'object' && !Array.isArray(recs.budget_share)) {
    const map = collect(Object.entries(recs.budget_share as Record<string, unknown>))
    if (map) return map
  }
  if (Array.isArray(recs.recommendations)) {
    const map = collect(
      recs.recommendations.map((r) => [String(r?.platform ?? ''), r?.budget_share] as [string, unknown]),
    )
    if (map) return map
  }
  return null
}
function normalizeStageKey(raw: unknown): 'tofu' | 'mofu' | 'bofu' | null {
  const s = String(raw ?? '').toLowerCase()
  if (s.startsWith('tofu') || s.includes('top')) return 'tofu'
  if (s.startsWith('mofu') || s.includes('middle')) return 'mofu'
  if (s.startsWith('bofu') || s.includes('bottom')) return 'bofu'
  return null
}
/**
 * Tolerant read of a strategy's funnel campaigns (QA4-img27): real payloads
 * sometimes nest one level deeper than the documented shape (the renderer
 * itself unwraps `props.data?.data ?? props.data`). Accepted shapes:
 *   { funnel_campaigns: [...] }                       — documented shape
 *   { data: { funnel_campaigns: [...] } }             — data-envelope payload
 * Anything else (including `{ data: {...} }` without funnel_campaigns) → null.
 */
function extractFunnelCampaigns(payload: unknown): unknown[] | null {
  if (!payload || typeof payload !== 'object') return null
  const p = payload as Record<string, any>
  if (Array.isArray(p.funnel_campaigns)) return p.funnel_campaigns
  const nested = p.data
  if (nested && typeof nested === 'object' && !Array.isArray(nested) && Array.isArray(nested.funnel_campaigns)) {
    return nested.funnel_campaigns
  }
  return null
}
/**
 * Budget split aggregated from the ACTUAL ads-strategy steps (QA round 3):
 * each platform's `funnel_campaigns` entries carry a per-stage
 * `budget_percent`; platforms are weighted by their recommended budget share
 * (equal weights when absent). Null when no strategy carries funnel data —
 * the caller falls back to the funnel-step split.
 */
export function getStrategyBudgetSplit(
  strategies: { platform: string; response_payload?: Record<string, unknown> | null }[],
  budgetShares: Record<string, number> | null,
): StrategyBudgetSplit | null {
  const platformsWithStages: { platform: string; stagePercents: Record<string, number> }[] = []
  for (const strategy of strategies ?? []) {
    const campaigns = extractFunnelCampaigns(strategy?.response_payload)
    if (!campaigns) continue
    const stagePercents: Record<string, number> = { tofu: 0, mofu: 0, bofu: 0 }
    for (const entry of campaigns) {
      if (!entry || typeof entry !== 'object') continue
      const stage = normalizeStageKey((entry as { funnel_stage?: unknown }).funnel_stage)
      if (!stage) continue
      const percent = Number((entry as { budget_percent?: unknown }).budget_percent)
      if (Number.isFinite(percent) && percent > 0) stagePercents[stage] += percent
    }
    const total = stagePercents.tofu + stagePercents.mofu + stagePercents.bofu
    if (total <= 0) continue
    // Normalize each platform plan to a 100% split before weighting.
    for (const stage of ['tofu', 'mofu', 'bofu'] as const) {
      stagePercents[stage] = (stagePercents[stage] / total) * 100
    }
    platformsWithStages.push({ platform: strategy.platform, stagePercents })
  }
  if (!platformsWithStages.length) return null
  // Platform weights: recommended shares (restricted to platforms that have
  // strategies, renormalized) or equal weights.
  let weights: number[]
  const shares = budgetShares
    ? platformsWithStages.map((p) => budgetShares[p.platform]).filter((w): w is number => typeof w === 'number' && w > 0)
    : []
  if (shares.length === platformsWithStages.length) {
    const sum = shares.reduce((a, b) => a + b, 0)
    weights = shares.map((w) => w / sum)
  } else {
    weights = platformsWithStages.map(() => 1 / platformsWithStages.length)
  }
  const byStage: Record<'tofu' | 'mofu' | 'bofu', number> = { tofu: 0, mofu: 0, bofu: 0 }
  platformsWithStages.forEach((p, i) => {
    for (const stage of ['tofu', 'mofu', 'bofu'] as const) {
      byStage[stage] += weights[i] * p.stagePercents[stage]
    }
  })
  for (const stage of ['tofu', 'mofu', 'bofu'] as const) {
    byStage[stage] = Math.round(byStage[stage] * 10) / 10
  }
  const weightSum = weights.reduce((a, b) => a + b, 0)
  const byPlatform = platformsWithStages.map((p, i) => ({
    platform: p.platform,
    share: Math.round((weights[i] / weightSum) * 1000) / 10,
  }))
  return { byStage, byPlatform }
}

// ── Target market (country/city, F19) ─────────────────────

export interface TargetMarket {
  country: string
  city: string
}

/**
 * Initial country/city for the segmentation form: prefer the structured
 * target_market persisted by a previous run; otherwise split the brand's
 * free-text location ("City, Country" — QA6-taza4: the backend already
 * pre-fills it from the brand location, e.g. "Dubai, UAE", so the form must
 * show BOTH parts). FA-07/FA-19: splitting is country-aware (alias table,
 * Persian comma supported) — the country is the last token that IS a known
 * country; a city never lands in the country field.
 *
 * QA8 (A19): a brand with no typed location still has a country — the
 * backend resolves the market from the site's domain and language
 * (`brand.detected_country`) — so the form is pre-filled instead of empty.
 */
export function resolveTargetMarket(campaign: Pick<Campaign, 'context_payload' | 'brand'> | null | undefined): TargetMarket {
  const tm = (campaign?.context_payload as { target_market?: { country?: unknown; city?: unknown } } | undefined)?.target_market
  if (tm && typeof tm === 'object') {
    return {
      country: typeof tm.country === 'string' ? tm.country : '',
      city: typeof tm.city === 'string' ? tm.city : '',
    }
  }
  const brandLocation = campaign?.brand?.location?.trim()
  if (brandLocation) {
    const split = splitLocationParts(brandLocation)
    if (split.country || split.city) return split
  }
  const resolvedCountry = (campaign?.brand as { detected_country?: string | null } | undefined)
    ?.detected_country?.trim()
  return { country: resolvedCountry || '', city: '' }
}

// ── Country-aware location splitting (FA-07/FA-19, mirrors core/utils/geo.py) ──

const COUNTRY_ALIASES: Record<string, string> = {
  uae: 'UAE', 'u.a.e': 'UAE', 'united arab emirates': 'UAE', 'امارات': 'UAE', 'امارات متحده عربی': 'UAE', 'امارات عربی': 'UAE',
  iran: 'Iran', ir: 'Iran', 'islamic republic of iran': 'Iran', 'ایران': 'Iran', 'جمهوری اسلامی ایران': 'Iran',
  'saudi arabia': 'Saudi Arabia', ksa: 'Saudi Arabia', sa: 'Saudi Arabia', 'عربستان': 'Saudi Arabia', 'عربستان سعودی': 'Saudi Arabia',
  qatar: 'Qatar', 'قطر': 'Qatar', kuwait: 'Kuwait', 'کویت': 'Kuwait', bahrain: 'Bahrain', 'بحرین': 'Bahrain',
  oman: 'Oman', 'عمان': 'Oman', turkey: 'Turkey', 'türkiye': 'Turkey', tr: 'Turkey', 'ترکیه': 'Turkey',
  usa: 'USA', us: 'USA', 'united states': 'USA', america: 'USA', uk: 'UK', 'united kingdom': 'UK', england: 'UK',
  canada: 'Canada', australia: 'Australia', germany: 'Germany', france: 'France', netherlands: 'Netherlands',
  india: 'India', pakistan: 'Pakistan', 'پاکستان': 'Pakistan',
}

/** Canonical country name for a token, or null (GCC/MENA/Dubai are NOT countries). */
function normalizeCountryToken(token: string): string | null {
  const cleaned = token.replace(/\s+/g, ' ').trim().replace(/\.+$/, '')
  if (!cleaned) return null
  return COUNTRY_ALIASES[cleaned.toLowerCase()] ?? null
}

/**
 * Split a free-text brand location into (city, country) using a country
 * alias table — never "last comma token is the country" (QA7#2:
 * "Dubai, Abu Dhabi" made Abu Dhabi the country; the Persian comma
 * "تهران، ایران" was not a separator at all). When no token is a known
 * country, the country stays empty instead of receiving a city name.
 */
export function splitLocationParts(raw: string): TargetMarket {
  const tokens = raw.split(/[,،]/).map((s) => s.trim()).filter(Boolean)
  if (!tokens.length) return { country: '', city: '' }
  let countryIndex = -1
  let country = ''
  for (let i = tokens.length - 1; i >= 0; i--) {
    const canonical = normalizeCountryToken(tokens[i])
    if (canonical) {
      country = canonical
      countryIndex = i
      break
    }
  }
  const city = tokens.find((_, index) => index !== countryIndex) ?? ''
  return { country, city }
}

/** Compose the legacy free-text location ("City, Country") kept for display. */
export function composeLocation(tm: TargetMarket): string {
  const city = tm.city.trim()
  const country = tm.country.trim()
  if (city && country) return `${city}, ${country}`
  return city || country
}

// ── Ad copy reading (F13) ─────────────────────────────────

export interface AdCopyView {
  headline: string
  body: string
  description: string
  cta: string
  framework: string
  score: number
}

/**
 * Read displayable copy off a CampaignAd's data. Key aliases across the LLM
 * providers (headline|title, body|primary_text, cta|call_to_action) are
 * resolved with the manual-edit keys FIRST: once an ad is PATCHed, its
 * primary_text key holds the newest copy while a stale body lingers.
 */
export function getAdCopy(ad: Pick<CampaignAd, 'data'>): AdCopyView {
  const d = (ad.data ?? {}) as Record<string, unknown>
  const str = (v: unknown): string => (typeof v === 'string' ? v : '')
  return {
    headline: str(d.headline) || str(d.title),
    body: str(d.primary_text) || str(d.body) || str(d.description),
    description: str(d.description),
    cta: str(d.cta) || str(d.call_to_action),
    framework: str(d.framework) || str(d.creative_framework),
    score: Number(d.score ?? d.quality_score ?? 0) || 0,
  }
}
