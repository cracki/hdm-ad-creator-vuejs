<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import { Grid3x3, ArrowLeft, ArrowRight, RefreshCw, Shield, Check } from 'lucide-vue-next'
import StepExportButton from '@/shared/components/StepExportButton.vue'
import AiLoadingAnimation from '@/shared/components/AiLoadingAnimation.vue'
import ErrorState from '@/shared/components/ErrorState.vue'
import StepReviewActions from '../components/StepReviewActions.vue'
import Topbar from '@/layout/Topbar.vue'
import { useI18n } from '@/shared/utils/i18n'
import { usePageActions } from '@/shared/composables/usePageActions'
import { useConfetti } from '@/shared/composables/useConfetti'
import { useCampaign } from '../queries'
import { readContentPiecesCount } from '../types'
import { useAsyncOperation } from '@/shared/composables/useAsyncOperation'
import { operationManager } from '@/infrastructure/operations/operationManager'
import { exportContentStrategy } from '@/shared/utils/exportStep'
import { campaignStepName, campaignStepBadge } from '../steps'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const queryClient = useQueryClient()

const campaignUuid = computed(() => route.params.campaignUuid as string)
const { data: campaign } = useCampaign(campaignUuid)

const { setActions } = usePageActions()
setActions([{ label: t('camp.backToCampaign'), icon: ArrowLeft, to: `/campaigns/${campaignUuid.value}` }])

const confetti = useConfetti()

const isPrereqMet = computed(() =>
  (campaign.value?.segmentation_completed ?? false) &&
  (campaign.value?.ppc_viability_completed ?? false) &&
  (campaign.value?.funnel_completed ?? false),
)

const opKey = computed(() => `${campaignUuid.value}:content-strategy`)
const { data: result, loading, error, run } = useAsyncOperation<any>()

const stepData = computed(() => {
  if (result.value?.step) return result.value.step
  const latest = (campaign.value as any)?.latest_steps?.content_strategy
  if (latest?.status === 'completed') return latest
  return undefined
})
const contentData = computed(() => {
  const payload = stepData.value?.response_payload
  if (!payload) return null
  return payload.data ?? payload
})
const matrix = computed(() => {
  if (!contentData.value) return []
  const d = contentData.value
  const plan = d.content_plan
  if (Array.isArray(plan) && plan.length > 0) {
    const stageMap: Record<string, string> = {
      awareness: 'TOFU', tofu: 'TOFU',
      consideration: 'MOFU', mofu: 'MOFU',
      conversion: 'BOFU', bofu: 'BOFU',
    }
    const grouped = new Map<string, any>()
    for (const item of plan) {
      const persona = item.target_persona || 'Unknown'
      if (!grouped.has(persona)) {
        grouped.set(persona, { persona, TOFU: [], MOFU: [], BOFU: [] })
      }
      const row = grouped.get(persona)!
      const stage = stageMap[(item.funnel_stage || '').toLowerCase()] || 'TOFU'
      row[stage].push({
        title: item.content_idea?.title,
        description: item.content_idea?.description,
        type: item.content_type,
        ...item,
      })
    }
    return Array.from(grouped.values())
  }
  const raw = d.matrix ?? d.content_matrix ?? d.items ?? []
  return Array.isArray(raw) ? raw : []
})
const personas = computed(() => {
  if (!contentData.value) return []
  const d = contentData.value
  if (Array.isArray(d.content_plan) && d.content_plan.length > 0) {
    const seen = new Set<string>()
    const result: any[] = []
    for (const item of d.content_plan) {
      const name = item.target_persona
      if (name && !seen.has(name)) {
        seen.add(name)
        result.push({ name, strategy: item.strategic_justification || item.content_idea?.description })
      }
    }
    return result
  }
  const raw = d.personas ?? d.audiences ?? []
  return Array.isArray(raw) ? raw : []
})
const funnelStages = computed(() => ['TOFU', 'MOFU', 'BOFU'])

