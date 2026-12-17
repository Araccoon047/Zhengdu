<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { CONTACT_AUTO_DEFAULTS, settings } from '../settings'
import { chatState, contactById, contactDisplayName, primaryContact, updateContact } from '../chat'
import { cropImage } from '../image-crop'
import { imageFileToMomentDataUrl } from '../image-utils'
import LineGlyph from '../components/LineGlyph.vue'
import MomentVideo from '../components/MomentVideo.vue'
import { loadStickerLibrary, mineStickerGroups, stickerState, stickersInGroups } from '../stickers'
import { MOMENTS_THEME_OPTIONS, momentsThemePalette } from '../moments-theme'
import { deleteMomentVideo, inspectMomentVideo, saveMomentVideoFile } from '../moment-video-store'
import {
  addMomentComment,
  addUserMoment,
  deleteMoment,
  markMomentsSeen,
  momentAgo,
  momentHandle,
  momentTime,
  momentsState,
  toggleMomentPin,
  toggleUserFavorite,
  toggleUserLike,
  updateUserMoment,
} from '../moments'

const NOTICE_SEEN_KEY = 'zhengdu_moments_notice_seen_v1'
const MOMENTS_DRAFT_KEY = 'zhengdu_moments_draft_v1'
const MOMENTS_DRAFT_TTL = 7 * 86400000
const MAX_MEDIA = 9
const TIME_FILTERS = [
  { id: 'all', label: '全部时间' },
  { id: 'today', label: '今天' },
  { id: 'yesterday', label: '昨天' },
  { id: 'week', label: '近一周' },
  { id: 'earlier', label: '更早' },
]
const AUTHOR_FILTERS = [
  { id: 'all', label: '全部' },
  { id: 'me', label: '我的' },
  { id: 'contact', label: '联系人' },
]
const tabs = [
  { id: 'posts', label: '动态' },
  { id: 'replies', label: '互动' },
  { id: 'favorites', label: '收藏' },
]

const MOMENT_SETTING_FIELDS = {
  postEnabled: { contact: 'momentsPostEnabled', global: 'momentsAutoPublishEnabled', type: 'toggle' },
  publishProbability: { contact: 'momentsPublishChance', global: 'momentsPublishChance', min: 0, max: 100 },
  dailyMaxMoments: { contact: 'momentsDailyMax', global: 'momentsDailyMax', min: 0, max: 99 },
  minPublishIntervalMin: { contact: 'momentsMinInterval', global: 'momentsMinInterval', min: 1, max: 1440 },
  maxPublishIntervalMin: { contact: 'momentsMaxInterval', global: 'momentsMaxInterval', min: 1, max: 1440 },
  publishCooldownMin: { contact: 'momentsCooldownMinutes', global: 'momentsCooldownMinutes', min: 0, max: 1440 },
  minCardsInMoment: { contact: 'momentsCardMin', global: 'momentsCardMin', min: 1, max: 99 },
  maxCardsInMoment: { contact: 'momentsCardMax', global: 'momentsCardMax', min: 1, max: 99 },
  useKaomojiProb: { contact: 'momentsKaomojiChance', global: 'momentsKaomojiChance', min: 0, max: 100 },
  useEmojiProb: { contact: 'momentsEmojiChance', global: 'momentsEmojiChance', min: 0, max: 100 },
  useStickerProb: { contact: 'momentsStickerChance', global: 'momentsStickerChance', min: 0, max: 100 },
  useImageProb: { contact: 'momentsImageChance', global: 'momentsImageChance', min: 0, max: 100 },
  multiCardProbability: { contact: 'momentsCommentMultiChance', global: 'momentsCommentMultiChance', min: 0, max: 100 },
  maxCardsInComment: { contact: 'momentsCommentMaxCards', global: 'momentsCommentMaxCards', min: 1, max: 20 },
  useStickerInComment: { contact: 'momentsCommentStickerChance', global: 'momentsCommentStickerChance', min: 0, max: 100 },
  useImageInComment: { contact: 'momentsCommentImageChance', global: 'momentsCommentImageChance', min: 0, max: 100 },
  useKaomojiInComment: { contact: 'momentsCommentKaomojiChance', global: 'momentsCommentKaomojiChance', min: 0, max: 100 },
  useEmojiInComment: { contact: 'momentsCommentEmojiChance', global: 'momentsCommentEmojiChance', min: 0, max: 100 },
  taCommentOnMyPostProbability: { contact: 'momentsCommentChance', global: 'momentsCommentChance', min: 0, max: 100 },
  taStickerProbability: { contact: 'momentsTaStickerChance', global: 'momentsTaStickerChance', min: 0, max: 100 },
  taStickerMinSec: { contact: 'momentsTaStickerDelayMinSec', global: 'momentsTaStickerDelayMinSec', min: 1, max: 3600 },
  taStickerMaxSec: { contact: 'momentsTaStickerDelayMaxSec', global: 'momentsTaStickerDelayMaxSec', min: 1, max: 3600 },
  stickerReplyProbability: { contact: 'momentsStickerReplyChance', global: 'momentsStickerReplyChance', min: 0, max: 100 },
  stickerReplyMinSec: { contact: 'momentsStickerReplyDelayMinSec', global: 'momentsStickerReplyDelayMinSec', min: 1, max: 3600 },
  stickerReplyMaxSec: { contact: 'momentsStickerReplyDelayMaxSec', global: 'momentsStickerReplyDelayMaxSec', min: 1, max: 3600 },
  likeProbability: { contact: 'momentsLikeChance', global: 'momentsLikeChance', min: 0, max: 100 },
  likeMinSec: { contact: 'momentsLikeDelayMinSec', global: 'momentsLikeDelayMinSec', min: 1, max: 3600 },
  likeMaxSec: { contact: 'momentsLikeDelayMaxSec', global: 'momentsLikeDelayMaxSec', min: 1, max: 3600 },
  commentProbability: { contact: 'momentsReplyChance', global: 'momentsReplyChance', min: 0, max: 100 },
  commentMinSec: { contact: 'momentsReplyDelayMinSec', global: 'momentsReplyDelayMinSec', min: 1, max: 3600 },
  commentMaxSec: { contact: 'momentsReplyDelayMaxSec', global: 'momentsReplyDelayMaxSec', min: 1, max: 3600 },
  replyProbability: { contact: 'momentsReplyAgainChance', global: 'momentsReplyAgainChance', min: 0, max: 100 },
  replyMinSec: { contact: 'momentsReplyAgainDelayMinSec', global: 'momentsReplyAgainDelayMinSec', min: 1, max: 3600 },
  replyMaxSec: { contact: 'momentsReplyAgainDelayMaxSec', global: 'momentsReplyAgainDelayMaxSec', min: 1, max: 3600 },
  returnLikeProbability: { contact: 'momentsReturnLikeChance', global: 'momentsReturnLikeChance', min: 0, max: 100 },
  taCollectProb: { contact: 'momentsFavoriteChance', global: 'momentsFavoriteChance', min: 0, max: 100 },
  dictionaryEnabled: { contact: 'momentsDictionaryEnabled', global: 'momentsDictionaryEnabled', type: 'toggle' },
}
const MOMENT_PAIRS = {
  minPublishIntervalMin: 'maxPublishIntervalMin',
  minCardsInMoment: 'maxCardsInMoment',
  taStickerMinSec: 'taStickerMaxSec',
  stickerReplyMinSec: 'stickerReplyMaxSec',
  likeMinSec: 'likeMaxSec',
  commentMinSec: 'commentMaxSec',
  replyMinSec: 'replyMaxSec',
}
const MOMENT_PAIR_REVERSES = Object.fromEntries(
  Object.entries(MOMENT_PAIRS).map(([minKey, maxKey]) => [maxKey, minKey])
)

const currentContact = computed(() => primaryContact())
const viewingContactId = ref('')
const viewedContact = computed(() => contactById(viewingContactId.value))
const isContactHome = computed(() => Boolean(viewedContact.value))
const draft = ref('')
const draftImages = ref([])
const draftStickers = ref([])
const draftVideo = ref('')
const draftVideoFile = ref(null)
const draftVideoPreviewUrl = ref('')
const draftVideoPoster = ref('')
const draftVideoDuration = ref(0)
const editingOriginalVideo = ref('')
const videoBusy = ref(false)
const composerOpen = ref(false)
const editingPostId = ref('')
const publishing = ref(false)
const imageError = ref('')
const composerNotice = ref('')
const stickerPickerOpen = ref(false)
const activeTab = ref('posts')
const activeCommentId = ref('')
const commentDraft = ref('')
const commentAttachment = ref(null)
const commentStickerPickerOpen = ref(false)
const commentError = ref('')
const replyTargetComment = ref(null)
const settingsOpen = ref(false)
const settingsScope = ref('default')
const settingsGroupOpen = ref({ g1: true, g2: false, g3: false })
const settingsSheetBody = ref(null)
const shareNotice = ref('')
const momentsRoot = ref(null)
const searchOpen = ref(false)
const searchQuery = ref('')
const searchInput = ref(null)
const timeFilterOpen = ref(false)
const activeTimeFilter = ref('all')
const activeAuthorFilter = ref('all')
const openMenuPostId = ref('')
const coverInput = ref(null)
const lightboxOpen = ref(false)
const lightboxItems = ref([])
const lightboxIndex = ref(0)
const lightboxDragX = ref(0)
const clock = ref(0)
const noticeSeenAt = ref(loadNoticeSeenAt())
let clockTimer = null
let shareNoticeTimer = 0
let revealObserver = null
let themedShell = null
let lightboxPointerId = null
let lightboxPointerStartX = 0

function loadNoticeSeenAt() {
  try {
    return Number(localStorage.getItem(NOTICE_SEEN_KEY)) || 0
  } catch {
    return 0
  }
}

