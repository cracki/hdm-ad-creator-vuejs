<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { Brain, AlertCircle, MapPin, ShoppingBag, RefreshCw, Check, BarChart3, Target, Layers, TrendingUp, Lightbulb, Download, FileText, LayoutGrid, Loader2, ArrowLeft } from 'lucide-vue-next'
import Topbar from '@/layout/Topbar.vue'
import AiLoadingAnimation from '@/shared/components/AiLoadingAnimation.vue'
import GuidedAction from '@/shared/components/guided-actions/GuidedAction.vue'
import ContentOpportunitiesRenderer from '@/shared/components/renderers/ContentOpportunitiesRenderer.vue'
import ContentGapsRenderer from '@/shared/components/renderers/ContentGapsRenderer.vue'
import ContentMatrixRenderer from '@/shared/components/renderers/ContentMatrixRenderer.vue'
import TopPerformingContentRenderer from '@/shared/components/renderers/TopPerformingContentRenderer.vue'
import MarketHistoryList from '../components/MarketHistoryList.vue'
import { useI18n } from '@/shared/utils/i18n'
import { apiErrorMessage } from '@/shared/api/errors'
import { formatDate } from '@/shared/utils/format'
import { useBrands, useBrandServices } from '@/features/brands/queries'
import { useAutoSelectBrand } from '@/shared/composables/useAutoSelectBrand'
import { useConfetti } from '@/shared/composables/useConfetti'
import { exportIntelligencePDF, exportIntelligencePPTX, exportIntelligenceXLSX } from '@/shared/utils/exportMarket'
import { useTourRegistration } from '@/shared/composables/useTourRegistration'
import { marketIntelligenceTour } from '../tours'

useTourRegistration(marketIntelligenceTour)
import { useRunContentIntelligence, useContentIntelligenceHistory } from '../queries'
import type { ContentIntelligenceRun, ContentIntelligenceResult } from '../types'

const { t, lang } = useI18n()
const { data: brands } = useBrands()
const runMutation = useRunContentIntelligence()
const confetti = useConfetti()

const selectedBrandUuid = ref('')
useAutoSelectBrand(selectedBrandUuid)
const industry = ref('')
const location = ref('')
const brandServices = ref('')
// QA7#3: the prefill must only stop once the USER edits the field — the
// old "field already non-empty" guard made the early managed-only fill
// (brand has one manual service) permanently block the later, fuller
// manual+analysis list arriving from GET /brands/{uuid}/services/.
const brandServicesTouched = ref(false)
const contentGoal = ref<'engagement' | 'leads' | 'awareness' | 'sales' | 'education'>('engagement')

// Prefill the manual services input (F14). QA5-taza5: the merged services
// list also carries scraped junk ("40% off", testimonial names, …) which
// flooded the field with 17 unusable items — only user-authored sources
// ('manual' / 'brand_analysis') are trusted now, capped at 8. Rows carrying
// no source at all (legacy managed string lists) can't be classified and
// stay; 'scraped' / 'ppc_viability' rows are dropped.
const { data: detectedServices } = useBrandServices(selectedBrandUuid)
const selectedBrand = computed(() => brands.value?.find((b) => b.brand_uuid === selectedBrandUuid.value) ?? null)

const TRUSTED_SERVICE_SOURCES: ReadonlySet<string> = new Set(['manual', 'brand_analysis'])
const SERVICE_PREFILL_CAP = 8

function trustedServiceNames(rows: unknown): string[] {
  if (!Array.isArray(rows)) return []
  const names: string[] = []
  for (const row of rows) {
    if (names.length >= SERVICE_PREFILL_CAP) break
    const name = typeof row === 'string' ? row : (row as { name?: unknown } | null)?.name
    if (typeof name !== 'string' || !name.trim()) continue
    const source = typeof row === 'string' ? null : (row as { source?: unknown } | null)?.source ?? null
    if (source != null && !TRUSTED_SERVICE_SOURCES.has(String(source))) continue
    names.push(name.trim())
  }
  return names
}

// Reset the prefills when the brand changes (declared FIRST so it runs
// before the prefill watchers below — same-flush watchers fire in creation
// order and the reset must win).
watch(selectedBrandUuid, () => {
  brandServices.value = ''
  brandServicesTouched.value = false
  industry.value = ''
  location.value = ''
})

