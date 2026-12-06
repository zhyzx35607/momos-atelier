<script setup>
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { briefs } from '../commission-builder/store.js'
import { createZip, getDelivery } from './store.js'
import RevisionPinBoard from '../positioned-feedback/RevisionPinBoard.vue'
import { tr } from '../../i18n.js'

const route = useRoute()
const delivery = ref(null)
const notice = ref('')
const isPreview = computed(() => route.query.preview === '1')
const project = computed(() => briefs.find((brief) => brief.id === route.params.id) ?? null)
const visibleDelivery = computed(() => delivery.value && (delivery.value.published || isPreview.value) ? delivery.value : null)

function loadDelivery() {
  delivery.value = getDelivery(String(route.params.id ?? ''))
}

watch(() => route.params.id, loadDelivery, { immediate: true })

function formatBytes(value) {
  const size = Number(value) || 0
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

async function downloadOriginal(file) {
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
      <h1>{{ visibleDelivery.title }}</h1>
      <p v-if="project" class="gallery-client">{{ tr('为', 'Prepared for', '宛') }} {{ project.clientName }}</p>
      <p v-if="visibleDelivery.note" class="gallery-note">{{ visibleDelivery.note }}</p>
      <div v-if="isPreview" class="preview-banner" role="status">
        {{ tr('这是客户看到的画廊预览。', 'You are previewing the gallery as your client will see it.', 'クライアントに表示される画廊をプレビューしています。') }}
        <RouterLink :to="{ name: 'delivery-editor', params: { id: String(route.params.id) } }">{{ tr('返回编辑', 'Back to editing', '編集に戻る') }}</RouterLink>
      </div>
      <div class="gallery-download-all">
        <button data-testid="delivery-download-all" type="button" @click="downloadAll">{{ tr('下载全部作品', 'Download All ZIP', 'すべてを ZIP でダウンロード') }} ↓</button>
        <span>{{ tr(`${visibleDelivery.deliverables.length} 个文件`, `${visibleDelivery.deliverables.length} files`, `${visibleDelivery.deliverables.length} ファイル`) }}</span>
      </div>
    </header>

    <div class="gallery-items">
      <article v-for="(file, index) in visibleDelivery.deliverables" :key="file.id" class="gallery-item clay-card">
        <div class="gallery-artwork">
          <img v-if="file.type.startsWith('image/')" :src="file.dataUrl" :alt="file.title || file.name" />
          <div v-else class="non-image-artwork" aria-hidden="true">✧</div>
        </div>
        <div class="gallery-item-copy">
          <span class="gallery-number">{{ String(index + 1).padStart(2, '0') }}</span>
          <h2>{{ file.title || file.name }}</h2>
          <p class="gallery-filename">{{ file.name }} <span>· {{ formatBytes(file.size) }}</span></p>
          <p v-if="file.note" class="gallery-item-note">{{ file.note }}</p>
          <button class="original-download" data-testid="delivery-item-download" type="button" @click="downloadOriginal(file)">{{ tr('下载原文件', 'Download original', 'オリジナルをダウンロード') }} ↓</button>
        </div>
      </article>
    </div>
    <section v-if="project" class="gallery-revision-review" data-testid="client-revision-review" aria-label="Artwork revision review">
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
    <p>{{ tr('请检查链接，或联系艺术家获取交付画廊。', 'Check the link or contact the artist for the delivery gallery.', 'リンクを確認するか、アーティストに画廊をお問い合わせください。') }}</p>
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
.gallery-note { max-width: 620px; margin: .8rem auto; white-space: pre-wrap; line-height: 1.6; }
.preview-banner { display: inline-flex; align-items: center; gap: .55rem; margin: .5rem auto; padding: .45rem .8rem; border-radius: 999px; background: var(--c-secondary-soft); color: var(--c-text); font-size: .76rem; font-weight: 850; }
.preview-banner a { color: var(--c-primary-deep); white-space: nowrap; }
.gallery-download-all { display: flex; justify-content: center; align-items: center; gap: .8rem; margin-top: 1.4rem; }
.gallery-download-all button, .original-download { min-height: 44px; padding: .65rem 1.15rem; border: 0; border-radius: 999px; background: var(--c-primary); color: #fff; font: inherit; font-size: .82rem; font-weight: 900; cursor: pointer; transition: transform .18s ease, filter .18s ease; }
.gallery-download-all button:hover, .original-download:hover { filter: brightness(.97); transform: translateY(-1px); }
.gallery-download-all span { color: var(--c-muted); font-size: .78rem; font-weight: 800; }
.gallery-items { display: grid; gap: 1.1rem; }
.gallery-revision-review { margin-top: 2rem; }
.gallery-item { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(250px, .85fr); overflow: hidden; }
.gallery-artwork { display: grid; min-width: 0; min-height: 300px; place-items: center; padding: clamp(.7rem, 2vw, 1.2rem); background: var(--c-bg-soft); }
.gallery-artwork img { display: block; max-width: 100%; max-height: min(64vh, 660px); border-radius: 9px; object-fit: contain; }
.non-image-artwork { display: grid; width: 100%; min-height: 260px; place-items: center; border-radius: 12px; background: var(--c-card); color: var(--c-secondary); font-size: 4rem; }
.gallery-item-copy { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; min-width: 0; padding: clamp(1rem, 3vw, 2rem); }
.gallery-number { color: var(--c-primary-deep); font-family: var(--font-heading); font-size: .8rem; font-weight: 900; letter-spacing: .1em; }
.gallery-item-copy h2 { margin: .35rem 0; font-size: clamp(1.35rem, 3vw, 2rem); overflow-wrap: anywhere; }
.gallery-filename { margin: 0; color: var(--c-muted); font-size: .8rem; overflow-wrap: anywhere; }
.gallery-item-note { margin: 1rem 0; white-space: pre-wrap; line-height: 1.55; }
.original-download { margin-top: 1.2rem; background: var(--c-bg-soft); color: var(--c-primary-deep); }
.gallery-notice { text-align: center; color: var(--c-primary-deep); font-weight: 850; }
.gallery-footer { margin-top: 2rem; color: var(--c-muted); font-size: .78rem; text-align: center; }
.delivery-unavailable { max-width: 720px; min-height: 50vh; display: grid; align-content: center; justify-items: start; padding-top: 4rem; padding-bottom: 4rem; }
.delivery-unavailable h1 { margin: .45rem 0; font-size: clamp(2rem, 5vw, 3rem); }
.delivery-unavailable p { color: var(--c-muted); }
.delivery-unavailable a { color: var(--c-primary-deep); font-weight: 850; }
@media (max-width: 700px) {
  .gallery-item { grid-template-columns: minmax(0, 1fr); }
  .gallery-artwork { min-height: 230px; }
  .gallery-artwork img { max-height: 55vh; }
  .gallery-item-copy { padding: 1.1rem; }
}
@media (max-width: 400px) {
  .gallery-download-all { align-items: flex-start; flex-direction: column; }
  .gallery-download-all button { width: 100%; }
  .gallery-artwork { min-height: 190px; }
}
</style>
