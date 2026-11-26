import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createRouter, createMemoryHistory, type Router } from 'vue-router'
import { ref } from 'vue'
import CampaignReviewView from './CampaignReviewView.vue'
import { useI18n } from '@/shared/utils/i18n'
import type { Campaign } from '../types'

vi.mock('@/features/campaigns/queries', () => ({
  useCampaign: vi.fn(),
  useCampaignAds: vi.fn(),
  useCampaignVisuals: vi.fn(),
  useCompleteCampaign: vi.fn(),
  useAdsStrategy: vi.fn(),
  useReviewAd: vi.fn(),
  usePatchAd: vi.fn(),
  useRefineAd: vi.fn(),
}))

// AiLoadingAnimation pulls in lottie-web, which crashes at import time in jsdom
vi.mock('@/shared/components/AiLoadingAnimation.vue', () => ({
  default: { name: 'AiLoadingAnimation', template: '<div />' },
}))

import { useCampaign, useCampaignAds, useCampaignVisuals, useCompleteCampaign, useAdsStrategy, useReviewAd, usePatchAd, useRefineAd } from '../queries'
import type { CampaignAd, GeneratedVisual } from '../types'

function fakeMutation() {
  return { isPending: ref(false), mutate: vi.fn() } as never
}

const mutateAsync = vi.fn()

function buildAd(overrides: Partial<CampaignAd> = {}): CampaignAd {
  return {
    campaign_ad_uuid: 'ad-1',
    campaign: 'c1',
    platform: 'meta',
    funnel_stage: 'TOFU',
    persona: 'Anna',
    funnel_context: {},
    data: { headline: 'H', body: 'B', cta: 'Shop Now' },
    review_status: null,
    reject_reason: null,
    reviewed_at: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  } as CampaignAd
}

function buildCampaign(overrides: Partial<Campaign> = {}): Campaign {
  return {
    campaign_uuid: 'c1',
    brand: {
      brand_uuid: 'b1',
      company_name: 'Lumen',
      website_url: 'https://lumen.test',
      location: null,
      selected_industry: { industry_uuid: 'i1', name: 'Skincare' },
    },
    name: 'Summer Launch',
    status: 'in_progress',
    current_step: 'review',
    language: 'en',
    total_budget: 1000,
    currency: 'USD',
    segmentation_completed: true,
    ppc_viability_completed: true,
    funnel_completed: true,
    content_strategy_completed: true,
    meta_ads_completed: true,
    google_ads_completed: false,
    linkedin_ads_completed: false,
    context_payload: { selected_platforms: ['meta'] },
    summary: {
      funnel: {
        tofu_budget_percentage: 40,
        mofu_budget_percentage: 35,
        bofu_budget_percentage: 25,
      },
    },
    steps_count: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  } as Campaign
}

/** A campaign at its last step: every step's work is done and an ad is approved. */
function buildReadyCampaign(overrides: Partial<Campaign> = {}): Campaign {
  return buildCampaign({
    ad_generation_completed: true,
    visual_completed: true,
    review_completed: true,
    ...overrides,
  } as Partial<Campaign>)
}

let router: Router

async function mountView(): Promise<VueWrapper> {
  const wrapper = mount(CampaignReviewView, {
    global: {
      plugins: [router],
      stubs: { Topbar: true, StepExportButton: true, AiLoadingAnimation: true },
    },
  })
  await flushPromises()
  return wrapper
}

