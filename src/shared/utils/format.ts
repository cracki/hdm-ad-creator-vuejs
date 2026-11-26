/**
 * Numbers, money and dates in the panel's language (QA8, T42; client B-24, B-25).
 *
 * The panel used to print a figure through the browser's default format and a
 * date through the US format wherever it stood ("Nov 22, 2026", 30000000), so
 * a Persian page mixed Latin and Persian digits and showed Gregorian dates.
 * Every figure the panel itself words goes through here. Text the AI wrote is
 * left as written.
 *
 * Persian: Persian digits, the Solar Hijri calendar. Arabic: Eastern Arabic
 * digits, the Gregorian calendar with Arabic month names.
 */
import { useI18n } from './i18n'

const LOCALES: Record<string, string> = { en: 'en-US', fa: 'fa-IR', ar: 'ar-EG' }

/** The locale a panel language formats with. */
export function panelLocale(lang: string | null | undefined): string {
  const code = String(lang || 'en').split('-')[0]
  return LOCALES[code] ?? LOCALES.en
}

type PanelLang = string | null | undefined

function toFinite(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

/** A number with the panel's digits and separators ("۵۰٬۰۰۰٬۰۰۰", "50,000,000"). */
export function formatNumber(
  value: unknown,
  lang: PanelLang,
  options: Intl.NumberFormatOptions = {},
): string {
  const n = toFinite(value)
  if (n == null) return ''
  return new Intl.NumberFormat(panelLocale(lang), options).format(n)
}

/** A share in percent ("۵۵٪", "55%"); `value` is 0–100. */
export function formatPercent(
  value: unknown,
  lang: PanelLang,
  options: Intl.NumberFormatOptions = {},
): string {
  const n = toFinite(value)
  if (n == null) return ''
  return new Intl.NumberFormat(panelLocale(lang), {
    style: 'percent',
    maximumFractionDigits: 0,
    ...options,
  }).format(n / 100)
}

// The name a currency is shown with after the amount. The campaign form
// offers these (see "camp.currency.*"); IRT is the Iranian toman, which has
// no ISO code of its own and reads as one abroad only by its name.
const CURRENCY_NAMES: Record<string, Record<'en' | 'fa' | 'ar', string>> = {
  USD: { en: 'USD', fa: 'دلار آمریکا', ar: 'دولار أمريكي' },
  EUR: { en: 'EUR', fa: 'یورو', ar: 'يورو' },
  AED: { en: 'AED', fa: 'درهم امارات', ar: 'درهم إماراتي' },
  GBP: { en: 'GBP', fa: 'پوند انگلیس', ar: 'جنيه إسترليني' },
  IRT: { en: 'IRT', fa: 'تومان', ar: 'تومان إيراني' },
  SAR: { en: 'SAR', fa: 'ریال عربستان', ar: 'ريال سعودي' },
  TRY: { en: 'TRY', fa: 'لیر ترکیه', ar: 'ليرة تركية' },
}

export function currencyName(code: string | null | undefined, lang: PanelLang): string {
  const key = String(code || '').trim().toUpperCase()
  const language = String(lang || 'en').split('-')[0] as 'en' | 'fa' | 'ar'
  return CURRENCY_NAMES[key]?.[language === 'fa' || language === 'ar' ? language : 'en'] ?? key
}

/**
 * An amount of money ("۵۰٬۰۰۰٬۰۰۰ تومان", "AED 5,500"): the amount with the
 * panel's digits, then the currency's name. Null when either is missing.
 */
export function formatMoney(
  amount: unknown,
  currency: string | null | undefined,
  lang: PanelLang,
  options: Intl.NumberFormatOptions = {},
): string | null {
  const n = toFinite(amount)
  const unit = currencyName(currency, lang)
  if (n == null || !unit) return null
  return `${formatNumber(n, lang, { maximumFractionDigits: 0, ...options })} ${unit}`
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (value == null || value === '') return null
  const d = new Date(value as string | number)
  return Number.isNaN(d.getTime()) ? null : d
}

/** A date ("۱ آذر ۱۴۰۵", "22 Nov 2026"); empty string when there is none. */
export function formatDate(
  value: unknown,
  lang: PanelLang,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const d = toDate(value)
  if (!d) return ''
  return new Intl.DateTimeFormat(panelLocale(lang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  }).format(d)
}

/** A date with its time ("۱ آذر ۱۴۰۵، ۱۷:۴۹"). */
export function formatDateTime(value: unknown, lang: PanelLang): string {
  const d = toDate(value)
  if (!d) return ''
  return new Intl.DateTimeFormat(panelLocale(lang), { dateStyle: 'medium', timeStyle: 'short' }).format(d)
}

/**
 * `formatNumber` and friends bound to the panel's current language, for
 * templates: `const f = useFormat()` then `{{ f.number(30000000) }}`.
 */
export function useFormat() {
  const { lang } = useI18n()
  const l = () => lang.value
  return {
    number: (value: unknown, options?: Intl.NumberFormatOptions) => formatNumber(value, l(), options),
    percent: (value: unknown, options?: Intl.NumberFormatOptions) => formatPercent(value, l(), options),
    money: (amount: unknown, currency: string | null | undefined, options?: Intl.NumberFormatOptions) =>
      formatMoney(amount, currency, l(), options),
    date: (value: unknown, options?: Intl.DateTimeFormatOptions) => formatDate(value, l(), options),
    dateTime: (value: unknown) => formatDateTime(value, l()),
  }
}
