<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Brain, Target, Layers, Grid3x3, MonitorSmartphone, Settings2,
  Sparkles, Image as ImageIcon, Download,
  Check, Lock, ChevronRight, ChevronDown, ChevronUp,
  Globe, Building2, Clock, MapPin, Package, FileText,
  TrendingUp, Users, LayoutGrid, Loader2, Presentation, CircleDollarSign, Languages,
} from 'lucide-vue-next'
import Topbar from '@/layout/Topbar.vue'
import { useI18n, languageNativeLabel } from '@/shared/utils/i18n'
import { formatNumber, formatPercent, formatMoney, formatDate as formatPanelDate } from '@/shared/utils/format'
import Breadcrumb from '@/shared/components/Breadcrumb.vue'
import BrandContextPanel from '@/shared/components/BrandContextPanel.vue'
import { useConfetti } from '@/shared/composables/useConfetti'
import { useCampaign, useCampaignVisuals } from '../queries'
import { exportCampaignPDF, exportCampaignPPTX, formatBudgetAllocation } from '@/shared/utils/exportCampaign'
import { campaignBudgetPlan, getFunnelBudgetSplit, getPpcReadyCounts, resolveBrandContext } from '../types'
import {
  CAMPAIGN_STEP_COUNT,
  CAMPAIGN_STEPS,
  campaignStepIndex,
  campaignStepName,
  campaignStepPath,
  campaignProgress,
  type CampaignStepKey,
} from '../steps'
import { useTourRegistration } from '@/shared/composables/useTourRegistration'
import { campaignDetailTour } from '../tours'

useTourRegistration(campaignDetailTour)

const route = useRoute()
const router = useRouter()
const { t, lang } = useI18n()
const confetti = useConfetti()

const campaignUuid = computed(() => route.params.campaignUuid as string)
const { data: campaign, isLoading } = useCampaign(campaignUuid)

// Persisted visuals (GET /campaigns/{uuid}/visuals/), for the thumbnails
// below. Whether a step is done is the server's word in `campaign.progress`
// (QA8, T33); the page used to read the ads and visuals back and infer it.
const { data: visualsData } = useCampaignVisuals(campaignUuid)
const persistedVisuals = computed(() => visualsData.value?.results ?? [])
const visualThumbnails = computed(() =>
  persistedVisuals.value.filter((v) => v.success && v.image_url).slice(0, 8),
)

const stepsData = computed(() => {
  const latest = (campaign.value as any)?.latest_steps
  if (!latest) return []
  return Object.values(latest) as any[]
})

const exporting = ref(false)
const showExportMenu = ref(false)

async function handleExport(format: 'pdf' | 'pptx') {
  showExportMenu.value = false
  if (!campaign.value) return
  exporting.value = true
  try {
    const steps = stepsData.value ?? []
    if (format === 'pdf') await exportCampaignPDF(campaign.value, steps)
    else await exportCampaignPPTX(campaign.value, steps)
    confetti.trigger()
  } finally {
    exporting.value = false
  }
}

const breadcrumbs = computed(() => [
  { label: t('breadcrumb.campaigns' as any), to: '/campaigns' },
  { label: campaign.value?.name ?? 'Campaign' },
])

// QA8 (T33): the campaign's steps come from the one list in `../steps`;
// this page only reads where the campaign stands in it. It used to keep a
// list of its own, so a campaign read "8/9" here and "9/10" on its card.
const STEP_ICONS: Record<CampaignStepKey, unknown> = {
  segmentation: Brain,
  ppc_viability: Target,
  funnel: Layers,
  content_strategy: Grid3x3,
  platform_selection: MonitorSmartphone,
  ads_strategy: Settings2,
  ad_generation: Sparkles,
  visual_generation: ImageIcon,
  review: Download,
}

const progressData = computed(() => campaignProgress(campaign.value))
const progressPercent = computed(() => progressData.value.percent)
const completedCount = computed(() => progressData.value.completed)
const totalSteps = CAMPAIGN_STEP_COUNT
/** The first step not done yet — the one the campaign continues with. */
const currentStepKey = computed(() => progressData.value.current)

function isStepDone(key: CampaignStepKey): boolean {
  return progressData.value.steps.find((step) => step.key === key)?.completed ?? false
}

function canNavigate(key: CampaignStepKey): boolean {
  if (!campaign.value) return false
  const index = campaignStepIndex(key)
  return index === 1 || isStepDone(CAMPAIGN_STEPS[index - 2].key)
}

