<script setup>
// 首页：一幅可以"滚进去"的长画
// 天空 → 穿过云层 → 空中画廊 → 坠入梦境之海 → 海底画室
import { RouterLink } from 'vue-router'
import PenTrail from '../components/PenTrail.vue'
import StaggerText from '../components/StaggerText.vue'
import WorkArt from '../components/WorkArt.vue'
import PageTurn from '../components/PageTurn.vue'
import SeaRipple from '../components/SeaRipple.vue'
import { loadOriginalWorks } from '../features/work-duplication/api.js'
import { posts } from '../data/posts'

const works = loadOriginalWorks()
const gallery = works.slice(0, 4)
const bottles = posts.slice(0, 3)

// 海底泡泡（确定性伪随机，避免每次渲染跳动）
const bubbles = Array.from({ length: 14 }, (_, i) => ({
  left: (i * 71 + 13) % 100,
  size: 6 + ((i * 37) % 14),
  delay: -((i * 1.7) % 9),
  dur: 7 + ((i * 2.3) % 6),
}))

const fish = [
  { top: 18, size: 54, dur: 26, delay: -6, dir: 1, opacity: 0.5 },
  { top: 42, size: 34, dur: 34, delay: -20, dir: -1, opacity: 0.35 },
  { top: 66, size: 44, dur: 30, delay: -14, dir: 1, opacity: 0.42 },
]
</script>