// Header count (QA round 3): must count CONTENT ITEMS, not persona rows.
// Prefer the backend-computed content_pieces_count, else count the actual
// items in the rendered payload (content_plan entries / matrix cells).
const contentItemsCount = computed<number>(() => {
  const declared = readContentPiecesCount(contentData.value)
  if (declared != null) return declared
  const d = contentData.value as { content_plan?: unknown } | null
  if (Array.isArray(d?.content_plan) && d.content_plan.length) return d.content_plan.length
  let count = 0
  for (const row of matrix.value as Record<string, unknown>[]) {
    for (const stage of funnelStages.value) {
      const items = row[stage] ?? row[stage.toLowerCase()]
      if (Array.isArray(items)) count += items.length
    }
  }
  return count || matrix.value.length
})

// Review state restore: prefer the run just returned, else the persisted
// latest content_strategy step on the campaign (latest_steps).
const reviewState = computed(() => {
  const fromResult = result.value?.step
  if (fromResult?.review_status != null) return fromResult
  return (campaign.value as any)?.latest_steps?.content_strategy
})

async function runContentStrategy(feedback?: string | Event) {
  // The same fn doubles as a click handler and the refine runner — never send
  // an Event as refinement feedback.
  const refinementFeedback = typeof feedback === 'string' ? feedback : undefined
  if (!isPrereqMet.value || !operationManager.canStart(opKey.value)) return
  operationManager.start(opKey.value)
  try {
    const res = await run(async () => {
      const { campaignsApi } = await import('../api')
      return (await campaignsApi.runContentStrategy(campaignUuid.value, { refinement_feedback: refinementFeedback })).data
    })
    // Keep the page live after a run/refine (MOM): refetch the campaign so
    // latest_steps / completion flags update without a manual refresh. The
    // displayed result prefers the fresh run response above, then latest_steps.
    if (res) {
      queryClient.invalidateQueries({ queryKey: ['campaigns', campaignUuid] })
      queryClient.invalidateQueries({ queryKey: ['campaigns', campaignUuid, 'steps'] })
    }
  } finally {
    operationManager.finish(opKey.value)
  }
}

const exporting = ref(false)
const hasExportData = computed(() => !!stepData.value?.response_payload)

// Canonical wizard order (QA3): content matrix (step 5) continues to platform
// selection (step 6), NOT straight to ads-strategy (step 7).
function goNext() {
  router.push(`/campaigns/${campaignUuid.value}/platform`)
}

