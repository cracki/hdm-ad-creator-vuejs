import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { ref } from 'vue'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import BrandAnalysisView from './BrandAnalysisView.vue'

/**
 * QA8 (A9): with the production model the core analysis was ready about 12
 * seconds after the scan while competitors took 96-98% of the run. The page
 * (a) froze its progress label on the first fetch and (b) showed one loading
 * animation until everything had finished. These tests pin the fix: the live
 * poll drives the view, the sub-stage progress is shown, and the core result
 * is displayed while the slower sections are still running.
 */

vi.mock('@/features/brands/queries', () => ({
  useBrand: vi.fn(),
  useAnalysisRun: vi.fn(),
  useStartAnalysis: vi.fn(),
}))

vi.mock('@/shared/composables/useJobTracker', () => ({
  useJobTracker: vi.fn(),
}))

// lottie-web crashes at import time in jsdom; surface the visible description.
vi.mock('@/shared/components/AiLoadingAnimation.vue', () => ({
  default: {
    name: 'AiLoadingAnimation',
    props: ['message', 'description'],
    template: '<div data-testid="loading" :data-description="description" />',
  },
}))

vi.mock('@/shared/utils/exportBrandAnalysis', () => ({
  exportBrandAnalysisPDF: vi.fn(),
}))

import { useBrand, useAnalysisRun, useStartAnalysis } from '../queries'
import { useJobTracker } from '@/shared/composables/useJobTracker'

type Tracker = {
  data: ReturnType<typeof ref<any>>
  status: ReturnType<typeof ref<string>>
  error: ReturnType<typeof ref<string | null>>
  attempts: ReturnType<typeof ref<number>>
  start: ReturnType<typeof vi.fn>
  resume: ReturnType<typeof vi.fn>
  reset: ReturnType<typeof vi.fn>
}

let tracker: Tracker

beforeEach(() => {
  tracker = {
    data: ref(null),
    status: ref('polling'),
    error: ref(null),
    attempts: ref(0),
    start: vi.fn(),
    resume: vi.fn(),
    reset: vi.fn(),
  }
  vi.mocked(useJobTracker).mockReturnValue(tracker as never)
  vi.mocked(useBrand).mockReturnValue({
    data: ref({ brand_uuid: 'b1', company_name: 'Lumen', website_url: 'https://lumen.test' }),
    isLoading: ref(false),
  } as never)
  vi.mocked(useStartAnalysis).mockReturnValue({ mutateAsync: vi.fn() } as never)
})

function staleFirstFetch() {
  // What the one-off query returned when the page was opened: the scrape
  // was still running. It is never refetched while the run is in flight.
  vi.mocked(useAnalysisRun).mockReturnValue({
    data: ref({ status: 'running', sections_status: { website_scrape: { status: 'running' } } }),
    isLoading: ref(false),
  } as never)
}

function runWithCompetitors(detail: Record<string, unknown> | null, extra: Record<string, unknown> = {}) {
  return {
    analysis_run_uuid: 'run-1',
    status: 'running',
    sections_status: {
      website_scrape: { status: 'completed' },
      core_analysis: { status: 'completed' },
      quality_validation: { status: 'completed' },
      audience: { status: 'completed' },
      ...(detail === null ? {} : { competitors: { status: 'running', detail } }),
    },
    brand_profile: { company_name: 'Lumen', usp_list: ['Clean formulas'] },
    audience_insights: { primary: { pain_points: ['dull skin'] } },
    ...extra,
  }
}

async function mountView(): Promise<VueWrapper> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/brands/:brandUuid/analysis', component: BrandAnalysisView }],
  })
  router.push('/brands/b1/analysis')
  await router.isReady()
  const wrapper = mount(BrandAnalysisView, {
    global: {
      plugins: [router, [VueQueryPlugin, { queryClient: new QueryClient() }]],
      stubs: {
        Topbar: true,
        ProgressIndicator: true,
        PersonalityCards: true,
        BrandRadarChart: true,
        BrandWheel: true,
        TakeawayCards: true,
        AnalysisPayloadRenderer: true,
        CompetitiveAnalysisRenderer: true,
        SocialPresenceRenderer: true,
      },
    },
  })
  await flushPromises()
  return wrapper
}

describe('BrandAnalysisView — live progress and early core result (QA8 A9)', () => {
  it('is driven by the live poll, not by the stale first fetch', async () => {
    staleFirstFetch()
    tracker.data.value = runWithCompetitors({ step: 'analyze', done: 1, total: 3 })
    const wrapper = await mountView()

    // The stale fetch says "the scrape is running"; the poll says far more.
    expect(wrapper.find('[data-testid="loading"]').exists()).toBe(false)
    const banner = wrapper.find('[data-testid="analysis-partial-banner"]')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toContain('1 of 3')

    tracker.data.value = runWithCompetitors({ step: 'analyze', done: 2, total: 3 })
    await flushPromises()
    expect(wrapper.find('[data-testid="analysis-partial-banner"]').text()).toContain('2 of 3')
  })

  it('names the sub-stage of the running section under the loading animation', async () => {
    staleFirstFetch()
    tracker.data.value = {
      status: 'running',
      sections_status: {
        website_scrape: { status: 'completed' },
        core_analysis: { status: 'running' },
      },
    }
    const wrapper = await mountView()
    expect(wrapper.find('[data-testid="loading"]').attributes('data-description')).toBe(
      'Brand core analysis',
    )

    tracker.data.value = {
      status: 'running',
      sections_status: {
        website_scrape: { status: 'completed' },
        core_analysis: { status: 'completed' },
        competitors: { status: 'running', detail: { step: 'analyze', done: 0, total: 2 } },
      },
    }
    await flushPromises()
    expect(wrapper.find('[data-testid="loading"]').attributes('data-description')).toBe(
      'Analysing competitors 0 of 2',
    )
  })

  it('marks sections that are not ready yet instead of showing "no data"', async () => {
    staleFirstFetch()
    tracker.data.value = runWithCompetitors({ step: 'identify' })
    const wrapper = await mountView()

    await wrapper.find('[data-loc="brands.analysis.tab-competitors"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('This section is still being analysed.')
    expect(wrapper.text()).not.toContain('No data')

    await wrapper.find('[data-loc="brands.analysis.tab-audience"]').trigger('click')
    await flushPromises()
    // The audience section is already stored on the run: its tab is live.
    expect(wrapper.text()).not.toContain('This section is still being analysed.')
  })

  it('offers export and re-analysis only once the run has finished', async () => {
    staleFirstFetch()
    tracker.data.value = runWithCompetitors({ step: 'insights' })
    const wrapper = await mountView()

    expect(wrapper.find('[data-loc="brands.analysis.re-analyze-btn"]').exists()).toBe(false)
    expect(wrapper.find('[data-loc="brands.analysis.export-pdf-btn"]').exists()).toBe(false)

    tracker.status.value = 'completed'
    tracker.data.value = runWithCompetitors(null, { status: 'completed' })
    await flushPromises()
    expect(wrapper.find('[data-testid="analysis-partial-banner"]').exists()).toBe(false)
    expect(wrapper.find('[data-loc="brands.analysis.re-analyze-btn"]').exists()).toBe(true)
    expect(wrapper.find('[data-loc="brands.analysis.export-pdf-btn"]').exists()).toBe(true)
  })
})
