import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import AdCopyEditor from './AdCopyEditor.vue'
import { useI18n } from '@/shared/utils/i18n'
import { platformLength } from '@/shared/utils/adConstraints'

/**
 * QA8 (A31, A61): the editor's counters must be the platform's real limits —
 * the ones the API sends and the backend approval gate applies — and a
 * Persian call to action must survive the edit sheet. The editor used to
 * carry its own limit table (a "Primary Text x/90" counter on Google ads),
 * hard-coded English labels and an English-only CTA list, so a Persian CTA
 * showed as an empty field.
 */

const PERSIAN_CTA = 'همین حالا بررسی کنید'
const BASE_AD = {
  headline: 'حسابداری ساده برای فروشگاه شما',
  primary_text: 'نرم افزار حسابداری محک حسابداری کسب و کار شما را ساده می‌کند.',
  description: 'حسابداری فروشگاهی',
  cta: PERSIAN_CTA,
}
const CATALOG = ['همین حالا رزرو کنید', 'شروع کنید', 'استعلام قیمت']

function mountEditor(props: Record<string, unknown> = {}) {
  return mount(AdCopyEditor, {
    props: { ad: BASE_AD, platform: 'google', startEditing: true, ...props },
  })
}

function counter(wrapper: ReturnType<typeof mountEditor>, field: string) {
  return wrapper.find(`[data-testid="ad-copy-counter-${field}"]`)
}

describe('AdCopyEditor — counters are the platform limits (QA8, A31)', () => {
  const { setLang } = useI18n()
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('en'))

  it('has no primary-text counter on Google, where the field does not exist', () => {
    const wrapper = mountEditor()
    expect(counter(wrapper, 'primary_text').exists()).toBe(false)
    expect(wrapper.find('[data-loc="ad-copy-editor.primary-text-input"]').exists()).toBe(false)
    expect(counter(wrapper, 'headline').text()).toBe(`${platformLength(BASE_AD.headline)}/30`)
    expect(counter(wrapper, 'description').text()).toBe(`${platformLength(BASE_AD.description)}/90`)
  })

  it('shows the primary-text counter where the platform has the field', () => {
    const wrapper = mountEditor({ platform: 'meta' })
    expect(counter(wrapper, 'primary_text').text()).toBe(`${platformLength(BASE_AD.primary_text)}/125`)
    // LinkedIn allows 600, not the 150 the old local table claimed.
    const linkedin = mountEditor({ platform: 'linkedin' })
    expect(counter(linkedin, 'primary_text').text()).toBe(`${platformLength(BASE_AD.primary_text)}/600`)
    expect(counter(linkedin, 'description').text()).toBe(`${platformLength(BASE_AD.description)}/200`)
  })

  it('uses the limits the API sends over any local table', () => {
    const wrapper = mountEditor({
      constraints: { headline: { min: 0, max: 12 }, description: { min: 0, max: 40 } },
    })
    expect(counter(wrapper, 'headline').text()).toBe(`${platformLength(BASE_AD.headline)}/12`)
    expect(counter(wrapper, 'description').text()).toBe(`${platformLength(BASE_AD.description)}/40`)
  })

  it('flags a field that is over the limit and says by how much', () => {
    const headline = 'ع'.repeat(45)
    const wrapper = mountEditor({ ad: { ...BASE_AD, headline } })
    expect(counter(wrapper, 'headline').text()).toBe('45/30')
    expect(counter(wrapper, 'headline').classes()).toContain('text-destructive')
    expect(wrapper.find('[data-testid="ad-copy-over-headline"]').text()).toContain(
      '15 characters over the limit',
    )
    expect(wrapper.find('[data-testid="ad-copy-over-description"]').exists()).toBe(false)
  })

  it('counts a run of whitespace as one character, as the platforms do', () => {
    const wrapper = mountEditor({ ad: { ...BASE_AD, headline: 'a  \n b' } })
    expect(counter(wrapper, 'headline').text()).toBe('3/30')
  })
})

describe('AdCopyEditor — call to action (QA8, A61)', () => {
  const { setLang } = useI18n()
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('en'))

  it('keeps the current call to action selected and lists the campaign catalog', async () => {
    const wrapper = mountEditor({ allowedCtas: CATALOG })
    const select = wrapper.find('[data-loc="ad-copy-editor.cta-select"]')
    // A61: the Persian CTA used to match none of the hard-coded English options.
    expect((select.element as HTMLSelectElement).value).toBe(PERSIAN_CTA)
    const options = wrapper.findAll('option').map((option) => option.text())
    expect(options).toEqual([PERSIAN_CTA, ...CATALOG])
    // "Start Free Trial" is gone: it states something about the brand.
    expect(options.some((text) => /free trial|get offer|shop now/i.test(text))).toBe(false)

    await select.setValue('استعلام قیمت')
    await wrapper.find('[data-loc="ad-copy-editor.toggle-edit-btn"]').trigger('click')
    expect(wrapper.emitted('update')![0][0]).toMatchObject({ cta: 'استعلام قیمت' })
  })

  it('lets the user write a call to action when the campaign has no catalog', () => {
    const wrapper = mountEditor()
    expect(wrapper.find('[data-loc="ad-copy-editor.cta-select"]').exists()).toBe(false)
    expect(wrapper.find('[data-loc="ad-copy-editor.cta-input"]').exists()).toBe(true)
  })
})

describe('AdCopyEditor — labels follow the panel language (QA8)', () => {
  const { setLang } = useI18n()
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('en'))

  it('shows English labels in the English panel', () => {
    const text = mountEditor().text()
    expect(text).toContain('Ad Copy')
    expect(text).toContain('Headline')
    expect(text).toContain('Save')
  })

  it('shows Persian labels in the Persian panel', () => {
    setLang('fa')
    const text = mountEditor().text()
    expect(text).toContain('متن آگهی')
    expect(text).toContain('تیتر')
    expect(text).toContain('دعوت به اقدام')
    expect(text).not.toContain('Headline')
    expect(text).not.toContain('Primary Text')
  })
})