<template>
  <div class="painting">
    <PenTrail />

    <!-- ============ 第一幕：天空 ============ -->
    <section class="scene sky">
      <!-- 落日：滚动时缓缓下沉 -->
      <div class="sun" v-parallax="0.55" aria-hidden="true"></div>

      <!-- 三层云，不同速度 -->
      <div class="cloud c1" v-parallax="-0.12" aria-hidden="true"></div>
      <div class="cloud c2" v-parallax="0.18" aria-hidden="true"></div>
      <div class="cloud c3" v-parallax="0.32" aria-hidden="true"></div>
      <svg class="twinkle-star s1" viewBox="0 0 24 24" v-parallax="0.22" aria-hidden="true"><path fill="currentColor" d="M12 1c1 6.5 4.5 10 12 11-7.5 1-11 4.5-12 11-1-6.5-4.5-10-12-11C7.5 11 11 7.5 12 1z"/></svg>
      <svg class="twinkle-star s2" viewBox="0 0 24 24" v-parallax="-0.08" aria-hidden="true"><path fill="currentColor" d="M12 1c1 6.5 4.5 10 12 11-7.5 1-11 4.5-12 11-1-6.5-4.5-10-12-11C7.5 11 11 7.5 12 1z"/></svg>

      <span class="vertical-jp" aria-hidden="true">饿饿の絵巻物</span>

      <div class="sky-inner container">
        <p class="kicker" v-reveal><span class="dot"></span>二次元插画师 · Illustrator</p>
        <StaggerText text="你好呀，我是饿饿" tag="h1" class="sky-title" :step="90" />
        <StaggerText text="欢迎来到我画里的世界" tag="p" class="sky-sub" :step="40" :start-delay="700" />
        <p class="sky-sign" v-reveal="900">— Momo</p>
        <div class="sky-cta" v-reveal="1050">
          <RouterLink to="/works" class="btn-pill">直接看作品</RouterLink>
          <a href="#gallery" class="btn-pill ghost">往下滚，进画里</a>
        </div>
      </div>

      <div class="scroll-hint" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M12 16.5 5.5 10l1.4-1.4L12 13.7l5.1-5.1L18.5 10z"/></svg>
        <span>滚动 = 坠落</span>
      </div>
    </section>

    <!-- ============ 翻页：进入画廊 ============ -->
    <PageTurn
      :palette="works[0].palette"
      page-no="第一页"
      :title="works[0].title"
      next-hint="空中画廊"
    />

    <!-- ============ 第二幕：空中画廊 ============ -->
    <section class="scene gallery" id="gallery">
      <div class="cloud gc1" v-parallax="0.14" aria-hidden="true"></div>
      <div class="cloud gc2" v-parallax="-0.1" aria-hidden="true"></div>

      <div class="container">
        <div class="scene-title" v-reveal>
          <span class="jp">そらのギャラリー</span>
          <StaggerText text="空中画廊" tag="h2" :step="110" />
          <svg class="squiggle brush-reveal" :class="{ 'is-in': true }" viewBox="0 0 120 12"><path d="M2 8 Q12 2 22 8 T42 8 T62 8 T82 8 T102 8 T118 8"/></svg>
          <p class="scene-lead">她的画没有装框，而是挂在云上。</p>
        </div>

        <div class="float-works">
          <div
            v-for="(w, i) in gallery"
            :key="w.id"
            class="float-work"
            :class="{ right: i % 2 === 1 }"
            v-reveal="100"
          >
            <RouterLink to="/works" class="frame clay-card" :style="{ '--bob-rot': (i % 2 ? 1.5 : -1.5) + 'deg', animationDelay: -i * 1.3 + 's' }">
              <div class="frame-art"><WorkArt :palette="w.palette" :work-id="w.id" :seed="i * 13 + 5" /></div>
              <div class="frame-caption">
                <strong>{{ w.title }}</strong>
                <small>{{ w.jp }} · {{ w.date }}</small>
              </div>
            </RouterLink>
            <div class="cloud-base" aria-hidden="true"></div>
          </div>
        </div>

        <div class="center" v-reveal>
          <RouterLink to="/works" class="btn-pill ghost">进画廊细看 →</RouterLink>
        </div>
      </div>
    </section>

    <!-- ============ 翻页：坠入梦境之海 ============ -->
    <PageTurn
      :palette="works[1].palette"
      page-no="第二页"
      title="空中画廊"
      next-hint="梦境之海"
      behind-bg="#4a7fa8"
      behind-color="#ffffff"
    />

    <!-- ============ 第三幕：梦境之海 ============ -->
    <section class="scene sea">
      <SeaRipple />
      <div class="sea-bubbles" aria-hidden="true">
        <span
          v-for="(b, i) in bubbles"
          :key="i"
          class="bubble"
          :style="{ left: b.left + '%', width: b.size + 'px', height: b.size + 'px', animationDelay: b.delay + 's', animationDuration: b.dur + 's' }"
        ></span>
      </div>

      <svg
        v-for="(f, i) in fish"
        :key="'fish' + i"
        class="fish"
        :style="{ top: f.top + '%', width: f.size + 'px', animationDuration: f.dur + 's', animationDelay: f.delay + 's', '--fish-dir': f.dir, opacity: f.opacity }"
        viewBox="0 0 60 30"
        aria-hidden="true"
      >
        <path fill="#fff" d="M8 15 C18 4 38 4 48 15 C38 26 18 26 8 15 Z M48 15 L58 7 V23 Z"/>
        <circle cx="18" cy="13" r="2" fill="rgba(74,68,88,.5)"/>
      </svg>

      <div class="container">
        <div class="scene-title light" v-reveal>
          <span class="jp">ゆめのうみ</span>
          <StaggerText text="梦境之海" tag="h2" :step="110" />
          <p class="scene-lead">往下潜，每篇手帐都被装进了许愿瓶。</p>
        </div>

        <div class="bottle-sea">
          <RouterLink
            v-for="(p, i) in bottles"
            :key="p.id"
            :to="`/blog/${p.id}`"
            class="bottle-link"
            v-reveal="i * 140"
          >
            <div class="bottle" :style="{ animationDelay: -i * 1.8 + 's' }">
              <svg viewBox="0 0 90 150" aria-hidden="true">
                <!-- 瓶塞 -->
                <rect x="33" y="6" width="24" height="18" rx="5" fill="#c98a6b"/>
                <!-- 瓶颈 -->
                <path d="M36 22 h18 v14 c14 8 20 20 20 36 v52 a18 18 0 0 1 -18 18 h-22 a18 18 0 0 1 -18 -18 v-52 c0 -16 6 -28 20 -36 Z" fill="rgba(255,255,255,.55)" stroke="rgba(255,255,255,.9)" stroke-width="3"/>
                <!-- 瓶中信 -->
                <g transform="rotate(-8 45 95)">
                  <rect x="28" y="78" width="34" height="40" rx="4" fill="#fff9ec"/>
                  <path d="M32 86 h26 M32 93 h26 M32 100 h18" stroke="#d8c9a8" stroke-width="2.5" stroke-linecap="round"/>
                  <circle cx="52" cy="108" r="5" fill="#ff8fab"/>
                </g>
                <!-- 高光 -->
                <path d="M28 46 q-6 14 -4 34" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>
              </svg>
            </div>
            <div class="bottle-label clay-card">
              <time>{{ p.date }}</time>
              <strong>{{ p.title }}</strong>
              <span class="mood">{{ p.mood }}</span>
            </div>
          </RouterLink>
        </div>

        <div class="center" v-reveal>
          <RouterLink to="/blog" class="btn-pill">打捞全部手帐 →</RouterLink>
        </div>
      </div>
    </section>

    <!-- ============ 翻页：沉到海底画室 ============ -->
    <PageTurn
      :palette="['#a8d8ea', '#3a5a8c', '#fff5f7', '#ffd1dc']"
      page-no="第三页"
      title="梦境之海"
      next-hint="海底画室"
      behind-bg="#232b52"
      behind-color="#f2edf9"
    />

    <!-- ============ 第四幕：海底画室 ============ -->
    <section class="scene seabed">
      <div class="container seabed-inner">
        <div class="atelier" v-reveal>
          <svg viewBox="0 0 260 210" aria-hidden="true">
            <!-- 小屋 -->
            <rect x="52" y="80" width="156" height="112" rx="16" fill="#3d3458"/>
            <path d="M36 92 L130 22 L224 92 Z" fill="#ff8fab"/>
            <path d="M36 92 L130 22 L224 92" fill="none" stroke="#e5628c" stroke-width="6" stroke-linejoin="round"/>
            <!-- 发光的窗 -->
            <circle class="glow" cx="100" cy="126" r="22" fill="#ffe9a8"/>
            <path d="M100 104 v44 M78 126 h44" stroke="#3d3458" stroke-width="5"/>
            <rect class="glow" x="140" y="108" width="34" height="34" rx="8" fill="#ffe9a8" style="animation-delay:-1.2s"/>
            <!-- 门 -->
            <rect x="118" y="150" width="30" height="42" rx="12" fill="#c8b6e2"/>
            <circle cx="140" cy="172" r="3" fill="#3d3458"/>
            <!-- 烟囱 & 烟 -->
            <rect x="176" y="40" width="18" height="34" rx="4" fill="#e8a49c"/>
            <circle class="smoke s1" cx="185" cy="30" r="7" fill="rgba(255,255,255,.7)"/>
            <circle class="smoke s2" cx="190" cy="16" r="5" fill="rgba(255,255,255,.55)"/>
          </svg>
          <!-- 悬挂星星 -->
          <svg class="hang-star h1" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1c1 6.5 4.5 10 12 11-7.5 1-11 4.5-12 11-1-6.5-4.5-10-12-11C7.5 11 11 7.5 12 1z"/></svg>
          <svg class="hang-star h2" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1c1 6.5 4.5 10 12 11-7.5 1-11 4.5-12 11-1-6.5-4.5-10-12-11C7.5 11 11 7.5 12 1z"/></svg>
          <svg class="hang-star h3" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1c1 6.5 4.5 10 12 11-7.5 1-11 4.5-12 11-1-6.5-4.5-10-12-11C7.5 11 11 7.5 12 1z"/></svg>
        </div>

        <div class="seabed-text">
          <span class="jp-tag">かいていのアトリエ</span>
          <StaggerText text="海底画室，灯还亮着" tag="h2" :step="90" />
          <p v-reveal="150">
            这里是她每天画画到深夜的地方。想看看她的故事、装备，
            还有一只叫年糕的猫吗？
          </p>
          <div class="seabed-cta" v-reveal="250">
            <RouterLink to="/about" class="btn-pill">推门进去 →</RouterLink>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.painting {
  position: relative;
  overflow: clip;
}

