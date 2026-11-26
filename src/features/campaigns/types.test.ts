import { describe, it, expect } from 'vitest'
import {
  getCampaignProgress,
  campaignBudgetPlan,
  getCampaignProgressData,
  getCampaignStepCounts,
  areAllPlatformAdsComplete,
  formatCampaignBudget,
  getFunnelBudgetSplit,
  getPlatformBudgetShares,
  getStrategyBudgetSplit,
  normalizeStrategyRuns,
  ppcServiceList,
  ppcServiceDetailRows,
  resolveTargetMarket,
  splitLocationParts,
  composeLocation,
  getPpcReadyCounts,
  type Campaign,
  campaignSelectedServices,
  splitPpcServicesBySelected,
} from './types'
import { campaignProgress } from './steps'

function buildCampaign(overrides: Partial<Campaign> = {}): Campaign {
  return {
    campaign_uuid: 'test-uuid',
    brand: null,
    name: 'Test Campaign',
    status: 'in_progress',
    current_step: 'segmentation',
    language: 'en',
    total_budget: null,
    currency: 'USD',
    segmentation_completed: false,
    ppc_viability_completed: false,
    funnel_completed: false,
    content_strategy_completed: false,
    meta_ads_completed: false,
    google_ads_completed: false,
    linkedin_ads_completed: false,
    context_payload: {},
    summary: {},
    steps_count: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  } as Campaign
}

/**
 * QA8 (T33; client A36, A39): a campaign has nine steps, always the same
 * nine. The count used to depend on how many platforms were selected (six to
 * ten), so a campaign read "8/9" on one page and "9/10" on another, and an
 * open campaign could read "In progress, 100%".
 */
