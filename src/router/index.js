import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  { path: '/', name: 'home', component: () => import('../views/HomeView.vue'), meta: { title: '首页', desc: '饿饿 Momo 的云端画室 —— 二次元插画师的个人博客与作品集' } },
  { path: '/works', name: 'works', component: () => import('../views/WorksView.vue'), meta: { title: '作品集', desc: '饿饿的插画作品集：樱花梦境、展会复制原画与近期练习' } },
  { path: '/blog', name: 'blog', component: () => import('../views/BlogView.vue'), meta: { title: '手帐博客', desc: '饿饿的手帐博客：绘画日常、工具开箱与展会记录' } },
  { path: '/blog/:id', name: 'blog-detail', component: () => import('../views/BlogDetailView.vue'), meta: { title: '博客正文' } },
  { path: '/about', name: 'about', component: () => import('../views/AboutView.vue'), meta: { title: '关于饿饿', desc: '关于二次元插画师饿饿 Momo：创作理念与联系方式' } },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('../views/NotFoundView.vue'), meta: { title: '页面走丢了' } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    return { top: 0 }
  },
})

const DEFAULT_DESC = '饿饿 Momo 的云端画室 —— 二次元插画师的个人博客与作品集'

router.afterEach((to) => {
  document.title = to.meta.title
    ? `${to.meta.title} | 饿饿的云端画室`
    : '饿饿的云端画室 | Momo\'s Atelier'
  // 按路由更新 meta description
  const meta = document.querySelector('meta[name="description"]')
  if (meta) meta.setAttribute('content', to.meta.desc || DEFAULT_DESC)
})

export default router
