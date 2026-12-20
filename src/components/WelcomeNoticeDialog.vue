<script setup>
import { computed, ref } from 'vue'
import { CURRENT_ANNOUNCEMENT } from '../app-version'

const props = defineProps({
  announcement: {
    type: Object,
    default: () => CURRENT_ANNOUNCEMENT,
  },
})
defineEmits(['close'])

const announcement = computed(() => props.announcement || CURRENT_ANNOUNCEMENT)
const pages = computed(() => {
  const list = announcement.value?.pages
  return Array.isArray(list) && list.length ? list : []
})
const activePage = ref(0)
const currentPage = computed(() => pages.value[activePage.value] || pages.value[0] || null)
const isFirstPage = computed(() => activePage.value <= 0)
const isLastPage = computed(() => activePage.value >= pages.value.length - 1)

function setPage(index) {
  if (!pages.value.length) return
  activePage.value = Math.max(0, Math.min(pages.value.length - 1, Number(index) || 0))
}
function previousPage() {
  if (!isFirstPage.value) setPage(activePage.value - 1)
}
function nextPage() {
  if (!isLastPage.value) setPage(activePage.value + 1)
}
function padPage(index) {
  return String(index + 1).padStart(2, '0')
}
</script>

<template>
  <teleport to="body">
    <div class="welcome-notice-layer" role="presentation" @click.self="$emit('close')">
      <section class="welcome-notice-card" role="dialog" aria-modal="true" aria-labelledby="welcome-notice-title">
        <header class="welcome-notice-head">
          <div class="welcome-notice-heading">
            <span class="welcome-notice-eyebrow">{{ announcement.eyebrow || 'ZHENGDU UPDATE NOTICE' }}</span>
            <div class="welcome-notice-title-row">
              <h2 id="welcome-notice-title">{{ announcement.title || '争渡更新公告' }}</h2>
              <span class="welcome-notice-version">{{ announcement.versionName || announcement.version || '' }}</span>
            </div>
            <p v-if="announcement.lead" class="welcome-notice-lead">{{ announcement.lead }}</p>
          </div>
          <button class="welcome-notice-close" type="button" aria-label="关闭公告" @click="$emit('close')">×</button>
        </header>

        <nav class="welcome-notice-tabs" role="tablist" aria-label="公告分页">
          <button
            v-for="(page, index) in pages"
            :key="page.id || index"
            type="button"
            role="tab"
            :aria-selected="index === activePage"
            :aria-controls="'notice-page-' + (page.id || index)"
            :class="{ on: index === activePage }"
            @click="setPage(index)"
          >
            <span>{{ index + 1 }}</span>{{ page.tab || page.title || ('第 ' + (index + 1) + ' 页') }}
          </button>
        </nav>

        <div
          class="welcome-notice-body"
          role="tabpanel"
          :id="'notice-page-' + (currentPage?.id || activePage)"
        >
          <template v-if="currentPage">
            <div class="notice-page-head">
              <small>PART {{ padPage(activePage) }}</small>
              <h3>{{ currentPage.title || currentPage.tab }}</h3>
              <p v-if="currentPage.summary">{{ currentPage.summary }}</p>
            </div>
            <div class="notice-list">
              <article
                v-for="(item, index) in (currentPage.items || [])"
                :key="`${currentPage.id || activePage}-${index}`"
                class="notice-item"
              >
                <span class="notice-item-index">{{ padPage(index) }}</span>
                <div class="notice-item-copy">
                  <strong v-if="item.title">{{ item.title }}</strong>
                  <p>{{ item.text }}</p>
                </div>
              </article>
            </div>
          </template>
        </div>

        <footer class="welcome-notice-foot">
          <div class="welcome-notice-pager">
            <button type="button" :disabled="isFirstPage" @click="previousPage">上一页</button>
            <span>{{ activePage + 1 }} / {{ pages.length }}</span>
            <button type="button" :disabled="isLastPage" @click="nextPage">下一页</button>
          </div>
          <button class="welcome-notice-confirm" type="button" @click="$emit('close')">我知道了</button>
        </footer>
      </section>
    </div>
  </teleport>
</template>

<style scoped>
.welcome-notice-layer {
  position: fixed;
  inset: 0;
  z-index: 25000;
  padding: max(18px, env(safe-area-inset-top)) 14px max(18px, env(safe-area-inset-bottom));
  display: grid;
  place-items: center;
  background: rgba(14, 18, 24, 0.42);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}
