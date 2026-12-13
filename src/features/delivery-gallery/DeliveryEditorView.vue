<script setup>
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import { addProjectFiles, getDelivery, getProjectFiles, saveDelivery } from './store.js'
import { getQuoteVersions } from '../commission-quotes/model.js'
import { createSharedDelivery, sharedDeliveryGalleryEnabled, SHARED_DELIVERY_MAX_REQUEST_BYTES, updateSharedDelivery } from '../client-delivery-gallery/api.js'
import WatermarkedPreviewDialog from '../watermarked-previews/WatermarkedPreviewDialog.vue'
import { tr } from '../../i18n.js'

const route = useRoute()
const router = useRouter()
const projectId = String(route.params.id ?? '')
const project = computed(() => briefs.find((brief) => brief.id === projectId) ?? null)
const availableFiles = ref(getProjectFiles(projectId))
const quoteVersions = ref(getQuoteVersions(projectId))
const confirmedQuoteVersions = computed(() => quoteVersions.value.filter((version) => version.status === 'confirmed'))
const selectedQuoteVersionId = ref('')
const savedDelivery = getDelivery(projectId)
const delivery = ref(savedDelivery || {
  projectId,
  title: project.value
    ? tr(`${project.value.clientName}的作品交付`, `${project.value.clientName}’s artwork`, `${project.value.clientName} の作品納品`)
    : '',
  note: '',
  clientName: project.value?.clientName || '',
  deliveryDate: localDateString(),
  quoteInfo: '',
  readOnly: true,
  deliverables: [],
  published: false,
})
const notice = ref('')

const shareLink = computed(() => {
  if (!delivery.value.published) return ''
  const token = delivery.value.shareToken
  if (sharedDeliveryGalleryEnabled && !token) return ''
  const query = token ? `?token=${encodeURIComponent(token)}` : ''
  return `${window.location.origin}${window.location.pathname}#/delivery/${encodeURIComponent(projectId)}${query}`
})
const selectedFileIds = computed(() => new Set(delivery.value.deliverables.map((file) => file.id)))
const hasFinalFile = computed(() => delivery.value.deliverables.some((file) => file.isFinal))
const deliveryRequestBytes = computed(() => new Blob([JSON.stringify(galleryPayload())]).size)
const deliveryRequestTooLarge = computed(() => sharedDeliveryGalleryEnabled && deliveryRequestBytes.value > SHARED_DELIVERY_MAX_REQUEST_BYTES)
const previewFiles = computed(() => availableFiles.value
  .filter((file) => selectedFileIds.value.has(file.id) && file.type.startsWith('image/') && file.dataUrl)
  .map((file) => ({ id: file.id, name: file.name, dataUrl: file.dataUrl })))
const previewDialogOpen = ref(false)

function saveDraft() {
  delivery.value = saveDelivery({ ...delivery.value, projectId })
}

function localDateString(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatQuote(version) {
  const amount = Number(version.calculation?.totalCents)
  const currency = version.calculation?.currency || version.draft?.currency || 'CNY'
  if (!Number.isFinite(amount)) return ''
  const formatted = new Intl.NumberFormat('zh-CN', { style: 'currency', currency }).format(amount / 100)
  return tr(`已确认报价（第 ${version.version} 版）：${formatted}`, `Confirmed quote (version ${version.version}): ${formatted}`, `確認済みの見積もり（第 ${version.version} 版）：${formatted}`)
}

function applyQuoteVersion() {
  const selected = confirmedQuoteVersions.value.find((version) => version.id === selectedQuoteVersionId.value)
  delivery.value = { ...delivery.value, quoteInfo: selected ? formatQuote(selected) : '' }
  saveDraft()
}

function galleryPayload() {
  const { editorKey, ...galleryContent } = delivery.value
  return { ...galleryContent, projectId, published: true, updatedAt: new Date().toISOString() }
}

function formatBytes(value) {
  const size = Number(value) || 0
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function toggleFile(file, event) {
  const selected = event.target.checked
  const deliverables = selected
    ? [...delivery.value.deliverables, { ...file, title: file.name, note: '' }]
    : delivery.value.deliverables.filter((item) => item.id !== file.id)
  delivery.value = { ...delivery.value, deliverables }
  saveDraft()
}

function setFinalFile(file, event) {
  const isFinal = event.target.checked
  const deliverables = delivery.value.deliverables.map((item) => ({
    ...item,
    isFinal: isFinal ? item.id === file.id : item.id === file.id ? false : item.isFinal,
  }))
  delivery.value = { ...delivery.value, deliverables }
  saveDraft()
}

function moveFile(index, offset) {
  const next = [...delivery.value.deliverables]
  const target = index + offset
  if (target < 0 || target >= next.length) return
  const moved = next[index]
  next[index] = next[target]
  next[target] = moved
  delivery.value = { ...delivery.value, deliverables: next }
  saveDraft()
}

function removeFile(id) {
  delivery.value = {
    ...delivery.value,
    deliverables: delivery.value.deliverables.filter((file) => file.id !== id),
  }
  saveDraft()
}

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error || new Error('Could not read file'))
    reader.readAsDataURL(blob)
  })
}