describe('CampaignReviewView — total budget + funnel split (F16)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: CampaignReviewView },
        { path: '/campaigns', component: { template: '<div />' } },
        { path: '/campaigns/:campaignUuid/review', component: CampaignReviewView },
      ],
    })
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(buildReadyCampaign()),
      isLoading: ref(false),
    } as never)
    vi.mocked(useCompleteCampaign).mockReturnValue({ mutateAsync } as never)
    vi.mocked(useCampaignAds).mockReturnValue({
      data: ref({ success: true, ads: [] }),
    } as never)
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({ success: true, results: [] }),
    } as never)
    vi.mocked(useAdsStrategy).mockReturnValue({
      data: ref({ success: true, strategies: [] }),
    } as never)
    vi.mocked(useReviewAd).mockReturnValue(fakeMutation())
    vi.mocked(usePatchAd).mockReturnValue(fakeMutation())
    vi.mocked(useRefineAd).mockReturnValue(fakeMutation())
  })

  it('shows the total budget with currency', async () => {
    const wrapper = await mountView()
    // Amount formatting is locale-dependent; assert on the currency code and
    // that some digits render.
    const text = wrapper.find('[data-testid="total-budget-value"]').text()
    expect(text).toContain('USD')
    expect(text).toMatch(/\d/)
  })

  it('shows the per-stage split as percent and computed amounts (total × %)', async () => {
    const wrapper = await mountView()
    expect(wrapper.find('[data-testid="budget-plan"]').exists()).toBe(true)
    // 1000 × 40% / 35% / 25% — chosen so no locale grouping separators appear
    expect(wrapper.find('[data-testid="budget-split-tofu"]').text()).toBe('40% · 400')
    expect(wrapper.find('[data-testid="budget-split-mofu"]').text()).toBe('35% · 350')
    expect(wrapper.find('[data-testid="budget-split-bofu"]').text()).toBe('25% · 250')
  })

  it('without a budget the plan gives the shares and no amounts', async () => {
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(
        buildCampaign({ total_budget: null, summary: {} }),
      ),
      isLoading: ref(false),
    } as never)
    const wrapper = await mountView()
    expect(wrapper.find('[data-testid="total-budget-value"]').exists()).toBe(false)
    // The chosen platform and its share; no stage split before the funnel
    // step; no amount without a budget.
    expect(wrapper.find('[data-testid="budget-split-platform-meta"]').text()).toBe('100%')
    expect(wrapper.find('[data-testid="budget-split-tofu"]').exists()).toBe(false)
  })

  it('renders the campaign language as a badge with its native name (F22)', async () => {
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(buildCampaign({ language: 'fa' })),
      isLoading: ref(false),
    } as never)
    const wrapper = await mountView()
    const badge = wrapper.find('[data-testid="campaign-language-badge"]')
    expect(badge.exists()).toBe(true)
    expect(badge.text()).toBe('فارسی')
  })
})

describe('CampaignReviewView — complete error surfacing (F17)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: CampaignReviewView },
        { path: '/campaigns', component: { template: '<div />' } },
        { path: '/campaigns/:campaignUuid/review', component: CampaignReviewView },
      ],
    })
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(buildReadyCampaign()),
      isLoading: ref(false),
    } as never)
    vi.mocked(useCompleteCampaign).mockReturnValue({ mutateAsync } as never)
    vi.mocked(useCampaignAds).mockReturnValue({
      data: ref({ success: true, ads: [] }),
    } as never)
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({ success: true, results: [] }),
    } as never)
    vi.mocked(useAdsStrategy).mockReturnValue({
      data: ref({ success: true, strategies: [] }),
    } as never)
    vi.mocked(useReviewAd).mockReturnValue(fakeMutation())
    vi.mocked(usePatchAd).mockReturnValue(fakeMutation())
    vi.mocked(useRefineAd).mockReturnValue(fakeMutation())
  })

  // QA8 (T33): "Complete" used to unlock after the ads strategy alone, so
  // clicking it could only fail on the ads, the visuals and the review.
  it('keeps "Complete" locked until every step but this one is done and an ad is approved', async () => {
    const button = async (campaign: Campaign) => {
      vi.mocked(useCampaign).mockReturnValue({ data: ref(campaign), isLoading: ref(false) } as never)
      const wrapper = await mountView()
      const disabled = wrapper.find('[data-loc="campaigns.review.complete-btn"]').attributes('disabled')
      wrapper.unmount()
      return disabled !== undefined
    }

    // After the ads strategy only (6 of 9).
    expect(await button(buildCampaign())).toBe(true)
    // Every step done, no ad approved yet.
    expect(await button(buildReadyCampaign({ review_completed: false }))).toBe(true)
    expect(await button(buildReadyCampaign({ visual_completed: false }))).toBe(true)
    expect(await button(buildReadyCampaign())).toBe(false)
  })

  it('names what is missing in the panel language instead of the backend sentence (QA8, C63)', async () => {
    mutateAsync.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          detail: 'Campaign is missing: visual generation (generate an image for an ad).',
          missing: ['visual'],
        },
      },
    })
    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="complete-error"]').exists()).toBe(false)
    await wrapper.find('[data-loc="campaigns.review.complete-btn"]').trigger('click')
    await flushPromises()

    const banner = wrapper.find('[data-testid="complete-error"]')
    expect(banner.exists()).toBe(true)
    // The client read an English sentence on the Persian panel; the lead is
    // translated and the chips already say which item is missing.
    expect(banner.text()).toContain('This campaign cannot be completed yet.')
    expect(banner.text()).not.toContain('visual generation (generate an image')
    expect(wrapper.find('[data-testid="missing-chip-visual"]').exists()).toBe(true)
  })

  it('keeps the backend message for errors that name no missing item', async () => {
    mutateAsync.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          detail: 'Unknown platform(s) in selected_platforms: tiktok.',
          missing: ['tiktok'],
        },
      },
    })
    const wrapper = await mountView()
    await wrapper.find('[data-loc="campaigns.review.complete-btn"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="complete-error"]').text()).toContain(
      'Unknown platform(s) in selected_platforms: tiktok.',
    )
  })

  it('renders the missing step slugs as localized chips (F17)', async () => {
    mutateAsync.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          detail: 'Campaign completion requirements not met.',
          missing: ['segmentation', 'meta_ads'],
        },
      },
    })
    const wrapper = await mountView()

    await wrapper.find('[data-loc="campaigns.review.complete-btn"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="complete-missing"]').exists()).toBe(true)
    // One name for the step everywhere (QA8, B-22); it read "Brand Intelligence" here.
    expect(wrapper.find('[data-testid="missing-chip-segmentation"]').text()).toBe('Segmentation')
    expect(wrapper.find('[data-testid="missing-chip-meta_ads"]').text()).toBe('Meta Ads')
  })

  it('does not render missing chips when the error has no missing array', async () => {
    mutateAsync.mockRejectedValueOnce({
      response: { status: 400, data: { detail: 'Nope' } },
    })
    const wrapper = await mountView()

    await wrapper.find('[data-loc="campaigns.review.complete-btn"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="complete-missing"]').exists()).toBe(false)
  })

  it('falls back to a generic message when the error has no detail', async () => {
    mutateAsync.mockRejectedValueOnce(new Error('Network failure'))
    const wrapper = await mountView()

    await wrapper.find('[data-loc="campaigns.review.complete-btn"]').trigger('click')
    await flushPromises()

    const banner = wrapper.find('[data-testid="complete-error"]')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toContain('Network failure')
  })
})