// Prefill Industry + Location from the selected brand (QA5-taza5): they used
// to stay empty even though the brand already knows both.
watch(selectedBrand, (brand) => {
  if (!brand) return
  if (!industry.value.trim() && brand.selected_industry?.name) {
    industry.value = brand.selected_industry.name
  }
  if (!location.value.trim() && brand.location) {
    location.value = brand.location
  }
}, { immediate: true })

// QA6-jadid6(a): the FULL detected list (GET /brands/{uuid}/services/) is the
// primary source — it carries manual AND brand_analysis rows merged, while
// brand.services (BrandSerializer) is managed-only, so the QA6 card only saw
// the manually-added service and the analysis courses never appeared. The
// managed-only list stays as the fallback when the endpoint fails/returns
// nothing. QA7#3: the guard is now "user edited", not "field non-empty",
// so the early managed-only fill is REPLACED by the fuller async list.
watch([selectedBrand, detectedServices], ([brand, detected]) => {
  if (brandServicesTouched.value) return
  let names = trustedServiceNames(detected)
  if (!names.length) names = trustedServiceNames(brand?.services)
  if (names.length && brandServices.value !== names.join(', ')) {
    brandServices.value = names.join(', ')
  }
}, { immediate: true }) // immediate: cached (synchronous) data must still prefill

const result = ref<ContentIntelligenceRun | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const showExportMenu = ref(false)
const exporting = ref(false)

const selectedHistoryUuid = ref<string | null>(null)
const selectedHistoryDate = ref<string | null>(null)

const { data: historyRuns, isLoading: historyListLoading } = useContentIntelligenceHistory()

const showForm = computed(() => !result.value && !loading.value && !selectedHistoryUuid.value)

const contentGoals = [
  { value: 'engagement' as const, label: 'Engagement' },
  { value: 'leads' as const, label: 'Leads' },
  { value: 'awareness' as const, label: 'Awareness' },
  { value: 'sales' as const, label: 'Sales' },
  { value: 'education' as const, label: 'Education' },
]

const payload = computed<ContentIntelligenceResult>(() => (result.value?.result_payload ?? {}) as ContentIntelligenceResult)

const activeTab = ref<'summary' | 'opportunities' | 'gaps' | 'matrix' | 'top'>('summary')

const tabs = computed(() => [
  { key: 'summary' as const, icon: BarChart3, label: t('intel.summary') },
  { key: 'opportunities' as const, icon: TrendingUp, label: t('intel.opportunities'), count: payload.value?.content_opportunities?.total_topics_found },
  { key: 'gaps' as const, icon: Target, label: t('intel.gaps'), count: payload.value?.content_gaps?.total_gaps_found },
  { key: 'matrix' as const, icon: Layers, label: t('intel.matrix'), count: payload.value?.content_matrix?.total_content_ideas },
  { key: 'top' as const, icon: Lightbulb, label: t('intel.topPerformers'), count: payload.value?.top_performers?.top_performers?.length },
])

async function runIntelligence() {
  loading.value = true
  error.value = null
  result.value = null
  selectedHistoryUuid.value = null
  activeTab.value = 'summary'
  try {
    const res = await runMutation.mutateAsync({
      brand_uuid: selectedBrandUuid.value,
      industry: industry.value,
      location: location.value,
      brand_services: brandServices.value ? brandServices.value.split(',').map(s => s.trim()) : undefined,
      content_goal: contentGoal.value,
    })
    result.value = res.data
  } catch (e: any) {
    error.value = apiErrorMessage(e, t, 'e')
  } finally {
    loading.value = false
  }
}

async function handleExport(format: 'pdf' | 'pptx' | 'xlsx') {
  showExportMenu.value = false
  if (!payload.value) return
  exporting.value = true
  try {
    if (format === 'pdf') await exportIntelligencePDF(payload.value)
    else if (format === 'pptx') await exportIntelligencePPTX(payload.value)
    else await exportIntelligenceXLSX(payload.value)
    confetti.trigger()
  } finally { exporting.value = false }
}