describe('campaign progress — nine steps, always the same nine (QA8, T33)', () => {
  const analysesDone = {
    segmentation_completed: true,
    ppc_viability_completed: true,
    funnel_completed: true,
    content_strategy_completed: true,
  }
  const twoPlatforms = {
    ...analysesDone,
    context_payload: { selected_platforms: ['meta', 'google'] },
    meta_ads_completed: true,
    google_ads_completed: true,
  }

  it('returns 0 when no steps are completed', () => {
    expect(getCampaignProgress(buildCampaign())).toBe(0)
  })

  it('keeps nine steps however many platforms the campaign runs on', () => {
    const totals = [undefined, 'meta', ['meta'], ['meta', 'google'], ['meta', 'google', 'linkedin'], '', [null, 42]].map(
      (selected) =>
        getCampaignStepCounts(
          buildCampaign({ context_payload: { selected_platforms: selected } as never }),
        ).total,
    )
    expect(totals).toEqual([9, 9, 9, 9, 9, 9, 9])
  })

  it('counts the four analyses, the platforms chosen, one ads strategy for all of them, the ads, the visuals and the review', () => {
    // Four analyses, platforms, ads strategy: six of nine.
    expect(getCampaignStepCounts(buildCampaign(twoPlatforms))).toEqual({ completed: 6, total: 9 })
    expect(
      getCampaignStepCounts(buildCampaign({ ...twoPlatforms, ad_generation_completed: true, visual_completed: true })),
    ).toEqual({ completed: 8, total: 9 })
  })

  it('the ads strategy is one step, done only when every selected platform is done', () => {
    expect(getCampaignProgressData(buildCampaign({ ...twoPlatforms, google_ads_completed: false }))).toEqual({
      completed: 5,
      total: 9,
      percent: 56,
      ready: false,
    })
    // A platform the campaign does not run on does not hold the step back.
    expect(getCampaignProgressData(buildCampaign(twoPlatforms)).completed).toBe(6)
  })

  it('never reads 100% while the campaign is open, whatever the flags say', () => {
    // Every step's work is done and an ad is approved; only the final
    // "Complete" is missing. That is "ready", not 100%.
    const data = getCampaignProgressData(
      buildCampaign({ ...twoPlatforms, ad_generation_completed: true, visual_completed: true, review_completed: true }),
    )
    expect(data).toEqual({ completed: 8, total: 9, percent: 89, ready: true })
  })

  it('reads 100% for a completed campaign, even with a flag gone stale since', () => {
    const data = getCampaignProgressData(
      buildCampaign({ ...twoPlatforms, status: 'completed', visual_completed: false }),
    )
    expect(data).toEqual({ completed: 9, total: 9, percent: 100, ready: false })
  })

  it('names the step the campaign continues with', () => {
    expect(campaignProgress(buildCampaign(analysesDone)).current).toBe('platform_selection')
    expect(campaignProgress(buildCampaign(twoPlatforms)).current).toBe('ad_generation')
    expect(campaignProgress(buildCampaign({ ...twoPlatforms, status: 'completed' })).current).toBeNull()
  })

  it("takes the server's word when the campaign carries its progress", () => {
    // The flags say one thing (an ad generated), the server another: the
    // ad was deleted after the list was loaded.
    const steps = [
      { key: 'segmentation', completed: true },
      { key: 'ppc_viability', completed: true },
      { key: 'funnel', completed: false },
      { key: 'content_strategy', completed: false },
      { key: 'platform_selection', completed: false },
      { key: 'ads_strategy', completed: false },
      { key: 'ad_generation', completed: false },
      { key: 'visual_generation', completed: false },
      { key: 'review', completed: false },
    ]
    const progress = campaignProgress(
      buildCampaign({
        segmentation_completed: true,
        ppc_viability_completed: true,
        ad_generation_completed: true,
        progress: { steps, completed: 2, total: 9, percent: 22, current: 'funnel' },
      } as never),
    )
    expect(progress.completed).toBe(2)
    expect(progress.current).toBe('funnel')
  })

  it('falls back to its own reading when the carried progress is not usable', () => {
    for (const progress of [null, {}, { steps: [] }, { steps: [{ key: 'funnel', completed: true }] }]) {
      expect(campaignProgress(buildCampaign({ ...analysesDone, progress } as never)).completed).toBe(4)
    }
  })
})
describe('areAllPlatformAdsComplete', () => {
  it('returns false when no platforms are selected', () => {
    expect(areAllPlatformAdsComplete(buildCampaign())).toBe(false)
  })

  it('returns true when every selected platform is completed', () => {
    expect(
      areAllPlatformAdsComplete(
        buildCampaign({
          context_payload: { selected_platforms: ['meta'] },
          meta_ads_completed: true,
        }),
      ),
    ).toBe(true)
  })

  it('returns false when a selected platform is not completed', () => {
    expect(
      areAllPlatformAdsComplete(
        buildCampaign({
          context_payload: { selected_platforms: ['meta', 'google'] },
          meta_ads_completed: true,
          google_ads_completed: false,
        }),
      ),
    ).toBe(false)
  })
})

describe('formatCampaignBudget (F16)', () => {
  it('returns null when no budget is set', () => {
    expect(formatCampaignBudget(buildCampaign())).toBeNull()
    expect(formatCampaignBudget(buildCampaign({ total_budget: 'not-a-number' }))).toBeNull()
  })

  it('formats amount and currency for numeric and string decimals', () => {
    expect(formatCampaignBudget(buildCampaign({ total_budget: 250 }))).toBe('USD 250')
    expect(formatCampaignBudget(buildCampaign({ total_budget: '250', currency: 'AED' }))).toBe('AED 250')
  })

  it('falls back to USD when currency is blank', () => {
    expect(formatCampaignBudget(buildCampaign({ total_budget: 250, currency: '' }))).toBe('USD 250')
  })
})