const profileName = computed(() => (
  isContactHome.value
    ? viewedContact.value?.momentsName || contactDisplayName(viewedContact.value)
    : settings.momentsName || settings.userName || '我'
))
const profileHandle = computed(() => (
  '@' + String(profileName.value || 'user').trim().replace(/\s+/g, '_')
))
const profileAvatarImage = computed(() => (
  isContactHome.value
    ? viewedContact.value?.momentsAvatar || viewedContact.value?.avatarImage || ''
    : settings.momentsAvatar || settings.anniversaryAvatarB || ''
))
function momentColorHex(value) {
  const raw = String(value || '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw.toLowerCase() : ''
}
function momentHexRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16)
  return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`
}
function momentBgIsDark(hex) {
  const value = Number.parseInt(String(hex || '#ffffff').slice(1), 16)
  const red = (value >> 16) & 255
  const green = (value >> 8) & 255
  const blue = value & 255
  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) < 128
}
function applyMomentTextOverrides(palette) {
  const next = { ...palette }
  const text = momentColorHex(settings.momentsTextColor)
  if (text) {
    next['--theme-text'] = text
    next['--theme-text-strong'] = text
    next['--theme-text-rgb'] = momentHexRgb(text)
  }
  const muted = momentColorHex(settings.momentsMutedColor)
  if (muted) {
    next['--theme-muted'] = muted
    next['--theme-muted-rgb'] = momentHexRgb(muted)
  }
  return next
}
const momentsPaletteStyle = computed(() => applyMomentTextOverrides(momentsThemePalette(settings)))
const effectiveMomentTextColor = computed(() => momentColorHex(settings.momentsTextColor) || momentsPaletteStyle.value['--theme-text-strong'] || '#202020')
const effectiveMomentMutedColor = computed(() => momentColorHex(settings.momentsMutedColor) || momentsPaletteStyle.value['--theme-muted'] || '#858585')
const momentThemeIsDark = computed(() => momentBgIsDark(momentsPaletteStyle.value['--theme-bg']))
const momentAvatarShapeClass = computed(() => {
  const shape = ['circle', 'rounded', 'square'].includes(settings.momentsAvatarShape)
    ? settings.momentsAvatarShape
    : 'circle'
  return `avatar-${shape}`
})
const coverStyle = computed(() => {
  const cover = isContactHome.value
    ? viewedContact.value?.momentsCover || ''
    : settings.momentsBackground || ''
  if (!cover) return null
  const rawOpacity = isContactHome.value
    ? Number(viewedContact.value?.momentsCoverOpacity ?? 100)
    : Number(settings.momentsBackgroundOpacity ?? 100)
  const fit = isContactHome.value
    ? viewedContact.value?.momentsCoverFit === 'contain' ? 'contain' : 'cover'
    : settings.momentsCoverFit === 'contain' ? 'contain' : 'cover'
  const positionY = isContactHome.value
    ? Number(viewedContact.value?.momentsCoverPosY ?? 50)
    : Number(settings.momentsCoverPosY ?? 50)
  return {
    backgroundImage: `url("${cover.replace(/"/g, '%22')}")`,
    backgroundSize: fit,
    backgroundPosition: `center ${Math.max(0, Math.min(100, Number.isFinite(positionY) ? positionY : 50))}%`,
    opacity: Math.max(0, Math.min(100, Number.isFinite(rawOpacity) ? rawOpacity : 100)) / 100,
  }
})
const favoritePosts = computed(() => momentsState.posts.filter((post) => Boolean(post.favoriteByMe)))
const myStickers = computed(() => stickersInGroups(mineStickerGroups()).filter((sticker) => sticker?.src))
const draftMediaCount = computed(() => (
  draftImages.value.length
  + draftStickers.value.length
  + (draftVideo.value || draftVideoFile.value ? 1 : 0)
))
const canPublish = computed(() => Boolean(draft.value.trim() || draftMediaCount.value))
const canSubmitComment = computed(() => Boolean(commentDraft.value.trim() || commentAttachment.value?.src))
const composerDateText = computed(() => {
  const editingPost = editingPostId.value
    ? momentsState.posts.find((post) => post.id === editingPostId.value)
    : null
  const date = editingPost ? new Date(Number(editingPost.createdAt) || Date.now()) : new Date()
  const week = '日一二三四五六'.charAt(date.getDay())
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 · 星期${week}${editingPost ? ' · 原发布' : ''}`
})
const composerCountVisible = computed(() => draft.value.length >= 400)

const basePosts = computed(() => {
  const target = viewedContact.value
  if (isContactHome.value && target) {
    if (activeTab.value === 'favorites') {
      return momentsState.posts.filter((post) =>
        [...(post.likes || []), ...(post.comments || []), ...(post.contactFavorites || [])].some((item) => item.contactId === target.id)
      )
    }
    if (activeTab.value === 'replies') {
      return momentsState.posts.filter((post) =>
        (post.comments || []).some((comment) => comment.contactId === target.id)
      )
    }
    return momentsState.posts.filter(
      (post) => post.authorType === 'contact' && post.authorId === target.id
    )
  }
  return activeTab.value === 'favorites' ? favoritePosts.value : momentsState.posts
})

const filteredPosts = computed(() => {
  clock.value
  const query = searchQuery.value.trim().toLowerCase()
  let list = [...basePosts.value]
  if (!isContactHome.value && activeTab.value === 'posts') {
    if (activeAuthorFilter.value === 'me') list = list.filter((post) => post.authorType === 'me')
    else if (activeAuthorFilter.value === 'contact') list = list.filter((post) => post.authorType === 'contact')
  }
  if (query) {
    list = list.filter((post) => {
      const commentText = (post.comments || []).map((comment) => `${comment.name || ''} ${comment.text || ''}`).join(' ')
      return `${post.authorName || ''} ${post.text || ''} ${commentText}`.toLowerCase().includes(query)
    })
  }
  if (activeTimeFilter.value !== 'all') {
    list = list.filter((post) => timeBucketOf(post.createdAt) === activeTimeFilter.value)
  }
  return list.sort((a, b) => {
    const pinDiff = Number(b.pinned === true) - Number(a.pinned === true)
    if (pinDiff) return pinDiff
    return Number(b.createdAt || 0) - Number(a.createdAt || 0)
  })
})

const groupedPosts = computed(() => {
  clock.value
  const groups = []
  const byKey = new Map()
  for (const post of filteredPosts.value) {
    const pinnedGroup = post.pinned === true && !isContactHome.value && activeTab.value === 'posts'
    const key = pinnedGroup ? 'pinned' : timeBucketOf(post.createdAt)
    if (!byKey.has(key)) {
      const group = { key, label: pinnedGroup ? '置顶' : timeGroupLabel(post.createdAt), posts: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    byKey.get(key).posts.push(post)
  }
  return groups
})

const replyActivities = computed(() => {
  const activities = []
  for (const post of momentsState.posts) {
    if (!isContactHome.value && post.authorType !== 'me') continue
    for (const like of post.likes || []) {
      if (like.contactId === 'me') continue
      if (isContactHome.value && like.contactId !== viewedContact.value?.id) continue
      activities.push({
        id: `like-${post.id}-${like.contactId}`,
        type: 'like',
        name: like.name || 'TA',
        contactId: like.contactId,
        avatar: contactById(like.contactId)?.avatar || like.name?.slice(0, 1) || 'TA',
        avatarImage: contactById(like.contactId)?.avatarImage || '',
        postText: postExcerpt(post.text),
        createdAt: like.createdAt || post.createdAt,
        comment: '',
      })
    }
    for (const comment of post.comments || []) {
      if (comment.contactId === 'me') continue
      if (isContactHome.value && comment.contactId !== viewedContact.value?.id) continue
      activities.push({
        id: `comment-${comment.id}`,
        type: 'comment',
        name: comment.name || 'TA',
        contactId: comment.contactId,
        avatar: contactById(comment.contactId)?.avatar || comment.name?.slice(0, 1) || 'TA',
        avatarImage: contactById(comment.contactId)?.avatarImage || '',
        postText: postExcerpt(post.text),
        createdAt: comment.createdAt || post.createdAt,
        comment: comment.text || '',
      })
    }
    for (const favorite of post.contactFavorites || []) {
      if (isContactHome.value && favorite.contactId !== viewedContact.value?.id) continue
      activities.push({
        id: `favorite-${post.id}-${favorite.contactId}`,
        type: 'favorite',
        name: favorite.name || 'TA',
        contactId: favorite.contactId,
        avatar: contactById(favorite.contactId)?.avatar || favorite.name?.slice(0, 1) || 'TA',
        avatarImage: contactById(favorite.contactId)?.avatarImage || '',
        postText: postExcerpt(post.text),
        createdAt: favorite.createdAt || post.createdAt,
        comment: '',
      })
    }
  }
  return activities.sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
})
const unreadActivities = computed(() => (
  replyActivities.value.filter((activity) => Number(activity.createdAt || 0) > Number(noticeSeenAt.value || 0))
))

function postExcerpt(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  return clean.length > 46 ? `${clean.slice(0, 46)}…` : clean
}
function activityTime(createdAt) {
  const date = new Date(Number(createdAt) || Date.now())
  const now = new Date()
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  const day = (value) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())
  const diff = Math.floor((day(now) - day(date)) / 86400000)
  if (diff <= 0) return time
  if (diff === 1) return `昨天 ${time}`
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${time}`
}
function timeAgo(createdAt) {
  clock.value
  return momentAgo(createdAt)
}
function handleOf(post) {
  return momentHandle(post)
}
function postContact(post) {
  return post?.authorType === 'contact' ? contactById(post.authorId) : null
}
function authorNameOf(post) {
  if (post?.authorType === 'contact') {
    const contact = postContact(post)
    return contact?.momentsName || (contact ? contactDisplayName(contact) : post?.authorName) || 'TA'
  }
  return settings.momentsName || settings.userName || post?.authorName || '我'
}
function authorAvatarImageOf(post) {
  if (post?.authorType === 'contact') {
    const contact = postContact(post)
    return contact?.momentsAvatar || contact?.avatarImage || post?.authorAvatarImage || ''
  }
  return settings.momentsAvatar || settings.anniversaryAvatarB || post?.authorAvatarImage || ''
}
function authorAvatarTextOf(post) {
  if (post?.authorType === 'contact') {
    const contact = postContact(post)
    return contact?.avatar || post?.authorAvatar || 'TA'
  }
  return '我'
}
function authorColorOf(post) {
  const contact = postContact(post)
  return contact?.color || post?.authorColor || 'var(--theme-primary)'
}
function mediaOf(post) {
  const images = Array.isArray(post?.images) ? post.images : []
  const stickers = Array.isArray(post?.stickers) ? post.stickers : []
  const items = [
    ...images.map((src) => ({ src, kind: 'image' })),
    ...stickers.map((src) => ({ src, kind: 'sticker' })),
  ]
  if (post?.video) {
    items.push({ src: post.video, kind: 'video', poster: post.vposter || '' })
  }
  return items.filter((item) => item.src).slice(0, MAX_MEDIA)
}
function mediaGridClass(post) {
  const count = mediaOf(post).length
  if (count <= 1) return 'cols-1'
  if (count === 2 || count === 4) return 'cols-2'
  return 'cols-3'
}
function commentMediaOf(comment) {
  const images = Array.isArray(comment?.images) ? comment.images : []
  const stickers = Array.isArray(comment?.stickers) ? comment.stickers : []
  return [
    ...images.map((src) => ({ src, kind: 'image' })),
    ...stickers.map((src) => ({ src, kind: 'sticker' })),
  ].filter((item) => item.src)
}
function timeBucketOf(createdAt) {
  const date = new Date(Number(createdAt) || 0)
  const now = new Date()
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startYesterday = startToday - 86400000
  const stamp = date.getTime()
  if (stamp >= startToday) return 'today'
  if (stamp >= startYesterday) return 'yesterday'
  if (stamp >= startToday - 7 * 86400000) return 'week'
  return 'earlier'
}
function timeGroupLabel(createdAt) {
  const key = timeBucketOf(createdAt)
  if (key === 'today') return '今天'
  if (key === 'yesterday') return '昨天'
  const date = new Date(Number(createdAt) || Date.now())
  const now = new Date()
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日`
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

async function shareMoment(post) {
  const text = [post?.authorType === 'contact' ? post?.authorName : '', post?.text || '']
    .filter(Boolean).join('：').trim()
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
  shareNotice.value = '已复制朋友圈内容'
  window.clearTimeout(shareNoticeTimer)
  shareNoticeTimer = window.setTimeout(() => { shareNotice.value = '' }, 1600)
}
function openMomentLightbox(post, mediaIndex) {
  const media = mediaOf(post)
  const clicked = media[mediaIndex]
  if (!clicked || clicked.kind === 'video') return
  const visual = media.filter((item) => item.kind !== 'video')
  const targetIndex = visual.findIndex((item) => item.kind === clicked.kind && item.src === clicked.src)
  if (!visual.length) return
  lightboxItems.value = visual.map((item) => ({ src: item.src, kind: item.kind }))
  lightboxIndex.value = Math.max(0, targetIndex)
  lightboxDragX.value = 0
  lightboxPointerId = null
  lightboxOpen.value = true
}
function closeLightbox() {
  lightboxOpen.value = false
  lightboxItems.value = []
  lightboxIndex.value = 0
  lightboxDragX.value = 0
  lightboxPointerId = null
}
function stepLightbox(delta) {
  const total = lightboxItems.value.length
  if (total <= 1) return
  lightboxIndex.value = ((lightboxIndex.value + delta) % total + total) % total
  lightboxDragX.value = 0
}
function onLightboxKeydown(event) {
  if (!lightboxOpen.value) return
  if (event.key === 'Escape') closeLightbox()
  else if (event.key === 'ArrowLeft') stepLightbox(-1)
  else if (event.key === 'ArrowRight') stepLightbox(1)
}
function onLightboxPointerDown(event) {
  if (lightboxItems.value.length <= 1) return
  lightboxPointerId = event.pointerId
  lightboxPointerStartX = event.clientX
  lightboxDragX.value = 0
  event.currentTarget.setPointerCapture?.(event.pointerId)
}
function onLightboxPointerMove(event) {
  if (lightboxPointerId !== event.pointerId) return
  lightboxDragX.value = event.clientX - lightboxPointerStartX
}
function onLightboxPointerUp(event) {
  if (lightboxPointerId !== event.pointerId) return
  const delta = lightboxDragX.value
  lightboxPointerId = null
  if (Math.abs(delta) >= 45) stepLightbox(delta < 0 ? 1 : -1)
  else lightboxDragX.value = 0
}
function observeMomentCards() {
  const root = momentsRoot.value
  if (!root) return
  const cards = [...root.querySelectorAll('.post-card.zero-tweet-card:not(.is-visible)')]
  if (!cards.length) return
  if (typeof IntersectionObserver === 'undefined') {
    cards.forEach((card) => card.classList.add('is-visible'))
    return
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.99) return
        const card = entry.target.closest('.zero-tweet-card')
        if (card) card.classList.add('is-visible')
        revealObserver.unobserve(entry.target)
      })
    }, { threshold: 1.0 })
  }
  cards.forEach((card) => {
    const avatar = card.querySelector('.zero-tweet-avatar')
    if (avatar) revealObserver.observe(avatar)
  })
}

function isLikedByMe(post) {
  return (post.likes || []).some((item) => item.contactId === 'me')
}
function openContactMoments(post) {
  if (post?.authorType !== 'contact' || !contactById(post.authorId)) return
  viewingContactId.value = post.authorId
  activeTab.value = 'posts'
  activeCommentId.value = ''
  openMenuPostId.value = ''
  activeAuthorFilter.value = 'all'
  searchQuery.value = ''
  searchOpen.value = false
  document.querySelector('.site-main')?.scrollTo({ top: 0, behavior: 'smooth' })
}
function closeContactMoments() {
  viewingContactId.value = ''
  activeTab.value = 'posts'
  activeCommentId.value = ''
  activeAuthorFilter.value = 'all'
  activeTimeFilter.value = 'all'
  searchQuery.value = ''
  searchOpen.value = false
}

function pickMomentCover() {
  if (isContactHome.value) return
  coverInput.value?.click()
}
async function onCoverPicked(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const result = await cropImage(file, {
      title: '裁剪朋友圈封面',
      aspectRatio: 16 / 9,
      lockAspect: true,
      shape: 'rect',
      maxSide: 1800,
      quality: 0.86,
    })
    if (result) {
      settings.momentsBackground = result
      settings.momentsBackgroundOpacity = 100
    }
  } catch (error) {
    imageError.value = error.message || '封面处理失败'
  }
}

function loadMomentDraft() {
  try {
    const raw = localStorage.getItem(MOMENTS_DRAFT_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    if (!saved || typeof saved.text !== 'string') return null
    if (Date.now() - (Number(saved.ts) || 0) > MOMENTS_DRAFT_TTL) {
      localStorage.removeItem(MOMENTS_DRAFT_KEY)
      return null
    }
    return saved
  } catch {
    return null
  }
}
function saveMomentDraft() {
  try {
    const text = draft.value.trim()
    const mediaCount = draftMediaCount.value
    if (!text && !mediaCount) {
      localStorage.removeItem(MOMENTS_DRAFT_KEY)
      return
    }
    localStorage.setItem(MOMENTS_DRAFT_KEY, JSON.stringify({ text, mediaCount, ts: Date.now() }))
  } catch {
    /* 忽略本地存储失败 */
  }
}
function clearMomentDraft() {
  try { localStorage.removeItem(MOMENTS_DRAFT_KEY) } catch { /* ignore */ }
}
function revokeDraftVideoPreview() {
  if (draftVideoPreviewUrl.value) {
    URL.revokeObjectURL(draftVideoPreviewUrl.value)
    draftVideoPreviewUrl.value = ''
  }
}
function resetDraft() {
  draft.value = ''
  draftImages.value = []
  draftStickers.value = []
  draftVideo.value = ''
  draftVideoFile.value = null
  draftVideoPoster.value = ''
  draftVideoDuration.value = 0
  revokeDraftVideoPreview()
  imageError.value = ''
  composerNotice.value = ''
  stickerPickerOpen.value = false
}
function openComposer(post = null) {
  openMenuPostId.value = ''
  videoBusy.value = false
  revokeDraftVideoPreview()
  if (post && post.authorType === 'me') {
    editingPostId.value = post.id
    editingOriginalVideo.value = post.video || ''
    draft.value = post.text || ''
    draftImages.value = [...(post.images || [])]
    draftStickers.value = [...(post.stickers || [])]
    draftVideo.value = post.video || ''
    draftVideoFile.value = null
    draftVideoPoster.value = post.vposter || ''
    draftVideoDuration.value = Number(post.vdur) || 0
    imageError.value = ''
    composerNotice.value = ''
    stickerPickerOpen.value = false
  } else {
    editingPostId.value = ''
    editingOriginalVideo.value = ''
    resetDraft()
    const saved = loadMomentDraft()
    if (saved) {
      draft.value = saved.text || ''
      if (Number(saved.mediaCount) > 0) {
        composerNotice.value = '接着上次没发完的：文字已经恢复，但上次的图片或视频没有带回。'
      }
    }
  }
  activeTab.value = 'posts'
  composerOpen.value = true
}
function closeComposer() {
  if (!editingPostId.value) saveMomentDraft()
  composerOpen.value = false
  editingPostId.value = ''
  editingOriginalVideo.value = ''
  resetDraft()
}
function toggleComposer() {
  if (composerOpen.value) closeComposer()
  else openComposer()
}
async function pickMomentImages(event) {
  const files = [...(event.target.files || [])].filter((file) => file.type.startsWith('image/'))
  event.target.value = ''
  if (!files.length) return
  imageError.value = ''
  composerNotice.value = ''
  for (const file of files) {
    if (draftMediaCount.value >= MAX_MEDIA) break
    try {
      const result = await imageFileToMomentDataUrl(file, { maxEdge: 800, quality: 0.86 })
      if (result) draftImages.value.push(result)
    } catch (error) {
      imageError.value = error.message || '图片处理失败'
    }
  }
}
async function pickMomentVideo(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (!file.type?.startsWith('video/')) {
    imageError.value = '请选择视频文件'
    return
  }
  if (!(draftVideo.value || draftVideoFile.value) && draftMediaCount.value >= MAX_MEDIA) {
    imageError.value = `最多添加 ${MAX_MEDIA} 个图片、表情包或视频`
    return
  }
  videoBusy.value = true
  imageError.value = ''
  composerNotice.value = ''
  revokeDraftVideoPreview()
  try {
    const info = await inspectMomentVideo(file)
    draftVideoFile.value = file
    draftVideoPreviewUrl.value = info.objectUrl
    draftVideoPoster.value = info.poster || ''
    draftVideoDuration.value = Number(info.duration) || 0
    draftVideo.value = ''
  } catch (error) {
    imageError.value = error.message || '视频读取失败'
  } finally {
    videoBusy.value = false
  }
}
function removeDraftImage(index) {
  draftImages.value.splice(index, 1)
}
function toggleDraftSticker(sticker) {
  const src = sticker?.src
  if (!src) return
  const index = draftStickers.value.indexOf(src)
  if (index >= 0) {
    draftStickers.value.splice(index, 1)
    return
  }
  if (draftMediaCount.value >= MAX_MEDIA) {
    imageError.value = `最多添加 ${MAX_MEDIA} 个图片、表情包或视频`
    return
  }
  imageError.value = ''
  draftStickers.value.push(src)
}
function removeDraftSticker(index) {
  draftStickers.value.splice(index, 1)
}
function removeDraftVideo() {
  revokeDraftVideoPreview()
  draftVideo.value = ''
  draftVideoFile.value = null
  draftVideoPoster.value = ''
  draftVideoDuration.value = 0
}
async function publishMoment() {
  if (publishing.value || !canPublish.value || videoBusy.value) return
  publishing.value = true
  imageError.value = ''
  try {
    let finalVideo = draftVideo.value
    let finalPoster = draftVideoPoster.value
    let finalDuration = draftVideoDuration.value
    if (draftVideoFile.value) {
      finalVideo = await saveMomentVideoFile(draftVideoFile.value)
      if (!finalVideo) throw new Error('视频保存失败')
    }
    const videoData = { src: finalVideo || '', poster: finalPoster || '', duration: finalDuration || 0 }
    const post = editingPostId.value
      ? updateUserMoment(editingPostId.value, draft.value, draftImages.value, draftStickers.value, videoData)
      : addUserMoment(draft.value, draftImages.value, draftStickers.value, videoData)
    if (!post) {
      imageError.value = '写点什么，或添加图片、表情包、视频'
      return
    }
    if (editingPostId.value && editingOriginalVideo.value && editingOriginalVideo.value !== finalVideo) {
      deleteMomentVideo(editingOriginalVideo.value).catch(() => {})
    }
    clearMomentDraft()
    editingPostId.value = ''
    editingOriginalVideo.value = ''
    composerOpen.value = false
    resetDraft()
    activeTab.value = 'posts'
  } catch (error) {
    imageError.value = error.message || '发布失败'
  } finally {
    publishing.value = false
  }
}

function toggleComment(post, comment = null) {
  if (activeCommentId.value === post.id && replyTargetComment.value?.id === comment?.id) {
    activeCommentId.value = ''
    replyTargetComment.value = null
    commentDraft.value = ''
    commentAttachment.value = null
    commentStickerPickerOpen.value = false
    commentError.value = ''
    return
  }
  activeCommentId.value = post.id
  replyTargetComment.value = comment
  commentDraft.value = ''
  commentAttachment.value = null
  commentStickerPickerOpen.value = false
  commentError.value = ''
  openMenuPostId.value = ''
}
async function pickCommentImage(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  commentError.value = ''
  try {
    const result = await imageFileToMomentDataUrl(file, { maxEdge: 800, quality: 0.86 })
    if (result) {
      commentAttachment.value = { kind: 'image', src: result }
      commentStickerPickerOpen.value = false
    }
  } catch (error) {
    commentError.value = error.message || '评论图片处理失败'
  }
}
function chooseCommentSticker(sticker) {
  if (!sticker?.src) return
  commentAttachment.value = { kind: 'sticker', src: sticker.src }
  commentStickerPickerOpen.value = false
  commentError.value = ''
}
function removeCommentAttachment() {
  commentAttachment.value = null
}
function submitComment(post) {
  if (!addMomentComment(post.id, commentDraft.value, replyTargetComment.value, commentAttachment.value)) return
  commentDraft.value = ''
  activeCommentId.value = ''
  replyTargetComment.value = null
  commentAttachment.value = null
  commentStickerPickerOpen.value = false
  commentError.value = ''
}

function activityAvatar(activity) {
  return contactById(activity?.contactId)?.momentsAvatar
    || activity?.avatarImage
    || currentContact.value?.avatarImage
    || ''
}
function activityAvatarText(activity) {
  return contactById(activity?.contactId)?.avatar
    || activity?.avatar
    || currentContact.value?.avatar
    || activity.name?.slice(0, 1)
    || 'TA'
}

const settingsContacts = computed(() => chatState.contacts.filter((contact) => contact && contact.id))
const settingsContact = computed(() => (
  settingsScope.value === 'default' ? null : contactById(settingsScope.value)
))
const settingsTargetLabel = computed(() => (
  settingsContact.value ? contactDisplayName(settingsContact.value) : '我的朋友圈'
))
const settingsScopeNote = computed(() => (
  settingsContact.value
    ? '只调这一位：没动过的格子跟随默认；这里改完会同步到联系人设置。'
    : '这里改的是所有联系人的默认值；选中某位联系人后可只改那一位。'
))
const settingsProfileName = computed(() => (
  settingsContact.value?.momentsName || (settingsContact.value ? '' : settings.momentsName || '')
))
const settingsProfileNamePlaceholder = computed(() => (
  settingsContact.value ? contactDisplayName(settingsContact.value) || 'TA' : settings.userName || '我'
))
const settingsProfileAvatar = computed(() => (
  settingsContact.value?.momentsAvatar || (settingsContact.value ? '' : settings.momentsAvatar || '')
))
const settingsCover = computed(() => (
  settingsContact.value?.momentsCover || (settingsContact.value ? '' : settings.momentsBackground || '')
))
const settingsCoverFit = computed(() => (
  settingsContact.value
    ? (settingsContact.value.momentsCoverFit === 'contain' ? 'contain' : 'cover')
    : (settings.momentsCoverFit === 'contain' ? 'contain' : 'cover')
))
const settingsCoverPosY = computed(() => {
  const raw = settingsContact.value ? settingsContact.value.momentsCoverPosY : settings.momentsCoverPosY
  return Math.max(0, Math.min(100, Number(raw ?? 50)))
})
const settingsCoverPreviewStyle = computed(() => {
  if (!settingsCover.value) return null
  return {
    backgroundImage: `url("${settingsCover.value.replace(/"/g, '%22')}")`,
    backgroundSize: settingsCoverFit.value,
    backgroundPosition: `center ${settingsCoverPosY.value}%`,
  }
})
const settingsContactGroups = computed(() => (
  (settingsContact.value?.cardGroups || []).filter((group) => group && !group.locked && group.id !== 'gift')
))
const scopedMomentAuto = computed(() => (
  settingsContact.value ? ensureMomentAuto(settingsContact.value.id) : null
))

