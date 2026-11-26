<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle, Target, Wallet, Link2, GitBranch } from 'lucide-vue-next'
import { useI18n } from '@/shared/utils/i18n'
import {
  platformRoleCodes,
  platformRoleLabelKey,
  roleWordingAddsDetail,
} from '@/shared/utils/labels'
import { funnelStageLabelKeys } from '../types'
import { textDirection } from '@/shared/utils/textDirection'
import type { PlatformRecommendationsResult, PlatformRole } from '../types'

const props = defineProps<{
  result: PlatformRecommendationsResult
  /** The campaign's total budget and currency, to state each share in money. */
  totalBudget?: number | null
  currency?: string | null
}>()
const { t, lang } = useI18n()

const warnings = computed(() => props.result.warnings ?? [])
const roles = computed(() => props.result.channel_strategy?.platform_roles ?? [])
const relationships = computed(() => props.result.channel_strategy?.cross_platform_relationships ?? [])
const budgetFit = computed(() => props.result.budget_fit ?? null)

// Warnings carry a normalized platform slug (or null); render a human
// label chip instead of raw "[slug]" text.
const PLATFORM_WARNING_LABELS: Record<string, string> = {
  google: 'Google',
  meta: 'Meta',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  x: 'X',
  bing: 'Bing',
}

function platformWarningLabel(slug: string | null | undefined): string {
  if (!slug) return ''
  return PLATFORM_WARNING_LABELS[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1)
}

// QA8 (B-14): a warning written as "Meta needs a bigger budget…" came out as
// "Meta Meta needs…" — the chip and the message both named the platform. The
// chip is dropped when the message already names it, in English or in the
// campaign's own language ("برای لینکدین، …").
const PLATFORM_OTHER_NAMES: Record<string, string[]> = {
  google: ['گوگل', 'جوجل'],
  meta: ['متا', 'ميتا', 'ميتا'],
  linkedin: ['لینکدین', 'لينكدين', 'لينكد إن'],
}

function warningNamesItsPlatform(warning: { platform?: string | null; message?: string }): boolean {
  const slug = String(warning.platform ?? '')
  const message = String(warning.message ?? '').toLowerCase()
  if (!slug || !message) return false
  const label = platformWarningLabel(slug).toLowerCase()
  const englishNames = label ? [label, slug] : [slug]
  if (englishNames.some((name) => new RegExp(`(?<![a-z])${name}(?![a-z])`).test(message))) return true
  return (PLATFORM_OTHER_NAMES[slug] ?? []).some((name) => message.includes(name))
}

const NUMBER_LOCALES: Record<string, string> = { en: 'en-US', fa: 'fa-IR', ar: 'ar' }

function panelNumber(maximumFractionDigits = 0): Intl.NumberFormat {
  return new Intl.NumberFormat(NUMBER_LOCALES[lang.value] ?? 'en-US', { maximumFractionDigits })
}

// QA8 (A23): the budget split is rendered from the data, in the panel
// language. It used to be an English sentence built on the server ("Google:
// 55% of the total budget (AED 5,500)") whatever language the panel was in.
// The server now sends the split as data; a result produced before that
// still carries the share on each recommendation.
const budgetAllocations = computed(() => {
  const stated = new Map(
    (props.result.budget_fit?.allocations ?? []).map((item) => [item.platform, item]),
  )
  const items: { platform: string; label: string; share: string; amount: string | null; currency: string | null }[] = []
  for (const rec of props.result.recommendations ?? []) {
    const share = rec.budget_share
    if (typeof share !== 'number') continue
    const fromServer = stated.get(rec.platform)
    const currency = fromServer?.currency ?? props.currency ?? null
    let amount: number | null = fromServer?.amount ?? null
    if (amount == null && props.totalBudget != null) {
      amount = (Number(props.totalBudget) * share) / 100
    }
    items.push({
      platform: rec.platform,
      label: platformWarningLabel(rec.platform),
      share: panelNumber().format(share),
      amount: amount == null ? null : panelNumber(amount % 1 ? 2 : 0).format(amount),
      currency,
    })
  }
  return items
})

