<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import { createZip, getDelivery } from './store.js'
import { getClientShortlist, saveShortlistDraft, submitShortlist } from '../client-shortlists/store.js'
import RevisionPinBoard from '../image-pin-feedback-ui/RevisionPinBoard.vue'
import { getDeliveryFeedback, submitDeliveryFeedback } from '../client-delivery-gallery/store.js'
import { fetchSharedDelivery, submitSharedDeliveryFeedback } from '../client-delivery-gallery/api.js'
import { tr } from '../../i18n.js'

const route = useRoute()
const delivery = ref(null)
const notice = ref('')
const deliveryError = ref('')
const deliveryLoading = ref(false)
const feedbackSubmitting = ref(false)
const feedbackError = ref('')
const failedFeedbackDecision = ref('')
const shortlist = ref(null)
const selectedArtworkIds = ref([])
const shortlistNote = ref('')
const deliveryFeedback = ref(null)
const deliveryFeedbackText = ref('')
const previewFile = ref(null)
const imagePreviewDialog = ref(null)
const deliveryFeedbackSubmissions = computed(() => {
  const record = deliveryFeedback.value
  if (!record) return []
  if (record.submissions?.length) return record.submissions
  return [{
    decision: record.status,
    feedback: record.feedback,
    submittedAt: record.submittedAt,
  }]
})
const onlySelected = ref(false)
const isPreview = computed(() => route.query.preview === '1')
const project = computed(() => briefs.find((brief) => brief.id === route.params.id) ?? null)
const visibleDelivery = computed(() => delivery.value && (delivery.value.published || isPreview.value) ? delivery.value : null)
const isReadOnly = computed(() => visibleDelivery.value?.readOnly === true)
const clientName = computed(() => visibleDelivery.value?.clientName || project.value?.clientName || '')
const shortlistEnabled = computed(() => Boolean(visibleDelivery.value && !isPreview.value && !isReadOnly.value))
const finalDeliverables = computed(() => visibleDelivery.value?.deliverables.filter((file) => file.isFinal) || [])
const displayedDeliverables = computed(() => {
  const files = visibleDelivery.value?.deliverables.filter((file) => (
    isReadOnly.value || !onlySelected.value || selectedArtworkIds.value.includes(file.id)
  )) || []
  return isReadOnly.value ? files : files.sort((a, b) => Number(b.isFinal) - Number(a.isFinal))
})

let deliveryLoadId = 0
async function loadDelivery() {
  const loadId = ++deliveryLoadId
  closeImagePreview()
  onlySelected.value = false
  notice.value = ''
  feedbackError.value = ''
  failedFeedbackDecision.value = ''
  feedbackSubmitting.value = false
  const projectId = String(route.params.id ?? '')
  const token = String(route.query.token ?? '')
  deliveryError.value = ''
  deliveryLoading.value = Boolean(token)
  if (token) {
    delivery.value = null
    deliveryFeedback.value = null
    try {
      const shared = await fetchSharedDelivery(token)
      if (loadId !== deliveryLoadId) return
      delivery.value = shared?.gallery ? { ...shared.gallery, published: true } : null
      deliveryFeedback.value = ['approved', 'changes-requested'].includes(shared?.status)
        ? {
            status: shared.status,
            feedback: String(shared.feedback || ''),
            submittedAt: String(shared.submittedAt || ''),
            submissions: Array.isArray(shared.submissions) ? shared.submissions : [],
          }
        : null
    } catch (error) {
      if (loadId !== deliveryLoadId) return
      delivery.value = null
      deliveryFeedback.value = null
      deliveryError.value = error.message
    } finally {
      if (loadId === deliveryLoadId) deliveryLoading.value = false
    }
  } else {
    delivery.value = getDelivery(projectId)
    deliveryFeedback.value = getDeliveryFeedback(projectId)
    deliveryLoading.value = false
  }
  deliveryFeedbackText.value = deliveryFeedback.value?.feedback || ''
  if (delivery.value?.published && !isPreview.value && !delivery.value.readOnly) {
    shortlist.value = getClientShortlist(projectId, projectId)
    const currentArtworkIds = new Set(delivery.value.deliverables.map((file) => file.id))
    selectedArtworkIds.value = shortlist.value?.draft?.items
      ?.map((item) => item.artworkId)
      .filter((id) => currentArtworkIds.has(id)) || []
    shortlistNote.value = shortlist.value?.draft?.note || ''
  } else {
    shortlist.value = null
    selectedArtworkIds.value = []
    shortlistNote.value = ''
  }
}

