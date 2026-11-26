import { describe, it, expect } from 'vitest'
import { textDirection } from './textDirection'

describe('textDirection (QA8, T45)', () => {
  it('follows the first strong letter, not a label that precedes it', () => {
    expect(textDirection('قبل از هر اجرای PPC، ساختار ردیابی آماده باشد.')).toBe('rtl')
    expect(textDirection('Search volume is lower for this offer')).toBe('ltr')
    // A Persian message that opens with a Latin product name.
    expect(textDirection('CRM پیام‌گستر را بسنجید')).toBe('ltr')
    expect(textDirection('برای CRM پیام‌گستر دمو بگیرید')).toBe('rtl')
  })

  it('ignores digits, punctuation and symbols', () => {
    expect(textDirection('۲۴/۷ پشتیبانی')).toBe('rtl')
    expect(textDirection('+98 21 88 00 00 00 —')).toBe('ltr')
    expect(textDirection('«سلام»')).toBe('rtl')
  })

  it('reads Arabic and Hebrew as right-to-left', () => {
    expect(textDirection('هذه المنصة لا تخدم إيران')).toBe('rtl')
    expect(textDirection('שלום עולם')).toBe('rtl')
  })

  it('is left-to-right when there is nothing to read', () => {
    expect(textDirection('')).toBe('ltr')
    expect(textDirection(null)).toBe('ltr')
    expect(textDirection(undefined)).toBe('ltr')
  })
})
