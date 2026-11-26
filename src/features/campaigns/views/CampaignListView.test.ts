import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { ref } from 'vue'
import CampaignListView from './CampaignListView.vue'
import { useI18n } from '@/shared/utils/i18n'
import type { Campaign } from '../types'

vi.mock('../queries', () => ({
  useCampaigns: vi.fn(),
  useDeleteCampaign: vi.fn(() => ({ mutateAsync: vi.fn() })),
}))

vi.mock('@/shared/composables/useTourRegistration', () => ({
  useTourRegistration: () => ({ startTour: vi.fn() }),
}))

import { useCampaigns } from '../queries'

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

function mockCampaigns(campaigns: Campaign[]) {
  vi.mocked(useCampaigns).mockReturnValue({
    data: ref(campaigns),
    isLoading: ref(false),
    error: ref(null),
    refetch: vi.fn(),
  } as never)
}

async function mountView(): Promise<VueWrapper> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
  })
  const wrapper = mount(CampaignListView, {
    global: {
      plugins: [router],
      stubs: { Topbar: true, ConfirmDialog: true },
    },
  })
  await flushPromises()
  return wrapper
}

describe('CampaignListView — truthful card status (MOM باگ۶)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows Completed and the selected platforms for a completed campaign, never the raw current_step', async () => {
    mockCampaigns([
      buildCampaign({
        name: 'Done Campaign',
        status: 'completed',
        current_step: 'linkedin_ads',
        context_payload: { selected_platforms: ['meta', 'google'] },
        segmentation_completed: true,
        ppc_viability_completed: true,
        funnel_completed: true,
        content_strategy_completed: true,
        meta_ads_completed: true,
        google_ads_completed: true,
        linkedin_ads_completed: false,
      }),
    ])
    const wrapper = await mountView()

    // "Current: Completed" instead of the misleading "linkedin ads".
    expect(wrapper.find('[data-testid="campaign-card-current"]').text()).toBe('Completed')
    expect(wrapper.text()).not.toContain('linkedin ads')

    // The platforms the campaign actually runs on, localized.
    const platforms = wrapper.find('[data-testid="campaign-card-platforms"]')
    expect(platforms.exists()).toBe(true)
    expect(platforms.text()).toContain('Meta (Facebook & Instagram)')
    expect(platforms.text()).toContain('Google Ads')

    // Steps cell: the campaign's nine steps, all done (QA8, T33).
    expect(wrapper.find('[data-testid="campaign-card-steps"]').text()).toContain('9 / 9')
  })

  it('shows step progress as completed/total instead of the raw steps_count', async () => {
    mockCampaigns([
      buildCampaign({
        steps_count: 9,
        segmentation_completed: true,
        ppc_viability_completed: true,
        context_payload: { selected_platforms: ['meta'] },
      }),
    ])
    const wrapper = await mountView()

    // Two analyses and the platforms chosen: three of the nine. The total
    // used to shrink to the platforms selected ("2 / 5").
    expect(wrapper.find('[data-testid="campaign-card-steps"]').text()).toContain('3 / 9')
    expect(wrapper.find('[data-testid="campaign-card-current"]').text()).toBe('Funnel')
  })

  it('names the step the campaign continues with while nothing is done', async () => {
    mockCampaigns([buildCampaign({ current_step: 'segmentation' })])
    const wrapper = await mountView()

    // The step's name in the panel language, not the server's key.
    expect(wrapper.find('[data-testid="campaign-card-current"]').text()).toBe('Segmentation')
    expect(wrapper.find('[data-testid="campaign-card-platforms"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="campaign-card-steps"]').text()).toContain('0 / 9')
  })

  it('never reads 100% on an open campaign, even with every step’s work done (QA3, QA8 A39)', async () => {
    // The campaign is not completed until the user completes it; the ninth
    // step is that. A card reading "In Progress, 100%" contradicted itself.
    mockCampaigns([
      buildCampaign({
        status: 'in_progress',
        segmentation_completed: true,
        ppc_viability_completed: true,
        funnel_completed: true,
        content_strategy_completed: true,
        meta_ads_completed: true,
        google_ads_completed: true,
        linkedin_ads_completed: true,
        ad_generation_completed: true,
        visual_completed: true,
        review_completed: true,
        context_payload: { selected_platforms: ['meta', 'google', 'linkedin'] },
      }),
    ])
    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="campaign-card-status"]').text()).toBe('In Progress')
    expect(wrapper.find('[data-testid="campaign-card-steps"]').text()).toContain('8 / 9')
    expect(wrapper.text()).not.toContain('100%')
    expect(wrapper.find('[data-testid="campaign-card-current"]').text()).toBe('Review & Complete')
  })

  it('names the step a campaign stopped at, not its platforms (QA8, A39)', async () => {
    // The client's campaign stood at the visual step and its card said
    // "Current: Meta (Facebook…".
    mockCampaigns([
      buildCampaign({
        status: 'in_progress',
        current_step: 'meta_ads',
        segmentation_completed: true,
        ppc_viability_completed: true,
        funnel_completed: true,
        content_strategy_completed: true,
        meta_ads_completed: true,
        google_ads_completed: true,
        ad_generation_completed: true,
        context_payload: { selected_platforms: ['meta', 'google'] },
      }),
    ])
    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="campaign-card-current"]').text()).toBe('Visual Generation')
    expect(wrapper.find('[data-testid="campaign-card-steps"]').text()).toContain('7 / 9')
    // The platforms are shown where they belong: as the platforms.
    expect(wrapper.find('[data-testid="campaign-card-platforms"]').text()).toContain('Meta (Facebook & Instagram)')
  })

  it('formats the card’s figures in the panel’s language (QA8, B-24)', async () => {
    const { setLang } = useI18n()
    setLang('fa')
    try {
      mockCampaigns([
        buildCampaign({
          status: 'in_progress',
          segmentation_completed: true,
          ppc_viability_completed: true,
          updated_at: '2026-11-22T14:19:46Z',
        }),
      ])
      const wrapper = await mountView()

      expect(wrapper.find('[data-testid="campaign-card-steps"]').text()).toContain('۲ / ۹')
      expect(wrapper.find('[data-testid="campaign-card-current"]').text()).toBe('قیف')
      expect(wrapper.text()).toContain('۲۲٪')
      // Solar Hijri, in Persian digits — not "11/22/2026".
      expect(wrapper.text()).toContain('۱۴۰۵')
      expect(wrapper.text()).not.toContain('2026')
    } finally {
      setLang('en')
    }
  })

  it('shows Completed only for a completed status (QA3)', async () => {
    mockCampaigns([buildCampaign({ status: 'completed' })])
    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="campaign-card-status"]').text()).toBe('Completed')
  })

  it('shows Draft for a draft campaign', async () => {
    mockCampaigns([buildCampaign({ status: 'draft' })])
    const wrapper = await mountView()

    expect(wrapper.find('[data-testid="campaign-card-status"]').text()).toBe('Draft')
  })
})