describe('CampaignReviewView — generated ads with review actions (F13)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: CampaignReviewView },
        { path: '/campaigns', component: { template: '<div />' } },
        { path: '/campaigns/:campaignUuid/review', component: CampaignReviewView },
      ],
    })
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(buildReadyCampaign()),
      isLoading: ref(false),
    } as never)
    vi.mocked(useCompleteCampaign).mockReturnValue({ mutateAsync } as never)
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({ success: true, results: [] }),
    } as never)
    vi.mocked(useAdsStrategy).mockReturnValue({
      data: ref({ success: true, strategies: [] }),
    } as never)
  })

  it('renders the ads section with review state restored from GET /ads/', async () => {
    vi.mocked(useCampaignAds).mockReturnValue({
      data: ref({
        success: true,
        ads: [
          buildAd({ campaign_ad_uuid: 'ad-1', review_status: 'approved' }),
          buildAd({
            campaign_ad_uuid: 'ad-2',
            review_status: 'rejected',
            reject_reason: 'Wrong tone',
          }),
        ],
      }),
    } as never)

    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="review-ads-section"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ad-status-approved"]').exists()).toBe(true)

    await wrapper.find('[data-testid="ad-status-rejected"]').trigger('click')
    expect(wrapper.find('[data-testid="ad-reject-reason"]').text()).toBe('Wrong tone')
  })

  it('hides the ads section when the campaign has no ads', async () => {
    vi.mocked(useCampaignAds).mockReturnValue({
      data: ref({ success: true, ads: [] }),
    } as never)
    vi.mocked(useReviewAd).mockReturnValue(fakeMutation())
    vi.mocked(usePatchAd).mockReturnValue(fakeMutation())
    vi.mocked(useRefineAd).mockReturnValue(fakeMutation())

    const wrapper = await mountView()
    expect(wrapper.find('[data-testid="review-ads-section"]').exists()).toBe(false)
  })
})