function ensureMomentAuto(contactId) {
  if (!contactId) return null
  if (!settings.contactAutoSettings) settings.contactAutoSettings = {}
  if (!settings.contactAutoSettings[contactId]) {
    settings.contactAutoSettings[contactId] = {
      ...CONTACT_AUTO_DEFAULTS,
      ...(settings.momentsDefaults || {}),
    }
  }
  return settings.contactAutoSettings[contactId]
}

function normalizeMomentFieldValue(key, raw) {
  const def = MOMENT_SETTING_FIELDS[key]
  if (!def) return raw
  if (def.type === 'toggle') return Boolean(raw)
  const number = Math.round(Number(raw) || 0)
  return Math.max(def.min, Math.min(def.max, number))
}

function momentFieldValue(key) {
  const def = MOMENT_SETTING_FIELDS[key]
  if (!def) return ''
  if (key === 'taCollectProb') {
    if (settingsContact.value) {
      const auto = ensureMomentAuto(settingsContact.value.id)
      return auto.momentsFavoriteEnabled === false ? 0 : Number(auto.momentsFavoriteChance ?? 10)
    }
    return Number(settings.momentsFavoriteChance ?? 10)
  }
  if (settingsContact.value) {
    return ensureMomentAuto(settingsContact.value.id)[def.contact]
  }
  if (def.global && settings[def.global] !== undefined) return settings[def.global]
  return settings.momentsDefaults?.[def.contact] ?? CONTACT_AUTO_DEFAULTS[def.contact]
}

function writeMomentField(key, value) {
  const def = MOMENT_SETTING_FIELDS[key]
  if (!def) return
  const apply = (target) => {
    target[def.contact] = value
    if (key === 'taCollectProb') target.momentsFavoriteEnabled = Number(value) > 0
  }
  if (settingsContact.value) {
    apply(ensureMomentAuto(settingsContact.value.id))
    return
  }
  if (def.global) settings[def.global] = value
  if (!settings.momentsDefaults) settings.momentsDefaults = {}
  settings.momentsDefaults[def.contact] = value
  for (const contact of chatState.contacts) apply(ensureMomentAuto(contact.id))
}

function setMomentField(key, raw) {
  const value = normalizeMomentFieldValue(key, raw)
  writeMomentField(key, value)
  const partnerKey = MOMENT_PAIRS[key] || MOMENT_PAIR_REVERSES[key]
  if (!partnerKey) return
  const partnerValue = Number(momentFieldValue(partnerKey))
  if (MOMENT_PAIRS[key] && Number(value) > partnerValue) writeMomentField(partnerKey, value)
  else if (MOMENT_PAIR_REVERSES[key] && Number(value) < partnerValue) writeMomentField(partnerKey, value)
}

function setMomentProfileName(event) {
  const value = String(event.target.value || '').slice(0, 24)
  if (settingsContact.value) updateContact(settingsContact.value.id, { momentsName: value })
  else settings.momentsName = value
}

async function pickMomentSettingsAvatar(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const result = await cropImage(file, {
      title: '裁剪朋友圈头像',
      aspectRatio: 1,
      lockAspect: true,
      shape: 'circle',
      maxSide: 900,
      quality: 0.88,
    })
    if (!result) return
    if (settingsContact.value) updateContact(settingsContact.value.id, { momentsAvatar: result })
    else settings.momentsAvatar = result
  } catch (error) {
    imageError.value = error.message || '头像处理失败'
  }
}

function clearMomentSettingsAvatar() {
  if (settingsContact.value) updateContact(settingsContact.value.id, { momentsAvatar: '' })
  else settings.momentsAvatar = ''
}

function setMomentCoverFit(fit) {
  const value = fit === 'contain' ? 'contain' : 'cover'
  if (settingsContact.value) updateContact(settingsContact.value.id, { momentsCoverFit: value })
  else settings.momentsCoverFit = value
}

function setMomentCoverPosY(event) {
  const value = Math.max(0, Math.min(100, Math.round(Number(event.target.value) || 0)))
  if (settingsContact.value) updateContact(settingsContact.value.id, { momentsCoverPosY: value })
  else settings.momentsCoverPosY = value
}

async function pickMomentSettingsCover(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const result = await cropImage(file, {
      title: '裁剪朋友圈封面',
      aspectRatio: 16 / 9,
      lockAspect: true,
      shape: 'rect',
      maxSide: 1800,
      quality: 0.86,
    })
    if (!result) return
    if (settingsContact.value) {
      updateContact(settingsContact.value.id, { momentsCover: result, momentsCoverOpacity: 100 })
    } else {
      settings.momentsBackground = result
      settings.momentsBackgroundOpacity = 100
    }
  } catch (error) {
    imageError.value = error.message || '封面处理失败'
  }
}

function clearMomentSettingsCover() {
  if (settingsContact.value) updateContact(settingsContact.value.id, { momentsCover: '', momentsCoverOpacity: 100 })
  else {
    settings.momentsBackground = ''
    settings.momentsBackgroundOpacity = 100
  }
}

function toggleMomentCardGroup(groupId) {
  const contact = settingsContact.value
  if (!contact) return
  const auto = ensureMomentAuto(contact.id)
  const current = Array.isArray(auto.momentsCardGroupIds) ? [...auto.momentsCardGroupIds] : []
  const index = current.indexOf(groupId)
  if (index >= 0) current.splice(index, 1)
  else current.push(groupId)
  auto.momentsCardGroupIds = current
}

function isMomentCardGroupSelected(groupId) {
  if (!settingsContact.value) return false
  const auto = ensureMomentAuto(settingsContact.value.id)
  return Array.isArray(auto.momentsCardGroupIds) && auto.momentsCardGroupIds.includes(groupId)
}

function toggleMomentGroup(group) {
  settingsGroupOpen.value = {
    ...settingsGroupOpen.value,
    [group]: !settingsGroupOpen.value[group],
  }
}

function jumpMomentGroup(group) {
  settingsGroupOpen.value = { ...settingsGroupOpen.value, [group]: true }
  nextTick(() => {
    const body = settingsSheetBody.value
    const target = body?.querySelector(`[data-moment-group="${group}"]`)
    if (!body || !target) return
    body.scrollTo({ top: Math.max(0, target.offsetTop - 12), behavior: 'smooth' })
  })
}

function openMomentsSettings() {
  settingsScope.value = 'default'
  settingsGroupOpen.value = { g1: true, g2: false, g3: false }
  settingsOpen.value = true
}

function closeMomentsSettings() {
  settingsOpen.value = false
}

