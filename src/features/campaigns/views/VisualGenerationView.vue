<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import { Image as ImageIcon, ArrowLeft, ArrowRight, Loader2, AlertCircle, RefreshCw, Shield, Download } from 'lucide-vue-next'
import StepExportButton from '@/shared/components/StepExportButton.vue'
import AiLoadingAnimation from '@/shared/components/AiLoadingAnimation.vue'
import ErrorState from '@/shared/components/ErrorState.vue'
import ImageLightbox from '@/shared/components/ImageLightbox.vue'
import Topbar from '@/layout/Topbar.vue'
import { useI18n } from '@/shared/utils/i18n'
import { usePageActions } from '@/shared/composables/usePageActions'
import { useConfetti } from '@/shared/composables/useConfetti'
import { useCampaign, useCampaignAds, useCampaignVisuals } from '../queries'
import { campaignsApi } from '../api'
import { useAsyncOperation } from '@/shared/composables/useAsyncOperation'
import { operationManager } from '@/infrastructure/operations/operationManager'
import { exportVisuals } from '@/shared/utils/exportStep'
import { getAdCopy } from '../types'
import type { GeneratedVisual, VisualAspectRatio } from '../types'
import { campaignStepName, campaignStepBadge } from '../steps'

interface AdMeta {
  uuid: string
  platform: string
  funnel_stage: string | null
  persona: string | null
  headline?: string | null
  /** 'approved' | 'rejected' | null — from GET /ads/ (QA8, A52). */
  review_status?: string | null
}

const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const campaignUuid = computed(() => route.params.campaignUuid as string)
const { data: campaign } = useCampaign(campaignUuid)
const { data: adsData, isLoading: adsLoading } = useCampaignAds(campaignUuid)

const { setActions } = usePageActions()
setActions([{ label: t('camp.backToCampaign'), icon: ArrowLeft, to: `/campaigns/${campaignUuid.value}` }])

const confetti = useConfetti()

// Fast path: ad meta handed over via router state from the ads step; on a
// cold load (reload / direct URL) fall back to the GET /ads/ read-back —
// replacing the old sessionStorage handoff.
const adsList = computed<AdMeta[]>(() => {
  // QA8 (A52): the review decision lives on GET /ads/. The router handoff
  // may not carry it, so it is merged in whenever the read-back has loaded —
  // a rejected ad must be labelled on this step too.
  const byUuid = new Map<string, any>()
  for (const ad of adsData.value?.ads ?? []) byUuid.set(ad.campaign_ad_uuid, ad)
  const reviewOf = (uuid: string) => byUuid.get(uuid)?.review_status ?? null
  const state = history.state as { adMeta?: AdMeta[] } | null
  if (!adsData.value && Array.isArray(state?.adMeta)) {
    return state.adMeta
  }
  return (adsData.value?.ads ?? []).map(a => ({
    uuid: a.campaign_ad_uuid,
    platform: a.platform,
    funnel_stage: a.funnel_stage,
    persona: a.persona,
    headline: getAdCopy(a).headline || null,
    review_status: reviewOf(a.campaign_ad_uuid),
  }))
})

const isRejected = (ad: AdMeta) => ad.review_status === 'rejected'

const selectedAdUuids = ref<Set<string>>(new Set())

function toggleAd(uuid: string) {
  if (!selectableAds.value.some((ad) => ad.uuid === uuid)) return
  if (selectedAdUuids.value.has(uuid)) selectedAdUuids.value.delete(uuid)
  else selectedAdUuids.value.add(uuid)
}

// "Select all" skips rejected ads (QA8, A52): they are not worth an image
// unless the user picks one on purpose.
const selectableAds = computed(() => adsList.value.filter((ad) => !isRejected(ad)))