function buildVisual(overrides: Partial<GeneratedVisual> = {}): GeneratedVisual {
  return {
    campaign_ad_uuid: 'ad-1',
    platform: 'meta',
    persona: 'Anna',
    funnel_stage: 'TOFU',
    aspect_ratio: '1:1',
    size: '1024x1024',
    quality: 'auto',
    visual_summary: 'A serene product shot',
    success: true,
    visual_status: 'completed',
    image_url: 'http://localhost:8000/media/visuals/ad-1.png',
    revised_prompt: null,
    error: null,
    generated_at: '2026-01-01T10:00:00Z',
    ...overrides,
  } as GeneratedVisual
}

describe('CampaignReviewView — ad visuals on review (QA photo 28)', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: CampaignReviewView },
        { path: '/campaigns', component: { template: '<div />' } },
        { path: '/campaigns/:campaignUuid/review', component: CampaignReviewView },
      ],
    })
    await router.push('/campaigns/c1/review')
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(buildReadyCampaign()),
      isLoading: ref(false),
    } as never)
    vi.mocked(useCompleteCampaign).mockReturnValue({ mutateAsync } as never)
    vi.mocked(useCampaignAds).mockReturnValue({
      data: ref({
        success: true,
        ads: [buildAd({ campaign_ad_uuid: 'ad-1' }), buildAd({ campaign_ad_uuid: 'ad-2' })],
      }),
    } as never)
    vi.mocked(useReviewAd).mockReturnValue(fakeMutation())
    vi.mocked(usePatchAd).mockReturnValue(fakeMutation())
    vi.mocked(useRefineAd).mockReturnValue(fakeMutation())
  })

  it('renders each ad generated image next to its copy', async () => {
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({
        success: true,
        results: [
          buildVisual({ campaign_ad_uuid: 'ad-1', image_url: 'http://localhost:8000/media/visuals/ad-1.png' }),
          buildVisual({ campaign_ad_uuid: 'ad-2', image_url: 'http://localhost:8000/media/visuals/ad-2.png' }),
        ],
      }),
    } as never)

    const wrapper = await mountView()

    const thumbs = wrapper.findAll('[data-testid="review-ad-visual"]')
    expect(thumbs.length).toBe(2)
    expect((thumbs[0].find('img').element as HTMLImageElement).getAttribute('src')).toBe(
      'http://localhost:8000/media/visuals/ad-1.png',
    )
    expect((thumbs[1].find('img').element as HTMLImageElement).getAttribute('src')).toBe(
      'http://localhost:8000/media/visuals/ad-2.png',
    )
    wrapper.unmount()
  })

  it('picks the latest successful visual per ad and ignores failed ones', async () => {
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({
        success: true,
        results: [
          buildVisual({ image_url: 'http://localhost:8000/media/old.png', generated_at: '2026-01-01T10:00:00Z' }),
          buildVisual({
            success: false,
            visual_status: 'failed',
            image_url: null,
            error: 'boom',
            generated_at: '2026-01-02T10:00:00Z',
          }),
          buildVisual({ image_url: 'http://localhost:8000/media/new.png', generated_at: '2026-01-03T10:00:00Z' }),
        ],
      }),
    } as never)

    const wrapper = await mountView()

    const thumb = wrapper.find('[data-testid="review-ad-visual"]')
    expect(thumb.exists()).toBe(true)
    expect((thumb.find('img').element as HTMLImageElement).getAttribute('src')).toBe(
      'http://localhost:8000/media/new.png',
    )
    wrapper.unmount()
  })

  it('opens the lightbox when a review thumbnail is clicked', async () => {
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({ success: true, results: [buildVisual()] }),
    } as never)

    const wrapper = await mountView()

    await wrapper.find('[data-testid="review-ad-visual"]').trigger('click')
    await flushPromises()

    const img = document.querySelector('[data-testid="image-lightbox-img"]') as HTMLImageElement
    expect(img).not.toBeNull()
    expect(img.getAttribute('src')).toBe('http://localhost:8000/media/visuals/ad-1.png')
    wrapper.unmount()
  })

  it('keeps the ad card text-only when no visual exists for the ad', async () => {
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({ success: true, results: [] }),
    } as never)
    vi.mocked(useAdsStrategy).mockReturnValue({
      data: ref({ success: true, strategies: [] }),
    } as never)

    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="review-ads-section"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="review-ad-visual"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