.welcome-notice-card {
  width: min(660px, 100%);
  max-height: min(88dvh, 760px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 22px;
  background: #fff;
  color: #1e2228;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.18);
}
.welcome-notice-head {
  flex: none;
  padding: 18px 22px 14px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  border-bottom: 1px solid #edf0f3;
}
.welcome-notice-heading {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.welcome-notice-eyebrow {
  color: #9aa1aa;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.16em;
}
.welcome-notice-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.welcome-notice-head h2 {
  margin: 0;
  font-size: 20px;
  letter-spacing: 0.04em;
}
.welcome-notice-version {
  flex: none;
  padding: 3px 8px;
  border-radius: 999px;
  background: #eff3f7;
  color: #58626e;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.03em;
}
.welcome-notice-lead {
  margin: 2px 0 0;
  color: #6d7580;
  font-size: 10.5px;
  line-height: 1.65;
}
.welcome-notice-close {
  width: 34px;
  height: 34px;
  flex: none;
  padding: 0;
  border: 0;
  border-radius: 0;
  display: grid;
  place-items: center;
  background: transparent;
  box-shadow: none;
  color: #59616b;
  font-size: 21px;
  cursor: pointer;
}
.welcome-notice-tabs {
  flex: none;
  display: flex;
  gap: 7px;
  overflow-x: auto;
  padding: 10px 20px 11px;
  border-bottom: 1px solid #edf0f3;
  background: #fbfcfd;
  scrollbar-width: none;
}
.welcome-notice-tabs::-webkit-scrollbar { display: none; }
.welcome-notice-tabs button {
  flex: none;
  min-height: 32px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid #e3e8ee;
  border-radius: 999px;
  background: #fff;
  color: #67717d;
  font: inherit;
  font-size: 10px;
  font-weight: 800;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}
.welcome-notice-tabs button > span {
  width: 16px;
  height: 16px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: #f0f3f7;
  color: #8a94a0;
  font-size: 8px;
  font-weight: 800;
}
.welcome-notice-tabs button.on {
  border-color: #22272e;
  background: #22272e;
  color: #fff;
}
.welcome-notice-tabs button.on > span {
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
}
.welcome-notice-body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 15px 22px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}
.notice-page-head { margin-bottom: 12px; }
.notice-page-head small {
  color: #a3abb4;
  font-size: 8px;
  font-weight: 800;
  letter-spacing: 0.16em;
}
.notice-page-head h3 {
  margin: 3px 0 0;
  color: #1e2228;
  font-size: 16px;
  letter-spacing: 0.02em;
}
.notice-page-head p {
  margin: 4px 0 0;
  color: #7a838e;
  font-size: 10.5px;
  line-height: 1.6;
}
.notice-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.notice-item {
  display: flex;
  gap: 10px;
  padding: 11px 12px;
  border: 1px solid #edf0f3;
  border-radius: 12px;
  background: #fafbfc;
}
.notice-item-index {
  flex: none;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  background: #22272e;
  color: #fff;
  font-size: 8px;
  font-weight: 800;
  letter-spacing: 0.03em;
}
.notice-item-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.notice-item-copy strong {
  color: #242a31;
  font-size: 11px;
  line-height: 1.45;
}
.notice-item-copy p {
  margin: 0;
  color: #5f6873;
  font-size: 10.5px;
  line-height: 1.72;
}
.welcome-notice-foot {
  flex: none;
  padding: 11px 22px 16px;
  border-top: 1px solid #edf0f3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.welcome-notice-pager {
  display: flex;
  align-items: center;
  gap: 8px;
}
.welcome-notice-pager span {
  min-width: 42px;
  text-align: center;
  color: #6e7782;
  font-size: 9.5px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.welcome-notice-pager button {
  min-height: 32px;
  padding: 0 11px;
  border: 1px solid #e2e7ed;
  border-radius: 9px;
  background: #fff;
  color: #46505b;
  font: inherit;
  font-size: 10px;
  font-weight: 800;
  cursor: pointer;
}
.welcome-notice-pager button:disabled {
  opacity: 0.38;
  cursor: default;
}
.welcome-notice-confirm {
  min-width: 116px;
  min-height: 38px;
  padding: 0 18px;
  border: 0;
  border-radius: 11px;
  background: #22272e;
  color: #fff;
  font: inherit;
  font-size: 11.5px;
  font-weight: 800;
  cursor: pointer;
}
@media (max-width: 520px) {
  .welcome-notice-layer { padding: max(10px, env(safe-area-inset-top)) 10px max(10px, env(safe-area-inset-bottom)); }
  .welcome-notice-card { max-height: 88dvh; border-radius: 18px; }
  .welcome-notice-head { padding: 15px 15px 12px; }
  .welcome-notice-head h2 { font-size: 17px; }
  .welcome-notice-lead { font-size: 9.5px; }
  .welcome-notice-tabs { padding: 9px 14px 10px; }
  .welcome-notice-body { padding: 12px 14px 14px; }
  .notice-item { padding: 10px; }
  .notice-item-copy p { font-size: 10px; }
  .welcome-notice-foot { padding: 10px 14px 13px; }
}
@media (max-width: 380px) {
  .welcome-notice-foot { align-items: stretch; }
  .welcome-notice-pager { justify-content: space-between; width: 100%; }
  .welcome-notice-confirm { width: 100%; }
}
</style>