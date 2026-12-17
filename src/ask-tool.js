import { chatState, contactDisplayName, saveChatDataNow } from './chat'
import { systemCategoryTexts } from './system-card-pool'

export const ASK_LAST_KEY = 'zhengdu_ask_last_v1'
export const ASK_BAN_KEY = 'zhengdu_ask_ban_v1'
export const ASK_KINDS = ['choice', 'multi', 'text', 'score', 'wish']
export const ASK_KIND_LABELS = {
  choice: '单选题',
  multi: '多选题',
  text: '文字题',
  score: '满意度',
  wish: '意愿度',
}
export const ASK_MIN_OPTS = 2
export const ASK_MAX_OPTS = 12
export const ASK_MAX_CARDS = 8
export const ASK_MAX_IMGS = 3
const ASK_BAN_MIN = 1
const ASK_BAN_MAX = 15
const ASK_NO_ANSWER_POOL = ['耳朵飞飞', '耳朵离家出走中', '走神中', '只想贴贴', '不想听', '还在思考', '不告诉你', '忙碌中', '还没理解意思', '还在理解意思', '犹豫']
const ASK_SAY_POOL = ['想贴贴', '耳朵飞飞', '假装听了', '假装没听', '逗逗你', '你猜', '我认真回答了', '思考', '认真思考', '忙碌中']

export function askDefaultSettings() {
  return {
    kind: 'choice',
    delayMode: 'random',
    delayUnit: 's',
    keep: true,
    num: 5,
    pickMax: 3,
    imgJoin: true,
    naOn: true,
    naProb: 20,
    randMin: 2,
    randMax: 8,
    randUnit: 's',
    sayOn: true,
    sayProb: 20,
    calmOn: true,
    calmProb: 20,
    banOn: true,
    banProb: 10,
    question: '',
    options: [],
    imgs: [],
    optImgs: [],
    _at: 0,
  }
}

function clampInt(value, min, max, fallback) {
  const number = Math.round(Number(value))
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}
function clampProb(value, fallback = 20) {
  if (value === null || value === undefined || value === '') return fallback
  return clampInt(value, 0, 100, fallback)
}
function clampDelayValue(value, unit, fallback) {
  const max = unit === 'm' ? 1440 : 3600
  return clampInt(value, 1, max, fallback)
}
function imageList(value, max) {
  return (Array.isArray(value) ? value : [])
    .filter((item) => typeof item === 'string' && item.startsWith('data:image/'))
    .slice(0, max)
}
export function normalizeAskSettings(source = {}) {
  const out = askDefaultSettings()
  const raw = source && typeof source === 'object' ? source : {}
  if (ASK_KINDS.includes(raw.kind)) out.kind = raw.kind
  if (raw.delayMode === 'custom') out.delayMode = 'custom'
  if (raw.delayUnit === 'm') out.delayUnit = 'm'
  if (raw.keep === false) out.keep = false
  if (raw.imgJoin === false) out.imgJoin = false
  if (raw.naOn === false) out.naOn = false
  if (raw.sayOn === false) out.sayOn = false
  if (raw.calmOn === false) out.calmOn = false
  if (raw.banOn === false) out.banOn = false
  out.num = clampDelayValue(raw.num, out.delayUnit, out.num)
  out.pickMax = clampInt(raw.pickMax, 2, ASK_MAX_OPTS, out.pickMax)
  out.naProb = clampProb(raw.naProb, out.naProb)
  out.sayProb = clampProb(raw.sayProb, out.sayProb)
  out.calmProb = clampProb(raw.calmProb, out.calmProb)
  out.banProb = clampProb(raw.banProb, out.banProb)
  out.randUnit = raw.randUnit === 'm' ? 'm' : 's'
  out.randMin = clampDelayValue(raw.randMin, out.randUnit, 2)
  out.randMax = clampDelayValue(raw.randMax, out.randUnit, 8)
  if (out.randMax < out.randMin) out.randMax = out.randMin
  out.question = String(raw.question ?? raw.q ?? '').trim().slice(0, 60)
  out.options = (Array.isArray(raw.options) ? raw.options : Array.isArray(raw.opts) ? raw.opts : [])
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .slice(0, ASK_MAX_OPTS)
  out.imgs = imageList(raw.imgs, ASK_MAX_IMGS)
  out.optImgs = imageList(raw.optImgs, ASK_MAX_OPTS)
  out._at = Number(raw._at) || 0
  return out
}
export function loadAskSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(ASK_LAST_KEY) || 'null')
    return normalizeAskSettings(raw || {})
  } catch {
    return askDefaultSettings()
  }
}
export function saveAskSettings(source = {}) {
  const value = normalizeAskSettings({ ...source, _at: Date.now() })
  try { localStorage.setItem(ASK_LAST_KEY, JSON.stringify(value)) } catch {}
  return value
}

