import { reactive, watch } from 'vue'
import { chatState, contactById, contactDisplayName, primaryContact, showAppNotice } from './chat'
import { settings } from './settings'
import systemCardsData from './data/system-cards.json'
import { dictionaryCardsFor } from './dictionary-cards'
import { randomStickerForContact } from './stickers'
import { systemCategoryTexts } from './system-card-pool'

const KEY = 'zhengdu_moments_v1'
const photos = import.meta.glob('./assets/photos/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
})
const photoList = Object.keys(photos).sort().map((key) => photos[key])

const fallbackTexts = [
  '今天的光线很软，适合慢一点。',
  '路过一阵风，顺手把心情也吹亮了。',
  '给自己留一小段没有安排的时间。',
  '晚一点也没关系，今天已经做得很好。',
  '把这一刻收进口袋，改天再拿出来看。',
]

const fallbackComments = [
  '这一幕很好看。',
  '今天也辛苦啦。',
  '偷偷留下一个脚印。',
]

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function loadPosts() {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    return parsed.map((post) => ({
      ...post,
      seen: post && typeof post.seen === 'boolean' ? post.seen : true,
      stickers: Array.isArray(post?.stickers) ? post.stickers : [],
      pinned: post?.pinned === true,
      video: typeof post?.video === 'string' ? post.video : '',
      vposter: typeof post?.vposter === 'string' ? post.vposter : '',
      vdur: Number(post?.vdur) || 0,
    }))
  } catch (e) {
    return []
  }
}

export const momentsState = reactive({ posts: loadPosts() })
let postTimer = null
let stopSettingsWatch = null
let stopScheduledWatch = null
const interactionTimers = new Set()
const scheduledPostTimers = new Map()
const randomPostTimers = new Map()

function savePosts() {
  try {
    localStorage.setItem(KEY, JSON.stringify(momentsState.posts))
  } catch (e) {
    /* 忽略本地存储失败 */
  }
}

function makeId(prefix) {
  return prefix + Date.now() + Math.random().toString(36).slice(2, 7)
}

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)]
}

function clampSetting(value, min, max, fallback = 0) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.max(min, Math.min(max, numeric))
}

function randomBetween(min, max) {
  const low = Number(min) || 0
  const high = Math.max(low, Number(max) || low)
  return low + Math.random() * (high - low)
}

function sameLocalDay(first, second) {
  const a = new Date(Number(first) || 0)
  const b = new Date(Number(second) || 0)
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate()
}

function contactCards(contact, auto = autoForContact(contact)) {
  if (!contact) return []
  const groups = Array.isArray(contact.cardGroups) ? contact.cardGroups : []
  const lockedIds = new Set(groups.filter((group) => group && group.locked === true).map((group) => group.id))
  const selectedIds = Array.isArray(auto?.momentsCardGroupIds)
    ? auto.momentsCardGroupIds.filter(Boolean)
    : []
  const cards = Array.isArray(contact.cards) ? contact.cards : []
  const texts = cards
    .filter((card) => {
      if (typeof card === 'string' || !card?.groupId) return true
      if (card.groupId === 'gift' || lockedIds.has(card.groupId)) return false
      return !selectedIds.length || selectedIds.includes(card.groupId)
    })
    .map((card) => (typeof card === 'string' ? card : card?.text))
    .filter(Boolean)
  return texts.length ? texts : settings.replyCards || []
}

function composeFromCards(contact, min = 1, max = 3, useDictionary = false, auto = autoForContact(contact)) {
  const dictionaryCards = useDictionary ? dictionaryCardsFor(['dict']) : []
  const cards = (dictionaryCards.length ? dictionaryCards : contactCards(contact, auto)).filter(Boolean)
  if (!cards.length) return randomItem(fallbackComments)
  const count = min + Math.floor(Math.random() * (max - min + 1))
  return Array.from({ length: count }, () => randomItem(cards)).join('，')
}

function appendMomentTextExtras(text, auto) {
  let output = String(text || '').trim()
  if (chance(Number(auto?.momentsKaomojiChance ?? 0))) {
    const kaomoji = randomItem(systemCategoryTexts('kaomoji'))
    if (kaomoji) output = `${output} ${kaomoji}`.trim()
  }
  if (chance(Number(auto?.momentsEmojiChance ?? 0))) {
    const emoji = randomItem(systemCategoryTexts('emoji'))
    if (emoji) output = `${output} ${emoji}`.trim()
  }
  return output
}

