<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import { getProjectFiles } from '../delivery-gallery/store.js'
import {
  createProofGallery,
  getProofGalleryByProject,
} from './store.js'
import {
  createSharedProofGallery,
  fetchSharedProofGallery,
  SHARED_PROOF_GALLERY_MAX_REQUEST_BYTES,
  sharedProofGalleriesEnabled,
  updateSharedProofGallery,
} from './api.js'

const route = useRoute()
const projectId = String(route.params.id || '')
const project = computed(() => briefs.find(brief => brief.id === projectId) || null)
const availableFiles = ref(getProjectFiles(projectId).filter(file => file.type.startsWith('image/') && file.dataUrl))
const gallery = ref(getProofGalleryByProject(projectId))
const title = ref(gallery.value?.title || (project.value ? `${project.value.clientName} 的校稿画廊` : '校稿画廊'))
const selectedIds = ref(new Set(gallery.value?.files.map(file => file.id) || []))
const busy = ref(false)
const message = ref('')
const error = ref('')

const selectedFiles = computed(() => availableFiles.value.filter(file => selectedIds.value.has(file.id)))
const shareLink = computed(() => gallery.value
  ? `${window.location.origin}${window.location.pathname}#/proof-gallery/${encodeURIComponent(gallery.value.token)}`
  : '')
const requestTooLarge = computed(() => sharedProofGalleriesEnabled && new Blob([JSON.stringify(payload())]).size > SHARED_PROOF_GALLERY_MAX_REQUEST_BYTES)

function payload() {
  return {
    projectId,
    title: title.value.trim(),
    files: selectedFiles.value.map(({ id, name, type, size, dataUrl, versionLabel, createdAt }) => ({
      id, name, type, size, dataUrl, versionLabel, createdAt,
    })),
  }
}

function toggleFile(fileId, checked) {
  const next = new Set(selectedIds.value)
  if (checked) next.add(fileId)
  else next.delete(fileId)
  selectedIds.value = next
  error.value = ''
}

onMounted(async () => {
  if (!gallery.value?.editorKey || !sharedProofGalleriesEnabled) return
  try {
    const latest = await fetchSharedProofGallery(gallery.value.token)
    gallery.value = { ...latest, editorKey: gallery.value.editorKey }
    title.value = latest.title
    selectedIds.value = new Set(latest.files.map(file => file.id))
  } catch (cause) {
    error.value = `无法读取已发布画廊：${cause.message}`
  }
})

async function saveGallery() {
  error.value = ''
  message.value = ''
  if (!selectedFiles.value.length) {
    error.value = '请至少选择一张作品。'
    return
  }
  if (requestTooLarge.value) {
    error.value = '所选作品超过共享服务单次 20 MiB 限制，请减少图片后再发布。'
    return
  }
  if (gallery.value?.editorKey && !sharedProofGalleriesEnabled) {
    error.value = '共享服务尚未配置，当前无法更新已发布的客户画廊。'
    return
  }

  busy.value = true
  try {
    const content = payload()
    if (sharedProofGalleriesEnabled) {
      if (gallery.value?.editorKey) {
        const saved = await updateSharedProofGallery(gallery.value.token, content, gallery.value.editorKey)
        gallery.value = createProofGallery({ ...saved, editorKey: gallery.value.editorKey })
      } else {
        const created = await createSharedProofGallery(content)
        gallery.value = createProofGallery(created)
      }
      message.value = '画廊已发布，客户可通过分享链接查看并选稿。'
    } else {
      gallery.value = createProofGallery({ ...content, token: gallery.value?.token })
      message.value = '画廊已保存在此浏览器。跨设备分享需要配置共享委托服务。'
    }
  } catch (cause) {
    error.value = `保存失败：${cause.message}`
  } finally {
    busy.value = false
  }
}

async function copyLink() {
  if (!shareLink.value) return
  try {
    await navigator.clipboard.writeText(shareLink.value)
    message.value = '分享链接已复制。'
  } catch {
    message.value = '请复制下方链接并发送给客户。'
  }
}
</script>

