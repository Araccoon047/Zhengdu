<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { go } from '../store'
import { contactById, contactDisplayName } from '../chat'
import { momentAgo, momentHandle, momentsState, unreadContactMoments } from '../moments'
import { widgetConfig } from '../widgets-store'
import { backgroundLayerStyle } from '../background-style'

const props = defineProps({
  interactive: { type: Boolean, default: false },
  editing: { type: Boolean, default: false },
})

const config = computed(() => widgetConfig('moments-widget'))
const nowMs = ref(Date.now())
let clockTimer = null

const latestContactPost = computed(() => {
  const list = momentsState.posts.filter((post) => post && post.authorType === 'contact')
  if (!list.length) return null
  return [...list].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0]
})
const latestContact = computed(() => (
  latestContactPost.value ? contactById(latestContactPost.value.authorId) : null
))
const unreadCount = computed(() => unreadContactMoments().length)
const latestAge = computed(() => (
  latestContactPost.value ? momentAgo(latestContactPost.value.createdAt, nowMs.value) : ''
))
const latestHandle = computed(() => (
  latestContactPost.value ? momentHandle(latestContactPost.value) : ''
))
const latestAuthorName = computed(() => (
  latestContact.value?.momentsName
  || (latestContact.value ? contactDisplayName(latestContact.value) : '')
  || latestContactPost.value?.authorName
  || '联系人'
))
const latestMedia = computed(() => {
  const post = latestContactPost.value
  if (!post) return []
  const images = Array.isArray(post.images) ? post.images : []
  const stickers = Array.isArray(post.stickers) ? post.stickers : []
  return [
    ...images.map((src) => ({ src, kind: 'image' })),
    ...stickers.map((src) => ({ src, kind: 'sticker' })),
  ].filter((item) => item.src).slice(0, 4)
})
const latestText = computed(() => String(latestContactPost.value?.text || '').trim())
const latestAvatarImage = computed(() => (
  latestContact.value?.momentsAvatar || latestContactPost.value?.authorAvatarImage || ''
))
const latestAvatarText = computed(() => (
  latestContact.value?.avatar
  || latestContactPost.value?.authorAvatar
  || latestAuthorName.value?.slice(0, 1)
  || 'TA'
))
const latestColor = computed(() => (
  latestContact.value?.color || latestContactPost.value?.authorColor || 'var(--theme-primary)'
))
const showText = computed(() => config.value.showText !== false && Boolean(latestText.value))
const showMedia = computed(() => config.value.showMedia !== false && latestMedia.value.length > 0)
const commentCount = computed(() => latestContactPost.value?.comments?.length || 0)
const likeCount = computed(() => latestContactPost.value?.likes?.length || 0)

const backgroundMode = computed(() => {
  const mode = config.value.backgroundMode
  if (mode === 'image' && config.value.background) return 'image'
  if (mode === 'white') return 'white'
  return 'transparent'
})
const backgroundImageStyle = computed(() => {
  if (backgroundMode.value !== 'image') return null
  const layer = backgroundLayerStyle(
    config.value.background,
    Number(config.value.backgroundOpacity ?? 100)
  )
  return layer
    ? { ...layer, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }
    : null
})
const widgetStyle = computed(() => {
  if (backgroundMode.value === 'white') {
    return {
      background: '#ffffff',
      backgroundImage: 'none',
      '--mw-ink': '#202020',
      '--mw-muted': 'rgba(32, 32, 32, 0.55)',
      '--mw-soft': '#f5f5f5',
      '--mw-border': '#e7e7e7',
      '--mw-primary': '#171717',
    }
  }
  if (backgroundMode.value === 'image') {
    return {
      background: '#141416',
      backgroundImage: 'none',
      '--mw-ink': '#ffffff',
      '--mw-muted': 'rgba(255, 255, 255, 0.74)',
      '--mw-soft': 'rgba(20, 20, 22, 0.34)',
      '--mw-border': 'rgba(255, 255, 255, 0.24)',
      '--mw-primary': '#ffffff',
    }
  }
  return {
    background: 'transparent',
    backgroundImage: 'none',
    '--mw-ink': 'var(--theme-text-strong)',
    '--mw-muted': 'color-mix(in srgb, var(--theme-text-strong) 56%, transparent)',
    '--mw-soft': 'color-mix(in srgb, var(--theme-soft) 72%, transparent)',
    '--mw-border': 'color-mix(in srgb, var(--theme-border) 78%, transparent)',
    '--mw-primary': 'var(--theme-primary)',
  }
})

function openMoments() {
  if (!props.interactive) return
  go('moments')
}

