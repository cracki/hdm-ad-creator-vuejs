<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import { Brain, ArrowLeft, ArrowRight, ShoppingBag, RefreshCw, Check } from 'lucide-vue-next'
import SegmentDeepResearchRenderer from '@/shared/components/renderers/SegmentDeepResearchRenderer.vue'
import StepExportButton from '@/shared/components/StepExportButton.vue'
import AiLoadingAnimation from '@/shared/components/AiLoadingAnimation.vue'
import ErrorState from '@/shared/components/ErrorState.vue'
import StepReviewActions from '../components/StepReviewActions.vue'
import CountryCitySelect from '@/shared/components/CountryCitySelect.vue'
import PersonaSelector from '@/shared/components/PersonaSelector.vue'
import Topbar from '@/layout/Topbar.vue'
import { useI18n } from '@/shared/utils/i18n'
import { usePageActions } from '@/shared/composables/usePageActions'
import { useConfetti } from '@/shared/composables/useConfetti'
import { useCampaign } from '../queries'
import { campaignsApi } from '../api'
import { useAsyncOperation } from '@/shared/composables/useAsyncOperation'
import { useNormalizeResponse } from '@/shared/composables/useNormalizeResponse'
import { operationManager } from '@/infrastructure/operations/operationManager'
import { exportSegmentation } from '@/shared/utils/exportStep'
import { composeLocation, resolveTargetMarket, campaignSelectedServices, type Campaign, type CampaignStep, type TargetMarket } from '../types'
import { campaignStepName, campaignStepBadge } from '../steps'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const { normalize } = useNormalizeResponse()
const queryClient = useQueryClient()

const campaignUuid = computed(() => route.params.campaignUuid as string)
const { data: campaign, isLoading: campaignLoading } = useCampaign(campaignUuid)

const { setActions } = usePageActions()
setActions([{ label: t('camp.backToCampaign'), icon: ArrowLeft, to: `/campaigns/${campaignUuid.value}` }])

const confetti = useConfetti()

const businessType = ref('')
const productDescription = ref('')

// Prefill from brand analysis (MOM 10.1): business type from the brand's
// industry, product description from the detected services. Only fills
// untouched, still-empty fields so manual input is never clobbered (mirrors
// BrandCreateView's shouldFill); the hint disappears once the user edits.
const businessTypeTouched = ref(false)
const productDescTouched = ref(false)
const businessTypeFromAnalysis = ref(false)
const productDescFromAnalysis = ref(false)

// Natural-language join for the selected-services description (QA6-taza4):
// ["A", "B"] → "A and B"; ["A", "B", "C"] → "A, B and C".
// FA-17/FA-50: the conjunction follows the CAMPAIGN language ("و" for
// fa/ar — «هاست وردپرس و ثبت دامنه», not "… and …"), and ALL selected
// services are joined (Payamgostar 50: half the selection went missing).
function naturalServiceJoin(names: string[], lang?: string): string {
  if (names.length <= 1) return names[0] ?? ''
  const conjunction = lang === 'fa' || lang === 'ar' ? 'و' : 'and'
  if (names.length === 2) return `${names[0]} ${conjunction} ${names[1]}`
  return `${names.slice(0, -1).join('، ')} ${conjunction} ${names[names.length - 1]}`
}

watch(
  campaign,
  (c) => {
    if (!c) return
    const industry = c.brand?.selected_industry?.name
    if (industry && !businessTypeTouched.value && !businessType.value.trim()) {
      businessType.value = industry
      businessTypeFromAnalysis.value = true
    }
    // QA6-taza4: the product description defaults to the campaign's SELECTED
    // services (what the user actually picked at creation, joined naturally)
    // and only falls back to the brand-analysis courses when nothing was
    // selected. Untouched, still-empty field only — manual input wins.
    const selected = campaignSelectedServices(c)
    const services = c.brand_context?.available ? (c.brand_context.services ?? []) : []
    if (!productDescTouched.value && !productDescription.value.trim()) {
      if (selected.length) {
        productDescription.value = naturalServiceJoin(selected, c.language)
      } else if (services.length) {
        productDescription.value = services.slice(0, 3).join(', ')
        productDescFromAnalysis.value = true
      }
    }
  },
  { immediate: true },
)