<template>
  <main v-if="project" class="proof-editor container" data-testid="proof-gallery-editor">
    <header class="proof-editor-heading">
      <div>
        <span class="proof-kicker">客户校稿</span>
        <h1>准备校稿画廊</h1>
        <p>从 {{ project.clientName }} 的委托作品中选择候选图，客户可以逐张反馈并选定成稿。</p>
      </div>
      <RouterLink class="proof-back" to="/commission-inbox">返回委托工作台 →</RouterLink>
    </header>

    <section class="proof-editor-info clay-card">
      <div>
        <span class="proof-kicker">当前委托</span>
        <h2>{{ project.clientName }} · {{ project.artworkType || '插画委托' }}</h2>
      </div>
      <label class="proof-title-field">
        <span>画廊标题</span>
        <input v-model="title" maxlength="160" data-testid="proof-gallery-title" />
      </label>
    </section>

    <section class="proof-file-section clay-card" aria-labelledby="proof-files-heading">
      <div class="proof-section-heading">
        <div>
          <span class="proof-kicker">委托作品附件</span>
          <h2 id="proof-files-heading">选择候选作品</h2>
        </div>
        <span>{{ selectedFiles.length }} 张已选</span>
      </div>

      <div v-if="availableFiles.length" class="proof-file-grid">
        <label v-for="file in availableFiles" :key="file.id" class="proof-file-card">
          <img :src="file.dataUrl" :alt="file.name" loading="lazy" />
          <span class="proof-file-details">
            <input
              type="checkbox"
              :checked="selectedIds.has(file.id)"
              :data-testid="`gallery-item-${file.id}`"
              @change="toggleFile(file.id, $event.target.checked)"
            />
            <span>{{ file.name }}</span>
          </span>
        </label>
      </div>
      <p v-else class="proof-empty">此委托还没有图片附件。请先返回工作台，在交付编辑器中添加作品文件。</p>
    </section>

    <div class="proof-editor-actions">
      <button class="proof-save" type="button" data-testid="proof-gallery-save" :disabled="busy || !availableFiles.length" @click="saveGallery">
        {{ busy ? '正在保存…' : gallery ? '保存并更新画廊' : '生成客户画廊' }}
      </button>
      <p v-if="sharedProofGalleriesEnabled" class="proof-sharing-note">发布后客户可在其他设备打开链接。</p>
      <p v-else class="proof-sharing-note">当前仅保存在此浏览器，跨设备分享需要配置共享委托服务。</p>
      <p v-if="error" class="proof-error" role="alert">{{ error }}</p>
      <p v-if="message" class="proof-message" role="status">{{ message }}</p>
    </div>

    <section v-if="gallery" class="proof-share clay-card" aria-label="客户分享链接">
      <label for="proof-gallery-share-link">客户浏览链接</label>
      <div class="proof-share-controls">
        <input id="proof-gallery-share-link" data-testid="proof-gallery-share-link" :value="shareLink" readonly @focus="$event.target.select()" />
        <button type="button" @click="copyLink">复制链接</button>
      </div>
    </section>
  </main>
  <main v-else class="container proof-missing">
    <h1>找不到这项委托</h1>
    <RouterLink to="/commission-inbox">返回委托工作台</RouterLink>
  </main>
</template>

<style scoped>
.proof-editor { display: grid; gap: 1rem; padding-block: 2.5rem 4rem; }
.proof-editor-heading, .proof-section-heading { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.proof-editor-heading h1 { margin: .3rem 0; font-size: clamp(1.7rem, 4vw, 2.7rem); }
.proof-editor-heading p, .proof-sharing-note, .proof-empty { color: var(--c-muted); }
.proof-editor-heading p { margin: .35rem 0 0; }
.proof-kicker { color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; letter-spacing: .08em; }
.proof-back { color: var(--c-text); font-weight: 800; text-decoration: none; }
.proof-editor-info { display: grid; gap: 1rem; }
.proof-editor-info h2 { margin: .35rem 0 0; font-size: 1.05rem; }
.proof-title-field { display: grid; gap: .4rem; max-width: 38rem; font-size: .85rem; font-weight: 800; }
.proof-title-field input, .proof-share input { width: 100%; min-height: 44px; padding: .65rem .8rem; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-card); color: var(--c-text); }
.proof-file-section { display: grid; gap: 1rem; }
.proof-section-heading h2 { margin: .3rem 0 0; font-size: 1.2rem; }
.proof-section-heading > span { color: var(--c-muted); font-size: .85rem; font-weight: 800; }
.proof-file-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 190px), 1fr)); gap: .9rem; }
.proof-file-card { overflow: hidden; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-card); cursor: pointer; }
.proof-file-card img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: var(--c-bg-soft); }
.proof-file-details { display: flex; align-items: center; gap: .55rem; min-height: 48px; padding: .55rem .7rem; font-size: .8rem; font-weight: 800; overflow-wrap: anywhere; }
.proof-file-details input { width: 18px; height: 18px; flex: 0 0 auto; accent-color: var(--c-primary); }
.proof-empty { margin: 0; }
.proof-editor-actions { display: flex; align-items: center; flex-wrap: wrap; gap: .7rem 1rem; }
.proof-save, .proof-share button { min-height: 44px; padding: .65rem 1.1rem; border: 0; border-radius: 999px; background: var(--c-primary); color: #fff; font-weight: 900; cursor: pointer; }
.proof-save:disabled { opacity: .55; cursor: wait; }
.proof-sharing-note, .proof-error, .proof-message { margin: 0; font-size: .82rem; }
.proof-error { color: var(--c-primary-deep); font-weight: 800; }
.proof-message { color: var(--c-text); font-weight: 800; }
.proof-share { display: grid; gap: .6rem; }
.proof-share > label { font-size: .85rem; font-weight: 900; }
.proof-share-controls { display: flex; gap: .6rem; }
.proof-share-controls button { flex: 0 0 auto; }
.proof-missing { padding-block: 4rem; }
@media (max-width: 640px) {
  .proof-editor-heading, .proof-section-heading { align-items: flex-start; flex-direction: column; }
  .proof-share-controls { align-items: stretch; flex-direction: column; }
}
</style>
