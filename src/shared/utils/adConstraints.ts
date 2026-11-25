/**
 * Platform ad constraints (QA8, A31).
 *
 * The backend is the source of truth (`campaign/rules/ad_constraints.py`) and
 * sends `constraints` with every ad; the approval gate applies the very same
 * numbers. `FALLBACK_CONSTRAINTS` mirrors that table only for ads the API
 * produced before the field existed. The editor used to carry a second,
 * different table of its own — a "Primary Text x/90" counter on Google ads,
 * which have no primary text, and 150/100 for LinkedIn where the platform
 * allows 600/200 — so its counters disagreed with what the platform accepts.
 */

export type CopyField = 'headline' | 'primary_text' | 'description'

export interface FieldLimit {
  min: number
  max: number
}

/** Only the fields the platform shows are listed (Google has no primary text). */
export type PlatformConstraints = Partial<Record<CopyField, FieldLimit>>

export const FALLBACK_CONSTRAINTS: Record<string, PlatformConstraints> = {
  google: { headline: { min: 0, max: 30 }, description: { min: 0, max: 90 } },
  meta: {
    headline: { min: 0, max: 40 },
    primary_text: { min: 0, max: 125 },
    description: { min: 0, max: 30 },
  },
  linkedin: {
    headline: { min: 0, max: 70 },
    primary_text: { min: 0, max: 600 },
    description: { min: 0, max: 200 },
  },
}

/** The platforms count a run of whitespace as one character. */
export function platformLength(text: string | null | undefined): number {
  return (String(text ?? '').match(/\S+/g) ?? []).join(' ').length
}

export function resolveConstraints(
  platform: string | null | undefined,
  fromApi?: PlatformConstraints | null,
): PlatformConstraints {
  if (fromApi && Object.keys(fromApi).length > 0) return fromApi
  const key = String(platform ?? 'meta').toLowerCase()
  return FALLBACK_CONSTRAINTS[key] ?? FALLBACK_CONSTRAINTS.meta
}

export interface ConstraintOverrun {
  field: CopyField
  length: number
  max: number
  over: number
}

/** Every copy field that is longer than its limit, in display order. */
export function findOverruns(
  constraints: PlatformConstraints,
  copy: Partial<Record<CopyField, string | null | undefined>>,
): ConstraintOverrun[] {
  return (['headline', 'primary_text', 'description'] as CopyField[])
    .filter((field) => constraints[field])
    .map((field) => {
      const length = platformLength(copy[field])
      const max = constraints[field]!.max
      return { field, length, max, over: Math.max(0, length - max) }
    })
    .filter((item) => item.over > 0)
}
