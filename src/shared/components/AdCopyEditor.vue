<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { Pencil, Check, RotateCcw } from 'lucide-vue-next'
import type { AdData } from './AdPreview.vue'
import { useI18n } from '@/shared/utils/i18n'
import type { TKey } from '@/shared/utils/translations'
import {
  platformLength,
  resolveConstraints,
  type CopyField,
  type PlatformConstraints,
} from '@/shared/utils/adConstraints'

/**
 * Inline ad-copy editor with the platform's real character limits (QA8, A31).
 *
 * The limits come from the API (`constraints`, the table the backend approval
 * gate applies), the call-to-action options from the campaign language's CTA
 * catalog (`allowedCtas`), and every label is translated — the editor used to
 * show hard-coded English labels, an English CTA list with "Start Free Trial",
 * and its own (different) limit table.
 */
const props = defineProps<{
  ad: AdData
  platform?: string
  /** Start in edit mode (e.g. when opened from an external Edit action). */
  startEditing?: boolean
  /** Field limits as sent by the API; the local mirror is used when absent. */
  constraints?: PlatformConstraints | null
  /** Allowed calls to action for this funnel stage and campaign language. */
  allowedCtas?: string[] | null
}>()

const emit = defineEmits<{
  update: [ad: AdData]
}>()

const { t } = useI18n()

const isEditing = ref(props.startEditing ?? false)
const localAd = ref<AdData>({ ...props.ad })

watch(() => props.ad, (newAd) => {
  localAd.value = { ...newAd }
}, { deep: true })

const limits = computed<PlatformConstraints>(() => resolveConstraints(props.platform, props.constraints))

// Only fields the platform shows get a counter (Google has no primary text).
const fields = computed<CopyField[]>(() =>
  (['headline', 'primary_text', 'description'] as CopyField[]).filter((field) => limits.value[field]),
)

const LABEL_KEYS: Record<CopyField, TKey> = {
  headline: 'adcopy.headline',
  primary_text: 'adcopy.primaryText',
  description: 'adcopy.description',
}

function maxOf(field: CopyField): number {
  return limits.value[field]?.max ?? 0
}

function lengthOf(field: CopyField): number {
  return platformLength(localAd.value[field])
}

function overBy(field: CopyField): number {
  return Math.max(0, lengthOf(field) - maxOf(field))
}

function charPercent(field: CopyField): number {
  const max = maxOf(field)
  if (!max) return 0
  // An over-limit field fills the bar; the number states the overrun.
  return Math.min(100, (lengthOf(field) / max) * 100)
}

function charColor(field: CopyField): string {
  if (overBy(field) > 0) return 'text-destructive'
  return charPercent(field) > 80 ? 'text-warning' : 'text-muted-foreground'
}

// The campaign's CTA catalog for this stage; an existing value that is not in
// it (an older ad, or one the user wrote) stays selectable instead of vanishing.
const catalogCtas = computed<string[]>(() =>
  (props.allowedCtas ?? []).filter((item) => typeof item === 'string' && item.trim()),
)
// A select needs a list to choose from: without a catalog the CTA is typed.
const useCtaSelect = computed(() => catalogCtas.value.length > 0)
const ctaOptions = computed<string[]>(() => {
  const list = [...catalogCtas.value]
  const current = (localAd.value.cta ?? '').trim()
  if (current && !list.includes(current)) list.unshift(current)
  return list
})

watch([isEditing, catalogCtas], ([editing, options]) => {
  if (editing && !localAd.value.cta?.trim() && options[0]) localAd.value.cta = options[0]
}, { immediate: true })

function toggleEdit() {
  if (isEditing.value) {
    emit('update', { ...localAd.value })
  }
  isEditing.value = !isEditing.value
}

function reset() {
  localAd.value = { ...props.ad }
  emit('update', { ...localAd.value })
}
</script>