async function sendDeliveryFeedback(decision) {
  if (isReadOnly.value || feedbackSubmitting.value) return
  const projectId = String(route.params.id ?? '')
  if (decision === 'changes-requested' && !deliveryFeedbackText.value.trim()) {
    notice.value = tr('请填写修改意见后再提交。', 'Add a note before requesting changes.', '修正依頼を送信する前に内容を記入してください。')
    return
  }
  const token = String(route.query.token ?? '')
  if (token) {
    const loadId = deliveryLoadId
    feedbackSubmitting.value = true
    notice.value = ''
    try {
      const shared = await submitSharedDeliveryFeedback(token, decision, deliveryFeedbackText.value)
      if (loadId !== deliveryLoadId) return
      deliveryFeedback.value = {
        status: shared.status,
        feedback: String(shared.feedback || ''),
        submittedAt: String(shared.submittedAt || ''),
        submissions: Array.isArray(shared.submissions) ? shared.submissions : [],
      }
      feedbackError.value = ''
      failedFeedbackDecision.value = ''
      notice.value = decision === 'approved'
        ? tr('已确认成品，感谢你的委托。', 'Delivery approved. Thank you for your commission.', '納品を確認しました。ご依頼ありがとうございます。')
        : tr('修改意见已发送给艺术家。', 'Your change request has been sent to the artist.', '修正依頼をアーティストに送信しました。')
    } catch (error) {
      if (loadId !== deliveryLoadId) return
      failedFeedbackDecision.value = decision
      const reason = error instanceof TypeError
        ? tr('网络连接失败，请检查网络后重试。', 'Network connection failed. Check your connection and try again.', 'ネットワーク接続に失敗しました。接続を確認して、もう一度お試しください。')
        : error.message
      feedbackError.value = tr(`反馈未能提交：${reason}`, `Feedback could not be submitted: ${reason}`, `フィードバックを送信できませんでした：${reason}`)
    } finally {
      if (loadId === deliveryLoadId) feedbackSubmitting.value = false
    }
    return
  }
  const result = submitDeliveryFeedback({
    projectId,
    decision,
    feedback: deliveryFeedbackText.value,
  })
  if (!result) {
    notice.value = tr('请填写修改意见后再提交。', 'Add a note before requesting changes.', '修正依頼を送信する前に内容を記入してください。')
    return
  }
  deliveryFeedback.value = result
  notice.value = decision === 'approved'
    ? tr('已确认成品，感谢你的委托。', 'Delivery approved. Thank you for your commission.', '納品を確認しました。ご依頼ありがとうございます。')
    : tr('修改意见已发送给艺术家。', 'Your change request has been sent to the artist.', '修正依頼をアーティストに送信しました。')
}