const selectAll = computed({
  get: () => selectableAds.value.length > 0 && selectableAds.value.every((ad) => selectedAdUuids.value.has(ad.uuid)),
  set: (v: boolean) => {
    if (v) {
      selectedAdUuids.value = new Set([...selectedAdUuids.value, ...selectableAds.value.map(a => a.uuid)])
    } else {
      selectedAdUuids.value = new Set()
    }
  },
})

function adPlatformLabel(p: string) {
  const map: Record<string, string> = { meta: 'Meta', google: 'Google', linkedin: 'LinkedIn' }
  return map[p] ?? p
}

const aspectRatio = ref<VisualAspectRatio>('1:1')
const quality = ref<'auto' | 'low' | 'medium' | 'high'>('auto')

const opKey = computed(() => `${campaignUuid.value}:generate-visuals`)
const { data: visualResult, loading, error, run } = useAsyncOperation<any>()

// Restore (F2): the grid is server truth. On a cold load (reload / direct
// URL) the persisted visuals from GET /campaigns/{uuid}/visuals/ render;
// once this session generates, its fresher result takes precedence.
const queryClient = useQueryClient()
const { data: persistedVisuals } = useCampaignVisuals(campaignUuid)

const results = computed<GeneratedVisual[]>(() => {
  const persisted = persistedVisuals.value?.results ?? []
  const recent: GeneratedVisual[] = visualResult.value?.results ?? []
  const freshIds = new Set(recent.map((item) => item.visual_id))
  return [...recent, ...persisted.filter((item) => !freshIds.has(item.visual_id))]
})
const generatedCount = computed(() =>
  visualResult.value?.generated_count ?? results.value.filter((v) => v.success).length,
)

// QA8 (C63): a visual is required. The campaign cannot be completed without
// one, so this step must not offer "Approve & Continue" as if it could.
// Every ad that was not rejected needs an image; rejected ads are skipped.
const visualReadyFor = (uuid: string) =>
  results.value.some((v) => v.campaign_ad_uuid === uuid && v.success && v.image_url)
const adsMissingVisual = computed(() =>
  adsList.value.filter((ad) => !isRejected(ad) && !visualReadyFor(ad.uuid)),
)
const visualsComplete = computed(
  () => !adsLoading.value && selectableAds.value.length > 0 && adsMissingVisual.value.length === 0,
)

async function generateVisuals() {
  const adUuids = selectableAds.value.filter((ad) => selectedAdUuids.value.has(ad.uuid)).map((ad) => ad.uuid)
  if (!adUuids.length) return
  if (!operationManager.canStart(opKey.value)) return
  operationManager.start(opKey.value)
  try {
    await run(async () => {
      const res = await campaignsApi.generateVisuals(campaignUuid.value, {
        ad_uuids: adUuids,
        aspect_ratio: aspectRatio.value,
        quality: quality.value,
      })
      return res.data
    })
  } finally {
    operationManager.finish(opKey.value)
  }
}

const retryingAds = ref<Set<string>>(new Set())

async function retryVisual(v: GeneratedVisual) {
  const opKeyRetry = `${campaignUuid.value}:retry-visual:${v.campaign_ad_uuid}`
  if (!operationManager.canStart(opKeyRetry)) return
  operationManager.start(opKeyRetry)
  retryingAds.value.add(v.campaign_ad_uuid)
  try {
    const res = await campaignsApi.generateVisuals(campaignUuid.value, {
      ad_uuids: [v.campaign_ad_uuid],
      aspect_ratio: aspectRatio.value,
      quality: quality.value,
    })
    const fresh = res.data?.results?.[0]
    if (fresh && visualResult.value) {
      // Replace just this one result in-place so the grid keeps its order.
      visualResult.value = {
        ...visualResult.value,
        results: visualResult.value.results.map((r: GeneratedVisual) =>
          r.campaign_ad_uuid === v.campaign_ad_uuid ? fresh : r,
        ),
      }
    } else {
      // Retried straight from the persisted read-back — refetch it so the
      // restored grid picks up the new outcome.
      queryClient.invalidateQueries({ queryKey: ['campaigns', campaignUuid, 'visuals'] })
    }
  } catch {
    // Leave the existing error in place — the user can retry again.
  } finally {
    retryingAds.value.delete(v.campaign_ad_uuid)
    operationManager.finish(opKeyRetry)
  }
}

