import { describe, it, expect } from 'vitest'
import { formatNumber, formatPercent, formatMoney, currencyName, formatDate, formatDateTime } from './format'

/**
 * QA8 (T42; client B-24, B-25): the Persian panel mixed Latin and Persian
 * digits ("29" on a dashboard card, "۱۳۲٬۲۶۵" next to it) and showed dates as
 * "11/22/2026, 2:19:46 PM".
 */
describe('panel formats follow the panel language (QA8, T42)', () => {
  it('numbers carry the panel’s digits and thousand separators', () => {
    expect(formatNumber(50000000, 'fa')).toBe('۵۰٬۰۰۰٬۰۰۰')
    expect(formatNumber('30000000', 'fa')).toBe('۳۰٬۰۰۰٬۰۰۰')
    expect(formatNumber(66.834, 'fa', { maximumFractionDigits: 1 })).toBe('۶۶٫۸')
    expect(formatNumber(2140, 'en')).toBe('2,140')
    expect(formatNumber(50000000, 'ar')).toBe('٥٠٬٠٠٠٬٠٠٠')
    // A language code with a region, or an unknown one, still formats.
    expect(formatNumber(140, 'fa-IR')).toBe('۱۴۰')
    expect(formatNumber(140, 'de')).toBe('140')
  })

  it('a number that is not one comes out empty, never NaN', () => {
    expect(formatNumber(null, 'fa')).toBe('')
    expect(formatNumber('', 'fa')).toBe('')
    expect(formatNumber('abc', 'fa')).toBe('')
    expect(formatNumber(undefined, 'en')).toBe('')
  })

  it('percent is written with the panel’s percent sign', () => {
    expect(formatPercent(55, 'fa')).toBe('۵۵٪')
    expect(formatPercent(66.84, 'fa')).toBe('۶۷٪')
    expect(formatPercent(55, 'en')).toBe('55%')
  })

  it('money names its currency in the panel language', () => {
    expect(formatMoney(50000000, 'IRT', 'fa')).toBe('۵۰٬۰۰۰٬۰۰۰ تومان')
    expect(formatMoney(5500, 'AED', 'en')).toBe('5,500 AED')
    expect(formatMoney(5500, 'aed', 'fa')).toBe('۵٬۵۰۰ درهم امارات')
    expect(currencyName('USD', 'ar')).toBe('دولار أمريكي')
    // A currency the panel does not know is shown by its code.
    expect(formatMoney(10, 'JPY', 'fa')).toBe('۱۰ JPY')
    expect(formatMoney(null, 'IRT', 'fa')).toBeNull()
    expect(formatMoney(10, null, 'fa')).toBeNull()
  })

  it('dates are Solar Hijri in Persian and keep the calendar elsewhere', () => {
    const value = '2026-11-22T14:19:46Z'
    expect(formatDate(value, 'fa', { timeZone: 'UTC' })).toBe('۱ آذر ۱۴۰۵')
    expect(formatDate(value, 'en', { timeZone: 'UTC' })).toBe('Nov 22, 2026')
    expect(formatDate(value, 'ar', { timeZone: 'UTC' })).toBe('٢٢ نوفمبر ٢٠٢٦')
    expect(formatDateTime(value, 'fa')).toContain('۱۴۰۵')
    expect(formatDate(null, 'fa')).toBe('')
    expect(formatDate('not a date', 'fa')).toBe('')
  })
})