describe('getFunnelBudgetSplit (F16)', () => {
  const funnelSummary = {
    tofu_budget_percentage: 40,
    mofu_budget_percentage: 35,
    bofu_budget_percentage: 25,
  }

  it('returns null when the funnel step produced no split', () => {
    expect(getFunnelBudgetSplit(buildCampaign())).toBeNull()
    expect(getFunnelBudgetSplit(buildCampaign({ summary: { funnel: {} } }))).toBeNull()
  })

  it('computes per-stage amounts from total_budget × percent', () => {
    const split = getFunnelBudgetSplit(
      buildCampaign({ total_budget: 1000, summary: { funnel: funnelSummary } }),
    )
    expect(split).not.toBeNull()
    expect(split!.tofu).toEqual({ percent: 40, amount: 400 })
    expect(split!.mofu).toEqual({ percent: 35, amount: 350 })
    expect(split!.bofu).toEqual({ percent: 25, amount: 250 })
  })

  it('returns percents with null amounts when no budget is set', () => {
    const split = getFunnelBudgetSplit(buildCampaign({ summary: { funnel: funnelSummary } }))
    expect(split!.tofu).toEqual({ percent: 40, amount: null })
    expect(split!.bofu).toEqual({ percent: 25, amount: null })
  })

  it('treats a missing stage percent as 0', () => {
    const split = getFunnelBudgetSplit(
      buildCampaign({
        total_budget: 200,
        summary: { funnel: { tofu_budget_percentage: 50, mofu_budget_percentage: 50 } },
      }),
    )
    expect(split!.bofu).toEqual({ percent: 0, amount: 0 })
  })
})

describe('resolveTargetMarket (F19)', () => {
  it('returns empty strings when nothing is known', () => {
    expect(resolveTargetMarket(buildCampaign())).toEqual({ country: '', city: '' })
    expect(resolveTargetMarket(null)).toEqual({ country: '', city: '' })
  })

  it('prefers the persisted context_payload.target_market', () => {
    expect(
      resolveTargetMarket(
        buildCampaign({
          brand: { brand_uuid: 'b1', company_name: 'L', website_url: '', location: 'Germany', selected_industry: null },
          context_payload: { target_market: { country: 'Oman', city: 'Muscat' } },
        }),
      ),
    ).toEqual({ country: 'Oman', city: 'Muscat' })
  })

  it('splits the brand free-text location into city + country (QA6-taza4)', () => {
    expect(
      resolveTargetMarket(
        buildCampaign({
          brand: { brand_uuid: 'b1', company_name: 'L', website_url: '', location: 'Dubai, UAE', selected_industry: null },
        }),
      ),
    ).toEqual({ country: 'UAE', city: 'Dubai' })
    expect(
      resolveTargetMarket(
        buildCampaign({
          brand: { brand_uuid: 'b1', company_name: 'L', website_url: '', location: 'Dubai, United Arab Emirates', selected_industry: null },
        }),
      ),
    ).toEqual({ country: 'UAE', city: 'Dubai' })
  })

  it('seeds only the city for a single-token brand location (QA6-taza4)', () => {
    expect(
      resolveTargetMarket(
        buildCampaign({
          brand: { brand_uuid: 'b1', company_name: 'L', website_url: '', location: 'Dubai', selected_industry: null },
        }),
      ),
    ).toEqual({ country: '', city: 'Dubai' })
    expect(
      resolveTargetMarket(
        buildCampaign({
          brand: { brand_uuid: 'b1', company_name: 'L', website_url: '', location: 'Narnia', selected_industry: null },
        }),
      ),
    ).toEqual({ country: '', city: 'Narnia' })
  })
})

describe('composeLocation (F19)', () => {
  it('composes "City, Country" when both are set', () => {
    expect(composeLocation({ country: 'Oman', city: 'Muscat' })).toBe('Muscat, Oman')
  })

  it('falls back to whichever part exists', () => {
    expect(composeLocation({ country: 'Oman', city: '' })).toBe('Oman')
    expect(composeLocation({ country: '', city: 'Muscat' })).toBe('Muscat')
    expect(composeLocation({ country: '', city: '' })).toBe('')
  })
})

