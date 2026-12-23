<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { locale, tr } from '../../i18n.js'
import { briefs } from '../commission-builder/store.js'
import { createCommissionCalendarIcs, getCalendarDayKey, getCalendarMonthDays, getCommissionCalendarEntries } from './model.js'

const today = ref(new Date())
const currentMonth = ref(new Date(today.value.getFullYear(), today.value.getMonth(), 1))
const selectedIds = ref([])
const downloadMessage = ref('')
const entries = computed(() => getCommissionCalendarEntries(briefs, today.value))
const dayCells = computed(() => getCalendarMonthDays(currentMonth.value, entries.value, today.value))
const upcomingEntries = computed(() => entries.value.filter(entry => entry.status === 'upcoming'))
const overdueEntries = computed(() => entries.value.filter(entry => entry.status === 'overdue'))
const monthLabel = computed(() => new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'long' }).format(currentMonth.value))
const selectedCount = computed(() => selectedIds.value.length)

const weekdays = computed(() => [
  tr('周一', 'Mon', '月'),
  tr('周二', 'Tue', '火'),
  tr('周三', 'Wed', '水'),
  tr('周四', 'Thu', '木'),
  tr('周五', 'Fri', '金'),
  tr('周六', 'Sat', '土'),
  tr('周日', 'Sun', '日'),
])

let todayTimer

function refreshToday() {
  today.value = new Date()
  clearTimeout(todayTimer)
  const nextMidnight = new Date(today.value.getFullYear(), today.value.getMonth(), today.value.getDate() + 1)
  todayTimer = window.setTimeout(refreshToday, nextMidnight.getTime() - today.value.getTime())
}

onMounted(() => {
  refreshToday()
  window.addEventListener('focus', refreshToday)
})

onUnmounted(() => {
  clearTimeout(todayTimer)
  window.removeEventListener('focus', refreshToday)
})