function applyMomentsShellTheme() {
  const shell = document.querySelector('.echoes-app-shell')
  if (!shell) return
  themedShell = shell
  for (const [key, value] of Object.entries(momentsPaletteStyle.value)) {
    shell.style.setProperty(key, value)
  }
}

function clearMomentsShellTheme() {
  if (!themedShell) return
  for (const key of Object.keys(momentsPaletteStyle.value)) themedShell.style.removeProperty(key)
  themedShell = null
}
function openNotices() {
  markNoticesSeen()
  activeTab.value = 'replies'
  openMenuPostId.value = ''
}
function markNoticesSeen() {
  const now = Date.now()
  noticeSeenAt.value = now
  try { localStorage.setItem(NOTICE_SEEN_KEY, String(now)) } catch { /* ignore */ }
}
function selectTab(id) {
  activeTab.value = id
  openMenuPostId.value = ''
  if (id === 'replies') markNoticesSeen()
}
function toggleSearch() {
  searchOpen.value = !searchOpen.value
  if (searchOpen.value) {
    activeTab.value = 'posts'
    nextTick(() => searchInput.value?.focus())
  } else {
    searchQuery.value = ''
  }
}
function clearSearch() {
  searchQuery.value = ''
  searchInput.value?.focus()
}
function toggleTimeFilter() {
  timeFilterOpen.value = !timeFilterOpen.value
}
function applyTimeFilter(id) {
  activeTimeFilter.value = id
  timeFilterOpen.value = false
}
function setAuthorFilter(id) {
  activeAuthorFilter.value = id
  if (activeTab.value !== 'posts') activeTab.value = 'posts'
  openMenuPostId.value = ''
}
function togglePostMenu(postId) {
  openMenuPostId.value = openMenuPostId.value === postId ? '' : postId
}
function togglePin(post) {
  toggleMomentPin(post.id)
  openMenuPostId.value = ''
}
function removePost(post) {
  deleteMoment(post.id)
  if (post?.video) deleteMomentVideo(post.video).catch(() => {})
  openMenuPostId.value = ''
  if (activeCommentId.value === post.id) {
    activeCommentId.value = ''
    replyTargetComment.value = null
  }
}

watch(filteredPosts, () => nextTick(observeMomentCards))
watch(activeTab, () => nextTick(observeMomentCards))
watch(momentsPaletteStyle, applyMomentsShellTheme, { deep: true })
watch(viewingContactId, (id) => {
  markMomentsSeen(id || '')
  nextTick(observeMomentCards)
})
watch(() => momentsState.posts.length, () => {
  nextTick(() => {
    if (activeTab.value === 'posts') markMomentsSeen(viewingContactId.value || '')
    observeMomentCards()
  })
})

onMounted(() => {
  applyMomentsShellTheme()
  markMomentsSeen()
  nextTick(observeMomentCards)
  window.addEventListener('keydown', onLightboxKeydown)
  if (!stickerState.loaded) loadStickerLibrary().catch(() => {})
  clockTimer = setInterval(() => { clock.value += 1 }, 60000)
})

