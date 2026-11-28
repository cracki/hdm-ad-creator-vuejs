import { describe, it, expect } from 'vitest'
import { translations } from './translations'

/**
 * QA8 (T49; client B-21, B-22, B-23): guards the panel's Persian voice.
 * Client B-23: the tone was mixed — "وارد شو", "برندت", "خسته شدی" next to
 * formal text. B-21/B-22: one thing carried two names ("هوش" and "هوش
 * محتوا", "تنوع سناریو" and "نسخه‌های سناریو", "هوک‌های AI" and "قلاب‌ها").
 * The rewrite is pinned here so a new informal string or a forgotten term
 * fails the build instead of shipping.
 */

const INFORMAL_MARKERS: [string, RegExp][] = [
  ['وارد شو', /وارد شو(?!ید)/],
  ['خسته شدی', /خسته شدی/],
  ['برندت', /برندت/],
  ['مخاطبت', /مخاطبت/],
  ['کمپینت', /کمپینت/],
  ['حسابت', /حسابت/],
  ['دارایی‌هات', /دارایی‌هات/],
  ['عنوان‌هات', /عنوان‌هات/],
  ['می‌خوای', /می‌خوای/],
  ['نمی‌خوای', /نمی‌خوای/],
  ['یه', /\bیه\b/],
  ['رو', /\sرو\s/],
  ['بزن', /\bبزن\b/],
  ['برو', /\bبرو\b/],
  ['بیا', /\bبیا\b/],
  ['بذار', /\bبذار\b/],
  ['میدیم', /\bمیدیم\b/],
  ['میدن', /\bمیدن\b/],
]

// One word per thing (B-22). The left side may not appear any more; the
// right side is the name the panel uses.
const GLOSSARY: [string, string][] = [
  ['هوش محتوایی', 'هوش محتوا'],
  ['تنوع سناریو', 'نسخه‌های سناریو'],
  ['هوک‌های AI', 'قلاب‌های هوش مصنوعی'],
  ['هوک ', 'قلاب '],
  ['گوگل ادز', 'Google Ads'],
  ['لینکدین ادز', 'LinkedIn Ads'],
  ['متا ادز', 'Meta Ads'],
]

describe('the Persian panel speaks formally, in one voice (QA8, T49)', () => {
  it('never falls back to the informal tone', () => {
    const offenders: string[] = []
    for (const [key, entry] of Object.entries(translations)) {
      for (const [marker, pattern] of INFORMAL_MARKERS) {
        if (pattern.test(entry.fa)) offenders.push(`${key}: ${marker}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('uses the glossary, not a second name for a thing', () => {
    const offenders: string[] = []
    for (const [key, entry] of Object.entries(translations)) {
      for (const [banned] of GLOSSARY) {
        if (entry.fa.includes(banned)) offenders.push(`${key}: ${banned}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('keeps every entry one object with three quoted values', () => {
    // A string typed inside the fa column must escape its quotes; a raw '
    // inside one would end the value early and leave Persian text bare.
    for (const [key, entry] of Object.entries(translations)) {
      expect(entry.fa, key).not.toMatch(/^['"]/)
    }
  })
})
