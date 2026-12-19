<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import Topbar from '@/layout/Topbar.vue'
import BrandServicesManager from '../components/BrandServicesManager.vue'
import { useI18n } from '@/shared/utils/i18n'
import { apiErrorMessage } from '@/shared/api/errors'
import { industryLabel } from '@/shared/utils/labels'
import { useToast } from '@/shared/composables/useToast'
import { useIndustries, useCreateBrand, useUpdateBrand, useBrand, useBrandAssets, useBrandSocialMedia, useScanWebsite, useStartAnalysis } from '@/features/brands/queries'
import { brandsApi } from '@/features/brands/api'
import {
  Globe, Building2, MapPin, Upload, Palette, ArrowRight, ArrowLeft,
  Check, Sparkles, Facebook, Instagram, Linkedin, Youtube, Send, Video, Twitter, X, ScanSearch, AlertTriangle,
} from 'lucide-vue-next'
import type { TKey } from '@/shared/utils/translations'
import type { BrandScanResult, ScanConfidence, ScanDetectedField } from '@/features/brands/types'

const logoFile = ref<File | null>(null)
const logoPreview = ref<string | null>(null)
const logoInput = ref<HTMLInputElement | null>(null)

function openLogoPicker() {
  logoInput.value?.click()
}

function handleLogoSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (file.size > 5 * 1024 * 1024) {
    error.value = 'File must be under 5MB'
    return
  }
  if (!file.type.startsWith('image/')) {
    error.value = 'Only image files are allowed'
    return
  }
  logoFile.value = file
  logoPreview.value = URL.createObjectURL(file)
  error.value = ''
}

function clearLogo() {
  logoFile.value = null
  logoPreview.value = null
}

const router = useRouter()
const route = useRoute()
const { t, lang } = useI18n()
const toast = useToast()

const isEdit = computed(() => route.name === 'brand-edit')
const brandUuid = computed(() => route.params.brandUuid as string)

const { data: existingBrand } = useBrand(brandUuid)
const { data: industries } = useIndustries()
const { data: existingAssets } = useBrandAssets(brandUuid)
const { data: existingSocialMedia } = useBrandSocialMedia(brandUuid)
const createMutation = useCreateBrand()
const updateMutation = useUpdateBrand()

// QA fix 5 (one-click create): after creating a brand we immediately start
// its analysis with the same mutation the analysis page uses. The uuid is
// only known after the create resolves, hence the late-bound ref.
const createdBrandUuid = ref('')
const startAnalysisMutation = useStartAnalysis(createdBrandUuid)

const step = ref(1)
const form = ref({
  website_url: '',
  company_name: '',
  selected_industry_id: null as string | null,
  location: '',
  brand_color: '',
})

const socialPlatforms = { facebook: Facebook, instagram: Instagram, linkedin: Linkedin, youtube: Youtube, telegram: Send, aparat: Video, twitter: Twitter }
const emptySocialLinks = () => Object.fromEntries(Object.keys(socialPlatforms).map(platform => [platform, '']))
const socialLinks = ref<Record<string, string>>(emptySocialLinks())

watch(existingBrand, (brand) => {
  if (brand && isEdit.value) {
    form.value.website_url = brand.website_url
    form.value.company_name = brand.company_name
    form.value.selected_industry_id = brand.selected_industry?.industry_uuid ?? null
    form.value.location = brand.location ?? ''
    form.value.brand_color = brand.brand_color ?? ''
  }
}, { immediate: true })

watch(existingSocialMedia, (profiles) => {
  if (profiles && isEdit.value) {
    const links = emptySocialLinks()
    for (const p of profiles) {
      if (p.platform in links) {
        links[p.platform] = p.profile_url || ''
      }
    }
    socialLinks.value = links
  }
}, { immediate: true })

watch(existingAssets, (assets) => {
  if (assets && isEdit.value) {
    const logo = assets.find((a: any) => a.asset_type === 'logo')
    if (logo?.file_url) {
      logoPreview.value = logo.file_url
    }
  }
}, { immediate: true })