// Structured target market (F19): country/city via CountryCitySelect; the
// legacy free-text location is composed as "City, Country" for display.
const targetMarket = ref<TargetMarket>({ country: '', city: '' })

// Restore after reload: seed from context_payload.target_market persisted by
// a previous run, falling back to a best-effort country match on the brand's
// free-text location. Only seeds while the user hasn't typed anything.
watch(
  campaign,
  (c) => {
    if (!c) return
    if (!targetMarket.value.country && !targetMarket.value.city) {
      targetMarket.value = resolveTargetMarket(c)
    }
  },
  { immediate: true },
)

const opKey = computed(() => `${campaignUuid.value}:segmentation`)
const { data: result, loading, error, run } = useAsyncOperation<any>({ timeout: 31 * 60_000 })

watch(() => (campaign.value as (Campaign & { latest_steps?: { segmentation?: CampaignStep } }) | undefined)
  ?.latest_steps?.segmentation, (step) => {
  if (!step || !['pending', 'running'].includes(step.status) || loading.value) return
  void run(async (signal) => {
    const response = await campaignsApi.waitForSegmentation(campaignUuid.value, step.campaign_step_uuid, signal)
    queryClient.invalidateQueries({ queryKey: ['campaigns', campaignUuid] })
    return response.data
  })
}, { immediate: true })

const stepData = computed(() => {
  if (result.value?.step) return result.value.step
  const latest = (campaign.value as any)?.latest_steps?.segmentation
  if (latest?.status === 'completed') return latest
  return undefined
})
const isAlreadyCompleted = computed(() => campaign.value?.segmentation_completed ?? false)
const segments = computed(() => {
  const payload = stepData.value?.response_payload
  if (!payload) return []
  const segments = payload.segments ?? payload.personas ?? payload.data?.segments ?? []
  return Array.isArray(segments) ? segments : []
})
const personas = computed(() =>
  segments.value.map((s: any) => ({ name: s.name || s.persona_name || '' })),
)

// Persona targeting (MOM): which personas the funnel generation should use.
// Empty selection = all personas. Prefilled once from the server-persisted
// context_payload.selected_personas and never clobbered after a user edit.
// initialSelection remembers the persisted selection so a later deselect-all
// can send an explicit `personas: []` and clear the stale server value.
const selectedPersonas = ref<string[]>([])
const initialSelection = ref<string[]>([])
const selectionTouched = ref(false)

watch(
  () => (campaign.value as any)?.context_payload,
  (payload) => {
    if (selectionTouched.value) return
    const stored = (payload as { selected_personas?: unknown } | undefined)?.selected_personas
    if (Array.isArray(stored)) {
      const seeded = stored.filter((n): n is string => typeof n === 'string')
      selectedPersonas.value = seeded
      initialSelection.value = [...seeded]
    }
  },
  { immediate: true },
)
const deepResearch = computed(() => {
  const raw = stepData.value?.response_payload?.deep_research
  if (!raw || typeof raw !== 'object') return {}
  const result = normalize(raw as Record<string, unknown>, 'deep-research')
  const hasValues = Object.values(result).some((v) => v !== null && v !== undefined)
  return hasValues ? result : {}
})

/**
 * Personas payload for the run request: a non-empty selection is sent as-is;
 * an empty selection sends an explicit `[]` only when the user cleared a
 * previously persisted selection (deselect-all), else omits the key entirely.
 */
function personasPayload(): string[] | undefined {
  if (selectedPersonas.value.length) return selectedPersonas.value
  if (selectionTouched.value && initialSelection.value.length) return []
  return undefined
}

// Immediate persistence (QA round 3): the selection used to survive only when
// segmentation was RE-RUN, so deselected personas kept feeding Funnel / Content
// / Platform / Ads. Any change once a segmentation exists is PATCHed into
// context_payload right away (debounced) — merged over the LATEST campaign
// context the query cache knows about, so sibling keys (target_market,
// segmentation_data, …) are never clobbered. An explicit [] is sent as-is (the
// backend clears the stored selection); the run payload still carries
// `personas` via personasPayload() as belt & braces.
const PERSONA_PERSIST_DEBOUNCE_MS = 500
let persistTimer: ReturnType<typeof setTimeout> | undefined

