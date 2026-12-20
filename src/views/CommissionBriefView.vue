<script setup>
import CommissionBriefForm from '../features/commission-builder/CommissionBriefForm.vue'
import { loadPricing } from '../features/commission-builder/pricing.js'
import { saveBrief } from '../features/commission-builder/store.js'
import { tr } from '../i18n.js'

const pricing = loadPricing()

function submitBrief(brief, onComplete) {
  try {
    saveBrief(brief)
    onComplete?.(true)
  } catch {
    onComplete?.(false)
  }
}
</script>

<template>
  <div>
    <div class="commission-links container">
      <RouterLink to="/commission-inbox">{{ tr('画室工作台 · 委托收件箱', 'Artist workspace · Commission inbox', 'アトリエ · 依頼受信箱') }} →</RouterLink>
    </div>
    <CommissionBriefForm :pricing="pricing" @submit="submitBrief" />
  </div>
</template>

<style scoped>
.commission-links { display: flex; justify-content: flex-end; padding-top: 1rem; }
.commission-links a { color: var(--c-primary-deep); font-size: .88rem; font-weight: 800; }
</style>
