import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import FunnelPersonaStages from './FunnelPersonaStages.vue'
import { useI18n } from '@/shared/utils/i18n'

const WITH_FIELDS = [
  {
    stage: 'TOFU',
    name: 'Budget Buyer',
    title: 'Save more every day',
    description: 'Practical tips to cut costs',
    cta: 'Download the guide',
    kpi: 'CTR >= 2%',
    budget_share: 30,
  },
  {
    stage: 'BOFU',
    name: 'Budget Buyer',
    title: 'Best value',
    description: 'Compare plans side by side',
    cta: 'Start free trial',
    kpi: 'CPA <= $12',
    budget_share: 45,
  },
  {
    stage: 'TOFU',
    name: 'Premium Seeker',
    title: 'Elevate your routine',
    description: 'Premium quality without compromise',
    // older run: no additive fields
  },
]

const WITHOUT_FIELDS = [
  { stage: 'TOFU', name: 'Budget Buyer', title: 'Save more', description: 'Cut costs' },
]

function mountComponent(stages: unknown[]) {
  return mount(FunnelPersonaStages, { props: { stages } })
}

describe('FunnelPersonaStages', () => {
  it('renders one collapsed card per persona (details hidden by default)', () => {
    const wrapper = mountComponent(WITH_FIELDS)

    const cards = wrapper.findAll('[data-testid="funnel-persona-card"]')
    expect(cards.map((c) => c.find('.truncate').text())).toEqual(['Budget Buyer', 'Premium Seeker'])
    expect(wrapper.find('[data-testid="funnel-persona-details"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="funnel-persona-toggle"]').attributes('aria-expanded')).toBe('false')
  })

  it('shows the per stage CTA / KPI chips and budget_share badge after expanding', async () => {
    const wrapper = mountComponent(WITH_FIELDS)

    await wrapper.findAll('[data-testid="funnel-persona-toggle"]')[0].trigger('click')

    const details = wrapper.find('[data-testid="funnel-persona-details"]')
    expect(details.exists()).toBe(true)
    expect(wrapper.find('[data-testid="funnel-persona-toggle"]').attributes('aria-expanded')).toBe('true')

    const ctas = wrapper.findAll('[data-testid="funnel-persona-cta"]')
    const kpis = wrapper.findAll('[data-testid="funnel-persona-kpi"]')
    expect(ctas.map((c) => c.text())).toEqual([
      expect.stringContaining('Download the guide'),
      expect.stringContaining('Start free trial'),
    ])
    expect(kpis.map((c) => c.text())).toEqual([
      expect.stringContaining('CTR >= 2%'),
      expect.stringContaining('CPA <= $12'),
    ])

    const budgets = wrapper.findAll('[data-testid="funnel-persona-budget"]')
    expect(budgets.map((b) => b.text())).toEqual(['30% · of stage budget', '45% · of stage budget'])
  })

  it('does not sum budget_share on the collapsed header (it is per-stage)', async () => {
    const wrapper = mountComponent(WITH_FIELDS)

    // budget_share sums to 100 WITHIN each stage, so a cross-stage total is
    // meaningless — the collapsed header must not display one.
    const card = wrapper.findAll('[data-testid="funnel-persona-card"]')[0]
    expect(card.text()).not.toContain('Budget share')
    // Per-stage badges stay inside the expanded card.
    await wrapper.findAll('[data-testid="funnel-persona-toggle"]')[0].trigger('click')
    expect(
      wrapper.findAll('[data-testid="funnel-persona-budget"]').length,
    ).toBeGreaterThan(0)
  })

  it('hides the additive chips for personas whose run predates them', async () => {
    const wrapper = mountComponent(WITH_FIELDS)

    // expand the persona WITHOUT the additive fields
    await wrapper.findAll('[data-testid="funnel-persona-toggle"]')[1].trigger('click')

    expect(wrapper.find('[data-testid="funnel-persona-details"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="funnel-persona-cta"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="funnel-persona-kpi"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="funnel-persona-budget"]').exists()).toBe(false)
    // the expanded persona's header shows no percent badge either
    const olderCard = wrapper.findAll('[data-testid="funnel-persona-card"]')[1]
    expect(olderCard.find('.bg-primary\\/10').exists()).toBe(false)
  })

  it('renders nothing chip-wise when no stage carries the additive fields', () => {
    const wrapper = mountComponent(WITHOUT_FIELDS)

    expect(wrapper.findAll('[data-testid="funnel-persona-card"]').length).toBe(1)
    expect(wrapper.find('[data-testid="funnel-persona-cta"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="funnel-persona-kpi"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="funnel-persona-budget"]').exists()).toBe(false)
  })

  it('collapses an expanded card again on second toggle', async () => {
    const wrapper = mountComponent(WITH_FIELDS)

    const toggleBtn = wrapper.findAll('[data-testid="funnel-persona-toggle"]')[0]
    await toggleBtn.trigger('click')
    expect(wrapper.find('[data-testid="funnel-persona-details"]').exists()).toBe(true)
    await toggleBtn.trigger('click')
    expect(wrapper.find('[data-testid="funnel-persona-details"]').exists()).toBe(false)
  })
})

describe('FunnelPersonaStages — stage chip in the panel language (QA8, B-13)', () => {
  const { setLang } = useI18n()
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('en'))

  // The API sends lowercase stage keys; the chip printed them verbatim.
  const STAGES = [
    { stage: 'tofu', name: 'Budget Buyer', title: 'Save more', description: 'Cut costs' },
    { stage: 'mofu', name: 'Budget Buyer', title: 'Compare', description: 'Weigh options' },
    { stage: 'bofu', name: 'Budget Buyer', title: 'Decide', description: 'Book now' },
  ]

  it('names the stage instead of printing the raw value', async () => {
    const wrapper = mountComponent(STAGES)
    await wrapper.find('[data-testid="funnel-persona-toggle"]').trigger('click')

    expect(wrapper.findAll('[data-testid="funnel-persona-stage"]').map((chip) => chip.text())).toEqual([
      'Awareness',
      'Consideration',
      'Conversion',
    ])
  })

  it('names the stage in Persian on the Persian panel', async () => {
    setLang('fa')
    const wrapper = mountComponent(STAGES)
    await wrapper.find('[data-testid="funnel-persona-toggle"]').trigger('click')

    expect(wrapper.findAll('[data-testid="funnel-persona-stage"]').map((chip) => chip.text())).toEqual([
      'آگاهی',
      'بررسی',
      'تبدیل',
    ])
  })

  it('shows a value it cannot recognise as it is', async () => {
    const wrapper = mountComponent([{ stage: 'loyalty', name: 'Budget Buyer', title: 'Keep', description: 'Stay' }])
    await wrapper.find('[data-testid="funnel-persona-toggle"]').trigger('click')

    expect(wrapper.find('[data-testid="funnel-persona-stage"]').text()).toBe('loyalty')
  })
})
