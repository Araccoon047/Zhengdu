import { reactive, watch } from 'vue'
import { chatState, contactById, contactDisplayName, showAppNotice } from './chat'
import { CONTACT_AUTO_DEFAULTS, settings } from './settings'
import { dictionaryCardsFor } from './dictionary-cards'
import { systemCategoryTexts } from './system-card-pool'
import { listPhotos } from './album-store'
import { randomStickerForContact } from './stickers'

const KEY = 'zhengdu_mailbox_v1'
const REPLY_QUEUE_KEY = 'zhengdu_mailbox_reply_queue_v1'
const SCHEDULE_KEY = 'zhengdu_mailbox_schedule_v1'
const LEADER_KEY = 'zhengdu_mailbox_scheduler_leader_v1'
const SCHEDULE_GRACE_MS = 3 * 60 * 1000
const SCHEDULE_HEARTBEAT_MS = 30 * 1000
const LEADER_TTL_MS = 75 * 1000
const SCHEDULER_ID = Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
let scheduleTimer = null
let stopSettingsWatch = null
let visibilityHandler = null
const replyTimers = new Map()

function loadReplyQueue() {
  try {
    const list = JSON.parse(localStorage.getItem(REPLY_QUEUE_KEY) || '[]')
    return Array.isArray(list)
      ? list.filter((item) => item?.id && item?.contactId && Number(item.dueAt) > 0)
      : []
  } catch {
    return []
  }
}

function saveReplyQueue(list) {
  try { localStorage.setItem(REPLY_QUEUE_KEY, JSON.stringify(list)) } catch {}
}

function armReply(item) {
  if (!item || replyTimers.has(item.id)) return
  const dueAt = Number(item.dueAt) || Date.now()
  const delay = Math.max(0, dueAt - Date.now())
  const timer = setTimeout(() => {
    replyTimers.delete(item.id)
    saveReplyQueue(loadReplyQueue().filter((entry) => entry.id !== item.id))
    if (contactById(item.contactId)) addContactLetter(item.contactId, { replyToId: item.replyToId })
  }, delay)
  replyTimers.set(item.id, timer)
}

function loadLetters() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch (e) {
    return []
  }
}

export const mailboxState = reactive({ letters: loadLetters() })

function saveLetters() {
  try {
    localStorage.setItem(KEY, JSON.stringify(mailboxState.letters))
  } catch (e) {
    /* 忽略本地存储失败 */
  }
}

function makeId(prefix) {
  return prefix + Date.now() + Math.random().toString(36).slice(2, 7)
}

function rollChance(value, random = false, fallback = 100) {
  if (random === true) return Math.random() < 0.5
  const percent = Math.max(0, Math.min(100, Number(value ?? fallback)))
  return Math.random() * 100 < percent
}
function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)]
}

function cardsForContact(contact) {
  const cards =
    contact && Array.isArray(contact.cards) && contact.cards.length
      ? contact.cards
      : settings.replyCards
  const customCards = Array.isArray(cards)
    ? cards
        .map((card) => (typeof card === 'string' ? card : String(card?.text ?? '').trim()))
        .filter(Boolean)
    : []
  return customCards.length ? customCards : systemCategoryTexts('main')
}

function randomLetterBody(contact) {
  const auto = settings.contactAutoSettings?.[contact?.id] || {}
  const dictionaryCards = dictionaryCardsFor(['dict'])
  const cards = auto.letterDictionaryEnabled === true && dictionaryCards.length
    ? dictionaryCards
    : cardsForContact(contact)
  if (!cards.length) return ''
  const min = Math.max(1, Math.min(50, Number(auto.letterCardMin) || 1))
  const max = Math.max(min, Math.min(50, Number(auto.letterCardMax) || 25))
  const count = min + Math.floor(Math.random() * (max - min + 1))
  return Array.from({ length: count }, () => randomItem(cards)).join('；')
}
function normalizeAttachments(list) {
  return (Array.isArray(list) ? list : [])
    .filter((item) => item && typeof item.src === 'string' && item.src)
    .slice(0, 9)
    .map((item, index) => ({
      id: String(item.id || `mail-att-${Date.now()}-${index}`),
      kind: item.kind === 'sticker' ? 'sticker' : 'image',
      src: item.src,
    }))
}

