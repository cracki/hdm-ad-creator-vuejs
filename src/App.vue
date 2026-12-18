<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import ToastNotification from '@/shared/components/ToastNotification.vue'
import ErrorBoundary from '@/shared/components/ErrorBoundary.vue'
import ProductTourOverlay from '@/shared/components/ProductTourOverlay.vue'
import { useConfetti } from '@/shared/composables/useConfetti'

const ConfettiCelebration = defineAsyncComponent(() => import('@/shared/components/ConfettiCelebration.vue'))
const { active: showConfetti } = useConfetti()
</script>

<template>
  <ErrorBoundary>
    <router-view />
  </ErrorBoundary>
  <ToastNotification />
  <ConfettiCelebration v-if="showConfetti" />
  <ProductTourOverlay />
</template>