describe('funnel additive field readers (QA round 3)', () => {
  it('readFunnelTextField accepts strings and { text } objects, null otherwise', async () => {
    const { readFunnelTextField } = await import('./types')
    expect(readFunnelTextField('Start free trial')).toBe('Start free trial')
    expect(readFunnelTextField({ text: 'Book a demo' })).toBe('Book a demo')
    expect(readFunnelTextField({ value: 'Book a demo' })).toBe('Book a demo')
    expect(readFunnelTextField('')).toBeNull()
    expect(readFunnelTextField('   ')).toBeNull()
    expect(readFunnelTextField(undefined)).toBeNull()
    expect(readFunnelTextField({ other: 1 })).toBeNull()
    expect(readFunnelTextField(42)).toBeNull()
  })

  it('readFunnelBudgetShare accepts 0-100 numbers/strings, null otherwise', async () => {
    const { readFunnelBudgetShare } = await import('./types')
    expect(readFunnelBudgetShare(30)).toBe(30)
    expect(readFunnelBudgetShare(0)).toBe(0)
    expect(readFunnelBudgetShare('45')).toBe(45)
    expect(readFunnelBudgetShare(-1)).toBeNull()
    expect(readFunnelBudgetShare(101)).toBeNull()
    expect(readFunnelBudgetShare('abc')).toBeNull()
    expect(readFunnelBudgetShare(null)).toBeNull()
    expect(readFunnelBudgetShare(undefined)).toBeNull()
  })
})

// ── Selected-only primary service cards (QA round 3 fix 4) ──
describe('campaignSelectedServices + splitPpcServicesBySelected (QA r3 fix 4)', () => {
  const rows = [
    { service: 'Implants', bpc_score: 72 },
    { service: 'Landing Pages', bpc_score: 40 },
    { service: 'Consulting', bpc_score: 55 },
  ]
  it('reads the trimmed selected_services list from context_payload', () => {
    expect(campaignSelectedServices({ context_payload: { selected_services: [' Implants ', 'Consulting', 42, null] } }))
      .toEqual(['Implants', 'Consulting'])
    expect(campaignSelectedServices({ context_payload: {} })).toEqual([])
    expect(campaignSelectedServices(null)).toEqual([])
  })
  it('makes the selected services the primary cards, case-insensitive on name', () => {
    const { primary, others } = splitPpcServicesBySelected(rows, ['implants', 'Consulting'])
    expect(primary.map((r) => r.service)).toEqual(['Implants', 'Consulting'])
    expect(others.map((r) => r.service)).toEqual(['Landing Pages'])
  })
  it('keeps unmatched selections as name-only primary cards', () => {
    const { primary, others } = splitPpcServicesBySelected(rows, ['Whitening'])
    expect(primary).toEqual([{ name: 'Whitening' }])
    expect(others).toHaveLength(3)
  })
  it('returns everything as primary (nothing collapsed) with no selection', () => {
    const { primary, others } = splitPpcServicesBySelected(rows, [])
    expect(primary).toBe(rows)
    expect(others).toEqual([])
  })
})

// ── PPC service budget share (QA4-img14) ──
describe('ppcServiceList budget share (QA4-img14)', () => {
  it('attaches the normalized budgetShare from budget_share and the budget_share_percent alias', () => {
    const rows = ppcServiceList({
      brand_trust_analysis: {
        services_bpc_scores: [
          { service: 'Implants', bpc_score: 72, budget_share: 23 },
          { service: 'Whitening', bpc_score: 55, budget_share_percent: '45.5' },
        ],
      },
    })
    expect(rows.map((r) => r.budgetShare)).toEqual([23, 45.5])
  })

  it('omits budgetShare when no share key is present or the value is invalid', () => {
    const rows = ppcServiceList({
      brand_trust_analysis: {
        services_bpc_scores: [{ service: 'A' }, { service: 'B', budget_share: 140 }],
      },
    })
    expect(rows.map((r) => r.budgetShare)).toEqual([undefined, undefined])
  })

  it('keeps a blueprint budget_share after merging and still shows a 0 share', () => {
    const rows = ppcServiceList({
      brand_trust_analysis: {
        services_bpc_scores: [{ service: 'Implants' }, { service: 'Consulting', budget_share: 0 }],
      },
      strategic_prioritization: {
        ppc_blueprints: [{ service: 'Implants', budget_share: 30, key_risk: 'High CPC' }],
      },
    })
    expect(rows.map((r) => r.budgetShare)).toEqual([30, 0])
  })
})

