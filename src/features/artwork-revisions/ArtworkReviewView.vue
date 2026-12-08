<script setup>
import { computed, ref, watch } from 'vue'
import { briefs } from '../commission-builder/store.js'
import RevisionPinBoard from '../image-pin-feedback-ui/RevisionPinBoard.vue'
import { getRevisionReview, addArtworkVersion, addRevisionRequest, setRevisionStatus } from '../image-pin-feedback/store.js'
import { tr } from '../../i18n.js'
import { BOARD_KEY } from './board.js'

const selectedBriefId = ref(briefs[0]?.id || '')
const selectedBrief = computed(() => briefs.find((brief) => brief.id === selectedBriefId.value) || null)

function migrateLinkedBoard(briefId) {
  if (!briefId || getRevisionReview(briefId).versions.length) return
  try {
    const legacy = JSON.parse(localStorage.getItem(BOARD_KEY) || 'null')
    if (legacy?.briefId !== briefId || !legacy.image?.dataUrl) return
    let review = addArtworkVersion(briefId, {
      id: 'legacy-artwork-version',
      label: legacy.image.name || tr('原有版本', 'Original version', '以前のバージョン'),
      image: legacy.image,
    })
    const versionId = review.versions[0]?.id
    for (const request of legacy.requests || []) {
      review = addRevisionRequest(briefId, versionId, request.x, request.y, request.note || tr('尚未添加说明', 'No comment', 'コメントなし'), tr('艺术家', 'Artist', 'アーティスト'))
      const migrated = review.requests.at(-1)
      if (request.status === 'addressed' && migrated) review = setRevisionStatus(briefId, migrated.id, 'resolved')
    }
  } catch {
    // An unavailable or malformed legacy board does not affect project review.
  }
}

watch(selectedBriefId, migrateLinkedBoard, { immediate: true })
</script>

<template>
  <div class="container artwork-review">
    <header class="section-head review-heading">
      <span class="jp">{{ tr('项目审阅', 'PROJECT REVIEW', 'プロジェクトレビュー') }}</span>
      <h1>{{ tr('作品修改审阅', 'Artwork revision review', '作品修正レビュー') }}</h1>
      <svg class="squiggle" viewBox="0 0 120 12" aria-hidden="true"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8"/></svg>
      <p>{{ tr('选择一个现有委托，管理作品版本和客户反馈。', 'Choose an existing commission to manage artwork versions and client feedback.', '既存の依頼を選択して作品バージョンとフィードバックを管理します。') }}</p>
    </header>

    <section class="project-picker clay-card" aria-label="Project review">
      <label for="revision-project">{{ tr('项目', 'Project', 'プロジェクト') }}</label>
      <select id="revision-project" data-testid="revision-project-select" v-model="selectedBriefId">
        <option value="">{{ tr('选择委托', 'Choose a commission', '依頼を選択') }}</option>
        <option v-for="brief in briefs" :key="brief.id" :value="brief.id">{{ brief.clientName || brief.name }} · {{ brief.id.slice(-8) }}</option>
      </select>
      <p v-if="!briefs.length" class="empty-project">{{ tr('客户提交委托后，项目审阅就会显示在这里。', 'Project reviews appear here when a client submits a commission.', 'クライアントが依頼を送信すると、ここにプロジェクトレビューが表示されます。') }}</p>
    </section>

    <RevisionPinBoard
      v-if="selectedBrief"
      :brief-id="selectedBrief.id"
      :author="tr('艺术家', 'Artist', 'アーティスト')"
      :project-label="selectedBrief.clientName || selectedBrief.name || selectedBrief.id"
      artist-view
    />
  </div>
</template>

<style scoped>
.artwork-review { display: grid; gap: 1rem; padding: 46px 0 76px; }
.review-heading { margin-bottom: .3rem; }
.review-heading h1 { font-size: clamp(2rem, 5vw, 3.1rem); }
.review-heading p { max-width: 680px; margin: 10px auto 0; }
.project-picker { display: grid; grid-template-columns: auto minmax(220px, 1fr); align-items: center; gap: .65rem 1rem; padding: 1rem; }
.project-picker label { font-size: .85rem; font-weight: 900; }
.project-picker select { min-height: 42px; padding: .55rem .75rem; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-card); color: var(--c-text); font: inherit; }
.empty-project { grid-column: 1 / -1; color: var(--c-muted); font-size: .85rem; }
@media (max-width: 520px) { .artwork-review { padding-top: 30px; } .project-picker { grid-template-columns: 1fr; } }
</style>
