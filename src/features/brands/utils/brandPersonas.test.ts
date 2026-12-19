import { describe, expect, it } from 'vitest'
import { brandPersonasFromAnalysis } from './brandPersonas'

const labels = { primary: 'مخاطب اصلی', secondary: 'مخاطب ثانویه' }

describe('brand audiences in campaign tools', () => {
  it('uses the saved analysis when the audience record has no persona name or summary', () => {
    const profile = {
      target_audience: {
        primary: { summary: '', demographics: { occupation: 'خانواده‌ها' }, motivations: ['تماشای خانوادگی'] },
        secondary: { summary: 'علاقه‌مندان به سریال' },
      },
    }

    expect(brandPersonasFromAnalysis(profile, labels)).toEqual([
      { id: 'brand-persona-primary-0', name: 'مخاطب اصلی', description: 'خانواده‌ها · تماشای خانوادگی' },
      { id: 'brand-persona-secondary-0', name: 'مخاطب ثانویه', description: 'علاقه‌مندان به سریال' },
    ])
  })

  it('keeps named personas and skips empty records', () => {
    const profile = {
      target_audience: {
        primary: [{ persona_name: 'خانوادهٔ مسافر', description: 'جست‌وجوی سفر' }, {}],
      },
    }

    expect(brandPersonasFromAnalysis(profile, labels)).toEqual([
      { id: 'brand-persona-primary-0', name: 'خانوادهٔ مسافر', description: 'جست‌وجوی سفر' },
    ])
  })
})
