import { watchEffect } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { tr } from '../i18n.js'

export const routes = [
  { path: '/', name: 'home', component: () => import('../views/HomeView.vue'), meta: { labels: ['首页', 'Home', 'ホーム'] } },
  { path: '/works', name: 'works', component: () => import('../views/WorksView.vue'), meta: { labels: ['作品集', 'Works', '作品集'] } },
  { path: '/works/:id/edit', name: 'work-editor', component: () => import('../features/work-duplication/WorkEditorView.vue'), meta: { labels: ['编辑作品', 'Edit artwork', '作品を編集'] } },
  { path: '/favorites', name: 'favorites', component: () => import('../views/FavoritesView.vue'), meta: { labels: ['收藏夹', 'Favorites', 'お気に入り'] } },
  { path: '/artwork-palettes', name: 'artwork-palettes', component: () => import('../features/artwork-palettes/ArtworkPalettesView.vue'), meta: { labels: ['作品调色盘', 'Artwork palettes', '作品パレット'] } },
  { path: '/blog', name: 'blog', component: () => import('../views/BlogView.vue'), meta: { labels: ['手帐', 'Journal', '日記'] } },
  { path: '/blog/:id', name: 'blog-detail', component: () => import('../views/BlogDetailView.vue'), meta: { labels: ['手帐文章', 'Journal entry', '日記の記事'] } },
  { path: '/journal-editor/:id?', name: 'journal-editor', component: () => import('../views/JournalEditorView.vue'), meta: { labels: ['手帐编辑器', 'Journal editor', '日記エディター'] } },
  { path: '/commission', name: 'commission', component: () => import('../views/CommissionBriefView.vue'), meta: { labels: ['委托需求', 'Commission brief', '依頼ブリーフ'] } },
  { path: '/commission-inbox', name: 'commission-inbox', component: () => import('../views/CommissionInboxView.vue'), meta: { labels: ['委托工作台', 'Commission workspace', '依頼ワークスペース'] } },
  { path: '/commission-calendar', name: 'commission-calendar', component: () => import('../features/commission-calendar/CommissionDeliveryCalendarView.vue'), meta: { labels: ['委托交付日历', 'Commission delivery calendar', '依頼納期カレンダー'] } },
  { path: '/commission-intake/:token', name: 'commission-intake', component: () => import('../features/commission-intake/IntakeForm.vue'), meta: { labels: ['委托需求收集', 'Commission intake', '依頼内容の聞き取り'] } },
  { path: '/commission-quotes/:id', name: 'commission-quote-editor', component: () => import('../features/commission-quotes/QuoteEditorView.vue'), meta: { labels: ['委托报价', 'Commission quote', '依頼の見積もり'] } },
  { path: '/commission-quotes/:id/print/:versionId', name: 'commission-quote-print', component: () => import('../features/commission-quotes/QuotePrintView.vue'), meta: { labels: ['报价单', 'Quote', '見積書'] } },
  { path: '/commission-approvals/:token', name: 'commission-approval', component: () => import('../features/commission-approvals/CustomerApprovalView.vue'), meta: { labels: ['委托方案确认', 'Commission approval', '依頼内容の確認'] } },
  { path: '/commission-payments/:id', name: 'commission-payments', component: () => import('../features/commission-payments/CommissionPaymentsView.vue'), meta: { labels: ['委托收款记录', 'Commission payments', '依頼の入金記録'] } },
  { path: '/commission-payments/:id/print', name: 'commission-payments-print', component: () => import('../features/commission-payments/PaymentPrintView.vue'), meta: { labels: ['收款记录', 'Payment record', '入金記録'] } },
  { path: '/commission-invoices/:id', name: 'commission-invoice-editor', component: () => import('../features/commission-invoice/CommissionInvoiceView.vue'), meta: { labels: ['委托收款单', 'Commission invoice', '依頼の請求書'] } },
  { path: '/commission-invoices/:id/print', name: 'commission-invoice-print', component: () => import('../features/commission-invoice/InvoicePrintView.vue'), meta: { labels: ['收款单打印版', 'Commission invoice print view', '依頼の請求書印刷'] } },
  { path: '/commission-progress/:id', name: 'commission-progress', component: () => import('../features/commission-builder/CommissionProgressPage.vue'), meta: { labels: ['委托进度', 'Commission progress', '依頼の進捗'] } },
  { path: '/client-portal/:id', name: 'client-portal', component: () => import('../features/client-portal/ClientPortalView.vue'), meta: { labels: ['客户委托页面', 'Client commission portal', '依頼者ポータル'] } },
  { path: '/delivery-editor/:id', name: 'delivery-editor', component: () => import('../features/delivery-gallery/DeliveryEditorView.vue'), meta: { labels: ['交付作品编辑器', 'Delivery editor', '納品エディター'] } },
  { path: '/proof-gallery-editor/:id', name: 'proof-gallery-editor', component: () => import('../features/client-proof-gallery/ProofGalleryEditorView.vue'), meta: { labels: ['创建校稿画廊', '创建校稿画廊', '创建校稿画廊'] } },
  { path: '/proof-gallery/:token', name: 'client-proof-gallery', component: () => import('../features/client-proof-gallery/ClientProofGalleryView.vue'), meta: { labels: ['客户校稿画廊', '客户校稿画廊', '客户校稿画廊'] } },
  { path: '/delivery/:id', name: 'delivery-gallery', component: () => import('../features/delivery-gallery/DeliveryGalleryView.vue'), meta: { labels: ['作品交付画廊', 'Artwork delivery', '作品納品ギャラリー'] } },
  { path: '/sketchbook', name: 'sketchbook', component: () => import('../views/SketchbookView.vue'), meta: { labels: ['画板', 'Sketchbook', 'お絵描き'] } },
  { path: '/artwork-review', name: 'artwork-review', component: () => import('../features/artwork-revisions/ArtworkReviewView.vue'), meta: { labels: ['作品审阅', 'Artwork Review', '作品レビュー'] } },
  { path: '/artwork-export', name: 'artwork-export', component: () => import('../features/artwork-export/ArtworkExportView.vue'), meta: { labels: ['作品预览导出', 'Artwork preview export', '作品プレビュー書き出し'] } },
  { path: '/contact-sheet', name: 'contact-sheet', component: () => import('../features/contact-sheets/ContactSheetView.vue'), meta: { labels: ['作品选图册', '作品选图册', '作品选图册'] } },
  { path: '/about', name: 'about', component: () => import('../views/AboutView.vue'), meta: { labels: ['关于饿饿', 'About Momo', 'モモについて'] } },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('../views/NotFoundView.vue'), meta: { labels: ['页面走丢了', 'Page not found', 'ページが見つかりません'] } },
]
export function guardRoute(to) {
  if (to.name === 'journal-editor' && to.params.id && !/^local-[a-z0-9-]+$/.test(to.params.id)) return { name: 'journal-editor', replace: true }
}
export function scrollBehavior(to, from, saved) {
  if (to.hash && ['delivery-gallery', 'client-proof-gallery'].includes(to.name)) return false
  if (to.hash) return { el: to.hash, top: 24 }
  if (saved) return saved
  if (to.path === from.path && to.name === 'works') return false
  return { top: 0 }
}
const router = createRouter({ history: createWebHashHistory(import.meta.env.BASE_URL), routes, scrollBehavior })
router.beforeEach(guardRoute)
watchEffect(() => {
  const label = router.currentRoute.value.meta.labels
  const brand = tr('饿饿的云端画室', 'Momo’s Atelier', 'モモのアトリエ')
  document.title = label ? tr(...label) + ' | ' + brand : brand
  document.querySelector('meta[name="description"]')?.setAttribute('content', tr('虚构插画师饿饿的画室、作品集与手帐。', 'The studio, gallery, and journal of fictional illustrator Momo.', '架空のイラストレーター、モモのアトリエ、作品集と日記。'))
})
export default router