export function askOptLetter(index) {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1)
}
export function askKindLabel(kind) {
  return ASK_KIND_LABELS[kind] || ASK_KIND_LABELS.choice
}
export function askDelayMs(settings) {
  const value = normalizeAskSettings(settings)
  if (value.delayMode === 'custom') {
    return Math.max(1000, value.num * (value.delayUnit === 'm' ? 60000 : 1000))
  }
  const multiplier = value.randUnit === 'm' ? 60000 : 1000
  const min = Math.min(value.randMin, value.randMax)
  const max = Math.max(value.randMin, value.randMax)
  return Math.max(1000, Math.round((min + Math.random() * (max - min)) * multiplier))
}

function banKey(cid) { return `${ASK_BAN_KEY}:${String(cid || '')}` }
export function askBanUntil(cid) {
  try {
    const until = Number(localStorage.getItem(banKey(cid))) || 0
    if (until - Date.now() > ASK_BAN_MAX * 60000) {
      localStorage.removeItem(banKey(cid))
      return 0
    }
    return until > Date.now() ? until : 0
  } catch {
    return 0
  }
}
export function askBanLeftMs(cid) { return Math.max(0, askBanUntil(cid) - Date.now()) }
export function askBanLeftText(ms) { return `${Math.max(1, Math.ceil(ms / 60000))} 分钟` }
export function rollAskCalm(settings) {
  const value = normalizeAskSettings(settings)
  return Boolean(value.calmOn && value.calmProb > 0 && Math.random() * 100 < value.calmProb)
}
export function rollAskBan(settings, cid) {
  const value = normalizeAskSettings(settings)
  if (!(value.banOn && value.banProb > 0 && Math.random() * 100 < value.banProb)) return 0
  const minutes = ASK_BAN_MIN + Math.floor(Math.random() * (ASK_BAN_MAX - ASK_BAN_MIN + 1))
  try { localStorage.setItem(banKey(cid), String(Date.now() + minutes * 60000)) } catch {}
  return minutes
}

export function allAskMessages() {
  const list = []
  for (const contact of chatState.contacts || []) {
    for (const message of contact.messages || []) {
      if (!message?.ask || typeof message.ask !== 'object') continue
      list.push({
        conversationId: contact.id,
        conversationKind: 'contact',
        conversationName: contactDisplayName(contact),
        conversation: contact,
        message,
        ts: Number(message.createdAt) || 0,
      })
    }
  }
  for (const group of chatState.groups || []) {
    for (const message of group.messages || []) {
      if (!message?.ask || typeof message.ask !== 'object') continue
      list.push({
        conversationId: group.id,
        conversationKind: 'group',
        conversationName: group.name || '群聊',
        conversation: group,
        message,
        ts: Number(message.createdAt) || 0,
      })
    }
  }
  return list.sort((a, b) => b.ts - a.ts)
}
export function askHistoryItems() { return allAskMessages() }

export function askHistoryAnswerText(ask) {
  if (!ask || ask.status !== 'answered') return '等 TA 回答'
  if (ask.noAns) return ask.noSay ? `TA ${ask.noSay}` : 'TA 没有回答'
  if (ask.kind === 'choice') {
    const index = Number.isInteger(ask.pickIdx) ? ask.pickIdx : -1
    if (index >= 0) return `TA 选了「${(ask.opts || [])[index] || askOptLetter(index)}」`
    return ask.pick ? `TA 选了「${ask.pick}」` : 'TA 没答上来'
  }
  if (ask.kind === 'multi') {
    const indices = Array.isArray(ask.picksIdx) ? ask.picksIdx : []
    if (indices.length) return `TA 勾了 ${indices.map((i) => `「${(ask.opts || [])[i] || askOptLetter(i)}」`).join('')}`
    return Array.isArray(ask.picks) && ask.picks.length ? `TA 勾了 ${ask.picks.map((text) => `「${text}」`).join('')}` : 'TA 没答上来'
  }
  if (ask.kind === 'score' || ask.kind === 'wish') {
    const score = Math.round(Number(ask.kind === 'wish' ? ask.wish : ask.score))
    if (Number.isFinite(score) && score >= 1) return `TA 给了 ${score} 分${ask.kind === 'wish' ? '意愿度' : '满意度'}`
    return 'TA 没答上来'
  }
  const parts = Array.isArray(ask.parts) ? ask.parts : []
  if (parts.length) return `TA 抽了 ${parts.join(' · ')}`
  return 'TA 没答上来'
}