function selectFiles(files) {
  availableFiles.value = addProjectFiles(projectId, files)
  const existingIds = selectedFileIds.value
  const additions = availableFiles.value
    .filter((file) => files.some((candidate) => candidate.id === file.id) && !existingIds.has(file.id))
    .map((file) => ({ ...file, title: file.name, note: '' }))
  delivery.value = { ...delivery.value, deliverables: [...delivery.value.deliverables, ...additions] }
  saveDraft()
  notice.value = ''
}

async function loadExample() {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}artwork-delivery-example.svg`)
    if (!response.ok) throw new Error('Example artwork is unavailable')
    const blob = await response.blob()
    selectFiles([{
      id: `delivery-example-${projectId}`,
      name: 'momo-cloud-garden.svg',
      type: 'image/svg+xml',
      size: blob.size,
      dataUrl: await readAsDataUrl(blob),
      source: 'example',
      createdAt: new Date().toISOString(),
    }])
  } catch {
    notice.value = tr('示例插画无法加载。', 'The example artwork could not be loaded.', 'サンプル作品を読み込めませんでした。')
  }
}

async function uploadFiles(event) {
  const files = [...(event.target.files || [])]
  event.target.value = ''
  if (!files.length) return
  try {
    const records = await Promise.all(files.map(async (file) => ({
      id: globalThis.crypto?.randomUUID?.() ?? `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      type: file.type || 'application/octet-stream',
      size: file.size,
      dataUrl: await readAsDataUrl(file),
      createdAt: new Date().toISOString(),
    })))
    selectFiles(records)
  } catch {
    notice.value = tr('有文件无法读取。', 'A file could not be read.', '読み込めないファイルがありました。')
  }
}

function openPreview() {
  saveDraft()
  router.push({ name: 'delivery-gallery', params: { id: projectId }, query: { preview: '1' } })
}

async function publish() {
  if (!delivery.value.deliverables.length) {
    notice.value = tr('请先选择要交付的文件。', 'Select at least one file to deliver.', '納品するファイルを選んでください。')
    return
  }
  if (!hasFinalFile.value) {
    notice.value = tr('请先将至少一件作品标记为最终版本，再发布客户交付页面。', 'Mark at least one artwork as the final version before publishing the client delivery page.', 'クライアントへの納品ページを公開する前に、少なくとも1点を最終版としてマークしてください。')
    return
  }
  if (deliveryRequestTooLarge.value) {
    notice.value = tr('交付内容超过共享服务单次 20 MiB 限制（包括文件编码内容），请移除部分文件后再发布。', 'The delivery exceeds the shared service’s 20 MiB request limit, including encoded files. Remove some files before publishing.', '納品内容が共有サービスの1回あたり20 MiBの上限を超えています（ファイルのエンコード後）。一部のファイルを外してから公開してください。')
    return
  }
  const gallery = galleryPayload()
  const { editorKey } = delivery.value
  if (sharedDeliveryGalleryEnabled) {
    try {
      const shared = delivery.value.shareToken
        ? await updateSharedDelivery(delivery.value.shareToken, gallery, editorKey)
        : await createSharedDelivery(gallery)
      if (!shared?.token) throw new Error('共享服务没有返回交付令牌。')
      delivery.value = saveDelivery({
        ...gallery,
        shareToken: shared.token,
        editorKey: shared.editorKey || editorKey,
        published: true,
      })
      notice.value = tr('作品交付画廊已发布，链接可在其他设备打开。', 'The delivery gallery is published and its link works on other devices.', '納品ギャラリーを公開しました。リンクは別の端末からも開けます。')
    } catch (error) {
      notice.value = tr(`发布失败：${error.message}`, `Publishing failed: ${error.message}`, `公開できませんでした：${error.message}`)
    }
    return
  }
  delivery.value = saveDelivery(gallery)
  notice.value = tr('交付画廊已保存在此浏览器。链接只能在保存这些文件的同一浏览器中打开。', 'The delivery gallery is saved in this browser. Its link only works in this browser.', '納品ギャラリーをこのブラウザーに保存しました。リンクは保存した同じブラウザーでのみ開けます。')
}

