import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * QA8 (new finding 2): the brand-analysis PDF printed "Quality Tier: Poor -
 * Needs Major Revision" under the score. The tier read as a verdict on the
 * brand while the score behind it only recognised English markers (the
 * client's Persian brands were all "Poor"). The approved decision: the label
 * goes, the number and the per-component breakdown stay.
 */

const doc = vi.hoisted(() => {
  const texts: string[] = []
  const api = {
    texts,
    text: vi.fn((value: string) => { texts.push(String(value)) }),
    setFontSize: vi.fn(),
    setFont: vi.fn(),
    setTextColor: vi.fn(),
    addPage: vi.fn(),
    getNumberOfPages: vi.fn(() => 1),
    internal: { pageSize: { getHeight: () => 297, getWidth: () => 210 } },
    output: vi.fn(() => new Blob(['pdf'])),
    getImageProperties: vi.fn(() => ({ width: 100, height: 100 })),
    addImage: vi.fn(),
    splitTextToSize: vi.fn((value: string) => [String(value)]),
    getTextWidth: vi.fn((value: string) => String(value).length * 2),
  }
  return api
})

// Any jsPDF method the export calls that the spy above does not list is a no-op.
const tolerantDoc = new Proxy(doc, {
  get(target, prop) {
    if (prop in target) return target[prop]
    return vi.fn()
  },
})

vi.mock('jspdf', () => ({ jsPDF: class { constructor() { return tolerantDoc } } }))
vi.mock('jspdf-autotable', () => ({ default: vi.fn() }))
vi.mock('./download', () => ({ triggerDownload: vi.fn() }))
vi.mock('@/shared/assets/hdm-logo-base64', () => ({ hdmLogoBase64: 'data:image/png;base64,AAAA' }))

import { exportBrandAnalysisPDF } from './exportBrandAnalysis'
import { triggerDownload } from './download'

const run = {
  quality_report: {
    overall_score: 78,
    component_scores: { completeness: 20, specificity: 10, language_quality: 15 },
    recommendations: [],
    quality_tier: 'Acceptable',
  },
} as never

beforeEach(() => {
  doc.texts.length = 0
  vi.clearAllMocks()
})

describe('brand analysis PDF — quality report (QA8)', () => {
  it('prints the score and the component breakdown but no tier label', async () => {
    await exportBrandAnalysisPDF(run, 'Mahak')

    expect(triggerDownload).toHaveBeenCalledTimes(1)
    const written = doc.texts.join('\n')
    expect(written).toContain('Quality Report')
    expect(written).toContain('Overall Score')
    expect(written).toContain('20')
    expect(written).not.toContain('Quality Tier')
    expect(written).not.toContain('Acceptable')
  })

  it('never prints the former "Poor" wording whatever the tier says', async () => {
    await exportBrandAnalysisPDF(
      { ...run, quality_report: { ...run.quality_report, overall_score: 31, quality_tier: 'Poor - Needs Major Revision' } } as never,
      'Mahak',
    )

    const written = doc.texts.join('\n')
    expect(written).toContain('Overall Score')
    expect(written).not.toMatch(/Poor|Major Revision/)
  })
})