onMounted(() => {
  clockTimer = setInterval(() => { nowMs.value = Date.now() }, 60000)
})
onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
})
</script>

<template>
  <div
    class="moments-widget-card"
    :class="[
      `bg-${backgroundMode}`,
      {
        'is-interactive': interactive,
        'is-static': !interactive,
        'has-unread': unreadCount > 0,
        'is-empty': !latestContactPost,
        'has-image': backgroundMode === 'image',
      },
    ]"
    :style="widgetStyle"
    role="button"
    :tabindex="interactive ? 0 : -1"
    :aria-label="latestContactPost ? `查看 ${latestAuthorName} 的最新朋友圈` : '打开朋友圈'"
    @click="openMoments"
    @keydown.enter.space.prevent="openMoments"
  >
    <span v-if="backgroundMode === 'image'" class="mw-bg" :style="backgroundImageStyle" aria-hidden="true"></span>
    <span v-if="unreadCount > 0" class="moments-widget-unread">
      <i></i>
      <b>新动态</b>
    </span>

    <template v-if="latestContactPost">
      <span class="mw-header">
        <span class="mw-avatar" :style="{ background: latestColor }">
          <img v-if="latestAvatarImage" :src="latestAvatarImage" alt="" />
          <template v-else>{{ latestAvatarText }}</template>
        </span>
        <span class="mw-meta">
          <strong>{{ latestAuthorName }}</strong>
          <small>{{ latestHandle }} · {{ latestAge }}</small>
        </span>
      </span>

      <span v-if="showText" class="mw-text">{{ latestText }}</span>

      <span v-if="showMedia" class="mw-media-grid" :class="{ single: latestMedia.length === 1 }">
        <span
          v-for="(item, index) in latestMedia"
          :key="index"
          class="mw-media-item"
          :class="{ sticker: item.kind === 'sticker' }"
        >
          <img :src="item.src" alt="" />
        </span>
      </span>

      <span class="mw-actions">
        <span class="mw-count">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.25c-4.421 0-8-3.58-8-8.01zm8.005-6c-3.317 0-6.005 2.69-6.005 6 0 3.37 2.77 6.08 6.138 6.01l.867-.02v2.24l5.706-3.16.531-.3c2.029-1.12 3.258-3.26 3.258-5.64 0-3.39-2.74-6.13-6.129-6.13H9.756z"/></svg>
          <span>{{ commentCount }}</span>
        </span>
        <span class="mw-count">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-2.428.12-4.304 2.12-4.304 4.58 0 3.15 2.8 6.2 8.044 10.42l.956.77.956-.77c5.244-4.22 8.044-7.27 8.044-10.42 0-2.46-1.876-4.46-4.303-4.58zm-4.697 13.7c-4.781-3.9-7.25-6.6-7.25-9.12 0-1.44 1.065-2.61 2.457-2.68.99-.05 2.179.43 3.09 1.67l1.703 2.3 1.703-2.3c.911-1.24 2.1-1.72 3.09-1.67 1.392.07 2.457 1.24 2.457 2.68 0 2.52-2.469 5.22-7.25 9.12z"/></svg>
          <span>{{ likeCount }}</span>
        </span>
        <span class="mw-cta">查看朋友圈</span>
      </span>
    </template>

    <span v-else class="mw-empty">
      <span class="mw-empty-mark">𝕏</span>
      <strong>朋友圈</strong>
      <small>还没有联系人动态</small>
      <em>点击打开朋友圈</em>
    </span>
  </div>
</template>

<style scoped>
.moments-widget-card {
  --mw-ink: var(--theme-text-strong);
  --mw-muted: color-mix(in srgb, var(--theme-text-strong) 56%, transparent);
  --mw-soft: color-mix(in srgb, var(--theme-soft) 72%, transparent);
  --mw-border: color-mix(in srgb, var(--theme-border) 78%, transparent);
  --mw-primary: var(--theme-primary);
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: clamp(10px, 4.2cqw, 16px);
  border: 0 !important;
  border-radius: inherit;
  outline: none;
  background: transparent;
  color: var(--mw-ink);
  box-shadow: none !important;
  display: flex;
  flex-direction: column;
  gap: clamp(5px, 2cqh, 10px);
  overflow: hidden;
  text-align: left;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  container-type: size;
  isolation: isolate;
  cursor: pointer;
  appearance: none;
}
.moments-widget-card.is-static { cursor: default; }
.moments-widget-card.is-interactive:hover { filter: brightness(0.985); }
.moments-widget-card.bg-white { border: 1px solid #e7e7e7 !important; }
.moments-widget-card * { box-sizing: border-box; }
.mw-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}
.moments-widget-card.has-image::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  background: rgba(9, 9, 11, 0.36);
  pointer-events: none;
}

