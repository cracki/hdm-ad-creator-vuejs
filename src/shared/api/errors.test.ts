import { describe, it, expect } from 'vitest'
import { apiErrorMessage } from './errors'

/** QA8 (T32; client A20, C63): one reader of an API error. */
const t = (key: string) => `⟨${key}⟩`

describe('apiErrorMessage (QA8, T32)', () => {
  it('names a machine-readable failure code in the panel language', () => {
    const error = { response: { data: { detail: 'Ad is over the limits', detail_code: 'ad_over_limit' } } }
    expect(apiErrorMessage(error, t)).toBe('⟨error.adOverLimit⟩')
  })

  it('falls back to the detail text for a code the panel does not know', () => {
    const error = { response: { data: { detail: 'No platforms selected.', detail_code: 'no_platforms' } } }
    expect(apiErrorMessage(error, t)).toBe('No platforms selected.')
  })

  it('reads the detail text', () => {
    expect(apiErrorMessage({ response: { data: { detail: 'Campaign is missing: visual.' } } }, t)).toBe(
      'Campaign is missing: visual.',
    )
    // A string body is the detail itself.
    expect(apiErrorMessage({ response: { data: 'Nope' } }, t)).toBe('Nope')
  })

  it('falls back through the axios message to the panel\'s wording', () => {
    expect(apiErrorMessage({ message: 'Network Error' }, t)).toBe('Network Error')
    expect(apiErrorMessage({}, t)).toBe('⟨error.generic⟩')
    expect(apiErrorMessage(null, t)).toBe('⟨error.generic⟩')
  })
})