describe('ppcServiceDetailRows budget share (QA4-img14)', () => {
  it('adds a localized budget-share row right after the budget row', () => {
    const rows = ppcServiceDetailRows({ budget_allocation: '60% of budget', budget_share: 23 })
    const labels = rows.map((r) => r.labelKey)
    expect(labels).toContain('ppc.budgetShareRow')
    expect(labels.indexOf('ppc.budgetShareRow')).toBe(labels.indexOf('ppc.detail.budget') + 1)
    expect(rows[labels.indexOf('ppc.budgetShareRow')].text).toBe('23%')
  })

  it('adds no budget-share row when the service has no share', () => {
    const rows = ppcServiceDetailRows({ budget_allocation: '60%' })
    expect(rows.map((r) => r.labelKey)).not.toContain('ppc.budgetShareRow')
  })
})

// ── Strategy budget split payload tolerance (QA4-img27) ──
describe('getStrategyBudgetSplit payload tolerance (QA4-img27)', () => {
  const funnel = [
    { funnel_stage: 'TOFU', budget_percent: 40 },
    { funnel_stage: 'MOFU', budget_percent: 35 },
    { funnel_stage: 'BOFU', budget_percent: 25 },
  ]
  const expected = {
    byStage: { tofu: 40, mofu: 35, bofu: 25 },
    byPlatform: [{ platform: 'meta', share: 100 }],
  }

  it('reads funnel_campaigns directly off response_payload', () => {
    expect(
      getStrategyBudgetSplit([{ platform: 'meta', response_payload: { funnel_campaigns: funnel } }], null),
    ).toEqual(expected)
  })

  it('reads funnel_campaigns nested under response_payload.data', () => {
    expect(
      getStrategyBudgetSplit([{ platform: 'meta', response_payload: { data: { funnel_campaigns: funnel } } }], null),
    ).toEqual(expected)
  })

  it('weights stages by the recommended budget_share map (casing-tolerant stages)', () => {
    const campaign = buildCampaign({
      context_payload: { platform_recommendations: { budget_share: { meta: 60, google: 40 } } },
    })
    const split = getStrategyBudgetSplit(
      [
        {
          platform: 'meta',
          response_payload: {
            funnel_campaigns: [
              { funnel_stage: 'TOFU', budget_percent: 20 },
              { funnel_stage: 'MOFU', budget_percent: 17 },
              { funnel_stage: 'BoFu', budget_percent: 63 },
            ],
          },
        },
        {
          platform: 'google',
          response_payload: {
            data: {
              funnel_campaigns: [
                { funnel_stage: 'TOFU', budget_percent: 15 },
                { funnel_stage: 'MOFU', budget_percent: 20 },
                { funnel_stage: 'BoFu', budget_percent: 65 },
              ],
            },
          },
        },
      ],
      getPlatformBudgetShares(campaign),
    )
    expect(split).not.toBeNull()
    expect(split!.byStage.bofu).toBe(63.8) // 0.6 × 63 + 0.4 × 65
    expect(split!.byPlatform).toHaveLength(2)
    expect(split!.byPlatform).toEqual([
      { platform: 'meta', share: 60 },
      { platform: 'google', share: 40 },
    ])
  })

  it('returns null when no strategy carries funnel data', () => {
    expect(getStrategyBudgetSplit([], null)).toBeNull()
    expect(getStrategyBudgetSplit([{ platform: 'meta', response_payload: {} }], null)).toBeNull()
    expect(
      getStrategyBudgetSplit([{ platform: 'meta', response_payload: { data: { campaign_overview: {} } } }], null),
    ).toBeNull()
  })
})