.moments-widget-unread {
  position: absolute;
  top: clamp(6px, 2.8cqw, 10px);
  right: clamp(6px, 2.8cqw, 10px);
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px 3px 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  color: #e5484d;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  font-size: clamp(6px, 2.4cqw, 9px);
  font-weight: 800;
  line-height: 1;
}
.moments-widget-unread i {
  width: clamp(5px, 2.2cqw, 8px);
  height: clamp(5px, 2.2cqw, 8px);
  border-radius: 50%;
  background: #ff3b30;
  box-shadow: 0 0 0 2px rgba(255, 59, 48, 0.18);
  animation: moments-widget-pulse 1.8s ease-in-out infinite;
}
.moments-widget-unread b { font-weight: 800; }

.mw-header {
  position: relative;
  z-index: 2;
  flex: none;
  display: flex;
  align-items: center;
  gap: clamp(6px, 2.8cqw, 10px);
  min-width: 0;
  padding-right: 48px;
}
.mw-avatar {
  flex: none;
  width: clamp(24px, 12cqw, 40px);
  height: clamp(24px, 12cqw, 40px);
  border-radius: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
  color: #fff;
  font-size: clamp(9px, 4.6cqw, 15px);
  font-weight: 800;
}
.mw-avatar img { width: 100%; height: 100%; display: block; object-fit: cover; }
.mw-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
  color: var(--mw-ink);
}
.mw-meta strong {
  overflow: hidden;
  font-size: clamp(10px, 4.5cqw, 15px);
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.2px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mw-meta small {
  overflow: hidden;
  color: var(--mw-muted);
  font-size: clamp(7px, 3.1cqw, 11px);
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mw-text {
  position: relative;
  z-index: 2;
  flex: 0 0 auto;
  margin: 0;
  overflow: hidden;
  color: var(--mw-ink);
  font-size: clamp(8px, 3.6cqw, 13px);
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.mw-media-grid {
  position: relative;
  z-index: 2;
  flex: 1 1 auto;
  min-height: clamp(38px, 22cqh, 110px);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: minmax(0, 1fr);
  gap: clamp(3px, 1.4cqw, 6px);
  padding: 0;
  border: 1px solid var(--mw-border);
  border-radius: clamp(8px, 3.6cqw, 14px);
  background: var(--mw-soft);
  overflow: hidden;
}
.mw-media-grid.single { grid-template-columns: 1fr; }
.mw-media-item {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--mw-soft);
}
.mw-media-item img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.mw-media-item.sticker img { object-fit: contain; padding: 4%; }

.mw-actions {
  position: relative;
  z-index: 2;
  flex: none;
  display: flex;
  align-items: center;
  gap: clamp(8px, 4cqw, 16px);
  color: var(--mw-muted);
  font-size: clamp(7px, 2.8cqw, 10px);
  line-height: 1;
}
.mw-count { display: inline-flex; align-items: center; gap: 3px; }
.mw-count svg { width: clamp(10px, 4cqw, 14px); height: clamp(10px, 4cqw, 14px); fill: currentColor; flex: none; }
.mw-cta {
  margin-left: auto;
  overflow: hidden;
  color: var(--mw-primary);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mw-empty {
  position: relative;
  z-index: 2;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  color: var(--mw-muted);
  text-align: center;
}
.mw-empty-mark {
  display: grid;
  place-items: center;
  width: clamp(26px, 12cqw, 40px);
  height: clamp(26px, 12cqw, 40px);
  border-radius: 50%;
  background: var(--mw-soft);
  color: var(--mw-primary);
  font-size: clamp(12px, 5.8cqw, 19px);
  font-weight: 800;
}
.mw-empty strong { color: var(--mw-ink); font-size: clamp(10px, 4.4cqw, 14px); }
.mw-empty small { font-size: clamp(7px, 3cqw, 10px); }
.mw-empty em { color: var(--mw-primary); font-style: normal; font-size: clamp(6px, 2.7cqw, 9px); font-weight: 700; }

@keyframes moments-widget-pulse {
  0%, 100% { transform: scale(0.88); opacity: 0.72; }
  50% { transform: scale(1.08); opacity: 1; }
}

@container (max-height: 150px) {
  .mw-text { -webkit-line-clamp: 1; }
  .mw-actions { display: none; }
  .mw-media-grid { min-height: 0; }
}
@container (max-width: 150px) {
  .mw-header { padding-right: 20px; }
  .mw-meta small { display: none; }
  .mw-text { display: none; }
  .mw-cta { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .moments-widget-unread i { animation: none; }
}
</style>