// ── QA6-taza5: human missing-chip labels + ready-to-complete badge ──
describe('CampaignReviewView — QA6-taza5 (missing labels + ready badge)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: CampaignReviewView },
        { path: '/campaigns', component: { template: '<div />' } },
        { path: '/campaigns/:campaignUuid/review', component: CampaignReviewView },
      ],
    })
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(buildReadyCampaign()),
      isLoading: ref(false),
    } as never)
    vi.mocked(useCompleteCampaign).mockReturnValue({ mutateAsync } as never)
    vi.mocked(useCampaignAds).mockReturnValue({
      data: ref({ success: true, ads: [] }),
    } as never)
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({ success: true, results: [] }),
    } as never)
    vi.mocked(useAdsStrategy).mockReturnValue({
      data: ref({ success: true, strategies: [] }),
    } as never)
    vi.mocked(useReviewAd).mockReturnValue(fakeMutation())
    vi.mocked(usePatchAd).mockReturnValue(fakeMutation())
    vi.mocked(useRefineAd).mockReturnValue(fakeMutation())
  })

  it('renders human labels for the ad_generation/visual/review missing chips — no raw machine names', async () => {
    mutateAsync.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          detail: 'Campaign completion requirements not met.',
          missing: ['ad_generation', 'visual', 'review'],
        },
      },
    })
    const wrapper = await mountView()

    await wrapper.find('[data-loc="campaigns.review.complete-btn"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="complete-missing"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="missing-chip-ad_generation"]').text()).toBe('Ad Generation')
    expect(wrapper.find('[data-testid="missing-chip-visual"]').text()).toBe('Visual Generation')
    expect(wrapper.find('[data-testid="missing-chip-review"]').text()).toBe('Review & Complete')
    // No raw machine name leaks anywhere in the error banner.
    const bannerText = wrapper.find('[data-testid="complete-error"]').text()
    expect(bannerText).not.toContain('ad_generation')
    expect(bannerText).not.toContain("'review'")
  })

  it('shows the Ready-to-complete badge below 100% while the campaign is not completed (QA8, A39)', async () => {
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(
        buildCampaign({
          status: 'in_progress',
          context_payload: { selected_platforms: ['meta'] },
          ad_generation_completed: true,
          visual_completed: true,
          review_completed: true,
        }),
      ),
      isLoading: ref(false),
    } as never)

    const wrapper = await mountView()

    // Every step's work is done; the campaign is not completed. That is 8 of
    // 9 and "ready" — never "In progress, 100%".
    expect(wrapper.find('[data-testid="campaign-progress-percent"]').text()).toContain('89%')
    expect(wrapper.find('[data-testid="campaign-progress-percent"]').text()).not.toContain('100%')
    const badge = wrapper.find('[data-testid="ready-to-complete-badge"]')
    expect(badge.exists()).toBe(true)
    expect(badge.text()).toBe('Ready to complete')
  })

  it('shows 100% WITHOUT the ready badge once the campaign status is completed', async () => {
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(
        buildCampaign({
          status: 'completed',
          // Stale flags (review still false) must not keep it below 100%.
          review_completed: false,
          ad_generation_completed: true,
          visual_completed: true,
        }),
      ),
      isLoading: ref(false),
    } as never)

    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="campaign-progress-percent"]').text()).toContain('100%')
    expect(wrapper.find('[data-testid="ready-to-complete-badge"]').exists()).toBe(false)
  })
})

const STRATEGY_META = {
  campaign_step_uuid: 's1',
  step_type: 'meta_ads' as const,
  platform: 'meta' as const,
  status: 'completed' as const,
  request_payload: {},
  response_payload: {
    funnel_campaigns: [
      { funnel_stage: 'ToFu', campaign_type: 'Traffic', budget_percent: 50 },
      { funnel_stage: 'BoFu', campaign_type: 'Conversions', budget_percent: 50 },
    ],
  },
  summary: {},
  started_at: null,
  completed_at: null,
  error_message: null,
  created_at: '',
  updated_at: '',
}

const STRATEGY_GOOGLE = {
  ...STRATEGY_META,
  campaign_step_uuid: 's2',
  step_type: 'google_ads' as const,
  platform: 'google' as const,
  response_payload: {
    funnel_campaigns: [
      { funnel_stage: 'ToFu', campaign_type: 'Display', budget_percent: 30 },
      { funnel_stage: 'MoFu', campaign_type: 'Demand Gen', budget_percent: 30 },
      { funnel_stage: 'BoFu', campaign_type: 'Search', budget_percent: 40 },
    ],
  },
}