function composeMomentComment(contact, auto) {
  const dictionaryCards = auto?.momentsDictionaryEnabled === true ? dictionaryCardsFor(['dict']) : []
  const cards = (dictionaryCards.length ? dictionaryCards : contactCards(contact, auto)).filter(Boolean)
  const maxCards = Math.floor(clampSetting(auto?.momentsCommentMaxCards, 1, 20, 5))
  const multiChance = clampSetting(auto?.momentsCommentMultiChance, 0, 100, 80)
  let count = 1
  if (maxCards > 1 && chance(multiChance)) {
    count = Math.min(maxCards, 2 + Math.floor(Math.random() * Math.max(1, maxCards - 1)))
  }
  let text = cards.length
    ? Array.from({ length: count }, () => randomItem(cards)).join('，')
    : randomItem(fallbackComments)
  if (chance(Number(auto?.momentsCommentKaomojiChance ?? 0))) {
    const kaomoji = randomItem(systemCategoryTexts('kaomoji'))
    if (kaomoji) text = `${text} ${kaomoji}`.trim()
  }
  if (chance(Number(auto?.momentsCommentEmojiChance ?? 0))) {
    const emoji = randomItem(systemCategoryTexts('emoji'))
    if (emoji) text = `${text} ${emoji}`.trim()
  }
  const images = []
  if (chance(Number(auto?.momentsCommentImageChance ?? 0)) && photoList.length) {
    images.push(randomItem(photoList))
  }
  const stickers = []
  if (chance(Number(auto?.momentsCommentStickerChance ?? 0))) {
    const sticker = randomStickerForContact(contact?.id)
    if (sticker?.src) stickers.push(sticker.src)
  }
  return { text: text.trim(), images, stickers }
}

function chanceWithRandom(value, random = false, fallback = 0) {
  if (random === true) return Math.random() < 0.5
  return chance(Number(value ?? fallback))
}
function chance(percent) {
  const value = Math.min(100, Math.max(0, Number(percent) || 0))
  return Math.random() * 100 < value
}

function autoForContact(contact) {
  return settings.contactAutoSettings?.[contact?.id] || {}
}

function notifyMoment(contact, text) {
  if (!settings.momentsNotifications) return
  showAppNotice({
    actionPage: 'moments',
    name: contactDisplayName(contact),
    avatar: contact?.avatar || 'TA',
    avatarImage: contact?.avatarImage || '',
    color: contact?.color || 'var(--theme-primary)',
    text,
  })
}

function delayMs(value, unit, fallback = 2500) {
  const amount = Math.max(0, Number(value) || 0)
  if (!amount) return fallback
  if (unit === 'hours') return amount * 3600000
  if (unit === 'minutes') return amount * 60000
  return amount * 1000
}

function rangeDelayMs(minSec, maxSec, legacyValue, legacyUnit, fallbackMin = 1, fallbackMax = 60) {
  const minValue = Number(minSec)
  const maxValue = Number(maxSec)
  const hasRange = Number.isFinite(minValue) && String(minSec ?? '') !== ''
    || Number.isFinite(maxValue) && String(maxSec ?? '') !== ''
  if (hasRange) {
    const lower = Math.max(0, Number.isFinite(minValue) ? minValue : fallbackMin)
    const upper = Math.max(lower, Number.isFinite(maxValue) ? maxValue : fallbackMax)
    return randomBetween(lower, upper) * 1000
  }
  return delayMs(legacyValue, legacyUnit, ((fallbackMin + fallbackMax) / 2) * 1000)
}