// The sentence the server used to build instead of data. Results produced
// before QA8 still hold it as their notes; it must not be shown next to the
// split it duplicates — in any language.
const LEGACY_SHARE_SENTENCE =
  /^(?:[A-Za-z]+: \d+% of the total budget(?: \([A-Z]{3} [\d,.]+\))?)(?:; [A-Za-z]+: \d+% of the total budget(?: \([A-Z]{3} [\d,.]+\))?)*\.?$/

// The model's own spend guidance, which comes in the campaign language.
const guidance = computed(() => {
  const notes = props.result.budget_fit?.notes?.trim() ?? ''
  return notes && !LEGACY_SHARE_SENTENCE.test(notes) ? notes : ''
})

// QA8 (B-24): the count in the panel's own digits ("۲ کانال", not "2 کانال").
const suggestedChannelCount = computed(() => {
  const count = props.result.budget_fit?.suggested_channel_count
  return typeof count === 'number' ? panelNumber().format(count) : null
})

// QA8 (B-14): a platform's line reads in the panel language. Its stages
// ("MOFU/BOFU" was shown as one bare acronym) and what it does in the mix
// ("Demand Capture" in a Persian campaign) are both looked up, never taken
// as written.
const STAGE_SEPARATOR = /\s*(?:\/|\+|,|&| و )\s*/

function stageNames(stage: string | null | undefined): string[] {
  const names: string[] = []
  for (const part of String(stage ?? '').split(STAGE_SEPARATOR)) {
    const keys = funnelStageLabelKeys(part)
    const name = keys.length ? keys.map((key) => t(key)).join(' / ') : part.trim()
    if (name && !names.includes(name)) names.push(name)
  }
  return names
}

function roleNames(role: PlatformRole): string[] {
  return platformRoleCodes(role.role_codes, role.role).map((code) => t(platformRoleLabelKey(code)))
}

// "Google · Conversion · Demand capture": the platform, then its stages
// ("Consideration / Conversion"), then its roles, each group joined by a slash.
function roleLine(role: PlatformRole): string {
  return [
    platformWarningLabel(role.platform),
    ...[stageNames(role.funnel_stage).join(' / '), roleNames(role).join(' / ')].filter(Boolean),
  ].join(' · ')
}

// The role's free wording, when it says more than the names above.
function roleDetail(role: PlatformRole): string {
  return roleWordingAddsDetail(role.role) ? role.role : ''
}
</script>

