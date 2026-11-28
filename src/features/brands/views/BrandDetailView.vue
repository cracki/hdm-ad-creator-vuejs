<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Topbar from '@/layout/Topbar.vue'
import { useBrand, useDeleteBrand, useAnalysisRuns, useBrandServices } from '@/features/brands/queries'
import { useI18n } from '@/shared/utils/i18n'
import { formatDate, formatDateTime } from '@/shared/utils/format'
import { useToast } from '@/shared/composables/useToast'
import { usePageActions } from '@/shared/composables/usePageActions'
import Breadcrumb from '@/shared/components/Breadcrumb.vue'
import { Globe, Trash2, Pencil, Sparkles, Clock, CheckCircle2, XCircle, Loader2, BarChart3, ChevronLeft, MapPin, Briefcase } from 'lucide-vue-next'
import ConfirmDialog from '@/shared/components/ConfirmDialog.vue'
import GuidedAction from '@/shared/components/guided-actions/GuidedAction.vue'
import { useTourRegistration } from '@/shared/composables/useTourRegistration'
import { brandDetailTour } from '../tours'

useTourRegistration(brandDetailTour)

const route = useRoute()
const router = useRouter()
const { t, lang } = useI18n()
const toast = useToast()

const brandUuid = computed(() => route.params.brandUuid as string)
const { setActions } = usePageActions()

const breadcrumbs = computed(() => [
  { label: t('breadcrumb.brands'), to: '/brands' },
  { label: brand.value?.company_name ?? '' },
])
const { data: brand, isLoading } = useBrand(brandUuid)
const { data: analysisRuns } = useAnalysisRuns(brandUuid)
// Merged read-only services list (GET /brands/{uuid}/services/) — QA photo 5:
// the brand page showed only name/site/industry.
const { data: brandServices } = useBrandServices(brandUuid)
const deleteMutation = useDeleteBrand()

const activeTab = ref<'overview' | 'analysis'>('overview')
const showDeleteDialog = ref(false)

const competitorLink = computed(() => `/brands/${brandUuid.value}/competitors`)

const latestRun = computed(() => analysisRuns.value?.[0] ?? null)
const hasAnalysis = computed(() => !!latestRun.value)

function runStatusBadge(run: any) {
  switch (run.status) {
    case 'completed': return { icon: CheckCircle2, cls: 'text-success bg-success/10', label: t('analysis.status.completed') }
    case 'failed': return { icon: XCircle, cls: 'text-destructive bg-destructive/10', label: t('analysis.status.failed') }
    case 'running': case 'pending': return { icon: Loader2, cls: 'text-info bg-info/10', label: t('analysis.status.running'), spin: true }
    default: return { icon: Clock, cls: 'text-muted-foreground bg-overlay-subtle', label: run.status }
  }
}

async function handleDelete() {
  if (!brand.value) return
  showDeleteDialog.value = true
}

async function confirmDelete() {
  if (!brand.value) return
  try {
    await deleteMutation.mutateAsync(brand.value.brand_uuid)
    toast.success(t('common.deleted'))
    router.push('/brands')
  } catch {
    toast.error(t('common.operationFailed'))
  }
}

setActions([
  { label: t('common.edit'), icon: Pencil, to: `/brands/${brandUuid.value}/edit` },
  { label: t('common.delete'), icon: Trash2, handler: handleDelete, variant: 'destructive' },
])
</script>