async function copyLink() {
  if (!shareLink.value) return
  try {
    await navigator.clipboard.writeText(shareLink.value)
    notice.value = tr('链接已复制。', 'Gallery link copied.', 'リンクをコピーしました。')
  } catch {
    notice.value = tr('选择并复制链接，再发送给客户。', 'Select and copy the link, then send it to your client.', 'リンクを選択してコピーし、クライアントに共有してください。')
  }
}
</script>

<template>
  <section v-if="project" class="delivery-editor container" data-testid="delivery-editor">
    <header class="delivery-heading">
      <div>
        <span class="delivery-kicker">{{ tr('作品交付', 'ARTWORK DELIVERY', '作品納品') }}</span>
        <h1>{{ tr('准备客户画廊', 'Prepare a delivery gallery', '納品ギャラリーを準備') }}</h1>
        <p>{{ tr(`为 ${project.clientName} 的委托选择文件并添加说明。`, `Choose files and add notes for ${project.clientName}’s project.`, `${project.clientName} の依頼にファイルとメモを追加します。`) }}</p>
      </div>
      <RouterLink class="delivery-back" to="/commission-inbox">{{ tr('画室工作台 · 委托收件箱', 'Artist workspace · Commission inbox', 'アトリエ · 依頼受信箱') }} →</RouterLink>
    </header>

    <section class="delivery-project clay-card" aria-labelledby="delivery-project-heading">
      <div>
        <span class="delivery-kicker">{{ tr('当前委托', 'PROJECT', '依頼') }}</span>
        <h2 id="delivery-project-heading">{{ project.clientName }} · {{ project.artworkType || tr('插画委托', 'Illustration', 'イラスト') }}</h2>
      </div>
      <label class="delivery-title-field">
        <span>{{ tr('画廊标题', 'Gallery title', 'ギャラリーのタイトル') }}</span>
        <input v-model="delivery.title" data-testid="delivery-title" maxlength="100" @input="saveDraft" />
      </label>
      <label class="delivery-client-field">
        <span>{{ tr('客户称呼', 'Client name', 'クライアント名') }}</span>
        <input v-model="delivery.clientName" data-testid="delivery-client-name" maxlength="80" :placeholder="project.clientName" @input="saveDraft" />
      </label>
      <label class="delivery-date-field">
        <span>{{ tr('交付日期', 'Delivery date', '納品日') }}</span>
        <input v-model="delivery.deliveryDate" data-testid="delivery-date" type="date" @input="saveDraft" />
      </label>
      <div class="delivery-quote-field">
        <label v-if="confirmedQuoteVersions.length" for="delivery-quote-version">{{ tr('引用已确认报价', 'Use a confirmed quote', '確認済みの見積もりを使用') }}</label>
        <select v-if="confirmedQuoteVersions.length" id="delivery-quote-version" v-model="selectedQuoteVersionId" data-testid="delivery-quote-version" @change="applyQuoteVersion">
          <option value="">{{ tr('手动填写报价信息', 'Enter quote information manually', '見積もり情報を手入力する') }}</option>
          <option v-for="version in confirmedQuoteVersions" :key="version.id" :value="version.id">
            {{ formatQuote(version) }}
          </option>
        </select>
        <label for="delivery-quote-info">{{ tr('报价信息（可选）', 'Quote information (optional)', '見積もり情報（任意）') }}</label>
        <textarea id="delivery-quote-info" v-model="delivery.quoteInfo" data-testid="delivery-quote-info" rows="2" maxlength="600" :placeholder="tr('可选：填写报价或付款说明。', 'Optional: add the agreed price or payment details.', '任意：合意した金額や支払い情報を記入します。')" @input="saveDraft"></textarea>
      </div>
      <label class="delivery-note-field">
        <span>{{ tr('给客户的交付说明', 'Delivery note for the client', 'クライアントへの納品メモ') }}</span>
        <textarea v-model="delivery.note" data-testid="delivery-note" rows="3" maxlength="1200" :placeholder="tr('添加使用范围、致谢或文件提示。', 'Add usage terms, a thank-you, or file guidance.', '用途、感謝の言葉、ファイルの説明を追加します。')" @input="saveDraft"></textarea>
      </label>
    </section>
    <p v-if="delivery.readOnly" class="delivery-readonly-summary" data-testid="delivery-readonly-summary">
      {{ tr('发布后客户可浏览和下载文件，但无法修改画廊内容；你可随时回到这里调整并更新。', 'Clients can view and download files after publishing, but cannot change the gallery. Return here anytime to update it.', '公開後、クライアントはファイルを閲覧・ダウンロードできますが、ギャラリーは編集できません。いつでもここで更新できます。') }}
    </p>

    <div class="delivery-layout">
      <section class="delivery-files clay-card" aria-labelledby="available-files-heading">
        <div class="delivery-section-heading">
          <div>
            <span class="delivery-kicker">{{ tr('项目文件', 'PROJECT FILES', 'プロジェクトファイル') }}</span>
            <h2 id="available-files-heading">{{ tr('选择要交付的文件', 'Choose files to deliver', '納品するファイルを選択') }}</h2>
          </div>
          <label class="delivery-upload">
            <span>{{ tr('上传文件', 'Upload files', 'ファイルをアップロード') }}</span>
            <input data-testid="delivery-upload-input" type="file" multiple @change="uploadFiles" />
          </label>
          <button class="preview-export-action" data-testid="project-preview-export" type="button" :disabled="!previewFiles.length" @click="previewDialogOpen = true">
            {{ tr(`导出已选作品预览（${previewFiles.length}）`, `Export selected previews (${previewFiles.length})`, `選択したプレビューを書き出す（${previewFiles.length}）`) }}
          </button>
        </div>
        <p class="delivery-help">{{ tr('已上传的作品审阅图和此委托的文件会显示在这里。', 'Artwork already uploaded for this project appears here.', 'この依頼にアップロード済みの作品がここに表示されます。') }}</p>
        <button class="example-button" data-testid="delivery-load-example" type="button" @click="loadExample">{{ tr('添加示例作品', 'Add example artwork', 'サンプル作品を追加') }}</button>

        <div v-if="availableFiles.length" class="available-file-list">
          <label v-for="file in availableFiles" :key="file.id" class="available-file">
            <input
              data-testid="delivery-file-select"
              type="checkbox"
              :checked="selectedFileIds.has(file.id)"
              @change="toggleFile(file, $event)"
            />
            <img v-if="file.type.startsWith('image/')" :src="file.dataUrl" :alt="''" />
            <span v-else class="file-icon" aria-hidden="true">↧</span>
            <span class="available-file-name"><strong>{{ file.name }}</strong><small>{{ formatBytes(file.size) }}</small></span>
          </label>
        </div>
        <p v-else class="delivery-empty-files">{{ tr('还没有文件。上传作品，或添加一张示例插画开始。', 'No project files yet. Upload artwork or add the sample illustration to begin.', 'ファイルはまだありません。作品をアップロードするかサンプルを追加してください。') }}</p>
      </section>

      <section class="selected-deliverables clay-card" aria-labelledby="selected-deliverables-heading">
        <div class="delivery-section-heading">
          <div>
            <span class="delivery-kicker">{{ tr('客户预览', 'CLIENT PREVIEW', 'クライアントプレビュー') }}</span>
            <h2 id="selected-deliverables-heading">{{ tr('交付顺序与说明', 'Order and describe files', 'ファイルの順序と説明') }}</h2>
          </div>
          <button class="preview-button" data-testid="delivery-preview" type="button" :disabled="!delivery.deliverables.length" @click="openPreview">{{ tr('预览客户画廊', 'Preview client gallery', 'クライアント画廊をプレビュー') }} ↗</button>
        </div>

        <p v-if="!delivery.deliverables.length" class="delivery-empty-files">{{ tr('从项目文件中选择作品，它们会按此顺序显示给客户。', 'Select files from the project library. Their order here is the order clients see.', 'プロジェクトファイルを選ぶと、この順序でクライアントに表示されます。') }}</p>
        <article v-for="(file, index) in delivery.deliverables" :key="file.id" class="deliverable-edit-card">
          <img v-if="file.type.startsWith('image/')" class="deliverable-thumb" :src="file.dataUrl" :alt="file.title || file.name" />
          <div class="deliverable-edit-content">
            <div class="deliverable-file-heading">
              <div><strong>{{ file.name }}</strong><small>{{ formatBytes(file.size) }}</small></div>
              <div class="deliverable-order-actions">
                <button type="button" :aria-label="tr('上移', 'Move up', '上へ移動')" :disabled="index === 0" @click="moveFile(index, -1)">↑</button>
                <button type="button" :aria-label="tr('下移', 'Move down', '下へ移動')" :disabled="index === delivery.deliverables.length - 1" @click="moveFile(index, 1)">↓</button>
                <button type="button" :aria-label="tr('移除文件', 'Remove file', 'ファイルを削除')" @click="removeFile(file.id)">×</button>
              </div>
            </div>
            <label>
              <span>{{ tr('显示标题', 'Display title', '表示タイトル') }}</span>
              <input v-model="file.title" data-testid="delivery-file-title" maxlength="100" @input="saveDraft" />
            </label>
            <label>
              <span>{{ tr('使用说明', 'Usage note', '使用メモ') }}</span>
              <textarea v-model="file.note" data-testid="delivery-file-note" rows="2" maxlength="600" :placeholder="tr('例如：个人社交媒体使用，需标注作者。', 'For example: Personal social use with artist credit.', '例：個人のSNSで使用できます。作者名を表記してください。')" @input="saveDraft"></textarea>
            </label>
            <label class="deliverable-final-toggle">
              <input
                data-testid="delivery-file-final"
                type="checkbox"
                :checked="file.isFinal"
                @change="setFinalFile(file, $event)"
              />
              <span>{{ tr('标记为最终版本', 'Mark as final version', '最終版としてマーク') }}</span>
            </label>
          </div>
        </article>
      </section>
    </div>

    <section class="delivery-share clay-card" aria-labelledby="delivery-share-heading">
      <div class="delivery-share-copy">
        <span class="delivery-kicker">{{ tr('分享交付', 'SHARE DELIVERY', '納品を共有') }}</span>
        <h2 id="delivery-share-heading">{{ tr('准备好后发送给客户', 'Share when the gallery is ready', '準備ができたらクライアントに共有') }}</h2>
        <p>{{ tr('客户可以预览每个作品、下载原文件，或一次下载全部文件。', 'Clients can preview each item, download the original file, or download everything together.', 'クライアントは作品をプレビューし、個別またはまとめてダウンロードできます。') }}</p>
      </div>
      <div class="delivery-share-controls">
        <label v-if="shareLink">
          <span>{{ tr('客户画廊链接', 'Client gallery link', 'クライアント画廊リンク') }}</span>
          <input data-testid="delivery-share-link" :value="shareLink" readonly @focus="$event.target.select()" />
        </label>
        <p v-else-if="sharedDeliveryGalleryEnabled" class="delivery-share-hint">{{ tr('发布成功后会生成可跨设备访问的客户链接。', 'Publish the gallery to create a client link that works on other devices.', '公開すると別の端末からも開けるリンクが作成されます。') }}</p>
        <p v-else class="delivery-share-hint">{{ tr('当前使用本地存储，链接只能在保存这些文件的同一浏览器中打开。', 'This gallery uses local storage, so its link only works in the browser that holds the files.', '現在はローカル保存です。リンクはファイルを保存した同じブラウザーでのみ開けます。') }}</p>
        <p v-if="delivery.deliverables.length && !hasFinalFile" class="delivery-share-hint" data-testid="delivery-final-required">{{ tr('请先将至少一件作品标记为最终版本，再发布客户交付页面。', 'Mark at least one artwork as the final version before publishing the client delivery page.', 'クライアントへの納品ページを公開する前に、少なくとも1点を最終版としてマークしてください。') }}</p>
        <p v-if="sharedDeliveryGalleryEnabled" class="delivery-share-hint" :class="{ 'delivery-size-warning': deliveryRequestTooLarge }" data-testid="delivery-size-limit">
          {{ deliveryRequestTooLarge
            ? tr(`交付内容约 ${formatBytes(deliveryRequestBytes)}，超过 20 MiB 单次上限，请移除部分文件。`, `Delivery content is about ${formatBytes(deliveryRequestBytes)}, above the 20 MiB request limit. Remove some files.`, `納品内容は約 ${formatBytes(deliveryRequestBytes)} で、1回あたりの20 MiB制限を超えています。一部のファイルを外してください。`)
            : tr(`本次交付内容约 ${formatBytes(deliveryRequestBytes)}（共享服务单次上限 20 MiB）。`, `This delivery is about ${formatBytes(deliveryRequestBytes)} (20 MiB shared service limit).`, `今回の納品内容は約 ${formatBytes(deliveryRequestBytes)} です（共有サービスの1回あたりの上限は20 MiB）。`) }}
        </p>
        <button type="button" class="share-copy" :disabled="!shareLink" @click="copyLink">{{ tr('复制链接', 'Copy link', 'リンクをコピー') }}</button>
        <button data-testid="delivery-publish" type="button" class="publish-button" :disabled="!hasFinalFile || deliveryRequestTooLarge" @click="publish">{{ delivery.published && (!sharedDeliveryGalleryEnabled || delivery.shareToken) ? tr('更新交付画廊', 'Update delivery gallery', '納品画廊を更新') : tr('发布交付画廊', 'Publish delivery gallery', '納品画廊を公開') }} →</button>
        <RouterLink v-if="shareLink" data-testid="delivery-client-view" class="client-view-link" :to="{ name: 'delivery-gallery', params: { id: projectId }, query: delivery.shareToken ? { token: delivery.shareToken } : {} }">{{ tr('打开客户画廊', 'Open client gallery', 'クライアント画廊を開く') }} ↗</RouterLink>
      </div>
      <p v-if="notice" class="delivery-notice" role="status">{{ notice }}</p>
    </section>
    <WatermarkedPreviewDialog v-if="previewDialogOpen" :items="previewFiles" @close="previewDialogOpen = false" />
  </section>

  <section v-else class="delivery-missing container" role="status">
    <h1>{{ tr('找不到这个委托', 'Project not found', '依頼が見つかりません') }}</h1>
    <p>{{ tr('请从画室工作台打开交付编辑器。', 'Open the delivery editor from the artist workspace.', 'アトリエのワークスペースから納品エディターを開いてください。') }}</p>
    <RouterLink to="/commission-inbox">{{ tr('返回工作台', 'Back to workspace', 'ワークスペースに戻る') }} →</RouterLink>
  </section>
