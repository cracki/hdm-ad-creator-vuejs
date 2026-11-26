/**
 * The steps of a campaign, defined once (QA8, T33; client A36, A37, A39).
 *
 * The campaign had four answers to "how many steps, which are done": the
 * detail page counted 9, the cards counted between 6 and 10 depending on how
 * many platforms were selected, an old wizard counted 10, and the backend
 * counted stored runs. A campaign read "8/9" on one page and "9/10" on the
 * next, and a card could show "In progress, 100%".
 *
 * The server computes the progress (`CampaignSerializer.progress`); every
 * page reads it through `campaignProgress`. The derivation here is the same
 * rule, for a payload from before the field existed.
 */
import { useI18n } from '@/shared/utils/i18n'
import { formatNumber } from '@/shared/utils/format'
import type { TKey } from '@/shared/utils/translations'
import type { Campaign } from './types'

export type CampaignStepKey =
  | 'segmentation'
  | 'ppc_viability'
  | 'funnel'
  | 'content_strategy'
  | 'platform_selection'
  | 'ads_strategy'
  | 'ad_generation'
  | 'visual_generation'
  | 'review'

export interface CampaignStepDef {
  key: CampaignStepKey
  /** Translation key of the step's name, wherever the step is named. */
  labelKey: TKey
  /** Last path segment of the step's page, under /campaigns/:campaignUuid/. */
  route: string
}

export const CAMPAIGN_STEPS: readonly CampaignStepDef[] = [
  { key: 'segmentation', labelKey: 'campaign.step.segmentation', route: 'segmentation' },
  { key: 'ppc_viability', labelKey: 'campaign.step.ppc_viability', route: 'ppc-viability' },
  { key: 'funnel', labelKey: 'campaign.step.funnel', route: 'funnel' },
  { key: 'content_strategy', labelKey: 'campaign.step.content_strategy', route: 'content' },
  { key: 'platform_selection', labelKey: 'campaign.step.platform_selection', route: 'platform' },
  { key: 'ads_strategy', labelKey: 'campaign.step.ads_strategy', route: 'ads-strategy' },
  { key: 'ad_generation', labelKey: 'campaign.step.ad_generation', route: 'generate-ads' },
  { key: 'visual_generation', labelKey: 'campaign.step.visual_generation', route: 'visuals' },
  { key: 'review', labelKey: 'campaign.step.review', route: 'review' },
]

export const CAMPAIGN_STEP_COUNT = CAMPAIGN_STEPS.length

export interface CampaignStepState {
  key: CampaignStepKey
  completed: boolean
}

export interface CampaignProgress {
  steps: CampaignStepState[]
  completed: number
  total: number
  /** 0–100. It reaches 100 only for a completed campaign. */
  percent: number
  /** The first step not done yet — where the campaign stands; null when all are done. */
  current: CampaignStepKey | null
}

const STEP_KEYS = new Set<string>(CAMPAIGN_STEPS.map((step) => step.key))

export function isCampaignStepKey(value: unknown): value is CampaignStepKey {
  return typeof value === 'string' && STEP_KEYS.has(value)
}

export function campaignStep(key: CampaignStepKey): CampaignStepDef {
  return CAMPAIGN_STEPS.find((step) => step.key === key)!
}

/** The step's name in the panel language. */
export function campaignStepName(key: CampaignStepKey | null | undefined): string {
  return key ? useI18n().t(campaignStep(key).labelKey) : ''
}

// How the server itself refers to a step: the key of the four analysis steps,
// and the two outputs it names without "_generation" (a completion error's
// `missing` list).
const SERVER_STEP_KEYS: Record<string, CampaignStepKey> = {
  segmentation: 'segmentation',
  ppc_viability: 'ppc_viability',
  funnel: 'funnel',
  content_strategy: 'content_strategy',
  ad_generation: 'ad_generation',
  visual: 'visual_generation',
  visual_generation: 'visual_generation',
  review: 'review',
}
// A platform's ads step is named by the server per platform.
const SERVER_PLATFORM_STEPS: Record<string, TKey> = {
  meta_ads: 'steps.meta_ads',
  google_ads: 'steps.google_ads',
  linkedin_ads: 'steps.linkedin_ads',
}