<template>
  <Topbar
    :title="brand?.company_name ?? 'Loading…'"
    :subtitle="brand?.website_url ?? ''"
    data-tour="brands.detail.header"
  >
    <template #actions>
      <RouterLink
        :to="`/brands/${brandUuid}/edit`"
        data-loc="brands.detail.edit-btn"
        class="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-border/60 text-xs font-medium hover:bg-overlay-subtle transition"
      >
        <Pencil class="h-3.5 w-3.5" /> {{ t('common.edit') }}
      </RouterLink>
      <button
        @click="handleDelete"
        data-loc="brands.detail.delete-btn"
        class="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-destructive/40 text-destructive text-xs font-medium hover:bg-destructive/10 transition"
      >
        <Trash2 class="h-3.5 w-3.5" /> {{ t('common.delete') }}
      </button>
    </template>
  </Topbar>

  <main class="flex-1 p-4 sm:p-6 overflow-y-auto">
    <Breadcrumb :items="breadcrumbs" :show-back="true" back-to="/brands" />
    <div v-if="isLoading" class="surface-card p-6 shimmer h-64" />

    <div v-else-if="brand" class="max-w-3xl mx-auto space-y-5">
      <!-- Tabs -->
      <div class="flex gap-1 p-1 rounded-lg bg-overlay-subtle border border-border/40 w-fit">
        <button
          v-for="tab in (['overview', 'analysis'] as const)"
          :key="tab"
          @click="activeTab = tab"
          :data-loc="`brands.detail.tab-${tab}`"
          :class="[
            'h-8 px-3 rounded-md text-xs font-medium transition',
            activeTab === tab
              ? 'bg-[image:var(--gradient-brand)] text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground hover:bg-overlay-subtle',
          ]"
        >
          {{ t(`analysis.tab.${tab}`) }}
        </button>
      </div>

      <!-- Overview Tab -->
      <template v-if="activeTab === 'overview'">
        <div class="surface-card p-6">
          <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
            <div class="sm:col-span-1">
              <div class="text-xs text-muted-foreground mb-1">{{ t('newbrand.row.company') }}</div>
              <div class="font-semibold">{{ brand.company_name }}</div>
            </div>
            <div class="sm:col-span-1 min-w-0">
              <div class="text-xs text-muted-foreground mb-1">{{ t('newbrand.row.website') }}</div>
              <div class="flex items-center gap-2 min-w-0">
                <Globe class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <a :href="brand.website_url" target="_blank" class="text-primary hover:underline truncate">{{ brand.website_url }}</a>
              </div>
            </div>
            <div v-if="brand.selected_industry">
              <div class="text-xs text-muted-foreground mb-1">{{ t('newbrand.row.industry') }}</div>
              <span class="text-xs px-2 py-0.5 rounded-full border border-border/60 text-muted-foreground">
                {{ brand.selected_industry.name }}
              </span>
            </div>
            <div v-if="brand.location" data-testid="brand-location">
              <div class="text-xs text-muted-foreground mb-1">{{ t('newbrand.row.location') }}</div>
              <div class="flex items-center gap-2 min-w-0">
                <MapPin class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span class="text-sm truncate">{{ brand.location }}</span>
              </div>
            </div>
            <div>
              <div class="text-xs text-muted-foreground mb-1">{{ t('common.created') }}</div>
              <div class="text-sm">{{ formatDate(brand.created_at, lang) }}</div>
            </div>
            <div>
              <div class="text-xs text-muted-foreground mb-1">{{ t('common.updated') }}</div>
              <div class="text-sm">{{ formatDate(brand.updated_at, lang) }}</div>
            </div>
          </div>
        </div>

        <!-- Services (merged, read-only — updates on re-analysis) -->
        <div v-if="brandServices?.length" class="surface-card p-6" data-testid="brand-services-card">
          <div class="flex items-center gap-2 mb-3">
            <Briefcase class="h-4 w-4 text-primary shrink-0" />
            <div class="text-sm font-semibold">{{ t('brandDetail.services') }}</div>
            <span class="text-[11px] text-muted-foreground ms-auto">{{ brandServices.length }}</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="svc in brandServices"
              :key="svc.name"
              class="text-xs px-2.5 py-1 rounded-full border border-border/60 bg-overlay-subtle text-muted-foreground"
              data-testid="brand-service-chip"
            >
              {{ svc.name }}
            </span>
          </div>
        </div>
      </template>

      <!-- Analysis Tab -->
      <template v-if="activeTab === 'analysis'">
        <div v-if="hasAnalysis && latestRun" class="space-y-3">
          <!-- Latest run card -->
          <div
            class="surface-card p-5 flex items-center gap-4 hover:border-primary/40 transition cursor-pointer"
            @click="router.push(`/brands/${brandUuid}/analysis/${latestRun.analysis_run_uuid}`)"
          >
            <div :class="['h-10 w-10 rounded-xl grid place-items-center shrink-0', runStatusBadge(latestRun).cls]">
              <component :is="runStatusBadge(latestRun).icon" :class="['h-5 w-5', runStatusBadge(latestRun).spin ? 'animate-spin' : '']" />
            </div>
            <div class="flex-1 min-w-0">
              <div class="font-medium text-sm">{{ runStatusBadge(latestRun).label }}</div>
              <div class="text-xs text-muted-foreground">{{ formatDateTime(latestRun.created_at, lang) }}</div>
            </div>
            <ChevronLeft class="h-4 w-4 text-muted-foreground rotate-180" />
          </div>

          <div class="flex gap-2">
            <RouterLink
              :to="`/brands/${brandUuid}/analysis`"
              data-loc="brands.detail.new-analysis-btn"
              data-tour="brands.detail.analysis-btn"
              class="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] hover:opacity-95 transition"
            >
              <Sparkles class="h-3.5 w-3.5" /> {{ t('analysis.newAnalysis') }}
            </RouterLink>
            <RouterLink
              :to="`/brands/${brandUuid}/analysis/history`"
              data-loc="brands.detail.view-history-btn"
              class="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-border/60 text-xs font-medium hover:bg-overlay-subtle transition"
            >
              <BarChart3 class="h-3.5 w-3.5" /> {{ t('analysis.viewHistory') }}
            </RouterLink>
          </div>
        </div>

        <!-- No analysis yet -->
        <GuidedAction
          v-else
          id="brand-analysis"
          variant="empty"
          feature="brandDetail"
          :icon="Sparkles"
          :title="t('guided.brandAnalysis.title')"
          :description="t('guided.brandAnalysis.desc')"
          :why="t('guided.brandAnalysis.why')"
          :actions="[
            { labelKey: t('guided.brandAnalysis.run'), icon: Sparkles, to: `/brands/${brandUuid}/analysis`, variant: 'primary' as const },
            { labelKey: t('guided.brandAnalysis.addAssets'), to: `/brands/${brandUuid}/assets`, variant: 'secondary' as const },
          ]"
          :steps="[
            { id: 'assets', title: t('guided.brandAnalysis.step1'), description: t('guided.brandAnalysis.step1Desc') },
            { id: 'analyze', title: t('guided.brandAnalysis.step2'), description: t('guided.brandAnalysis.step2Desc') },
            { id: 'competitors', title: t('guided.brandAnalysis.step3'), description: t('guided.brandAnalysis.step3Desc') },
          ]"
          :tip="t('guided.brandAnalysis.tip')"
        />
      </template>

      <!-- Competitor link -->
      <div class="pt-2">
        <RouterLink
          :to="competitorLink"
          data-loc="brands.detail.competitors-link"
          class="surface-card p-4 flex items-center gap-3 hover:border-primary/40 transition"
        >
          <BarChart3 class="h-5 w-5 text-muted-foreground shrink-0" />
          <div>
            <div class="font-medium text-sm">{{ t('nav.competitors') }}</div>
            <div class="text-xs text-muted-foreground">{{ t('competitors.subtitle') }}</div>
          </div>
        </RouterLink>
      </div>
    </div>
  </main>

  <ConfirmDialog
    :open="showDeleteDialog"
    :title="t('common.delete')"
    :description="t('brands.confirmDelete')"
    :confirm-label="t('common.delete')"
    :destructive="true"
    @confirm="confirmDelete"
    @cancel="showDeleteDialog = false"
  />
</template>
