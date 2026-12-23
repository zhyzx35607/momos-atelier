<script setup>
import { reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import CommissionInbox from '../features/commission-builder/CommissionInbox.vue'
import { loadPricing, savePricing } from '../features/commission-builder/pricing.js'
import { briefs, saveBrief, updateBriefDeliveryDate, updateBriefStatus } from '../features/commission-builder/store.js'
import { saveMilestones, saveProjectStages, sendQuote } from '../features/client-portal/store.js'
import { saveSharedClientPortal, sharedClientPortalsEnabled } from '../features/client-portal/api.js'
import { tr } from '../i18n.js'

const pricing = reactive(loadPricing())
const saved = ref(false)
const stageSaveStates = reactive({})

function addExampleCommission() {
  if (briefs.some(brief => brief.example === 'sakura-traveler')) return
  saveBrief({
    clientName: '小满（示例客户）',
    email: '',
    idea: '原创委托示例：画一位在樱花雨中读书的旅人，采用淡粉与雾紫配色，氛围安静而梦幻。',
    artworkType: 'character',
    size: 'medium',
    usage: 'personal',
    deadline: 'standard',
    references: [],
    estimate: { total: 0, currency: 'CNY' },
    example: 'sakura-traveler',
  })
}

function sendQuoteToClient({ brief, quote }) {
  sendQuote(brief, quote)
}

function saveBriefMilestones({ briefId, milestones }) {
  saveMilestones(briefId, milestones)
}

async function saveBriefProjectStages({ briefId, stages, currentStage = '', progressDescription = '', nextStep = '' }) {
  const brief = briefs.find((item) => item.id === briefId)
  stageSaveStates[briefId] = { saving: true, status: '', message: '' }
  try {
    const portal = saveProjectStages(briefId, stages, brief, { currentStage, progressDescription, nextStep })
    if (!portal) throw new Error('阶段未能保存在此浏览器。')
    if (!sharedClientPortalsEnabled) {
      stageSaveStates[briefId] = {
        saving: false,
        status: 'error',
        message: '阶段仅保存在此浏览器。配置共享委托 API 后，客户才能在其他设备查看。',
      }
      return
    }
    await saveSharedClientPortal({
      briefId: portal.briefId,
      brief: portal.brief,
      projectStages: portal.projectStages,
      currentStage: portal.currentStage,
      progressDescription: portal.progressDescription,
      nextStep: portal.nextStep,
    })
    stageSaveStates[briefId] = {
      saving: false,
      status: 'success',
      message: '阶段已同步到共享委托，客户打开链接即可查看最新进度。',
    }
  } catch (error) {
    stageSaveStates[briefId] = {
      saving: false,
      status: 'error',
      message: `阶段已保存在此浏览器，但未同步到共享委托。${error.message || '请检查共享服务后重试。'}`,
    }
  }
}

function saveSettings() {
  Object.assign(pricing, savePricing(pricing))
  saved.value = true
  setTimeout(() => { saved.value = false }, 2400)
}
</script>

<template>
  <section class="owner-page container">
    <header class="owner-intro">
      <div>
        <span class="owner-kicker">{{ tr('画室管理', 'ARTIST WORKSPACE', 'アトリエ管理') }}</span>
        <h1>{{ tr('委托工作台', 'Commission workspace', '依頼ワークスペース') }}</h1>
        <p>{{ tr('调整公开估价，再整理收到的需求。', 'Set the public estimate, then review incoming briefs.', '公開する概算を設定し、届いた依頼を確認します。') }}</p>
      </div>
      <div class="owner-actions">
        <RouterLink class="btn-pill" to="/commission-calendar">{{ tr('交付日历', 'Delivery calendar', '納期カレンダー') }} →</RouterLink>
        <RouterLink class="btn-pill" to="/commission">{{ tr('查看客户表单', 'View client form', '依頼フォームを見る') }} →</RouterLink>
      </div>
    </header>

    <button class="example-commission" type="button" data-testid="add-quote-example" @click="addExampleCommission">
      <span aria-hidden="true">✿</span>
      {{ tr('添加“樱花旅人”原创示例委托', 'Add the original “Cherry-blossom traveler” example', '「桜の旅人」のサンプル依頼を追加') }}
    </button>

    <section class="pricing-card clay-card" aria-labelledby="pricing-title">
      <div class="pricing-heading">
        <div>
          <span class="pricing-kicker">{{ tr('艺术家可编辑', 'ARTIST-EDITABLE', 'アーティストが編集できます') }}</span>
          <h2 id="pricing-title">{{ tr('估价选项', 'Estimate pricing', '概算価格') }}</h2>
          <p>{{ tr('这些价格会即时反映在客户表单中，只作为沟通参考。', 'These prices update the client form and remain indicative until you send a quote.', 'これらの価格は依頼フォームに反映されます。正式見積もりの前の目安です。') }}</p>
        </div>
        <button class="btn-pill" data-testid="pricing-save" type="button" @click="saveSettings">{{ saved ? tr('已保存', 'Saved', '保存しました') : tr('保存价格', 'Save pricing', '価格を保存') }}</button>
      </div>

      <div class="pricing-options">
        <fieldset v-for="(option, index) in pricing.artworkTypes" :key="option.id">
          <legend>{{ tr('画作类型', 'Artwork type', '作品タイプ') }} {{ index + 1 }}</legend>
          <label>{{ tr('选项名称', 'Option name', '項目名') }}<input v-model="option.label" :data-testid="`pricing-label-${option.id}`" maxlength="80" /></label>
          <label>{{ tr('基础价格', 'Base price', '基本価格') }} ({{ pricing.currency }})<input v-model.number="option.basePrice" :data-testid="`pricing-artwork-${option.id}`" type="number" min="0" step="10" /></label>
        </fieldset>
      </div>

      <div class="pricing-options modifiers">
        <fieldset v-for="group in ['sizes', 'usages', 'deadlines']" :key="group">
          <legend>{{ ({ sizes: tr('尺寸倍率', 'Size multipliers', 'サイズ倍率'), usages: tr('用途倍率', 'Usage multipliers', '用途倍率'), deadlines: tr('排期倍率', 'Deadline multipliers', '納期倍率') })[group] }}</legend>
          <label v-for="option in pricing[group]" :key="option.id">
            {{ tr('选项名称', 'Option name', '項目名') }}
            <input v-model="option.label" :data-testid="`pricing-label-${option.id}`" maxlength="80" />
            <span class="multiplier-field"><input v-model.number="option.multiplier" :data-testid="`pricing-${group}-${option.id}`" type="number" min="0" step="0.05" /> ×</span>
          </label>
        </fieldset>
      </div>
      <p v-if="saved" class="saved-message" role="status">{{ tr('价格已保存在此浏览器。', 'Pricing is saved in this browser.', '価格をこのブラウザーに保存しました。') }}</p>
    </section>

    <CommissionInbox
      :briefs="briefs"
      :pricing="pricing"
      :stage-save-states="stageSaveStates"
      @status-change="updateBriefStatus($event.id, $event.status)"
      @save-delivery-date="updateBriefDeliveryDate($event.briefId, $event.deliveryDate)"
      @send-quote="sendQuoteToClient"
      @save-milestones="saveBriefMilestones"
      @save-project-stages="saveBriefProjectStages"
    />
  </section>
</template>

<style scoped>
.owner-page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2rem; padding: clamp(2rem, 5vw, 4rem) 0 5rem; }
.owner-intro, .pricing-heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; }
.owner-actions { display: flex; flex-wrap: wrap; gap: .6rem; }
.owner-kicker, .pricing-kicker { color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; letter-spacing: .14em; }
.owner-intro h1 { margin: .35rem 0; font-size: clamp(2rem, 5vw, 3rem); }
.owner-intro p, .pricing-heading p { color: var(--c-muted); }
.owner-actions .btn-pill { flex: 0 0 auto; }
.example-commission { justify-self: start; display: inline-flex; align-items: center; gap: .55rem; padding: .7rem 1rem; border: 1px dashed var(--c-primary); border-radius: 999px; background: var(--c-card); color: var(--c-primary-deep); font: inherit; font-size: .88rem; font-weight: 800; cursor: pointer; }
.pricing-card { padding: clamp(1rem, 3vw, 1.6rem); }
.pricing-heading { margin-bottom: 1.25rem; }
.pricing-heading h2 { font-size: 1.5rem; }
.pricing-heading p { margin-top: .25rem; }
.pricing-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem; }
.pricing-options fieldset { display: grid; align-content: start; gap: .65rem; min-width: 0; padding: .85rem; border: 1px solid var(--c-line); border-radius: 15px; }
.pricing-options legend { padding: 0 .25rem; font-weight: 900; font-size: .88rem; }
.pricing-options label { display: grid; gap: .3rem; color: var(--c-muted); font-size: .8rem; font-weight: 800; }
.pricing-options input { min-width: 0; width: 100%; padding: .55rem .65rem; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-bg); color: var(--c-text); font: inherit; font-weight: 700; }
.pricing-options.modifiers { margin-top: .75rem; }
.multiplier-field { display: flex; align-items: center; gap: .5rem; color: var(--c-text); }
.saved-message { margin-top: .8rem; color: var(--c-primary-deep); font-size: .85rem; font-weight: 800; }
@media (max-width: 720px) { .owner-intro, .pricing-heading { align-items: start; flex-direction: column; } .pricing-options { grid-template-columns: minmax(0, 1fr); } }
</style>