<template>
  <div class="surface-card p-4 space-y-3">
    <div class="flex items-center justify-between">
      <div class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('adcopy.title') }}</div>
      <div class="flex items-center gap-1">
        <button
          data-loc="ad-copy-editor.reset-btn"
          class="h-7 w-7 grid place-items-center rounded-md hover:bg-overlay-medium text-muted-foreground transition"
          :title="t('adcopy.reset')"
          @click="reset"
        >
          <RotateCcw class="h-3.5 w-3.5" />
        </button>
        <button
          data-loc="ad-copy-editor.toggle-edit-btn"
          :class="[
            'h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1 transition',
            isEditing ? 'bg-success/15 text-success' : 'hover:bg-overlay-medium text-muted-foreground',
          ]"
          @click="toggleEdit"
        >
          <Check v-if="isEditing" class="h-3 w-3" />
          <Pencil v-else class="h-3 w-3" />
          {{ isEditing ? t('adcopy.save') : t('adcopy.edit') }}
        </button>
      </div>
    </div>

    <div v-for="field in fields" :key="field">
      <div class="flex items-center justify-between mb-1">
        <span class="text-[11px] text-muted-foreground font-medium">{{ t(LABEL_KEYS[field]) }}</span>
        <span
          :class="['text-[11px]', charColor(field)]"
          :data-testid="`ad-copy-counter-${field}`"
          :title="t('adcopy.limit', { max: maxOf(field) })"
        >
          {{ lengthOf(field) }}/{{ maxOf(field) }}
        </span>
      </div>
      <div class="h-1 rounded-full bg-overlay-subtle overflow-hidden mb-1.5">
        <div
          :class="['h-full rounded-full transition-all', overBy(field) > 0 ? 'bg-destructive' : 'bg-primary']"
          :style="{ width: `${charPercent(field)}%` }"
        />
      </div>
      <textarea
        v-if="isEditing && field === 'primary_text'"
        v-model="localAd[field]"
        :data-loc="`ad-copy-editor.${field}-input`"
        :maxlength="maxOf(field)"
        rows="3"
        class="w-full px-3 py-2 rounded-lg bg-overlay-subtle border border-border/70 text-sm outline-none focus:border-primary/60 transition resize-none"
      />
      <input
        v-else-if="isEditing"
        v-model="localAd[field]"
        :data-loc="`ad-copy-editor.${field}-input`"
        :maxlength="maxOf(field)"
        class="w-full h-9 px-3 rounded-lg bg-overlay-subtle border border-border/70 text-sm outline-none focus:border-primary/60 transition"
      />
      <div
        v-else
        :class="['text-sm leading-relaxed', field === 'headline' ? 'font-semibold' : 'text-muted-foreground', field === 'description' ? 'text-xs' : '']"
      >{{ localAd[field] }}</div>
      <p
        v-if="overBy(field) > 0"
        :data-testid="`ad-copy-over-${field}`"
        class="text-[11px] text-destructive mt-1"
      >
        {{ t('adcopy.overLimit', { over: overBy(field) }) }}
      </p>
    </div>

    <div class="flex items-center justify-between">
      <span class="text-[11px] text-muted-foreground font-medium">{{ t('adcopy.cta') }}</span>
      <span v-if="!isEditing" class="text-xs px-2.5 py-1 rounded-md bg-primary/10 text-primary font-medium">{{ localAd.cta }}</span>
    </div>
    <select
      v-if="isEditing && useCtaSelect"
      v-model="localAd.cta"
      data-loc="ad-copy-editor.cta-select"
      class="w-full h-9 px-3 rounded-lg bg-overlay-subtle border border-border/70 text-sm outline-none focus:border-primary/60 transition"
    >
      <option v-for="option in ctaOptions" :key="option" :value="option">{{ option }}</option>
    </select>
    <input
      v-else-if="isEditing"
      v-model="localAd.cta"
      data-loc="ad-copy-editor.cta-input"
      :placeholder="t('adcopy.ctaCustom')"
      maxlength="60"
      class="w-full h-9 px-3 rounded-lg bg-overlay-subtle border border-border/70 text-sm outline-none focus:border-primary/60 transition"
    />
  </div>
</template>