const visExporting = ref(false)
async function handleVisualExport(format: 'csv' | 'pdf' | 'pptx') {
  if (!results.value.length) return
  visExporting.value = true
  try {
    await exportVisuals(format, { results: results.value } as unknown as Record<string, unknown>, {
      stepName: t('visual.title'),
      campaignName: campaign.value?.name ?? 'Campaign',
      brandName: campaign.value?.brand?.company_name,
    })
    confetti.trigger()
  } finally {
    visExporting.value = false
  }
}

// Full-screen preview of a generated image (QA: cropped card image, no large view).
const lightbox = ref<{ src: string; caption: string } | null>(null)

function openLightbox(src: string, caption: string) {
  lightbox.value = { src, caption }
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
      <header class="flex items-start gap-4 mb-6">
        <div class="h-12 w-12 rounded-xl bg-[image:var(--gradient-brand)] grid place-items-center shadow-[var(--shadow-glow)] shrink-0">
          <ImageIcon class="h-5 w-5 text-primary-foreground" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">{{ campaignStepBadge('visual_generation') }}</div>
          <h2 class="text-xl sm:text-2xl font-semibold tracking-tight mt-1">{{ campaignStepName('visual_generation') }}</h2>
          <p class="text-sm text-muted-foreground mt-1">{{ t('visual.description') }}</p>
        </div>
      </header>

      <!-- Ads read-back still loading (no router-state handoff) -->
      <div v-if="adsLoading && adsList.length === 0" class="py-12">
        <AiLoadingAnimation :message="t('common.loading')" size="sm" />
      </div>

      <!-- No ads available -->
      <div v-else-if="adsList.length === 0" class="surface-card p-8 text-center">
        <Shield class="h-8 w-8 text-muted-foreground mx-auto mb-3" />
        <div class="text-sm font-medium mb-1">{{ t('visual.prereqTitle') }}</div>
        <div class="text-xs text-muted-foreground mb-4">{{ t('visual.prereqDesc') }}</div>
        <button
          class="h-9 px-4 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)]"
          @click="router.push(`/campaigns/${campaignUuid}/generate-ads`)"
        >
          {{ t('adgen.title') }}
        </button>
      </div>

      <template v-else>
        <!-- Settings + Ad selection card -->
        <div class="surface-card p-5 sm:p-7 mb-6">
          <div class="space-y-5">
            <!-- Settings -->
            <div class="grid sm:grid-cols-2 gap-4">
              <div>
                <label class="text-[11px] uppercase tracking-wider text-muted-foreground mb-1.5 block">{{ t('visual.aspectRatio') }}</label>
                <select v-model="aspectRatio" class="w-full h-10 px-3 rounded-lg bg-overlay-subtle border border-border/60 text-sm outline-none focus:border-primary/40 transition" data-loc="campaigns.visual.setting-aspect-ratio">
                  <option value="1:1">1:1</option>
                  <option value="2:3">2:3</option>
                  <option value="3:2">3:2</option>
                  <option value="4:5">4:5</option>
                  <option value="9:16">9:16</option>
                </select>
              </div>
              <div>
                <label class="text-[11px] uppercase tracking-wider text-muted-foreground mb-1.5 block">{{ t('visual.quality') }}</label>
                <select v-model="quality" class="w-full h-10 px-3 rounded-lg bg-overlay-subtle border border-border/60 text-sm outline-none focus:border-primary/40 transition" data-loc="campaigns.visual.setting-quality">
                  <option value="auto">{{ t('visual.qualityAuto') }}</option>
                  <option value="low">{{ t('visual.qualityLow') }}</option>
                  <option value="medium">{{ t('visual.qualityMedium') }}</option>
                  <option value="high">{{ t('visual.qualityHigh') }}</option>
                </select>
              </div>
            </div>

            <!-- Ad selection -->
            <div>
              <div class="flex items-center justify-between mb-3">
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" v-model="selectAll" class="rounded border-border/60" data-loc="campaigns.visual.select-all" />
                  <span class="text-xs font-medium">{{ t('visual.selectAll') }}</span>
                </label>
                <span class="text-[11px] text-muted-foreground">{{ selectedAdUuids.size }} / {{ selectableAds.length }}</span>
              </div>
              <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                <div
                  v-for="ad in adsList"
                  :key="ad.uuid"
                  :class="[
                    'p-3 rounded-lg border cursor-pointer transition text-xs',
                    isRejected(ad) ? 'border-destructive/40 opacity-80' : '',
                    selectedAdUuids.has(ad.uuid) ? 'border-primary/60 bg-primary/5' : 'border-border/40 hover:border-primary/30',
                  ]"
                  data-loc="campaigns.visual.ad-card"
                  :data-review-status="ad.review_status ?? undefined"
                  @click="toggleAd(ad.uuid)"
                >
                  <div class="flex items-center gap-2 mb-1">
                    <span class="font-semibold px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[11px]">{{ adPlatformLabel(ad.platform) }}</span>
                    <span class="text-[11px] text-muted-foreground">{{ ad.funnel_stage }}</span>
                    <span
                      v-if="isRejected(ad)"
                      data-testid="visual-ad-rejected"
                      class="ms-auto inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-destructive/15 text-destructive"
                    >
                      <AlertCircle class="h-2.5 w-2.5" /> {{ t('visual.rejectedAd') }}
                    </span>
                  </div>
                  <div class="text-xs font-medium truncate mb-1" data-testid="visual-ad-headline">{{ ad.headline || '—' }}</div>
                  <div class="text-[11px] text-muted-foreground truncate">{{ ad.persona || '—' }}</div>
                  <div v-if="visualReadyFor(ad.uuid)" class="mt-1 text-[10px] text-success">{{ t('visual.hasVisual') }}</div>
                </div>
              </div>
            </div>

            <!-- Generate button -->
            <div class="flex items-center justify-center">
              <button
                :disabled="selectedAdUuids.size === 0 || loading"
                class="h-10 px-5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5 disabled:opacity-50"
                data-loc="campaigns.visual.generate-btn"
                @click="generateVisuals"
              >
                <Loader2 v-if="loading" class="h-3.5 w-3.5 animate-spin" />
                <ImageIcon v-else class="h-3.5 w-3.5" />
                {{ loading ? t('visual.generating') : t('visual.generate') }}
              </button>
            </div>
          </div>
        </div>

        <!-- Loading animation -->
        <div v-if="loading" class="surface-card p-8 mb-6">
          <AiLoadingAnimation :message="t('visual.generating')" />
        </div>

        <ErrorState v-if="error" :message="error" :retry-label="t('seg.retry')" class="mb-4" @retry="generateVisuals" />

        <!-- Visual results -->
        <div v-if="results.length > 0" class="space-y-4 mb-6">
          <div class="flex items-center justify-between">
            <div class="text-xs text-muted-foreground">{{ t('visual.generated', { count: generatedCount }) }}</div>
            <StepExportButton :disabled="visExporting" @export="handleVisualExport" />
          </div>
          <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div
              v-for="(v, vi) in results"
              :key="`${v.campaign_ad_uuid}-${vi}`"
              class="surface-card overflow-hidden"
              data-loc="campaigns.visual.result-card"
            >
              <div v-if="v.success && v.image_url" class="relative">
                <button
                  type="button"
                  class="block w-full cursor-zoom-in rounded-t-[inherit] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :aria-label="t('visual.preview')"
                  data-testid="visual-open-preview"
                  @click="openLightbox(v.image_url, v.visual_summary)"
                >
                  <!-- object-contain: show the whole image letterboxed, never cropped (QA photo 26) -->
                  <img :src="v.image_url" :alt="v.visual_summary || t('visual.preview')" loading="lazy" class="w-full aspect-video object-contain bg-overlay-subtle" data-testid="visual-result-image" />
                </button>
                <a
                  :href="v.image_url"
                  download
                  class="absolute top-2 end-2 h-7 w-7 rounded-md bg-black/50 grid place-items-center hover:bg-black/70 transition"
                  data-loc="campaigns.visual.download-btn"
                >
                  <Download class="h-3.5 w-3.5 text-white" />
                </a>
              </div>
              <div v-else class="aspect-video bg-destructive/10 grid place-items-center">
                <div class="text-center p-3">
                  <AlertCircle class="h-5 w-5 text-destructive mx-auto mb-1" />
                  <div class="text-[11px] text-destructive mb-2">{{ v.error || t('visual.failed') }}</div>
                  <button
                    :disabled="retryingAds.has(v.campaign_ad_uuid)"
                    class="h-7 px-2.5 rounded-md border border-border/60 text-[11px] inline-flex items-center gap-1 hover:bg-overlay-subtle transition disabled:opacity-50"
                    @click="retryVisual(v)"
                  >
                    <Loader2 v-if="retryingAds.has(v.campaign_ad_uuid)" class="h-3 w-3 animate-spin" />
                    <RefreshCw v-else class="h-3 w-3" />
                    {{ t('seg.retry') }}
                  </button>
                </div>
              </div>
              <div class="p-3">
                <div class="flex items-center gap-1.5 mb-1">
                  <span class="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300">{{ adPlatformLabel(v.platform ?? '') }}</span>
                  <span class="text-[11px] text-muted-foreground">{{ v.funnel_stage }}</span>
                </div>
                <div v-if="v.visual_summary" class="text-[11px] text-muted-foreground line-clamp-2">{{ v.visual_summary }}</div>
              </div>
            </div>
          </div>
        </div>

        <!-- QA8 (C63): say what is missing, in the panel language, instead of
             letting the campaign fail later with an English message. -->
        <div
          v-if="!visualsComplete && adsMissingVisual.length"
          data-testid="visual-required-notice"
          class="surface-card p-4 mb-4 border-warning/40 text-xs text-warning leading-relaxed"
        >
          {{ t('visual.requiredNotice', { count: adsMissingVisual.length }) }}
        </div>
        <p v-else-if="!adsLoading && adsList.length && !selectableAds.length" class="mb-4 text-sm text-warning">
          {{ t('visual.needsEligibleAd') }}
        </p>

        <div class="flex items-center justify-between">
          <button
            class="h-10 px-4 rounded-lg border border-border/60 text-xs font-medium hover:bg-overlay-subtle transition flex items-center gap-1.5"
            @click="router.push(`/campaigns/${campaignUuid}/generate-ads`)"
          >
            <ArrowLeft class="h-3.5 w-3.5" /> {{ t('smart.previous') }}
          </button>
          <button
            :disabled="!visualsComplete"
            :title="visualsComplete ? undefined : t('visual.requiredNotice', { count: adsMissingVisual.length })"
            data-testid="step-next-btn"
            class="h-10 px-5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            @click="router.push(`/campaigns/${campaignUuid}/review`)"
          >
            {{ t('smart.approveContinue') }} {{ t('smart.continue') }} <ArrowRight class="h-3.5 w-3.5" />
          </button>
        </div>
      </template>
    </div>
  </main>

  <ImageLightbox
    :src="lightbox?.src ?? null"
    :alt="lightbox?.caption"
    :caption="lightbox?.caption"
    @close="lightbox = null"
  />
</template>
