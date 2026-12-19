/**
 * One reader of an API error (QA8, T32; client A20, C63).
 *
 * The backend's errors are `{detail, …}`; axios failures carry a `message`;
 * the rest have nothing. Every page used to dig `response.data.detail` out
 * of the rejection itself, each with its own fallback sentence — some in
 * English ("Failed to save"). They now read one `apiErrorMessage`, which
 * takes the panel's own `t` and honors the `detail_code` key the API sets on
 * machine-readable failures.
 */

export interface ApiErrorShape {
  response?: { data?: { detail?: unknown; detail_code?: unknown; [key: string]: unknown } | string }
  message?: string
  code?: unknown
}

/** A `t` whose key is any string; the panel's `t` satisfies it. */
export type TranslateFn = (key: never, params?: Record<string, string | number>) => string

// Machine-readable failure codes the API sets (QA8, T32), with the wording
// each takes. A code not listed falls back to the `detail` text.
const DETAIL_CODE_KEYS: Record<string, string> = {
  ad_over_limit: 'error.adOverLimit',
  ad_refinement_not_applied: 'error.adRefinementNotApplied',
  missing_visual: 'error.missingVisual',
  platform_unavailable: 'error.platformUnavailable',
  website_scan_blocked: 'error.websiteScanBlocked',
  llm_timeout: 'error.llmTimeout',
  rate_limited: 'error.rateLimited',
}

export function apiErrorMessage(
  error: unknown,
  t: (key: any, params?: Record<string, string | number>) => string,
  fallbackKey: any = 'error.generic',
): string {
  const err = error as ApiErrorShape
  const data = err?.response?.data
  if (data && typeof data === 'object') {
    // A code the panel can name beats any server prose.
    const code = typeof data.detail_code === 'string' ? data.detail_code : ''
    if (code && DETAIL_CODE_KEYS[code]) {
      return t(DETAIL_CODE_KEYS[code])
    }
    if (typeof data.detail === 'string' && data.detail.trim()) return data.detail.trim()
  }
  if (typeof data === 'string' && data.trim()) return data.trim()
  if (typeof err?.message === 'string' && err.message.trim()) return err.message.trim()
  return t(fallbackKey)
}