onUnmounted(() => {
  clearMomentsShellTheme()
  revokeDraftVideoPreview()
  window.removeEventListener('keydown', onLightboxKeydown)
  clearInterval(clockTimer)
  window.clearTimeout(shareNoticeTimer)
  if (revealObserver) revealObserver.disconnect()
})
</script>
<template>
  <section class="moments" ref="momentsRoot" :class="{ 'theme-dark': momentThemeIsDark }" :style="momentsPaletteStyle" @click="openMenuPostId = ''">
    <input ref="coverInput" class="hidden-file" type="file" accept="image/*" @change="onCoverPicked" />

    <header class="profile-hero">
      <div class="profile-banner" :class="{ editable: !isContactHome }" @click="pickMomentCover">
        <div v-if="coverStyle" class="profile-banner-image" :style="coverStyle"></div>
        <div class="profile-banner-wash"></div>
        <button
          v-if="isContactHome"
          class="contact-home-back"
          type="button"
          aria-label="返回朋友圈"
          @click.stop="closeContactMoments"
        >
          <LineGlyph type="back" />
        </button>
        <span v-if="!isContactHome" class="profile-cover-hint">
          {{ coverStyle ? '点击更换封面' : '点击设置封面' }}
        </span>
        <span class="profile-avatar">
          <img v-if="profileAvatarImage" :src="profileAvatarImage" alt="" />
          <template v-else>{{ profileName.slice(0, 1) }}</template>
        </span>
      </div>

      <div class="profile-info">
        <span class="profile-handle">{{ profileHandle }}</span>
      </div>
    </header>

    <div class="moments-toolbar" @click.stop>
      <span class="moments-x-mark" aria-hidden="true">𝕏</span>
      <div class="moments-toolbar-actions">
        <button class="toolbar-icon-btn" type="button" title="搜索朋友圈" aria-label="搜索朋友圈" @click="toggleSearch">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2l4.4 4.4"/></svg>
        </button>
        <button class="toolbar-icon-btn" :class="{ active: timeFilterOpen || activeTimeFilter !== 'all' }" type="button" title="按时间看" aria-label="按时间看" @click="toggleTimeFilter">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.6" y="5.2" width="16.8" height="15.2" rx="2.6"/><path d="M3.6 9.9h16.8M8.1 3.1v3.6M15.9 3.1v3.6"/></svg>
        </button>
        <button class="toolbar-icon-btn" type="button" title="朋友圈设置" aria-label="朋友圈设置" @click="openMomentsSettings">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.4h7.4M16.2 8.4H20M4 15.6h3.8M12.8 15.6H20"/><circle cx="13.8" cy="8.4" r="2.1"/><circle cx="10.2" cy="15.6" r="2.1"/></svg>
        </button>
        <button class="toolbar-icon-btn" type="button" title="互动提醒" aria-label="互动提醒" @click="openNotices">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.1a5.7 5.7 0 00-5.7 5.7v3.3l-1.4 2.9c-.3.6.1 1.3.8 1.3h12.6c.7 0 1.1-.7.8-1.3l-1.4-2.9V9.8A5.7 5.7 0 0012 4.1z"/><path d="M10.1 19.4a2.2 2.2 0 003.8 0"/></svg>
          <span v-if="unreadActivities.length" class="toolbar-unread-dot" aria-hidden="true"></span>
        </button>
        <button class="toolbar-icon-btn add" type="button" title="发布朋友圈" aria-label="发布朋友圈" @click="openComposer()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.6v12.8M5.6 12h12.8"/></svg>
        </button>
      </div>
    </div>

    <transition name="compose-slide">
      <div v-if="searchOpen" class="moments-search-row" @click.stop>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2l4.4 4.4"/></svg>
        <input ref="searchInput" v-model="searchQuery" type="search" placeholder="搜索朋友圈内容或联系人" />
        <button type="button" aria-label="清除搜索" @click="clearSearch">×</button>
      </div>
    </transition>

    <transition name="compose-slide">
      <div v-if="timeFilterOpen" class="moments-time-row" @click.stop>
        <button
          v-for="item in TIME_FILTERS"
          :key="item.id"
          type="button"
          :class="{ active: activeTimeFilter === item.id }"
          @click="applyTimeFilter(item.id)"
        >
          {{ item.label }}
        </button>
      </div>
    </transition>

    <div v-if="!isContactHome && activeTab === 'posts'" class="author-filter-row" @click.stop>
      <button
        v-for="item in AUTHOR_FILTERS"
        :key="item.id"
        type="button"
        :class="{ active: activeAuthorFilter === item.id }"
        @click="setAuthorFilter(item.id)"
      >
        {{ item.label }}
      </button>
    </div>

    <nav class="tab-bar" aria-label="朋友圈内容分类" @click.stop>
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="tab-item"
        :class="{ active: activeTab === tab.id }"
        @click="selectTab(tab.id)"
      >
        {{ tab.label }}
      </button>
    </nav>

    <div v-if="activeTab === 'replies'" class="panel reply-panel">
      <article v-for="activity in replyActivities" :key="activity.id" class="activity-item">
        <span class="activity-avatar" :class="momentAvatarShapeClass">
          <img v-if="activityAvatar(activity)" :src="activityAvatar(activity)" alt="" />
          <template v-else>{{ activityAvatarText(activity) }}</template>
        </span>
        <div class="activity-main">
          <p class="activity-text">
            <strong>{{ activity.name }}</strong>
            {{ activity.type === 'like' ? '点赞了你的朋友圈' : activity.type === 'favorite' ? '收藏了你的朋友圈' : '评论了你的朋友圈' }}
          </p>
          <p v-if="activity.postText" class="activity-excerpt">{{ activity.postText }}</p>
          <div v-if="activity.comment" class="activity-comment">{{ activity.comment }}</div>
        </div>
        <time class="activity-time">{{ activityTime(activity.createdAt) }}</time>
      </article>

      <div v-if="!replyActivities.length" class="moments-empty">
        <div class="empty-mark">◌</div>
        <strong>还没有新的互动</strong>
        <span>联系人的点赞、收藏和评论会出现在这里。</span>
      </div>
    </div>

    <div v-else class="panel post-panel">
      <section v-for="group in groupedPosts" :key="group.key" class="moment-group">
        <div class="moment-group-label">{{ group.label }}</div>

        <article v-for="post in group.posts" :key="post.id" class="post-card zero-tweet-card">
          <header class="zero-tweet-header zero-anim-node">
            <span
              class="zero-tweet-avatar"
              :class="[momentAvatarShapeClass, { clickable: post.authorType === 'contact' }]"
              :style="{ background: authorColorOf(post) }"
              @click.stop="post.authorType === 'contact' && openContactMoments(post)"
            >
              <img v-if="authorAvatarImageOf(post)" :src="authorAvatarImageOf(post)" alt="" />
              <template v-else>{{ authorAvatarTextOf(post) }}</template>
            </span>
            <div class="zero-tweet-user-meta">
              <span class="zero-tweet-name">{{ authorNameOf(post) }}</span>
              <span class="zero-tweet-handle">{{ handleOf(post) }} · {{ timeAgo(post.createdAt) }}</span>
            </div>
            <span v-if="post.pinned" class="zero-tweet-pinned">置顶</span>
            <button
              v-if="post.authorType === 'me'"
              class="zero-tweet-more"
              type="button"
              aria-label="更多操作"
              @click.stop="togglePostMenu(post.id)"
            >···</button>
          </header>

          <div v-if="openMenuPostId === post.id && post.authorType === 'me'" class="zero-tweet-menu" @click.stop>
            <button type="button" @click="togglePin(post)">{{ post.pinned ? '取消置顶' : '置顶' }}</button>
            <button type="button" @click="openComposer(post)">编辑</button>
            <button type="button" class="danger" @click="removePost(post)">删除</button>
          </div>

          <p v-if="post.text" class="zero-tweet-text zero-anim-node">{{ post.text }}</p>

          <div
            v-if="mediaOf(post).length"
            class="zero-tweet-media-grid"
            :class="mediaGridClass(post)"
          >
            <div
              v-for="(item, index) in mediaOf(post)"
              :key="item.kind + index"
              class="zero-tweet-media-item zero-anim-node"
              :class="[`zero-media-seq-${Math.min(index + 1, 4)}`, { 'is-image': item.kind === 'image', 'is-sticker': item.kind === 'sticker', 'is-video': item.kind === 'video' }]"
              @click.stop="openMomentLightbox(post, index)"
            >
              <MomentVideo
                v-if="item.kind === 'video'"
                class="zero-tweet-video"
                :source="item.src"
                :poster="item.poster"
              />
              <img v-else :src="item.src" alt="" />
            </div>
          </div>

          <div class="zero-tweet-actions zero-anim-node">
            <div class="zero-tweet-actions-left">
              <button
                class="zero-tweet-action-btn"
                :class="{ active: isLikedByMe(post) }"
                type="button"
                :aria-label="`喜欢 ${post.likes?.length || 0}`"
                @click.stop="toggleUserLike(post.id)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-2.428.12-4.304 2.12-4.304 4.58 0 3.15 2.8 6.2 8.044 10.42l.956.77.956-.77c5.244-4.22 8.044-7.27 8.044-10.42 0-2.46-1.876-4.46-4.303-4.58zm-4.697 13.7c-4.781-3.9-7.25-6.6-7.25-9.12 0-1.44 1.065-2.61 2.457-2.68.99-.05 2.179.43 3.09 1.67l1.703 2.3 1.703-2.3c.911-1.24 2.1-1.72 3.09-1.67 1.392.07 2.457 1.24 2.457 2.68 0 2.52-2.469 5.22-7.25 9.12z"/></svg>
                <span>{{ post.likes?.length || 0 }}</span>
              </button>
              <button
                class="zero-tweet-action-btn"
                :class="{ active: activeCommentId === post.id }"
                type="button"
                :aria-label="`评论 ${post.comments?.length || 0}`"
                @click.stop="toggleComment(post)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.25c-4.421 0-8-3.58-8-8.01zm8.005-6c-3.317 0-6.005 2.69-6.005 6 0 3.37 2.77 6.08 6.138 6.01l.867-.02v2.24l5.706-3.16.531-.3c2.029-1.12 3.258-3.26 3.258-5.64 0-3.39-2.74-6.13-6.129-6.13H9.756z"/></svg>
                <span>{{ post.comments?.length || 0 }}</span>
              </button>
              <button
                class="zero-tweet-action-btn zero-tweet-favorite-btn"
                :class="{ active: post.favoriteByMe }"
                type="button"
                :aria-label="post.favoriteByMe ? '取消收藏' : '收藏'"
                @click.stop="toggleUserFavorite(post.id)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11a1 1 0 011 1v16l-6.5-4-6.5 4v-16a1 1 0 011-1z"/></svg>
                <span>{{ post.favoriteByMe ? '已收藏' : '收藏' }}</span>
              </button>
            </div>
            <button class="zero-tweet-share-btn" type="button" aria-label="分享" @click.stop="shareMoment(post)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.59l5.7 5.7-1.41 1.42L13 6.41V16h-2V6.41L7.71 9.71 6.3 8.29 12 2.59zM21 15l-.02 3.51c0 1.38-1.12 2.49-2.5 2.49H5.5C4.11 21.01 3 19.9 3 18.51V15h2v3.5c0 .28.22.5.5.5h12.98c.28 0 .5-.22.5-.5L19 15h2z"/></svg>
            </button>
          </div>

          <form
            v-if="activeCommentId === post.id"
            class="comment-compose"
            @submit.prevent="submitComment(post)"
            @click.stop
          >
            <div class="comment-input-wrap">
              <span v-if="replyTargetComment" class="reply-to-chip">
                回复 {{ replyTargetComment.name }}
                <button type="button" aria-label="取消回复" @click.stop="replyTargetComment = null">×</button>
              </span>
              <input v-model="commentDraft" type="text" maxlength="100" :placeholder="replyTargetComment ? `回复 ${replyTargetComment.name}…` : '写下评论…'" />
              <div class="comment-tools-row">
                <label class="comment-tool-btn">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5-9 9"/></svg>
                  <span>图片</span>
                  <input type="file" accept="image/*" @change="pickCommentImage" />
                </label>
                <button class="comment-tool-btn" type="button" @click.stop="commentStickerPickerOpen = !commentStickerPickerOpen">
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 007 0"/><circle cx="9" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="9.5" r="1" fill="currentColor" stroke="none"/></svg>
                  <span>表情包</span>
                </button>
                <span v-if="commentAttachment" class="comment-attachment-preview">
                  <img :src="commentAttachment.src" :class="{ sticker: commentAttachment.kind === 'sticker' }" alt="" />
                  <button type="button" aria-label="移除评论附件" @click.stop="removeCommentAttachment">×</button>
                </span>
              </div>
              <div v-if="commentStickerPickerOpen" class="comment-sticker-picker" @click.stop>
                <div v-if="myStickers.length" class="sticker-grid">
                  <button
                    v-for="sticker in myStickers"
                    :key="'comment-' + (sticker.id || sticker.src)"
                    class="sticker-item"
                    type="button"
                    @click="chooseCommentSticker(sticker)"
                  >
                    <img :src="sticker.src" alt="" />
                  </button>
                </div>
                <div v-else class="sticker-empty">还没有上传表情包。</div>
              </div>
              <div v-if="commentError" class="comment-error">{{ commentError }}</div>
            </div>
            <button type="submit" :disabled="!canSubmitComment">发送</button>
          </form>

          <div v-if="post.likes?.length || post.comments?.length" class="moment-social" @click.stop>
            <div v-if="post.likes?.length" class="like-line">
              <span>♥</span>{{ post.likes.map((item) => item.name).join('、') }}
            </div>
            <button
              v-for="comment in post.comments"
              :key="comment.id"
              type="button"
              class="comment-line"
              @click.stop="toggleComment(post, comment)"
            >
              <span class="comment-line-main">
                <strong>{{ comment.name }}：</strong><span v-if="comment.replyToName">回复 {{ comment.replyToName }}：</span>{{ comment.text }}
              </span>
              <span v-if="commentMediaOf(comment).length" class="comment-media-row">
                <img
                  v-for="(item, index) in commentMediaOf(comment)"
                  :key="item.kind + index"
                  :src="item.src"
                  :class="{ sticker: item.kind === 'sticker' }"
                  alt=""
                />
              </span>
            </button>
          </div>
        </article>
      </section>

      <div v-if="!filteredPosts.length" class="moments-empty">
        <div class="empty-mark">◌</div>
        <strong>{{ searchQuery.trim() ? '没有找到相关动态' : activeTab === 'favorites' ? '还没有收藏内容' : '朋友圈还没有内容' }}</strong>
        <span>
          {{ searchQuery.trim() ? '换一个关键词再试试。' : activeTab === 'favorites' ? '点击动态下方的收藏图标，就会出现在这里。' : '点击右上角加号，或等待 TA 发布朋友圈。' }}
        </span>
      </div>
    </div>

    <transition name="toast">
      <div v-if="shareNotice" class="share-toast">{{ shareNotice }}</div>
    </transition>

    <teleport to="body">
      <transition name="settings-pop">
        <div
          v-if="settingsOpen"
          class="moments-settings-layer"
          role="presentation"
          @click.self="closeMomentsSettings"
        >
          <section class="moments-settings-sheet" :style="momentsPaletteStyle" role="dialog" aria-modal="true" aria-label="朋友圈设置">
            <header class="moments-settings-head">
              <div>
                <strong>朋友圈设置</strong>
                <span>MOMENTS</span>
              </div>
              <button class="modal-x" type="button" aria-label="关闭设置" @click="closeMomentsSettings">×</button>
            </header>

            <div ref="settingsSheetBody" class="moments-settings-body">
              <div class="mm-owners" @click.stop>
                <button type="button" :class="{ on: settingsScope === 'default' }" @click="settingsScope = 'default'">默认</button>
                <button
                  v-for="contact in settingsContacts"
                  :key="contact.id"
                  type="button"
                  :class="{ on: settingsScope === contact.id }"
                  @click="settingsScope = contact.id"
                >
                  {{ contactDisplayName(contact) }}
                </button>
              </div>
              <p class="mm-scope-note">{{ settingsScopeNote }}</p>

              <div class="mm-jump-row">
                <button type="button" @click="jumpMomentGroup('g1')">TA 发圈</button>
                <button type="button" @click="jumpMomentGroup('g2')">TA 回应你</button>
                <button type="button" @click="jumpMomentGroup('g3')">提醒与外观</button>
              </div>

              <section class="mm-set-group" data-moment-group="g1">
                <button class="mm-set-group-head" type="button" :aria-expanded="settingsGroupOpen.g1" @click="toggleMomentGroup('g1')">
                  <b>TA 发圈</b>
                  <span>TA 自己发的那一条：多久发、里面放什么、评论区怎么写</span>
                </button>
                <div v-show="settingsGroupOpen.g1" class="mm-set-group-body">
                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>发圈节奏</b><span>TA 多久发一条、一天发几条</span></div>
                    <label class="mm-set-row">
                      <span class="mm-fl">会自己发动态</span>
                      <input type="checkbox" :checked="Boolean(momentFieldValue('postEnabled'))" @change="setMomentField('postEnabled', $event.target.checked)" />
                    </label>
                    <div class="mm-set-row">
                      <span class="mm-fl">主动发朋友圈概率</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('publishProbability')" @change="setMomentField('publishProbability', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">每天最多</span>
                      <input type="number" min="0" max="99" :value="momentFieldValue('dailyMaxMoments')" @change="setMomentField('dailyMaxMoments', $event.target.value)" />
                      <span class="mm-fu">条</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">发圈间隔</span>
                      <input type="number" min="1" max="1440" :value="momentFieldValue('minPublishIntervalMin')" @change="setMomentField('minPublishIntervalMin', $event.target.value)" />
                      <span class="mm-fu">–</span>
                      <input type="number" min="1" max="1440" :value="momentFieldValue('maxPublishIntervalMin')" @change="setMomentField('maxPublishIntervalMin', $event.target.value)" />
                      <span class="mm-fu">分钟</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">发完一条歇一歇</span>
                      <input type="number" min="0" max="1440" :value="momentFieldValue('publishCooldownMin')" @change="setMomentField('publishCooldownMin', $event.target.value)" />
                      <span class="mm-fu">分钟</span>
                    </div>
                    <template v-if="scopedMomentAuto">
                      <label class="mm-set-row">
                        <span class="mm-fl">指定时间点发帖</span>
                        <input v-model="scopedMomentAuto.momentsScheduledEnabled" type="checkbox" />
                      </label>
                      <label v-if="scopedMomentAuto.momentsScheduledEnabled" class="mm-set-row">
                        <span class="mm-fl">指定发帖时间</span>
                        <input v-model="scopedMomentAuto.momentsScheduledTime" type="time" />
                      </label>
                    </template>
                    <p class="mm-set-note">关掉「会自己发动态」后，这一位不再自动出现在朋友圈。</p>
                  </div>

                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>动态怎么拼</b><span>TA 发的那一条里放什么</span></div>
                    <div class="mm-set-row">
                      <span class="mm-fl">字卡数量</span>
                      <input type="number" min="1" max="99" :value="momentFieldValue('minCardsInMoment')" @change="setMomentField('minCardsInMoment', $event.target.value)" />
                      <span class="mm-fu">–</span>
                      <input type="number" min="1" max="99" :value="momentFieldValue('maxCardsInMoment')" @change="setMomentField('maxCardsInMoment', $event.target.value)" />
                      <span class="mm-fu">张</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">带颜文字</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('useKaomojiProb')" @change="setMomentField('useKaomojiProb', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">带 emoji</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('useEmojiProb')" @change="setMomentField('useEmojiProb', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">带表情包</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('useStickerProb')" @change="setMomentField('useStickerProb', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">带图片</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('useImageProb')" @change="setMomentField('useImageProb', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <label class="mm-set-row">
                      <span class="mm-fl">使用词典拼字</span>
                      <input type="checkbox" :checked="Boolean(momentFieldValue('dictionaryEnabled'))" @change="setMomentField('dictionaryEnabled', $event.target.checked)" />
                    </label>
                  </div>

                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>从哪些分类取词</b><span>TA 发圈与评论用哪几本字卡</span></div>
                    <template v-if="settingsContact && settingsContactGroups.length">
                      <div class="mm-chip-row">
                        <button
                          v-for="group in settingsContactGroups"
                          :key="group.id"
                          type="button"
                          class="mm-chip"
                          :class="{ on: isMomentCardGroupSelected(group.id) }"
                          @click="toggleMomentCardGroup(group.id)"
                        >
                          {{ group.name }}
                        </button>
                      </div>
                      <p class="mm-set-note">不勾选时使用这位联系人的全部可用字卡；多勾几组会从这些分组里混合取词。</p>
                    </template>
                    <p v-else class="mm-set-note">选中某位联系人后，可以指定 TA 发圈从哪些字卡分组取词。默认使用全部可用字卡。</p>
                  </div>

                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>TA 的评论怎么拼</b><span>TA 在评论区里放什么</span></div>
                    <div class="mm-set-row">
                      <span class="mm-fl">多卡连发</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('multiCardProbability')" @change="setMomentField('multiCardProbability', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">一条评论最多</span>
                      <input type="number" min="1" max="20" :value="momentFieldValue('maxCardsInComment')" @change="setMomentField('maxCardsInComment', $event.target.value)" />
                      <span class="mm-fu">张</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">带表情包</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('useStickerInComment')" @change="setMomentField('useStickerInComment', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">带图片</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('useImageInComment')" @change="setMomentField('useImageInComment', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">带颜文字</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('useKaomojiInComment')" @change="setMomentField('useKaomojiInComment', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">带 emoji</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('useEmojiInComment')" @change="setMomentField('useEmojiInComment', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                  </div>
                </div>
              </section>

              <section class="mm-set-group" data-moment-group="g2">
                <button class="mm-set-group-head" type="button" :aria-expanded="settingsGroupOpen.g2" @click="toggleMomentGroup('g2')">
                  <b>TA 回应你</b>
                  <span>你发了动态、你评了论，TA 会怎么接</span>
                </button>
                <div v-show="settingsGroupOpen.g2" class="mm-set-group-body">
                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>TA 对你的动态</b><span>你发圈之后，TA 自发的动作</span></div>
                    <div class="mm-set-row">
                      <span class="mm-fl">来点赞</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('likeProbability')" @change="setMomentField('likeProbability', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">来点赞的间隔</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('likeMinSec')" @change="setMomentField('likeMinSec', $event.target.value)" />
                      <span class="mm-fu">–</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('likeMaxSec')" @change="setMomentField('likeMaxSec', $event.target.value)" />
                      <span class="mm-fu">秒</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">来评论</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('taCommentOnMyPostProbability')" @change="setMomentField('taCommentOnMyPostProbability', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">来贴贴纸</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('taStickerProbability')" @change="setMomentField('taStickerProbability', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">来贴贴纸的间隔</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('taStickerMinSec')" @change="setMomentField('taStickerMinSec', $event.target.value)" />
                      <span class="mm-fu">–</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('taStickerMaxSec')" @change="setMomentField('taStickerMaxSec', $event.target.value)" />
                      <span class="mm-fu">秒</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">来收藏</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('taCollectProb')" @change="setMomentField('taCollectProb', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <p class="mm-set-note">「来评论」「来贴贴纸」「来收藏」填 0 就是关闭这一项。</p>
                  </div>

                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>你互动之后</b><span>你评论、回复、点赞或贴贴纸后，TA 怎么接</span></div>
                    <div class="mm-set-row">
                      <span class="mm-fl">你评论后 TA 接话</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('commentProbability')" @change="setMomentField('commentProbability', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">接话的间隔</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('commentMinSec')" @change="setMomentField('commentMinSec', $event.target.value)" />
                      <span class="mm-fu">–</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('commentMaxSec')" @change="setMomentField('commentMaxSec', $event.target.value)" />
                      <span class="mm-fu">秒</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">你回复后 TA 接话</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('replyProbability')" @change="setMomentField('replyProbability', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">接话的间隔</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('replyMinSec')" @change="setMomentField('replyMinSec', $event.target.value)" />
                      <span class="mm-fu">–</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('replyMaxSec')" @change="setMomentField('replyMaxSec', $event.target.value)" />
                      <span class="mm-fu">秒</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">你点赞后 TA 回赞</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('returnLikeProbability')" @change="setMomentField('returnLikeProbability', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">你贴贴纸后 TA 回贴</span>
                      <input type="number" min="0" max="100" :value="momentFieldValue('stickerReplyProbability')" @change="setMomentField('stickerReplyProbability', $event.target.value)" />
                      <span class="mm-fu">%</span>
                    </div>
                    <div class="mm-set-row">
                      <span class="mm-fl">回贴的间隔</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('stickerReplyMinSec')" @change="setMomentField('stickerReplyMinSec', $event.target.value)" />
                      <span class="mm-fu">–</span>
                      <input type="number" min="1" max="3600" :value="momentFieldValue('stickerReplyMaxSec')" @change="setMomentField('stickerReplyMaxSec', $event.target.value)" />
                      <span class="mm-fu">秒</span>
                    </div>
                  </div>
                </div>
              </section>

              <section class="mm-set-group" data-moment-group="g3">
                <button class="mm-set-group-head" type="button" :aria-expanded="settingsGroupOpen.g3" @click="toggleMomentGroup('g3')">
                  <b>提醒与外观</b>
                  <span>要不要提醒，以及这一页长什么样</span>
                </button>
                <div v-show="settingsGroupOpen.g3" class="mm-set-group-body">
                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>提醒</b><span>对所有联系人生效</span></div>
                    <label class="mm-set-row">
                      <span class="mm-fl">有新动静时提醒我</span>
                      <input v-model="settings.momentsNotifications" type="checkbox" />
                    </label>
                    <label class="mm-set-row">
                      <span class="mm-fl">允许其他联系人互相评论</span>
                      <input v-model="settings.allowContactsMutualComments" type="checkbox" />
                    </label>
                    <p class="mm-set-note">联系人发布朋友圈或与你互动时，在站内弹出提示。</p>
                  </div>

                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>朋友圈 APP 主题色</b><span>只改变朋友圈 APP 的配色</span></div>
                    <div class="mm-chip-row">
                      <button
                        v-for="item in MOMENTS_THEME_OPTIONS"
                        :key="item.id"
                        type="button"
                        class="mm-chip"
                        :class="{ on: settings.momentsTheme === item.id }"
                        @click="settings.momentsTheme = item.id"
                      >
                        {{ item.label }}
                      </button>
                    </div>
                    <label v-if="settings.momentsTheme === 'custom'" class="mm-set-row mm-color-row">
                      <span class="mm-fl">自定义底色</span>
                      <input v-model="settings.momentsThemeColor" type="color" />
                      <span class="mm-fu">{{ settings.momentsThemeColor }}</span>
                    </label>
                    <div class="mm-sec-head mm-subhead"><b>朋友圈字体颜色</b><span>分别设置副文本和主文本颜色</span></div>
                    <div class="mm-set-row mm-color-row">
                      <span class="mm-fl">UI 标签文字颜色（副文本）</span>
                      <input type="color" :value="effectiveMomentMutedColor" @input="settings.momentsMutedColor = $event.target.value" />
                      <span class="mm-fu">{{ effectiveMomentMutedColor }}</span>
                      <button v-if="settings.momentsMutedColor" type="button" class="mm-reset-color" @click="settings.momentsMutedColor = ''">跟随主题</button>
                    </div>
                    <div class="mm-set-row mm-color-row">
                      <span class="mm-fl">正文颜色（名字 / 正文 / 评论）</span>
                      <input type="color" :value="effectiveMomentTextColor" @input="settings.momentsTextColor = $event.target.value" />
                      <span class="mm-fu">{{ effectiveMomentTextColor }}</span>
                      <button v-if="settings.momentsTextColor" type="button" class="mm-reset-color" @click="settings.momentsTextColor = ''">跟随主题</button>
                    </div>
                  </div>

                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>头像形状</b><span>只作用于朋友圈动态与互动头像</span></div>
                    <div class="mm-chip-row">
                      <button type="button" class="mm-chip" :class="{ on: settings.momentsAvatarShape === 'circle' }" @click="settings.momentsAvatarShape = 'circle'">圆形</button>
                      <button type="button" class="mm-chip" :class="{ on: settings.momentsAvatarShape === 'rounded' }" @click="settings.momentsAvatarShape = 'rounded'">圆角</button>
                      <button type="button" class="mm-chip" :class="{ on: settings.momentsAvatarShape === 'square' }" @click="settings.momentsAvatarShape = 'square'">方形</button>
                    </div>
                  </div>

                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>{{ settingsTargetLabel }}的昵称与头像</b><span>只管朋友圈这一面</span></div>
                    <div class="mm-profile-row">
                      <span class="mm-avatar-preview" :class="momentAvatarShapeClass">
                        <img v-if="settingsProfileAvatar" :src="settingsProfileAvatar" alt="" />
                        <template v-else>{{ (settingsProfileName || settingsProfileNamePlaceholder || '我').slice(0, 1) }}</template>
                      </span>
                      <div class="mm-profile-actions">
                        <label class="mm-file-btn">更换头像<input type="file" accept="image/*" @change="pickMomentSettingsAvatar" /></label>
                        <button v-if="settingsProfileAvatar" type="button" class="mm-file-btn danger" @click="clearMomentSettingsAvatar">跟随聊天</button>
                      </div>
                    </div>
                    <label class="mm-set-row mm-name-row">
                      <span class="mm-fl">昵称</span>
                      <input type="text" maxlength="24" :value="settingsProfileName" :placeholder="settingsProfileNamePlaceholder" @input="setMomentProfileName" />
                    </label>
                    <p class="mm-set-note">留空就是跟随聊天里的名字；这里改的昵称和头像只出现在朋友圈页面。</p>
                  </div>

                  <div class="mm-set-section">
                    <div class="mm-sec-head"><b>封面</b><span>这一面顶部那张大图</span></div>
                    <div v-if="settingsCover" class="mm-cover-preview" :style="settingsCoverPreviewStyle"></div>
                    <div class="mm-profile-actions">
                      <label class="mm-file-btn">更换封面图<input type="file" accept="image/*" @change="pickMomentSettingsCover" /></label>
                      <button v-if="settingsCover" type="button" class="mm-file-btn danger" @click="clearMomentSettingsCover">恢复默认封面</button>
                    </div>
                    <div class="mm-chip-row">
                      <button type="button" class="mm-chip" :class="{ on: settingsCoverFit === 'contain' }" @click="setMomentCoverFit('contain')">完整 · 不裁切</button>
                      <button type="button" class="mm-chip" :class="{ on: settingsCoverFit === 'cover' }" @click="setMomentCoverFit('cover')">铺满 · 可拖动</button>
                    </div>
                    <label v-if="settingsCover" class="mm-set-row">
                      <span class="mm-fl">上下位置</span>
                      <input type="range" min="0" max="100" step="1" :value="settingsCoverPosY" @input="setMomentCoverPosY" />
                      <span class="mm-fu">{{ settingsCoverPosY }}%</span>
                    </label>
                    <p class="mm-set-note">「完整」保留整张封面；「铺满」填满区域，可调整上下位置。</p>
                  </div>
                </div>
              </section>
            </div>
          </section>
        </div>
      </transition>

      <transition name="settings-pop">
        <div
          v-if="composerOpen"
          class="moment-compose-layer"
          role="presentation"
          @click.self="closeComposer"
        >
          <section class="moment-compose-card" :style="momentsPaletteStyle" role="dialog" aria-modal="true" aria-label="发布朋友圈">
            <header class="compose-modal-head">
              <button class="compose-cancel" type="button" @click="closeComposer">取消</button>
              <strong>{{ editingPostId ? '编辑朋友圈' : '发一条' }}</strong>
              <button class="compose-submit" type="button" :disabled="!canPublish || publishing || videoBusy" @click="publishMoment">
                {{ editingPostId ? '保存' : '发布' }}
              </button>
            </header>

            <div class="compose-paper">
              <span class="compose-date">{{ composerDateText }}</span>
              <textarea v-model="draft" maxlength="500" placeholder="这一刻的想法…"></textarea>
              <span v-if="composerCountVisible" class="compose-count">{{ draft.length }} / 500</span>
            </div>

            <div v-if="draftImages.length || draftStickers.length || draftVideo || draftVideoFile || draftMediaCount < MAX_MEDIA" class="compose-preview-grid">
              <span v-for="(image, index) in draftImages" :key="'image-' + index" class="compose-preview-item">
                <img :src="image" alt="" />
                <button type="button" aria-label="移除照片" @click="removeDraftImage(index)">×</button>
              </span>
              <span v-for="(sticker, index) in draftStickers" :key="'sticker-' + index" class="compose-preview-item sticker">
                <img :src="sticker" alt="" />
                <button type="button" aria-label="移除表情包" @click="removeDraftSticker(index)">×</button>
              </span>
              <span v-if="draftVideoPreviewUrl || draftVideo" class="compose-preview-item video">
                <video v-if="draftVideoPreviewUrl" :src="draftVideoPreviewUrl" muted playsinline preload="metadata"></video>
                <MomentVideo v-else :source="draftVideo" :poster="draftVideoPoster" :controls="false" muted />
                <button type="button" aria-label="移除视频" @click="removeDraftVideo">×</button>
              </span>
              <label v-if="draftMediaCount < MAX_MEDIA" class="compose-preview-add" aria-label="添加图片">
                ＋
                <input type="file" accept="image/*" multiple @change="pickMomentImages" />
              </label>
            </div>
            <div v-if="composerNotice" class="composer-notice">{{ composerNotice }}</div>

            <div v-if="stickerPickerOpen" class="sticker-picker">
              <div class="sticker-picker-head">
                <strong>我的表情包</strong>
                <button type="button" @click="stickerPickerOpen = false">收起</button>
              </div>
              <div v-if="myStickers.length" class="sticker-grid">
                <button
                  v-for="sticker in myStickers"
                  :key="sticker.id || sticker.src"
                  class="sticker-item"
                  :class="{ active: draftStickers.includes(sticker.src) }"
                  type="button"
                  @click="toggleDraftSticker(sticker)"
                >
                  <img :src="sticker.src" alt="" />
                </button>
              </div>
              <div v-else class="sticker-empty">还没有上传表情包，去表情包 APP 添加后会显示在这里。</div>
            </div>

            <footer class="compose-tools">
              <label class="compose-tool-btn">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5-9 9"/></svg>
                <span>图片</span>
                <input type="file" accept="image/*" multiple @change="pickMomentImages" />
              </label>
              <button class="compose-tool-btn" type="button" @click="stickerPickerOpen = !stickerPickerOpen">
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 007 0"/><circle cx="9" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="9.5" r="1" fill="currentColor" stroke="none"/></svg>
                <span>表情包</span>
              </button>
              <label class="compose-tool-btn">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="6" width="14" height="12" rx="3"/><path d="m16 10.5 6-3.5v10l-6-3.5"/></svg>
                <span>{{ videoBusy ? '读取中' : '视频' }}</span>
                <input type="file" accept="video/*" @change="pickMomentVideo" />
              </label>
              <span class="compose-tip">{{ draftMediaCount }} / {{ MAX_MEDIA }}</span>
            </footer>
            <div v-if="imageError" class="image-error">{{ imageError }}</div>
          </section>
        </div>
      </transition>

      <transition name="settings-pop">
        <div
          v-if="lightboxOpen && lightboxItems.length"
          class="moment-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="查看朋友圈图片"
          @click.self="closeLightbox"
        >
          <button class="lightbox-close" type="button" aria-label="关闭图片" @click="closeLightbox">×</button>
          <button
            v-if="lightboxItems.length > 1"
            class="lightbox-nav prev"
            type="button"
            aria-label="上一张"
            @click.stop="stepLightbox(-1)"
          >‹</button>
          <div
            class="lightbox-stage"
            @pointerdown="onLightboxPointerDown"
            @pointermove="onLightboxPointerMove"
            @pointerup="onLightboxPointerUp"
            @pointercancel="onLightboxPointerUp"
          >
            <img
              :src="lightboxItems[lightboxIndex]?.src"
              :class="{ sticker: lightboxItems[lightboxIndex]?.kind === 'sticker' }"
              :style="{ transform: `translateX(${lightboxDragX}px)` }"
              alt=""
              draggable="false"
            />
          </div>
          <button
            v-if="lightboxItems.length > 1"
            class="lightbox-nav next"
            type="button"
            aria-label="下一张"
            @click.stop="stepLightbox(1)"
          >›</button>
          <div v-if="lightboxItems.length > 1" class="lightbox-counter">
            {{ lightboxIndex + 1 }} / {{ lightboxItems.length }}
          </div>
        </div>
      </transition>
    </teleport>
  </section>
</template>
<style scoped>
.moments {
  width: 100%;
  max-width: none;
  min-height: 100%;
  margin: 0;
  padding-bottom: 24px;
  border: 0;
  border-radius: 0;
  overflow: hidden;
  background: var(--theme-bg);
  color: var(--theme-text-strong);
  box-shadow: none;
}
.moments button { font-family: inherit; }
.hidden-file { display: none; }

.profile-hero { position: relative; background: var(--theme-surface); }
.profile-banner {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: visible;
  background: var(--theme-primary);
}
.profile-banner.editable { cursor: pointer; }
.profile-banner-image {
  position: absolute;
  inset: 0;
  background-position: center;
  background-repeat: no-repeat;
  background-size: cover;
  pointer-events: none;
}
.profile-banner-wash {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 55%, rgba(var(--theme-overlay-rgb), 0.14));
  pointer-events: none;
}
.profile-cover-hint {
  position: absolute;
  right: 14px;
  bottom: 12px;
  z-index: 3;
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.32);
  color: #fff;
  font-size: 9px;
  letter-spacing: 0.04em;
  pointer-events: none;
}
.contact-home-back {
  position: absolute;
  top: 14px;
  left: 14px;
  z-index: 4;
  width: 34px;
  height: 34px;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: #fff;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.contact-home-back svg { width: 34px; height: 34px; display: block; }
.profile-avatar {
  position: absolute;
  bottom: -54px;
  left: 24px;
  z-index: 2;
  width: 108px;
  height: 108px;
  border: 4px solid var(--theme-surface);
  border-radius: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--theme-primary-light);
  color: #fff;
  font-size: 30px;
  font-weight: 800;
  box-shadow: 0 8px 24px rgba(var(--theme-overlay-rgb), 0.2);
}
.profile-avatar > img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
.profile-info { padding: 64px 20px 14px; }
.profile-handle { color: var(--theme-muted); font-size: 13px; font-weight: 600; letter-spacing: 0.02em; }

.moments-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px 6px;
  background: var(--theme-surface);
  border-bottom: 1px solid var(--theme-border-soft);
}
.moments-x-mark { color: var(--theme-text-strong); font-size: 20px; font-weight: 800; line-height: 1; }
.moments-toolbar-actions { display: flex; align-items: center; gap: 6px; }
.toolbar-icon-btn {
  position: relative;
  width: 34px;
  height: 34px;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-text);
  display: grid;
  place-items: center;
  cursor: pointer;
  appearance: none;
}
.toolbar-icon-btn svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.65; stroke-linecap: round; stroke-linejoin: round; }
.toolbar-icon-btn.active, .toolbar-icon-btn.add { color: var(--theme-primary); }
.toolbar-unread-dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ff3b30;
  box-shadow: 0 0 0 2px var(--theme-surface);
}

.moments-search-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 16px 8px;
  padding: 7px 0;
  border-bottom: 1px solid var(--theme-border);
  color: var(--theme-muted);
  background: transparent;
}
.moments-search-row svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.7; flex: none; }
.moments-search-row input {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--theme-text-strong);
  font: inherit;
  font-size: 12px;
}
.moments-search-row button {
  width: 24px;
  height: 24px;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  color: var(--theme-muted);
  font-size: 18px;
  cursor: pointer;
}