/**
 * The name of a step the server refers to by its own key (a completion
 * error's `missing` list), in the panel language; an unknown key as is.
 */
export function campaignStepNameFor(serverKey: string): string {
  const step = SERVER_STEP_KEYS[serverKey]
  if (step) return campaignStepName(step)
  const platformStep = SERVER_PLATFORM_STEPS[serverKey]
  return platformStep ? useI18n().t(platformStep) : serverKey
}

/** "Step 3 / 9" in the panel's digits, for the header of a step's page. */
export function campaignStepBadge(key: CampaignStepKey): string {
  const { t, lang } = useI18n()
  return `${t('smart.stepOf')} ${formatNumber(campaignStepIndex(key), lang.value)} / ${formatNumber(CAMPAIGN_STEP_COUNT, lang.value)}`
}

/** 1-based position of the step ("step 3 of 9"). */
export function campaignStepIndex(key: CampaignStepKey): number {
  return CAMPAIGN_STEPS.findIndex((step) => step.key === key) + 1
}

export function campaignStepPath(campaignUuid: string, key: CampaignStepKey): string {
  return `/campaigns/${campaignUuid}/${campaignStep(key).route}`
}

function selectedPlatforms(campaign: Campaign): string[] {
  const raw = (campaign.context_payload as { selected_platforms?: unknown } | undefined)?.selected_platforms
  return Array.isArray(raw)
    ? raw.filter((p): p is string => typeof p === 'string' && !!p.trim())
    : []
}

/**
 * The same rule the server applies. One step covers the ads strategy of
 * every selected platform, so the total does not move when a platform is
 * added. The last step is done when the campaign is completed, which is
 * what makes an open campaign read at most 8 of 9.
 */
export function deriveCampaignProgress(campaign: Campaign): CampaignProgress {
  const platforms = selectedPlatforms(campaign)
  const adsStrategyDone =
    platforms.length > 0 &&
    platforms.every((p) => campaign[`${p}_ads_completed` as keyof Campaign] === true)
  const completed = campaign.status === 'completed'
  const done: Record<CampaignStepKey, boolean> = {
    segmentation: campaign.segmentation_completed === true,
    ppc_viability: campaign.ppc_viability_completed === true,
    funnel: campaign.funnel_completed === true,
    content_strategy: campaign.content_strategy_completed === true,
    platform_selection: platforms.length > 0,
    ads_strategy: adsStrategyDone,
    ad_generation: campaign.ad_generation_completed === true,
    visual_generation: campaign.visual_completed === true,
    review: completed,
  }
  // A completed campaign is whole: a flag gone stale since (an ad deleted, a
  // visual removed) must not pull it back below 100%.
  const steps = CAMPAIGN_STEPS.map(({ key }) => ({ key, completed: completed || done[key] }))
  return finish(steps)
}

function finish(steps: CampaignStepState[]): CampaignProgress {
  const completed = steps.filter((step) => step.completed).length
  return {
    steps,
    completed,
    total: CAMPAIGN_STEP_COUNT,
    percent: Math.round((completed / CAMPAIGN_STEP_COUNT) * 100),
    current: steps.find((step) => !step.completed)?.key ?? null,
  }
}

function serverProgress(value: unknown): CampaignProgress | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as { steps?: unknown }
  if (!Array.isArray(raw.steps) || raw.steps.length !== CAMPAIGN_STEP_COUNT) return null
  const states: CampaignStepState[] = []
  for (const step of CAMPAIGN_STEPS) {
    const match = (raw.steps as unknown[]).find(
      (item) => item && typeof item === 'object' && (item as { key?: unknown }).key === step.key,
    )
    if (!match) return null
    states.push({ key: step.key, completed: (match as { completed?: unknown }).completed === true })
  }
  return finish(states)
}

/** Where the campaign stands: the server's word when it gives one. */
export function campaignProgress(campaign: Campaign | null | undefined): CampaignProgress {
  if (!campaign) {
    return finish(CAMPAIGN_STEPS.map(({ key }) => ({ key, completed: false })))
  }
  return serverProgress((campaign as { progress?: unknown }).progress) ?? deriveCampaignProgress(campaign)
}