function letterChance(value, fallback = 0) {
  const n = Number(value)
  const pct = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fallback
  return Math.random() * 100 < pct
}

async function maybeAttachLetterMedia(letter, contact) {
  if (!letter || !contact || letter.direction !== 'incoming') return
  const auto = { ...CONTACT_AUTO_DEFAULTS, ...(settings.contactAutoSettings?.[contact.id] || {}) }
  const attachments = []
  if (letterChance(auto.letterStickerChance, 10)) {
    const sticker = randomStickerForContact(contact.id)
    if (sticker?.src) attachments.push({ id: makeId('mail-att'), kind: 'sticker', src: sticker.src })
  }
  if (letterChance(auto.letterPhotoChance, 5)) {
    try {
      const photos = await listPhotos()
      const photo = photos[Math.floor(Math.random() * photos.length)]
      if (photo?.src) attachments.push({ id: makeId('mail-att'), kind: 'image', src: photo.src })
    } catch {}
  }
  if (!attachments.length) return
  letter.attachments = [...(letter.attachments || []), ...attachments]
  saveLetters()
}

function addLetter({ direction, kind, contact, body, replyToId = null, attachments = [] }) {
  const safeAttachments = normalizeAttachments(attachments)
  if (!contact || (!String(body || '').trim() && !safeAttachments.length)) return null
  const fromMe = direction === 'me'
  const letter = {
    id: makeId('letter'),
    direction,
    kind,
    contactId: contact.id,
    contactName: contactDisplayName(contact),
    contactAvatar: contact.avatar,
    contactAvatarImage: contact.avatarImage || '',
    contactColor: contact.color || 'var(--theme-primary)',
    senderName: fromMe ? settings.userName || '我' : contactDisplayName(contact),
    senderAvatar: fromMe ? String(settings.userName || '我').slice(0, 1) : contact.avatar,
    senderAvatarImage: fromMe ? settings.anniversaryAvatarB || '' : contact.avatarImage || '',
    senderColor: fromMe ? 'var(--theme-primary)' : contact.color || 'var(--theme-primary)',
    body: String(body).trim(),
    replyToId,
    attachments: safeAttachments,
    favorite: false,
    createdAt: Date.now(),
  }
  mailboxState.letters.unshift(letter)
  saveLetters()
  if (direction === 'incoming') void maybeAttachLetterMedia(letter, contact)
  if (direction === 'incoming' && settings.mailboxNotifications) {
    showAppNotice({
      actionPage: 'mail',
      name: contactDisplayName(contact),
      avatar: contact.avatar || 'TA',
      avatarImage: contact.avatarImage || '',
      color: contact.color || 'var(--theme-primary)',
      text: replyToId ? `${contactDisplayName(contact)} 回信了` : `${contactDisplayName(contact)} 寄来一封信`,
    })
  }
  return letter
}

export function addContactLetter(contactId, options = {}) {
  const contact = contactById(contactId)
  if (!contact) return null
  const body = randomLetterBody(contact)
  if (!body) return null
  return addLetter({
    direction: 'incoming',
    kind: 'incoming',
    contact,
    body,
    replyToId: options.replyToId || null,
  })
}

function scheduleContactReply(contactId, replyToId) {
  const auto = settings.contactAutoSettings?.[contactId] || {}
  if (!rollChance(auto.letterReplyChance, auto.letterReplyChanceRandom, 100)) return
  const min = Math.max(1, Number(settings.letterReplyMin) || 1)
  const max = Math.max(min, Number(settings.letterReplyMax) || min)
  const delay = (min + Math.random() * (max - min)) * 60000
  const queue = loadReplyQueue().filter((item) => !(item.contactId === contactId && item.replyToId === replyToId))
  const item = { id: makeId('mail-reply'), contactId, replyToId, dueAt: Date.now() + delay }
  queue.push(item)
  saveReplyQueue(queue)
  armReply(item)
}