function navigateToStep(key: CampaignStepKey) {
  if (!canNavigate(key)) return
  router.push(campaignStepPath(campaignUuid.value, key))
}

function getFirstIncompleteStep(): CampaignStepKey | undefined {
  return currentStepKey.value ?? undefined
}

const hasAutoRedirected = ref(false)
// Opening the campaign's own page continues it where it stands. The step
// states come with the campaign, so there is nothing to wait for.
watch(campaign, (c) => {
  if (!c || hasAutoRedirected.value) return
  const lastSegment = route.path.split('/').pop()
  if (lastSegment === campaignUuid.value) {
    hasAutoRedirected.value = true
    const first = getFirstIncompleteStep()
    if (first) navigateToStep(first)
  }
})

// Summary data helpers
const summary = computed(() => (campaign.value as any)?.summary || {})
const contextPayload = computed(() => (campaign.value as any)?.context_payload || {})

const segmentationSummary = computed(() => summary.value.segmentation)
const ppcSummary = computed(() => summary.value.ppc_viability)
const funnelSummary = computed(() => summary.value.funnel)
const contentSummary = computed(() => summary.value.content_strategy)
const selectedPlatforms = computed<string[]>(() => contextPayload.value.selected_platforms || [])

// Total budget + per-stage split amounts (F16); allocation as structured dict (F16 fix)
const totalBudgetText = computed(() =>
  campaign.value ? formatMoney(campaign.value.total_budget, campaign.value.currency, lang.value) : null,
)
const funnelSplit = computed(() => (campaign.value ? getFunnelBudgetSplit(campaign.value) : null))
// QA8 (T34): the platform split is the campaign's budget plan. The PPC step's
// own suggestion is shown only until the platforms are chosen — it was made
// before them and used to contradict the plan.
const budgetPlan = computed(() => campaignBudgetPlan(campaign.value))
const PLATFORM_NAMES: Record<string, () => string> = {
  meta: () => t('platform.meta'),
  google: () => t('platform.google'),
  linkedin: () => t('platform.linkedin'),
}
const planPlatformRows = computed(() =>
  (budgetPlan.value?.platforms ?? []).map((row) => ({
    ...row,
    label: PLATFORM_NAMES[row.platform]?.() ?? row.platform,
    currency: budgetPlan.value?.currency ?? campaign.value?.currency,
  })),
)
const budgetAllocationText = computed(() =>
  planPlatformRows.value.length ? '' : formatBudgetAllocation(ppcSummary.value?.recommended_initial_budget_allocation),
)

// QA6-photo14 (FE robustness): "PPC Ready: X of Y" — both numbers from the
// SAME run payload (X = summary ready count, Y = services the run actually
// analyzed) so a stale summary services_count can't produce "4 of 2".
const ppcReadyCounts = computed(() =>
  getPpcReadyCounts(
    ppcSummary.value,
    (campaign.value as any)?.latest_steps?.ppc_viability?.response_payload ?? null,
  ),
)

// Platform-specific ad completion
const platformAdsStatus = computed(() => {
  const c = campaign.value as any
  return [
    { key: 'meta', label: 'Meta Ads', completed: c?.meta_ads_completed ?? false },
    { key: 'google', label: 'Google Ads', completed: c?.google_ads_completed ?? false },
    { key: 'linkedin', label: 'LinkedIn Ads', completed: c?.linkedin_ads_completed ?? false },
  ]
})


// Expanded sections state
const expandedSections = ref<Record<string, boolean>>({ segmentation: true, ppc: false, funnel: false, content: false, brandContext: false })

// Reused brand-analysis data (M-H8) — null hides the info block.
const brandContext = computed(() => resolveBrandContext(campaign.value))

function toggleSection(key: string) {
  expandedSections.value[key] = !expandedSections.value[key]
}

// A date in the panel's calendar and digits (QA8, T42).
const formatDate = (iso: string) => formatPanelDate(iso, lang.value)

const platformIconMap: Record<string, string> = {
  meta: 'Meta',
  google: 'Google',
  linkedin: 'LinkedIn',
}

function getStepStatusLabel(key: CampaignStepKey): string {
  if (isStepDone(key)) return t('status.completed' as any)
  return key === currentStepKey.value ? t('smart.inProgress' as any) : t('smart.locked' as any)
}
</script>