describe('CampaignReviewView — the campaign’s budget plan (QA8, T34; A23, A60, A62)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: CampaignReviewView },
        { path: '/campaigns', component: { template: '<div />' } },
        { path: '/campaigns/:campaignUuid/review', component: CampaignReviewView },
      ],
    })
    vi.mocked(useCampaignAds).mockReturnValue({
      data: ref({ success: true, ads: [] }),
    } as never)
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({ success: true, results: [] }),
    } as never)
    vi.mocked(useCompleteCampaign).mockReturnValue({ mutateAsync } as never)
    vi.mocked(useReviewAd).mockReturnValue(fakeMutation())
    vi.mocked(usePatchAd).mockReturnValue(fakeMutation())
    vi.mocked(useRefineAd).mockReturnValue(fakeMutation())
  })

  it('shows the funnel step’s stage split, whatever the strategies say (A62)', async () => {
    // The client's campaign: a funnel step of 25 / 25 / 50 and two
    // strategies that had each invented a split of their own (Meta 50/0/50,
    // Google 30/30/40). This page averaged them and read 42 / 12 / 46.
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(
        buildCampaign({
          summary: { funnel: { tofu_budget_percentage: 25, mofu_budget_percentage: 25, bofu_budget_percentage: 50 } },
        }),
      ),
      isLoading: ref(false),
    } as never)
    vi.mocked(useAdsStrategy).mockReturnValue({
      data: ref({ success: true, strategies: [STRATEGY_META, STRATEGY_GOOGLE] }),
    } as never)

    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="budget-split-tofu"]').text()).toBe('25% · 250')
    expect(wrapper.find('[data-testid="budget-split-mofu"]').text()).toBe('25% · 250')
    expect(wrapper.find('[data-testid="budget-split-bofu"]').text()).toBe('50% · 500')
  })

  it('weights the chosen platforms by suitability, not by the recommendation’s own split (A60)', async () => {
    // The AI scored Google 86 and LinkedIn 79 and recommended those two; the
    // user chose Google and Meta (64). Meta had no recommended share, so it
    // used to fall back to an equal split.
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(
        buildCampaign({
          context_payload: {
            selected_platforms: ['google', 'meta'],
            platform_recommendations: {
              recommendations: [
                { platform: 'google', suitability_score: 86, recommended: true, budget_share: 52 },
                { platform: 'linkedin', suitability_score: 79, recommended: true, budget_share: 48 },
                { platform: 'meta', suitability_score: 64, recommended: false },
              ],
            },
          },
        }),
      ),
      isLoading: ref(false),
    } as never)

    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="budget-split-platform-google"]').text()).toBe('58% · 580')
    expect(wrapper.find('[data-testid="budget-split-platform-meta"]').text()).toBe('42% · 420')
    // Each chosen platform is named once.
    expect(wrapper.findAll('[data-testid^="budget-split-platform-"]')).toHaveLength(2)
  })

  it('takes the plan the server sends', async () => {
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(
        buildCampaign({
          budget_plan: {
            total_budget: 1000,
            currency: 'USD',
            platforms: [
              { platform: 'meta', percent: 20, amount: 200 },
              { platform: 'google', percent: 80, amount: 800 },
            ],
            stages: [
              { stage: 'tofu', percent: 10, amount: 100 },
              { stage: 'mofu', percent: 30, amount: 300 },
              { stage: 'bofu', percent: 60, amount: 600 },
            ],
          },
        } as never),
      ),
      isLoading: ref(false),
    } as never)

    const wrapper = await mountView()

    // The flags say Meta alone; the plan says otherwise.
    expect(wrapper.find('[data-testid="budget-split-platform-google"]').text()).toBe('80% · 800')
    expect(wrapper.find('[data-testid="budget-split-platform-meta"]').text()).toBe('20% · 200')
    expect(wrapper.find('[data-testid="budget-split-bofu"]').text()).toBe('60% · 600')
  })

  it('splits the platforms evenly when nothing is recorded, and shows them alone before the funnel step', async () => {
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(buildCampaign({ context_payload: { selected_platforms: ['meta', 'google'] }, summary: {} })),
      isLoading: ref(false),
    } as never)

    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="budget-split-platform-meta"]').text()).toBe('50% · 500')
    expect(wrapper.find('[data-testid="budget-split-platform-google"]').text()).toBe('50% · 500')
    expect(wrapper.find('[data-testid="budget-split-tofu"]').exists()).toBe(false)
  })

  it('words the plan in the panel’s language', async () => {
    const { setLang } = useI18n()
    setLang('fa')
    try {
      vi.mocked(useCampaign).mockReturnValue({
        data: ref(
          buildCampaign({
            total_budget: 50000000,
            currency: 'IRT',
            context_payload: { selected_platforms: ['google', 'meta'], platform_recommendations: { budget_share: { google: 57, meta: 43 } } },
            summary: { funnel: { tofu_budget_percentage: 25, mofu_budget_percentage: 25, bofu_budget_percentage: 50 } },
          }),
        ),
        isLoading: ref(false),
      } as never)
      const wrapper = await mountView()

      expect(wrapper.find('[data-testid="total-budget-value"]').text()).toBe('۵۰٬۰۰۰٬۰۰۰ تومان')
      expect(wrapper.find('[data-testid="budget-split-platform-google"]').text()).toBe('۵۷٪ · ۲۸٬۵۰۰٬۰۰۰')
      expect(wrapper.find('[data-testid="budget-split-bofu"]').text()).toBe('۵۰٪ · ۲۵٬۰۰۰٬۰۰۰')
    } finally {
      setLang('en')
    }
  })
})

