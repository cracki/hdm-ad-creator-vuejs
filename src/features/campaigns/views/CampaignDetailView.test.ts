import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { ref, type Ref } from 'vue'
import CampaignDetailView from './CampaignDetailView.vue'
import type { Campaign, CampaignAd } from '../types'

/**
 * QA round 3: the detail view must open at the REAL current step. Ad/visual
 * step completion is server truth (persisted records), so a campaign whose ad
 * flags are set but has no ads opens at the ads step — not one past it
 * ("No ads yet").
 */

vi.mock('../queries', () => ({
  useCampaign: vi.fn(),
  useCampaignAds: vi.fn(),
  useCampaignVisuals: vi.fn(),
}))

import { useCampaign, useCampaignAds, useCampaignVisuals } from '../queries'

function buildCampaign(overrides: Partial<Campaign> = {}): Campaign {
  return {
    campaign_uuid: 'c1',
    brand: {
      brand_uuid: 'b1',
      company_name: 'Lumen',
      website_url: 'https://lumen.test',
      location: null,
      selected_industry: null,
    },
    name: 'Summer Launch',
    status: 'in_progress',
    current_step: 'linkedin_ads',
    language: 'en',
    total_budget: null,
    currency: 'USD',
    segmentation_completed: true,
    ppc_viability_completed: true,
    funnel_completed: true,
    content_strategy_completed: true,
    meta_ads_completed: true,
    google_ads_completed: true,
    linkedin_ads_completed: true,
    context_payload: { selected_platforms: ['meta'] },
    summary: {},
    steps_count: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  } as Campaign
}

function buildAd(overrides: Partial<CampaignAd> = {}): CampaignAd {
  return {
    campaign_ad_uuid: 'ad-1',
    campaign: 'c1',
    platform: 'meta',
    funnel_stage: 'TOFU',
    persona: null,
    funnel_context: {},
    data: {},
    review_status: null,
    reject_reason: null,
    reviewed_at: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  } as CampaignAd
}

/** Campaign data ref the test controls — resolves async like the real query. */
let campaignRef: Ref<Campaign | null>

function mockQueries(_campaign: Campaign, ads: CampaignAd[], visuals: unknown[]) {
  campaignRef = ref<Campaign | null>(null)
  vi.mocked(useCampaign).mockReturnValue({
    data: campaignRef,
    isLoading: ref(false),
  } as never)
  vi.mocked(useCampaignAds).mockReturnValue({
    data: ref({ success: true, ads }),
    isLoading: ref(false),
  } as never)
  vi.mocked(useCampaignVisuals).mockReturnValue({
    data: ref({ success: true, results: visuals }),
    isLoading: ref(false),
  } as never)
}

const DUMMY = { template: '<div />' }

async function mountDetail(campaign: Campaign): Promise<{ path: string; text: string }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/campaigns/:campaignUuid', component: CampaignDetailView },
      { path: '/campaigns/:campaignUuid/:step', component: DUMMY },
    ],
  })
  router.push('/campaigns/c1')
  await router.isReady()

  const wrapper = mount(CampaignDetailView, {
    global: {
      plugins: [router],
      stubs: {
        Topbar: true,
        Breadcrumb: true,
        BrandContextPanel: true,
        ImageLightbox: true,
      },
    },
  })
  await flushPromises()
  // The campaign query resolves — triggers the auto-redirect watch.
  campaignRef.value = campaign
  await flushPromises()
  await flushPromises()
  // Read the route before unmounting — vue-router resets state on app unmount.
  const path = router.currentRoute.value.path
  const text = wrapper.text()
  wrapper.unmount()
  return { path, text }
}