function selectHistoryRun(run: ContentIntelligenceRun) {
  selectedHistoryUuid.value = run.content_intelligence_run_uuid
  selectedHistoryDate.value = run.created_at
  result.value = run
  error.value = null
  activeTab.value = 'summary'
}

function backToForm() {
  result.value = null
  selectedHistoryUuid.value = null
  selectedHistoryDate.value = null
  error.value = null
}
</script>

<template>
  <Topbar :title="t('market.intelTitle')" :subtitle="t('market.intelSubtitle')" />

  <main class="flex-1 overflow-y-auto">
    <div class="max-w-6xl mx-auto p-4 sm:p-6 md:p-8">
      <header class="flex items-start gap-3 sm:gap-4 mb-6">
        <div class="h-12 w-12 rounded-xl bg-[image:var(--gradient-brand)] grid place-items-center shadow-[var(--shadow-glow)] shrink-0">
          <Brain class="h-5 w-5 text-primary-foreground" />
        </div>
        <div class="min-w-0 flex-1">
          <h2 class="text-xl sm:text-2xl font-semibold tracking-tight">{{ t('market.intelTitle') }}</h2>
          <p class="text-sm text-muted-foreground mt-1">{{ t('market.intelDesc') }}</p>
        </div>
      </header>

      <!-- Guided action banner (before first run) -->
      <GuidedAction
        v-if="showForm"
        id="market-first"
        variant="empty"
        feature="market"
        :icon="Brain"
        :title="t('guided.market.title')"
        :description="t('guided.market.desc')"
        :why="t('guided.market.why')"
        :tip="t('guided.market.tip')"
        max-width="full"
        :show-illustration="false"
        class="mb-6"
      />

      <!-- Input form -->
      <div v-if="showForm" class="surface-card p-5 space-y-4 mb-6" data-tour="market.intel.form">
        <div>
          <label class="text-[11px] uppercase tracking-wider text-muted-foreground mb-1.5 block">{{ t('market.selectBrand') }}</label>
          <select v-model="selectedBrandUuid" data-loc="market.intel.brand-select" data-tour="market.intel.brand-select" class="w-full h-10 px-3 rounded-lg bg-overlay-subtle border border-border/60 text-sm outline-none focus:ring-1 focus:ring-primary/50">
            <option value="" disabled>{{ t('market.chooseBrand') }}</option>
            <option v-for="b in (brands ?? [])" :key="b.brand_uuid" :value="b.brand_uuid">{{ b.company_name }}</option>
          </select>
        </div>
        <div class="grid sm:grid-cols-2 gap-4">
          <div>
            <label class="text-[11px] uppercase tracking-wider text-muted-foreground mb-1.5 block">{{ t('market.industry') }}</label>
            <div class="flex items-center gap-2 h-10 px-3 rounded-lg bg-overlay-subtle border border-border/60">
              <ShoppingBag class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <input v-model="industry" data-loc="market.intel.industry-input" :placeholder="t('market.industryHint')" class="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60" />
            </div>
          </div>
          <div>
            <label class="text-[11px] uppercase tracking-wider text-muted-foreground mb-1.5 block">{{ t('market.location') }}</label>
            <div class="flex items-center gap-2 h-10 px-3 rounded-lg bg-overlay-subtle border border-border/60">
              <MapPin class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <input v-model="location" data-loc="market.intel.location-input" :placeholder="t('market.locationHint')" class="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60" />
            </div>
          </div>
        </div>
        <div>
          <label class="text-[11px] uppercase tracking-wider text-muted-foreground mb-1.5 block">{{ t('market.brandServices') }}</label>
          <input v-model="brandServices" data-loc="market.intel.brand-services-input" :placeholder="t('market.brandServicesHint')" class="w-full h-10 px-3 rounded-lg bg-overlay-subtle border border-border/60 text-sm outline-none placeholder:text-muted-foreground/60" @input="brandServicesTouched = true" />
        </div>
        <div>
          <label class="text-[11px] uppercase tracking-wider text-muted-foreground mb-1.5 block">{{ t('market.contentGoal') }}</label>
          <div class="flex flex-wrap gap-2">
            <button v-for="goal in contentGoals" :key="goal.value" data-loc="market.intel.goal-btn" :class="['h-8 px-3 rounded-lg text-xs font-medium border transition', contentGoal === goal.value ? 'bg-[image:var(--gradient-brand)] text-primary-foreground border-transparent' : 'bg-overlay-subtle border-border/60 text-muted-foreground hover:text-foreground']" @click="contentGoal = goal.value">{{ goal.label }}</button>
          </div>
        </div>
        <button data-loc="market.intel.run-btn" data-tour="market.intel.run-btn" class="h-10 px-5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5" :disabled="!selectedBrandUuid || !industry || !location" @click="runIntelligence">
          <Brain class="h-3.5 w-3.5" /> {{ t('market.runIntelligence') }}
        </button>
      </div>

      <!-- Past Runs -->
      <section v-if="showForm" class="mt-6">
        <MarketHistoryList
          :runs="historyRuns ?? []"
          :loading="historyListLoading"
          feature-key="market.intel"
          @select="selectHistoryRun"
        />
      </section>

      <!-- Loading (POST) -->
      <div v-if="loading" class="surface-card p-8">
        <AiLoadingAnimation :message="t('market.analyzing')" :description="t('market.analyzingDesc')" />
      </div>

      <!-- Error -->
      <div v-if="error" class="surface-card p-5 flex items-center gap-3 mb-6">
        <AlertCircle class="h-5 w-5 text-destructive shrink-0" />
        <div class="flex-1"><div class="text-sm font-medium text-destructive">{{ error }}</div></div>
        <button data-loc="market.intel.retry-btn" class="h-8 px-3 rounded-lg border border-border/60 text-xs flex items-center gap-1.5" @click="runIntelligence">
          <RefreshCw class="h-3 w-3" /> {{ t('market.retry') }}
        </button>
      </div>

      <!-- Results -->
      <div v-if="result && !loading" class="space-y-4" data-tour="market.intel.results">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <Check class="h-4 w-4 text-success" />
            <span class="text-xs text-muted-foreground">
              <span v-if="selectedHistoryUuid">{{ t('market.history.runFrom', { date: formatDate(selectedHistoryDate, lang) }) }}</span>
              <span v-else>{{ t('market.completed') }}</span>
            </span>
          </div>
          <div class="flex items-center gap-2">
            <div class="relative">
              <button :disabled="exporting" class="h-8 px-3 rounded-lg border border-border/60 text-xs flex items-center gap-1.5 hover:bg-overlay-subtle transition disabled:opacity-50" @click="showExportMenu = !showExportMenu">
                <Loader2 v-if="exporting" class="h-3 w-3 animate-spin" />
                <Download v-else class="h-3 w-3" />
                {{ exporting ? t('market.exporting') : t('market.export') }}
              </button>
              <div v-if="showExportMenu" class="absolute end-0 top-full mt-1 z-50 min-w-[180px] max-w-[calc(100vw-2rem)] rounded-lg border border-border/40 bg-popover shadow-lg py-1">
                <button class="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-overlay-light transition" @click="handleExport('pdf')"><FileText class="h-3.5 w-3.5 text-red-400" /> {{ t('market.exportPDF') }}</button>
                <button class="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-overlay-light transition" @click="handleExport('pptx')"><LayoutGrid class="h-3.5 w-3.5 text-orange-400" /> {{ t('market.exportPPTX') }}</button>
                <button class="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-overlay-light transition" @click="handleExport('xlsx')"><BarChart3 class="h-3.5 w-3.5 text-green-400" /> {{ t('market.exportXLSX') }}</button>
              </div>
              <div v-if="showExportMenu" class="fixed inset-0 z-40" @click="showExportMenu = false" />
            </div>
            <button data-loc="market.intel.back-btn" class="h-8 px-3 rounded-lg border border-border/60 text-xs flex items-center gap-1.5 hover:bg-overlay-subtle transition" @click="backToForm">
              <ArrowLeft v-if="selectedHistoryUuid" class="h-3 w-3" />
              <RefreshCw v-else class="h-3 w-3" />
              {{ selectedHistoryUuid ? t('market.history.backToList') : t('market.reRun') }}
            </button>
          </div>
        </div>

        <!-- Tabs -->
        <div class="flex gap-1.5 overflow-x-auto pb-1">
          <button v-for="tab in tabs" :key="tab.key" :class="['h-8 px-3 rounded-lg text-xs font-medium border transition whitespace-nowrap flex items-center gap-1.5', activeTab === tab.key ? 'border-primary/60 bg-primary/10 text-primary' : 'border-border/40 bg-overlay-subtle text-muted-foreground hover:text-foreground']" @click="activeTab = tab.key">
            <component :is="tab.icon" class="h-3 w-3" />
            {{ tab.label }}
            <span v-if="tab.count" class="text-[10px] opacity-60">({{ tab.count }})</span>
          </button>
        </div>

        <!-- Summary -->
        <div v-if="activeTab === 'summary'" class="space-y-4">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="rounded-lg border border-border/30 bg-overlay-subtle p-3 text-center space-y-1">
              <div class="flex justify-center"><TrendingUp class="h-4 w-4 text-info" /></div>
              <div class="text-xl font-bold text-info">{{ payload.content_opportunities?.total_topics_found ?? 0 }}</div>
              <div class="text-[10px] text-muted-foreground">{{ t('intelSummary.opportunities') }}</div>
            </div>
            <div class="rounded-lg border border-border/30 bg-overlay-subtle p-3 text-center space-y-1">
              <div class="flex justify-center"><Layers class="h-4 w-4 text-amber-400" /></div>
              <div class="text-xl font-bold text-amber-400">{{ payload.content_gaps?.total_gaps_found ?? 0 }}</div>
              <div class="text-[10px] text-muted-foreground">{{ t('intelSummary.gaps') }}</div>
            </div>
            <div class="rounded-lg border border-border/30 bg-overlay-subtle p-3 text-center space-y-1">
              <div class="flex justify-center"><Lightbulb class="h-4 w-4 text-primary" /></div>
              <div class="text-xl font-bold text-primary">{{ payload.content_matrix?.total_content_ideas ?? 0 }}</div>
              <div class="text-[10px] text-muted-foreground">{{ t('intelSummary.contentIdeas') }}</div>
            </div>
            <div class="rounded-lg border border-border/30 bg-overlay-subtle p-3 text-center space-y-1">
              <div class="flex justify-center"><BarChart3 class="h-4 w-4 text-success" /></div>
              <div class="text-xl font-bold text-success">{{ payload.top_performers?.top_performers?.length ?? 0 }}</div>
              <div class="text-[10px] text-muted-foreground">{{ t('intelSummary.topAnalyzed') }}</div>
            </div>
          </div>
          <div v-if="payload.content_opportunities?.top_competing_domains?.length" class="surface-card p-4 space-y-2.5">
            <div class="text-xs font-semibold">{{ t('intel.quickDomains') }}</div>
            <div class="flex flex-wrap gap-2">
              <div v-for="d in payload.content_opportunities.top_competing_domains.slice(0, 6)" :key="d.domain" class="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border border-border/30 bg-overlay-subtle">
                <span class="font-medium text-foreground">{{ d.domain }}</span>
                <span class="text-muted-foreground">({{ d.content_count }})</span>
              </div>
            </div>
          </div>
          <div v-if="payload.content_matrix?.priority_recommendation" class="surface-card p-3.5 flex items-start gap-2.5">
            <Lightbulb class="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <div class="text-xs text-muted-foreground leading-relaxed">{{ payload.content_matrix.priority_recommendation }}</div>
          </div>
          <div v-if="payload.content_gaps?.recommendation" class="surface-card p-3.5 flex items-start gap-2.5">
            <Target class="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div class="text-xs text-muted-foreground leading-relaxed">{{ payload.content_gaps.recommendation }}</div>
          </div>
        </div>

        <ContentOpportunitiesRenderer v-if="activeTab === 'opportunities'" :data="(payload.content_opportunities ?? {}) as any" />
        <ContentGapsRenderer v-if="activeTab === 'gaps'" :data="(payload.content_gaps ?? {}) as any" />
        <ContentMatrixRenderer v-if="activeTab === 'matrix'" :data="(payload.content_matrix ?? {}) as any" />
        <TopPerformingContentRenderer v-if="activeTab === 'top'" :data="(payload.top_performers ?? {}) as any" />
      </div>
    </div>
  </main>
</template>