// ---------- Website auto-scan (F18) ----------
const scanMutation = useScanWebsite()
const scanResult = ref<BrandScanResult | null>(null)
const acceptedScanServices = ref<string[]>([])
const currentScanServices = computed(() =>
  normalizeScanUrl(form.value.website_url) === lastScannedUrl.value
    ? scanResult.value?.detected.services.value ?? []
    : [],
)
const scanError = ref('')
const scanning = computed(() => scanMutation.isPending.value)

const CONFIDENCE_CLASSES: Record<ScanConfidence, string> = {
  high: 'bg-success/10 text-success border-success/30',
  medium: 'bg-amber-400/10 text-amber-400 border-amber-400/30',
  low: 'bg-destructive/10 text-destructive border-destructive/30',
}

function confidenceClass(confidence: ScanConfidence | null): string {
  return confidence
    ? CONFIDENCE_CLASSES[confidence]
    : 'bg-overlay-subtle text-muted-foreground border-border/40'
}

const CONFIDENCE_LABEL_KEYS = {
  high: 'newbrand.scan.confidence.high',
  medium: 'newbrand.scan.confidence.medium',
  low: 'newbrand.scan.confidence.low',
  unknown: 'newbrand.scan.confidence.unknown',
} as const

function confidenceLabelKey(confidence: ScanConfidence | null): TKey {
  return CONFIDENCE_LABEL_KEYS[confidence ?? 'unknown']
}

interface ScanFieldRow {
  key: string
  label: string
  value: string
  confidence: ScanConfidence | null
}

const scanRows = computed<ScanFieldRow[]>(() => {
  const detected = scanResult.value?.detected
  if (!detected) return []
  const rows: ScanFieldRow[] = []
  const push = (key: string, label: string, field: ScanDetectedField<unknown> | undefined, format: (value: unknown) => string | null) => {
    const raw = field?.value
    if (raw == null || (Array.isArray(raw) && raw.length === 0)) return
    const text = format(raw)
    if (!text) return
    rows.push({ key, label, value: text, confidence: field?.confidence ?? null })
  }
  const joinList = (value: unknown) => (Array.isArray(value) ? value.join(', ') : null)
  push('company', t('newbrand.field.company'), detected.company_name, (v) => String(v))
  push('location', t('newbrand.field.location'), detected.location, (v) => String(v))
  push('color', t('newbrand.color'), detected.brand_colors, joinList)
  push('services', t('newbrand.scan.services'), detected.services, joinList)
  push('language', t('newbrand.scan.language'), detected.language, (v) => String(v))
  return rows
})

const industryCandidates = computed(() => scanResult.value?.detected.industry.value ?? [])

// Auto-select the best detected industry once candidates and the industries list are both available.
// QA8 (A2): the scan's confidence is now read from how far the winning
// industry leads the runner-up, so a HIGH or MEDIUM candidate is trusted and
// pre-fills the field (it used to stay empty unless the match was "high",
// which a slim lead never was). LOW candidates stay as chips for review.
watch([industryCandidates, industries], ([candidates, list]) => {
  if (!candidates.length || !list?.length) return
  if (form.value.selected_industry_id) return // respect an explicit user choice
  const confident = candidates.find(
    (c) => (c.confidence === 'high' || c.confidence === 'medium')
      && list.some((i) => i.industry_uuid === c.industry_uuid),
  )
  if (confident) {
    form.value.selected_industry_id = confident.industry_uuid
    // The auto-selection is scan data, not user data — a later scan for a
    // different website may reset it (QA5 تست۴-۳).
    scanFilledFields.add('selected_industry_id')
  }
}, { immediate: true })