function schedulePostInteraction(post, contact, auto) {
  if (!contact || !post) return
  const fallback = Math.max(0, Math.min(100, Number(settings.momentsInteractionChance) || 0))
  const likeChance = Math.max(0, Math.min(100, Number(auto.momentsLikeChance ?? fallback)))
  const commentChance = Math.max(0, Math.min(100, Number(auto.momentsCommentChance ?? fallback)))
  const name = contact.momentsName || contactDisplayName(contact)
  const likeDelay = rangeDelayMs(
    auto.momentsLikeDelayMinSec,
    auto.momentsLikeDelayMaxSec,
    auto.momentsLikeDelay,
    auto.momentsLikeUnit,
    2,
    120
  )
  const commentDelay = rangeDelayMs(
    auto.momentsCommentDelayMinSec,
    auto.momentsCommentDelayMaxSec,
    auto.momentsCommentDelay,
    auto.momentsCommentUnit,
    1,
    60
  )

  if (chanceWithRandom(likeChance, auto.momentsLikeChanceRandom, fallback)) {
    const timer = setTimeout(() => {
      interactionTimers.delete(timer)
      const livePost = momentsState.posts.find((item) => item.id === post.id)
      if (!livePost) return
      livePost.likes = [
        ...(livePost.likes || []).filter((item) => item.contactId !== contact.id),
        { contactId: contact.id, name, createdAt: Date.now() },
      ]
      savePosts()
      notifyMoment(contact, `${name} 点赞了你的朋友圈`)
    }, likeDelay)
    interactionTimers.add(timer)
  }

  if (chanceWithRandom(commentChance, auto.momentsCommentChanceRandom, fallback)) {
    const timer = setTimeout(() => {
      interactionTimers.delete(timer)
      const livePost = momentsState.posts.find((item) => item.id === post.id)
      if (!livePost) return
      if ((livePost.comments || []).some((item) => item.contactId === contact.id)) return
      const comment = composeMomentComment(contact, auto)
      livePost.comments = [
        ...(livePost.comments || []),
        {
          id: makeId('mc'),
          contactId: contact.id,
          name,
          text: comment.text,
          images: comment.images,
          stickers: comment.stickers,
          createdAt: Date.now(),
        },
      ]
      savePosts()
      notifyMoment(contact, `${name} 评论了你的朋友圈`)
    }, commentDelay)
    interactionTimers.add(timer)
  }

  if (
    Array.isArray(post.images) &&
    post.images.length &&
    chance(Number(auto.momentsTaStickerChance ?? 0))
  ) {
    const stickerDelay = rangeDelayMs(
      auto.momentsTaStickerDelayMinSec,
      auto.momentsTaStickerDelayMaxSec,
      null,
      null,
      2,
      120
    )
    const timer = setTimeout(() => {
      interactionTimers.delete(timer)
      const livePost = momentsState.posts.find((item) => item.id === post.id)
      if (!livePost) return
      const sticker = randomStickerForContact(contact.id)
      if (!sticker?.src) return
      livePost.comments = [
        ...(livePost.comments || []),
        {
          id: makeId('mc'),
          contactId: contact.id,
          name,
          text: '',
          images: [],
          stickers: [sticker.src],
          createdAt: Date.now(),
        },
      ]
      savePosts()
      notifyMoment(contact, `${name} 在你的朋友圈贴了表情包`)
    }, stickerDelay)
    interactionTimers.add(timer)
  }

  if (
    auto.momentsFavoriteEnabled === true &&
    chanceWithRandom(auto.momentsFavoriteChance, auto.momentsFavoriteRandom, 10)
  ) {
    const timer = setTimeout(() => {
      interactionTimers.delete(timer)
      const livePost = momentsState.posts.find((item) => item.id === post.id)
      if (!livePost) return
      livePost.contactFavorites = [
        ...(livePost.contactFavorites || []).filter((item) => item.contactId !== contact.id),
        { contactId: contact.id, name, createdAt: Date.now() },
      ]
      savePosts()
      notifyMoment(contact, `${name} 收藏了你的朋友圈`)
    }, likeDelay)
    interactionTimers.add(timer)
  }
}
function addInteraction(post) {
  const contact = primaryContact()
  if (!contact || post.authorType !== 'me') return
  schedulePostInteraction(post, contact, autoForContact(contact))
}

