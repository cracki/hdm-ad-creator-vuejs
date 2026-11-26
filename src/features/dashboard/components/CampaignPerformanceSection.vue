<script setup lang="ts">
import { computed } from 'vue'
import VChart from 'vue-echarts'
import { Activity } from 'lucide-vue-next'
import { useCampaigns } from '@/features/campaigns/queries'
import { useI18n } from '@/shared/utils/i18n'
import { formatNumber, formatPercent } from '@/shared/utils/format'
import { CAMPAIGN_STEP_COUNT, CAMPAIGN_STEPS, campaignStepName, campaignProgress, type CampaignStepKey } from '@/features/campaigns/steps'
import { useEChartsLocale } from '@/shared/plugins/echarts'

const { t, lang, dir } = useI18n()
const echartsLocale = useEChartsLocale(lang)

const { data: campaigns, isLoading } = useCampaigns()

const campaignList = computed(() => campaigns.value ?? [])

const baseOption = computed(() => ({
  rtl: dir.value === 'rtl',
  locale: echartsLocale.value,
}))

// --- Chart 1: Campaign Status Donut ---
const statusDonutOption = computed(() => {
  const list = campaignList.value
  const counts: Record<string, number> = {
    in_progress: 0,
    completed: 0,
    draft: 0,
    archived: 0,
  }
  for (const c of list) {
    counts[c.status] = (counts[c.status] ?? 0) + 1
  }

  const colorMap: Record<string, string> = {
    in_progress: '#8b5cf6',
    completed: '#22c55e',
    draft: '#6b7280',
    archived: '#374151',
  }

  const statusLabels: Record<string, string> = {
    in_progress: t('dashboard.campaigns.statusInProgress' as any),
    completed: t('dashboard.campaigns.statusCompleted' as any),
    draft: t('dashboard.campaigns.statusDraft' as any),
    archived: t('dashboard.campaigns.statusArchived' as any),
  }

  const data = Object.entries(counts)
    .filter(([, v]) => v > 0)
    .map(([status, value]) => ({
      name: statusLabels[status] ?? status,
      value,
      itemStyle: { color: colorMap[status] },
    }))

  return {
    ...baseOption.value,
    tooltip: { trigger: 'item' as const },
    legend: {
      orient: 'horizontal' as const,
      bottom: 0,
      left: 'center',
      textStyle: { color: '#9ca3af', fontSize: 11 },
    },
    graphic: [
      {
        type: 'text',
        left: 'center',
        top: '38%',
        style: {
          text: formatNumber(list.length, lang.value),
          fontSize: 24,
          fontWeight: 'bold',
          fill: '#f9fafb',
          textAlign: 'center',
        },
      },
      {
        type: 'text',
        left: 'center',
        top: '52%',
        style: {
          text: t('dashboard.campaigns.totalCampaigns' as any),
          fontSize: 11,
          fill: '#9ca3af',
          textAlign: 'center',
        },
      },
    ],
    series: [
      {
        type: 'pie',
        radius: ['55%', '80%'],
        center: ['50%', '45%'],
        avoidLabelOverlap: false,
        label: { show: false },
        emphasis: {
          label: { show: false },
        },
        data,
      },
    ],
  }
})

// --- Chart 2: Step Completion Rate ---
// QA8 (A37, B-2): the nine steps of the one step list, and how many campaigns
// have done each. The chart used to plot seven flags — one of them "LinkedIn
// Ads", which none of the client's campaigns ran — on an axis that laid the
// Persian labels over their percentages. Rows of the page's own direction
// cannot overlap and need no axis.
const stepCompletion = computed(() => {
  const list = campaignList.value
  const done = (key: CampaignStepKey) =>
    list.filter((c) => campaignProgress(c).steps.find((step) => step.key === key)?.completed).length
  return CAMPAIGN_STEPS.map((step) => {
    const count = done(step.key)
    return {
      key: step.key,
      name: campaignStepName(step.key),
      count,
      rate: list.length ? Math.round((count / list.length) * 100) : 0,
    }
  })
})

// --- Chart 3: Top 5 Active Campaigns Progress ---
const STEP_COLORS = [
  '#8b5cf6', // segmentation
  '#6366f1', // ppc viability
  '#3b82f6', // funnel
  '#06b6d4', // content strategy
  '#22c55e', // platform selection
  '#f59e0b', // ads strategy
  '#ef4444', // ad generation
  '#ec4899', // visual generation
  '#14b8a6', // review
]