async function handleScan() {
  scanError.value = ''
  const url = form.value.website_url.trim()
  if (!url) {
    scanError.value = t('newbrand.scan.urlRequired')
    return
  }
  scanResult.value = null
  acceptedScanServices.value = []
  try {
    const res = await scanMutation.mutateAsync({ website_url: url })
    // QA5 تست۴-۳: a scan for a DIFFERENT website starts from a clean slate.
    // Fields the previous scan filled (company, location, color, socials,
    // auto-selected industry) belong to that other domain and must never
    // leak into the new brand (Justlife's #000000 on the EDI brand). The
    // reset runs BEFORE the new detections are applied; user-edited fields
    // always survive (userEditedFields wins).
    const normalizedUrl = normalizeScanUrl(url)
    if (lastScannedUrl.value && normalizedUrl !== lastScannedUrl.value) {
      resetScanFilledFields()
    }
    lastScannedUrl.value = normalizedUrl
    scanResult.value = res.data
    acceptedScanServices.value = [...new Set(res.data.detected.services.value ?? [])]
    applyScanResult(res.data)
  } catch (e: any) {
    const data = e?.response?.data
    // QA4-N1: the scan endpoint answers 400 with {"detail": "<human reason>"};
    // legacy DRF bodies were a bare array or field-keyed lists — handle all
    // defensively, generic fallback last.
    const body = Array.isArray(data) ? { detail: data[0] } : data
    const detail = body?.detail
    if (body?.detail_code) {
      scanError.value = apiErrorMessage(e, t, 'newbrand.scan.failed')
      return
    }
    scanError.value = body?.website_url?.[0]
      || (Array.isArray(detail) ? detail.join(' ') : typeof detail === 'string' ? detail : '')
      || body?.non_field_errors?.[0]
      || t('newbrand.scan.failed')
  }
}

// Fields the user has typed into. Scan prefill never clobbers manual input.
const userEditedFields = new Set<string>()

// QA4-new3e: fields the (last) scan filled. A rescan may refresh its own
// detections — a previously scan-filled value is not user data — while
// user-typed values are never clobbered (markUserEdited wins forever).
const scanFilledFields = new Set<string>()

// QA5 تست۴-۳: the site of the last COMPLETED scan (normalized), so a scan
// for a different website can be detected and the previous site's data
// purged before the new detections are applied.
const lastScannedUrl = ref('')

/** Normalize a website for "same site?" comparison: protocol/www/path ignored. */
function normalizeScanUrl(raw: string): string {
  const trimmed = raw.trim().toLowerCase()
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
    return url.host.replace(/^www\./, '')
  } catch {
    return trimmed.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')
  }
}

/**
 * QA5 تست۴-۳: wipe every field the previous scan filled back to its
 * empty/default value. User-edited fields are skipped (they win), and so are
 * fields that were never scan-filled (e.g. edit-mode prefills from the API).
 */
function resetScanFilledFields() {
  const resets: Array<[string, () => void]> = [
    ['company_name', () => { form.value.company_name = '' }],
    ['location', () => { form.value.location = '' }],
    ['brand_color', () => { form.value.brand_color = '' }],
    ['selected_industry_id', () => { form.value.selected_industry_id = null }],
    ...Object.keys(socialLinks.value).map((platform): [string, () => void] => [
      `social:${platform}`,
      () => { socialLinks.value[platform] = '' },
    ]),
  ]
  for (const [key, reset] of resets) {
    if (userEditedFields.has(key) || !scanFilledFields.has(key)) continue
    reset()
    scanFilledFields.delete(key)
  }
}

function markUserEdited(key: string) {
  userEditedFields.add(key)
}

function applyScanResult(result: BrandScanResult) {
  const detected = result.detected
  // Review-then-confirm (MOM 5.2): fill only untouched fields — still-empty
  // ones and ones a previous scan filled (so a rescan updates its own
  // detections instead of discarding them). User-edited fields always win.
  // The user reviews and can edit anything before submitting. Never auto-submit.
  const shouldFill = (key: string, current: string) =>
    !userEditedFields.has(key) && (!current.trim() || scanFilledFields.has(key))
  const fill = (key: string, value: string | null | undefined, current: () => string, assign: (v: string) => void) => {
    if (!value || !shouldFill(key, current())) return
    assign(value)
    scanFilledFields.add(key)
  }
  fill('company_name', detected.company_name.value,
    () => form.value.company_name, (v) => { form.value.company_name = v })
  fill('location', detected.location.value,
    () => form.value.location, (v) => { form.value.location = v })
  fill('brand_color', detected.brand_colors.value?.[0],
    () => form.value.brand_color, (v) => { form.value.brand_color = v })
  for (const p of detected.social_profiles.value ?? []) {
    if (!(p.platform in socialLinks.value)) continue
    fill(`social:${p.platform}`, p.url,
      () => socialLinks.value[p.platform], (v) => { socialLinks.value[p.platform] = v })
  }
}