.scene {
  position: relative;
  padding: 110px 0;
}

/* ---------- 第一幕：天空 ---------- */
.sky {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  background: linear-gradient(180deg, #ffeef4 0%, var(--c-bg) 55%, transparent 100%);
}
html[data-theme='night'] .sky {
  background: linear-gradient(180deg, #241f38 0%, var(--c-bg) 60%, transparent 100%);
}
.sun {
  position: absolute;
  top: 12%;
  right: 12%;
  width: 120px;
  height: 120px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #ffe9a8, #ffb37a 70%, #ff9e8e);
  box-shadow: 0 0 60px 22px rgba(255, 179, 122, 0.45);
}
html[data-theme='night'] .sun {
  background: radial-gradient(circle at 38% 38%, #fff, #e8e2f7 62%, #cfc4ec);
  box-shadow: 0 0 50px 16px rgba(232, 226, 247, 0.35);
  width: 88px;
  height: 88px;
}
.cloud {
  position: absolute;
  background: #fff;
  border-radius: 999px;
  opacity: 0.92;
  box-shadow: 0 10px 26px rgba(74, 68, 88, 0.08);
}
.cloud::before,
.cloud::after {
  content: '';
  position: absolute;
  background: inherit;
  border-radius: 50%;
}
.cloud::before { width: 55%; height: 170%; top: -85%; left: 18%; }
.cloud::after { width: 38%; height: 115%; top: -48%; right: 14%; }
html[data-theme='night'] .cloud { background: #4a3f6b; opacity: 0.75; }
.c1 { width: 130px; height: 40px; top: 20%; left: 8%; }
.c2 { width: 90px; height: 28px; top: 56%; left: 20%; }
.c3 { width: 160px; height: 48px; top: 30%; right: 22%; }
.gc1 { width: 120px; height: 36px; top: 8%; right: 10%; }
.gc2 { width: 90px; height: 28px; bottom: 16%; left: 6%; }

.twinkle-star {
  position: absolute;
  color: var(--c-primary);
  animation: twinkle 2.8s ease-in-out infinite;
}
.twinkle-star.s1 { width: 26px; top: 18%; left: 32%; }
.twinkle-star.s2 { width: 18px; top: 60%; right: 12%; color: var(--c-secondary); animation-delay: -1.4s; }

.vertical-jp {
  position: absolute;
  top: 50%;
  right: max(18px, 3.5vw);
  transform: translateY(-50%);
  writing-mode: vertical-rl;
  letter-spacing: 0.5em;
  font-size: 0.8rem;
  color: var(--c-muted);
  opacity: 0.75;
}

.sky-inner {
  position: relative;
  z-index: 2;
  text-align: center;
}
.kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 800;
  font-size: 0.85rem;
  letter-spacing: 0.2em;
  color: var(--c-primary-deep);
  background: var(--c-card);
  padding: 6px 16px;
  border-radius: 999px;
  box-shadow: var(--shadow-flat);
  margin-bottom: 26px;
}
.kicker .dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--c-primary);
  animation: twinkle 2s ease-in-out infinite;
}
.sky-title {
  display: block;
  font-family: var(--font-heading-cn);
  font-size: clamp(2.6rem, 7vw, 5rem);
  line-height: 1.2;
}
.sky-sub {
  display: block;
  margin-top: 16px;
  font-size: clamp(1.05rem, 2.4vw, 1.5rem);
  color: var(--c-muted);
  letter-spacing: 0.12em;
}
.sky-sign {
  font-family: var(--font-hand);
  font-size: 2.1rem;
  color: var(--c-primary-deep);
  transform: rotate(-3deg);
  margin-top: 6px;
}
.sky-cta {
  display: flex;
  justify-content: center;
  gap: 14px;
  margin-top: 34px;
  flex-wrap: wrap;
}
.scroll-hint {
  position: absolute;
  bottom: 26px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  color: var(--c-muted);
  font-size: 0.75rem;
  letter-spacing: 0.3em;
  animation: floaty 2.4s ease-in-out infinite;
}

/* ---------- 场景标题 ---------- */
.scene-title {
  text-align: center;
  margin-bottom: 64px;
  position: relative;
  z-index: 2;
}
.scene-title .jp {
  display: block;
  font-size: 0.85rem;
  letter-spacing: 0.5em;
  color: var(--c-primary);
  margin-bottom: 6px;
}
.scene-title h2 {
  font-family: var(--font-heading-cn);
  font-size: clamp(2rem, 5vw, 3.2rem);
}
.scene-title.light,
.scene-title.light h2,
.scene-title.light .scene-lead {
  color: #fff;
}
.scene-title.light .jp {
  color: #ffd1dc;
}
.scene-lead {
  margin-top: 12px;
  color: var(--c-muted);
}
.squiggle {
  display: block;
  margin: 12px auto 0;
  width: 130px;
}
.squiggle path {
  stroke: var(--c-primary);
  stroke-width: 4;
  fill: none;
  stroke-linecap: round;
}

/* ---------- 第二幕：空中画廊 ---------- */
.gallery {
  background: transparent;
}
.float-works {
  display: flex;
  flex-direction: column;
  gap: 90px;
  max-width: 880px;
  margin-inline: auto;
  position: relative;
  z-index: 2;
}
.float-work {
  position: relative;
  width: min(420px, 82%);
}
.float-work.right {
  align-self: flex-end;
}
.frame {
  display: block;
  padding: 16px 16px 14px;
  border-radius: 22px;
  cursor: pointer;
  animation: bob-slow 6s ease-in-out infinite;
}
.frame:hover {
  animation-play-state: paused;
  transform: translateY(-8px) scale(1.02);
  box-shadow: var(--shadow-clay-hover);
}
.frame-art {
  border-radius: 14px;
  overflow: hidden;
  aspect-ratio: 5 / 4;
}
.frame-caption {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 6px 0;
}
.frame-caption strong {
  font-family: var(--font-heading-cn);
  font-size: 1.2rem;
}
.frame-caption small {
  color: var(--c-muted);
  font-size: 0.75rem;
  letter-spacing: 0.1em;
  white-space: nowrap;
}
.cloud-base {
  position: absolute;
  left: 50%;
  bottom: -34px;
  transform: translateX(-50%);
  width: 76%;
  height: 30px;
  background: #fff;
  border-radius: 999px;
  opacity: 0.95;
  box-shadow: 0 14px 24px rgba(74, 68, 88, 0.1);
  z-index: -1;
}
.cloud-base::before,
.cloud-base::after {
  content: '';
  position: absolute;
  background: inherit;
  border-radius: 50%;
}
.cloud-base::before { width: 34%; height: 200%; top: -90%; left: 16%; }
.cloud-base::after { width: 26%; height: 150%; top: -55%; right: 16%; }
html[data-theme='night'] .cloud-base { background: #4a3f6b; }
.center {
  text-align: center;
  margin-top: 40px;
  position: relative;
  z-index: 2;
}

/* ---------- 第三幕：梦境之海 ---------- */
.sea {
  background: linear-gradient(180deg, #6fa9c8 0%, #4a7fa8 34%, #3a5a8c 68%, #2e3f6e 100%);
  padding-top: 40px;
  overflow: hidden;
}
.sea-bubbles {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.bubble {
  position: absolute;
  bottom: -4vh;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 30%, rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0.15));
  animation: bubble-rise linear infinite;
}
.fish {
  position: absolute;
  left: 0;
  animation: swim-across linear infinite;
  pointer-events: none;
}
.bottle-sea {
  display: flex;
  justify-content: center;
  align-items: flex-end;
  gap: clamp(20px, 5vw, 70px);
  flex-wrap: wrap;
  position: relative;
  z-index: 2;
}
.bottle-link {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  cursor: pointer;
}
.bottle {
  width: clamp(70px, 9vw, 96px);
  animation: bottle-rock 4.6s ease-in-out infinite;
  transform-origin: 50% 80%;
  transition: filter 0.3s ease;
  filter: drop-shadow(0 12px 16px rgba(20, 30, 60, 0.35));
}
.bottle-link:hover .bottle {
  animation-play-state: paused;
  filter: drop-shadow(0 4px 22px rgba(255, 209, 220, 0.75));
}
.bottle-label {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 12px 20px;
  border-radius: 18px;
  max-width: 220px;
  text-align: center;
  transition: transform 0.3s var(--spring);
}
.bottle-link:hover .bottle-label {
  transform: translateY(-4px);
}
.bottle-label time {
  font-size: 0.7rem;
  font-weight: 800;
  color: var(--c-primary-deep);
}
.bottle-label strong {
  font-family: var(--font-heading-cn);
  font-size: 0.98rem;
  line-height: 1.4;
}
.bottle-label .mood {
  font-size: 0.7rem;
  color: var(--c-muted);
  border: 2px dashed var(--c-primary);
  border-radius: 999px;
  padding: 1px 10px;
  margin-top: 4px;
}
.sea .btn-pill {
  box-shadow: 0 6px 0 var(--c-primary-deep), 0 12px 24px rgba(20, 30, 60, 0.4);
}

/* ---------- 第四幕：海底画室 ---------- */
.seabed {
  background: linear-gradient(180deg, #2e3f6e 0%, #232b52 60%, #1d2247 100%);
  color: #f2edf9;
  padding-bottom: 140px;
}
.seabed-inner {
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: center;
  gap: 48px;
}
.atelier {
  position: relative;
  display: grid;
  place-items: center;
}
.atelier > svg:first-child {
  width: min(320px, 70vw);
  filter: drop-shadow(0 18px 30px rgba(0, 0, 0, 0.4));
}
.atelier .glow {
  animation: glow-breathe 3.2s ease-in-out infinite;
}
.smoke {
  animation: smoke-rise 4s ease-out infinite;
}
.smoke.s2 { animation-delay: -2s; }
@keyframes smoke-rise {
  0% { transform: translateY(0) scale(0.7); opacity: 0; }
  25% { opacity: 0.8; }
  100% { transform: translateY(-26px) scale(1.4); opacity: 0; }
}
.hang-star {
  position: absolute;
  color: #ffe9a8;
  transform-origin: top center;
  animation: hang-sway 3.6s ease-in-out infinite;
  filter: drop-shadow(0 0 8px rgba(255, 233, 168, 0.8));
}
.hang-star.h1 { width: 26px; top: -6px; left: 18%; }
.hang-star.h2 { width: 18px; top: 6%; right: 16%; animation-delay: -1.2s; }
.hang-star.h3 { width: 22px; bottom: 4%; right: 30%; animation-delay: -2.4s; }
.seabed-text .jp-tag {
  display: block;
  font-size: 0.8rem;
  letter-spacing: 0.45em;
  color: #ffd1dc;
  margin-bottom: 8px;
}
.seabed-text h2 {
  font-family: var(--font-heading-cn);
  font-size: clamp(1.9rem, 4.5vw, 2.8rem);
  color: #fff;
  margin-bottom: 16px;
}
.seabed-text p {
  color: #b3a9c9;
  margin-bottom: 26px;
}

/* ---------- 响应式 ---------- */
@media (max-width: 860px) {
  .seabed-inner {
    grid-template-columns: 1fr;
    text-align: center;
  }
  .seabed-cta {
    display: flex;
    justify-content: center;
  }
  .vertical-jp {
    display: none;
  }
  .sun {
    width: 84px;
    height: 84px;
    right: 8%;
  }
}
@media (max-width: 640px) {
  .float-work {
    width: 100%;
  }
  .scene {
    padding: 80px 0;
  }
}
</style>