.moments-time-row, .author-filter-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 2px 16px 8px;
  overflow-x: auto;
  background: var(--theme-surface);
  scrollbar-width: none;
}
.moments-time-row::-webkit-scrollbar, .author-filter-row::-webkit-scrollbar { display: none; }
.moments-time-row button, .author-filter-row button {
  flex: none;
  padding: 5px 0 !important;
  border: 0 !important;
  border-bottom: 2px solid transparent !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-muted);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.moments-time-row button.active, .author-filter-row button.active {
  color: var(--theme-primary);
  border-bottom-color: var(--theme-primary) !important;
}

.tab-bar {
  display: flex;
  border-top: 1px solid var(--theme-border-soft);
  border-bottom: 1px solid var(--theme-border-soft);
  background: var(--theme-surface);
}
.tab-item {
  position: relative;
  flex: 1;
  padding: 12px 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-muted);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.tab-item.active { color: var(--theme-primary); }
.tab-item.active::after { display: none; }

.panel { min-height: 260px; padding: 0 0 22px; background: transparent; }
.moment-group-label {
  padding: 10px 16px 4px;
  color: var(--theme-muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

/* X / Twitter tweet card layout */
.post-card.zero-tweet-card {
  --x-ink: var(--theme-text-strong);
  --x-muted: var(--theme-muted);
  --x-hair: color-mix(in srgb, var(--theme-border) 78%, transparent);
  position: relative;
  width: 100%;
  box-sizing: border-box;
  background: transparent !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  padding: 14px 16px;
  color: var(--x-ink);
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  outline: none !important;
  border-bottom: 1px solid var(--theme-border-soft);
}
.post-card.zero-tweet-card:last-child { border-bottom: 0; }
.zero-tweet-card *,
.zero-tweet-card *::before,
.zero-tweet-card *::after {
  box-sizing: border-box;
  outline: none !important;
  -webkit-tap-highlight-color: transparent !important;
}
@keyframes zero-element-slow-appear {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: translateY(0); }
}
.zero-anim-node { opacity: 0; transform: translateY(16px); }
.zero-tweet-card.is-visible .zero-anim-node {
  animation-name: zero-element-slow-appear;
  animation-duration: 1.6s;
  animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
  animation-fill-mode: both;
  will-change: opacity, transform;
  backface-visibility: hidden;
}
.zero-tweet-card.is-visible .zero-tweet-header { animation-delay: 0.2s; }
.zero-tweet-card.is-visible .zero-media-seq-1 { animation-delay: 0.7s; }
.zero-tweet-card.is-visible .zero-media-seq-2 { animation-delay: 1.2s; }
.zero-tweet-card.is-visible .zero-media-seq-3 { animation-delay: 1.7s; }
.zero-tweet-card.is-visible .zero-media-seq-4 { animation-delay: 2.2s; }
.zero-tweet-card.is-visible .zero-tweet-actions { animation-delay: 2.8s; }

.zero-tweet-header {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.zero-tweet-avatar {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--theme-primary);
  color: #fff;
  font-size: 14px;
  font-weight: 800;
  line-height: 1;
  cursor: default;
}
.zero-tweet-avatar.clickable { cursor: pointer; }
.zero-tweet-avatar > img { width: 100%; height: 100%; display: block; object-fit: cover; border-radius: 50%; }
.zero-tweet-avatar.avatar-rounded, .activity-avatar.avatar-rounded { border-radius: 12px; }
.zero-tweet-avatar.avatar-square, .activity-avatar.avatar-square { border-radius: 4px; }
.zero-tweet-avatar.avatar-rounded > img, .activity-avatar.avatar-rounded img { border-radius: 12px; }
.zero-tweet-avatar.avatar-square > img, .activity-avatar.avatar-square img { border-radius: 4px; }
.zero-tweet-user-meta {
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: baseline;
  gap: 4px;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.zero-tweet-name {
  overflow: hidden;
  color: var(--x-ink);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.2px;
  text-overflow: ellipsis;
}
.zero-tweet-handle {
  overflow: hidden;
  color: var(--x-muted);
  font-size: 14px;
  font-weight: 400;
  text-overflow: ellipsis;
}
.zero-tweet-pinned {
  flex: none;
  padding: 2px 6px;
  border: 1px solid var(--x-hair);
  border-radius: 999px;
  color: var(--x-muted);
  font-size: 9px;
  line-height: 1.2;
}
.zero-tweet-more {
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--x-muted);
  display: grid;
  place-items: center;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.zero-tweet-more:hover { color: var(--x-ink); }
.zero-tweet-menu {
  position: absolute;
  top: 54px;
  right: 16px;
  z-index: 8;
  min-width: 116px;
  padding: 5px;
  border: 1px solid var(--theme-border);
  border-radius: 12px;
  background: var(--theme-surface);
  box-shadow: 0 12px 30px rgba(var(--theme-overlay-rgb), 0.18);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.zero-tweet-menu button {
  padding: 8px 10px !important;
  border: 0 !important;
  border-radius: 8px !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-text-strong);
  font-size: 11px;
  text-align: left;
  cursor: pointer;
}
.zero-tweet-menu button:hover { background: var(--theme-soft) !important; }
.zero-tweet-menu button.danger { color: var(--theme-accent-warm); }

.zero-tweet-text {
  margin: 0 0 12px;
  color: var(--x-ink);
  font-size: 15px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}
.zero-tweet-media-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  width: 100%;
  border-radius: 0;
  overflow: hidden;
  margin-bottom: 14px;
  border: 1px solid var(--x-hair);
  background: color-mix(in srgb, var(--theme-soft) 72%, transparent);
}
.zero-tweet-media-grid.cols-1 { grid-template-columns: 1fr; }
.zero-tweet-media-grid.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.zero-tweet-media-grid.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.zero-tweet-media-item {
  position: relative;
  width: 100%;
  padding-bottom: 100%;
  overflow: hidden;
  border-radius: 0;
  background: color-mix(in srgb, var(--theme-soft) 82%, transparent);
}
.zero-tweet-media-grid.cols-1 .zero-tweet-media-item { padding-bottom: 56.25%; }
.zero-tweet-media-grid.cols-1 .zero-tweet-media-item.is-image { padding-bottom: 0; background: transparent; }
.zero-tweet-media-grid.cols-1 .zero-tweet-media-item.is-image > img {
  position: static;
  width: 100%;
  height: auto;
  max-height: 70vh;
  object-fit: contain;
}
.zero-tweet-media-item img {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  border-radius: 0;
  object-fit: cover;
  display: block;
  transition: transform 0.4s ease;
}
.zero-tweet-media-item.is-sticker img { object-fit: cover; padding: 0; }
.zero-tweet-media-item.is-image,
.zero-tweet-media-item.is-sticker { cursor: zoom-in; }
.zero-tweet-media-item:hover img { transform: scale(1.02); }
.zero-tweet-media-item.is-video { background: #000; cursor: default; }
.zero-tweet-video { position: absolute; inset: 0; width: 100%; height: 100%; }

.zero-tweet-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  padding-top: 2px;
  color: var(--x-muted);
  font-size: 13px;
}
.zero-tweet-actions-left {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: auto;
  max-width: none;
  gap: 9px;
}
.zero-tweet-action-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 2px !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: color 0.3s ease;
  appearance: none;
}
.zero-tweet-action-btn svg { width: 17px; height: 17px; flex-shrink: 0; fill: currentColor; }
.zero-tweet-favorite-btn svg { fill: none; stroke: currentColor; stroke-width: 1.8; }
.zero-tweet-favorite-btn.active svg { fill: currentColor; stroke: currentColor; stroke-width: 1.4; }
.zero-tweet-action-btn.active { color: var(--theme-primary); }
.zero-tweet-action-btn:disabled { opacity: 0.5; cursor: default; }
.zero-tweet-share-btn {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 4px !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: inherit;
  cursor: pointer;
  appearance: none;
}
.zero-tweet-share-btn svg { width: 17px; height: 17px; fill: currentColor; }
.zero-tweet-action-btn:hover, .zero-tweet-share-btn:hover { color: var(--x-ink); }
.moments.theme-dark .zero-tweet-actions,
.moments.theme-dark .zero-tweet-action-btn,
.moments.theme-dark .zero-tweet-share-btn { color: #ffffff; }
.moments.theme-dark .zero-tweet-action-btn:hover,
.moments.theme-dark .zero-tweet-share-btn:hover { color: #ffffff; }
.comment-compose {
  margin-top: 12px;
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
.comment-input-wrap { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.reply-to-chip {
  width: fit-content;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--theme-muted);
  font-size: 9.5px;
}
.reply-to-chip button { padding: 0 !important; border: 0 !important; background: transparent !important; color: var(--theme-primary); cursor: pointer; }
.comment-input-wrap > input[type="text"] {
  flex: 1;
  min-width: 0;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--theme-border);
  border-radius: 9px;
  background: var(--theme-surface);
  color: var(--theme-text-strong);
  font-size: 11px;
  outline: none;
}
.comment-compose > button {
  padding: 7px 4px !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-primary);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  appearance: none;
}
.comment-compose > button:disabled { opacity: 0.45; cursor: default; }
.comment-tools-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.comment-tool-btn {
  position: relative;
  height: 30px;
  padding: 0 9px !important;
  border: 1px solid var(--theme-border) !important;
  border-radius: 999px !important;
  background: var(--theme-soft) !important;
  box-shadow: none !important;
  color: var(--theme-primary);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9px;
  font-weight: 700;
  cursor: pointer;
}
.comment-tool-btn svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.7; }
.comment-tool-btn input { display: none; }
.comment-attachment-preview {
  position: relative;
  width: 44px;
  height: 44px;
  margin-left: auto;
  border: 1px solid var(--theme-border-soft);
  border-radius: 9px;
  overflow: hidden;
  background: var(--theme-soft);
  display: block;
}
.comment-attachment-preview img { width: 100%; height: 100%; display: block; object-fit: cover; }
.comment-attachment-preview img.sticker { object-fit: contain; padding: 4px; }
.comment-attachment-preview button {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 17px;
  height: 17px;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 50% !important;
  background: rgba(var(--theme-overlay-rgb), 0.7) !important;
  color: #fff;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.comment-sticker-picker {
  padding: 8px;
  border: 1px solid var(--theme-border-soft);
  border-radius: 10px;
  background: var(--theme-bg-tint);
  max-height: 150px;
  overflow-y: auto;
}
.comment-error { color: var(--theme-accent-warm); font-size: 9.5px; line-height: 1.4; }