const error = ref('')
const loading = computed(() =>
  createMutation.isPending.value || updateMutation.isPending.value || startAnalysisMutation.isPending.value,
)

const steps: Array<{ n: number; labelKey: TKey; descKey: TKey }> = [
  { n: 1, labelKey: 'newbrand.s1.label', descKey: 'newbrand.s1.desc' },
  { n: 2, labelKey: 'newbrand.s2.label', descKey: 'newbrand.s2.desc' },
  { n: 3, labelKey: 'newbrand.s3.label', descKey: 'newbrand.s3.desc' },
]

async function handleSubmit() {
  error.value = ''
  try {
    const scanServices = currentScanServices.value.filter(name => acceptedScanServices.value.includes(name))
    const payload = {
      website_url: form.value.website_url,
      company_name: form.value.company_name,
      selected_industry_id: form.value.selected_industry_id,
      location: form.value.location,
      brand_color: form.value.brand_color,
      ...(scanServices.length ? { scan_services: scanServices } : {}),
    }
    if (isEdit.value) {
      await updateMutation.mutateAsync({ uuid: brandUuid.value, payload })
      // Upload new logo if selected
      if (logoFile.value) {
        try {
          const formData = new FormData()
          formData.append('file', logoFile.value)
          formData.append('asset_type', 'logo')
          await brandsApi.uploadAsset(brandUuid.value, formData)
        } catch {}
      }
      // Sync social media: update existing, create new
      const currentProfiles = existingSocialMedia.value || []
      for (const [platform, url] of Object.entries(socialLinks.value)) {
        const trimmed = url.trim()
        const existing = currentProfiles.find((p: any) => p.platform === platform)
        if (existing) {
          if (existing.profile_url !== trimmed) {
            try {
              await brandsApi.updateSocialMedia(brandUuid.value, existing.social_media_uuid, { profile_url: trimmed })
            } catch {}
          }
        } else if (trimmed) {
          try {
            await brandsApi.createSocialMedia(brandUuid.value, { platform, profile_url: trimmed })
          } catch {}
        }
      }
    } else {
      const result = await createMutation.mutateAsync(payload)
      const newBrandUuid = result.data.brand_uuid
      // Upload logo if selected
      if (logoFile.value) {
        try {
          const formData = new FormData()
          formData.append('file', logoFile.value)
          formData.append('asset_type', 'logo')
          await brandsApi.uploadAsset(newBrandUuid, formData)
          brandsApi.logoAnalysis(newBrandUuid).then(
            () => toast.success(t('brands.logoAnalyzed')),
            () => toast.warning(t('brands.logoAnalysisSkipped')),
          )
        } catch {}
      }
      // Save social media profiles after brand creation
      const socialEntries = Object.entries(socialLinks.value).filter(([, url]) => url.trim())
      for (const [platform, url] of socialEntries) {
        try {
          await brandsApi.createSocialMedia(newBrandUuid, { platform, profile_url: url.trim() })
        } catch {}
      }

      // QA fix 5: one action — create + start analysis + jump to the run
      // tracker. On start failure the brand is still saved; fall back to the
      // analysis start screen where the user can retry.
      createdBrandUuid.value = newBrandUuid
      try {
        const run = await startAnalysisMutation.mutateAsync({})
        router.push(`/brands/${newBrandUuid}/analysis/${run.data.analysis_run_uuid}`)
      } catch {
        toast.error(t('newbrand.analysisStartFailed'))
        router.push(`/brands/${newBrandUuid}/analysis`)
      }
      return
    }
    router.push('/brands')
  } catch (e: any) {
    const data = e.response?.data
    error.value = data?.website_url?.[0] || data?.company_name?.[0] || data?.non_field_errors?.[0] || 'Failed to save brand'
  }
}
</script>

