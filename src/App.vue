<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { store, go, requestGroupCreate } from './store'
import { saveSettingsNow, settings } from './settings'
import { loadStickerLibrary } from './stickers'
import { backgroundLayerStyle } from './background-style'
import { normalizeImageUrl } from './image-utils'
import { resolveAvatarFrameSkinCss } from './avatar-frame-style'
import {
  chatState,
  closeChat,
  dismissNotification,
  openChat,
  openGroup,
  startChatEngine,
  stopChatEngine,
  saveChatDataNow,
} from './chat'
import { flushPersistence } from './persistence'
import { startMomentsEngine, stopMomentsEngine } from './moments'
import { startMailboxEngine, stopMailboxEngine } from './mailbox'
import { startAskEngine, stopAskEngine } from './ask-tool'
import { startAvatarEngine, stopAvatarEngine } from './avatar-lib'
import { startWishlistEngine, stopWishlistEngine } from './wishlist'
import { syncKeepAlive } from './keep-alive'
import { isNativeApp, notifyNativeReady } from './native-bridge'
import { splashPresetById } from './splash'
import LaunchSplash from './components/LaunchSplash.vue'
import HomeView from './views/HomeView.vue'
import LineGlyph from './components/LineGlyph.vue'
import WelcomeNoticeDialog from './components/WelcomeNoticeDialog.vue'

// 非首页模块按需加载，避免启动时一次性解析所有 APP 和组件。
const SmsView = defineAsyncComponent(() => import('./views/SmsView.vue'))
const AlbumView = defineAsyncComponent(() => import('./views/AlbumView.vue'))
const MusicView = defineAsyncComponent(() => import('./views/MusicView.vue'))
const JourneyView = defineAsyncComponent(() => import('./views/JourneyView.vue'))
const MomentsView = defineAsyncComponent(() => import('./views/MomentsView.vue'))
const SettingsView = defineAsyncComponent(() => import('./views/SettingsView.vue'))
const ProfileView = defineAsyncComponent(() => import('./views/ProfileView.vue'))
const StatsView = defineAsyncComponent(() => import('./views/StatsView.vue'))
const TarotView = defineAsyncComponent(() => import('./views/TarotView.vue'))
const MailboxView = defineAsyncComponent(() => import('./views/MailboxView.vue'))
const PomodoroView = defineAsyncComponent(() => import('./views/PomodoroView.vue'))
const QuestionnaireView = defineAsyncComponent(() => import('./views/QuestionnaireView.vue'))
const PeriodView = defineAsyncComponent(() => import('./views/PeriodView.vue'))
const AccountingView = defineAsyncComponent(() => import('./views/AccountingView.vue'))
const MemoryView = defineAsyncComponent(() => import('./views/MemoryView.vue'))
const WishlistView = defineAsyncComponent(() => import('./views/WishlistView.vue'))
const WorldSenseView = defineAsyncComponent(() => import('./views/WorldSenseView.vue'))
const WidgetsView = defineAsyncComponent(() => import('./views/WidgetsView.vue'))
const StickyView = defineAsyncComponent(() => import('./views/StickyView.vue'))
const AvatarLibView = defineAsyncComponent(() => import('./views/AvatarLibView.vue'))
const FeatureHubView = defineAsyncComponent(() => import('./views/FeatureHubView.vue'))
const ImageCropDialog = defineAsyncComponent(() => import('./components/ImageCropDialog.vue'))
const CallWindow = defineAsyncComponent(() => import('./components/CallWindow.vue'))
const MusicFloat = defineAsyncComponent(() => import('./components/MusicFloat.vue'))
const ListenInviteDialog = defineAsyncComponent(() => import('./components/ListenInviteDialog.vue'))
const PomodoroFloat = defineAsyncComponent(() => import('./components/PomodoroFloat.vue'))
const CardLibraryDialog = defineAsyncComponent(() => import('./components/CardLibraryDialog.vue'))
import { AVATAR_FRAME_BASE_CSS, BUBBLE_BASE_CSS, BUILTIN_AVATAR_FRAME_SKINS, BUILTIN_BUBBLE_SKINS } from './theme/skins'

const views = {
  home: HomeView,
  sms: SmsView,
  album: AlbumView,
  music: MusicView,
  journey: JourneyView,
  moments: MomentsView,
  settings: SettingsView,
  profile: ProfileView,
  stats: StatsView,
  tarot: TarotView,
  mail: MailboxView,
  pomodoro: PomodoroView,
  questionnaire: QuestionnaireView,
  period: PeriodView,
  accounting: AccountingView,
  memory: MemoryView,
  avatarLib: AvatarLibView,
  wishlist: WishlistView,
  worldSense: WorldSenseView,
  widgets: WidgetsView,
  sticky: StickyView,
  featureHub: FeatureHubView,
  cardLibrary: CardLibraryDialog,
}

const current = computed(() => views[store.page] || HomeView)
const WELCOME_NOTICE_KEY = 'zhengdu_welcome_notice_seen_v1'
const welcomeNoticeOpen = ref((() => {
  try { return localStorage.getItem(WELCOME_NOTICE_KEY) !== '1' } catch { return true }
})())
function closeWelcomeNotice() {
  welcomeNoticeOpen.value = false
  try { localStorage.setItem(WELCOME_NOTICE_KEY, '1') } catch {}
}
const launchSplashVisible = ref(false)
const launchSplashReady = ref(false)
const splashPreviewRequest = (() => {
  if (typeof window === 'undefined') return ''
  const requested = new URLSearchParams(window.location.search).get('splash') || ''
  return requested && splashPresetById(requested).kind !== 'none' ? requested : ''
})()
const activeSplashPresetId = computed(() => splashPreviewRequest || settings.splashPreset)
const activeSplashPreset = computed(() => splashPresetById(activeSplashPresetId.value))
const activeSplashConfig = computed(() =>
  settings.splashConfigs?.[activeSplashPresetId.value] || activeSplashPreset.value.defaults || {}
)
let launchSplashTimer = null