// ── Consistent PPC Ready counts (QA6-photo14, FE side) ──
describe('getPpcReadyCounts (QA6-photo14)', () => {
  const analyzedPayload = {
    brand_trust_analysis: {
      services_bpc_scores: [
        { service: 'Gold Course' },
        { service: 'Platinum Course' },
        { service: 'Driving Lessons' },
        { service: 'Theory Test Prep' },
      ],
    },
  }

  it('derives numerator AND denominator from the same run payload (no "4 of 2")', () => {
    // The stale summary says services_count=2 (the selected services) while
    // the run actually analyzed 4 — the counter must read "4 of 4".
    const counts = getPpcReadyCounts(
      { ppc_ready_services: 4, services_count: 2 },
      analyzedPayload,
    )
    expect(counts).toEqual({ ready: 4, analyzed: 4 })
  })

  it('falls back to the summary count when the step payload has no service list', () => {
    const counts = getPpcReadyCounts({ ppc_ready_services: 2, services_count: 3 }, null)
    expect(counts).toEqual({ ready: 2, analyzed: 3 })
    expect(getPpcReadyCounts(null, null)).toEqual({ ready: 0, analyzed: 0 })
  })
})

// ── Tolerant ads-strategy normalizer (QA5-img27) ──
describe('normalizeStrategyRuns (QA5-img27)', () => {
  // The REAL backend GET /campaigns/{uuid}/ads-strategy/ response: a bare
  // array of CampaignStep rows — no {strategies} envelope, no platform field.
  const bareBackendSteps = [
    {
      campaign_step_uuid: 's1',
      campaign: 'c1',
      step_type: 'meta_ads',
      status: 'completed',
      request_payload: {},
      input_snapshot: {},
      response_payload: {
        success: true,
        data: {
          funnel_campaigns: [
            { funnel_stage: 'TOFU', budget_percent: 20 },
            { funnel_stage: 'MOFU', budget_percent: 10 },
            { funnel_stage: 'BOFU', budget_percent: 70 },
          ],
        },
      },
      summary: {},
      started_at: null,
      completed_at: '2026-01-01T00:00:00Z',
      error_message: null,
      created_at: '',
      updated_at: '',
    },
    {
      campaign_step_uuid: 's2',
      campaign: 'c1',
      step_type: 'google_ads',
      status: 'completed',
      request_payload: {},
      input_snapshot: {},
      response_payload: {
        success: true,
        data: {
          funnel_campaigns: [
            { funnel_stage: 'TOFU', budget_percent: 20 },
            { funnel_stage: 'MOFU', budget_percent: 15 },
            { funnel_stage: 'BOFU', budget_percent: 65 },
          ],
        },
      },
      summary: {},
      started_at: null,
      completed_at: '2026-01-01T00:00:00Z',
      error_message: null,
      created_at: '',
      updated_at: '',
    },
    {
      campaign_step_uuid: 's3',
      campaign: 'c1',
      step_type: 'segmentation',
      status: 'completed',
      response_payload: {},
    },
  ]

  it('derives the platform from step_type on the bare backend array and skips non-ad steps', () => {
    const runs = normalizeStrategyRuns(bareBackendSteps)
    expect(runs.map((r) => r.platform)).toEqual(['meta', 'google'])
    expect(runs[0].status).toBe('completed')
    expect(runs[0].response_payload).toBe(bareBackendSteps[0].response_payload)
  })

  it('reads the documented {strategies:[…]} envelope, flat and nested {step:{response_payload}} rows', () => {
    const flat = normalizeStrategyRuns({
      success: true,
      strategies: [
        { platform: 'meta', status: 'completed', response_payload: { funnel_campaigns: [] } },
        { step_type: 'linkedin_ads', step: { response_payload: { data: { funnel_campaigns: [] } } } },
      ],
    })
    expect(flat).toEqual([
      { platform: 'meta', status: 'completed', response_payload: { funnel_campaigns: [] } },
      { platform: 'linkedin', status: undefined, response_payload: { data: { funnel_campaigns: [] } } },
    ])
  })

  it('returns [] for null/undefined and unrecognized shapes', () => {
    expect(normalizeStrategyRuns(null)).toEqual([])
    expect(normalizeStrategyRuns(undefined)).toEqual([])
    expect(normalizeStrategyRuns({ success: true })).toEqual([])
    expect(normalizeStrategyRuns('nope')).toEqual([])
  })

  it('feeds getStrategyBudgetSplit from the bare backend array: bofu ≈ 67 and byPlatform present', () => {
    const runs = normalizeStrategyRuns(bareBackendSteps)
    const split = getStrategyBudgetSplit(runs, { meta: 45, google: 55 })
    expect(split).not.toBeNull()
    // 0.45 × meta(BoFu 70) + 0.55 × google(BoFu 65) = 67.25 ≈ 67.
    expect(split!.byStage.bofu).toBeCloseTo(67, 0)
    expect(split!.byPlatform).toEqual([
      { platform: 'meta', share: 45 },
      { platform: 'google', share: 55 },
    ])
  })
})