<template>
  <Topbar :title="isEdit ? t('newbrand.editTitle') : t('newbrand.title')" :subtitle="isEdit ? t('newbrand.editSubtitle') : t('newbrand.subtitle')" />
  <main class="flex-1 p-4 sm:p-6 overflow-y-auto">
    <div class="max-w-3xl mx-auto space-y-8">
      <!-- Stepper -->
      <div data-loc="brands.create.stepper" class="flex items-center justify-center gap-2">
        <div v-for="(s, i) in steps" :key="s.n" class="flex items-center gap-2">
          <div class="flex items-center gap-3">
            <div
              :class="[
                'h-9 w-9 rounded-full grid place-items-center text-xs font-semibold border transition-all',
                step > s.n ? 'bg-success/15 border-success text-success' :
                step === s.n ? 'bg-[image:var(--gradient-brand)] border-transparent text-primary-foreground shadow-[var(--shadow-glow)]' :
                'border-border/60 text-muted-foreground',
              ]"
            >
              <Check v-if="step > s.n" class="h-4 w-4" />
              <template v-else>{{ s.n }}</template>
            </div>
            <div class="hidden sm:block">
              <div :class="['text-sm font-medium', step === s.n ? '' : 'text-muted-foreground']">{{ t(s.labelKey) }}</div>
              <div class="text-[11px] text-muted-foreground">{{ t(s.descKey) }}</div>
            </div>
          </div>
          <div v-if="i < steps.length - 1" class="h-px w-8 sm:w-16 bg-border/60 relative overflow-hidden shrink-0">
            <div class="absolute inset-0 bg-[image:var(--gradient-brand)] transition-all" :style="{ width: step > s.n ? '100%' : '0%' }" />
          </div>
        </div>
      </div>

      <!-- Step content -->
      <div class="surface-card p-4 sm:p-6 md:p-8 animate-[fade-up_0.4s_ease-out]">
        <!-- Step 1: Basics -->
        <div v-if="step === 1" class="space-y-6">
          <div>
            <h2 class="text-xl font-semibold tracking-tight">{{ t('newbrand.s1.h') }}</h2>
            <p class="text-sm text-muted-foreground mt-1">{{ t('newbrand.s1.sub') }}</p>
          </div>
          <label class="block">
            <span class="text-xs font-medium text-muted-foreground mb-1.5 block">{{ t('newbrand.field.url') }}</span>
            <div class="relative">
              <Globe class="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input v-model="form.website_url" data-testid="website-url-input" placeholder="https://yourbrand.com" class="w-full h-11 ps-9 pe-3 rounded-lg bg-overlay-subtle border border-border/70 text-sm placeholder:text-muted-foreground/60 outline-none focus:border-primary/60 focus:bg-overlay-light transition" />
            </div>
            <span class="text-[11px] text-muted-foreground mt-1.5 block">{{ t('newbrand.field.urlHint') }}</span>
          </label>
          <div class="flex flex-col sm:flex-row sm:items-center gap-2">
            <button
              type="button"
              :disabled="scanning || !form.website_url.trim()"
              data-loc="brands.create.scan-btn"
              data-testid="scan-button"
              class="w-full sm:w-auto h-10 px-4 rounded-lg border border-primary/40 bg-primary/10 text-primary text-xs font-medium hover:bg-primary/15 transition flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              @click="handleScan"
            >
              <ScanSearch class="h-3.5 w-3.5" />
              <span v-if="scanning" class="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-primary" />
              {{ scanning ? t('newbrand.scan.scanning') : t('newbrand.scan.btn') }}
            </button>
            <span v-if="scanResult" class="text-[11px] text-muted-foreground px-1">{{ t('newbrand.scan.reviewHint') }}</span>
          </div>
          <div v-if="scanError" data-testid="scan-error" class="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
            <AlertTriangle class="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{{ scanError }}</span>
          </div>

          <!-- Scan results: review-then-confirm (MOM 5.2) -->
          <div v-if="scanResult" data-testid="scan-result" class="rounded-xl border border-primary/30 bg-primary/[0.04] p-4 space-y-4">
            <div class="flex items-center gap-2">
              <Sparkles class="h-4 w-4 text-primary" />
              <span class="text-sm font-medium">{{ t('newbrand.scan.resultTitle') }}</span>
            </div>

            <!-- Detected fields with confidence badges -->
            <div v-if="scanRows.length" class="space-y-1.5">
              <div v-for="row in scanRows" :key="row.key" class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                <span class="text-muted-foreground text-xs">{{ row.label }}</span>
                <span class="flex items-center gap-2 min-w-0">
                  <span class="font-medium truncate text-xs">{{ row.value }}</span>
                  <span
                    :class="['inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium whitespace-nowrap', confidenceClass(row.confidence)]"
                    data-testid="scan-confidence-badge"
                  >
                    {{ t(confidenceLabelKey(row.confidence)) }}
                  </span>
                </span>
              </div>
            </div>

            <!-- Industry candidates -->
            <div v-if="industryCandidates.length">
              <div class="text-xs text-muted-foreground mb-2">{{ t('newbrand.scan.industryCandidates') }}</div>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="cand in industryCandidates"
                  :key="cand.industry_uuid"
                  type="button"
                  :class="[
                    'inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-xs transition',
                    form.selected_industry_id === cand.industry_uuid
                      ? 'border-primary bg-primary/15 text-primary font-medium'
                      : 'border-border/60 bg-overlay-subtle text-foreground hover:border-primary/40',
                  ]"
                  data-testid="industry-candidate"
                  @click="form.selected_industry_id = cand.industry_uuid; markUserEdited('selected_industry_id')"
                >
                  {{ cand.name }}
                  <span
                    :class="['px-1.5 py-0.5 rounded border text-[10px] font-medium', confidenceClass(cand.confidence)]"
                    data-testid="scan-confidence-badge"
                  >
                    {{ t(confidenceLabelKey(cand.confidence)) }}
                  </span>
                </button>
              </div>
            </div>

            <!-- Warnings -->
            <div v-if="scanResult.warnings.length" class="space-y-1.5">
              <div class="flex items-center gap-1.5 text-xs font-medium text-amber-400">
                <AlertTriangle class="h-3.5 w-3.5" />
                {{ t('newbrand.scan.warnings') }}
              </div>
              <ul class="space-y-1">
                <li v-for="(warning, i) in scanResult.warnings" :key="i" data-testid="scan-warning" class="text-[11px] text-muted-foreground leading-relaxed">
                  • {{ warning }}
                </li>
              </ul>
            </div>
          </div>
          <label class="block">
            <span class="text-xs font-medium text-muted-foreground mb-1.5 block">{{ t('newbrand.field.company') }}</span>
            <div class="relative">
              <Building2 class="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input v-model="form.company_name" data-testid="company-input" placeholder="Lumen Skincare" class="w-full h-11 ps-9 pe-3 rounded-lg bg-overlay-subtle border border-border/70 text-sm placeholder:text-muted-foreground/60 outline-none focus:border-primary/60 focus:bg-overlay-light transition" @input="markUserEdited('company_name')" />
            </div>
          </label>
          <div class="grid md:grid-cols-2 gap-4">
            <label class="block">
              <span class="text-xs font-medium text-muted-foreground mb-1.5 block">{{ t('newbrand.field.industry') }}</span>
              <select v-model="form.selected_industry_id" data-loc="brands.create.industry-dropdown" class="w-full h-11 px-3 rounded-lg bg-overlay-subtle border border-border/70 text-sm outline-none focus:border-primary/60 transition" @change="markUserEdited('selected_industry_id')">
                <option :value="null" disabled>{{ t('newbrand.field.selectIndustry') }}</option>
                <option v-for="ind in industries" :key="ind.industry_uuid" :value="ind.industry_uuid" class="bg-card">
                  {{ industryLabel(ind, lang) }}
                </option>
              </select>
            </label>
            <label class="block">
              <span class="text-xs font-medium text-muted-foreground mb-1.5 block">{{ t('newbrand.field.location') }}</span>
              <div class="relative">
                <MapPin class="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <input v-model="form.location" placeholder="Dubai, UAE" class="w-full h-11 ps-9 pe-3 rounded-lg bg-overlay-subtle border border-border/70 text-sm placeholder:text-muted-foreground/60 outline-none focus:border-primary/60 focus:bg-overlay-light transition" @input="markUserEdited('location')" />
              </div>
            </label>
          </div>

          <!-- Services management (edit mode only) -->
          <BrandServicesManager v-if="isEdit" :brand-uuid="brandUuid" />
        </div>

        <!-- Step 2: Identity -->
        <div v-if="step === 2" class="space-y-6">
          <div>
            <h2 class="text-xl font-semibold tracking-tight">{{ t('newbrand.s2.h') }}</h2>
            <p class="text-sm text-muted-foreground mt-1">{{ t('newbrand.s2.sub') }}</p>
          </div>

          <div>
            <span class="text-xs font-medium text-muted-foreground mb-2 block">{{ t('newbrand.logo') }}</span>
            <input ref="logoInput" type="file" accept="image/*" class="hidden" @change="handleLogoSelect" />
            <div
              v-if="!logoPreview"
              data-loc="brands.create.logo-upload"
              class="rounded-xl border-2 border-dashed border-border/60 p-8 text-center hover:border-primary/50 hover:bg-overlay-subtle transition cursor-pointer"
              @click="openLogoPicker"
            >
              <div class="h-12 w-12 rounded-xl bg-overlay-light grid place-items-center mx-auto mb-3">
                <Upload class="h-5 w-5 text-muted-foreground" />
              </div>
              <div class="text-sm font-medium">{{ t('newbrand.dropLogo') }}</div>
              <div class="text-xs text-muted-foreground mt-1">{{ t('newbrand.logoHint') }}</div>
            </div>
            <div v-else class="relative rounded-xl border border-border/60 p-4 flex items-center gap-4">
              <img :src="logoPreview" alt="Logo preview" class="h-16 w-16 rounded-lg object-cover" />
              <div class="flex-1 min-w-0">
                <div class="text-sm font-medium truncate">{{ logoFile?.name }}</div>
                <div class="text-xs text-muted-foreground">{{ logoFile ? `${(logoFile.size / 1024).toFixed(0)} KB` : '' }}</div>
              </div>
              <button class="h-8 w-8 grid place-items-center rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition" @click="clearLogo">
                <X class="h-4 w-4" />
              </button>
            </div>
          </div>

          <div>
            <span class="text-xs font-medium text-muted-foreground mb-2 block">{{ t('newbrand.color') }}</span>
            <div class="flex flex-wrap items-center gap-3">
              <div class="h-12 w-12 rounded-lg bg-[image:var(--gradient-brand)] border border-border/60 shadow-inner shrink-0" />
              <div class="flex-1 min-w-[140px]">
                <div class="relative">
                  <Palette class="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <input v-model="form.brand_color" placeholder="#A855F7" class="w-full h-11 ps-9 pe-3 rounded-lg bg-overlay-subtle border border-border/70 text-sm placeholder:text-muted-foreground/60 outline-none focus:border-primary/60 transition" @input="markUserEdited('brand_color')" />
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button v-for="c in ['#EC4899','#A855F7','#3B82F6','#10B981','#F59E0B','#EF4444']" :key="c" data-loc="brands.create.color-option" class="h-7 w-7 rounded-md border border-border/60 hover:scale-110 transition" :style="{ background: c }" @click="form.brand_color = c; markUserEdited('brand_color')" />
              </div>
            </div>
          </div>

          <div>
            <span class="text-xs font-medium text-muted-foreground mb-2 block">{{ t('newbrand.social') }}</span>
            <div class="grid md:grid-cols-2 gap-3">
              <div v-for="(platform, key) in socialPlatforms" :key="key" class="flex items-center gap-2 px-3 h-10 rounded-lg bg-overlay-subtle border border-border/70">
                <component :is="platform" class="h-3.5 w-3.5 text-muted-foreground" />
                <input v-model="socialLinks[key]" :placeholder="`${key.charAt(0).toUpperCase() + key.slice(1)} URL`" class="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60" @input="markUserEdited(`social:${key}`)" />
              </div>
            </div>
          </div>
        </div>

        <!-- Step 3: Review -->
        <div v-if="step === 3" class="space-y-6">
          <div>
            <h2 class="text-xl font-semibold tracking-tight">{{ t('newbrand.s3.h') }}</h2>
            <p class="text-sm text-muted-foreground mt-1">{{ t('newbrand.s3.sub') }}</p>
          </div>
          <div class="rounded-xl border border-border/60 divide-y divide-border/60">
            <div class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span class="text-muted-foreground shrink-0">{{ t('newbrand.row.company') }}</span>
              <span class="font-medium truncate text-end">{{ form.company_name || '—' }}</span>
            </div>
            <div class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span class="text-muted-foreground shrink-0">{{ t('newbrand.row.website') }}</span>
              <span class="font-medium truncate text-end">{{ form.website_url || '—' }}</span>
            </div>
            <div class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span class="text-muted-foreground shrink-0">{{ t('newbrand.row.industry') }}</span>
              <span class="font-medium truncate text-end">
                {{ industryLabel(industries?.find((i: any) => i.industry_uuid === form.selected_industry_id), lang) || '—' }}
              </span>
            </div>
            <div class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span class="text-muted-foreground shrink-0">{{ t('newbrand.row.location') }}</span>
              <span class="font-medium truncate text-end">{{ form.location || '—' }}</span>
            </div>
            <div class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span class="text-muted-foreground shrink-0">{{ t('newbrand.row.color') }}</span>
              <span class="font-medium truncate text-end">{{ form.brand_color || '—' }}</span>
            </div>
            <!-- QA8 (T41; A8/A48): the review step used to hide the social
                 profiles the scan found, so the user confirmed rows they
                 could not see. -->
            <div
              v-for="(url, platform) in socialLinks"
              :key="platform"
              class="flex items-center justify-between gap-3 px-4 py-3 text-sm"
              :data-testid="`review-social-${platform}`"
            >
              <span class="text-muted-foreground shrink-0">{{ t('newbrand.social') }} — {{ platform }}</span>
              <span class="font-medium truncate text-end">{{ url || '—' }}</span>
            </div>
          </div>

          <fieldset v-if="currentScanServices.length" class="rounded-xl border border-border/60 px-4 py-3 space-y-2" data-testid="review-scan-services">
            <legend class="px-1 text-sm font-medium">{{ t('newbrand.scan.servicesToSave') }}</legend>
            <label v-for="name in currentScanServices" :key="name" class="flex items-start gap-2 text-sm">
              <input v-model="acceptedScanServices" type="checkbox" :value="name" class="mt-1 accent-primary" />
              <span dir="auto">{{ name }}</span>
            </label>
          </fieldset>

          <div v-if="error" class="text-sm text-destructive">{{ error }}</div>

          <!-- Analysis launch hint only applies to brand creation -->
          <div v-if="!isEdit" class="rounded-xl border border-primary/30 bg-primary/[0.04] p-4 flex items-start gap-3">
            <Sparkles class="h-4 w-4 text-primary mt-0.5" />
            <div class="text-xs text-muted-foreground">
              <span class="text-foreground font-medium">{{ t('newbrand.next') }}</span> {{ t('newbrand.nextDesc') }}
            </div>
          </div>
        </div>
      </div>

      <!-- Navigation -->
      <div class="flex items-center justify-between">
        <button
          @click="step = Math.max(1, step - 1)"
          :disabled="step === 1"
          data-loc="brands.create.back-btn"
          class="h-10 px-4 rounded-lg border border-border/60 text-xs font-medium hover:bg-overlay-subtle transition flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ArrowLeft class="h-3.5 w-3.5" /> {{ t('newbrand.previous') }}
        </button>
        <button
          v-if="step < 3"
          @click="step++"
          data-loc="brands.create.continue-btn"
          class="h-10 px-5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5"
        >
          {{ t('newbrand.continue') }} <ArrowRight class="h-3.5 w-3.5" />
        </button>
        <button
          v-else
          @click="handleSubmit"
          :disabled="loading"
          data-loc="brands.create.start-btn"
          class="h-10 px-5 rounded-lg bg-[image:var(--gradient-brand)] text-primary-foreground text-xs font-medium shadow-[var(--shadow-glow)] flex items-center gap-1.5 disabled:opacity-60"
        >
          <Check class="h-3.5 w-3.5" /> {{ loading ? '...' : isEdit ? t('newbrand.save') : t('newbrand.start') }}
        </button>
      </div>
    </div>
  </main>
</template>