<template>
  <Topbar
    :title="campaign?.name ?? t('camp.loading' as any)"
    :subtitle="campaign?.brand?.company_name"
  />
  <main class="flex-1 p-4 sm:p-6 overflow-y-auto">
    <Breadcrumb :items="breadcrumbs" :show-back="true" back-to="/campaigns" data-loc="campaigns.detail.back-btn" />

    <!-- Loading -->
    <div v-if="isLoading" class="flex items-center justify-center py-20">
      <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
    </div>

    <template v-else-if="campaign">
      <!-- Campaign Header -->
      <section class="mt-4 surface-card p-5 sm:p-6" data-loc="campaigns.detail.header" data-tour="campaigns.detail.header">
        <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div class="flex-1 min-w-0">
            <h1 class="text-xl sm:text-2xl font-bold text-foreground truncate">{{ campaign.name }}</h1>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-sm text-muted-foreground">
              <span class="flex items-center gap-1.5" v-if="campaign.brand?.company_name">
                <Building2 class="h-3.5 w-3.5" />
                {{ campaign.brand.company_name }}
              </span>
              <span class="flex items-center gap-1.5" v-if="campaign.brand?.selected_industry">
                <LayoutGrid class="h-3.5 w-3.5" />
                {{ campaign.brand.selected_industry.name }}
              </span>
              <span class="flex items-center gap-1.5" v-if="campaign.brand?.website_url">
                <Globe class="h-3.5 w-3.5" />
                <a :href="campaign.brand.website_url" target="_blank" rel="noopener" class="text-primary hover:underline">{{ campaign.brand.website_url.replace(/^https?:\/\//, '') }}</a>
              </span>
              <span class="flex items-center gap-1.5" v-if="totalBudgetText" data-testid="total-budget-value">
                <CircleDollarSign class="h-3.5 w-3.5" />
                {{ totalBudgetText }}
              </span>
              <span
                v-if="campaign.language"
                class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/15 text-primary border border-primary/20"
                data-testid="campaign-language-badge"
                data-loc="campaigns.detail.language-badge"
              >
                <Languages class="h-3 w-3" />
                {{ languageNativeLabel(campaign.language) }}
              </span>
            </div>
          </div>
          <!-- Status Badge -->
          <div class="flex items-center gap-2 shrink-0">
            <span :class="[
              'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border',
              campaign.status === 'completed' ? 'bg-success/15 border-success/30 text-success' :
              campaign.status === 'in_progress' ? 'bg-accent-cyan/15 border-accent-cyan/30 text-accent-cyan' :
              'bg-muted/20 border-border/40 text-muted-foreground'
            ]">
              <span class="h-1.5 w-1.5 rounded-full" :class="campaign.status === 'in_progress' ? 'bg-accent-cyan animate-pulse' : campaign.status === 'completed' ? 'bg-success' : 'bg-muted-foreground'" />
              {{ campaign.status === 'in_progress' ? t('smart.inProgress' as any) : campaign.status === 'completed' ? t('status.completed' as any) : campaign.status }}
            </span>

            <!-- Export Dropdown -->
            <div class="relative shrink-0">
              <button
                :disabled="exporting"
                class="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border/40 bg-overlay-subtle text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-overlay-light transition disabled:opacity-50"
                @click="showExportMenu = !showExportMenu"
              >
                <Loader2 v-if="exporting" class="h-3 w-3 animate-spin" />
                <Download v-else class="h-3 w-3" />
                {{ exporting ? t('cd.exporting' as any) : t('cd.export' as any) }}
              </button>
              <div
                v-if="showExportMenu"
                class="absolute end-0 top-full mt-1.5 z-50 min-w-[180px] max-w-[calc(100vw-2rem)] rounded-lg border border-border/40 bg-popover shadow-lg py-1"
              >
                <button
                  class="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-overlay-light transition"
                  @click="handleExport('pdf')"
                >
                  <FileText class="h-3.5 w-3.5 text-red-400" />
                  {{ t('cd.exportPDF' as any) }}
                </button>
                <button
                  class="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-overlay-light transition"
                  @click="handleExport('pptx')"
                >
                  <Presentation class="h-3.5 w-3.5 text-orange-400" />
                  {{ t('cd.exportPPTX' as any) }}
                </button>
              </div>
              <div v-if="showExportMenu" class="fixed inset-0 z-40" @click="showExportMenu = false" />
            </div>
          </div>
        </div>

        <!-- Progress Bar -->
        <div class="mt-5">
          <div class="flex items-center justify-between text-sm mb-2">
            <span class="text-muted-foreground">{{ t('cd.progress' as any) }}</span>
            <span class="font-medium text-foreground">{{ formatPercent(progressPercent, lang) }}</span>
          </div>
          <div class="h-2 rounded-full bg-muted/20 overflow-hidden">
            <div
              class="h-full rounded-full transition-all duration-500"
              :class="progressPercent === 100 ? 'bg-success' : 'bg-[image:var(--gradient-brand)]'"
              :style="{ width: progressPercent + '%' }"
            />
          </div>
          <div class="flex items-center justify-between mt-1.5 text-xs text-muted-foreground">
            <span>{{ t('cd.progressLabel', { done: formatNumber(completedCount, lang), total: formatNumber(totalSteps, lang) }) }}</span>
            <span class="flex items-center gap-1">
              <Clock class="h-3 w-3" />
              {{ formatDate(campaign.updated_at) }}
            </span>
          </div>
        </div>

        <!-- Selected Platforms -->
        <div v-if="selectedPlatforms.length > 0" class="mt-4 flex items-center gap-2 flex-wrap">
          <span class="text-xs text-muted-foreground">{{ t('cd.selectedPlatforms' as any) }}:</span>
          <span
            v-for="p in selectedPlatforms"
            :key="p"
            class="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-primary/15 text-primary border border-primary/20"
          >
            {{ platformIconMap[p] || p }}
          </span>
        </div>

        <!-- Platform Ad Status -->
        <div v-if="selectedPlatforms.length > 0" class="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
          <div
            v-for="p in platformAdsStatus.filter(ps => selectedPlatforms.includes(ps.key))"
            :key="p.key"
            class="flex items-center gap-1.5 text-xs rounded-lg px-2.5 py-1.5"
            :class="p.completed ? 'bg-success/10 text-success' : 'bg-muted/15 text-muted-foreground'"
          >
            <Check v-if="p.completed" class="h-3 w-3" />
            <span v-else class="h-3 w-3 rounded-full border border-current" />
            <span>{{ platformIconMap[p.key] || p.key }}</span>
          </div>
        </div>

        <!-- Generated visuals strip (F2) -->
        <div
          v-if="visualThumbnails.length > 0"
          class="mt-4"
          data-loc="campaigns.detail.visuals-strip"
          data-testid="campaign-visuals-strip"
        >
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs text-muted-foreground">
              {{ t('visual.generated', { count: persistedVisuals.filter(v => v.success).length }) }}
            </span>
            <button
              class="text-xs text-primary hover:underline"
              data-loc="campaigns.detail.visuals-view-all"
              @click="router.push(`/campaigns/${campaignUuid}/visuals`)"
            >
              {{ t('visual.title') }}
            </button>
          </div>
          <div class="flex gap-2 overflow-x-auto pb-1">
            <img
              v-for="(v, vi) in visualThumbnails"
              :key="`${v.campaign_ad_uuid}-${vi}`"
              :src="v.image_url!"
              :alt="v.visual_summary"
              loading="lazy"
              class="h-16 w-24 rounded-lg object-cover border border-border/40 shrink-0 cursor-pointer hover:border-primary/50 transition"
              data-testid="campaign-visual-thumb"
              @click="router.push(`/campaigns/${campaignUuid}/visuals`)"
            />
          </div>
        </div>
      </section>

      <!-- Summary Cards Grid -->
      <div class="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" data-loc="campaigns.detail.summary">

        <!-- Segmentation Summary -->
        <div class="surface-card p-4">
          <div class="flex items-center gap-2 mb-3">
            <div class="h-8 w-8 rounded-lg grid place-items-center bg-accent-magenta/15 text-accent-magenta border border-accent-magenta/20">
              <Brain class="h-4 w-4" />
            </div>
            <div>
              <div class="text-sm font-medium">{{ campaignStepName('segmentation') }}</div>
              <div class="text-[10px] text-success" v-if="campaign.segmentation_completed">{{ t('status.completed' as any) }}</div>
            </div>
          </div>
          <div class="space-y-2" v-if="segmentationSummary">
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground flex items-center gap-1"><MapPin class="h-3 w-3" /> {{ t('cd.location' as any) }}</span>
              <span class="font-medium">{{ segmentationSummary.location }}</span>
            </div>
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground flex items-center gap-1"><Package class="h-3 w-3" /> {{ t('cd.segments' as any) }}</span>
              <span class="font-medium">{{ segmentationSummary.segments_count }}</span>
            </div>
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground">{{ t('cd.deepResearch' as any) }}</span>
              <span :class="segmentationSummary.has_deep_research ? 'text-success' : 'text-muted-foreground'" class="font-medium">
                {{ segmentationSummary.has_deep_research ? t('cd.enabled' as any) : t('cd.disabled' as any) }}
              </span>
            </div>
          </div>
        </div>

        <!-- PPC Viability Summary -->
        <div class="surface-card p-4">
          <div class="flex items-center gap-2 mb-3">
            <div class="h-8 w-8 rounded-lg grid place-items-center bg-accent-cyan/15 text-accent-cyan border border-accent-cyan/20">
              <Target class="h-4 w-4" />
            </div>
            <div>
              <div class="text-sm font-medium">{{ campaignStepName('ppc_viability') }}</div>
              <div class="text-[10px] text-success" v-if="campaign.ppc_viability_completed">{{ t('status.completed' as any) }}</div>
            </div>
          </div>
          <div class="space-y-2" v-if="ppcSummary">
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground">{{ t('cd.services' as any) }}</span>
              <span class="font-medium">{{ ppcSummary.services_count }}</span>
            </div>
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground">{{ t('cd.ppcReady' as any) }}</span>
              <span class="font-medium text-success">{{ ppcReadyCounts.ready }} {{ t('cd.of' as any) }} {{ ppcReadyCounts.analyzed }}</span>
            </div>
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground">{{ t('camp.brandFirst') }}</span>
              <span class="font-medium">{{ ppcSummary.brand_first_services }}</span>
            </div>
          </div>
        </div>

        <!-- Funnel Summary -->
        <div class="surface-card p-4">
          <div class="flex items-center gap-2 mb-3">
            <div class="h-8 w-8 rounded-lg grid place-items-center bg-accent-amber/15 text-accent-amber border border-accent-amber/20">
              <Layers class="h-4 w-4" />
            </div>
            <div>
              <div class="text-sm font-medium">{{ campaignStepName('funnel') }}</div>
              <div class="text-[10px] text-success" v-if="campaign.funnel_completed">{{ t('status.completed' as any) }}</div>
            </div>
          </div>
          <div class="space-y-2" v-if="funnelSummary">
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground flex items-center gap-1"><Users class="h-3 w-3" /> {{ t('cd.personas' as any) }}</span>
              <span class="font-medium">{{ funnelSummary.persona_profiles_count }}</span>
            </div>
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground">{{ t('cd.dominantStage' as any) }}</span>
              <span class="font-medium text-primary">{{ funnelSummary.dominant_stage_overall?.toUpperCase() }}</span>
            </div>
            <!-- Budget Split Mini Bar -->
            <div class="space-y-1" v-if="funnelSummary.tofu_budget_percentage != null">
              <div class="flex text-[10px] text-muted-foreground justify-between"><span>TOFU</span><span>{{ funnelSummary.tofu_budget_percentage }}%</span></div>
              <div class="h-1 rounded-full bg-muted/20 overflow-hidden flex">
                <div class="bg-accent-cyan rounded-l-full" :style="{ width: funnelSummary.tofu_budget_percentage + '%' }" />
                <div class="bg-accent-amber" :style="{ width: funnelSummary.mofu_budget_percentage + '%' }" />
                <div class="bg-accent-magenta rounded-r-full" :style="{ width: funnelSummary.bofu_budget_percentage + '%' }" />
              </div>
              <div class="flex text-[10px] text-muted-foreground justify-between"><span>MOFU {{ funnelSummary.mofu_budget_percentage }}%</span><span>BOFU {{ funnelSummary.bofu_budget_percentage }}%</span></div>
            </div>
          </div>
        </div>

        <!-- Content Strategy Summary -->
        <div class="surface-card p-4">
          <div class="flex items-center gap-2 mb-3">
            <div class="h-8 w-8 rounded-lg grid place-items-center bg-primary/15 text-primary border border-primary/20">
              <Grid3x3 class="h-4 w-4" />
            </div>
            <div>
              <div class="text-sm font-medium">{{ campaignStepName('content_strategy') }}</div>
              <div class="text-[10px] text-success" v-if="campaign.content_strategy_completed">{{ t('status.completed' as any) }}</div>
            </div>
          </div>
          <div class="space-y-2" v-if="contentSummary">
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground flex items-center gap-1"><FileText class="h-3 w-3" /> {{ t('cd.pieces' as any) }}</span>
              <span class="font-medium">{{ contentSummary.content_pieces_count }}</span>
            </div>
            <div class="flex items-center justify-between text-xs">
              <span class="text-muted-foreground flex items-center gap-1"><TrendingUp class="h-3 w-3" /> {{ t('cd.keyThemes' as any) }}</span>
              <span class="font-medium">{{ contentSummary.key_themes?.length ?? 0 }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Detailed Expandable Sections -->
      <div class="mt-4 space-y-2" data-loc="campaigns.detail.details">

        <!-- Reused brand analysis (M-H8): collapsed by default, compact on mobile -->
        <div v-if="brandContext" class="surface-card overflow-hidden" data-testid="detail-brand-context">
          <button
            class="w-full p-4 flex items-center justify-between hover:bg-muted/5 transition"
            @click="toggleSection('brandContext')"
          >
            <div class="flex items-center gap-2 min-w-0">
              <TrendingUp class="h-4 w-4 text-primary shrink-0" />
              <span class="text-sm font-medium">{{ t('bc.title' as any) }}</span>
            </div>
            <component :is="expandedSections.brandContext ? ChevronUp : ChevronDown" class="h-4 w-4 text-muted-foreground" />
          </button>
          <div v-if="expandedSections.brandContext" class="px-4 pb-4 border-t border-border/30">
            <div class="mt-3">
              <BrandContextPanel :context="brandContext" />
            </div>
          </div>
        </div>

        <!-- PPC Budget Allocation -->
        <div v-if="budgetAllocationText || planPlatformRows.length" class="surface-card overflow-hidden" data-testid="budget-allocation">
          <button
            class="w-full p-4 flex items-center justify-between hover:bg-muted/5 transition"
            @click="toggleSection('ppc')"
          >
            <div class="flex items-center gap-2">
              <Target class="h-4 w-4 text-accent-cyan" />
              <span class="text-sm font-medium">{{ t('cd.budgetAllocation' as any) }}</span>
            </div>
            <component :is="expandedSections.ppc ? ChevronUp : ChevronDown" class="h-4 w-4 text-muted-foreground" />
          </button>
          <div v-if="expandedSections.ppc" class="px-4 pb-4 space-y-3 border-t border-border/30">
            <!-- The campaign's budget plan, by platform (QA8, T34) -->
            <div v-if="planPlatformRows.length" class="mt-3 space-y-2" data-testid="budget-plan-platforms">
              <div v-for="row in planPlatformRows" :key="row.platform" class="flex items-center gap-3 text-xs">
                <span class="w-32 sm:w-40 text-muted-foreground shrink-0">{{ row.label }}</span>
                <div class="flex-1 h-2 rounded-full bg-muted/20 overflow-hidden">
                  <div class="h-full bg-accent-cyan rounded-full" :style="{ width: Math.min(row.percent, 100) + '%' }" />
                </div>
                <span
                  class="font-medium w-40 sm:w-48 text-end shrink-0"
                  :data-testid="'budget-plan-platform-' + row.platform"
                >
                  {{ formatPercent(row.percent, lang) }}<template v-if="row.amount != null"> · {{ formatMoney(row.amount, row.currency, lang) }}</template>
                </span>
              </div>
            </div>
            <p v-else class="text-sm text-muted-foreground mt-3 leading-relaxed">{{ budgetAllocationText }}</p>
            <div v-if="ppcSummary.top_ranked_services?.length" class="mt-2">
              <div class="text-xs text-muted-foreground mb-1.5">{{ t('cd.topServices' as any) }}</div>
              <div class="space-y-1">
                <div
                  v-for="(svc, i) in ppcSummary.top_ranked_services"
                  :key="i"
                  class="text-xs text-foreground/80 flex items-start gap-2 py-1 px-2 rounded bg-muted/10"
                >
                  <span class="text-primary font-medium shrink-0">#{{ Number(i) + 1 }}</span>
                  <span>{{ svc }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Content Strategy Themes -->
        <div v-if="contentSummary?.key_themes?.length" class="surface-card overflow-hidden">
          <button
            class="w-full p-4 flex items-center justify-between hover:bg-muted/5 transition"
            @click="toggleSection('content')"
          >
            <div class="flex items-center gap-2">
              <Grid3x3 class="h-4 w-4 text-primary" />
              <span class="text-sm font-medium">{{ t('cd.keyThemes' as any) }}</span>
              <span class="text-xs text-muted-foreground">({{ contentSummary.key_themes.length }})</span>
            </div>
            <component :is="expandedSections.content ? ChevronUp : ChevronDown" class="h-4 w-4 text-muted-foreground" />
          </button>
          <div v-if="expandedSections.content" class="px-4 pb-4 space-y-3 border-t border-border/30">
            <div v-if="contentSummary.primary_objective" class="mt-3">
              <div class="text-xs text-muted-foreground mb-1">{{ t('cd.primaryObjective' as any) }}</div>
              <p class="text-sm text-foreground/90 leading-relaxed">{{ contentSummary.primary_objective }}</p>
            </div>
            <div class="flex flex-wrap gap-1.5 mt-2">
              <span
                v-for="(theme, i) in contentSummary.key_themes"
                :key="i"
                class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs bg-primary/10 text-primary/90 border border-primary/15"
              >
                {{ theme }}
              </span>
            </div>
          </div>
        </div>

        <!-- Funnel Budget Details -->
        <div v-if="funnelSummary?.tofu_budget_percentage != null" class="surface-card overflow-hidden">
          <button
            class="w-full p-4 flex items-center justify-between hover:bg-muted/5 transition"
            @click="toggleSection('funnel')"
          >
            <div class="flex items-center gap-2">
              <Layers class="h-4 w-4 text-accent-amber" />
              <span class="text-sm font-medium">{{ t('cd.budgetSplit' as any) }}</span>
              <span v-if="totalBudgetText" class="text-xs text-muted-foreground">· {{ totalBudgetText }}</span>
            </div>
            <component :is="expandedSections.funnel ? ChevronUp : ChevronDown" class="h-4 w-4 text-muted-foreground" />
          </button>
          <div v-if="expandedSections.funnel" class="px-4 pb-4 border-t border-border/30">
            <div class="mt-3 space-y-2">
              <div class="flex items-center gap-3">
                <span class="text-xs w-24 text-muted-foreground">{{ t('cd.tofu' as any) }}</span>
                <div class="flex-1 h-2 rounded-full bg-muted/20 overflow-hidden">
                  <div class="h-full bg-accent-cyan rounded-full" :style="{ width: funnelSummary.tofu_budget_percentage + '%' }" />
                </div>
                <span class="text-xs font-medium w-24 text-end">
                  {{ formatPercent(funnelSummary.tofu_budget_percentage, lang) }}<template v-if="funnelSplit?.tofu.amount != null"> · {{ formatMoney(funnelSplit.tofu.amount, campaign.currency, lang) }}</template>
                </span>
              </div>
              <div class="flex items-center gap-3">
                <span class="text-xs w-24 text-muted-foreground">{{ t('cd.mofu' as any) }}</span>
                <div class="flex-1 h-2 rounded-full bg-muted/20 overflow-hidden">
                  <div class="h-full bg-accent-amber rounded-full" :style="{ width: funnelSummary.mofu_budget_percentage + '%' }" />
                </div>
                <span class="text-xs font-medium w-24 text-end">
                  {{ formatPercent(funnelSummary.mofu_budget_percentage, lang) }}<template v-if="funnelSplit?.mofu.amount != null"> · {{ formatMoney(funnelSplit.mofu.amount, campaign.currency, lang) }}</template>
                </span>
              </div>
              <div class="flex items-center gap-3">
                <span class="text-xs w-24 text-muted-foreground">{{ t('cd.bofu' as any) }}</span>
                <div class="flex-1 h-2 rounded-full bg-muted/20 overflow-hidden">
                  <div class="h-full bg-accent-magenta rounded-full" :style="{ width: funnelSummary.bofu_budget_percentage + '%' }" />
                </div>
                <span class="text-xs font-medium w-24 text-end">
                  {{ formatPercent(funnelSummary.bofu_budget_percentage, lang) }}<template v-if="funnelSplit?.bofu.amount != null"> · {{ formatMoney(funnelSplit.bofu.amount, campaign.currency, lang) }}</template>
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- Segmentation Details -->
        <div v-if="segmentationSummary" class="surface-card overflow-hidden">
          <button
            class="w-full p-4 flex items-center justify-between hover:bg-muted/5 transition"
            @click="toggleSection('segmentation')"
          >
            <div class="flex items-center gap-2">
              <Brain class="h-4 w-4 text-accent-magenta" />
              <span class="text-sm font-medium">{{ campaignStepName('segmentation') }}</span>
            </div>
            <component :is="expandedSections.segmentation ? ChevronUp : ChevronDown" class="h-4 w-4 text-muted-foreground" />
          </button>
          <div v-if="expandedSections.segmentation" class="px-4 pb-4 border-t border-border/30">
            <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div class="text-muted-foreground mb-0.5">{{ t('cd.location' as any) }}</div>
                <div class="font-medium">{{ segmentationSummary.location }}</div>
              </div>
              <div>
                <div class="text-muted-foreground mb-0.5">{{ t('cd.businessType' as any) }}</div>
                <div class="font-medium">{{ segmentationSummary.business_type }}</div>
              </div>
              <div>
                <div class="text-muted-foreground mb-0.5">{{ t('cd.segments' as any) }}</div>
                <div class="font-medium">{{ segmentationSummary.segments_count }}</div>
              </div>
              <div>
                <div class="text-muted-foreground mb-0.5">{{ t('cd.deepResearch' as any) }}</div>
                <div :class="segmentationSummary.has_deep_research ? 'text-success' : ''" class="font-medium">
                  {{ segmentationSummary.has_deep_research ? t('cd.enabled' as any) : t('cd.disabled' as any) }}
                </div>
              </div>
            </div>
            <div v-if="contextPayload.segmentation?.product_description" class="mt-3 text-xs">
              <div class="text-muted-foreground mb-0.5">{{ t('cd.product' as any) }}</div>
              <div class="font-medium">{{ contextPayload.segmentation.product_description }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Steps Navigation -->
      <div class="mt-4" data-loc="campaigns.detail.steps" data-tour="campaigns.detail.steps">
        <h2 class="text-sm font-medium text-muted-foreground mb-2">{{ t('camp.steps' as any) }}</h2>
        <div class="space-y-1.5">
          <div
            v-for="step in CAMPAIGN_STEPS"
            :key="step.key"
            :data-tour="step.key === currentStepKey ? 'campaigns.detail.continue-btn' : undefined"
            :class="[
              'surface-card p-3 sm:p-4 flex items-center gap-3 transition',
              canNavigate(step.key) ? 'hover:border-primary/40 cursor-pointer' : 'opacity-50 cursor-not-allowed',
            ]"
            @click="navigateToStep(step.key)"
          >
            <!-- Step Number + Icon -->
            <div class="flex items-center gap-2 sm:gap-3">
              <div
                :class="[
                  'h-9 w-9 rounded-lg grid place-items-center shrink-0 border text-xs font-bold',
                  isStepDone(step.key) ? 'bg-success/15 border-success/40 text-success' :
                  step.key === currentStepKey ? 'bg-[image:var(--gradient-brand)] border-transparent text-primary-foreground' :
                  'border-border/60 text-muted-foreground',
                ]"
              >
                <Check v-if="isStepDone(step.key)" class="h-4 w-4" />
                <component :is="STEP_ICONS[step.key]" v-else class="h-4 w-4" />
              </div>
            </div>

            <!-- Label + Status -->
            <div class="flex-1 min-w-0">
              <div class="text-sm font-medium truncate">{{ campaignStepName(step.key) }}</div>
              <div class="text-[11px] text-muted-foreground mt-0.5">{{ getStepStatusLabel(step.key) }}</div>
            </div>

            <!-- Arrow -->
            <component :is="canNavigate(step.key) ? ChevronRight : Lock" class="h-4 w-4 text-muted-foreground/50 shrink-0" />
          </div>
        </div>
      </div>

      <!-- Campaign Meta Footer -->
      <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground pb-6">
        <span v-if="campaign.created_at">{{ t('common.created') }} {{ formatDate(campaign.created_at) }}</span>
        <span v-if="campaign.updated_at">{{ t('common.updated') }} {{ formatDate(campaign.updated_at) }}</span>
        <span>UUID: {{ campaign.campaign_uuid.slice(0, 8) }}...</span>
      </div>
    </template>
  </main>
</template>