const dockItems = [
  { id: 'home', label: '主页', icon: 'home' },
  { id: 'cardLibrary', label: '字卡库', icon: 'cards' },
  { id: 'settings', label: '设置', icon: 'settings' },
  { id: 'profile', label: '我的', icon: 'user' },
]
const bubbleSkinOptions = computed(() => [...BUILTIN_BUBBLE_SKINS, ...(settings.customBubbleSkins || [])])
const avatarFrameOptions = computed(() => [...BUILTIN_AVATAR_FRAME_SKINS, ...(settings.customAvatarFrameSkins || [])])
const activeBubbleSkin = computed(
  () => bubbleSkinOptions.value.find((skin) => skin.id === settings.chatBubbleSkin) || BUILTIN_BUBBLE_SKINS[0]
)
const activeUserAvatarFrameSkin = computed(
  () => avatarFrameOptions.value.find((skin) => skin.id === settings.userAvatarFrameSkin) || BUILTIN_AVATAR_FRAME_SKINS[0]
)
const contactAvatarFrameSkinIds = computed(() => [
  ...new Set(chatState.contacts.map((contact) => String(contact.avatarFrameSkin || 'none')).filter((id) => id !== 'none')),
])
function normalizeSkinCssImages(css) {
  return String(css || '').replace(/url\(\s*(['"]?)(https?:\/\/[^)'"\s]+)\1\s*\)/gi, (match, quote, url) => {
    const normalized = normalizeImageUrl(url, { proxyHttp: true })
    return normalized ? `url("${normalized.replace(/"/g, '%22')}")` : match
  })
}

// 基础样式会先隐藏伪元素，避免主题自带贴图叠到皮肤上。
// 当前皮肤只要声明了实际的 ::before / ::after 内容，就显式恢复显示。
function enableDecorativePseudos(css) {
  return String(css || '').replace(/([^{}]+)\{([^{}]*)\}/g, (rule, selectors, body) => {
    if (!selectors.includes('::before') && !selectors.includes('::after')) return rule
    const content = body.match(/content\s*:\s*([^;]+)/i)?.[1]?.trim() || ''
    if (!content || /^none\b/i.test(content)) return rule
    if (/display\s*:\s*none/i.test(body)) return rule
    return `${selectors}{display:block!important;${body}}`
  })
}

function scopeAvatarFrameCss(css, side, scopeSuffix = '') {
  const targetClass = (side === 'user' ? '.echoes-avatar-user' : '.echoes-avatar-other') + scopeSuffix
  return String(css || '').replace(/([^{}]+)\{([^{}]*)\}/g, (rule, selectors, body) => {
    const selectorList = selectors.split(',').map((item) => item.trim()).filter(Boolean)
    if (!selectorList.some((selector) => selector.includes('.echoes-avatar-'))) return rule
    const scoped = [...new Set(selectorList.map((selector) =>
      selector.replaceAll('.echoes-avatar-user', targetClass).replaceAll('.echoes-avatar-other', targetClass)
    ))]
    return scoped.length ? `${scoped.join(',')}{${body}}` : ''
  })
}

function extendDecoratedCardCss(css) {
  return String(css || '').replace(/([^{}]+)\{([^{}]*)\}/g, (rule, selectors, body) => {
    if (!selectors.includes('::before') && !selectors.includes('::after')) return rule
    const extras = []
    if (selectors.includes('.echoes-bubble-user')) {
      extras.push(selectors.replaceAll('.echoes-bubble-user', '.decorated-card.from-me'))
    }
    if (selectors.includes('.echoes-bubble-other')) {
      extras.push(selectors.replaceAll('.echoes-bubble-other', '.decorated-card.from-other'))
    }
    if (!extras.length) return rule
    return `${rule}\n${[...new Set(extras)].join(',')}{${body}}`
  })
}

const bubbleSkinCss = computed(() =>
  BUBBLE_BASE_CSS + extendDecoratedCardCss(
    enableDecorativePseudos(normalizeSkinCssImages(activeBubbleSkin.value?.css || ''))
  )
)
const avatarFrameSkinCss = computed(() => {
  const userCss = enableDecorativePseudos(
    normalizeSkinCssImages(scopeAvatarFrameCss(resolveAvatarFrameSkinCss(activeUserAvatarFrameSkin.value), 'user'))
  )
  const contactCss = contactAvatarFrameSkinIds.value.map((skinId) => {
    const skin = avatarFrameOptions.value.find((item) => item.id === skinId)
    if (!skin) return ''
    const attribute = `[data-avatar-frame-skin-id="${skinId.replace(/"/g, '\\"')}"]`
    return enableDecorativePseudos(
      normalizeSkinCssImages(scopeAvatarFrameCss(resolveAvatarFrameSkinCss(skin), 'contact', attribute))
    )
  }).filter(Boolean).join('\n')
  return AVATAR_FRAME_BASE_CSS + userCss + contactCss
})
watch(
  () => [
    settings.chatBubbleSkin,
    settings.userAvatarFrameSkin,
    settings.contactAvatarFrameSkin,
    ...chatState.contacts.map((contact) => `${contact.id}:${contact.avatarFrameSkin || 'none'}`),
  ],
  () => {
    document.documentElement.dataset.bubbleSkin = activeBubbleSkin.value?.id || 'default'
    document.documentElement.dataset.userAvatarFrameSkin = activeUserAvatarFrameSkin.value?.id || 'none'
    document.documentElement.dataset.contactAvatarFrameSkin = 'per-contact'
    document.documentElement.dataset.avatarFrameSkin = 'independent'
  },
  { immediate: true }
)
const dockHovered = ref(null)
const anniversaryReminder = ref('')
const appTitles = {
  sms: '聊天',
  album: '相册',
  music: '音乐',
  journey: '日历',
  moments: '朋友圈',
  stats: '消息统计',
  tarot: '塔罗牌',
  mail: '信箱',
  pomodoro: '番茄钟',
  questionnaire: '问卷',
  period: '经期记录',
  accounting: '记账',
  memory: '纪念日',
  avatarLib: '头像库',
  wishlist: '我想要这个！',
  worldSense: '世界感知',
  widgets: '小组件',
  sticky: '便签',
  cardLibrary: '字卡库',
}
const isChatDetail = computed(
  () => store.page === 'sms' && Boolean(chatState.activeId || chatState.activeGroupId)
)
const showAppBar = computed(() =>
  Boolean(appTitles[store.page]) && !isChatDetail.value && store.page !== 'period'
)
const appTitle = computed(() => appTitles[store.page] || '')
const showDock = computed(() => ['home', 'cardLibrary', 'settings', 'profile'].includes(store.page))

watch(
  () => store.view,
  (view) => {
    document.documentElement.dataset.viewMode = view
  },
  { immediate: true }
)
watch(
  () => settings.siteTheme,
  (theme) => {
    document.documentElement.dataset.siteTheme = theme
  },
  { immediate: true }
)
function inferCustomFontFamily(input, configured) {
  const clean = String(configured || '').replace(/["'\\;{}]/g, '').trim().slice(0, 80)
  if (clean && clean !== 'ZhengduCustomFont') return clean
  const text = String(input || '')
  const queryMatch = text.match(/[?&]family=([^&:]+)/i)
  if (queryMatch) {
    const family = decodeURIComponent(queryMatch[1].replace(/\+/g, ' ')).split(',')[0].trim()
    if (family) return family.slice(0, 80)
  }
  const faceMatch = text.match(/font-family\s*:\s*["']?([^;"'}]+)/i)
  if (faceMatch) {
    const family = faceMatch[1].trim()
    if (family && !/^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/i.test(family)) return family.slice(0, 80)
  }
  return 'ZhengduCustomFont'
}
function applyCustomFont() {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  let style = document.getElementById('zhengdu-custom-font')
  let link = document.getElementById('zhengdu-custom-font-link')
  if (!style) {
    style = document.createElement('style')
    style.id = 'zhengdu-custom-font'
    document.head.appendChild(style)
  }
  if (!link) {
    link = document.createElement('link')
    link.id = 'zhengdu-custom-font-link'
    link.rel = 'stylesheet'
  }
  const input = String(settings.customFontUrl || '').trim()
  const family = inferCustomFontFamily(input, settings.customFontFamily)
  root.style.setProperty('--custom-font-family', `"${family}"`)
  style.textContent = ''
  link.remove()
  if (input) {
    const cssText = /@(?:font-face|import|charset)/i.test(input)
    const stylesheet = /^https?:\/\//i.test(input) && (/\.css(?:[?#]|$)/i.test(input) || /fonts\.(?:googleapis\.com|loli\.net|bunny\.net)\/css/i.test(input))
    if (cssText) {
      style.textContent = input
    } else if (stylesheet) {
      link.href = input
      document.head.appendChild(link)
    } else {
      style.textContent = `@font-face { font-family: "${family}"; src: url("${input.replace(/"/g, '\\"')}"); font-display: swap; }`
    }
  }
  root.dataset.font = settings.siteFont
  root.dataset.customFontReady = settings.siteFont === 'custom' && input ? 'true' : 'false'
}

watch(
  () => [settings.siteFont, settings.customFontUrl, settings.customFontFamily],
  applyCustomFont,
  { immediate: true }
)

watch(
  () => settings.keepAliveEnabled,
  () => syncKeepAlive(),
  { immediate: true }
)
function hexToRgb(color) {
  const match = /^#([0-9a-fA-F]{6})$/.exec(String(color || ''))
  if (!match) return ''
  const value = Number.parseInt(match[1], 16)
  return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`
}

function applyUserThemeColors() {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const textColor = settings.themeTextColor || ''
  const appIconColor = settings.themeAppIconColor || ''
  const dockColor = settings.themeDockColor || ''
  const vars = {
    '--theme-text': textColor,
    '--theme-text-strong': textColor,
    '--theme-text-rgb': hexToRgb(textColor),
    '--app-icon-color': appIconColor,
    '--dock-color': dockColor,
    '--dock-active-color': dockColor,
  }
  for (const [name, value] of Object.entries(vars)) {
    if (value) root.style.setProperty(name, value)
    else root.style.removeProperty(name)
  }
}

watch(
  () => [settings.themeTextColor, settings.themeAppIconColor, settings.themeDockColor],
  applyUserThemeColors,
  { immediate: true }
)
function checkAnniversaryReminder() {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(settings.anniversaryDate || ''))
  if (!match) return
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const base = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  let target = new Date(today.getFullYear(), base.getMonth(), base.getDate())
  if (settings.anniversaryMode !== 'until' && target < today) {
    target = new Date(today.getFullYear() + 1, base.getMonth(), base.getDate())
  }
  const days = Math.round((target.getTime() - today.getTime()) / 86400000)
  if (![0, 1, 2].includes(days)) return
  const dateLabel = `${target.getMonth() + 1}月${target.getDate()}日`
  const title = String(settings.anniversaryTitle || '纪念日').trim()
  const years = target.getFullYear() - base.getFullYear()
  if (days === 2) anniversaryReminder.value = `距离 ${dateLabel} 还有两天`
  else if (days === 1) anniversaryReminder.value = `距离 ${dateLabel} 还有一天`
  else anniversaryReminder.value = years > 0
    ? `今天是 ${dateLabel} · ${title} ${years} 周年`
    : `今天是 ${dateLabel} · ${title}`
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const key = `zhengdu_anniversary_reminder_${todayKey}`
  try {
    if (localStorage.getItem(key) === anniversaryReminder.value) anniversaryReminder.value = ''
  } catch {
    /* localStorage 不可用时仍显示提醒 */
  }
}

function dismissAnniversaryReminder() {
  if (!anniversaryReminder.value) return
  const now = new Date()
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const key = `zhengdu_anniversary_reminder_${todayKey}`
  try { localStorage.setItem(key, anniversaryReminder.value) } catch {}
  anniversaryReminder.value = ''
}

function handleBack() {
  if (store.page === 'cardLibrary') {
    store.cardLibraryContactId = null
    go('home')
    return
  }
  if (store.page === 'sms' && (chatState.activeId || chatState.activeGroupId)) {
    closeChat()
    return
  }
  go('home')
}

function goDock(page) {
  if (store.page === 'sms' && page !== 'sms') closeChat()
  if (page === 'cardLibrary') {
    if (!store.cardLibraryContactId) store.cardLibraryContactId = chatState.contacts[0]?.id || null
  }
  go(page)
}

function enterAppFromSplash() {
  if (!launchSplashVisible.value || !launchSplashReady.value) return
  launchSplashVisible.value = false
}
const homeBackgroundStyle = computed(() => {
  if (store.page !== 'home') return null
  return backgroundLayerStyle(settings.homeBackground, settings.homeBackgroundOpacity)
})

const toastSkin = computed(() => String(settings.toastSkin || 'default'))
const toastSkinClass = computed(() => toastSkin.value === 'default' ? '' : `skin-${toastSkin.value}`)
const toastTimeLabel = computed(() => {
  const createdAt = Number(chatState.notification?.createdAt) || Date.now()
  const minutes = Math.floor(Math.max(0, Date.now() - createdAt) / 60000)
  return minutes < 1 ? '刚刚' : `${minutes} 分钟前`
})
const toastSwipe = ref({ active: false, dx: 0, dy: 0 })
let toastPointer = null
let toastSuppressClick = false
let toastSuppressTimer = 0
const toastDragStyle = computed(() => {
  if (!toastSwipe.value.active) return {}
  const distance = Math.hypot(toastSwipe.value.dx, toastSwipe.value.dy)
  return {
    '--toast-drag-x': `${toastSwipe.value.dx}px`,
    '--toast-drag-y': `${toastSwipe.value.dy}px`,
    opacity: String(Math.max(0.28, 1 - distance / 260)),
  }
})
function onToastPointerDown(event) {
  if (event.button > 0) return
  toastPointer = { id: event.pointerId, startX: event.clientX, startY: event.clientY }
  toastSwipe.value = { active: true, dx: 0, dy: 0 }
  try { event.currentTarget?.setPointerCapture?.(event.pointerId) } catch {}
}
function onToastPointerMove(event) {
  if (!toastPointer || event.pointerId !== toastPointer.id) return
  toastSwipe.value = { active: true, dx: event.clientX - toastPointer.startX, dy: event.clientY - toastPointer.startY }
}
function finishToastSwipe(event, cancelled = false) {
  if (!toastPointer) return
  const dx = toastSwipe.value.dx
  const dy = toastSwipe.value.dy
  toastPointer = null
  try { event.currentTarget?.releasePointerCapture?.(event.pointerId) } catch {}
  const dismissed = !cancelled && (Math.abs(dx) >= 72 || dy <= -56)
  const dragged = Math.abs(dx) >= 8 || Math.abs(dy) >= 8
  toastSwipe.value = { active: false, dx: 0, dy: 0 }
  if (dragged) {
    toastSuppressClick = true
    window.clearTimeout(toastSuppressTimer)
    toastSuppressTimer = window.setTimeout(() => { toastSuppressClick = false }, 360)
  }
  if (dismissed) dismissNotification()
}
function onToastPointerUp(event) { finishToastSwipe(event, false) }
function onToastPointerCancel(event) { finishToastSwipe(event, true) }
function openNotification() {
  if (toastSuppressClick) return
  const notice = chatState.notification
  if (!notice) return
  if (notice.actionPage === 'moments') {
    go('moments')
    dismissNotification()
    return
  }
  if (notice.actionPage === 'mail') {
    go('mail')
    dismissNotification()
    return
  }
  if (notice.actionPage === 'music') {
    go('music')
    dismissNotification()
    return
  }
  if (notice.actionPage === 'wishlist') {
    go('wishlist')
    if (notice.actionId) window.dispatchEvent(new CustomEvent('zhengdu:wish-order', { detail: { id: notice.actionId } }))
    dismissNotification()
    return
  }
  if (!notice.contactId) {
    go('home')
    dismissNotification()
    return
  }
  go('sms')
  if (notice.conversationType === 'group') openGroup(notice.contactId)
  else openChat(notice.contactId)
  dismissNotification()
}

watch(
  () => store.unreadSms,
  (count) => {
    document.title = count ? `(${count}) 争渡` : '争渡'
  },
  { immediate: true }
)

const flushBeforeExit = () => {
  saveChatDataNow()
  saveSettingsNow()
  flushPersistence()
}
const onVisibilityHidden = () => {
  if (document.visibilityState === 'hidden') flushBeforeExit()
}


onMounted(() => {
  window.addEventListener('pagehide', flushBeforeExit)
  window.addEventListener('beforeunload', flushBeforeExit)
  document.addEventListener('visibilitychange', onVisibilityHidden)
  if (splashPreviewRequest) store.view = 'phone'
  if ((isNativeApp() || splashPreviewRequest) && activeSplashPreset.value.kind !== 'none') {
    launchSplashVisible.value = true
    launchSplashReady.value = false
    launchSplashTimer = window.setTimeout(() => {
      launchSplashReady.value = true
    }, 2600)
  }
  window.__zhengduNativeBack = () => {
    if (store.page === 'cardLibrary') {
      store.cardLibraryContactId = null
      go('profile')
      return true
    }
    if (store.page === 'sms' && (chatState.activeId || chatState.activeGroupId)) {
      closeChat()
      return true
    }
    if (store.page !== 'home') {
      go('home')
      return true
    }
    return false
  }
  notifyNativeReady()
  checkAnniversaryReminder()
  startChatEngine()
  startAskEngine()
  startMomentsEngine()
  startMailboxEngine()
  startAvatarEngine()
  startWishlistEngine()
  loadStickerLibrary().catch(() => {})
})

onUnmounted(() => {
  saveChatDataNow()
  saveSettingsNow()
  flushPersistence()
  window.removeEventListener('pagehide', flushBeforeExit)
  window.removeEventListener('beforeunload', flushBeforeExit)
  document.removeEventListener('visibilitychange', onVisibilityHidden)
  if (launchSplashTimer) window.clearTimeout(launchSplashTimer)
  if (toastSuppressTimer) window.clearTimeout(toastSuppressTimer)
  delete window.__zhengduNativeBack
  stopChatEngine()
  stopAskEngine()
  stopMomentsEngine()
  stopMailboxEngine()
  stopAvatarEngine()
  stopWishlistEngine()
})
</script>

<template>
   <transition name="launch-splash-fade">     <LaunchSplash       v-if="launchSplashVisible"       :preset-id="activeSplashPresetId"       :config="activeSplashConfig"       :ready="launchSplashReady"       @enter="enterAppFromSplash"     />   </transition>   <WelcomeNoticeDialog v-if="welcomeNoticeOpen" @close="closeWelcomeNotice" />   <component :is="'style'" v-if="bubbleSkinCss">{{ bubbleSkinCss }}</component>   <component :is="'style'" v-if="avatarFrameSkinCss">{{ avatarFrameSkinCss }}</component>   <div class="site-stage" :class="['stage-' + store.view, { 'stage-chat-detail': isChatDetail }]">     <div       class="echoes-app-shell echoes-app"       :class="['view-' + store.view, { 'chat-detail': isChatDetail, 'moments-page': store.page === 'moments' }]"     >       <div         v-if="homeBackgroundStyle"         class="app-custom-background"         :style="homeBackgroundStyle"       ></div>       <div v-if="!homeBackgroundStyle" class="echoes-app-overlay echoes-app-glow"></div>        <button v-if="anniversaryReminder" class="anniversary-reminder" type="button" @click="dismissAnniversaryReminder">         <span>✦ {{ anniversaryReminder }}</span>         <b aria-hidden="true">×</b>       </button>        <header v-if="showAppBar" class="app-topbar">         <button class="app-topbar-back" type="button" aria-label="返回" @click="handleBack"><LineGlyph type="back" /></button>         <h1>{{ appTitle }}</h1>         <button           v-if="store.page === 'sms' && !isChatDetail"           class="app-topbar-action"           type="button"           aria-label="发起群聊"           @click="requestGroupCreate"         >+</button>         <div v-else-if="store.page === 'mail'" id="app-topbar-page-actions" class="app-topbar-page-actions"></div>
         <span v-else class="app-topbar-spacer"></span>       </header>        <main         class="echoes-page site-main"         :class="{           'is-home': store.page === 'home',           'is-chat-detail': isChatDetail,           'is-moments': store.page === 'moments',           'is-card-library': store.page === 'cardLibrary',           'no-dock': !showDock,         }"       >         <transition name="page" mode="out-in">           <component :is="current" :key="store.page" />         </transition>       </main>        <nav v-if="showDock" class="global-dock">         <div class="dock-tilt" :class="{ 'has-hover': dockHovered }">           <button             v-for="item in dockItems"             :key="item.id"             type="button"             class="dock-button"             :class="{ active: store.page === item.id }"             :aria-label="item.label"             @mouseenter="dockHovered = item.id"             @mouseleave="dockHovered = null"             @click="goDock(item.id)"           >             <span class="dock-icon">               <LineGlyph :type="item.icon" />             </span>             <span class="dock-label">{{ item.label }}</span>           </button>         </div>       </nav>        <transition name="toast">
          <button
            v-if="chatState.notification"
            :class="['message-toast', toastSkinClass, { 'is-dragging': toastSwipe.active }]"
            :style="toastDragStyle"
            type="button"
            aria-live="polite"
            @click="openNotification"
            @pointerdown="onToastPointerDown"
            @pointermove="onToastPointerMove"
            @pointerup="onToastPointerUp"
            @pointercancel="onToastPointerCancel"
          >
            <span
              class="toast-avatar"
              :style="{ background: chatState.notification.color }"
            >
              <img
                v-if="chatState.notification.avatarImage"
                :src="chatState.notification.avatarImage"
                alt=""
              />
              <template v-else>{{ chatState.notification.avatar }}</template>
            </span>
            <span class="toast-main">
              <strong>{{ chatState.notification.name }}</strong>
              <span>{{ chatState.notification.text }}</span>
            </span>
            <time class="toast-time" :datetime="new Date(chatState.notification.createdAt || Date.now()).toISOString()">{{ toastTimeLabel }}</time>
          </button>
        </transition>        <CallWindow />       <MusicFloat />       <ListenInviteDialog />       <PomodoroFloat />       <ImageCropDialog />     </div>   </div> </template>

<style scoped>
 .app-topbar {   flex: none;   position: sticky;   top: 0;   z-index: 25;   width: 100%;   height: calc(52px + env(safe-area-inset-top));   padding-top: env(safe-area-inset-top);   display: grid;   grid-template-columns: 46px minmax(0, 1fr) auto;   align-items: center;   border-bottom: 1px solid var(--theme-border);   background: rgba(255, 255, 255, 0.9);   -webkit-backdrop-filter: blur(12px);   backdrop-filter: blur(12px); }  .app-topbar-back {   width: 34px;   height: 34px;   aspect-ratio: 1;   margin-left: 6px;   padding: 0;   display: grid;   place-items: center;   border: 1px solid var(--theme-border);   border-radius: 50%;   background: var(--theme-soft);   color: var(--theme-primary);   font-size: 18px;   line-height: 1;   cursor: pointer; }  .app-topbar h1 {   margin: 0;   text-align: center;   color: var(--theme-primary);   font-size: 13px;   font-weight: 800;   letter-spacing: 0.12em; }  .app-topbar-spacer {   width: 36px; }  .app-topbar-page-actions { min-width: 46px; margin-right: 4px; display: flex; align-items: center; justify-content: flex-end; gap: 5px; justify-self: end; }.app-topbar-action {   width: 40px;   height: 40px;   aspect-ratio: 1;   margin-right: 4px;   padding: 0;   display: grid;   place-items: center;   justify-self: end;   border: 1px solid var(--theme-border);   border-radius: 50%;   background: var(--theme-soft);   color: var(--theme-primary);   font-size: 20px;   line-height: 1;   cursor: pointer; }  .global-dock {   position: absolute;   left: 50%;   right: auto;   bottom: 14px;   z-index: 30;   width: min(300px, calc(100% - 28px));   transform: translateX(-50%);   perspective: 900px; }  .dock-tilt {   width: 100%;   min-height: 76px;   padding: 14px 22px 20px;   border: 1px solid rgba(255, 255, 255, 0.72);   border-radius: 25px;   background: rgba(255, 255, 255, 0.72);   box-shadow: 0 15px 40px rgba(var(--theme-primary-rgb), 0.2);   -webkit-backdrop-filter: blur(18px);   backdrop-filter: blur(18px);   display: flex;   align-items: center;   justify-content: space-around;   gap: 12px;   transform-style: preserve-3d;   transition: transform 0.28s ease-out;   will-change: transform; }  .dock-button {   position: relative;   flex: 1;   min-width: 0;   min-height: 42px;   padding: 3px 4px;   border: 0;   background: transparent;   box-shadow: none;   color: var(--dock-color, var(--theme-muted));   display: flex;   flex-direction: column;   align-items: center;   justify-content: center;   transform-style: preserve-3d;   transition: color 0.18s ease, opacity 0.18s ease, transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1); }  .dock-icon { display: grid; place-items: center; transition: transform 0.22s ease; } .dock-icon svg { width: 27px; height: 27px; display: block; } .dock-label {   position: absolute;   top: calc(100% + 2px);   left: 50%;   transform: translate(-50%, 5px);   color: var(--theme-text-strong);   font-size: 9px;   font-weight: 700;   line-height: 1;   white-space: nowrap;   opacity: 0;   pointer-events: none;   transition: opacity 0.2s ease, transform 0.2s ease; } .dock-button:hover, .dock-button.active { color: var(--dock-active-color, var(--theme-primary)); transform: translateZ(48px) scale(1.24); } .dock-button:hover .dock-label, .dock-button.active .dock-label { color: var(--dock-active-color, var(--theme-primary)); opacity: 1; transform: translate(-50%, 0); } .dock-tilt.has-hover .dock-button:not(:hover):not(.active) { opacity: 0.48; transform: scale(0.92); }  @media (prefers-reduced-motion: reduce) {   .dock-tilt { transform: none !important; }   .dock-button, .dock-icon, .dock-label { transition: none; } }  .echoes-app-shell.moments-page .app-topbar {   background: var(--theme-surface, #ffffff);   -webkit-backdrop-filter: none;   backdrop-filter: none; }  .site-main.is-card-library {   width: 100%;   max-width: none;   margin: 0;   padding: 0 !important;   overflow-y: auto; }  .site-main.is-card-library > section {   min-height: 100%; } .site-main.is-mochi-period {   width: 100%;   max-width: none;   margin: 0;   padding: 0 !important;   overflow: hidden; } .site-main.is-mochi-period > section {   height: 100%;   min-height: 0; } .site-main.is-moments {   width: 100%;   max-width: none;   margin: 0;   padding: 0 !important;   overflow-y: auto; }  .site-main.is-moments > section {   min-height: 100%; } .view-site .app-topbar {   position: sticky;   top: 0;   z-index: 80;   height: calc(50px + env(safe-area-inset-top));   padding-top: env(safe-area-inset-top);   box-shadow: 0 8px 22px rgba(var(--theme-primary-rgb), 0.1); }  .view-phone .global-dock {   bottom: calc(14px + env(safe-area-inset-bottom));   height: auto;   padding: 0; }  .view-site .global-dock {   position: fixed;   bottom: calc(18px + env(safe-area-inset-bottom));   height: auto;   padding: 0; }  .app-custom-background {   position: absolute;   inset: 0;   z-index: 0;   background-size: cover;   background-position: center;   background-repeat: no-repeat;   pointer-events: none; }  .view-site .app-custom-background {   position: fixed;   width: 100%;   height: 100%; }  .message-toast {   position: absolute;   top: 12px;   left: 50%;   z-index: 90;   transform: translateX(-50%);   width: min(330px, calc(100vw - 36px));   padding: 11px 13px;   display: flex;   align-items: center;   gap: 10px;   border: 2px solid var(--theme-border);   border-radius: 18px;   background: rgba(255, 255, 255, 0.96);   box-shadow: 0 14px 36px rgba(var(--theme-primary-rgb), 0.24);   text-align: left;   cursor: pointer;   -webkit-backdrop-filter: blur(12px);   backdrop-filter: blur(12px); }  .view-site .message-toast {   position: fixed;   top: 18px;   right: 18px;   left: auto;   transform: none; }  .toast-avatar {   flex: none;   width: 38px;   height: 38px;   border-radius: 50%;   display: grid;   place-items: center;   overflow: hidden;   color: #ffffff;   font-size: 14px;   font-weight: 800; }  .toast-avatar img {   width: 100%;   height: 100%;   object-fit: cover; }  .toast-main {   min-width: 0;   display: flex;   flex-direction: column;   gap: 2px; }  .toast-main strong {   font-size: 12px;   color: var(--theme-primary); }  .toast-main > span {   overflow: hidden;   color: var(--theme-text);   font-size: 11.5px;   line-height: 1.45;   text-overflow: ellipsis;   white-space: nowrap; }  .toast-enter-active, .toast-leave-active {   transition: opacity 0.2s ease; } .toast-enter-from, .toast-leave-to {   opacity: 0; } .global-dock { bottom: 8px; width: min(260px, calc(100% - 20px)); perspective: none; border: 0 !important; border-radius: 0 !important; background: transparent !important; box-shadow: none !important; } .dock-tilt { min-height: 54px; padding: 8px 16px 14px; border: 0 !important; border-radius: 22px; background: rgba(255,255,255,.9); box-shadow: 0 5px 16px rgba(var(--theme-primary-rgb), .13); backdrop-filter: blur(10px); transform: none !important; } .dock-button { min-height: 36px; transform: none !important; } .dock-button:hover, .dock-button.active, .dock-tilt.has-hover .dock-button:not(:hover):not(.active) { transform: none !important; } .dock-button:hover .dock-icon, .dock-button.active .dock-icon { transform: translateY(-1px) scale(1.06); } .view-phone .global-dock { bottom: calc(8px + env(safe-area-inset-bottom)); } .view-site .global-dock { bottom: calc(10px + env(safe-area-inset-bottom)); } .anniversary-reminder {   position: absolute;   z-index: 82;   top: calc(env(safe-area-inset-top, 0px) + 8px);   left: 50%;   width: min(330px, calc(100% - 28px));   transform: translateX(-50%);   padding: 9px 12px;   border: 1px solid var(--theme-border-soft);   border-radius: 12px;   background: var(--theme-surface);   color: var(--theme-primary);   box-shadow: 0 5px 18px rgba(var(--theme-shadow-rgb), 0.12);   display: flex;   align-items: center;   justify-content: space-between;   gap: 10px;   font-size: 10px;   font-weight: 700;   text-align: left; } .anniversary-reminder b { flex: none; color: var(--theme-muted); font-size: 15px; } .launch-splash-fade-leave-active { transition: opacity .35s ease, transform .35s ease; } .launch-splash-fade-leave-to { opacity: 0; transform: scale(1.025); }
/* Pure icon-only header controls (also covers teleported mailbox actions) */
.app-topbar :deep(button) { border: 0 !important; border-radius: 0 !important; background: transparent !important; box-shadow: none !important; }
.app-topbar :deep(button:hover) { background: transparent !important; }

/* 消息弹窗基础布局与滑动关闭 */
.message-toast {
  --toast-base-x: -50%;
  --toast-base-y: 0px;
  position: absolute;
  top: 12px;
  left: 50%;
  z-index: 90;
  width: min(330px, calc(100vw - 36px));
  padding: 11px 13px;
  display: flex;
  align-items: center;
  gap: 10px;
  border: 2px solid var(--theme-border);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 14px 36px rgba(var(--theme-primary-rgb), 0.24);
  color: var(--theme-text);
  text-align: left;
  cursor: pointer;
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  transform: translate(calc(var(--toast-base-x) + var(--toast-drag-x, 0px)), calc(var(--toast-base-y) + var(--toast-drag-y, 0px)));
  transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  will-change: transform, opacity;
}
.message-toast.is-dragging { transition: none; }
.view-site .message-toast {
  position: fixed;
  top: 18px;
  right: 18px;
  left: auto;
  --toast-base-x: 0px;
  transform: translate(var(--toast-drag-x, 0px), var(--toast-drag-y, 0px));
}
.toast-avatar {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
  color: #ffffff;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.02em;
}
.toast-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; filter: none !important; opacity: 1 !important; mix-blend-mode: normal !important; }
.toast-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
.toast-main strong { overflow: hidden; font-size: 12px; line-height: 1.3; color: var(--theme-primary); text-overflow: ellipsis; white-space: nowrap; }
.toast-main > span { overflow: hidden; color: var(--theme-text); font-size: 11.5px; line-height: 1.45; text-overflow: ellipsis; white-space: nowrap; }
.toast-time { flex: none; margin-left: auto; color: var(--theme-muted); font-size: 9px; letter-spacing: 0.1em; white-space: nowrap; }
.toast-enter-active, .toast-leave-active { transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1); }
.toast-enter-from, .toast-leave-to {
  opacity: 0;
  transform: translate(calc(var(--toast-base-x) + var(--toast-drag-x, 0px)), calc(var(--toast-base-y) + var(--toast-drag-y, 0px) - 10px)) scale(0.985);
}
.view-site .toast-enter-from, .view-site .toast-leave-to {
  transform: translate(var(--toast-drag-x, 0px), calc(var(--toast-drag-y, 0px) - 10px)) scale(0.985);
}

/* 除玻璃与雪雾外，其余皮肤不使用额外毛玻璃，保证和预览一致 */
.message-toast[class*="skin-"]:not(.skin-glass):not(.skin-frost) {
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}

/* 消息弹窗皮肤：按参考 HTML 原样移植，比例适配网站 */
.message-toast.skin-cream {
  background: #fffdf8;
  border: 1px solid rgba(35, 31, 27, .08);
  border-radius: 16px;
  box-shadow: 0 20px 44px -28px rgba(58, 48, 38, .55);
  color: #231f1b;
}
.message-toast.skin-cream .toast-avatar { background: linear-gradient(150deg, #ecdcc4, #c9a97f); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .5); }
.message-toast.skin-cream .toast-main strong { color: #2a2621; }
.message-toast.skin-cream .toast-main > span { color: #8c8378; }
.message-toast.skin-cream .toast-time { color: #b7ac9e; }

.message-toast.skin-glass {
  background: rgba(255, 255, 255, .55);
  border: 1px solid rgba(255, 255, 255, .78);
  border-radius: 18px;
  box-shadow: 0 24px 50px -28px rgba(64, 64, 74, .55), inset 0 1px 0 rgba(255, 255, 255, .7);
  -webkit-backdrop-filter: blur(20px) saturate(155%);
  backdrop-filter: blur(20px) saturate(155%);
  color: #2a2724;
}
.message-toast.skin-glass .toast-avatar { background: linear-gradient(150deg, #cfd9d2, #8fa79a); box-shadow: 0 0 0 2px rgba(255, 255, 255, .6); }
.message-toast.skin-glass .toast-main strong { color: #232120; }
.message-toast.skin-glass .toast-main > span { color: rgba(35, 33, 32, .6); }
.message-toast.skin-glass .toast-time { color: rgba(35, 33, 32, .34); }

.message-toast.skin-ink {
  background: #17161a;
  border: 1px solid rgba(255, 255, 255, .08);
  border-radius: 14px;
  box-shadow: 0 24px 46px -22px rgba(0, 0, 0, .68);
  color: #f6f3ec;
}
.message-toast.skin-ink .toast-avatar { background: linear-gradient(150deg, #40404a, #232329); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .14); color: #efe9dd; }
.message-toast.skin-ink .toast-main strong { color: #f7f4ee; }
.message-toast.skin-ink .toast-main > span { color: rgba(247, 244, 238, .58); }
.message-toast.skin-ink .toast-time { color: rgba(247, 244, 238, .32); }

.message-toast.skin-tape {
  background: #fbf6ea;
  border: 1px solid rgba(122, 101, 72, .18);
  border-radius: 6px;
  box-shadow: 7px 9px 24px -18px rgba(84, 66, 44, .75);
  transform: translate(calc(var(--toast-base-x) + var(--toast-drag-x, 0px)), calc(var(--toast-base-y) + var(--toast-drag-y, 0px) - 12px)) rotate(-.6deg);
}
.message-toast.skin-tape::before {
  content: '';
  position: absolute;
  top: -7px;
  left: 50%;
  width: 64px;
  height: 14px;
  border-radius: 1px;
  background: rgba(255, 255, 255, .62);
  box-shadow: 0 1px 2px rgba(92, 74, 50, .14);
  transform: translateX(-50%) rotate(-1.6deg);
  pointer-events: none;
}
.message-toast.skin-tape .toast-avatar { background: linear-gradient(150deg, #e3cbb0, #b1875c); border-radius: 50%; }
.message-toast.skin-tape .toast-main strong { font-family: Georgia, "Times New Roman", serif; font-size: 12.5px; font-style: italic; font-weight: 500; color: #4a3f30; }
.message-toast.skin-tape .toast-main > span { color: #7a6b55; }
.message-toast.skin-tape .toast-time { color: #a8987f; }
.message-toast.skin-tape.toast-enter-from, .message-toast.skin-tape.toast-leave-to {
  transform: translate(calc(var(--toast-base-x) + var(--toast-drag-x, 0px)), calc(var(--toast-base-y) + var(--toast-drag-y, 0px) - 12px)) rotate(-.6deg) scale(0.985);
}

.message-toast.skin-line {
  background: rgba(255, 255, 255, .94);
  border: 1px solid #1c1916;
  border-radius: 10px;
  box-shadow: none;
  padding-left: 16px;
  color: #1c1916;
}
.message-toast.skin-line::before {
  content: '';
  position: absolute;
  top: 10px;
  bottom: 10px;
  left: 0;
  width: 3px;
  border-radius: 0 2px 2px 0;
  background: #1c1916;
  pointer-events: none;
}
.message-toast.skin-line .toast-avatar { width: 32px; height: 32px; border-radius: 9px; background: #1c1916; color: #f6f3ec; font-size: 12px; }
.message-toast.skin-line .toast-main strong { font-size: 11.5px; font-weight: 700; letter-spacing: .08em; color: #1c1916; }
.message-toast.skin-line .toast-main > span { color: #7d766c; font-size: 10.5px; }
.message-toast.skin-line .toast-time { color: #1c1916; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 8.5px; letter-spacing: .06em; }

.message-toast.skin-mono {
  align-items: center;
  background: #fff;
  border: 1px solid rgba(20, 20, 20, .1);
  border-radius: 14px;
  box-shadow: 0 12px 28px -24px rgba(20, 20, 20, .55);
  color: #17161a;
}
.message-toast.skin-mono .toast-avatar { width: 34px; height: 34px; border-radius: 8px; background: linear-gradient(150deg, #bdbab5, #6f6c67); font-size: 12px; }
.message-toast.skin-mono .toast-main { gap: 3px; }
.message-toast.skin-mono .toast-main strong { color: #17161a; font-size: 12.5px; font-weight: 700; letter-spacing: .01em; }
.message-toast.skin-mono .toast-main > span { color: #8a8782; font-size: 11.5px; }
.message-toast.skin-mono .toast-time { align-self: center; margin-top: 0; color: #9b9791; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; letter-spacing: .04em; text-transform: uppercase; }

.message-toast.skin-quiet {
  background: #fff;
  border: 1px solid #eeebe6;
  border-radius: 10px;
  box-shadow: 0 10px 24px -24px rgba(40, 36, 30, .45);
  color: #2c2925;
}
.message-toast.skin-quiet::before {
  content: '';
  position: absolute;
  top: 7px;
  right: 10px;
  width: 36px;
  height: 16px;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='16' viewBox='0 0 36 16'%3E%3Cg stroke='%23231f1b' stroke-width='1.3' stroke-linecap='round' opacity='.32'%3E%3Cpath d='M3 4l8 4M17 2l7 4M26 9l5 4M30 3l3 3'/%3E%3C/g%3E%3C/svg%3E") no-repeat top right / 36px 16px;
  pointer-events: none;
}
.message-toast.skin-quiet .toast-avatar { width: 34px; height: 34px; border-radius: 9px; background: linear-gradient(150deg, #e4decf, #b8ac97); font-size: 12px; }
.message-toast.skin-quiet .toast-main { gap: 4px; padding-right: 24px; }
.message-toast.skin-quiet .toast-main strong { color: #2c2925; font-size: 11.5px; font-weight: 600; }
.message-toast.skin-quiet .toast-main > span { color: #9a978f; font-size: 10.5px; }
.message-toast.skin-quiet .toast-time { display: none; }

.message-toast.skin-frost {
  align-items: center;
  padding: 7px 16px 7px 7px;
  border: 1px solid rgba(255, 255, 255, .85);
  border-radius: 999px;
  background: rgba(255, 255, 255, .72);
  box-shadow: 0 20px 44px -26px rgba(64, 74, 84, .55);
  -webkit-backdrop-filter: blur(18px) saturate(130%);
  backdrop-filter: blur(18px) saturate(130%);
  color: #3d3a37;
}
.message-toast.skin-frost .toast-avatar { width: 46px; height: 46px; background: linear-gradient(150deg, #cdd8e0, #8d9aa5); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .5); }
.message-toast.skin-frost .toast-main { gap: 3px; }
.message-toast.skin-frost .toast-main strong { color: #3d3a37; font-size: 11.5px; font-weight: 600; }
.message-toast.skin-frost .toast-main > span { display: flex; align-items: center; gap: 4px; color: #85817b; font-size: 10px; }
.message-toast.skin-frost .toast-main > span::before {
  content: '';
  flex: none;
  width: 9px;
  height: 9px;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M2 2.6h8v5.2H6.2L4 10V7.8H2z' fill='%23827d76'/%3E%3C/svg%3E") center / contain no-repeat;
}
.message-toast.skin-frost .toast-time { display: none; }

.message-toast.skin-blush {
  padding: 7px 16px 7px 7px;
  border: 0;
  border-radius: 999px;
  background: linear-gradient(100deg, #fdf0f2 0%, #fffaf9 48%, #f7f5ff 100%);
  box-shadow: 0 18px 42px -30px rgba(186, 148, 158, .65), inset 0 0 0 1px rgba(255, 255, 255, .85);
  color: #4a4444;
}
.message-toast.skin-blush .toast-avatar { width: 48px; height: 48px; background: linear-gradient(150deg, #fbe2e6, #e6bcc6); color: #fff; font-size: 14px; box-shadow: 0 6px 14px -10px rgba(190, 140, 150, .9); }
.message-toast.skin-blush .toast-main { gap: 3px; }
.message-toast.skin-blush .toast-main strong { color: #4a4444; font-size: 11.5px; font-weight: 600; }
.message-toast.skin-blush .toast-main > span { color: #a29a9a; font-size: 10px; }
.message-toast.skin-blush .toast-time { color: #b6adad; font-size: 9px; letter-spacing: .04em; }

.message-toast.skin-veil {
  padding: 8px 16px 8px 8px;
  border: 1px solid #f1efec;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 16px 38px -28px rgba(80, 70, 60, .42);
  color: #43403c;
}
.message-toast.skin-veil .toast-avatar { width: 46px; height: 46px; background: linear-gradient(150deg, #efece7, #cdc7bd); color: #7d7770; font-size: 14px; }
.message-toast.skin-veil .toast-main { gap: 3px; padding-left: 10px; border-left: 1px solid #ece9e5; }
.message-toast.skin-veil .toast-main strong { color: #43403c; font-size: 11.5px; font-weight: 600; }
.message-toast.skin-veil .toast-main > span { color: #a5a09a; font-size: 10px; }
.message-toast.skin-veil .toast-time { display: none; }
</style>