</template>

<style scoped>
.delivery-editor { display: grid; gap: 1.2rem; padding: clamp(1.6rem, 4vw, 3.8rem) 0 5rem; }
.delivery-heading, .delivery-section-heading, .delivery-share { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.delivery-heading { align-items: end; margin-bottom: .35rem; }
.delivery-kicker { color: var(--c-primary-deep); font-size: .68rem; font-weight: 900; letter-spacing: .15em; }
.delivery-heading h1 { margin: .35rem 0; font-size: clamp(2rem, 5vw, 3.15rem); }
.delivery-heading p, .delivery-help, .delivery-share-copy p { margin: .2rem 0 0; color: var(--c-muted); }
.delivery-back, .client-view-link { color: var(--c-primary-deep); font-weight: 850; white-space: nowrap; }
.delivery-project, .delivery-files, .selected-deliverables, .delivery-share { padding: clamp(1rem, 2.8vw, 1.55rem); }
.delivery-project { display: grid; grid-template-columns: minmax(0, 1fr) minmax(220px, .75fr); gap: 1rem; align-items: end; }
.delivery-project h2 { margin: .32rem 0 0; font-size: 1.15rem; }
.delivery-note-field { grid-column: 1 / -1; }
.delivery-readonly-summary { margin: 0 0 1rem; padding: .85rem 1rem; border-radius: 14px; background: var(--c-secondary-soft); color: var(--c-text); font-size: .84rem; line-height: 1.5; }
.delivery-title-field, .delivery-client-field, .delivery-date-field, .delivery-note-field, .delivery-quote-field, .deliverable-edit-content label, .delivery-share-controls label { display: grid; gap: .35rem; color: var(--c-muted); font-size: .79rem; font-weight: 850; }
.delivery-quote-field { grid-column: 1 / -1; }
.delivery-editor input:not([type="checkbox"]), .delivery-editor textarea, .delivery-editor select { width: 100%; min-width: 0; padding: .65rem .75rem; border: 1px solid var(--c-line); border-radius: 11px; outline-color: var(--c-primary); background: var(--c-bg); color: var(--c-text); font: inherit; font-weight: 600; }
.delivery-editor textarea { resize: vertical; }
.delivery-layout { display: grid; grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); gap: 1rem; align-items: start; }
.delivery-files, .selected-deliverables { min-width: 0; }
.delivery-section-heading { align-items: flex-start; }
.delivery-section-heading h2, .delivery-share h2 { margin: .3rem 0 0; font-size: 1.25rem; }
.delivery-share-hint { max-width: 26rem; margin: 0; color: var(--c-muted); font-size: .8rem; line-height: 1.5; }
.delivery-size-warning { color: #a33b32; font-weight: 850; }
.delivery-upload, .example-button, .preview-button, .share-copy, .publish-button { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: .55rem .85rem; border: 0; border-radius: 999px; background: var(--c-primary-soft); color: var(--c-primary-deep); font: inherit; font-size: .78rem; font-weight: 900; cursor: pointer; transition: transform .18s ease, filter .18s ease; }
.preview-export-action { min-height: 40px; padding: .55rem .85rem; border: 0; border-radius: 999px; background: var(--c-primary); color: #fff; font: inherit; font-size: .78rem; font-weight: 900; cursor: pointer; }
.preview-export-action:disabled { opacity: .55; cursor: not-allowed; }
.share-copy:disabled { opacity: .55; cursor: not-allowed; }
.delivery-upload:hover, .example-button:hover, .preview-button:not(:disabled):hover, .share-copy:hover, .publish-button:not(:disabled):hover { filter: brightness(.97); transform: translateY(-1px); }
.delivery-upload input { position: absolute; width: 1px; height: 1px; overflow: hidden; opacity: 0; pointer-events: none; }
.delivery-upload:focus-within { outline: 3px solid var(--c-primary); outline-offset: 3px; }
.delivery-help { font-size: .82rem; line-height: 1.5; }
.example-button { margin-top: .8rem; background: var(--c-bg-soft); color: var(--c-text); }
.available-file-list { display: grid; gap: .55rem; margin-top: .8rem; }
.available-file { display: grid; grid-template-columns: 20px 48px minmax(0, 1fr); gap: .6rem; align-items: center; min-width: 0; padding: .55rem; border: 1px solid var(--c-line); border-radius: 13px; cursor: pointer; }
.available-file input { width: 18px; height: 18px; accent-color: var(--c-primary-deep); }
.available-file img, .file-icon { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 9px; background: var(--c-bg-soft); object-fit: cover; color: var(--c-primary-deep); font-size: 1.25rem; }
.available-file-name, .available-file-name strong, .available-file-name small { display: block; min-width: 0; overflow-wrap: anywhere; }
.available-file-name strong { font-size: .8rem; }
.available-file-name small, .deliverable-file-heading small { margin-top: .2rem; color: var(--c-muted); font-size: .72rem; }
.delivery-empty-files { display: grid; min-height: 124px; place-items: center; padding: 1rem; margin: .8rem 0 0; border: 1px dashed var(--c-line); border-radius: 13px; color: var(--c-muted); font-size: .86rem; text-align: center; }
.preview-button { flex: 0 0 auto; background: var(--c-secondary-soft, var(--c-bg-soft)); scroll-margin-top: 140px; }
.preview-button:disabled, .publish-button:disabled { cursor: not-allowed; opacity: .55; }
.deliverable-edit-card { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: .8rem; padding: .75rem 0; border-bottom: 1px solid var(--c-line); }
.deliverable-edit-card:first-of-type { margin-top: .3rem; }
.deliverable-edit-card:last-child { padding-bottom: 0; border-bottom: 0; }
.deliverable-thumb { width: 96px; height: 100%; max-height: 210px; min-height: 102px; border-radius: 11px; background: var(--c-bg-soft); object-fit: cover; }
.deliverable-edit-content { display: grid; min-width: 0; gap: .55rem; }
.deliverable-file-heading { display: flex; justify-content: space-between; align-items: flex-start; gap: .5rem; min-width: 0; }
.deliverable-file-heading > div:first-child { display: grid; min-width: 0; overflow-wrap: anywhere; font-size: .78rem; }
.deliverable-order-actions { display: flex; flex: 0 0 auto; gap: .22rem; }
.deliverable-order-actions button { width: 28px; height: 28px; border: 1px solid var(--c-line); border-radius: 50%; background: var(--c-bg); color: var(--c-text); font: inherit; font-weight: 900; cursor: pointer; }
.deliverable-order-actions button:disabled { opacity: .4; cursor: default; }
.deliverable-edit-content label { font-size: .72rem; }
.deliverable-edit-content input, .deliverable-edit-content textarea { padding: .5rem .6rem; font-size: .82rem; }
.deliverable-edit-content .deliverable-final-toggle { display: flex; align-items: center; gap: .45rem; color: var(--c-text); cursor: pointer; }
.deliverable-edit-content .deliverable-final-toggle input { width: 1rem; height: 1rem; padding: 0; margin: 0; accent-color: var(--c-primary); }
.delivery-share { align-items: flex-start; flex-wrap: wrap; }
.delivery-share-copy { flex: 1 1 260px; }
.delivery-share-copy p { max-width: 480px; font-size: .85rem; line-height: 1.5; }
.delivery-share-controls { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem; align-items: end; flex: 1 1 380px; }
.delivery-share-controls label { grid-column: 1 / -1; }
.delivery-share-controls input { font-size: .8rem; }
.publish-button { background: var(--c-primary); color: #fff; }
.client-view-link { align-self: center; font-size: .82rem; }
.delivery-notice { flex: 1 1 100%; margin: 0; color: var(--c-primary-deep); font-size: .83rem; font-weight: 850; }
.delivery-missing { padding: 4rem 0; }
.delivery-missing p { color: var(--c-muted); }
@media (max-width: 760px) {
  .delivery-heading { align-items: flex-start; flex-direction: column; }
  .delivery-layout { grid-template-columns: minmax(0, 1fr); }
  .delivery-share { display: grid; }
  .delivery-share-controls { width: 100%; grid-template-columns: minmax(0, 1fr); }
  .delivery-share-controls label { grid-column: auto; }
  .client-view-link { justify-self: start; }
}
@media (max-width: 480px) {
  .delivery-project { grid-template-columns: minmax(0, 1fr); }
  .delivery-note-field { grid-column: auto; }
  .delivery-section-heading { flex-direction: column; }
  .delivery-section-heading .preview-button { align-self: start; }
  .deliverable-edit-card { grid-template-columns: 68px minmax(0, 1fr); gap: .55rem; }
  .deliverable-thumb { width: 68px; min-height: 90px; }
  .deliverable-order-actions button { width: 25px; height: 25px; }
}
</style>
