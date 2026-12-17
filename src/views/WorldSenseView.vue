<script setup>
import { nextTick, onMounted, onUnmounted } from 'vue'
import { bindCjianView, cjianTick, renderCjianPage } from '../world-sense-engine'

let timer = null
let bound = false

async function paint() {
  await nextTick()
  try {
    cjianTick()
    renderCjianPage()
    if (!bound) { bindCjianView(); bound = true }
  } catch (error) {
    console.warn('world sense init failed:', error)
  }
}

onMounted(() => {
  paint()
  timer = setInterval(() => {
    try { cjianTick(); renderCjianPage() } catch {}
  }, 30000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <section class="world-sense-page">
    <div class="cj-page">
      <div class="cj-hero">
        <button type="button" class="cj-ico-btn" id="cjSetBtn" aria-label="世界感知设置" title="世界感知设置">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" stroke="none" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>
        </button>
        <div class="cj-hero-who" id="cjHeroWho" hidden></div>
        <div class="cj-hero-half" id="cjHeroHalf"></div>
        <div class="cj-hero-range" id="cjHeroRange"></div>
      </div>
      <div class="av-owners" id="cjOwners"></div>
      <div class="cj-body" id="cjBody"></div>
    </div>

    <div class="fs-sheet-mask fs-sheet-full" id="cjSetMask" hidden>
      <div class="fs-sheet" role="dialog" aria-modal="true" aria-label="世界感知设置">
        <div class="fs-sheet-bar">
          <div class="fs-sheet-t"><span class="fs-sheet-ti">世界感知设置</span><span class="fs-sheet-en">CJIAN</span></div>
          <button type="button" class="fs-sheet-close" id="cjSetClose" aria-label="关闭世界感知设置">×</button>
        </div>
        <div class="fs-sheet-body"><div class="cj-set-host" id="cjSetBody"></div></div>
      </div>
    </div>
  </section>
</template>