.moment-social {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--theme-border-soft);
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--theme-text);
  font-size: 11.5px;
  line-height: 1.55;
}
.like-line { color: var(--theme-primary); font-size: 11px; font-weight: 700; }
.like-line span { margin-right: 4px; color: var(--theme-primary); }
.comment-line {
  width: 100%;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-text);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  font-size: 11.5px;
  line-height: 1.55;
  text-align: left;
  cursor: pointer;
  appearance: none;
}
.comment-line strong { color: var(--theme-text-strong); }
.comment-line-main { display: block; }
.comment-media-row { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
.comment-media-row img {
  width: 52px;
  height: 52px;
  display: block;
  object-fit: cover;
  border: 1px solid var(--theme-border-soft);
  border-radius: 8px;
  background: var(--theme-soft);
}
.comment-media-row img.sticker { object-fit: contain; padding: 4px; }

.activity-item {
  padding: 15px 16px;
  border-bottom: 1px solid var(--theme-border-soft);
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.activity-avatar {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--theme-primary);
  color: #fff;
  font-size: 12px;
  font-weight: 800;
}
.activity-avatar img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
.activity-main { flex: 1; min-width: 0; }
.activity-text { margin: 0; color: var(--theme-text-strong); font-size: 13px; line-height: 1.55; }
.activity-text strong { color: var(--theme-primary); }
.activity-excerpt { margin: 4px 0 0; color: var(--theme-muted); font-size: 11px; line-height: 1.5; }
.activity-comment { margin-top: 7px; color: var(--theme-text); font-size: 11.5px; line-height: 1.55; }
.activity-time { flex: none; margin-left: auto; color: var(--theme-muted); font-size: 9.5px; white-space: nowrap; }

.moments-empty {
  min-height: 260px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--theme-muted);
  text-align: center;
}
.moments-empty strong { color: var(--theme-text-strong); font-size: 13px; }
.moments-empty span { max-width: 260px; font-size: 10.5px; line-height: 1.55; }
.empty-mark { font-size: 46px; line-height: 1; }

.share-toast {
  position: fixed;
  left: 50%;
  bottom: 92px;
  z-index: 260;
  transform: translateX(-50%);
  padding: 8px 14px;
  border: 1px solid var(--theme-border);
  border-radius: 999px;
  background: var(--theme-surface);
  color: var(--theme-text-strong);
  box-shadow: 0 8px 24px rgba(var(--theme-overlay-rgb), 0.18);
  font-size: 11px;
  font-weight: 700;
  pointer-events: none;
}

.moment-lightbox {
  position: fixed;
  inset: 0;
  z-index: 360;
  display: flex;
  align-items: center;
  justify-content: center;
  padding:
    max(52px, env(safe-area-inset-top))
    max(16px, env(safe-area-inset-right))
    max(42px, env(safe-area-inset-bottom))
    max(16px, env(safe-area-inset-left));
  background: rgba(0, 0, 0, 0.96);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  overscroll-behavior: contain;
  touch-action: none;
}
.lightbox-stage {
  width: 100%;
  height: 100%;
  max-width: 1200px;
  max-height: 88dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  touch-action: none;
  user-select: none;
}
.lightbox-stage img {
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  display: block;
  border-radius: 0;
  object-fit: contain;
  user-select: none;
  -webkit-user-drag: none;
  pointer-events: none;
}
.lightbox-stage img.sticker { object-fit: contain; }
.lightbox-close,
.lightbox-nav {
  position: absolute;
  z-index: 2;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 50% !important;
  background: rgba(255, 255, 255, 0.16) !important;
  box-shadow: none !important;
  color: #fff;
  display: grid;
  place-items: center;
  line-height: 1;
  cursor: pointer;
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
}
.lightbox-close {
  top: max(12px, env(safe-area-inset-top));
  right: max(12px, env(safe-area-inset-right));
  width: 40px;
  height: 40px;
  font-size: 26px;
}
.lightbox-nav {
  top: 50%;
  width: 42px;
  height: 42px;
  transform: translateY(-50%);
  font-size: 31px;
  padding-bottom: 4px !important;
}
.lightbox-nav.prev { left: max(10px, env(safe-area-inset-left)); }
.lightbox-nav.next { right: max(10px, env(safe-area-inset-right)); }
.lightbox-counter {
  position: absolute;
  left: 50%;
  bottom: max(14px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.58);
  color: #fff;
  font-size: 12px;
  line-height: 1.2;
  letter-spacing: 0.04em;
  pointer-events: none;
}
@media (max-width: 560px) {
  .lightbox-nav { width: 36px; height: 36px; font-size: 27px; }
  .lightbox-close { width: 36px; height: 36px; font-size: 24px; }
}