function persistSelection(value: string[]) {
  if (!personas.value.length) return // no segmentation results to persist against yet
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(async () => {
    persistTimer = undefined
    try {
      await campaignsApi.update(campaignUuid.value, {
        context_payload: {
          ...((campaign.value as any)?.context_payload ?? {}),
          selected_personas: value,
        },
      })
      // Refetch so a subsequent persist merges over the just-written context.
      queryClient.invalidateQueries({ queryKey: ['campaigns', campaignUuid] })
    } catch {
      // Non-fatal: the next run still carries `personas` in its payload.
    }
  }, PERSONA_PERSIST_DEBOUNCE_MS)
}

function onSelectionChange(value: string[]) {
  selectionTouched.value = true
  persistSelection(value)
}

onBeforeUnmount(() => {
  if (persistTimer) clearTimeout(persistTimer)
})

// Review state restore: prefer the run just returned, else the persisted
// latest segmentation step on the campaign (latest_steps).
const reviewState = computed(() => {
  const fromResult = result.value?.step
  if (fromResult?.review_status != null) return fromResult
  return (campaign.value as any)?.latest_steps?.segmentation
})

async function runSegmentation(feedback?: string | Event) {
  // The same fn doubles as a click handler and the refine runner — never send
  // an Event as refinement feedback.
  const refinementFeedback = typeof feedback === 'string' ? feedback : undefined
  if (!operationManager.canStart(opKey.value)) return
  operationManager.start(opKey.value)
  try {
    const runResult = await run(async (signal) => {
      const res = await campaignsApi.runSegmentation(campaignUuid.value, {
        business_type: businessType.value || undefined,
        location: composeLocation(targetMarket.value) || undefined,
        country: targetMarket.value.country.trim() || undefined,
        city: targetMarket.value.city.trim() || undefined,
        product_description: productDescription.value || undefined,
        include_deep_research: true,
        // Explicit empty list only when the user CLEARED a persisted selection;
        // otherwise omit so the backend leaves any stored selection untouched.
        personas: personasPayload(),
        refinement_feedback: refinementFeedback,
      }, { signal })
      return res.data
    })
    // Keep the page live after a run/refine (MOM): refetch the campaign so
    // latest_steps / completion flags update without a manual refresh. The
    // displayed result prefers the fresh run response above, then latest_steps.
    if (runResult) {
      queryClient.invalidateQueries({ queryKey: ['campaigns', campaignUuid] })
      queryClient.invalidateQueries({ queryKey: ['campaigns', campaignUuid, 'steps'] })
    }
  } finally {
    operationManager.finish(opKey.value)
  }
}

function goNext() {
  router.push(`/campaigns/${campaignUuid.value}/ppc-viability`)
}

const exporting = ref(false)
const hasExportData = computed(() => !!stepData.value?.response_payload)