describe('splitLocationParts — FA-07/FA-19 country-aware splitting', () => {
  it('never turns a city into the country (QA7#2: Dubai Driving Center)', () => {
    expect(splitLocationParts('Dubai, Abu Dhabi')).toEqual({ country: '', city: 'Dubai' })
  })

  it('drops non-country market labels (GCC) and finds the real country', () => {
    expect(splitLocationParts('Dubai, Uae, Abu Dhabi, Gcc')).toEqual({ country: 'UAE', city: 'Dubai' })
    expect(splitLocationParts('Dubai, GCC')).toEqual({ country: '', city: 'Dubai' })
  })

  it('supports the Persian comma and Persian country name', () => {
    expect(splitLocationParts('تهران، ایران')).toEqual({ country: 'Iran', city: 'تهران' })
  })

  it('canonicalizes common aliases', () => {
    expect(splitLocationParts('Dubai, United Arab Emirates')).toEqual({ country: 'UAE', city: 'Dubai' })
    expect(splitLocationParts('Tehran, IR')).toEqual({ country: 'Iran', city: 'Tehran' })
  })
})

describe('resolveTargetMarket — brand without a typed location (QA8, A19)', () => {
  it('takes the country the backend resolved for the brand', () => {
    const campaign = buildCampaign({
      brand: {
        brand_uuid: 'b1',
        company_name: 'L',
        website_url: 'https://mahaksoft.com',
        location: '',
        selected_industry: null,
        detected_country: 'Iran',
        detected_currency: 'IRT',
      } as never,
    })
    expect(resolveTargetMarket(campaign)).toEqual({ country: 'Iran', city: '' })
  })

  it('still prefers what the location text says', () => {
    const campaign = buildCampaign({
      brand: {
        brand_uuid: 'b1',
        company_name: 'L',
        website_url: 'https://example.ae',
        location: 'Dubai, UAE',
        selected_industry: null,
        detected_country: 'Iran',
      } as never,
    })
    expect(resolveTargetMarket(campaign)).toEqual({ country: 'UAE', city: 'Dubai' })
  })

  it('stays empty when nothing is known', () => {
    const campaign = buildCampaign({
      brand: { brand_uuid: 'b1', company_name: 'L', website_url: 'https://example.com', location: '', selected_industry: null, detected_country: null } as never,
    })
    expect(resolveTargetMarket(campaign)).toEqual({ country: '', city: '' })
  })
})

/**
 * QA8 (T34; client A23, A60, A62): the campaign's budget plan. The server
 * makes it; for a payload from before the field existed the same rule is
 * applied here. The cases are the server's own tests, so both sides read one
 * plan alike.
 */