<template>
  <div class="space-y-3" data-testid="platform-rec-summary">
    <!-- Channel strategy -->
    <div v-if="result.channel_strategy?.summary" class="surface-card p-4">
      <div class="flex items-center gap-2 mb-2">
        <Target class="h-4 w-4 text-primary shrink-0" />
        <div class="text-sm font-semibold">{{ t('platform.recStrategy') }}</div>
      </div>
      <p class="text-xs text-muted-foreground leading-relaxed" dir="auto" data-testid="rec-strategy-summary">
        {{ result.channel_strategy.summary }}
      </p>
      <div v-if="roles.length" class="mt-3 space-y-2">
        <div
          v-for="role in roles"
          :key="role.platform"
          class="flex items-start gap-2 text-xs"
          :data-testid="`rec-role-${role.platform}`"
        >
          <GitBranch class="h-3 w-3 text-muted-foreground shrink-0 mt-0.5" />
          <div class="min-w-0">
            <!-- Platform, stages and role, all named in the panel language. -->
            <div class="font-medium" data-testid="rec-role-line">{{ roleLine(role) }}</div>
            <div v-if="roleDetail(role)" class="text-muted-foreground" dir="auto" data-testid="rec-role-detail">
              {{ roleDetail(role) }}
            </div>
          </div>
        </div>
      </div>
      <div v-if="relationships.length" class="mt-3 space-y-1">
        <div
          v-for="(rel, i) in relationships"
          :key="i"
          class="text-[11px] text-muted-foreground flex items-start gap-1.5"
        >
          <Link2 class="h-3 w-3 shrink-0 mt-0.5" />
          <span>{{ rel }}</span>
        </div>
      </div>
    </div>

    <!-- Budget fit -->
    <div v-if="budgetFit?.assessment || budgetAllocations.length || guidance" class="surface-card p-4">
      <div class="flex items-center gap-2 mb-2">
        <Wallet class="h-4 w-4 text-primary shrink-0" />
        <div class="text-sm font-semibold">{{ t('platform.recBudgetFit') }}</div>
        <span
          v-if="suggestedChannelCount != null"
          class="text-[11px] px-2 py-0.5 rounded-full bg-overlay-light text-muted-foreground ms-auto"
          data-testid="rec-budget-channel-count"
        >
          {{ t('platform.recSuggestedChannels', { count: suggestedChannelCount }) }}
        </span>
      </div>
      <p v-if="budgetFit?.assessment" class="text-xs font-medium" dir="auto" data-testid="rec-budget-assessment">
        {{ budgetFit.assessment }}
      </p>
      <ul v-if="budgetAllocations.length" class="mt-2 space-y-1" data-testid="rec-budget-allocations">
        <li
          v-for="item in budgetAllocations"
          :key="item.platform"
          class="text-xs text-muted-foreground flex items-center justify-between gap-3"
          :data-testid="`rec-budget-allocation-${item.platform}`"
        >
          <span class="font-medium text-foreground">{{ item.label }}</span>
          <span class="min-w-0 text-end">
            {{ t('platform.recBudgetShare', { share: item.share }) }}<template v-if="item.amount != null"> ·&nbsp;{{ item.amount }}<template v-if="item.currency">&nbsp;{{ item.currency }}</template></template>
          </span>
        </li>
      </ul>
      <!-- The model's spend guidance, in the campaign language. The English
           share sentence older results hold as notes is recognised and left
           out: the rows above say the same thing in the panel language. -->
      <p v-if="guidance" class="text-xs text-muted-foreground leading-relaxed mt-2" dir="auto" data-testid="rec-budget-notes">
        {{ guidance }}
      </p>
    </div>

    <!-- Warnings -->
    <div
      v-if="warnings.length"
      class="surface-card p-4 border-accent-amber/40"
      data-testid="rec-warnings"
    >
      <div class="flex items-center gap-2 mb-2">
        <AlertTriangle class="h-4 w-4 text-accent-amber shrink-0" />
        <div class="text-sm font-semibold">{{ t('platform.recWarnings') }}</div>
      </div>
      <div class="space-y-1.5">
        <div
          v-for="(w, i) in warnings"
          :key="i"
          class="text-xs text-muted-foreground flex items-start gap-1.5"
          :data-testid="`rec-warning-${i}`"
        >
          <span class="text-accent-amber shrink-0">•</span>
          <!-- The line takes its direction from the message, so the chip
               sits next to the bullet in a right-to-left panel. `dir="auto"`
               here read the chip's Latin name and laid the line out
               left-to-right (QA8, B-14). -->
          <span :dir="textDirection(w.message)" class="min-w-0 flex-1">
            <template v-if="w.platform && !warningNamesItsPlatform(w)">
              <span
                class="inline-block dir=ltr text-[11px] px-2 py-0.5 rounded-full bg-overlay-light text-muted-foreground font-medium"
                data-testid="platform-warning-chip"
              >{{ platformWarningLabel(w.platform) }}</span>
              <!-- A real separator, spaced in the text itself: the chip used to
                   touch the message ("Googleبرای") in right-to-left text. -->
              <span aria-hidden="true">&nbsp;·&nbsp;</span>
            </template>
            <span>{{ w.message }}</span>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
