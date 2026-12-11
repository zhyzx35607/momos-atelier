<script setup>
// 关于饿饿：蜿蜒时间线 + 游戏背包式装备卡 + SNS
import WorkArt from '../components/WorkArt.vue'

const TIMELINE = [
  { year: '2019', title: '第一支数位笔', text: '攒了三个月零花钱买下入门数位板，从此纸上的涂鸦搬进了屏幕里。' },
  { year: '2021', title: '开始接稿', text: '第一次收到稿费请全家吃了火锅，那天的毛肚格外香。' },
  { year: '2023', title: '「樱花梦境」系列', text: '最出圈的一套图诞生，也因此认识了好多同样爱画画的朋友。' },
  { year: '2025', title: '第一次摆摊', text: '把画室搬进了展会，见到了屏幕那头一直支持我的人。' },
  { year: '2026', title: '云端画室开张', text: '就是这个网站啦！以后请多多指教。' },
]

const GEAR = [
  { name: '数位屏', detail: '画布主战场', color: '#ffd1dc', icon: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-6v2h3v2H7v-2h3v-2H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z' },
  { name: '压感笔', detail: '第 3 代，贴着星星贴纸', color: '#c8b6e2', icon: 'M14.5 3.5l6 6L9 21H3v-6zM13 7l4 4' },
  { name: '绘画软件', detail: 'CSP + Procreate', color: '#a8d8ea', icon: 'M12 2a10 10 0 1 0 10 10c0-1.4-1.2-2.5-2.7-2.5h-2A2.3 2.3 0 0 1 15 7.2V5c0-1.6-1.3-3-3-3zm-5 9a1.6 1.6 0 1 1 0 3.2A1.6 1.6 0 0 1 7 11zm4-5a1.6 1.6 0 1 1 0 3.2A1.6 1.6 0 0 1 11 6zm6 2a1.6 1.6 0 1 1 0 3.2A1.6 1.6 0 0 1 17 8z' },
  { name: '年糕（猫）', detail: '监工兼暖手宝', color: '#fdbcb4', icon: 'M12 4c-1.2-1.5-3.5-2-5 0C5.5 5.5 6 8 7 9c-1.7 1.6-3 4-3 6.5C4 19.4 7.6 22 12 22s8-2.6 8-6.5c0-2.5-1.3-4.9-3-6.5 1-1 1.5-3.5 0-5-1.5-2-3.8-1.5-5 0z' },
  { name: '蜜桃汽水', detail: '赶稿限定燃料', color: '#b8e6c8', icon: 'M7 2h10v3l-1.5 1v13.5a2.5 2.5 0 0 1-2.5 2.5h-2a2.5 2.5 0 0 1-2.5-2.5V6L7 5z' },
  { name: '灵感歌单', detail: 'City Pop 循环中', color: '#fff1a8', icon: 'M9 3v10.3A3.5 3.5 0 1 0 11 16.7V7h6V3z' },
]
</script>

<template>
  <div class="about-page container">
    <!-- 自我介绍 -->
    <section class="intro">
      <div class="intro-text" v-reveal>
        <span class="jp-tag">わたしについて</span>
        <h1>关于饿饿</h1>
        <p class="lead">
          白天是普通上班族（划掉），晚上是住在云端的插画师。
          喜欢一切柔软的东西：猫肚皮、棉花糖、刚晒过的被子，
          以及把这些柔软画进图里的每一个瞬间。
        </p>
        <p class="lead">
          擅长日系赛璐璐与一点点厚涂，正在努力让笔下的世界越来越立体。
          梦想是出版一本属于自己的画集，以及在猫睡着的时候偷偷画它。
        </p>
      </div>
      <div class="intro-mascot" v-reveal="150">
        <div class="portrait-frame clay-card">
          <div class="portrait-art">
            <WorkArt :palette="['#ffd1dc', '#ff8fab', '#fff5f7', '#c8b6e2']" :seed="42" />
          </div>
          <p class="portrait-caption">自画像（想象版）· 真人正在画画没空拍照</p>
        </div>
      </div>
    </section>

    <!-- 蜿蜒时间线 -->
    <section class="section">
      <div class="section-head" v-reveal>
        <span class="jp">あゆみ</span>
        <h2>饿饿的画画编年史</h2>
        <svg class="squiggle" viewBox="0 0 120 12"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8"/></svg>
      </div>

      <div class="timeline">
        <svg class="timeline-path" viewBox="0 0 4 1000" preserveAspectRatio="none" aria-hidden="true">
          <path d="M2 0 V1000" stroke="var(--c-primary)" stroke-width="4" stroke-dasharray="10 12" stroke-linecap="round" fill="none"/>
        </svg>
        <div
          v-for="(t, i) in TIMELINE"
          :key="t.year"
          class="t-item"
          :class="{ right: i % 2 === 1 }"
          v-reveal="i * 80"
        >
          <div class="t-dot" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16"><path fill="#fff" d="M12 1c1 6.5 4.5 10 12 11-7.5 1-11 4.5-12 11-1-6.5-4.5-10-12-11C7.5 11 11 7.5 12 1z"/></svg>
          </div>
          <div class="t-card clay-card">
            <span class="t-year">{{ t.year }}</span>
            <h3>{{ t.title }}</h3>
            <p>{{ t.text }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 装备背包 -->
    <section class="section">
      <div class="section-head" v-reveal>
        <span class="jp">どうぐ</span>
        <h2>饿饿的装备背包</h2>
        <svg class="squiggle" viewBox="0 0 120 12"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8"/></svg>
      </div>

      <div class="gear-grid">
        <div
          v-for="(g, i) in GEAR"
          :key="g.name"
          class="gear-card clay-card"
          v-reveal="i * 70"
        >
          <div class="gear-icon" :style="{ background: g.color }">
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
              <path fill="#4a4458" :d="g.icon" />
            </svg>
          </div>
          <h3>{{ g.name }}</h3>
          <p>{{ g.detail }}</p>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.about-page {
  padding-top: 56px;
}
.intro {
  display: grid;
  grid-template-columns: 1.1fr 0.9fr;
  align-items: center;
  gap: 32px;
  margin-bottom: 32px;
}
.jp-tag {
  display: inline-block;
  font-size: 0.8rem;
  letter-spacing: 0.4em;
  color: var(--c-primary);
  margin-bottom: 8px;
}
.intro h1 {
  font-family: var(--font-heading-cn);
  font-size: clamp(2rem, 5vw, 3rem);
  margin-bottom: 18px;
}
.lead {
  color: var(--c-muted);
  margin-bottom: 14px;
  font-size: 1.02rem;
}

/* 自画像相框 */
.portrait-frame {
  padding: 18px 18px 16px;
  transform: rotate(2deg);
  transition: transform 0.4s var(--spring), box-shadow 0.3s ease;
}
.portrait-frame:hover {
  transform: rotate(0deg) translateY(-6px);
  box-shadow: var(--shadow-clay-hover);
}
.portrait-art {
  border-radius: 16px;
  overflow: hidden;
  aspect-ratio: 5 / 4;
}
.portrait-caption {
  margin-top: 12px;
  text-align: center;
  font-size: 0.8rem;
  color: var(--c-muted);
}

/* 时间线 */
.section {
  padding-top: 80px;
}
.timeline {
  position: relative;
  max-width: 760px;
  margin-inline: auto;
  padding: 12px 0;
}
.timeline-path {
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 4px;
  height: 100%;
  transform: translateX(-50%);
}
.t-item {
  position: relative;
  width: 50%;
  padding: 20px 44px 20px 0;
}
.t-item.right {
  margin-left: 50%;
  padding: 20px 0 20px 44px;
}
.t-dot {
  position: absolute;
  top: 34px;
  right: -17px;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--c-primary);
  display: grid;
  place-items: center;
  box-shadow: 0 0 0 6px var(--c-primary-soft);
  z-index: 2;
}
.t-item.right .t-dot {
  right: auto;
  left: -17px;
}
.t-card {
  padding: 22px 26px;
  transition: transform 0.3s var(--spring), box-shadow 0.3s ease;
}
.t-card:hover {
  transform: translateY(-4px) rotate(0.5deg);
  box-shadow: var(--shadow-clay-hover);
}
.t-year {
  display: inline-block;
  font-family: var(--font-heading);
  font-weight: 700;
  font-size: 0.85rem;
  color: #fff;
  background: var(--c-secondary);
  border-radius: 999px;
  padding: 2px 14px;
  margin-bottom: 10px;
}
.t-card h3 {
  font-family: var(--font-heading-cn);
  font-size: 1.25rem;
  margin-bottom: 6px;
}
.t-card p {
  font-size: 0.92rem;
  color: var(--c-muted);
}

/* 装备背包 */
.gear-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 22px;
}
.gear-card {
  padding: 26px 22px;
  text-align: center;
  transition: transform 0.3s var(--spring), box-shadow 0.3s ease;
}
.gear-card:hover {
  transform: translateY(-6px) rotate(-1deg);
  box-shadow: var(--shadow-clay-hover);
}
.gear-icon {
  width: 62px;
  height: 62px;
  margin: 0 auto 14px;
  border-radius: 22px;
  display: grid;
  place-items: center;
  box-shadow: inset -3px -3px 6px rgba(255, 255, 255, 0.7), 0 6px 12px rgba(74, 68, 88, 0.12);
  transition: transform 0.35s var(--spring);
}
.gear-card:hover .gear-icon {
  transform: rotate(-10deg) scale(1.12);
}
.gear-card h3 {
  font-family: var(--font-heading-cn);
  font-size: 1.1rem;
  margin-bottom: 4px;
}
.gear-card p {
  font-size: 0.82rem;
  color: var(--c-muted);
}

@media (max-width: 820px) {
  .intro {
    grid-template-columns: 1fr;
    text-align: center;
  }
  .intro-mascot {
    order: -1;
  }
  .timeline-path {
    left: 17px;
    transform: none;
  }
  .t-item,
  .t-item.right {
    width: 100%;
    margin-left: 0;
    padding: 14px 0 14px 52px;
  }
  .t-dot,
  .t-item.right .t-dot {
    left: 0;
    right: auto;
  }
}
</style>