function cardTextsOf(contact) {
  const list = (Array.isArray(contact?.cards) ? contact.cards : [])
    .filter((card) => card && card.off !== true)
    .map((card) => (typeof card === 'string' ? card : String(card.text || '')).trim())
    .filter(Boolean)
  return list
}
function cardPoolFor(entry, settings) {
  const custom = []
  if (entry.conversationKind === 'contact') {
    custom.push(...cardTextsOf(entry.conversation))
  } else {
    for (const id of entry.conversation?.memberIds || []) {
      const member = (chatState.contacts || []).find((contact) => contact.id === id)
      if (member) custom.push(...cardTextsOf(member))
    }
  }
  const system = systemCategoryTexts('main')
  return [...new Set([...custom, ...system])]
}
function randomPick(list) {
  if (!Array.isArray(list) || !list.length) return ''
  return list[Math.floor(Math.random() * list.length)]
}
function multiCount(total, cap) {
  const lo = Math.min(2, total)
  const hi = Math.max(lo, Math.ceil(total / 2))
  const top = Number(cap) >= 2 ? Math.max(lo, Math.min(total, Number(cap))) : hi
  return lo + Math.floor(Math.random() * Math.max(1, top - lo + 1))
}
function answerName(entry) {
  if (entry.conversationKind === 'contact') return contactDisplayName(entry.conversation)
  const memberIds = Array.isArray(entry.conversation?.memberIds) ? entry.conversation.memberIds : []
  const member = (chatState.contacts || []).find((contact) => memberIds.includes(contact.id))
  return member ? contactDisplayName(member) : entry.conversationName || 'TA'
}
function maybeSay(settings, ask) {
  const value = normalizeAskSettings(settings)
  if (value.sayOn && value.sayProb > 0 && Math.random() * 100 < value.sayProb) {
    const say = randomPick(ASK_SAY_POOL)
    if (say) ask.say = say
  }
}
export function deliverAskAnswer(entry) {
  const message = entry?.message
  const ask = message?.ask
  if (!message || !ask || ask.status !== 'waiting') return false
  const settings = loadAskSettings()
  ask.answeredAt = Date.now()
  ask.answeredByName = answerName(entry)
  if (settings.naOn && settings.naProb > 0 && Math.random() * 100 < settings.naProb) {
    ask.status = 'answered'
    ask.noAns = true
    ask.noSay = randomPick(ASK_NO_ANSWER_POOL)
    saveChatDataNow()
    return true
  }
  if (ask.kind === 'choice') {
    const opts = Array.isArray(ask.opts) ? ask.opts : []
    const idx = opts.length ? Math.floor(Math.random() * opts.length) : -1
    ask.pickIdx = idx
    ask.pick = idx >= 0 ? opts[idx] : ''
  } else if (ask.kind === 'multi') {
    const bag = (Array.isArray(ask.opts) ? ask.opts : []).map((text, index) => ({ text, index }))
    const count = Math.min(bag.length, multiCount(bag.length, ask.pickMax))
    ask.picks = []
    ask.picksIdx = []
    for (let i = 0; i < count && bag.length; i += 1) {
      const picked = bag.splice(Math.floor(Math.random() * bag.length), 1)[0]
      ask.picks.push(picked.text)
      ask.picksIdx.push(picked.index)
    }
  } else if (ask.kind === 'score' || ask.kind === 'wish') {
    ask[ask.kind] = 1 + Math.floor(Math.random() * 10)
  } else {
    const pool = cardPoolFor(entry, settings)
    const bag = [...pool]
    const count = Math.min(bag.length, 1 + Math.floor(Math.random() * Math.min(ASK_MAX_CARDS, bag.length || 1)))
    const parts = []
    for (let i = 0; i < count && bag.length; i += 1) {
      parts.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0])
    }
    ask.cardCount = parts.length
    ask.parts = parts
  }
  ask.status = 'answered'
  maybeSay(settings, ask)
  saveChatDataNow()
  return true
}

let askTimer = null
let scanning = false
let visibilityBound = false
function sweepAskAnswers() {
  if (scanning) return
  scanning = true
  let changed = false
  try {
    for (const entry of allAskMessages()) {
      const ask = entry.message?.ask
      if (!ask || ask.status !== 'waiting') continue
      if (!Number(ask.dueAt)) {
        const settings = loadAskSettings()
        ask.dueAt = Date.now() + (Number(ask.delay) > 0 ? Math.max(1000, Number(ask.delay)) : askDelayMs(settings))
        changed = true
        continue
      }
      if (Date.now() >= Number(ask.dueAt)) {
        if (deliverAskAnswer(entry)) changed = true
      }
    }
    if (changed) saveChatDataNow()
  } finally {
    scanning = false
  }
}
function onAskVisibility() {
  if (document.visibilityState === 'visible') sweepAskAnswers()
}
export function startAskEngine() {
  if (askTimer) return
  sweepAskAnswers()
  askTimer = window.setInterval(sweepAskAnswers, 500)
  if (!visibilityBound) {
    document.addEventListener('visibilitychange', onAskVisibility)
    visibilityBound = true
  }
}
export function stopAskEngine() {
  if (askTimer) clearInterval(askTimer)
  askTimer = null
  if (visibilityBound) {
    document.removeEventListener('visibilitychange', onAskVisibility)
    visibilityBound = false
  }
}
