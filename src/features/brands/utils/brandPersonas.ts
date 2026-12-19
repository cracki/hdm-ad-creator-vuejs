interface BrandPersona {
  id: string
  name: string
  description: string
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function text(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string').join(' · ').trim()
  return ''
}

export function brandPersonasFromAnalysis(
  profile: unknown,
  labels: { primary: string; secondary: string },
): BrandPersona[] {
  const audience = record(profile).target_audience
  const groups = Array.isArray(audience) ? { primary: audience } : record(audience)

  return Object.entries(groups).flatMap(([group, value]) => {
    const items = Array.isArray(value) ? value : [value]
    return items.flatMap((item, index) => {
      const persona = record(item)
      const customName = text(persona.persona_name) || text(persona.name)
      const description = text(persona.summary) || text(persona.description) || [
        text(record(persona.demographics).occupation),
        text(record(persona.psychographics).lifestyle),
        text(persona.motivations),
      ].filter(Boolean).join(' · ')
      if (!customName && !description) return []

      const groupLabel = group === 'primary' || group === 'secondary' ? labels[group] : group
      const name = customName || (items.length > 1 ? `${groupLabel} ${index + 1}` : groupLabel)
      return [{ id: `brand-persona-${group}-${index}`, name, description }]
    })
  })
}