export function addUserLetter(contactId, body, options = {}) {
  const contact = contactById(contactId)
  const letter = addLetter({
    direction: 'me',
    kind: options.kind === 'reply' ? 'reply' : 'sent',
    contact,
    body,
    replyToId: options.replyToId || null,
    attachments: options.attachments || [],
  })
  if (letter) scheduleContactReply(contactId, letter.id)
  return letter
}

export function toggleLetterFavorite(id) {
  const letter = mailboxState.letters.find((item) => item.id === id)
  if (!letter) return false
  letter.favorite = !letter.favorite
  saveLetters()
  return true
}

export function deleteLetter(id) {
  mailboxState.letters = mailboxState.letters.filter((letter) => letter.id !== id)
  saveLetters()
}

export function lettersForTab(tab) {
  if (tab === 'incoming') return mailboxState.letters.filter((letter) => letter.direction === 'incoming')
  if (tab === 'replies') return mailboxState.letters.filter((letter) => letter.direction === 'me' && letter.kind === 'reply')
  if (tab === 'sent') return mailboxState.letters.filter((letter) => letter.direction === 'me' && letter.kind === 'sent')
  return mailboxState.letters.filter((letter) => letter.favorite)
}
function loadSchedule() {
  try {
    const saved = JSON.parse(localStorage.getItem(SCHEDULE_KEY) || '{}')
    return {
      by: saved && saved.by && typeof saved.by === 'object' ? saved.by : {},
    }
  } catch {
    return { by: {} }
  }
}

function saveSchedule(schedule) {
  try { localStorage.setItem(SCHEDULE_KEY, JSON.stringify(schedule)) } catch {}
}

function autoSettingsFor(contactId) {
  const saved = settings.contactAutoSettings?.[contactId] || {}
  return { ...CONTACT_AUTO_DEFAULTS, ...saved }
}

function writeIntervalMs(contactId) {
  const auto = autoSettingsFor(contactId)
  const fallbackMin = Math.max(1, Number(settings.letterMinInterval) || 120)
  const fallbackMax = Math.max(fallbackMin, Number(settings.letterMaxInterval) || fallbackMin)
  const min = Math.max(1, Number(auto.letterWriteMinInterval) || fallbackMin)
  const max = Math.max(min, Number(auto.letterWriteMaxInterval) || fallbackMax)
  return (min + Math.random() * (max - min)) * 60000
}

function todayLetterCount(contactId) {
  const today = new Date().toDateString()
  return mailboxState.letters.filter((letter) => {
    if (!letter || letter.direction !== 'incoming' || letter.replyToId) return false
    if (letter.contactId !== contactId) return false
    return new Date(Number(letter.createdAt) || 0).toDateString() === today
  }).length
}

function tomorrowMorningTimestamp() {
  const next = new Date()
  next.setDate(next.getDate() + 1)
  next.setHours(8 + Math.floor(Math.random() * 4), Math.floor(Math.random() * 60), 0, 0)
  return next.getTime()
}

function nextDueAt(contactId) {
  const dailyRaw = Number(autoSettingsFor(contactId).letterDailyMax)
  const dailyMax = Number.isFinite(dailyRaw) ? Math.max(0, Math.round(dailyRaw)) : 1
  if (dailyMax > 0 && todayLetterCount(contactId) >= dailyMax) return tomorrowMorningTimestamp()
  return Date.now() + writeIntervalMs(contactId)
}

function claimSchedulerLeadership() {
  const now = Date.now()
  try {
    const current = JSON.parse(localStorage.getItem(LEADER_KEY) || 'null')
    if (current && current.id !== SCHEDULER_ID && Number(current.until) > now) return false
    localStorage.setItem(LEADER_KEY, JSON.stringify({ id: SCHEDULER_ID, until: now + LEADER_TTL_MS }))
    return true
  } catch {
    return true
  }
}