function addMutualContactInteractions(post) {
  if (!settings.allowContactsMutualComments) return
  const candidates = chatState.contacts.filter((contact) => contact && contact.id !== post.authorId)
  candidates.forEach((contact) => schedulePostInteraction(post, contact, autoForContact(contact)))
}
export function createContactMoment(preferredContactId = '') {
  const contacts = chatState.contacts.filter(
    (item) => item && autoForContact(item).momentsPostEnabled !== false
  )
  const explicit = preferredContactId && contactById(preferredContactId)
  const contact = explicit || (contacts.length ? randomItem(contacts) : primaryContact())
  if (!contact) return null
  const auto = autoForContact(contact)
  if (auto.momentsPostEnabled === false) return null
  const now = Date.now()
  const dailyMax = Math.floor(clampSetting(auto.momentsDailyMax, 0, 99, 2))
  const todayPosts = momentsState.posts.filter(
    (item) => item && item.authorType === 'contact' && item.authorId === contact.id && sameLocalDay(item.createdAt, now)
  )
  if (todayPosts.length >= dailyMax) return null
  const cooldownMinutes = clampSetting(auto.momentsCooldownMinutes, 0, 1440, 60)
  const lastPost = momentsState.posts
    .filter((item) => item && item.authorType === 'contact' && item.authorId === contact.id)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0]
  if (cooldownMinutes > 0 && lastPost && now - Number(lastPost.createdAt || 0) < cooldownMinutes * 60000) {
    return null
  }
  const cards = contactCards(contact, auto)
  const minCards = Math.floor(clampSetting(auto.momentsCardMin, 1, 99, 8))
  const maxCards = Math.max(minCards, Math.floor(clampSetting(auto.momentsCardMax, 1, 99, 10)))
  const count = Math.floor(randomBetween(minCards, maxCards + 1))
  let text = cards.length
    ? Array.from({ length: count }, () => randomItem(cards)).join('，')
    : randomItem(fallbackTexts)
  text = appendMomentTextExtras(text, auto)
  const images = []
  if (chance(Number(auto.momentsImageChance ?? 0)) && photoList.length) {
    images.push(randomItem(photoList))
  }
  const stickers = []
  if (chance(Number(auto.momentsStickerChance ?? 0))) {
    const sticker = randomStickerForContact(contact.id)
    if (sticker?.src) stickers.push(sticker.src)
  }
  const shouldPin = chanceWithRandom(auto.momentsPinChance, auto.momentsPinChanceRandom, 15)
  const post = {
    id: makeId('moment'),
    authorType: 'contact',
    authorId: contact.id,
    authorName: contact.momentsName || contactDisplayName(contact),
    authorAvatar: contact.avatar,
    authorAvatarImage: contact.momentsAvatar || contact.avatarImage,
    authorAvatarFrame: contact.avatarFrame,
    authorColor: contact.color,
    text: text.trim(),
    images,
    video: '',
    vposter: '',
    vdur: 0,
    createdAt: now,
    seen: false,
    likes: [],
    comments: [],
    favoriteByMe: false,
    stickers,
    pinned: shouldPin,
  }
  momentsState.posts.unshift(post)
  savePosts()
  addMutualContactInteractions(post)
  notifyMoment(contact, `${contactDisplayName(contact)} 发布了朋友圈`)
  return post
}

function normalizeMomentMedia(images = [], stickers = [], videoData = {}) {
  const video = typeof videoData === 'string'
    ? videoData
    : String(videoData?.src || videoData?.video || '')
  const vposter = typeof videoData === 'object' && videoData
    ? String(videoData.poster || videoData.vposter || '')
    : ''
  const vdur = typeof videoData === 'object' && videoData
    ? Math.max(0, Number(videoData.duration || videoData.vdur || 0) || 0)
    : 0
  const available = Math.max(0, 9 - (video ? 1 : 0))
  const normalizedImages = (Array.isArray(images) ? images : []).filter(Boolean).slice(0, available)
  const normalizedStickers = (Array.isArray(stickers) ? stickers : [])
    .filter(Boolean)
    .slice(0, Math.max(0, available - normalizedImages.length))
  return { images: normalizedImages, stickers: normalizedStickers, video, vposter, vdur }
}

export function addUserMoment(text, images = [], stickers = [], videoData = {}) {
  const clean = String(text || '').trim()
  const media = normalizeMomentMedia(images, stickers, videoData)
  if (!clean && !media.images.length && !media.stickers.length && !media.video) return null
  const post = {
    id: makeId('moment'),
    authorType: 'me',
    authorId: 'me',
    authorName: settings.momentsName || settings.userName || '我',
    authorAvatar: '我',
    authorAvatarImage: settings.momentsAvatar || settings.anniversaryAvatarB || '',
    authorAvatarFrame: settings.userAvatarFrame || '',
    authorColor: 'var(--theme-primary)',
    text: clean,
    images: media.images,
    video: media.video,
    vposter: media.vposter,
    vdur: media.vdur,
    createdAt: Date.now(),
    seen: true,
    likes: [],
    comments: [],
    favoriteByMe: false,
    stickers: media.stickers,
    pinned: false,
  }
  momentsState.posts.unshift(post)
  savePosts()
  addInteraction(post)
  return post
}

