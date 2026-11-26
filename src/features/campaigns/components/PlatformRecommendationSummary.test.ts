import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import PlatformRecommendationSummary from './PlatformRecommendationSummary.vue'
import { useI18n } from '@/shared/utils/i18n'
import type { PlatformRecommendationsResult } from '../types'

/**
 * QA4-img18: warning platform slugs must render as a human-label chip
 * (e.g. "LinkedIn"), never as raw "[linkedin]" bracket text.
 */

function buildResult(overrides: Partial<PlatformRecommendationsResult> = {}): PlatformRecommendationsResult {
  return {
    success: true,
    recommendations: [],
    ...overrides,
  } as PlatformRecommendationsResult
}

describe('PlatformRecommendationSummary — warning platform chips (QA4-img18)', () => {
  const { setLang } = useI18n()

  beforeEach(() => setLang('en'))
  afterEach(() => setLang('en'))

  it('shows a "LinkedIn" chip for a platform slug and no chip for a null platform', () => {
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          warnings: [
            // The message does not name the platform, so the chip does.
            { type: 'reach', platform: 'linkedin', message: 'B2B reach is lower for this objective' },
            { type: 'budget', platform: null, message: 'Budget may be tight across three platforms' },
          ],
        }),
      },
    })

    const warningsCard = wrapper.find('[data-testid="rec-warnings"]')
    expect(warningsCard.exists()).toBe(true)

    const chips = wrapper.findAll('[data-testid="platform-warning-chip"]')
    expect(chips.map((c) => c.text())).toEqual(['LinkedIn'])

    // The message text is untouched and the first warning carries its chip
    expect(wrapper.find('[data-testid="rec-warning-0"]').text())
      .toContain('B2B reach is lower for this objective')
    expect(wrapper.find('[data-testid="rec-warning-1"]').text())
      .toContain('Budget may be tight across three platforms')
    expect(wrapper.find('[data-testid="rec-warning-1"]').find('[data-testid="platform-warning-chip"]').exists())
      .toBe(false)

    // No literal bracket text anywhere in the warnings card
    expect(warningsCard.text()).not.toContain('[')
    expect(warningsCard.text()).not.toContain(']')
  })

  it('falls back to a capitalized label for unknown slugs', () => {
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          warnings: [{ type: 'note', platform: 'pinterest', message: 'Boards are worth a separate test' }],
        }),
      },
    })

    expect(wrapper.find('[data-testid="platform-warning-chip"]').text()).toBe('Pinterest')
  })

  it('maps known slugs to their human labels', () => {
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          warnings: [
            { type: 'note', platform: 'google', message: 'A' },
            { type: 'note', platform: 'meta', message: 'B' },
          ],
        }),
      },
    })

    expect(wrapper.findAll('[data-testid="platform-warning-chip"]').map((c) => c.text()))
      .toEqual(['Google', 'Meta'])
  })

  it('renders no warnings card when there are no warnings', () => {
    const wrapper = mount(PlatformRecommendationSummary, { props: { result: buildResult() } })

    expect(wrapper.find('[data-testid="rec-warnings"]').exists()).toBe(false)
  })
})