watch(() => [route.params.id, route.query.preview, route.query.token], loadDelivery, { immediate: true })
async function locateArtwork(hash) {
  if (!hash) return
  await nextTick()
  document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

watch(() => route.hash, locateArtwork)
onMounted(() => locateArtwork(route.hash))

function toggleArtwork(file, event) {
  const selected = event.target.checked
  selectedArtworkIds.value = selected
    ? [...new Set([...selectedArtworkIds.value, file.id])]
    : selectedArtworkIds.value.filter((id) => id !== file.id)
}

function shortlistedItems() {
  const selected = new Set(selectedArtworkIds.value)
  return (visibleDelivery.value?.deliverables || [])
    .filter((file) => selected.has(file.id))
    .map((file) => ({
      artworkId: file.id,
      name: file.title || file.name,
      versionId: file.versionId || file.id,
      versionLabel: file.versionLabel || file.versionId || file.id,
    }))
}

function saveShortlist() {
  if (!shortlistEnabled.value) return
  const projectId = String(route.params.id)
  saveShortlistDraft({
    projectId,
    galleryId: projectId,
    clientName: project.value?.clientName || '',
    items: shortlistedItems(),
    note: shortlistNote.value,
  })
  shortlist.value = getClientShortlist(projectId, projectId)
  notice.value = tr('选片草稿已保存，可随时重新打开继续选择。', 'Your shortlist draft is saved and ready to reopen.', '選択リストの下書きを保存しました。いつでも再開できます。')
}

function sendShortlist() {
  if (!shortlistEnabled.value) return
  const items = shortlistedItems()
  if (!items.length) {
    notice.value = tr('请至少选择一件作品，再提交选片单。', 'Select at least one artwork before submitting.', '作品を1点以上選んでから送信してください。')
    return
  }
  const projectId = String(route.params.id)
  const input = {
    projectId,
    galleryId: projectId,
    clientName: project.value?.clientName || '',
    items,
    note: shortlistNote.value,
  }
  saveShortlistDraft(input)
  const submission = submitShortlist(input)
  if (!submission) {
    notice.value = tr('选片单暂时无法提交，请稍后重试。', 'The shortlist could not be submitted. Please try again.', '選択リストを送信できませんでした。もう一度お試しください。')
    return
  }
  shortlist.value = getClientShortlist(projectId, projectId)
  notice.value = tr('选片单已提交，艺术家可以查看你确认的作品。', 'Your shortlist is submitted for the artist to review.', '選択リストを送信しました。アーティストが確認できます。')
}

function formatBytes(value) {
  const size = Number(value) || 0
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function formatFeedbackDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? String(value || '')
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

async function openImagePreview(file) {
  previewFile.value = file
  await nextTick()
  imagePreviewDialog.value?.showModal()
}

function closeImagePreview() {
  imagePreviewDialog.value?.close()
  previewFile.value = null
}

async function downloadOriginal(file) {
  if (!file.dataUrl) return
  try {
    const blob = await fetch(file.dataUrl).then((response) => response.blob())
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    notice.value = tr('这个原文件无法下载。', 'This original file could not be downloaded.', 'この原本ファイルをダウンロードできませんでした。')
  }
}

function downloadAll() {
  if (!visibleDelivery.value?.deliverables.length) return
  const zip = createZip(visibleDelivery.value.deliverables)
  const url = URL.createObjectURL(zip)
  const link = document.createElement('a')
  link.href = url
  link.download = 'artwork-delivery.zip'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <section v-if="visibleDelivery" class="delivery-gallery container" data-testid="delivery-gallery">
    <header class="gallery-welcome">
      <span class="delivery-kicker">{{ isPreview ? tr('客户画廊预览', 'CLIENT GALLERY PREVIEW', 'クライアント画廊プレビュー') : tr('作品交付', 'ARTWORK DELIVERY', '作品納品') }}</span>
      <h1 data-testid="delivery-gallery-title">{{ visibleDelivery.title }}</h1>
      <p v-if="clientName" class="gallery-client" data-testid="delivery-client-name">{{ tr('为', 'Prepared for', '宛') }} {{ clientName }}</p>
      <p v-if="visibleDelivery.deliveryDate" class="gallery-delivery-date" data-testid="delivery-date">
        {{ tr('交付日期：', 'Delivered on ', '納品日：') }}<time :datetime="visibleDelivery.deliveryDate">{{ visibleDelivery.deliveryDate }}</time>
      </p>
      <p v-if="visibleDelivery.quoteInfo" class="gallery-quote-info" data-testid="delivery-quote-info">{{ visibleDelivery.quoteInfo }}</p>
      <p v-if="isReadOnly" class="gallery-readonly-note" data-testid="delivery-read-only">{{ tr('这是只读交付画廊，可浏览大图并下载已批准的文件。', 'This is a read-only delivery gallery. View artwork full size and download approved files.', 'これは読み取り専用の納品ギャラリーです。画像を拡大表示し、承認済みファイルをダウンロードできます。') }}</p>
      <p v-if="visibleDelivery.published && !isPreview" class="gallery-delivery-status" data-testid="delivery-published-status">
        {{ tr(`已交付 ${visibleDelivery.deliverables.length} 个文件 · ${finalDeliverables.length} 个最终版本`, `${visibleDelivery.deliverables.length} files delivered · ${finalDeliverables.length} final`, `${visibleDelivery.deliverables.length} ファイル納品済み · 最終版 ${finalDeliverables.length} 点`) }}
      </p>
      <p v-if="visibleDelivery.note" class="gallery-note" data-testid="delivery-note">{{ visibleDelivery.note }}</p>
      <p v-if="finalDeliverables.length" class="gallery-final-summary" data-testid="delivery-final-summary">
        {{ isReadOnly ? tr(`已标记 ${finalDeliverables.length} 个最终版本，作品按创作者设置的顺序排列。`, `${finalDeliverables.length} final file${finalDeliverables.length === 1 ? '' : 's'} are marked; artwork follows the creator’s chosen order.`, `最終版 ${finalDeliverables.length} 点がマークされています。作品は作成者が指定した順に表示されます。`) : tr(`最终版本已为你置顶，共 ${finalDeliverables.length} 个文件，可直接下载。`, `${finalDeliverables.length} final file${finalDeliverables.length === 1 ? '' : 's'} are shown first and ready to download.`, `最終版 ${finalDeliverables.length} 点を先頭に表示しています。すぐにダウンロードできます。`) }}
      </p>
      <div v-if="isPreview" class="preview-banner" role="status">
        {{ tr('这是客户看到的画廊预览。', 'You are previewing the gallery as your client will see it.', 'クライアントに表示される画廊をプレビューしています。') }}
        <RouterLink :to="{ name: 'delivery-editor', params: { id: String(route.params.id) } }">{{ tr('返回编辑', 'Back to editing', '編集に戻る') }}</RouterLink>
      </div>
      <div class="gallery-download-all">
        <button data-testid="delivery-download-all" type="button" :disabled="!visibleDelivery.deliverables.length" @click="downloadAll">{{ tr('下载全部作品', 'Download All ZIP', 'すべてを ZIP でダウンロード') }} ↓</button>
        <span>{{ tr(`${visibleDelivery.deliverables.length} 个文件`, `${visibleDelivery.deliverables.length} files`, `${visibleDelivery.deliverables.length} ファイル`) }}</span>
      </div>
    </header>

    <section v-if="shortlistEnabled" class="gallery-shortlist clay-card" data-testid="client-shortlist" aria-labelledby="shortlist-heading">
      <div class="shortlist-heading">
        <div>
          <span class="delivery-kicker">{{ tr('客户选片', 'CLIENT SHORTLIST', '作品選択') }}</span>
          <h2 id="shortlist-heading">{{ tr('挑选心仪作品', 'Choose your favorite artworks', 'お気に入りの作品を選ぶ') }}</h2>
        </div>
        <strong data-testid="shortlist-count">{{ tr(`已选 ${selectedArtworkIds.length} 件`, `${selectedArtworkIds.length} selected`, `${selectedArtworkIds.length} 点選択`) }}</strong>
      </div>
      <label class="shortlist-filter"><input v-model="onlySelected" data-testid="shortlist-only-selected" type="checkbox" /> {{ tr('只看已选作品', 'Show selected artworks only', '選択した作品のみ表示') }}</label>
      <label class="shortlist-note" for="shortlist-note">{{ tr('给艺术家的整体备注', 'Note for the artist', 'アーティストへのメモ') }}
        <textarea id="shortlist-note" v-model="shortlistNote" data-testid="shortlist-note" maxlength="2000" rows="3" :placeholder="tr('写下整体偏好或需要留意的内容…', 'Share overall preferences or anything the artist should know…', '全体の希望や伝えておきたいことを記入…')"></textarea>
      </label>
      <div class="shortlist-actions">
        <button class="shortlist-save" data-testid="shortlist-save" type="button" @click="saveShortlist">{{ tr('保存草稿', 'Save draft', '下書きを保存') }}</button>
        <button class="shortlist-submit" data-testid="shortlist-submit" type="button" @click="sendShortlist">{{ tr('提交最终选片单', 'Submit final shortlist', '選択リストを送信') }}</button>
      </div>
      <p v-if="shortlist?.submissions?.length" class="shortlist-history" data-testid="shortlist-history">
        {{ tr(`已提交 ${shortlist.submissions.length} 次，最近一次包含 ${shortlist.submissions.at(-1).items.length} 件作品。`, `${shortlist.submissions.length} submission(s); the latest contains ${shortlist.submissions.at(-1).items.length} artwork(s).`, `${shortlist.submissions.length} 回送信済み。最新は ${shortlist.submissions.at(-1).items.length} 点です。`) }}
      </p>
    </section>
    <p v-if="!displayedDeliverables.length" class="gallery-empty" data-testid="delivery-gallery-empty" role="status">{{ tr('此画廊目前没有可交付的作品。', 'There are no deliverables in this gallery yet.', 'このギャラリーにはまだ納品作品がありません。') }}</p>
    <div v-else class="gallery-items">
      <article v-for="(file, index) in displayedDeliverables" :id="`artwork-${file.id}`" :key="file.id" class="gallery-item clay-card" :class="{ 'is-final': file.isFinal }">
        <div class="gallery-artwork">
          <button v-if="file.type.startsWith('image/') && file.dataUrl" class="gallery-image-preview" data-testid="delivery-image-preview" type="button" :aria-label="tr(`放大预览 ${file.title || file.name}`, `Enlarge ${file.title || file.name}`, `画像 ${file.title || file.name} を大きく表示`)" @click="openImagePreview(file)">
            <img :src="file.dataUrl" :alt="file.title || file.name" />
          </button>
          <div v-else class="non-image-artwork" aria-hidden="true">✧</div>
        </div>
        <div class="gallery-item-copy">
          <span class="gallery-number">{{ String(index + 1).padStart(2, '0') }}</span>
          <label v-if="shortlistEnabled" class="gallery-shortlist-choice">
            <input :checked="selectedArtworkIds.includes(file.id)" :data-testid="`shortlist-artwork-${file.id}`" type="checkbox" @change="toggleArtwork(file, $event)" />
            {{ tr('加入选片单', 'Add to shortlist', '選択リストに追加') }}
          </label>
          <h2>{{ file.title || file.name }}</h2>
          <p class="gallery-filename" data-testid="delivery-item-filename">{{ tr('原文件：', 'Original file: ', '元ファイル：') }}{{ file.name }} <span>· {{ formatBytes(file.size) }}</span></p>
          <div class="gallery-file-version">
            <span v-if="file.isFinal" class="gallery-final-badge" data-testid="delivery-item-final">{{ tr('最终版本', 'Final version', '最終版') }}</span>
            <span v-if="file.submittedAt" class="gallery-submitted-at">
              {{ tr('提交于', 'Submitted', '提出日時') }}
              <time :datetime="file.submittedAt" data-testid="delivery-item-submitted-at">{{ formatFeedbackDate(file.submittedAt) }}</time>
            </span>
          </div>
          <p v-if="file.note" class="gallery-item-note">{{ file.note }}</p>
          <button class="original-download" data-testid="delivery-item-download" type="button" :disabled="!file.dataUrl" @click="downloadOriginal(file)">{{ tr('下载原文件', 'Download original', 'オリジナルをダウンロード') }} ↓</button>
        </div>
      </article>
    </div>
    <dialog ref="imagePreviewDialog" class="delivery-image-dialog" data-testid="delivery-image-dialog" :aria-label="tr('大图预览', 'Artwork preview', '画像プレビュー')" @cancel.prevent="closeImagePreview" @click.self="closeImagePreview">
      <button class="delivery-image-close" data-testid="delivery-image-close" type="button" :aria-label="tr('关闭大图预览', 'Close image preview', '画像プレビューを閉じる')" @click="closeImagePreview">×</button>
      <img v-if="previewFile" data-testid="delivery-image-full" :src="previewFile.dataUrl" :alt="previewFile.title || previewFile.name" />
      <p v-if="previewFile">{{ previewFile.title || previewFile.name }}</p>
    </dialog>
    <section v-if="!isPreview && !isReadOnly" class="gallery-delivery-feedback clay-card" data-testid="delivery-feedback" aria-labelledby="delivery-feedback-heading">
      <div class="delivery-feedback-heading">
        <div>
          <span class="delivery-kicker">{{ tr('交付确认', 'DELIVERY REVIEW', '納品確認') }}</span>
          <h2 id="delivery-feedback-heading">{{ tr('成品符合你的期待吗？', 'Does the finished artwork look right?', '完成した作品はいかがですか？') }}</h2>
          <p>{{ tr('确认成品，或写下需要调整的地方。', 'Approve the delivery or describe any changes you would like.', '作品を確認するか、修正してほしい箇所を記入してください。') }}</p>
        </div>
        <span v-if="deliveryFeedback" class="delivery-feedback-status" :class="`feedback-${deliveryFeedback.status}`" data-testid="delivery-feedback-status">
          {{ deliveryFeedback.status === 'approved' ? tr('已确认成品', 'Approved', '確認済み') : tr('需要修改', 'Changes requested', '修正依頼あり') }}
        </span>
      </div>
      <label class="delivery-feedback-note" for="delivery-feedback-note">
        {{ tr('给艺术家的意见', 'Note for the artist', 'アーティストへのコメント') }}
        <textarea id="delivery-feedback-note" v-model="deliveryFeedbackText" data-testid="delivery-feedback-note" maxlength="2000" rows="4" :placeholder="tr('如需修改，请具体描述希望调整的内容。', 'For changes, describe what you would like adjusted.', '修正を希望する場合は、変更してほしい内容を記入してください。')"></textarea>
      </label>
      <div class="delivery-feedback-actions">
        <button class="feedback-approve" data-testid="delivery-feedback-approve" type="button" :disabled="feedbackSubmitting" @click="sendDeliveryFeedback('approved')">{{ tr('确认成品', 'Approve delivery', '作品を確認する') }}</button>
        <button class="feedback-changes" data-testid="delivery-feedback-changes" type="button" :disabled="feedbackSubmitting" @click="sendDeliveryFeedback('changes-requested')">{{ tr('提交修改意见', 'Request changes', '修正を依頼する') }}</button>
      </div>
      <div v-if="feedbackError" class="delivery-feedback-failure">
        <p data-testid="delivery-feedback-error" role="alert">{{ feedbackError }}</p>
        <p>{{ tr('当前选片和文字意见仍保留在此页面。恢复网络后，请手动重试。', 'Your selected artwork and note are still on this page. Reconnect, then retry manually.', '選択した作品とコメントはこのページに保持されています。接続を回復してから手動で再試行してください。') }}</p>
        <div class="delivery-feedback-actions">
          <button class="feedback-changes" data-testid="delivery-feedback-retry" type="button" :disabled="feedbackSubmitting" @click="sendDeliveryFeedback(failedFeedbackDecision)">{{ tr('重试提交反馈', 'Retry feedback', 'フィードバックを再送信') }}</button>
        </div>
      </div>
      <div v-if="deliveryFeedbackSubmissions.length" class="delivery-feedback-history" data-testid="delivery-feedback-history">
        <p>{{ tr(`共提交 ${deliveryFeedbackSubmissions.length} 次反馈`, `${deliveryFeedbackSubmissions.length} feedback submission(s)`, `フィードバック送信 ${deliveryFeedbackSubmissions.length} 回`) }}</p>
        <ol class="delivery-feedback-submissions">
          <li
            v-for="(submission, index) in deliveryFeedbackSubmissions"
            :key="`${submission.submittedAt}-${index}`"
            :data-testid="`delivery-feedback-submission-${index}`"
          >
            <div class="delivery-feedback-submission-heading">
              <strong
                :class="`feedback-${submission.decision}`"
                :data-testid="`delivery-feedback-submission-status-${index}`"
              >
                {{ submission.decision === 'approved' ? tr('已确认成品', 'Approved', '確認済み') : tr('需要修改', 'Changes requested', '修正依頼あり') }}
              </strong>
              <time :datetime="submission.submittedAt" :data-testid="`delivery-feedback-submission-date-${index}`">
                {{ formatFeedbackDate(submission.submittedAt) }}
              </time>
            </div>
            <p :data-testid="`delivery-feedback-submission-content-${index}`">
              {{ submission.feedback || tr('未填写补充意见。', 'No additional note was provided.', '追加コメントはありません。') }}
            </p>
          </li>
        </ol>
      </div>
    </section>
    <section v-if="project && !isReadOnly" class="gallery-revision-review" data-testid="client-revision-review" :aria-label="tr('作品修改意见审阅', 'Artwork revision review', '作品修正の確認')">
      <RevisionPinBoard
        :brief-id="project.id"
        :author="project.clientName || tr('客户', 'Client', 'クライアント')"
        :project-label="project.clientName || project.name || project.id"
      />
    </section>
    <p v-if="notice" class="gallery-notice" role="status">{{ notice }}</p>
    <footer class="gallery-footer"><span>{{ tr('由 Momo’s Atelier 交付', 'Delivered with Momo’s Atelier', 'Momo’s Atelier よりお届け') }}</span></footer>
  </section>

  <section v-else class="delivery-unavailable container" role="status">
    <span class="delivery-kicker">{{ tr('作品交付', 'ARTWORK DELIVERY', '作品納品') }}</span>
    <h1>{{ tr('这个画廊暂不可用', 'This gallery is not available', 'この画廊は現在ご利用いただけません') }}</h1>
    <p v-if="deliveryLoading" role="status">{{ tr('正在加载交付画廊…', 'Loading the delivery gallery…', '納品ギャラリーを読み込んでいます…') }}</p>
    <p v-else-if="deliveryError" role="status">{{ tr(`无法打开交付画廊：${deliveryError}`, `The delivery gallery could not be opened: ${deliveryError}`, `納品ギャラリーを開けませんでした：${deliveryError}`) }}</p>
    <p v-else>{{ tr('请检查链接，或联系艺术家获取交付画廊。', 'Check the link or contact the artist for the delivery gallery.', 'リンクを確認するか、アーティストに画廊をお問い合わせください。') }}</p>
    <RouterLink v-if="isPreview" :to="{ name: 'delivery-editor', params: { id: String(route.params.id ?? '') } }">{{ tr('返回编辑器', 'Back to editor', 'エディターに戻る') }} →</RouterLink>
  </section>
</template>

<style scoped>
.delivery-gallery { max-width: 1040px; padding: clamp(2rem, 6vw, 5rem) 0 3rem; }
.delivery-kicker { color: var(--c-primary-deep); font-size: .7rem; font-weight: 900; letter-spacing: .16em; }
.gallery-welcome { max-width: 760px; margin: 0 auto 2rem; text-align: center; }
.gallery-welcome h1 { margin: .45rem 0; font-size: clamp(2.2rem, 6vw, 4rem); line-height: 1.06; overflow-wrap: anywhere; }
.gallery-client, .gallery-note { color: var(--c-muted); }
.gallery-client { margin: .55rem 0; font-weight: 800; }
.gallery-delivery-date, .gallery-quote-info { margin: .45rem 0; color: var(--c-muted); font-size: .86rem; }
.gallery-quote-info { white-space: pre-wrap; }
.gallery-readonly-note { display: inline-block; margin: .65rem 0 0; padding: .55rem .85rem; border-radius: 12px; background: var(--c-secondary-soft); color: var(--c-text); font-size: .82rem; font-weight: 750; }
.gallery-delivery-status { display: inline-block; margin: .4rem 0; padding: .35rem .75rem; border-radius: 999px; background: color-mix(in srgb, var(--c-mint) 55%, var(--c-card)); font-size: .82rem; font-weight: 850; }
.gallery-note { max-width: 620px; margin: .8rem auto; white-space: pre-wrap; line-height: 1.6; }
.gallery-final-summary { max-width: 620px; margin: .75rem auto 0; color: var(--c-primary-deep); font-size: .86rem; font-weight: 850; }
.preview-banner { display: inline-flex; align-items: center; gap: .55rem; margin: .5rem auto; padding: .45rem .8rem; border-radius: 999px; background: var(--c-secondary-soft); color: var(--c-text); font-size: .76rem; font-weight: 850; }
.preview-banner a { color: var(--c-primary-deep); white-space: nowrap; }
.gallery-download-all { display: flex; justify-content: center; align-items: center; gap: .8rem; margin-top: 1.4rem; }
.gallery-download-all button, .original-download { min-height: 44px; padding: .65rem 1.15rem; border: 0; border-radius: 999px; background: var(--c-primary); color: #fff; font: inherit; font-size: .82rem; font-weight: 900; cursor: pointer; transition: transform .18s ease, filter .18s ease; }
.gallery-download-all button:hover, .original-download:hover { filter: brightness(.97); transform: translateY(-1px); }
.gallery-download-all span { color: var(--c-muted); font-size: .78rem; font-weight: 800; }
.gallery-items { display: grid; gap: 1.1rem; }
.gallery-empty { margin: 1rem 0; padding: 1.5rem; border: 1px dashed var(--c-line); border-radius: 18px; color: var(--c-muted); text-align: center; }
.gallery-shortlist { display: grid; gap: .85rem; margin-bottom: 1.1rem; }
.gallery-delivery-feedback { display: grid; gap: .9rem; margin-top: 2rem; padding: clamp(1rem, 3vw, 1.5rem); }
.delivery-feedback-heading { display: flex; align-items: start; justify-content: space-between; gap: 1rem; }
.delivery-feedback-heading h2 { margin: .3rem 0; font-size: clamp(1.25rem, 3vw, 1.7rem); }
.delivery-feedback-heading p { margin: 0; color: var(--c-muted); }
.delivery-feedback-status { flex: 0 0 auto; padding: .35rem .7rem; border-radius: 999px; background: var(--c-secondary-soft); font-size: .78rem; font-weight: 900; }
.feedback-approved { background: color-mix(in srgb, var(--c-mint) 55%, var(--c-card)); }
.feedback-changes-requested { background: color-mix(in srgb, var(--c-peach) 55%, var(--c-card)); }
.delivery-feedback-note { display: grid; gap: .4rem; font-size: .84rem; font-weight: 850; }
.delivery-feedback-note textarea { width: 100%; min-height: 92px; padding: .75rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg-soft); color: var(--c-text); font: inherit; resize: vertical; }
.delivery-feedback-actions { display: flex; flex-wrap: wrap; gap: .65rem; }
.delivery-feedback-actions button { min-height: 44px; padding: .65rem 1.15rem; border: 0; border-radius: 999px; font: inherit; font-weight: 900; cursor: pointer; }
.delivery-feedback-actions button:disabled { opacity: .6; cursor: wait; }
.feedback-approve { background: var(--c-primary); color: white; }
.feedback-changes { background: var(--c-bg-soft); color: var(--c-primary-deep); }
.delivery-feedback-failure { display: grid; gap: .65rem; padding: .9rem; border: 1px solid var(--c-primary); border-radius: 14px; background: var(--c-bg-soft); }
.delivery-feedback-failure p { margin: 0; color: var(--c-primary-deep); overflow-wrap: anywhere; }
.delivery-feedback-history { display: grid; gap: .7rem; color: var(--c-muted); font-size: .82rem; }
.delivery-feedback-history > p { margin: 0; font-weight: 800; }
.delivery-feedback-submissions { display: grid; gap: .65rem; margin: 0; padding: 0; list-style: none; }
.delivery-feedback-submissions li { display: grid; gap: .4rem; padding: .8rem; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-bg-soft); }
.delivery-feedback-submission-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .4rem; }
.delivery-feedback-submission-heading strong { color: var(--c-text); }
.delivery-feedback-submission-heading time { font-size: .76rem; }
.delivery-feedback-submissions li p { margin: 0; color: var(--c-text); white-space: pre-wrap; overflow-wrap: anywhere; }
.shortlist-heading { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.shortlist-heading h2 { margin: .25rem 0 0; font-size: clamp(1.25rem, 3vw, 1.7rem); }
.shortlist-heading strong { color: var(--c-primary-deep); white-space: nowrap; }
.shortlist-filter, .gallery-shortlist-choice { display: inline-flex; align-items: center; gap: .5rem; color: var(--c-text); font-weight: 800; }
.shortlist-note { display: grid; gap: .4rem; font-size: .84rem; font-weight: 850; }
.shortlist-note textarea { width: 100%; min-height: 84px; padding: .75rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-bg-soft); color: var(--c-text); font: inherit; resize: vertical; }
.shortlist-actions { display: flex; flex-wrap: wrap; gap: .65rem; }
.shortlist-actions button { min-height: 44px; padding: .65rem 1.15rem; border: 0; border-radius: 999px; font: inherit; font-weight: 900; cursor: pointer; }
.shortlist-save { background: var(--c-bg-soft); color: var(--c-primary-deep); }
.shortlist-submit { background: var(--c-primary); color: white; }
.shortlist-history { margin: 0; color: var(--c-muted); font-size: .82rem; }
.gallery-shortlist-choice { margin: 0 0 .5rem; font-size: .82rem; }
.gallery-item[id] { scroll-margin-top: 1.5rem; }
.gallery-revision-review { margin-top: 2rem; }
.gallery-item { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(250px, .85fr); overflow: hidden; }
.gallery-item.is-final { border-color: color-mix(in srgb, var(--c-mint) 75%, var(--c-line)); }
.gallery-artwork { display: grid; min-width: 0; min-height: 300px; place-items: center; padding: clamp(.7rem, 2vw, 1.2rem); background: var(--c-bg-soft); }
.gallery-image-preview { display: grid; width: 100%; aspect-ratio: 4 / 3; max-height: min(64vh, 660px); place-items: center; padding: 0; border: 0; border-radius: 9px; background: transparent; cursor: zoom-in; }
.gallery-image-preview:focus-visible, .delivery-image-close:focus-visible { outline: 3px solid var(--c-primary); outline-offset: 4px; }
.gallery-image-preview img { display: block; width: 100%; height: 100%; border-radius: 9px; object-fit: contain; }
.delivery-image-dialog { position: relative; width: min(96vw, 1200px); max-width: none; max-height: 94dvh; margin: auto; padding: clamp(.75rem, 2vw, 1.5rem); overflow: auto; border: 1px solid var(--c-line); border-radius: 18px; background: var(--c-card); color: var(--c-text); text-align: center; }
.delivery-image-dialog::backdrop { background: #211a32c9; backdrop-filter: blur(4px); }
.delivery-image-dialog > img { display: block; max-width: 100%; max-height: 84dvh; margin: auto; object-fit: contain; }
.delivery-image-dialog > p { margin: .6rem 2.75rem 0; color: var(--c-muted); overflow-wrap: anywhere; }
.delivery-image-close { position: sticky; z-index: 1; top: 0; float: right; display: grid; width: 42px; height: 42px; margin: 0 0 -42px; place-items: center; border: 0; border-radius: 50%; background: var(--c-card); color: var(--c-text); font-size: 1.6rem; line-height: 1; cursor: pointer; box-shadow: 0 2px 10px #0002; }
.delivery-image-close:hover { background: var(--c-bg-soft); }
.non-image-artwork { display: grid; width: 100%; min-height: 260px; place-items: center; border-radius: 12px; background: var(--c-card); color: var(--c-secondary); font-size: 4rem; }
.gallery-item-copy { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; min-width: 0; padding: clamp(1rem, 3vw, 2rem); }
.gallery-number { color: var(--c-primary-deep); font-family: var(--font-heading); font-size: .8rem; font-weight: 900; letter-spacing: .1em; }
.gallery-item-copy h2 { margin: .35rem 0; font-size: clamp(1.35rem, 3vw, 2rem); overflow-wrap: anywhere; }
.gallery-filename { margin: 0; color: var(--c-muted); font-size: .8rem; overflow-wrap: anywhere; }
.gallery-file-version { display: flex; flex-wrap: wrap; align-items: center; gap: .55rem; margin-top: .6rem; font-size: .76rem; }
.gallery-final-badge { padding: .25rem .55rem; border-radius: 999px; background: color-mix(in srgb, var(--c-mint) 55%, var(--c-card)); font-weight: 850; }
.gallery-submitted-at { color: var(--c-muted); }
.gallery-item-note { margin: 1rem 0; white-space: pre-wrap; line-height: 1.55; }
.original-download { margin-top: 1.2rem; background: var(--c-bg-soft); color: var(--c-primary-deep); }
.gallery-download-all button:disabled, .original-download:disabled { opacity: .55; cursor: not-allowed; transform: none; }
.gallery-notice { text-align: center; color: var(--c-primary-deep); font-weight: 850; }
.gallery-footer { margin-top: 2rem; color: var(--c-muted); font-size: .78rem; text-align: center; }
.delivery-unavailable { max-width: 720px; min-height: 50vh; display: grid; align-content: center; justify-items: start; padding-top: 4rem; padding-bottom: 4rem; }
.delivery-unavailable h1 { margin: .45rem 0; font-size: clamp(2rem, 5vw, 3rem); }
.delivery-unavailable p { color: var(--c-muted); }
.delivery-unavailable a { color: var(--c-primary-deep); font-weight: 850; }
@media (max-width: 700px) {
  .delivery-feedback-heading { flex-direction: column; }
  .gallery-item { grid-template-columns: minmax(0, 1fr); }
  .gallery-artwork { min-height: 230px; }
  .gallery-image-preview, .gallery-image-preview img { max-height: 55vh; }
  .delivery-image-dialog { width: 100vw; max-height: 100dvh; border-radius: 12px; }
  .delivery-image-dialog > img { max-height: 82dvh; }
  .gallery-item-copy { padding: 1.1rem; }
}
@media (max-width: 400px) {
  .gallery-download-all { align-items: flex-start; flex-direction: column; }
  .gallery-download-all button { width: 100%; }
  .gallery-artwork { min-height: 190px; }
}
</style>