describe('CampaignDetailView — opens at the real current step (QA3)', () => {
  beforeEach(() => vi.clearAllMocks())

  // QA8 (T33): where the campaign stands comes with the campaign (the
  // server's progress); the page used to read the ads and visuals back and
  // keep a step list of its own.
  it('ads generated per the campaign → opens at the next incomplete step', async () => {
    const campaign = buildCampaign({ ad_generation_completed: true } as Partial<Campaign>)
    mockQueries(campaign, [], [])
    const { path } = await mountDetail(campaign)
    expect(path).toBe('/campaigns/c1/visuals')
  })

  it("takes the server's progress over a stale flag", async () => {
    // The flag says an ad was generated; the server says none is left.
    const campaign = buildCampaign({
      ad_generation_completed: true,
      progress: {
        steps: [
          { key: 'segmentation', completed: true },
          { key: 'ppc_viability', completed: true },
          { key: 'funnel', completed: true },
          { key: 'content_strategy', completed: true },
          { key: 'platform_selection', completed: true },
          { key: 'ads_strategy', completed: true },
          { key: 'ad_generation', completed: false },
          { key: 'visual_generation', completed: false },
          { key: 'review', completed: false },
        ],
        completed: 6,
        total: 9,
        percent: 67,
        current: 'ad_generation',
      },
    } as unknown as Partial<Campaign>)
    mockQueries(campaign, [], [])
    const { path } = await mountDetail(campaign)
    expect(path).toBe('/campaigns/c1/generate-ads')
  })

  it('lists the nine steps by name and says where the campaign stands', async () => {
    const campaign = buildCampaign()
    mockQueries(campaign, [], [])
    const { text } = await mountDetail(campaign)

    expect(text).toContain('6 of 9 steps completed')
    expect(text).toContain('67%')
    for (const name of ['Segmentation', 'PPC Viability', 'Funnel', 'Content Strategy', 'Platform Selection', 'Ads Strategy', 'Ad Generation', 'Visual Generation', 'Review & Complete']) {
      expect(text).toContain(name)
    }
    // The wizard's names for these pages have no place here any more.
    expect(text).not.toContain('Brand Intelligence')
    expect(text).not.toContain('Funnel Dashboard')
    expect(text).not.toContain('Content Matrix')
  })

  // QA8 (T34; A23, A60): the platform split is the campaign's budget plan.
  // The PPC step's own suggestion (made before the platforms were chosen)
  // used to stand here, with a share for a platform the campaign never ran.
  it('shows the budget plan’s platform split once the platforms are chosen', async () => {
    const ppcSuggestion = { google: 40, meta: 40, linkedin: 20 }
    const recommendation = {
      recommendations: [
        { platform: 'google', suitability_score: 86, recommended: true },
        { platform: 'linkedin', suitability_score: 79, recommended: true },
        { platform: 'meta', suitability_score: 64, recommended: false },
      ],
    }

    const split = async (context_payload: Record<string, unknown>) => {
      const campaign = buildCampaign({
        total_budget: 1000,
        summary: { ppc_viability: { recommended_initial_budget_allocation: ppcSuggestion } },
        context_payload,
      } as unknown as Partial<Campaign>)
      mockQueries(campaign, [], [])
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [
          { path: '/campaigns/:campaignUuid', component: CampaignDetailView },
          { path: '/campaigns/:campaignUuid/:step', component: DUMMY },
        ],
      })
      router.push('/campaigns/c1/segmentation')
      await router.isReady()
      const wrapper = mount(CampaignDetailView, {
        global: {
          plugins: [router],
          stubs: { Topbar: true, Breadcrumb: true, BrandContextPanel: true, ImageLightbox: true },
        },
      })
      await flushPromises()
      campaignRef.value = campaign
      await flushPromises()
      await flushPromises()
      await wrapper.find('[data-testid="budget-allocation"] button').trigger('click')
      const card = wrapper.find('[data-testid="budget-allocation"]')
      const text = card.text()
      const rows = card
        .findAll('[data-testid^="budget-plan-platform-"]')
        .map((row) => [row.attributes('data-testid'), row.text()])
      wrapper.unmount()
      return { text, rows }
    }

    // Google and Meta chosen: 86 : 64, and LinkedIn — which the PPC step
    // gave 20% — has no share.
    const chosen = await split({
      selected_platforms: ['google', 'meta'],
      platform_recommendations: recommendation,
    })
    expect(chosen.rows).toEqual([
      ['budget-plan-platform-google', '58% · 580 USD'],
      ['budget-plan-platform-meta', '42% · 420 USD'],
    ])
    expect(chosen.text).not.toContain('LinkedIn')

    // Before the platforms are chosen there is no plan yet: the PPC step's
    // suggestion stands, as that step's own output.
    const before = await split({ platform_recommendations: recommendation })
    expect(before.rows).toEqual([])
    expect(before.text).toContain('Google 40% · Meta 40% · LinkedIn 20%')
  })


  it('ad flags true but no ads → opens at the ads step', async () => {
    const campaign = buildCampaign()
    mockQueries(campaign, [], [])
    const { path } = await mountDetail(campaign)
    expect(path).toBe('/campaigns/c1/generate-ads')
  })

  it('ads and visuals exist and status completed → no redirect', async () => {
    const campaign = buildCampaign({ status: 'completed' })
    mockQueries(
      campaign,
      [buildAd()],
      [
        {
          campaign_ad_uuid: 'ad-1',
          success: true,
          image_url: 'https://img.test/v.png',
          visual_summary: null,
          revised_prompt: null,
          error: null,
        },
      ],
    )
    const { path } = await mountDetail(campaign)
    expect(path).toBe('/campaigns/c1')
  })
})