.moments-settings-layer,
.moment-compose-layer {
  position: fixed;
  inset: 0;
  z-index: 280;
  display: grid;
  place-items: center;
  padding: 18px;
  background: rgba(var(--theme-overlay-rgb), 0.34);
  -webkit-backdrop-filter: blur(7px);
  backdrop-filter: blur(7px);
}
.moments-settings-sheet {
  width: min(440px, 100%);
  max-height: min(92dvh, 760px);
  border: 1px solid var(--theme-border);
  border-radius: 18px;
  background: var(--theme-surface);
  color: var(--theme-text-strong);
  box-shadow: 0 22px 56px rgba(var(--theme-overlay-rgb), 0.25);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.moments-settings-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--theme-border-soft);
}
.moments-settings-head > div { display: flex; align-items: baseline; gap: 8px; }
.moments-settings-head strong { color: var(--theme-text-strong); font-size: 14px; font-weight: 800; }
.moments-settings-head span { color: var(--theme-muted); font-size: 9px; letter-spacing: 0.13em; }
.moments-settings-body {
  flex: 1;
  min-height: 0;
  padding: 12px 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  scrollbar-width: thin;
}
.moments-settings-body > * { flex: none; }
.mm-owners { display: flex; align-items: center; gap: 6px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
.mm-owners::-webkit-scrollbar { display: none; }
.mm-owners button {
  flex: none;
  padding: 6px 11px !important;
  border: 1px solid var(--theme-border) !important;
  border-radius: 999px !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-muted);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}
.mm-owners button.on { border-color: var(--theme-primary) !important; background: var(--theme-primary) !important; color: var(--theme-inverse); }
.mm-scope-note { margin: 0; color: var(--theme-muted); font-size: 9px; line-height: 1.55; }
.mm-jump-row { display: flex; flex-wrap: wrap; gap: 6px; }
.mm-jump-row button {
  padding: 6px 10px !important;
  border: 1px solid var(--theme-border-soft) !important;
  border-radius: 999px !important;
  background: var(--theme-soft) !important;
  box-shadow: none !important;
  color: var(--theme-primary);
  font-size: 9.5px;
  font-weight: 700;
  cursor: pointer;
}
.mm-set-group { border: 1px solid var(--theme-border-soft); border-radius: 14px; background: var(--theme-bg-tint); overflow: hidden; }
.mm-set-group-head {
  width: 100%;
  padding: 11px 13px !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  color: var(--theme-text-strong);
  text-align: left;
  cursor: pointer;
}
.mm-set-group-head b { font-size: 12px; }
.mm-set-group-head span { color: var(--theme-muted); font-size: 9px; line-height: 1.45; }
.mm-set-group-body { padding: 0 13px 13px; border-top: 1px solid var(--theme-border-soft); }
.mm-set-section { padding-top: 12px; display: flex; flex-direction: column; gap: 7px; }
.mm-set-section + .mm-set-section { border-top: 1px dashed var(--theme-border-soft); margin-top: 10px; }
.mm-sec-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; }
.mm-sec-head b { color: var(--theme-text-strong); font-size: 10.5px; }
.mm-sec-head span { color: var(--theme-muted); font-size: 8.5px; line-height: 1.4; }
.mm-subhead {
  margin-top: 8px;
  padding-top: 10px;
  border-top: 1px dashed var(--theme-border-soft);
}
.mm-reset-color {
  padding: 4px 8px !important;
  border: 1px solid var(--theme-border) !important;
  border-radius: 999px !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-muted);
  font-size: 8.5px;
  cursor: pointer;
}
.mm-reset-color:hover { color: var(--theme-text-strong); border-color: var(--theme-border) !important; }
.mm-set-row { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; min-height: 28px; color: var(--theme-text); font-size: 10px; }
.mm-fl { flex: 1; min-width: 105px; }
.mm-fu { flex: none; color: var(--theme-muted); font-size: 9px; }
.mm-set-row input[type="number"], .mm-set-row input[type="text"], .mm-set-row input[type="time"] {
  width: 72px;
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid var(--theme-border);
  border-radius: 8px;
  background: var(--theme-surface);
  color: var(--theme-text-strong);
  font: inherit;
  font-size: 10px;
  outline: none;
}
.mm-set-row input[type="text"] { flex: 1; width: auto; min-width: 140px; }
.mm-set-row input[type="checkbox"] { width: 18px; height: 18px; margin: 0; accent-color: var(--theme-primary); }
.mm-set-row input[type="range"] { flex: 1; min-width: 100px; accent-color: var(--theme-primary); }
.mm-set-row input[type="color"] { width: 42px; height: 30px; padding: 2px; border: 1px solid var(--theme-border); border-radius: 8px; background: var(--theme-surface); cursor: pointer; }
.mm-set-note { margin: 0; color: var(--theme-muted); font-size: 8.5px; line-height: 1.55; }
.mm-chip-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.mm-chip {
  padding: 6px 10px !important;
  border: 1px solid var(--theme-border) !important;
  border-radius: 999px !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-muted);
  font-size: 9px;
  font-weight: 700;
  cursor: pointer;
}
.mm-chip.on { border-color: var(--theme-primary) !important; background: var(--theme-primary) !important; color: var(--theme-inverse); }
.mm-profile-row { display: flex; align-items: center; gap: 10px; }
.mm-avatar-preview {
  flex: none;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--theme-primary);
  color: var(--theme-inverse);
  font-size: 15px;
  font-weight: 800;
}
.mm-avatar-preview.avatar-rounded { border-radius: 13px; }
.mm-avatar-preview.avatar-square { border-radius: 4px; }
.mm-avatar-preview img { width: 100%; height: 100%; display: block; object-fit: cover; }
.mm-profile-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
.mm-file-btn {
  position: relative;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--theme-border);
  border-radius: 9px;
  background: var(--theme-soft);
  color: var(--theme-primary);
  display: inline-flex;
  align-items: center;
  font-size: 9px;
  font-weight: 700;
  cursor: pointer;
}
.mm-file-btn.danger { color: var(--theme-accent-warm); }
.mm-file-btn input { display: none; }
.mm-cover-preview {
  width: 100%;
  aspect-ratio: 16 / 9;
  margin-bottom: 8px;
  border: 1px solid var(--theme-border-soft);
  border-radius: 10px;
  background-color: var(--theme-soft);
  background-repeat: no-repeat;
}
.moments-settings-card {
  width: min(340px, 100%);
  padding: 16px;
  border: 1px solid var(--theme-border);
  border-radius: 18px;
  background: var(--theme-surface);
  box-shadow: 0 22px 56px rgba(var(--theme-overlay-rgb), 0.25);
}
.moments-settings-card header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--theme-border-soft);
}
.moments-settings-card header > div { display: flex; flex-direction: column; gap: 3px; }
.moments-settings-card header strong { color: var(--theme-text-strong); font-size: 14px; font-weight: 800; }
.moments-settings-card header span { color: var(--theme-muted); font-size: 10px; }
.modal-x {
  flex: none;
  width: 29px;
  height: 29px;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--theme-muted);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
.settings-toggle-row {
  margin-top: 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  cursor: pointer;
}
.settings-toggle-copy { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.settings-toggle-copy strong { color: var(--theme-text-strong); font-size: 12px; font-weight: 800; }
.settings-toggle-copy small { color: var(--theme-muted); font-size: 8.5px; line-height: 1.5; }
.settings-toggle-row input {
  position: relative;
  flex: none;
  width: 42px;
  height: 24px;
  margin: 0;
  border: 0;
  border-radius: 999px;
  appearance: none;
  background: var(--theme-border);
  cursor: pointer;
  transition: background 0.18s ease;
}
.settings-toggle-row input::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2px 6px rgba(var(--theme-overlay-rgb), 0.2);
  transition: transform 0.18s ease;
}
.settings-toggle-row input:checked { background: var(--theme-primary); }
.settings-toggle-row input:checked::after { transform: translateX(18px); }

.moment-compose-card {
  width: min(430px, 100%);
  max-height: min(92dvh, 720px);
  border: 1px solid var(--theme-border);
  border-radius: 18px;
  background: var(--theme-surface);
  box-shadow: 0 24px 64px rgba(var(--theme-overlay-rgb), 0.28);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.compose-modal-head {
  flex: none;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--theme-border-soft);
}
.compose-modal-head strong { color: var(--theme-text-strong); font-size: 13px; font-weight: 800; }
.compose-cancel, .compose-submit {
  padding: 5px 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.compose-cancel { justify-self: start; color: var(--theme-muted); }
.compose-submit { justify-self: end; color: var(--theme-primary); }
.compose-submit:disabled { opacity: 0.42; cursor: default; }
.compose-paper {
  margin: 12px 16px 10px;
  padding: 12px;
  border-radius: 14px;
  background: var(--theme-bg-tint);
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 170px;
}
.compose-date { color: var(--theme-muted); font-size: 9.5px; letter-spacing: 0.04em; }
.compose-paper textarea {
  flex: 1;
  width: 100%;
  min-height: 110px;
  padding: 0;
  border: 0;
  outline: 0;
  resize: none;
  background: transparent;
  color: var(--theme-text-strong);
  font: inherit;
  font-size: 14px;
  line-height: 1.7;
}
.compose-paper textarea::placeholder { color: var(--theme-muted); }
.compose-count { align-self: flex-end; color: var(--theme-muted); font-size: 9.5px; }
.compose-preview-grid {
  flex: none;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  max-height: 210px;
  padding: 0 16px 10px;
  overflow-y: auto;
}
.compose-preview-item {
  position: relative;
  aspect-ratio: 1;
  border: 1px solid var(--theme-border-soft);
  border-radius: 10px;
  overflow: hidden;
  background: var(--theme-soft);
}
.compose-preview-item img { width: 100%; height: 100%; display: block; object-fit: cover; }
.compose-preview-item.sticker img { object-fit: cover; padding: 0; }
.compose-preview-item.video { grid-column: span 2; aspect-ratio: 16 / 9; }
.compose-preview-item video, .compose-preview-item .moment-video-player { width: 100%; height: 100%; display: block; object-fit: cover; }
.compose-preview-add {
  position: relative;
  aspect-ratio: 1;
  border: 1px dashed var(--theme-border);
  border-radius: 10px;
  background: transparent;
  color: var(--theme-muted);
  display: grid;
  place-items: center;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
}
.compose-preview-add input { display: none; }
.compose-preview-item button {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 20px;
  height: 20px;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 50% !important;
  background: rgba(var(--theme-overlay-rgb), 0.72) !important;
  color: #fff;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.sticker-picker {
  flex: none;
  margin: 0 16px 10px;
  padding: 10px;
  border: 1px solid var(--theme-border-soft);
  border-radius: 12px;
  background: var(--theme-bg-tint);
  max-height: 190px;
  overflow-y: auto;
}
.sticker-picker-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.sticker-picker-head strong { color: var(--theme-text-strong); font-size: 11px; }
.sticker-picker-head button { padding: 0 !important; border: 0 !important; background: transparent !important; color: var(--theme-primary); font-size: 9.5px; cursor: pointer; }
.sticker-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(52px, 1fr)); gap: 6px; }
.sticker-item {
  aspect-ratio: 1;
  padding: 4px !important;
  border: 1px solid transparent !important;
  border-radius: 10px !important;
  background: var(--theme-soft) !important;
  overflow: hidden;
  cursor: pointer;
}
.sticker-item.active { border-color: var(--theme-primary) !important; }
.sticker-item img { width: 100%; height: 100%; display: block; object-fit: contain; }
.sticker-empty { padding: 16px 4px; color: var(--theme-muted); font-size: 10px; line-height: 1.5; text-align: center; }
.compose-tools {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px 14px;
  border-top: 1px solid var(--theme-border-soft);
}
.compose-tool-btn {
  position: relative;
  height: 36px;
  padding: 0 13px !important;
  border: 1px solid var(--theme-border) !important;
  border-radius: 999px !important;
  background: var(--theme-soft) !important;
  box-shadow: none !important;
  color: var(--theme-primary);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}
.compose-tool-btn svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.7; }
.compose-tool-btn input { display: none; }
.compose-tip { margin-left: auto; color: var(--theme-muted); font-size: 9.5px; }
.composer-notice { flex: none; padding: 0 16px 10px; color: var(--theme-muted); font-size: 10px; line-height: 1.5; }
.image-error { flex: none; padding: 0 16px 12px; color: var(--theme-accent-warm); font-size: 10.5px; }

.compose-slide-enter-active, .compose-slide-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.compose-slide-enter-from, .compose-slide-leave-to { opacity: 0; transform: translateY(-6px); }
.settings-pop-enter-active, .settings-pop-leave-active { transition: opacity 0.18s ease; }
.settings-pop-enter-active .moments-settings-card,
.settings-pop-leave-active .moments-settings-card,
.settings-pop-enter-active .moments-settings-sheet,
.settings-pop-leave-active .moments-settings-sheet,
.settings-pop-enter-active .moment-compose-card,
.settings-pop-leave-active .moment-compose-card { transition: transform 0.18s ease; }
.settings-pop-enter-from, .settings-pop-leave-to { opacity: 0; }
.settings-pop-enter-from .moments-settings-card,
.settings-pop-leave-to .moments-settings-card,
.settings-pop-enter-from .moments-settings-sheet,
.settings-pop-leave-to .moments-settings-sheet,
.settings-pop-enter-from .moment-compose-card,
.settings-pop-leave-to .moment-compose-card { transform: translateY(8px) scale(0.98); }
.toast-enter-active, .toast-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translate(-50%, 6px); }

@media (max-width: 560px) {
  .profile-avatar { bottom: -49px; left: 20px; width: 98px; height: 98px; font-size: 27px; }
  .profile-info { padding: 56px 18px 12px; }
  .profile-handle { font-size: 12px; }
  .moments-toolbar { padding-right: 12px; padding-left: 12px; }
  .moments-toolbar-actions { gap: 2px; }
  .zero-tweet-name { font-size: 14px; }
  .zero-tweet-handle { font-size: 12px; }
  .zero-tweet-text { font-size: 14px; }
  .zero-tweet-actions-left { gap: 8px; }
  .moment-compose-layer { padding: 10px; }
  .moment-compose-card { max-height: 94dvh; }
  .moments-settings-layer { padding: 10px; }
  .moments-settings-sheet { max-height: 94dvh; }
}
@media (prefers-reduced-motion: reduce) {
  .zero-anim-node { opacity: 1 !important; transform: none !important; animation: none !important; }
  .compose-slide-enter-active, .compose-slide-leave-active,
  .settings-pop-enter-active, .settings-pop-leave-active,
  .toast-enter-active, .toast-leave-active { transition: none; }
}
</style>