export function updateUserMoment(postId, text, images = [], stickers = [], videoData = {}) {
  const post = momentsState.posts.find((item) => item.id === postId)
  if (!post || post.authorType !== 'me') return null
  const clean = String(text || '').trim()
  const media = normalizeMomentMedia(images, stickers, videoData)
  if (!clean && !media.images.length && !media.stickers.length && !media.video) return null
  post.text = clean
  post.images = media.images
  post.stickers = media.stickers
  post.video = media.video
  post.vposter = media.vposter
  post.vdur = media.vdur
  post.updatedAt = Date.now()
  savePosts()
  return post
}

export function toggleMomentPin(postId) {
  const post = momentsState.posts.find((item) => item.id === postId)
  if (!post || post.authorType !== 'me') return false
  post.pinned = post.pinned !== true
  savePosts()
  return true
}

function scheduleReturnLike(post) {
  const contact = contactById(post.authorId)
  if (!contact) return
  const auto = autoForContact(contact)
  if (!chanceWithRandom(auto.momentsReturnLikeChance, false, 35)) return
  const delay = rangeDelayMs(
    auto.momentsLikeDelayMinSec,
    auto.momentsLikeDelayMaxSec,
    auto.momentsLikeDelay,
    auto.momentsLikeUnit,
    2,
    120
  )
  const timer = setTimeout(() => {
    interactionTimers.delete(timer)
    const ownPost = momentsState.posts
      .filter((item) => item && item.authorType === 'me')
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0]
    if (!ownPost) return
    const name = contact.momentsName || contactDisplayName(contact)
    ownPost.likes = [
      ...(ownPost.likes || []).filter((item) => item.contactId !== contact.id),
      { contactId: contact.id, name, createdAt: Date.now() },
    ]
    savePosts()
    notifyMoment(contact, `${name} 回赞了你的朋友圈`)
  }, delay)
  interactionTimers.add(timer)
}

export function toggleUserLike(postId) {
  const post = momentsState.posts.find((item) => item.id === postId)
  if (!post) return false
  const name = settings.userName || '我'
  const liked = (post.likes || []).some((item) => item.contactId === 'me')
  post.likes = liked
    ? (post.likes || []).filter((item) => item.contactId !== 'me')
    : [...(post.likes || []), { contactId: 'me', name }]
  savePosts()
  if (!liked && post.authorType === 'contact') scheduleReturnLike(post)
  return true
}

export function toggleUserFavorite(postId) {
  const post = momentsState.posts.find((item) => item.id === postId)
  if (!post) return false
  post.favoriteByMe = !post.favoriteByMe
  savePosts()
  return true
}
export function addMomentComment(postId, text, replyTo = null, attachment = null) {
  const clean = String(text || '').trim()
  const post = momentsState.posts.find((item) => item.id === postId)
  const attachmentSrc = typeof attachment === 'string' ? attachment : String(attachment?.src || '')
  const attachmentKind = attachment?.kind === 'sticker' ? 'sticker' : 'image'
  if (!post || (!clean && !attachmentSrc)) return false
  const images = attachmentSrc && attachmentKind === 'image' ? [attachmentSrc] : []
  const stickers = attachmentSrc && attachmentKind === 'sticker' ? [attachmentSrc] : []
  post.comments = [
    ...(post.comments || []),
    {
      id: makeId('mc'),
      contactId: 'me',
      name: settings.momentsName || settings.userName || '我',
      text: clean,
      images,
      stickers,
      replyToId: replyTo?.id || null,
      replyToName: replyTo?.name || '',
      replyToText: replyTo?.text || '',
      createdAt: Date.now(),
    },
  ]
  savePosts()
  if (post.authorType === 'contact') {
    scheduleReplyToUserComment(post, post.comments[post.comments.length - 1], Boolean(replyTo))
  }
  return true
}