async function handleExport(format: 'csv' | 'pdf' | 'pptx') {
  if (!stepData.value?.response_payload) return
  exporting.value = true
  try {
    await exportSegmentation(format, stepData.value.response_payload as Record<string, unknown>, {
      stepName: campaignStepName('segmentation'),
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
      <!-- Header -->
      <header class="flex items-start gap-4 mb-6">
        <div class="h-12 w-12 rounded-xl bg-[image:var(--gradient-brand)] grid place-items-center shadow-[var(--shadow-glow)] shrink-0">
          <Brain class="h-5 w-5 text-primary-foreground" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">{{ campaignStepBadge('segmentation') }}</div>
          <h2 class="text-xl sm:text-2xl font-semibold tracking-tight mt-1">{{ campaignStepName('segmentation') }}</h2>
          <p class="text-sm text-muted-foreground mt-1">{{ t('seg.description') }}</p>
        </div>
      </header>

      <div v-if="campaignLoading" class="py-12">
        <AiLoadingAnimation :message="t('camp.loading')" size="sm" />
      </div>

      <template v-else>
        <!-- Input form (shown when no results yet and not already completed) -->
        <div v-if="!stepData && !loading && !isAlreadyCompleted" class="surface-card p-5 space-y-4 mb-6">
          <div>
            <div class="flex items-center gap-2 mb-1.5">
              <label class="text-[11px] uppercase tracking-wider text-muted-foreground">{{ t('seg.businessType') }}</label>
              <span
                v-if="businessTypeFromAnalysis && !businessTypeTouched"
                data-testid="business-type-analysis-hint"
                class="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary"
              >{{ t('seg.fromBrandAnalysis') }}</span>
            </div>
            <div class="flex items-center gap-2 h-10 px-3 rounded-lg bg-overlay-subtle border border-border/60">
              <ShoppingBag class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <input v-model="businessType" :placeholder="t('seg.businessTypeHint')" class="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60" data-loc="campaigns.segmentation.business-type-input" @input="businessTypeTouched = true" />
            </div>
          </div>
          <div data-loc="campaigns.segmentation.target-market">
            <label class="text-[11px] uppercase tracking-wider text-muted-foreground mb-1.5 block">{{ t('seg.targetMarket') }}</label>
            <CountryCitySelect v-model="targetMarket" />
          </div>
          <div>
            <div class="flex items-center gap-2 mb-1.5">
              <label class="text-[11px] uppercase tracking-wider text-muted-foreground">{{ t('seg.productDesc') }}</label>
              <span
                v-if="productDescFromAnalysis && !productDescTouched"
                data-testid="product-desc-analysis-hint"
                class="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary"
              >{{ t('seg.fromBrandAnalysis') }}</span>
            </div>
            <textarea
              v-model="productDescription"
              :placeholder="t('seg.productDescHint')"
              rows="3"
              class="w-full px-3 py-2 rounded-lg bg-overlay-subtle border border-border/60 text-sm outline-none placeholder:text-muted-foreground/60 resize-none"
              data-loc="campaigns.segmentation.product-desc-input"
              @input="productDescTouched = true"
            />
          </div>

          <button
            class="h-10 px-5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5"
            data-loc="campaigns.segmentation.run-btn"
            @click="runSegmentation"
          >
            <Brain class="h-3.5 w-3.5" /> {{ t('seg.runSegmentation') }}
          </button>
        </div>

        <!-- Loading state -->
        <div v-if="loading" class="surface-card p-8">
          <AiLoadingAnimation :message="t('seg.analyzing')" :description="t('seg.analyzingDesc')" />
        </div>

        <!-- Already completed (no data from latest_steps either) -->
        <div v-if="isAlreadyCompleted && !stepData && !loading" class="surface-card p-8 text-center mb-6">
          <div class="h-10 w-10 rounded-lg bg-success/15 border border-success/40 grid place-items-center mx-auto mb-3">
            <Check class="h-5 w-5 text-success" />
          </div>
          <div class="text-sm font-medium mb-1">{{ t('status.completed') }}</div>
          <div class="text-xs text-muted-foreground mb-4">{{ t('seg.alreadyCompletedDesc') }}</div>
          <div class="flex items-center justify-center gap-3">
            <button class="h-9 px-4 rounded-lg border border-border/60 text-xs flex items-center gap-1.5 hover:bg-overlay-subtle transition" @click="runSegmentation">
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

        <!-- Error -->
        <ErrorState v-if="error" :message="error === 'segmentation_failed' ? t('seg.failed') : error === 'segmentation_timeout' ? t('jobTracker.timeout') : error" :retry-label="t('seg.retry')" class="mb-6" @retry="runSegmentation" />

        <!-- Results -->
        <div v-if="stepData && !loading">
          <div class="flex items-center justify-between mb-4">
            <div class="text-xs text-muted-foreground">{{ t('seg.segmentsFound', { count: segments.length }) }}</div>
            <div class="flex items-center gap-2">
              <StepExportButton :disabled="!hasExportData || exporting" @export="handleExport" />
              <button class="h-8 px-3 rounded-lg border border-border/60 text-xs flex items-center gap-1.5 hover:bg-overlay-subtle transition" @click="runSegmentation">
                <RefreshCw class="h-3 w-3" /> {{ t('seg.reRun') }}
              </button>
            </div>
          </div>

          <!-- Persona targeting (MOM): pick which personas the funnel targets -->
          <div v-if="personas.length" class="surface-card p-5 space-y-2.5 mb-6">
            <div class="text-xs font-semibold">{{ t('seg.personaPickerTitle') }}</div>
            <div class="text-[11px] text-muted-foreground">{{ t('seg.personaPickerHint') }}</div>
            <PersonaSelector
              v-model="selectedPersonas"
              :personas="personas"
              @update:model-value="onSelectionChange"
            />
            <div class="text-[11px] text-muted-foreground" data-testid="persona-all-note">{{ t('seg.personaPickerAll') }}</div>
          </div>

          <div class="grid sm:grid-cols-2 gap-3 mb-6">
            <div
              v-for="(seg, idx) in segments"
              :key="idx"
              class="surface-card p-5 space-y-3 overflow-hidden min-w-0"
              dir="auto"
            >
              <div class="flex items-center gap-3">
                <div class="h-9 w-9 rounded-lg bg-[image:var(--gradient-brand)] grid place-items-center text-primary-foreground text-xs font-bold shrink-0">
                  {{ idx + 1 }}
                </div>
                <div class="min-w-0">
                  <div class="text-sm font-semibold truncate" dir="auto">{{ seg.name || seg.persona_name || `${t('seg.persona')} ${idx + 1}` }}</div>
                  <div v-if="seg.demographic_profile?.key_identifiers?.age_range || seg.age_range" class="text-[11px] text-muted-foreground truncate" dir="auto">
                    {{ seg.demographic_profile?.key_identifiers?.age_range || seg.age_range }}
                  </div>
                </div>
              </div>

              <p v-if="seg.goals_motivations?.primary_goal" class="text-xs text-muted-foreground leading-relaxed line-clamp-3" dir="auto">
                {{ seg.goals_motivations.primary_goal }}
              </p>
              <p v-else-if="seg.strategic_approach?.value_proposition" class="text-xs text-muted-foreground leading-relaxed line-clamp-3" dir="auto">
                {{ seg.strategic_approach.value_proposition }}
              </p>
              <p v-else-if="seg.messaging_approach || seg.description" class="text-xs text-muted-foreground leading-relaxed line-clamp-3" dir="auto">
                {{ seg.messaging_approach || seg.description }}
              </p>

              <div v-if="seg.goals_motivations?.secondary_goals?.length" class="flex flex-wrap gap-1">
                <span v-for="goal in seg.goals_motivations.secondary_goals.slice(0, 3)" :key="goal" class="text-[11px] px-2 py-0.5 rounded bg-overlay-light text-muted-foreground">
                  {{ goal }}
                </span>
              </div>

              <div v-if="seg.pain_points?.functional_pains?.length" class="space-y-1">
                <div class="text-[11px] uppercase tracking-wider text-muted-foreground">{{ t('seg.painPoints') }}</div>
                <div class="flex flex-wrap gap-1">
                  <span v-for="pp in seg.pain_points.functional_pains.slice(0, 3)" :key="pp" class="text-[11px] px-2 py-0.5 rounded bg-destructive/10 text-destructive/80">
                    {{ pp }}
                  </span>
                </div>
              </div>
              <div v-else-if="Array.isArray(seg.pain_points) && seg.pain_points.length" class="space-y-1">
                <div class="text-[11px] uppercase tracking-wider text-muted-foreground">{{ t('seg.painPoints') }}</div>
                <div class="flex flex-wrap gap-1">
                  <template v-for="(pp, pi) in seg.pain_points.slice(0, 3)" :key="pi">
                    <span class="text-[11px] px-2 py-0.5 rounded bg-destructive/10 text-destructive/80">
                      {{ typeof pp === 'string' ? pp : (pp as Record<string, unknown>).pain ?? pp }}
                    </span>
                  </template>
                </div>
              </div>
            </div>
          </div>

          <!-- Deep research -->
          <div v-if="Object.keys(deepResearch).length" class="surface-card p-5 mb-6">
            <div class="text-xs font-semibold mb-3">{{ t('seg.deepResearch') }}</div>
            <SegmentDeepResearchRenderer :data="deepResearch" />
          </div>

          <!-- Approve / Reject / Refine -->
          <StepReviewActions
            class="mb-6"
            :campaign-uuid="campaignUuid"
            step-type="segmentation"
            :review-status="reviewState?.review_status"
            :reject-reason="reviewState?.reject_reason"
            :run-step="runSegmentation"
          />

          <!-- Next -->
          <div class="flex items-center justify-end">
            <button
              class="h-10 px-5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5"
              data-loc="campaigns.segmentation.next-btn"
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