describe('PlatformRecommendationSummary — budget split and warning wording (QA8, B-14)', () => {
  const { setLang } = useI18n()

  beforeEach(() => setLang('en'))
  afterEach(() => setLang('en'))

  const result = buildResult({
    recommendations: [
      { platform: 'meta', suitability_score: 85, recommended: true, budget_share: 55, rationale: '', key_strengths: [], risks: [], requirements: [] },
      { platform: 'google', suitability_score: 70, recommended: true, budget_share: 45, rationale: '', key_strengths: [], risks: [], requirements: [] },
    ],
    budget_fit: {
      assessment: 'Fits',
      // The English sentence the server used to build for every language.
      notes: 'Meta: 55% of the total budget (AED 5,500); Google: 45% of the total budget (AED 4,500)',
      suggested_channel_count: 2,
    },
  })

  it('states each share from the data, in the panel language, instead of the English sentence', () => {
    setLang('fa')
    const wrapper = mount(PlatformRecommendationSummary, {
      props: { result, totalBudget: 50000000, currency: 'IRT' },
    })

    const meta = wrapper.find('[data-testid="rec-budget-allocation-meta"]')
    expect(meta.exists()).toBe(true)
    expect(meta.text()).toContain('Meta')
    expect(meta.text()).toContain('۵۵٪ از بودجهٔ کل')
    expect(meta.text()).toContain('۲۷٬۵۰۰٬۰۰۰')
    expect(meta.text()).toContain('IRT')
    expect(wrapper.text()).not.toContain('of the total budget (')
  })

  it('shows the share alone when the budget is not set', () => {
    const wrapper = mount(PlatformRecommendationSummary, { props: { result } })
    expect(wrapper.find('[data-testid="rec-budget-allocation-google"]').text()).toContain('45% of the total budget')
  })

  it('keeps the model’s own guidance under the split, in the campaign language', () => {
    setLang('fa')
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          recommendations: [
            { platform: 'meta', suitability_score: 85, recommended: true, budget_share: 58, rationale: '', key_strengths: [], risks: [], requirements: [] },
            { platform: 'google', suitability_score: 50, recommended: true, budget_share: 42, rationale: '', key_strengths: [], risks: [], requirements: [] },
          ],
          // The split as the server sends it since QA8, with the guidance.
          budget_fit: {
            assessment: 'بودجه برای دو کانال کافی است.',
            notes: 'بیشترِ هزینه روی متا.',
            allocations: [
              { platform: 'meta', budget_share: 58, amount: 29000000, currency: 'IRT' },
              { platform: 'google', budget_share: 42, amount: 21000000, currency: 'IRT' },
            ],
            suggested_channel_count: 2,
          },
        }),
      },
    })

    // Amount and currency come from the server's split; they stay on one line.
    expect(wrapper.find('[data-testid="rec-budget-allocation-meta"]').text().replace(/\u00a0/g, ' '))
      .toContain('۲۹٬۰۰۰٬۰۰۰ IRT')
    expect(wrapper.find('[data-testid="rec-budget-notes"]').text()).toBe('بیشترِ هزینه روی متا.')
  })

  it('leaves out the English share sentence that older results hold as notes', () => {
    // Results produced before QA8 carry the sentence the server used to
    // build; the rows already say the same in the panel language.
    const wrapper = mount(PlatformRecommendationSummary, { props: { result } })
    expect(wrapper.find('[data-testid="rec-budget-notes"]').exists()).toBe(false)
  })

  it('does not repeat the platform when the warning already names it', () => {
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          warnings: [
            { type: 'budget', platform: 'meta', message: 'Meta needs a larger budget to reach enough people' },
            { type: 'reach', platform: 'google', message: 'Search volume is lower for this offer' },
          ],
        }),
      },
    })

    const first = wrapper.find('[data-testid="rec-warning-0"]')
    expect(first.find('[data-testid="platform-warning-chip"]').exists()).toBe(false)
    expect(first.text()).toContain('Meta needs a larger budget')
    expect(first.text()).not.toContain('Meta Meta')

    const second = wrapper.find('[data-testid="rec-warning-1"]')
    expect(second.find('[data-testid="platform-warning-chip"]').text()).toBe('Google')
    // A separator stands between the chip and the message. It is spaced with
    // no-break spaces so copying the line keeps them apart.
    expect(second.text().replace(/\u00a0/g, ' ')).toContain('Google · Search volume')
  })

  it('drops the chip when the message names the platform in Persian', () => {
    // The real Persian campaign: "برای لینکدین، صفحه شرکتی قوی…" under a
    // "LinkedIn" chip said the platform twice.
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          warnings: [
            { type: 'missing_prerequisite', platform: 'linkedin', message: 'برای لینکدین، صفحه شرکتی قوی ضروری است.' },
            { type: 'missing_prerequisite', platform: 'google', message: 'قبل از هر اجرای PPC، ساختار ردیابی آماده باشد.' },
            { type: 'budget', platform: 'meta', message: 'Metadata must be present on the landing page.' },
          ],
        }),
      },
    })

    expect(wrapper.find('[data-testid="rec-warning-0"]').find('[data-testid="platform-warning-chip"]').exists()).toBe(false)
    // Not named in the message: the chip stays.
    expect(wrapper.find('[data-testid="rec-warning-1"]').find('[data-testid="platform-warning-chip"]').text()).toBe('Google')
    // "metadata" is not the platform.
    expect(wrapper.find('[data-testid="rec-warning-2"]').find('[data-testid="platform-warning-chip"]').text()).toBe('Meta')
  })

  it('lays a warning line out in the direction of its message, not of the chip', () => {
    // `dir="auto"` on the line read the chip's Latin name and laid a Persian
    // message out left-to-right, with the chip at the far end.
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          warnings: [
            { type: 'missing_prerequisite', platform: 'google', message: 'قبل از هر اجرای PPC، ساختار ردیابی آماده باشد.' },
            { type: 'reach', platform: 'google', message: 'Search volume is lower for this offer' },
          ],
        }),
      },
    })

    const [persian, english] = wrapper.findAll('[data-testid^="rec-warning-"]')
    expect(persian.find('span[dir]').attributes('dir')).toBe('rtl')
    expect(english.find('span[dir]').attributes('dir')).toBe('ltr')
  })

  it('counts the suggested channels in the panel’s own digits', () => {
    setLang('fa')
    const wrapper = mount(PlatformRecommendationSummary, { props: { result } })
    expect(wrapper.find('[data-testid="rec-budget-channel-count"]').text()).toContain('۲ کانال پیشنهادی')
  })

  it('names the platform of a channel role instead of its internal slug', () => {
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          channel_strategy: {
            summary: 'Lead with Meta',
            platform_roles: [{ platform: 'meta', role: 'Primary conversion driver', funnel_stage: 'TOFU' }],
            cross_platform_relationships: [],
          },
        }),
      },
    })
    const role = wrapper.find('[data-testid="rec-role-meta"]')
    expect(role.text()).toContain('Meta · Awareness')
    expect(role.text()).not.toContain('meta ·')
    // "conversion" is a catalog role and is named as such; the rest of the
    // wording ("Primary … driver") says more and stays.
    expect(role.find('[data-testid="rec-role-line"]').text()).toBe('Meta · Awareness · Conversion')
    expect(role.find('[data-testid="rec-role-detail"]').text()).toBe('Primary conversion driver')
  })

  // The wording and stages the real model returned for the Persian test
  // campaign (client B-14: "Demand Capture", "google · BOFU").
  const persianCampaign = buildResult({
    channel_strategy: {
      summary: 'گوگل تقاضای موجود را می‌گیرد.',
      platform_roles: [
        { platform: 'google', role: 'Demand Capture', funnel_stage: 'BOFU' },
        { platform: 'linkedin', role: 'Demand Generation و Lead Qualification', funnel_stage: 'MOFU/BOFU' },
        { platform: 'meta', role: 'Awareness و Retargeting', funnel_stage: 'TOFU/MOFU' },
      ],
      cross_platform_relationships: [],
    },
  })

  it('names a role and its stages in the panel language, on a Persian panel', () => {
    setLang('fa')
    const wrapper = mount(PlatformRecommendationSummary, { props: { result: persianCampaign } })

    const lines = wrapper.findAll('[data-testid="rec-role-line"]').map((line) => line.text())
    expect(lines).toEqual([
      'Google · تبدیل · گرفتن تقاضای موجود',
      'LinkedIn · بررسی / تبدیل · ساخت تقاضا / صلاحیت‌سنجی سرنخ',
      'Meta · آگاهی / بررسی · هدف‌گیری مجدد / آگاهی‌سازی از برند',
    ])
    // The English wording only repeated those names, so it is not shown.
    expect(wrapper.find('[data-testid="rec-role-detail"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="rec-role-google"]').text()).not.toContain('Demand')
  })

  it('prefers the codes the server sends and keeps wording that adds detail', () => {
    setLang('fa')
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          channel_strategy: {
            summary: 's',
            platform_roles: [
              { platform: 'meta', role_codes: ['retargeting'], role: 'هدف‌گیری مجددِ بازدیدکنندگان لندینگ', funnel_stage: 'TOFU' },
            ],
            cross_platform_relationships: [],
          },
        }),
      },
    })
    const role = wrapper.find('[data-testid="rec-role-meta"]')
    expect(role.find('[data-testid="rec-role-line"]').text()).toBe('Meta · آگاهی · هدف‌گیری مجدد')
    expect(role.find('[data-testid="rec-role-detail"]').text()).toBe('هدف‌گیری مجددِ بازدیدکنندگان لندینگ')
  })

  it('shows a role that is none of the catalog’s as written', () => {
    const wrapper = mount(PlatformRecommendationSummary, {
      props: {
        result: buildResult({
          channel_strategy: {
            summary: 's',
            platform_roles: [{ platform: 'linkedin', role: 'Capture', funnel_stage: 'BOFU' }],
            cross_platform_relationships: [],
          },
        }),
      },
    })
    const role = wrapper.find('[data-testid="rec-role-linkedin"]')
    expect(role.find('[data-testid="rec-role-line"]').text()).toBe('LinkedIn · Conversion')
    expect(role.find('[data-testid="rec-role-detail"]').text()).toBe('Capture')
  })
})