const activeCampaignsOption = computed(() => {
  const list = campaignList.value
  const active = list
    .filter((c) => c.status === 'in_progress' || c.status === 'draft')
    .slice(0, 5)

  if (active.length === 0) {
    return {
      ...baseOption.value,
      title: {
        text: t('dashboard.campaigns.noActiveCampaigns' as any),
        left: 'center',
        top: 'center',
        textStyle: { color: '#6b7280', fontSize: 13, fontWeight: 'normal' },
      },
    }
  }

  const campaignNames = active.map((c) => {
    const name = c.name || c.campaign_uuid.slice(0, 8)
    return name.length > 20 ? name.slice(0, 18) + '...' : name
  })

  // One segment per step of the campaign (QA8, T33); a full bar is nine.
  const seriesData = CAMPAIGN_STEPS.map((step, i) => ({
    name: campaignStepName(step.key),
    type: 'bar',
    stack: 'total',
    barWidth: '50%',
    emphasis: { focus: 'series' as const },
    itemStyle: { color: STEP_COLORS[i] },
    data: active.map((c) => (campaignProgress(c).steps.find((s) => s.key === step.key)?.completed ? 1 : 0)),
  }))

  return {
    ...baseOption.value,
    tooltip: {
      trigger: 'axis' as const,
      axisPointer: { type: 'shadow' as const },
    },
    legend: {
      show: false,
    },
    grid: {
      left: dir.value === 'rtl' ? '3%' : '32%',
      right: dir.value === 'rtl' ? '32%' : '3%',
      top: '6%',
      bottom: '6%',
      containLabel: false,
    },
    xAxis: {
      type: 'value' as const,
      max: CAMPAIGN_STEP_COUNT,
      axisLabel: { color: '#6b7280', formatter: (value: number) => formatNumber(value, lang.value) },
      splitLine: { lineStyle: { color: '#1f2937' } },
    },
    yAxis: {
      type: 'category' as const,
      data: campaignNames,
      inverse: true,
      axisLabel: { color: '#d1d5db', fontSize: 11 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: seriesData,
  }
})
</script>

<template>
  <div data-loc="dashboard.campaign-performance">
    <!-- Loading state -->
    <div
      v-if="isLoading"
      class="flex items-center justify-center py-16"
    >
      <div class="flex flex-col items-center gap-3">
        <Activity class="h-8 w-8 text-primary animate-pulse" />
        <p class="text-sm text-muted-foreground">{{ t('dashboard.campaigns.loading' as any) }}</p>
      </div>
    </div>

    <!-- No data state -->
    <div
      v-else-if="campaignList.length === 0"
      class="flex items-center justify-center py-16"
    >
      <p class="text-sm text-muted-foreground">{{ t('dashboard.campaigns.noData' as any) }}</p>
    </div>

    <!-- Charts grid -->
    <div
      v-else
      class="grid grid-cols-1 lg:grid-cols-2 gap-4"
    >
      <!-- Chart 1: Status Donut -->
      <div class="surface-card rounded-xl p-4">
        <h4 class="text-sm font-semibold text-foreground mb-3">
          {{ t('dashboard.campaigns.statusDonut' as any) }}
        </h4>
        <div style="height: 280px">
          <VChart :option="statusDonutOption" autoresize />
        </div>
      </div>

      <!-- Chart 2: Step Completion Rate -->
        <div class="surface-card rounded-xl p-4 flex flex-col" data-testid="dashboard-step-completion">
          <h4 class="text-sm font-semibold text-foreground mb-3">
            {{ t('dashboard.campaigns.stepCompletion' as any) }}
          </h4>
          <ul class="flex-1 min-h-[252px] space-y-2.5">
            <li v-for="row in stepCompletion" :key="row.key" class="text-xs" :data-testid="'step-rate-' + row.key">
              <div class="flex items-center justify-between gap-3">
                <span class="truncate">{{ row.name }}</span>
                <span class="text-muted-foreground shrink-0">{{ formatPercent(row.rate, lang) }}</span>
              </div>
              <div class="h-1.5 rounded-full bg-overlay-subtle overflow-hidden mt-1">
                <div
                  class="h-full rounded-full bg-[image:var(--gradient-brand)] transition-all duration-500"
                  :style="{ width: row.rate + '%' }"
                />
              </div>
            </li>
          </ul>
        </div>

      <!-- Chart 3: Top 5 Active Campaigns Progress -->
      <div class="surface-card rounded-xl p-4">
        <h4 class="text-sm font-semibold text-foreground mb-3">
          {{ t('dashboard.campaigns.progress' as any) }}
        </h4>
        <div style="height: 280px">
          <VChart :option="activeCampaignsOption" autoresize />
        </div>
      </div>
    </div>
  </div>
</template>