function scheduleReplyToUserComment(post, replyTo, isReply = false) {
  const contact = contactById(post.authorId)
  if (!contact) return
  const auto = settings.contactAutoSettings?.[contact.id] || {}
  if (auto.momentsReplyMyComment === false) return
  const probability = isReply
    ? auto.momentsReplyAgainChance
    : auto.momentsReplyChance
  if (!chanceWithRandom(probability, auto.momentsReplyChanceRandom, 60)) return
  const delay = isReply
    ? rangeDelayMs(
        auto.momentsReplyAgainDelayMinSec,
        auto.momentsReplyAgainDelayMaxSec,
        auto.momentsReplyDelay,
        auto.momentsReplyUnit,
        1,
        60
      )
    : rangeDelayMs(
        auto.momentsReplyDelayMinSec,
        auto.momentsReplyDelayMaxSec,
        auto.momentsReplyDelay,
        auto.momentsReplyUnit,
        1,
        60
      )
  const timer = setTimeout(() => {
    interactionTimers.delete(timer)
    const livePost = momentsState.posts.find((item) => item.id === post.id)
    if (!livePost) return
    const reply = composeMomentComment(contact, auto)
    if (chance(Number(auto.momentsStickerReplyChance ?? 0))) {
      const sticker = randomStickerForContact(contact.id)
      if (sticker?.src && !reply.stickers.includes(sticker.src)) reply.stickers.push(sticker.src)
    }
    livePost.comments = [
      ...(livePost.comments || []),
      {
        id: makeId('mc'),
        contactId: contact.id,
        name: contact.momentsName || contactDisplayName(contact),
        text: reply.text,
        images: reply.images,
        stickers: reply.stickers,
        replyToId: replyTo.id,
        replyToName: replyTo.name || settings.momentsName || settings.userName || '我',
        replyToText: replyTo.text,
        createdAt: Date.now(),
      },
    ]
    savePosts()
    notifyMoment(contact, `${contactDisplayName(contact)} 回复了你的评论`)
  }, delay)
  interactionTimers.add(timer)
}
export function deleteMoment(postId) {
  momentsState.posts = momentsState.posts.filter((post) => post.id !== postId)
  savePosts()
}

export function momentTime(createdAt) {
  const date = new Date(Number(createdAt) || Date.now())
  const datePart = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
  const timePart = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  return `${datePart} ${timePart}`
}