function statusLabel(status) {
  return ({
    overdue: tr('已逾期', 'Overdue', '期限超過'),
    upcoming: tr('7 日内临近', 'Due within 7 days', '7日以内'),
    scheduled: tr('已排期', 'Scheduled', '予定済み'),
    completed: tr('已完成', 'Completed', '完了'),
  })[status]
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`)
  return new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date)
}

function dayLabel(day) {
  if (!day.entries.length) return day.key
  return `${day.key}${tr(`，${day.entries.length} 项委托`, `, ${day.entries.length} commissions`, `、依頼${day.entries.length}件`)}`
}

function moveMonth(amount) {
  currentMonth.value = new Date(currentMonth.value.getFullYear(), currentMonth.value.getMonth() + amount, 1)
}

function goToToday() {
  currentMonth.value = new Date(today.value.getFullYear(), today.value.getMonth(), 1)
}

function exportSelected() {
  if (!selectedIds.value.length) return

  const content = createCommissionCalendarIcs(entries.value, selectedIds.value)
  const objectUrl = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = `委托交付日程-${getCalendarDayKey(today.value)}.ics`
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  downloadMessage.value = tr('已导出所选委托的交付日程。', 'Selected commission dates were exported.', '選択した納期をエクスポートしました。')
}
</script>

<template>
  <section class="calendar-page container" data-testid="commission-delivery-calendar">
    <header class="calendar-heading">
      <div>
        <span class="calendar-kicker">{{ tr('画室管理', 'ARTIST WORKSPACE', 'アトリエ管理') }}</span>
        <h1>{{ tr('委托交付日历', 'Commission delivery calendar', '依頼納期カレンダー') }}</h1>
        <p>{{ tr('按交付日期查看委托。此画室日历使用现有委托记录，不会改变客户进度页内容。', 'Browse commissions by delivery date. This studio calendar uses existing records and does not change the client progress page.', '納期ごとに依頼を確認できます。既存の記録を使い、依頼者向け進捗ページの内容は変更しません。') }}</p>
      </div>
      <RouterLink class="btn-pill" to="/commission-inbox">{{ tr('返回委托工作台', 'Back to commission workspace', '依頼ワークスペースへ戻る') }} →</RouterLink>
    </header>

    <section class="deadline-summary" :aria-label="tr('交付提醒', 'Delivery reminders', '納期のお知らせ')">
      <article class="deadline-summary-card overdue-summary" data-testid="calendar-overdue-summary">
        <span class="summary-count">{{ overdueEntries.length }}</span>
        <div>
          <h2>{{ tr('逾期委托', 'Overdue', '期限超過') }}</h2>
          <p>{{ tr('交付日期已过且尚未完成', 'Past the delivery date and not completed', '納期を過ぎ、未完了') }}</p>
        </div>
      </article>
      <article class="deadline-summary-card upcoming-summary" data-testid="calendar-upcoming-summary">
        <span class="summary-count">{{ upcomingEntries.length }}</span>
        <div>
          <h2>{{ tr('临近交付', 'Due soon', '納期が近い') }}</h2>
          <p>{{ tr('今天起 7 日内到期', 'Due today or within the next 7 days', '今日から7日以内') }}</p>
        </div>
      </article>
    </section>

    <section v-if="overdueEntries.length || upcomingEntries.length" class="urgent-list clay-card" aria-labelledby="urgent-list-title">
      <h2 id="urgent-list-title">{{ tr('需要留意', 'Needs attention', '確認が必要') }}</h2>
      <ul>
        <li v-for="entry in [...overdueEntries, ...upcomingEntries]" :key="entry.id" :class="`urgent-${entry.status}`">
          <span class="urgent-status">{{ statusLabel(entry.status) }}</span>
          <strong>{{ entry.clientName }}</strong>
          <time :datetime="entry.deliveryDate">{{ formatDate(entry.deliveryDate) }}</time>
        </li>
      </ul>
    </section>

    <section class="month-calendar clay-card" aria-labelledby="month-calendar-title">
      <div class="month-heading">
        <div>
          <span class="calendar-kicker">{{ tr('交付日期', 'DELIVERY DATES', '納期') }}</span>
          <h2 id="month-calendar-title">{{ monthLabel }}</h2>
        </div>
        <div class="month-controls">
          <button type="button" data-testid="calendar-today" @click="goToToday">{{ tr('本月', 'This month', '今月') }}</button>
          <button type="button" data-testid="calendar-prev-month" :aria-label="tr('上个月', 'Previous month', '前月')" @click="moveMonth(-1)">←</button>
          <button type="button" data-testid="calendar-next-month" :aria-label="tr('下个月', 'Next month', '翌月')" @click="moveMonth(1)">→</button>
        </div>
      </div>
      <div class="month-grid" role="grid" :aria-label="monthLabel">
        <div v-for="weekday in weekdays" :key="weekday" class="weekday-cell" role="columnheader">{{ weekday }}</div>
        <div
          v-for="day in dayCells"
          :key="day.key"
          class="day-cell"
          :class="{ 'outside-month': !day.inMonth, 'today-cell': day.isToday }"
          role="gridcell"
          :aria-label="dayLabel(day)"
          :data-date="day.key"
        >
          <span class="day-number" :class="{ 'today-number': day.isToday }">{{ day.day }}</span>
          <ul v-if="day.entries.length" class="day-entry-list">
            <li v-for="entry in day.entries" :key="entry.id" :class="`day-entry-${entry.status}`" :title="`${entry.clientName} · ${statusLabel(entry.status)}`">
              <span class="entry-dot" aria-hidden="true"></span>
              <span class="entry-name">{{ entry.clientName }}</span>
              <span class="entry-status">{{ statusLabel(entry.status) }}</span>
            </li>
          </ul>
        </div>
      </div>
      <p class="calendar-legend">
        <span><i class="legend-dot legend-upcoming"></i>{{ tr('7 日内临近', 'Due within 7 days', '7日以内') }}</span>
        <span><i class="legend-dot legend-overdue"></i>{{ tr('已逾期', 'Overdue', '期限超過') }}</span>
        <span><i class="legend-dot legend-completed"></i>{{ tr('已完成', 'Completed', '完了') }}</span>
      </p>
    </section>

    <section class="export-panel clay-card" aria-labelledby="export-title">
      <div class="export-heading">
        <div>
          <h2 id="export-title">{{ tr('导出交付日程', 'Export delivery dates', '納期をエクスポート') }}</h2>
          <p>{{ tr('勾选要导出的委托，生成可导入 Apple 日历、Google 日历等应用的 .ics 文件。文件包含委托名称、交付日期、事件标识和生成时间，不含邮箱、创意说明或内部备注。', 'Select commissions to create an .ics file for calendar apps. It includes commission names, delivery dates, event identifiers, and a creation timestamp—not email addresses, brief details, or internal notes.', 'エクスポートする依頼を選び、カレンダーアプリ用の .ics ファイルを作成します。依頼名、納期、イベント ID、生成時刻を含み、メールアドレス、依頼内容、内部メモは含みません。') }}</p>
        </div>
        <button class="btn-pill export-button" data-testid="calendar-export" type="button" :disabled="selectedCount === 0" @click="exportSelected">
          {{ tr('导出所选', 'Export selected', '選択分を出力') }}<span aria-hidden="true"> ({{ selectedCount }})</span>
        </button>
      </div>
      <p v-if="!entries.length" class="empty-calendar">{{ tr('还没有设置交付日期的委托。请先在委托工作台中为委托设置交付日期。', 'No commissions have a delivery date yet. Set dates in the commission workspace first.', '納期が設定された依頼はありません。先に依頼ワークスペースで納期を設定してください。') }}</p>
      <ul v-else class="export-list">
        <li v-for="entry in entries" :key="entry.id">
          <label>
            <input v-model="selectedIds" type="checkbox" :value="entry.id" :aria-label="`${tr('选择导出', 'Select for export', 'エクスポートに選択')} ${entry.clientName}`" />
            <span class="export-client">{{ entry.clientName }}</span>
          </label>
          <time :datetime="entry.deliveryDate">{{ formatDate(entry.deliveryDate) }}</time>
          <span class="status-chip" :class="`status-${entry.status}`">{{ statusLabel(entry.status) }}</span>
        </li>
      </ul>
      <p v-if="downloadMessage" class="download-message" role="status" data-testid="calendar-download-status">{{ downloadMessage }}</p>
    </section>
  </section>
</template>

<style scoped>
.calendar-page { display: grid; gap: 1.35rem; padding: clamp(2rem, 5vw, 4rem) 0 5rem; }
.calendar-heading, .month-heading, .export-heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; }
.calendar-kicker { color: var(--c-primary-deep); font-size: .72rem; font-weight: 900; letter-spacing: .14em; }
.calendar-heading h1 { margin: .35rem 0; font-size: clamp(2rem, 5vw, 3rem); }
.calendar-heading p, .export-heading p { max-width: 52rem; color: var(--c-muted); }
.calendar-heading .btn-pill { flex: 0 0 auto; }
.deadline-summary { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .8rem; }
.deadline-summary-card { display: flex; align-items: center; gap: 1rem; padding: 1rem 1.15rem; border: 1px solid var(--c-line); border-radius: 18px; background: var(--c-card); }
.deadline-summary-card h2 { margin: 0; font-size: 1rem; }
.deadline-summary-card p { margin: .2rem 0 0; color: var(--c-muted); font-size: .82rem; }
.summary-count { display: grid; width: 2.8rem; height: 2.8rem; flex: 0 0 auto; place-items: center; border-radius: 50%; background: #f7e6e1; color: #a34236; font-size: 1.2rem; font-weight: 900; }
.upcoming-summary .summary-count { background: #fff0cd; color: #8a5e00; }
.urgent-list, .month-calendar, .export-panel { padding: clamp(1rem, 3vw, 1.5rem); }
.urgent-list h2, .export-heading h2 { margin: 0 0 .75rem; font-size: 1.2rem; }
.urgent-list ul, .export-list, .day-entry-list { margin: 0; padding: 0; list-style: none; }
.urgent-list ul { display: grid; gap: .5rem; }
.urgent-list li { display: flex; align-items: center; gap: .75rem; padding: .65rem .8rem; border-radius: 12px; background: #fff5ef; }
.urgent-list li.urgent-upcoming { background: #fffaf0; }
.urgent-status { color: #a34236; font-size: .78rem; font-weight: 900; }
.urgent-upcoming .urgent-status { color: #8a5e00; }
.urgent-list time { margin-left: auto; color: var(--c-muted); font-size: .84rem; }
.month-heading { margin-bottom: 1rem; }
.month-heading h2 { margin: .2rem 0 0; font-size: 1.5rem; }
.month-controls { display: flex; gap: .4rem; }
.month-controls button { min-width: 2.5rem; padding: .5rem .75rem; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-bg); color: var(--c-text); font: inherit; font-size: .85rem; font-weight: 800; cursor: pointer; }
.month-controls button:first-child { min-width: auto; }
.month-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); border: 1px solid var(--c-line); border-radius: 14px; overflow: hidden; }
.weekday-cell { padding: .6rem .35rem; background: var(--c-bg); color: var(--c-muted); text-align: center; font-size: .75rem; font-weight: 900; }
.day-cell { min-height: 6.3rem; min-width: 0; padding: .45rem; border-top: 1px solid var(--c-line); border-right: 1px solid var(--c-line); background: var(--c-card); }
.day-cell:nth-child(7n) { border-right: 0; }
.outside-month { background: color-mix(in srgb, var(--c-bg) 65%, var(--c-card)); }
.outside-month .day-number { color: var(--c-muted); opacity: .65; }
.today-cell { box-shadow: inset 0 0 0 2px var(--c-primary); }
.day-number { display: inline-grid; min-width: 1.55rem; height: 1.55rem; place-items: center; font-size: .8rem; font-weight: 800; }
.today-number { border-radius: 50%; background: var(--c-primary); color: white; }
.day-entry-list { display: grid; gap: .25rem; margin-top: .25rem; }
.day-entry-list li { display: flex; align-items: center; gap: .3rem; min-width: 0; color: var(--c-text); font-size: .68rem; }
.entry-dot, .legend-dot { width: .5rem; height: .5rem; flex: 0 0 auto; border-radius: 50%; background: #8c7bc0; }
.day-entry-upcoming .entry-dot, .legend-upcoming { background: #d39c27; }
.day-entry-overdue .entry-dot, .legend-overdue { background: #c44d40; }
.day-entry-completed .entry-dot, .legend-completed { background: #4a9b73; }
.entry-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.entry-status { display: none; }
.calendar-legend { display: flex; flex-wrap: wrap; gap: 1rem; margin: .9rem 0 0; color: var(--c-muted); font-size: .78rem; }
.calendar-legend span { display: inline-flex; align-items: center; gap: .35rem; }
.export-heading { align-items: center; }
.export-heading h2 { margin-bottom: .35rem; }
.export-heading p { margin: 0; font-size: .85rem; }
.export-button { flex: 0 0 auto; }
.export-button:disabled { cursor: not-allowed; opacity: .55; }
.empty-calendar { padding: 1rem; border-radius: 12px; background: var(--c-bg); color: var(--c-muted); }
.export-list { display: grid; gap: .2rem; margin-top: 1rem; }
.export-list li { display: flex; align-items: center; gap: .75rem; padding: .65rem .2rem; border-top: 1px solid var(--c-line); }
.export-list label { display: flex; align-items: center; gap: .6rem; min-width: 0; flex: 1; font-weight: 800; }
.export-list input { width: 1rem; height: 1rem; accent-color: var(--c-primary); }
.export-list time { color: var(--c-muted); font-size: .84rem; }
.status-chip { padding: .2rem .5rem; border-radius: 999px; background: #eeeaf7; color: #62528e; font-size: .7rem; font-weight: 800; white-space: nowrap; }
.status-upcoming { background: #fff0cd; color: #8a5e00; }
.status-overdue { background: #f7e6e1; color: #a34236; }
.status-completed { background: #e3f2e9; color: #34724f; }
.download-message { margin: .8rem 0 0; color: var(--c-primary-deep); font-weight: 800; }
@media (max-width: 680px) {
  .calendar-heading, .export-heading { align-items: start; flex-direction: column; }
  .deadline-summary { grid-template-columns: minmax(0, 1fr); }
  .day-cell { min-height: 4.6rem; padding: .3rem; }
  .day-entry-list li { gap: 0; }
  .entry-name { font-size: .58rem; }
  .export-list li { flex-wrap: wrap; }
  .export-list label { flex-basis: 100%; }
}
</style>
