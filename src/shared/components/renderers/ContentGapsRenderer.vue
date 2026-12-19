<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle, Lightbulb, ExternalLink, HelpCircle } from 'lucide-vue-next'
import type { ContentGapsResponse } from '@/features/market/types'
import AnalysisPayloadRenderer from '@/shared/components/renderers/AnalysisPayloadRenderer.vue'
import InsightItemActions from '@/features/market/components/InsightItemActions.vue'
import { useI18n } from '@/shared/utils/i18n'

const { t } = useI18n()

const props = defineProps<{
  data: ContentGapsResponse | Record<string, unknown>
}>()

const result = computed(() => props.data as ContentGapsResponse)
const gaps = computed(() => result.value?.content_gaps ?? [])
const leadCount = computed(() => gaps.value.filter(item => item.evidence_status === 'research_lead').length)
const gapCount = computed(() => gaps.value.length - leadCount.value)
const recommendation = computed(() => result.value?.recommendation)

function scoreColor(score: number): string {
  if (score >= 6) return 'text-success'
  if (score >= 3) return 'text-amber-400'
  return 'text-muted-foreground'
}

function scoreBarWidth(score: number): string {
  return `${Math.min(score * 10, 100)}%`
}

function scoreLabel(score: number): string {
  if (score >= 6) return t('gaps.high')
  if (score >= 3) return t('gaps.medium')
  return t('gaps.low')
}

function contentTypeName(type: string): string {
  const map = {
    long_form_guide: 'gaps.guide',
    comparison_article: 'gaps.comparison',
    pricing_breakdown: 'gaps.pricing',
    faq_page: 'gaps.faq',
    educational_blog: 'gaps.article',
  } as const
  return t(map[type as keyof typeof map] ?? 'gaps.article')
}

function isSourceLink(url: string): boolean {
  try {
    const protocol = new URL(url).protocol
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}
</script>

<template>
  <div v-if="gaps.length || recommendation" class="space-y-4">
    <!-- Recommendation banner -->
    <div v-if="recommendation" class="surface-card p-3.5 flex items-start gap-2.5">
      <Lightbulb class="h-4 w-4 text-primary shrink-0 mt-0.5" />
      <div class="text-xs text-muted-foreground leading-relaxed">{{ recommendation }}</div>
    </div>

    <!-- Gap count -->
    <p v-if="result.search_status === 'partial'" class="text-xs text-muted-foreground" role="status">
      {{ t('gaps.partial') }}
    </p>
    <div v-if="result.search_status !== 'unavailable'" class="flex flex-wrap gap-3 text-xs text-muted-foreground">
      <span data-testid="gap-count">{{ t('gaps.limitedCount', { count: gapCount }) }}</span>
      <span v-if="leadCount" data-testid="lead-count">{{ t('gaps.leadCount', { count: leadCount }) }}</span>
    </div>

    <!-- Gap cards -->
    <div class="space-y-3">
      <div
        v-for="(gap, idx) in gaps"
        :key="idx"
        class="rounded-lg border border-border/30 bg-overlay-subtle p-4 space-y-3"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-start gap-2.5 min-w-0">
            <span class="shrink-0 h-6 w-6 rounded bg-[image:var(--gradient-brand)] text-primary-foreground text-[10px] font-bold grid place-items-center">
              {{ idx + 1 }}
            </span>
            <div class="min-w-0">
              <div class="text-sm font-medium text-foreground leading-snug">{{ gap.topic }}</div>
              <div class="mt-1 flex flex-wrap gap-1">
                <span v-if="gap.evidence_status" class="text-[10px] px-1.5 py-0.5 rounded bg-overlay-light text-muted-foreground">
                  {{ t(gap.evidence_status === 'research_lead' ? 'gaps.researchLead' : 'gaps.limited') }}
                </span>
                <span v-if="gap.suggested_content_type" class="text-[10px] px-1.5 py-0.5 rounded bg-overlay-light text-muted-foreground">
                  {{ contentTypeName(gap.suggested_content_type) }}
                </span>
              </div>
            </div>
          </div>

          <!-- Opportunity score -->
          <div v-if="gap.evidence_status !== 'research_lead'" class="shrink-0 text-center space-y-1">
            <div :class="['text-lg font-bold', scoreColor(gap.opportunity_score)]">{{ gap.opportunity_score }}</div>
            <div class="w-14 h-1 rounded-full bg-overlay-subtle overflow-hidden">
              <div class="h-full rounded-full bg-[image:var(--gradient-brand)]" :style="{ width: scoreBarWidth(gap.opportunity_score) }" />
            </div>
            <div class="text-[10px] text-muted-foreground/60">{{ scoreLabel(gap.opportunity_score) }}</div>
          </div>
        </div>

        <!-- Reason -->
        <div class="flex items-start gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle class="h-3 w-3 text-amber-400 shrink-0 mt-0.5" />
          <span>{{ gap.reason }}</span>
        </div>

        <!-- Top current results -->
        <div v-if="gap.top_current_results?.length" class="space-y-1 ps-4">
          <div class="text-[10px] uppercase tracking-wider text-muted-foreground/60">{{ t('gaps.currentResults') }}</div>
          <div
            v-for="(r, rIdx) in gap.top_current_results.slice(0, 3)"
            :key="rIdx"
            class="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <ExternalLink class="h-2.5 w-2.5 shrink-0" />
            <a v-if="isSourceLink(r.url)" :href="r.url" target="_blank" rel="noopener noreferrer" class="truncate hover:underline">{{ r.title }}</a>
            <span v-else class="truncate">{{ r.title }}</span>
          </div>
        </div>

        <!-- People also ask -->
        <div v-if="gap.people_also_ask?.length" class="space-y-1 ps-4">
          <div class="text-[10px] uppercase tracking-wider text-muted-foreground/60">{{ t('gaps.peopleAsk') }}</div>
          <div class="flex flex-wrap gap-1">
            <span
              v-for="(q, qIdx) in gap.people_also_ask"
              :key="qIdx"
              class="text-[11px] px-1.5 py-0.5 rounded bg-overlay-subtle text-muted-foreground flex items-center gap-1"
            >
              <HelpCircle class="h-2.5 w-2.5" /> {{ q }}
            </span>
          </div>
        </div>

        <!-- Per-item actions (Add to Campaign / Generate Brief). QA4-img31:
             when the parent supplies #item-actions (standalone views) it wins;
             otherwise fall back to the built-in actions with the same
             item-shape mapping MarketGapsView uses. -->
        <slot name="item-actions" :item="gap" :index="idx">
          <div data-testid="insight-item-actions">
            <InsightItemActions
              view="gaps"
              :title="gap.topic"
              :snippet="gap.reason || gap.suggested_content_type || ''"
              :angle="gap.suggested_content_type ? `${gap.suggested_content_type} — ${gap.reason}` : gap.reason"
            />
          </div>
        </slot>
      </div>
    </div>
  </div>

  <AnalysisPayloadRenderer v-else-if="Object.keys(data).length" :data="(data as any)" />
  <div v-else class="text-xs text-muted-foreground/50 py-2">{{ t('analysis.noData') }}</div>
</template>