describe('campaignBudgetPlan (QA8, T34)', () => {
  const rec = (...items: Array<[string, number, number?]>) => ({
    platform_recommendations: { recommendations: items.map(([platform, suitability_score, budget_share]) => ({ platform, suitability_score, budget_share })) },
  })

  function platforms(selected: string[], context: Record<string, unknown>, total: number | null = 1000) {
    const plan = campaignBudgetPlan(buildCampaign({ total_budget: total, context_payload: { selected_platforms: selected, ...context } as never }))
    return { plan, shares: Object.fromEntries(plan!.platforms.map((p) => [p.platform, p.percent])) }
  }

  it('weights the selected platforms by suitability score', () => {
    const { shares, plan } = platforms(['google', 'meta'], rec(['google', 86], ['meta', 64], ['linkedin', 79]))
    expect(shares).toEqual({ google: 58, meta: 42 })
    expect(plan!.platforms.map((p) => p.amount)).toEqual([580, 420])
  })

  it('selecting what was recommended gives the recommendation’s own split', () => {
    const recommendation = rec(['google', 88, 55], ['meta', 72, 45], ['linkedin', 35])
    expect(platforms(['google', 'meta'], recommendation).shares).toEqual({ google: 55, meta: 45 })
    expect(platforms(['meta', 'linkedin'], recommendation).shares).toEqual({ meta: 68, linkedin: 32 })
  })

  it('a single platform has the whole budget; an unscored one takes the mean', () => {
    expect(platforms(['meta'], rec(['google', 86], ['meta', 64])).shares).toEqual({ meta: 100 })
    expect(platforms(['google', 'meta'], rec(['google', 80])).shares).toEqual({ google: 50, meta: 50 })
  })

  it('a result that kept no score is weighted by its recorded share, else evenly', () => {
    expect(platforms(['google', 'meta'], rec(['google', 0, 53], ['meta', 0, 47])).shares).toEqual({ google: 53, meta: 47 })
    // An older result kept its split as a map.
    expect(platforms(['google', 'meta'], { platform_recommendations: { budget_share: { google: 57, meta: 43 } } }).shares).toEqual({ google: 57, meta: 43 })
    expect(platforms(['google', 'meta', 'linkedin'], {}).shares).toEqual({ meta: 34, google: 33, linkedin: 33 })
  })

  it('no selection, or a selection of names that are not platforms, is no plan for platforms', () => {
    expect(platforms([], {}).plan!.platforms).toEqual([])
    expect(platforms(['tiktok', ''], rec(['meta', 64])).plan!.platforms).toEqual([])
    // The platform's name is read without regard to case, as the server reads it.
    expect(platforms(['Meta'], rec(['meta', 64])).shares).toEqual({ meta: 100 })
  })

  it('stages are the funnel step’s split, made to sum to 100', () => {
    const stages = (funnel: Record<string, number>, total: number | null = 1000) =>
      campaignBudgetPlan(buildCampaign({ total_budget: total, summary: { funnel } }))!.stages
    expect(stages({ tofu_budget_percentage: 25, mofu_budget_percentage: 25, bofu_budget_percentage: 50 })).toEqual([
      { stage: 'tofu', percent: 25, amount: 250 },
      { stage: 'mofu', percent: 25, amount: 250 },
      { stage: 'bofu', percent: 50, amount: 500 },
    ])
    expect(stages({ tofu_budget_percentage: 2, mofu_budget_percentage: 3, bofu_budget_percentage: 5 }).map((s) => s.percent)).toEqual([20, 30, 50])
    expect(stages({ mofu_budget_percentage: 40, bofu_budget_percentage: 40 }).map((s) => [s.stage, s.percent])).toEqual([['mofu', 50], ['bofu', 50]])
    expect(stages({}, null)).toEqual([])
  })

  it('without a budget the shares stand and the amounts are absent', () => {
    const plan = campaignBudgetPlan(buildCampaign({ total_budget: null, context_payload: { selected_platforms: ['meta'] } }))
    expect(plan!.platforms).toEqual([{ platform: 'meta', percent: 100, amount: null }])
    expect(plan!.total_budget).toBeNull()
  })

  it("takes the server's plan over its own reading", () => {
    const carried = {
      total_budget: 1000,
      currency: 'USD',
      platforms: [{ platform: 'meta', percent: 20, amount: 200 }],
      stages: [{ stage: 'tofu', percent: 100, amount: 1000 }],
    }
    expect(campaignBudgetPlan(buildCampaign({ context_payload: { selected_platforms: ['google'] } as never, budget_plan: carried } as never))).toEqual(carried)
    // A plan it cannot read is ignored.
    for (const budget_plan of [null, {}, { platforms: 'no' }, { platforms: [{ platform: 'meta' }] }]) {
      expect(campaignBudgetPlan(buildCampaign({ context_payload: { selected_platforms: ['google'], budget_plan } as never }))!.platforms).toEqual([
        { platform: 'google', percent: 100, amount: null },
      ])
    }
  })
})