function ensureScheduleForContacts(schedule, reset = false) {
  const validIds = new Set(chatState.contacts.map((contact) => contact.id))
  let dirty = false
  for (const id of Object.keys(schedule.by)) {
    if (!validIds.has(id)) {
      delete schedule.by[id]
      dirty = true
    }
  }
  for (const contact of chatState.contacts) {
    const current = schedule.by[contact.id]
    if (reset || !current || !Number(current.nextAt)) {
      schedule.by[contact.id] = {
        nextAt: nextDueAt(contact.id),
        updatedAt: Date.now(),
      }
      dirty = true
    }
  }
  if (dirty) saveSchedule(schedule)
  return schedule
}

function runMailboxScheduleTick() {
  if (!claimSchedulerLeadership()) return
  if (!settings.proactiveLettersEnabled || !chatState.contacts.length) return
  const schedule = ensureScheduleForContacts(loadSchedule())
  const now = Date.now()
  let changed = false
  for (const contact of chatState.contacts) {
    const item = schedule.by[contact.id]
    if (!item || typeof item.nextAt !== 'number') continue
    if (now < item.nextAt) continue
    const overdue = now - item.nextAt
    const dailyRaw = Number(autoSettingsFor(contact.id).letterDailyMax)
    const dailyMax = Number.isFinite(dailyRaw) ? Math.max(0, Math.round(dailyRaw)) : 1
    const reachedDaily = dailyMax > 0 && todayLetterCount(contact.id) >= dailyMax
    item.nextAt = reachedDaily ? tomorrowMorningTimestamp() : now + writeIntervalMs(contact.id)
    item.updatedAt = now
    changed = true
    if (overdue > SCHEDULE_GRACE_MS) continue
    const auto = autoSettingsFor(contact.id)
    if (!rollChance(auto.letterWriteChance, auto.letterWriteChanceRandom, 100)) continue
    addContactLetter(contact.id)
  }
  if (changed) saveSchedule(schedule)
}

export function refreshMailboxSchedules(reset = true) {
  const schedule = ensureScheduleForContacts(loadSchedule(), reset)
  saveSchedule(schedule)
  runMailboxScheduleTick()
}

function markLetterRead(id) {
  const letter = mailboxState.letters.find((item) => item.id === id)
  if (!letter) return false
  letter.read = true
  saveLetters()
  return true
}

export function startMailboxEngine() {
  ensureScheduleForContacts(loadSchedule())
  loadReplyQueue().forEach(armReply)
  runMailboxScheduleTick()
  if (!scheduleTimer) {
    scheduleTimer = setInterval(runMailboxScheduleTick, SCHEDULE_HEARTBEAT_MS)
  }
  if (!visibilityHandler) {
    visibilityHandler = () => {
      if (!document.hidden) {
        ensureScheduleForContacts(loadSchedule())
        runMailboxScheduleTick()
        loadReplyQueue().forEach(armReply)
      }
    }
    document.addEventListener('visibilitychange', visibilityHandler)
  }
  if (!stopSettingsWatch) {
    stopSettingsWatch = watch(
      () => [
        settings.proactiveLettersEnabled,
        settings.letterMinInterval,
        settings.letterMaxInterval,
        JSON.stringify(settings.contactAutoSettings || {}),
      ],
      () => refreshMailboxSchedules(true)
    )
  }
}

export function stopMailboxEngine() {
  if (scheduleTimer) clearInterval(scheduleTimer)
  scheduleTimer = null
  replyTimers.forEach((timer) => clearTimeout(timer))
  replyTimers.clear()
  if (visibilityHandler) {
    document.removeEventListener('visibilitychange', visibilityHandler)
    visibilityHandler = null
  }
  if (stopSettingsWatch) {
    stopSettingsWatch()
    stopSettingsWatch = null
  }
}

export function markMailboxLetterRead(id) {
  return markLetterRead(id)
}