// ── QA5 fixes: bare backend ads-strategy array + shared progress formula ──

/** The REAL GET /campaigns/{uuid}/ads-strategy/ body: bare CampaignStep rows. */
const BARE_BACKEND_STEPS = [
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
]

describe('CampaignReviewView — QA5 fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: CampaignReviewView },
        { path: '/campaigns', component: { template: '<div />' } },
        { path: '/campaigns/:campaignUuid/review', component: CampaignReviewView },
      ],
    })
    vi.mocked(useCompleteCampaign).mockReturnValue({ mutateAsync } as never)
    vi.mocked(useCampaignAds).mockReturnValue({
      data: ref({ success: true, ads: [] }),
    } as never)
    vi.mocked(useCampaignVisuals).mockReturnValue({
      data: ref({ success: true, results: [] }),
    } as never)
    vi.mocked(useReviewAd).mockReturnValue(fakeMutation())
    vi.mocked(usePatchAd).mockReturnValue(fakeMutation())
    vi.mocked(useRefineAd).mockReturnValue(fakeMutation())
  })

  it('the plan does not depend on how the strategies are returned (QA5-img27)', async () => {
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(
        buildCampaign({
          context_payload: {
            selected_platforms: ['meta', 'google'],
            platform_recommendations: { budget_share: { meta: 45, google: 55 } },
          },
        }),
      ),
      isLoading: ref(false),
    } as never)
    // No {strategies} envelope, no platform field — the raw step array.
    vi.mocked(useAdsStrategy).mockReturnValue({
      data: ref(BARE_BACKEND_STEPS),
    } as never)

    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="budget-plan"]').exists()).toBe(true)
    // An older result kept its split as a map; the stage split is the funnel
    // step's, not an average of the strategies (40, not 20).
    expect(wrapper.find('[data-testid="budget-split-platform-meta"]').text()).toBe('45% · 450')
    expect(wrapper.find('[data-testid="budget-split-platform-google"]').text()).toBe('55% · 550')
    expect(wrapper.find('[data-testid="budget-split-tofu"]').text()).toBe('40% · 400')
  })

  it('shows the same Campaign Progress percent as the campaign cards — shared helper (QA5-taza5)', async () => {
    vi.mocked(useCampaign).mockReturnValue({
      data: ref(
        buildCampaign({
          context_payload: { selected_platforms: ['meta', 'google'] },
          google_ads_completed: false,
          ad_generation_completed: true,
          visual_completed: false,
          review_completed: false,
        }),
      ),
      isLoading: ref(false),
    } as never)
    vi.mocked(useAdsStrategy).mockReturnValue({
      data: ref(BARE_BACKEND_STEPS),
    } as never)

    const wrapper = await mountView()

    // 4 base + meta + ad_generation done of 4 base + 2 platforms + 3 optional
    // flags = 6/9 → 67% — identical to the list card (getCampaignProgressData).
    // The view's own old formula (base + selected platforms only) said 83%.
    expect(wrapper.find('[data-testid="campaign-progress-percent"]').text()).toBe('67% · 6/9')
  })
})