export function momentAgo(createdAt, nowMs = Date.now()) {
  const stamp = Number(createdAt) || 0
  if (!stamp) return ''
  const diff = Math.max(0, Number(nowMs) - stamp)
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}d`
  const date = new Date(stamp)
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

export function momentHandle(post) {
  const contact = post?.authorType === 'contact' ? contactById(post.authorId) : null
  const displayName = post?.authorType === 'contact'
    ? (contact?.momentsName || (contact ? contactDisplayName(contact) : post?.authorName) || post?.authorId || 'TA')
    : (settings.momentsName || settings.userName || post?.authorName || post?.authorId || 'user')
  const raw = String(displayName || 'user').trim().replace(/\s+/g, '_')
  return '@' + (raw || 'user')
}

export function unreadContactMoments(contactId = '') {
  return momentsState.posts.filter((post) => {
    if (!post || post.authorType !== 'contact' || post.seen !== false) return false
    return !contactId || String(post.authorId) === String(contactId)
  })
}

export function markMomentsSeen(contactId = '') {
  let changed = false
  for (const post of momentsState.posts) {
    if (!post || post.authorType !== 'contact' || post.seen !== false) continue
    if (contactId && String(post.authorId) !== String(contactId)) continue
    post.seen = true
    changed = true
  }
  if (changed) savePosts()
  return changed
}
function clearScheduledPostTimers() {
  scheduledPostTimers.forEach((timer) => clearTimeout(timer))
  scheduledPostTimers.clear()
}
function clearRandomPostTimers() {
  randomPostTimers.forEach((timer) => clearTimeout(timer))
  randomPostTimers.clear()
}

function scheduleTimedPostForContact(contact) {
  if (!contact) return
  const existing = scheduledPostTimers.get(contact.id)
  if (existing) clearTimeout(existing)
  scheduledPostTimers.delete(contact.id)
  const auto = settings.contactAutoSettings?.[contact.id] || {}
  if (auto.momentsScheduledEnabled !== true) return
  if (auto.momentsPostEnabled === false) return
  const match = String(auto.momentsScheduledTime || '12:00').match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return
  const hour = Math.min(23, Math.max(0, Number(match[1])))
  const minute = Math.min(59, Math.max(0, Number(match[2])))
  const now = new Date()
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0)
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1)
  const delay = Math.max(1000, target.getTime() - now.getTime())
  const timer = setTimeout(() => {
    scheduledPostTimers.delete(contact.id)
    const latest = settings.contactAutoSettings?.[contact.id] || {}
    if (latest.momentsScheduledEnabled === true) createContactMoment(contact.id)
    scheduleTimedPostForContact(contactById(contact.id))
  }, delay)
  scheduledPostTimers.set(contact.id, timer)
}

function rescheduleTimedPosts() {
  clearScheduledPostTimers()
  chatState.contacts.forEach((contact) => scheduleTimedPostForContact(contact))
}

function scheduleRandomPostForContact(contact) {
  if (!contact) return
  const existing = randomPostTimers.get(contact.id)
  if (existing) clearTimeout(existing)
  randomPostTimers.delete(contact.id)
  if (!settings.momentsAutoPublishEnabled) return
  const auto = autoForContact(contact)
  if (auto.momentsPostEnabled === false) return
  const min = Math.max(
    1,
    Number(auto.momentsMinInterval) || Number(settings.momentsMinInterval) || 60
  )
  const max = Math.max(
    min,
    Number(auto.momentsMaxInterval) || Number(settings.momentsMaxInterval) || min
  )
  const minutes = randomBetween(min, max)
  const timer = setTimeout(() => {
    randomPostTimers.delete(contact.id)
    const liveContact = contactById(contact.id)
    if (settings.momentsAutoPublishEnabled && liveContact) {
      const liveAuto = autoForContact(liveContact)
      if (liveAuto.momentsPostEnabled !== false) {
        const probability = liveAuto.momentsPublishChance ?? settings.momentsPublishChance
        if (chanceWithRandom(probability, false, settings.momentsPublishChance ?? 35)) {
          createContactMoment(contact.id)
        }
      }
    }
    scheduleRandomPostForContact(contactById(contact.id))
  }, Math.max(1000, minutes * 60000))
  randomPostTimers.set(contact.id, timer)
}

function rescheduleRandomPosts() {
  clearRandomPostTimers()
  chatState.contacts.forEach((contact) => scheduleRandomPostForContact(contact))
}

export function startMomentsEngine() {
  rescheduleRandomPosts()
  rescheduleTimedPosts()
  if (!stopSettingsWatch) {
    stopSettingsWatch = watch(
      () => [
        settings.momentsAutoPublishEnabled,
        settings.momentsMinInterval,
        settings.momentsMaxInterval,
        settings.momentsPublishChance,
        settings.momentsDailyMax,
        settings.momentsCooldownMinutes,
      ],
      rescheduleRandomPosts
    )
  }
  if (!stopScheduledWatch) {
    stopScheduledWatch = watch(
      () => settings.contactAutoSettings,
      () => {
        rescheduleTimedPosts()
        rescheduleRandomPosts()
      },
      { deep: true }
    )
  }
}

export function stopMomentsEngine() {
  clearTimeout(postTimer)
  postTimer = null
  interactionTimers.forEach((timer) => clearTimeout(timer))
  interactionTimers.clear()
  clearScheduledPostTimers()
  clearRandomPostTimers()
  if (stopSettingsWatch) {
    stopSettingsWatch()
    stopSettingsWatch = null
  }
  if (stopScheduledWatch) {
    stopScheduledWatch()
    stopScheduledWatch = null
  }
}

export function importMomentPosts(posts = []) {
  if (!Array.isArray(posts)) return 0
  const existing = new Set(momentsState.posts.map((post) => post.id))
  let count = 0
  for (const post of posts) {
    if (!post || !post.id || existing.has(post.id)) continue
    momentsState.posts.push(clone(post))
    existing.add(post.id)
    count += 1
  }
  momentsState.posts.sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
  savePosts()
  return count
}

export function clearMoments() {
  momentsState.posts = []
  savePosts()
}