async function handleExport(format: 'csv' | 'pdf' | 'pptx') {
  if (!stepData.value?.response_payload) return
  exporting.value = true
  try {
    await exportContentStrategy(format, stepData.value.response_payload as Record<string, unknown>, {
      stepName: campaignStepName('content_strategy'),
      campaignName: campaign.value?.name ?? 'Campaign',
      brandName: campaign.value?.brand?.company_name,
    })
    confetti.trigger()
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <Topbar :title="campaign?.name ?? ''" :subtitle="campaign?.brand?.company_name">
    <template #actions>
      <button
        class="h-9 px-3 rounded-lg border border-border/60 text-xs font-medium hover:bg-overlay-subtle transition"
        @click="router.push(`/campaigns/${campaignUuid}`)"
      >
        {{ t('camp.backToCampaign') }}
      </button>
    </template>
  </Topbar>

  <main class="flex-1 overflow-y-auto">
    <div class="max-w-5xl mx-auto p-4 sm:p-6 md:p-8">
      <header class="flex items-start gap-2.5 sm:gap-4 mb-6">
        <div class="h-10 w-10 sm:h-12 sm:w-12 rounded-xl bg-[image:var(--gradient-brand)] grid place-items-center shadow-[var(--shadow-glow)] shrink-0">
          <Grid3x3 class="h-5 w-5 text-primary-foreground" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">{{ campaignStepBadge('content_strategy') }}</div>
          <h2 class="text-lg sm:text-2xl font-semibold tracking-tight mt-1">{{ campaignStepName('content_strategy') }}</h2>
          <p class="text-sm text-muted-foreground mt-1 line-clamp-2">{{ t('content.description') }}</p>
        </div>
      </header>

      <!-- Prerequisite -->
      <div v-if="!isPrereqMet" class="surface-card p-8 text-center">
        <Shield class="h-8 w-8 text-muted-foreground mx-auto mb-3" />
        <div class="text-sm font-medium mb-1">{{ t('content.prereqTitle') }}</div>
        <div class="text-xs text-muted-foreground mb-4">{{ t('content.prereqDesc') }}</div>
        <button
          class="h-9 px-4 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)]"
          @click="router.push(`/campaigns/${campaignUuid}/funnel`)"
        >
          {{ t('funnel.runFunnel') }}
        </button>
      </div>

      <template v-else>
        <!-- Already completed (no data from latest_steps either) -->
        <div v-if="isPrereqMet && (campaign?.content_strategy_completed) && !stepData && !loading" class="surface-card p-8 text-center mb-6">
          <div class="h-10 w-10 rounded-lg bg-success/15 border border-success/40 grid place-items-center mx-auto mb-3">
            <Check class="h-5 w-5 text-success" />
          </div>
          <div class="text-sm font-medium mb-1">{{ t('status.completed') }}</div>
          <div class="text-xs text-muted-foreground mb-4">{{ t('content.alreadyCompletedDesc') }}</div>
          <div class="flex items-center justify-center gap-3">
            <button class="h-9 px-4 rounded-lg border border-border/60 text-xs flex items-center gap-1.5 hover:bg-overlay-subtle transition" @click="runContentStrategy">
              <RefreshCw class="h-3 w-3" /> {{ t('seg.reRun') }}
            </button>
            <button
              class="h-9 px-4 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5"
              data-testid="step-next-btn"
              @click="goNext"
            >
              {{ t('smart.continue') }} <ArrowRight class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <!-- Run -->
        <div v-if="!stepData && !loading && !campaign?.content_strategy_completed" class="surface-card p-8 text-center">
          <Grid3x3 class="h-8 w-8 text-primary mx-auto mb-3" />
          <div class="text-sm font-medium mb-1">{{ t('content.ready') }}</div>
          <div class="text-xs text-muted-foreground mb-4">{{ t('content.readyDesc') }}</div>
          <button
            class="h-10 px-5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5 mx-auto"
            @click="runContentStrategy"
          >
            <Grid3x3 class="h-3.5 w-3.5" /> {{ t('content.runStrategy') }}
          </button>
        </div>

        <div v-if="loading" class="surface-card p-8">
          <AiLoadingAnimation :message="t('content.analyzing')" :description="t('content.analyzingDesc')" />
        </div>

        <ErrorState v-if="error" :message="error" :retry-label="t('seg.retry')" class="mb-6" @retry="runContentStrategy" />

        <!-- Content matrix results -->
        <div v-if="stepData && !loading">
          <div class="flex items-center justify-between mb-4">
            <div class="text-xs text-muted-foreground" data-testid="content-items-count">{{ t('content.itemsFound', { count: contentItemsCount }) }}</div>
            <div class="flex items-center gap-2">
              <StepExportButton :disabled="!hasExportData || exporting" @export="handleExport" />
              <button class="h-8 px-3 rounded-lg border border-border/60 text-xs flex items-center gap-1.5 hover:bg-overlay-subtle transition" @click="runContentStrategy">
                <RefreshCw class="h-3 w-3" /> {{ t('seg.reRun') }}
              </button>
            </div>
          </div>

          <!-- Persona x Funnel grid -->
          <!-- Mobile: card layout -->
          <div v-if="matrix.length" class="sm:hidden space-y-3 mb-6">
            <div v-for="(row, rIdx) in matrix" :key="rIdx" class="surface-card p-3 space-y-3">
              <div class="text-sm font-semibold text-foreground">{{ row.persona || row.audience || row.name || `${t('content.persona')} ${rIdx + 1}` }}</div>
              <div v-for="stage in funnelStages" :key="stage" class="space-y-1">
                <div class="text-[11px] text-muted-foreground font-medium mb-1">{{ stage }}</div>
                <div v-if="row[stage] || row[stage.toLowerCase()]" class="space-y-1">
                  <div v-for="(item, iIdx) in (row[stage] ?? row[stage.toLowerCase()] ?? [])" :key="iIdx" class="p-1.5 rounded bg-overlay-subtle">
                    <div v-if="typeof item === 'string'" class="text-[11px]">{{ item }}</div>
                    <div v-else>
                      <div class="font-medium">{{ item.title || item.topic || item.type }}</div>
                      <div v-if="item.description" class="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">{{ item.description }}</div>
                    </div>
                  </div>
                </div>
                <div v-else class="text-muted-foreground/40 text-[11px]">—</div>
              </div>
            </div>
          </div>
          <!-- Desktop: table layout -->
          <div class="hidden sm:block overflow-x-auto mb-6">
            <table v-if="matrix.length" class="w-full text-xs border-collapse">
              <thead>
                <tr>
                  <th class="text-start p-2 text-muted-foreground font-medium border-b border-border/40">{{ t('content.persona') }}</th>
                  <th v-for="stage in funnelStages" :key="stage" class="text-start p-2 text-muted-foreground font-medium border-b border-border/40">
                    {{ stage }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, rIdx) in matrix" :key="rIdx" class="hover:bg-overlay-subtle transition">
                  <td class="p-2 font-medium border-b border-border/20 align-top">
                    {{ row.persona || row.audience || row.name || `${t('content.persona')} ${rIdx + 1}` }}
                  </td>
                  <td v-for="stage in funnelStages" :key="stage" class="p-2 border-b border-border/20 align-top">
                    <div v-if="row[stage] || row[stage.toLowerCase()]" class="space-y-1">
                      <div v-for="(item, iIdx) in (row[stage] ?? row[stage.toLowerCase()] ?? [])" :key="iIdx" class="p-1.5 rounded bg-overlay-subtle">
                        <div v-if="typeof item === 'string'" class="text-[11px]">{{ item }}</div>
                        <div v-else>
                          <div class="font-medium">{{ item.title || item.topic || item.type }}</div>
                          <div v-if="item.description" class="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">{{ item.description }}</div>
                        </div>
                      </div>
                    </div>
                    <div v-else class="text-muted-foreground/40">—</div>
                  </td>
                </tr>
              </tbody>
            </table>

            <!-- Fallback: flat card grid -->
            <div v-else class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div
                v-for="(item, idx) in (personas.length ? personas : [contentData])"
                :key="idx"
                class="surface-card p-4"
              >
                <div class="text-xs font-semibold mb-2">{{ item.name || item.persona_name || `${t('content.item')} ${idx + 1}` }}</div>
                <div v-if="item.topics || item.content_ideas" class="flex flex-wrap gap-1">
                  <span v-for="topic in (item.topics ?? item.content_ideas ?? []).slice(0, 5)" :key="topic" class="text-[11px] px-2 py-0.5 rounded bg-overlay-light text-muted-foreground">
                    {{ topic }}
                  </span>
                </div>
                <p v-if="item.strategy || item.approach" class="text-[11px] text-muted-foreground mt-2 line-clamp-3">
                  {{ item.strategy || item.approach }}
                </p>
              </div>
            </div>
          </div>

          <!-- Approve / Reject / Refine -->
          <StepReviewActions
            class="mb-6"
            :campaign-uuid="campaignUuid"
            step-type="content_strategy"
            :review-status="reviewState?.review_status"
            :reject-reason="reviewState?.reject_reason"
            :run-step="runContentStrategy"
          />

          <div class="flex items-center justify-between">
            <button
              class="h-10 px-4 rounded-lg border border-border/60 text-xs font-medium hover:bg-overlay-subtle transition flex items-center gap-1.5"
              data-loc="campaigns.content.prev-btn"
              @click="router.push(`/campaigns/${campaignUuid}`)"
            >
              <ArrowLeft class="h-3.5 w-3.5" /> {{ t('camp.backToCampaign') }}
            </button>
            <button
              class="h-10 px-5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5"
              data-loc="campaigns.content.next-btn"
              data-testid="step-next-btn"
              @click="goNext"
            >
              {{ t('smart.approveContinue') }} {{ t('smart.continue') }} <ArrowRight class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </template>
    </div>
  </main>
</template>
