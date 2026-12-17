<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import myth from '../data/divine-reference.json'
import legacyDivination from '../data/divination-data.json'
import { store } from '../store'
import { chatState, contactDisplayName, primaryContact, receiveIncomingMessage, sendOutgoing } from '../chat'

const HISTORY_KEY = 'zhengdu_divination_history_v1'
const FACES_KEY = 'zhengdu_divination_faces_v1'
const FREE_LIMIT = 10

const TAROT_ASSETS = import.meta.glob('../assets/tarot/*.webp', { eager: true, query: '?url', import: 'default' })
const LENO_ASSETS = import.meta.glob('../assets/leno/*.webp', { eager: true, query: '?url', import: 'default' })
function assetMap(files) {
  return Object.fromEntries(
    Object.entries(files).map(([path, url]) => [String(path).split(/[\\/]/).pop(), url])
  )
}
const tarotAssetMap = assetMap(TAROT_ASSETS)
const lenoAssetMap = assetMap(LENO_ASSETS)

const tarotDeck = myth.tarot.map((card) => ({
  ...card,
  deck: 'tarot',
  key: card.id,
  art: tarotAssetMap[`${card.id}.webp`] || '',
}))
const lenoDeck = myth.lenormand.map((card) => ({
  ...card,
  deck: 'lenormand',
  key: `l${card.num}`,
  art: lenoAssetMap[`${card.num}.webp`] || '',
}))
const decks = { tarot: tarotDeck, lenormand: lenoDeck }
const deckCardsByKey = {
  tarot: new Map(tarotDeck.map((card) => [card.key, card])),
  lenormand: new Map(lenoDeck.map((card) => [card.key, card])),
}
const deckCardsByName = {
  tarot: new Map(tarotDeck.map((card) => [card.cn, card])),
  lenormand: new Map(lenoDeck.map((card) => [card.cn, card])),
}
const legacyDecks = {
  tarot: Array.isArray(legacyDivination.TAROT) ? legacyDivination.TAROT : [],
  lenormand: Array.isArray(legacyDivination.LENO) ? legacyDivination.LENO : [],
}
const deckOptions = myth.decks || [
  { id: 'tarot', name: '塔罗', sub: '七十八张 · 分正逆' },
  { id: 'lenormand', name: '雷诺曼', sub: '四十张 · 不分正逆' },
]
const spreadOptions = myth.spreads || [
  { id: 'one', name: '一张', n: 1, use: '就这一张说的' },
  { id: 'three', name: '三张', n: 3, use: '三张并起来读一句' },
  { id: 'five', name: '五张', n: 5, use: '五张并起来读一句' },
  { id: 'free', name: '自由', n: null, use: '想抽几张抽几张，抽够了自己收' },
]

const deckId = ref('tarot')
const spreadId = ref('three')
const drawer = ref('me')
const question = ref('')
const autoSend = ref(false)
const targetId = ref('')
const stage = ref('form')
const pile = ref([])
const pickedIndices = ref([])
const drawing = ref(false)
const result = ref(null)
const history = ref([])
const faces = ref({})
const foldedGroups = ref({})
const galleryOpen = ref(false)
const galleryDeckId = ref('tarot')
const galleryGroup = ref('all')
const galleryQuery = ref('')
const galleryCardKey = ref('')
let shuffleTimer = null
let revealTimer = null
let taTimer = null

const contacts = computed(() => chatState.contacts || [])
const effectiveTarget = computed(() =>
  contacts.value.find((contact) => contact.id === targetId.value) || primaryContact() || null
)
const targetName = computed(() => effectiveTarget.value ? contactDisplayName(effectiveTarget.value) : 'TA')
const currentDeck = computed(() => decks[deckId.value] || tarotDeck)
const currentSpread = computed(() => spreadOptions.find((item) => item.id === spreadId.value) || spreadOptions[0])
const deckMeta = computed(() => deckOptions.find((item) => item.id === deckId.value) || deckOptions[0])
const taNote = computed(() => {
  if (!contacts.value.length) return '还没有联系人，先去聊天 APP 添加一位。'
  return `让「${targetName.value}」来抽：抽完这一卦会直接发进你们的聊天里。`
})
const modeUseText = computed(() => {
  const spread = currentSpread.value
  return spread.n ? `抽 ${spread.n} 张 · ${spread.use}` : `最多抽 ${FREE_LIMIT} 张 · ${spread.use}`
})
const totalHistoryLabel = computed(() => history.value.length ? `已占 ${history.value.length} 次` : '78 张塔罗 · 40 张雷诺曼')
const pickedCards = computed(() => pickedIndices.value.map((index) => pile.value[index]).filter(Boolean))
const canFinishFree = computed(() => spreadId.value === 'free' && pickedIndices.value.length > 0)

function pad2(value) { return String(value).padStart(2, '0') }
function randomInt(max) {
  if (max <= 1) return 0
  try {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const buffer = new Uint32Array(1)
      crypto.getRandomValues(buffer)
      return buffer[0] % max
    }
  } catch {}
  return Math.floor(Math.random() * max)
}
function shuffle(items) {
  const list = [...items]
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1)
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}
function cardName(card) {
  return String(card?.cn || card?.name || '未知牌')
}
function resolveCard(card, cardMode = deckId.value) {
  const mode = cardMode === 'lenormand' ? 'lenormand' : 'tarot'
  const raw = card || {}
  let base = raw.key ? deckCardsByKey[mode].get(String(raw.key)) : null
  if (!base && raw.name) base = deckCardsByName[mode].get(String(raw.name))
  if (!base && raw.cn) base = deckCardsByName[mode].get(String(raw.cn))
  if (!base && raw.name) {
    const index = legacyDecks[mode].findIndex((item) => item.name === raw.name)
    if (index >= 0 && decks[mode][index]) base = decks[mode][index]
  }
  if (!base) {
    return {
      ...raw,
      deck: mode,
      key: raw.key || `${mode}-${raw.name || raw.cn || 'card'}`,
      cn: raw.cn || raw.name || '未知牌',
      en: raw.en || '',
      art: raw.art || '',
      rev: mode === 'tarot' && raw.rev === true,
    }
  }
  return {
    ...base,
    ...raw,
    deck: mode,
    key: base.key,
    cn: base.cn,
    en: base.en || raw.en || '',
    art: base.art || raw.art || '',
    rev: mode === 'tarot' && raw.rev === true,
  }
}
function isReversedCard(card, cardMode = deckId.value) {
  return cardMode === 'tarot' && card?.rev === true
}
function faceKey(cardMode, card) { return `${cardMode}|${cardName(card)}` }
function customFaceOf(card, cardMode = deckId.value) {
  return card ? faces.value[faceKey(cardMode, card)] || '' : ''
}
function faceOf(card, cardMode = deckId.value) {
  const resolved = resolveCard(card, cardMode)
  return customFaceOf(resolved, cardMode) || resolved.art || ''
}
function cardMeaning(card, cardMode = card?.deck || deckId.value) {
  const resolved = resolveCard(card, cardMode)
  const rev = isReversedCard(resolved, cardMode)
  if (cardMode === 'tarot' && rev) return resolved.rv || resolved.neg || resolved.detail || resolved.kw || ''
  return resolved.core || resolved.pos || resolved.kw || resolved.meaning || resolved.detail || ''
}
function cardLines(card, cardMode) {
  const c = resolveCard(card, cardMode)
  const rev = isReversedCard(c, cardMode)
  const lines = []
  const add = (label, value) => { if (value) lines.push([label, String(value)]) }
  if (cardMode === 'lenormand') {
    add('核心信息', c.core || c.meaning)
    add('情绪状态', c.emo)
    add('感情指向', c.love)
    add('关系与亲密', c.int)
    add('像这样的人', c.p)
    add('落到做事上', c.w2)
    if (!lines.length) add('释义', c.detail || c.meaning)
    return lines
  }
  if (c.core || c.rv || c.st || c.love) {
    add('核心信息', rev ? (c.rv || c.neg) : (c.core || c.pos))
    add('状态', rev ? c.stRv : c.st)
    add('感情指向', c.love)
    add('关系与亲密', rev ? c.intRv : c.int)
    add('像这样的人', c.p)
    add('落到做事上', c.w2)
  } else {
    add('释义', c.meaning || c.pos || c.neg)
    add('说明', c.detail)
  }
  return lines
}
function cardSections(card, cardMode) {
  const c = resolveCard(card, cardMode)
  const sections = []
  const add = (label, value) => { if (value) sections.push({ label, value: String(value) }) }
  if (cardMode === 'tarot') {
    add('正位关键词', c.kw)
    add('正位核心', c.core)
    add('正位时的状态', c.st)
    add('逆位释义', c.rv)
    add('逆位时的状态', c.stRv)
    add('感情指向', c.love)
    add('正位时的亲密', c.int)
    add('逆位时的亲密', c.intRv)
    add('像这样的人', c.p)
    add('落到做事上', c.w2)
    add('画面上', c.pc)
    if (c.big) add('牌面位置', '大牌 · 22 张大阿卡纳之一')
    else if (c.suit) add('牌面位置', `${c.suit}组 · 第 ${c.rank} 张`)
    add('元素与字母', c.el)
    add('补记', c.note)
    if (!sections.length) {
      add('正位', c.pos)
      add('逆位', c.neg)
      add('说明', c.detail)
    }
  } else {
    add('核心信息', c.core || c.meaning)
    add('情绪状态', c.emo)
    add('关键词', c.kw)
    add('感情指向', c.love)
    add('关系与亲密', c.int)
    add('像这样的人', c.p)
    add('落到做事上', c.w2)
    add('画面上', c.pc)
    add('时间', c.time)
    add('气质', c.tone > 0 ? '偏暖（只参与连读时的语气，不单独定吉凶）' : c.tone < 0 ? '偏冷（只参与连读时的语气，不单独定吉凶）' : '中性（只参与连读时的语气，不单独定吉凶）')
    add('说明', c.detail)
  }
  return sections
}
function makeSummary(cards, cardMode) {
  if (!cards.length) return ''
  const resolved = cards.map((card) => resolveCard(card, cardMode))
  if (cardMode === 'lenormand') {
    const warm = resolved.filter((card) => card.tone > 0).length
    const cold = resolved.filter((card) => card.tone < 0).length
    const tone = warm ? `偏暖 ${warm}` : cold ? `偏冷 ${cold}` : '中性'
    const lead = resolved[0]
    const rest = resolved.slice(1).map((card) => `${card.cn}：${card.core || card.kw || ''}`).join('；')
    return `${resolved.length} 张牌 · ${tone}。定调是「${lead.cn}」——${lead.core || lead.kw || ''}${rest ? ` ${rest}` : ''}`
  }
  const revCount = resolved.filter((card) => card.rev).length
  const upCount = resolved.length - revCount
  const dist = `正位 ${upCount} · 逆位 ${revCount}`
  const lines = resolved.map((card) => `${card.cn}${card.rev ? '（逆）' : ''}：${cardMeaning(card, cardMode)}`).join('；')
  return `${resolved.length} 张塔罗 · ${dist}。${lines}`
}
function normalizeRecord(record) {
  const cardMode = record?.mode === 'lenormand' ? 'lenormand' : 'tarot'
  const cards = (Array.isArray(record?.cards) ? record.cards : []).map((card) => {
    const resolved = resolveCard(card, cardMode)
    resolved.rev = cardMode === 'tarot' && card?.rev === true
    resolved.meaning = cardMeaning(resolved, cardMode)
    return resolved
  })
  return {
    ...record,
    id: record?.id || record?.createdAt || Date.now(),
    mode: cardMode,
    count: cards.length,
    cards,
    question: String(record?.question || ''),
    by: record?.by === 'ta' ? 'ta' : 'me',
    targetId: record?.targetId || '',
    summary: record?.summary || makeSummary(cards, cardMode),
    createdAt: Number(record?.createdAt || record?.id) || Date.now(),
  }
}
function parse(key, fallback = []) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null')
    return value ?? fallback
  } catch {
    return fallback
  }
}
function loadData() {
  const savedHistory = parse(HISTORY_KEY, [])
  history.value = Array.isArray(savedHistory) ? savedHistory.filter((item) => item && typeof item === 'object').map(normalizeRecord) : []
  const savedFaces = parse(FACES_KEY, {})
  faces.value = savedFaces && typeof savedFaces === 'object' && !Array.isArray(savedFaces) ? savedFaces : {}
}
function saveHistory() {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value.slice(0, 100))) } catch {}
}
function saveFaces() {
  try { localStorage.setItem(FACES_KEY, JSON.stringify(faces.value)) } catch {}
}
function clearDrawTimers() {
  if (shuffleTimer) clearTimeout(shuffleTimer)
  if (revealTimer) clearTimeout(revealTimer)
  if (taTimer) clearTimeout(taTimer)
  shuffleTimer = null
  revealTimer = null
  taTimer = null
}
function resetPile() {
  pile.value = []
  pickedIndices.value = []
}
function setDeck(next) {
  deckId.value = next === 'lenormand' ? 'lenormand' : 'tarot'
  if (stage.value !== 'result') {
    stage.value = 'form'
    resetPile()
  }
}
function setSpread(next) {
  if (!spreadOptions.some((item) => item.id === next)) return
  spreadId.value = next
  if (stage.value === 'pick') {
    clearDrawTimers()
    drawing.value = false
    stage.value = 'form'
    resetPile()
  }
}
function setDrawer(next) {
  if (next === 'ta' && !contacts.value.length) return
  drawer.value = next === 'ta' ? 'ta' : 'me'
  if (stage.value !== 'result') stage.value = 'form'
}
function contactNameOf(contactId) {
  const contact = contacts.value.find((item) => item.id === contactId)
  return contact ? contactDisplayName(contact) : 'TA'
}
function finishPickedDraw() {
  clearDrawTimers()
  if (!pickedIndices.value.length) {
    drawing.value = false
    return
  }
  const cards = pickedIndices.value.map((index) => pile.value[index]).filter(Boolean)
  completeDraw(cards, 'me')
}
function completeDraw(rawCards, by) {
  const activeMode = deckId.value === 'lenormand' ? 'lenormand' : 'tarot'
  if (!rawCards.length) return
  const cards = rawCards.map((card) => {
    const rev = activeMode === 'tarot' ? randomInt(2) === 0 : false
    const resolved = resolveCard(card, activeMode)
    resolved.rev = rev
    resolved.meaning = cardMeaning(resolved, activeMode)
    return resolved
  })
  const activeTarget = effectiveTarget.value
  const record = normalizeRecord({
    id: Date.now(),
    mode: activeMode,
    count: cards.length,
    question: question.value.trim(),
    targetId: activeTarget?.id || '',
    by: by === 'ta' ? 'ta' : 'me',
    summary: makeSummary(cards, activeMode),
    cards,
    createdAt: Date.now(),
  })
  result.value = record
  history.value = [record, ...history.value].slice(0, 100)
  saveHistory()
  stage.value = 'result'
  drawing.value = false
  if (by === 'ta' && activeTarget) {
    receiveIncomingMessage({ type: 'text', text: resultText(record) }, activeTarget.id)
  } else if (by === 'me' && autoSend.value) {
    sendResult(record)
  }
}
function startDraw() {
  if (drawing.value) return
  if (drawer.value === 'ta' && !effectiveTarget.value) return
  clearDrawTimers()
  drawing.value = true
  result.value = null
  resetPile()
  stage.value = 'shuffle'
  const base = shuffle(decks[deckId.value] || [])
  const activeMode = deckId.value === 'lenormand' ? 'lenormand' : 'tarot'
  if (drawer.value === 'ta') {
    taTimer = setTimeout(() => {
      taTimer = null
      if (!drawing.value) return
      const count = currentSpread.value.n || 3
      const cards = base.slice(0, count).map((card) => resolveCard(card, activeMode))
      completeDraw(cards, 'ta')
    }, 900)
    return
  }
  pile.value = base.slice(0, Math.min(20, base.length))
  shuffleTimer = setTimeout(() => {
    shuffleTimer = null
    if (!drawing.value) return
    stage.value = 'pick'
    drawing.value = false
  }, 700)
}
function pickCard(index) {
  if (drawing.value || stage.value !== 'pick') return
  if (pickedIndices.value.includes(index)) return
  const limit = currentSpread.value.n || FREE_LIMIT
  if (pickedIndices.value.length >= limit) return
  pickedIndices.value = [...pickedIndices.value, index]
  if (currentSpread.value.n && pickedIndices.value.length >= currentSpread.value.n) {
    drawing.value = true
    revealTimer = setTimeout(() => {
      revealTimer = null
      finishPickedDraw()
    }, 240)
  }
}
function finishFreeDraw() {
  if (stage.value !== 'pick' || !canFinishFree.value) return
  drawing.value = true
  finishPickedDraw()
}
function resultText(record) {
  const cards = record.cards || []
  const parts = cards.map((card, index) => {
    const pos = cards.length === 1 ? '第 1 张' : `第 ${index + 1} 张`
    return `${pos}：${cardName(card)}${isReversedCard(card, record.mode) ? '（逆）' : ''}｜${cardMeaning(card, record.mode)}`
  })
  const origin = record.by === 'ta' ? ' · TA 抽的' : ''
  return [
    `占卜 · ${record.mode === 'tarot' ? '塔罗' : '雷诺曼'} ${cards.length} 张${origin}`,
    record.question ? `问题：${record.question}` : '',
    ...parts,
    record.summary ? `综合：${record.summary}` : '',
  ].filter(Boolean).join('\n')
}
function sendResult(record) {
  const contactId = record?.targetId || targetId.value
  const contact = contactId ? contacts.value.find((item) => item.id === contactId) : primaryContact()
  if (!contact) return
  sendOutgoing({ type: 'text', text: resultText(record) }, { targetKind: 'contact', targetId: contact.id, scheduleReply: true })
}
async function copyResult(record) {
  try { await navigator.clipboard.writeText(resultText(record)) } catch {}
}
function viewHistory(record) {
  const normalized = normalizeRecord(record)
  result.value = normalized
  deckId.value = normalized.mode
  drawer.value = normalized.by === 'ta' ? 'ta' : 'me'
  stage.value = 'result'
  drawing.value = false
  clearDrawTimers()
}
function deleteHistory(id) {
  history.value = history.value.filter((item) => item.id !== id)
  saveHistory()
  if (result.value?.id === id) {
    result.value = null
    stage.value = 'form'
    resetPile()
  }
}
function clearHistory() {
  if (!history.value.length) return
  history.value = []
  saveHistory()
  result.value = null
  stage.value = 'form'
}
function backToForm() {
  stage.value = 'form'
  result.value = null
  resetPile()
  drawing.value = false
  clearDrawTimers()
}
function timeText(ts) {
  const d = new Date(Number(ts) || Date.now())
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}
function historyStamp(ts) {
  const d = new Date(Number(ts) || Date.now())
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}
function historyGroupKey(ts) {
  const d = new Date(Number(ts) || Date.now())
  const now = new Date()
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) return 'today'
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`
}
function historyGroupLabel(key) {
  if (key === 'today') return '今天'
  const [year, month] = key.split('-').map(Number)
  return year === new Date().getFullYear() ? `${month} 月` : `${year} 年 ${month} 月`
}
function historyGroupFolded(key) {
  const value = foldedGroups.value[key]
  return value === undefined ? key !== 'today' : Boolean(value)
}
function toggleHistoryGroup(key) {
  foldedGroups.value = { ...foldedGroups.value, [key]: !historyGroupFolded(key) }
}
const historyGroups = computed(() => {
  const groups = []
  for (const record of history.value) {
    const key = historyGroupKey(record.createdAt)
    let group = groups.find((item) => item.key === key)
    if (!group) {
      group = { key, label: historyGroupLabel(key), items: [] }
      groups.push(group)
    }
    group.items.push(record)
  }
  return groups
})
function recordSpread(record) {
  const match = spreadOptions.find((item) => item.n === record.cards?.length)
  return match || spreadOptions.find((item) => item.id === 'free') || spreadOptions[0]
}
function recordThumbs(record) {
  return (record.cards || []).slice(0, 5)
}
function recordTone(record) {
  const cards = (record.cards || []).map((card) => resolveCard(card, record.mode))
  if (record.mode !== 'lenormand') {
    const rev = cards.filter((card) => card.rev).length
    return rev ? `逆位 ${rev}` : ''
  }
  const warm = cards.filter((card) => card.tone > 0).length
  const cold = cards.filter((card) => card.tone < 0).length
  if (warm) return `偏暖 ${warm}`
  if (cold) return `偏冷 ${cold}`
  return ''
}

const galleryDeckCards = computed(() => deckId.value === 'tarot' ? tarotDeck : lenoDeck)
const galleryGroups = computed(() => galleryDeckId.value === 'lenormand'
  ? [
      { id: 'all', name: '全部' },
      { id: 'warm', name: '偏暖' },
      { id: 'mid', name: '中性' },
      { id: 'cold', name: '偏冷' },
    ]
  : [
      { id: 'all', name: '全部' },
      { id: 'major', name: '大牌' },
      { id: '权杖', name: '权杖' },
      { id: '圣杯', name: '圣杯' },
      { id: '宝剑', name: '宝剑' },
      { id: '钱币', name: '钱币' },
    ])
function inGalleryGroup(card, group = galleryGroup.value) {
  if (group === 'all') return true
  if (galleryDeckId.value === 'lenormand') {
    if (group === 'warm') return Number(card.tone) > 0
    if (group === 'cold') return Number(card.tone) < 0
    return Number(card.tone) === 0
  }
  if (group === 'major') return Boolean(card.big)
  return card.suit === group
}
const galleryFiltered = computed(() => {
  const list = (galleryDeckId.value === 'lenormand' ? lenoDeck : tarotDeck).filter((card) => inGalleryGroup(card))
  const q = galleryQuery.value.trim().toLowerCase()
  if (!q) return list
  return list.filter((card) => [
    card.cn, card.en, card.kw, card.core, card.rv, card.love, card.int, card.intRv,
    card.p, card.w2, card.pc, card.st, card.stRv, card.emo, card.time, card.note, card.suit,
  ].filter(Boolean).join(' ').toLowerCase().includes(q))
})
const galleryCurrent = computed(() => {
  if (!galleryCardKey.value) return null
  return (galleryDeckId.value === 'lenormand' ? lenoDeck : tarotDeck).find((card) => card.key === galleryCardKey.value) || null
})
const galleryCurrentIndex = computed(() => galleryFiltered.value.findIndex((card) => card.key === galleryCardKey.value))
const galleryPrev = computed(() => galleryCurrentIndex.value > 0 ? galleryFiltered.value[galleryCurrentIndex.value - 1] : null)
const galleryNext = computed(() => galleryCurrentIndex.value >= 0 && galleryCurrentIndex.value < galleryFiltered.value.length - 1 ? galleryFiltered.value[galleryCurrentIndex.value + 1] : null)
const galleryCurrentSections = computed(() => galleryCurrent.value ? cardSections(galleryCurrent.value, galleryDeckId.value) : [])
const galleryCounts = computed(() => ({
  lenormand: lenoDeck.length,
  tarot: tarotDeck.length,
}))
function galleryGroupCount(groupId) {
  const source = galleryDeckId.value === 'lenormand' ? lenoDeck : tarotDeck
  return source.filter((card) => inGalleryGroup(card, groupId)).length
}
function openGallery() {
  galleryOpen.value = true
  galleryDeckId.value = deckId.value
  galleryGroup.value = 'all'
  galleryQuery.value = ''
  galleryCardKey.value = ''
}
function closeGallery() {
  galleryOpen.value = false
  galleryCardKey.value = ''
}
function setGalleryDeck(next) {
  galleryDeckId.value = next === 'lenormand' ? 'lenormand' : 'tarot'
  galleryGroup.value = 'all'
  galleryQuery.value = ''
  galleryCardKey.value = ''
}
function openGalleryCard(card) {
  galleryCardKey.value = card?.key || ''
}
function stepGallery(delta) {
  const list = galleryFiltered.value
  const index = galleryCurrentIndex.value
  if (index < 0) return
  const target = list[index + delta]
  if (target) galleryCardKey.value = target.key
}
function galleryBack() {
  galleryCardKey.value = ''
}
function galleryDeckLabel(card) {
  return card?.deck === 'lenormand' || galleryDeckId.value === 'lenormand' ? '雷诺曼' : '塔罗'
}
function galleryGroupLabelOf(card) {
  if ((card?.deck || galleryDeckId.value) === 'lenormand') {
    if (Number(card?.tone) > 0) return '偏暖'
    if (Number(card?.tone) < 0) return '偏冷'
    return '中性'
  }
  if (card?.big) return '大牌'
  return card?.suit ? `${card.suit}组` : '塔罗'
}
function uploadFace(event, card, cardMode) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || !file.type.startsWith('image/')) return
  const reader = new FileReader()
  reader.onload = () => {
    faces.value = { ...faces.value, [faceKey(cardMode, card)]: String(reader.result || '') }
    saveFaces()
  }
  reader.readAsDataURL(file)
}
function clearFace(card, cardMode) {
  const key = faceKey(cardMode, card)
  const next = { ...faces.value }
  delete next[key]
  faces.value = next
  saveFaces()
}
function closeGalleryOnEscape(event) {
  if (event.key === 'Escape' && galleryOpen.value) closeGallery()
}
onMounted(() => {
  loadData()
  window.addEventListener('keydown', closeGalleryOnEscape)
})
onUnmounted(() => {
  clearDrawTimers()
  window.removeEventListener('keydown', closeGalleryOnEscape)
})
</script>
<template>
  <section class="divine" :data-dv-stage="stage">
    <div class="dv-head">
      <div class="dv-brand">
        <span class="dv-en">TAROT ∶ LENORMAND · 两副牌</span>
        <h2>占卜</h2>
        <div class="dv-sub"><span class="dv-nums">{{ totalHistoryLabel }}</span></div>
      </div>
      <button type="button" class="dv-dex" @click="openGallery">
        <b>牌面图鉴</b>
        <small>全部牌面</small>
      </button>
    </div>

    <div class="dv-ask" :data-dv-drawmode="drawer">
      <textarea v-model="question" class="dv-input" rows="2" maxlength="120" placeholder="这轮想问什么？写一句，或留空直接抽。"></textarea>

      <div class="dv-drawer">
        <button type="button" class="dv-dchip" :class="{ on: drawer === 'me' }" @click="setDrawer('me')">我来抽</button>
        <button type="button" class="dv-dchip" :class="{ on: drawer === 'ta' }" :disabled="!contacts.length" @click="setDrawer('ta')">让 TA 抽</button>
      </div>
      <p class="dv-tanote">{{ taNote }}</p>

      <template v-if="drawer === 'me'">
        <div class="dv-decks">
          <button
            v-for="deck in deckOptions"
            :key="deck.id"
            type="button"
            class="dv-deck"
            :class="{ on: deckId === deck.id }"
            @click="setDeck(deck.id)"
          >
            <b>{{ deck.name }}</b>
            <small>{{ deck.sub }}</small>
          </button>
        </div>
        <div class="dv-spreads">
          <button
            v-for="spread in spreadOptions"
            :key="spread.id"
            type="button"
            class="dv-chip"
            :class="{ on: spreadId === spread.id }"
            @click="setSpread(spread.id)"
          >{{ spread.name }}</button>
        </div>
        <div class="dv-mode-use">{{ modeUseText }}</div>
        <label class="dv-autosend">
          <span>抽完发到聊天<small>开着＝抽完这一把直接投进勾好的会话，不再每次问你。</small></span>
          <input v-model="autoSend" type="checkbox" />
        </label>
      </template>

      <label class="dv-sendto">
        <span class="dv-sendto-k">{{ drawer === 'ta' ? '让谁抽' : '发给谁' }}</span>
        <select v-model="targetId" aria-label="选择联系人">
          <option value="">{{ drawer === 'ta' ? '默认联系人' : '不选对象' }}</option>
          <option v-for="contact in contacts" :key="contact.id" :value="contact.id">{{ contactDisplayName(contact) }}</option>
        </select>
      </label>

      <button
        type="button"
        class="dv-go"
        :disabled="drawing || (drawer === 'ta' && !contacts.length)"
        @click="startDraw"
      >
        {{ drawer === 'ta' ? (drawing ? `${targetName} 正在洗牌…` : '让 TA 抽') : (drawing ? '正在洗牌…' : (result ? '再抽一局' : '开始抽牌')) }}
      </button>
    </div>

    <section v-if="stage === 'shuffle'" class="dv-pick dv-shuffle-stage">
      <div class="dv-pick-head">
        <span class="dv-pick-hint">{{ drawer === 'ta' ? `${targetName} 正在洗牌` : '洗牌中…' }}</span>
        <button type="button" class="dv-pick-cancel" @click="backToForm">不抽了</button>
      </div>
      <div class="dv-shuffle">
        <div class="dv-stack is-shuffling" aria-hidden="true">
          <i v-for="index in 14" :key="index"></i>
        </div>
        <p class="dv-shuffle-hint">洗牌中 · 洗完自动摊开</p>
      </div>
    </section>

    <section v-else-if="stage === 'pick'" class="dv-pick">
      <div class="dv-pick-head">
        <span class="dv-pick-hint">
          {{ question ? `所问：${question} · ` : '' }}桌上 {{ pile.length }} 张 · 已抽 {{ pickedIndices.length }}{{ currentSpread.n ? ' ∕ ' + currentSpread.n : '' }} 张
        </span>
        <button v-if="spreadId === 'free'" type="button" class="dv-finish-mini" :disabled="!canFinishFree" @click="finishFreeDraw">抽够了</button>
        <button type="button" class="dv-pick-cancel" @click="backToForm">不抽了</button>
      </div>

      <div class="dv-drawn" :class="{ empty: !pickedCards.length }">
        <div v-for="card in pickedCards" :key="card.key" class="dv-drawn-card" :class="{ rev: isReversedCard(card, deckId) }">
          <img v-if="faceOf(card, deckId)" :src="faceOf(card, deckId)" alt="" />
          <span v-else class="dv-tile-fb">牌面图没带上</span>
          <b>{{ cardName(card) }}</b>
          <small v-if="isReversedCard(card, deckId)">逆位</small>
        </div>
      </div>

      <div class="dv-table" aria-label="摊在桌上的牌">
        <template v-for="(card, index) in pile" :key="card.key">
          <span v-if="pickedIndices.includes(index)" class="dv-back gone" aria-hidden="true"></span>
          <button
            v-else
            type="button"
            class="dv-back"
            :class="{ dead: pickedIndices.length >= (currentSpread.n || 10) }"
            @click="pickCard(index)"
          ><i class="dv-back-em"></i></button>
        </template>
      </div>

      <button v-if="spreadId === 'free'" type="button" class="dv-finish" :disabled="!canFinishFree" @click="finishFreeDraw">
        抽够了（{{ pickedIndices.length }} 张）
      </button>
    </section>

    <section v-else-if="stage === 'result' && result" class="dv-result">
      <div class="dv-result-head">
        <button type="button" class="dv-result-back" @click="backToForm">‹ 再抽一局</button>
        <span>{{ result.by === 'ta' ? `${contactNameOf(result.targetId)} 抽的` : '你抽的' }} · {{ result.cards.length }} 张</span>
      </div>
      <div class="dv-ctx">
        <b>{{ result.by === 'ta' ? `${contactNameOf(result.targetId)} 抽的牌` : '这一轮占卜' }}</b>
        <p v-if="result.question">问：{{ result.question }}</p>
        <p v-else class="dv-ctx-mark">没有写问题，直接看牌</p>
      </div>

      <div class="dv-cards" :class="'n' + result.cards.length">
        <div v-for="(card, index) in result.cards" :key="card.key + index" class="dv-tile" :class="{ rev: isReversedCard(card, result.mode) }">
          <img v-if="faceOf(card, result.mode)" :src="faceOf(card, result.mode)" alt="" />
          <span v-else class="dv-tile-fb">牌面图没带上</span>
          <b><i class="dv-tile-no">{{ index + 1 }}</i>{{ cardName(card) }}</b>
          <small>{{ result.mode === 'tarot' ? (isReversedCard(card, result.mode) ? '逆位' : '正位') : `第 ${card.num} 张` }}</small>
        </div>
      </div>

      <div class="dv-lines">
        <div v-for="(card, index) in result.cards" :key="'line-' + card.key + index" class="dv-line">
          <div class="dv-lh">
            <b>第 {{ index + 1 }} 张</b>
            <i>{{ cardName(card) }}</i>
            <em>{{ card.en || '' }}{{ card.en ? ' · ' : '' }}{{ result.mode === 'tarot' ? (isReversedCard(card, result.mode) ? '逆位' : '正位') : `第 ${card.num} 张` }}</em>
          </div>
          <div v-for="line in cardLines(card, result.mode)" :key="line[0]" class="dv-p">
            <span class="dv-k">{{ line[0] }}</span>
            <span class="dv-v">{{ line[1] }}</span>
          </div>
        </div>
      </div>

      <div v-if="result.summary" class="dv-tail strong">
        <b>综合来看</b>
        <p>{{ result.summary }}</p>
      </div>

      <div class="dv-acts">
        <button v-if="result.by !== 'ta'" type="button" class="dv-act" @click="sendResult(result)">发给 {{ contactNameOf(result.targetId || targetId) }}</button>
        <button type="button" class="dv-act" @click="copyResult(result)">复制文字</button>
        <button type="button" class="dv-act dv-del" @click="deleteHistory(result.id)">删除这条</button>
      </div>
    </section>

    <section class="dv-log">
      <div v-if="history.length" class="dv-log-head">
        <b>历史占卜</b>
        <span>共 {{ history.length }} 次</span>
      </div>

      <template v-if="history.length">
        <template v-for="group in historyGroups" :key="group.key">
          <button
            type="button"
            class="dv-fold"
            :class="{ open: !historyGroupFolded(group.key) }"
            :aria-expanded="!historyGroupFolded(group.key)"
            @click="toggleHistoryGroup(group.key)"
          >
            <b>{{ group.label }}</b>
            <span>{{ group.items.length }} 次</span>
            <i></i>
          </button>
          <template v-if="!historyGroupFolded(group.key)">
            <article v-for="record in group.items" :key="record.id" class="dv-item">
              <button type="button" class="dv-row" @click="viewHistory(record)">
                <span class="dv-l1">
                  <span class="dv-when">{{ historyStamp(record.createdAt) }}</span>
                  <span v-if="record.by === 'ta'" class="dv-by">TA 抽</span>
                  <span class="dv-sp">{{ record.mode === 'tarot' ? '塔罗' : '雷诺曼' }} · {{ recordSpread(record).name }} · {{ record.cards.length }}张</span>
                  <span v-if="recordTone(record)" class="dv-tone">{{ recordTone(record) }}</span>
                </span>
                <span class="dv-q" :class="{ none: !record.question }">{{ record.question || '（没写要问的事）' }}</span>
                <span v-if="record.cards.length" class="dv-thumbs">
                  <img
                    v-for="(card, index) in recordThumbs(record)"
                    :key="card.key + index"
                    :src="faceOf(card, record.mode)"
                    :class="{ rev: isReversedCard(card, record.mode) }"
                    alt=""
                  />
                  <i v-if="record.cards.length > 5" class="dv-thumbs-more">+{{ record.cards.length - 5 }}</i>
                </span>
                <span class="dv-names">{{ record.cards.map((card) => cardName(card) + (isReversedCard(card, record.mode) ? '逆' : '')).join(' · ') }}</span>
              </button>
            </article>
          </template>
        </template>
      </template>
      <div v-else class="dv-empty">还没占过。写一句想问的，再点开始抽牌。</div>
    </section>

    <teleport to="body">
      <div v-if="galleryOpen" class="tarot-dex-layer" :class="{ 'is-phone': store.view === 'phone' }" @click.self="closeGallery">
        <section class="tarot-dex" :data-dx-mode="galleryCurrent ? 'detail' : 'grid'">
          <div class="dx-head">
            <div class="dx-brand">
              <span class="dx-en">CARD INDEX · 全部牌面与释义</span>
              <h2>牌面图鉴</h2>
              <div class="dx-sub"><span class="dx-nums">{{ galleryQuery || galleryGroup !== 'all' ? '对上 ' : '共 ' }}{{ galleryFiltered.length }} 张</span></div>
            </div>
            <button type="button" class="dx-close" aria-label="关闭牌面图鉴" @click="closeGallery">×</button>
          </div>

          <template v-if="!galleryCurrent">
            <div class="dx-tools">
              <div class="dx-decks">
                <button
                  v-for="deck in deckOptions"
                  :key="deck.id"
                  type="button"
                  class="dx-deck"
                  :class="{ on: galleryDeckId === deck.id }"
                  @click="setGalleryDeck(deck.id)"
                >
                  <b>{{ deck.name }}</b>
                  <small>{{ galleryCounts[deck.id] || 0 }}</small>
                </button>
              </div>
              <div class="dx-groups">
                <button
                  v-for="group in galleryGroups"
                  :key="group.id"
                  type="button"
                  class="dx-group"
                  :class="{ on: galleryGroup === group.id }"
                  @click="galleryGroup = group.id"
                >{{ group.name }}<i>{{ galleryGroupCount(group.id) }}</i></button>
              </div>
              <input v-model="galleryQuery" class="dx-search" type="search" placeholder="搜牌名或关键词…" maxlength="24" autocomplete="off" />
            </div>

            <div v-if="galleryFiltered.length" class="dx-grid">
              <button v-for="card in galleryFiltered" :key="card.key" type="button" class="dx-item" @click="openGalleryCard(card)">
                <span class="dx-art">
                  <img v-if="faceOf(card, galleryDeckId)" :src="faceOf(card, galleryDeckId)" :alt="card.cn" loading="lazy" />
                  <i v-else class="dx-art-fb">牌面图没带上</i>
                </span>
                <b>{{ card.cn }}</b>
                <small>{{ card.en || `第 ${card.num} 张` }}</small>
              </button>
            </div>
            <div v-else class="dx-empty">没有对上这一句的牌，换个词试试。</div>
          </template>

          <template v-else>
            <div class="dx-detail">
              <div class="dx-hero">
                <div class="dx-hero-art" :class="{ noart: !faceOf(galleryCurrent, galleryDeckId) }">
                  <img v-if="faceOf(galleryCurrent, galleryDeckId)" :src="faceOf(galleryCurrent, galleryDeckId)" :alt="galleryCurrent.cn" />
                  <i v-else class="dx-art-fb">牌面图没带上</i>
                </div>
                <h3>{{ galleryCurrent.cn }}</h3>
                <span class="dx-hero-en">{{ galleryCurrent.en || '' }}</span>
                <div class="dx-tags">
                  <i class="dx-tag">{{ galleryDeckLabel(galleryCurrent) }}</i>
                  <i v-if="galleryDeckId === 'lenormand'" class="dx-tag">第 {{ galleryCurrent.num }} 张</i>
                  <i class="dx-tag">{{ galleryGroupLabelOf(galleryCurrent) }}</i>
                </div>
              </div>

              <div class="dx-sheet">
                <div v-for="section in galleryCurrentSections" :key="section.label" class="dx-sec">
                  <b>{{ section.label }}</b>
                  <p>{{ section.value }}</p>
                </div>
              </div>

              <div class="dx-face-actions">
                <label class="dx-upload">更换卡面<input type="file" accept="image/*" @change="uploadFace($event, galleryCurrent, galleryDeckId)" /></label>
                <button v-if="customFaceOf(galleryCurrent, galleryDeckId)" type="button" class="dx-ghost" @click="clearFace(galleryCurrent, galleryDeckId)">恢复言序卡面</button>
              </div>

              <div class="dx-nav">
                <button type="button" class="dx-step" :disabled="!galleryPrev" @click="stepGallery(-1)">
                  <i>←</i><span>{{ galleryPrev ? galleryPrev.cn : '到头了' }}</span>
                </button>
                <button type="button" class="dx-step next" :disabled="!galleryNext" @click="stepGallery(1)">
                  <span>{{ galleryNext ? galleryNext.cn : '到底了' }}</span><i>→</i>
                </button>
              </div>
              <button type="button" class="dx-back" @click="galleryBack">返回图鉴</button>
            </div>
          </template>
        </section>
      </div>
    </teleport>
  </section>
</template>
<style scoped>
.divine{max-width:760px;margin:0 auto;display:flex;flex-direction:column;padding-bottom:18px;color:var(--theme-text)}
.dv-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:2px 2px 0}
.dv-brand{min-width:0}
.dv-brand h2{margin:0;color:var(--theme-text-strong);font-size:27px;line-height:1.05;font-weight:800;letter-spacing:.04em}
.dv-en{display:block;margin:0 0 7px;color:var(--theme-muted);font-size:10px;line-height:1.4;letter-spacing:.2em;font-weight:600;text-transform:uppercase}
.dv-sub{display:flex;align-items:baseline;gap:10px;margin-top:8px;min-width:0}
.dv-nums{color:var(--theme-muted);font-size:11px;letter-spacing:.04em;white-space:nowrap;font-variant-numeric:tabular-nums}
.dv-dex{flex:none;display:flex;flex-direction:column;align-items:center;gap:1px;min-height:46px;padding:7px 13px;border:1px solid var(--theme-border-soft);border-radius:14px;background:var(--theme-surface);box-shadow:0 4px 14px rgba(var(--theme-overlay-rgb),.04);color:var(--theme-text-strong);font:inherit;cursor:pointer}
.dv-dex b{color:var(--theme-text-strong);font-size:12px;font-weight:700;letter-spacing:.08em}
.dv-dex small{color:var(--theme-muted);font-size:10px;letter-spacing:.03em}
.dv-dex:active{opacity:.72}
.dv-ask{display:flex;flex-direction:column;gap:11px;margin:14px 0 4px;padding:13px;border:1px solid var(--theme-border-soft);border-radius:18px;background:var(--theme-surface);box-shadow:0 5px 18px rgba(var(--theme-overlay-rgb),.035)}
.dv-input{width:100%;box-sizing:border-box;min-height:74px;padding:11px 12px;border:1px solid transparent;border-radius:13px;outline:none;background:var(--theme-soft);color:var(--theme-text-strong);font:inherit;font-size:14px;line-height:1.6;resize:vertical;max-height:34vh}
.dv-input::placeholder{color:var(--theme-muted)}
.dv-input:focus{border-color:var(--theme-primary);background:var(--theme-surface)}
.dv-decks,.dv-drawer{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dv-deck{min-width:0;min-height:48px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:8px 6px;border:1px solid var(--theme-border-soft);border-radius:13px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;cursor:pointer;transition:background .15s,border-color .15s,box-shadow .15s}
.dv-deck b{color:var(--theme-muted);font-size:13px;font-weight:700;letter-spacing:.12em}
.dv-deck small{color:var(--theme-muted);font-size:10px;letter-spacing:.02em}
.dv-deck.on{border-color:var(--theme-border);background:var(--theme-surface);box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.05),0 4px 10px rgba(var(--theme-overlay-rgb),.05)}
.dv-deck.on b{color:var(--theme-text-strong)}
.dv-deck.on small{color:var(--theme-text)}
.dv-tanote{display:none;margin:0;color:var(--theme-muted);font-size:11px;line-height:1.65}
.dv-ask[data-dv-drawmode="ta"] .dv-tanote{display:block}
.dv-ask[data-dv-drawmode="ta"] .dv-decks,
.dv-ask[data-dv-drawmode="ta"] .dv-spreads,
.dv-ask[data-dv-drawmode="ta"] .dv-mode-use,
.dv-ask[data-dv-drawmode="ta"] .dv-autosend{display:none}
.dv-spreads{display:flex;gap:7px;overflow-x:auto;padding:1px 1px 3px;scrollbar-width:none}
.dv-spreads::-webkit-scrollbar{display:none}
.dv-chip,.dv-dchip{flex:none;min-height:42px;display:inline-flex;align-items:center;justify-content:center;padding:0 14px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:12px;letter-spacing:.06em;cursor:pointer;transition:background .15s,border-color .15s,box-shadow .15s}
.dv-dchip{min-height:44px;width:100%}
.dv-chip.on,.dv-dchip.on{border-color:var(--theme-border);background:var(--theme-surface);color:var(--theme-text-strong);font-weight:700;box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.05),0 3px 8px rgba(var(--theme-overlay-rgb),.05)}
.dv-dchip:disabled{opacity:.4;cursor:not-allowed}
.dv-mode-use{color:var(--theme-muted);font-size:10.5px;line-height:1.55;letter-spacing:.02em}
.dv-autosend{display:flex;align-items:center;justify-content:space-between;gap:10px;color:var(--theme-text);font-size:12px;line-height:1.5;cursor:pointer}
.dv-autosend small{display:block;margin-top:1px;color:var(--theme-muted);font-size:10px;line-height:1.5}
.dv-autosend input{flex:none;width:18px;height:18px;margin:0;accent-color:var(--theme-primary)}
.dv-sendto{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;box-sizing:border-box;padding:0 12px;border:1px solid var(--theme-border-soft);border-radius:13px;background:var(--theme-surface);color:var(--theme-text)}
.dv-sendto-k{flex:none;color:var(--theme-muted);font-size:11px;letter-spacing:.05em}
.dv-sendto select{flex:1;min-width:0;border:0;outline:none;background:transparent;color:var(--theme-text-strong);font:inherit;font-size:12px;text-align:right;cursor:pointer}
.dv-go{width:100%;min-height:46px;border:1px solid var(--theme-primary);border-radius:999px;background:var(--theme-primary);color:var(--theme-inverse);box-shadow:0 5px 14px rgba(var(--theme-primary-rgb),.16);font:inherit;font-size:14px;font-weight:800;letter-spacing:.18em;cursor:pointer;transition:transform .12s,opacity .12s}
.dv-go:active{transform:scale(.985);opacity:.82}
.dv-go:disabled{opacity:.42;cursor:not-allowed}
.dv-pick,.dv-result{display:flex;flex-direction:column;margin-top:12px;padding:14px;border:1px solid var(--theme-border-soft);border-radius:18px;background:var(--theme-surface);box-shadow:0 5px 18px rgba(var(--theme-overlay-rgb),.035)}
.dv-pick-head,.dv-result-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dv-pick-hint,.dv-result-head>span{flex:1;min-width:0;color:var(--theme-muted);font-size:10.5px;line-height:1.5;letter-spacing:.02em}
.dv-result-head>span{text-align:right}
.dv-pick-cancel,.dv-result-back{flex:none;min-height:36px;padding:4px 8px;border:0;background:transparent;color:var(--theme-muted);font:inherit;font-size:11px;letter-spacing:.04em;cursor:pointer}
.dv-result-back{color:var(--theme-primary);font-weight:700}
.dv-finish-mini{flex:none;min-height:34px;padding:0 11px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-text-strong);font:inherit;font-size:10.5px;font-weight:700;cursor:pointer}
.dv-finish-mini:disabled{opacity:.4}
.dv-shuffle-stage{min-height:300px}
.dv-shuffle{flex:1;min-height:240px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px}
.dv-stack{position:relative;width:56px;height:86px;flex:none}
.dv-stack i{position:absolute;left:50%;top:50%;width:50px;height:78px;margin:-39px 0 0 -25px;border:1px solid var(--theme-border-soft);border-radius:8px;background:linear-gradient(175deg,#f8f8f9 0%,#ebebee 100%);box-shadow:0 3px 9px rgba(var(--theme-overlay-rgb),.08)}
.dv-stack i:nth-child(1){transform:translate(-4px,-7px) rotate(-2deg)}
.dv-stack i:nth-child(2){transform:translate(4px,-5px) rotate(2deg)}
.dv-stack i:nth-child(3){transform:translate(-2px,-3px) rotate(-1deg)}
.dv-stack i:nth-child(4){transform:translate(2px,-1px) rotate(1deg)}
.dv-stack i:nth-child(n+5){transform:translate(0,0) rotate(0)}
.dv-stack.is-shuffling i:nth-child(odd){animation:dvShuffleA 1.05s ease-in-out infinite}
.dv-stack.is-shuffling i:nth-child(even){animation:dvShuffleB 1.05s ease-in-out infinite}
@keyframes dvShuffleA{0%,100%{transform:translate(-8px,-6px) rotate(-5deg)}50%{transform:translate(10px,3px) rotate(6deg)}}
@keyframes dvShuffleB{0%,100%{transform:translate(9px,4px) rotate(5deg)}50%{transform:translate(-9px,-5px) rotate(-5deg)}}
.dv-shuffle-hint{margin:0;color:var(--theme-muted);font-size:11px;line-height:1.5;text-align:center}
.dv-drawn{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-start;min-height:104px;max-height:220px;overflow-y:auto;padding:10px 0 4px}
.dv-drawn.empty{min-height:0;padding:0}
.dv-drawn-card{flex:none;width:62px;display:flex;flex-direction:column;align-items:center;gap:3px}
.dv-drawn-card img{width:62px;height:96px;object-fit:cover;display:block;border:1px solid var(--theme-border-soft);border-radius:7px;background:var(--theme-soft);box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.06)}
.dv-drawn-card.rev img{transform:rotate(180deg)}
.dv-drawn-card b{color:var(--theme-text-strong);font-size:10.5px;line-height:1.25;letter-spacing:.02em;text-align:center}
.dv-drawn-card small{color:var(--theme-text);font-size:10px}
.dv-tile-fb{display:grid;place-items:center;width:62px;height:96px;border:1px dashed var(--theme-border-soft);border-radius:7px;color:var(--theme-muted);font-size:10px;text-align:center}
.dv-table{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px 6px;align-content:start;justify-items:center;padding:8px 0 18px;touch-action:pan-y;user-select:none}
.dv-back{flex:none;width:clamp(44px,12vw,56px);height:clamp(66px,18.6vw,86px);padding:0;border:1px solid var(--theme-border-soft);border-radius:8px;background:linear-gradient(175deg,#f8f8f9 0%,#ebebee 100%);box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.05),0 4px 10px rgba(var(--theme-overlay-rgb),.06);position:relative;cursor:pointer;transform:rotate(var(--rot,0deg))}
.dv-table .dv-back:nth-child(5n+1){--rot:-2.4deg}
.dv-table .dv-back:nth-child(5n+2){--rot:1.8deg}
.dv-table .dv-back:nth-child(5n+3){--rot:-1.1deg}
.dv-table .dv-back:nth-child(5n+4){--rot:2.2deg}
.dv-table .dv-back:nth-child(5n){--rot:-1.6deg}
.dv-back:active{transform:rotate(var(--rot,0deg)) scale(.92)}
.dv-back.dead{opacity:.18;pointer-events:none}
.dv-back.gone{background:rgba(var(--theme-overlay-rgb),.025);border:1px dashed var(--theme-border-soft);box-shadow:none;opacity:.8}
.dv-back-em{pointer-events:none;position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;border:1px solid rgba(var(--theme-overlay-rgb),.28);transform:rotate(45deg);display:block}
.dv-finish{width:100%;min-height:44px;margin-top:8px;border:1px solid var(--theme-primary);border-radius:999px;background:var(--theme-primary);color:var(--theme-inverse);font:inherit;font-size:12px;letter-spacing:.12em;font-weight:700;cursor:pointer}
.dv-finish:disabled{opacity:.4}
.dv-ctx{margin:12px 0;padding:9px 11px;border:1px solid var(--theme-border-soft);border-radius:13px;background:var(--theme-soft)}
.dv-ctx b{display:block;margin-bottom:5px;color:var(--theme-muted);font-size:10px;font-weight:600;letter-spacing:.06em}
.dv-ctx p{margin:0;color:var(--theme-text-strong);font-size:12px;line-height:1.55;word-break:break-word}
.dv-ctx p.dv-ctx-mark{margin:5px 0;color:var(--theme-muted);font-size:10.5px;text-align:center;letter-spacing:.04em}
.dv-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 8px;margin:0 0 14px}
.dv-cards.n1{grid-template-columns:1fr;justify-items:center}
.dv-cards.n1 .dv-tile{width:min(58%,210px)}
.dv-cards.n2{grid-template-columns:repeat(2,minmax(0,220px));justify-content:center}
.dv-tile{min-width:0;display:flex;flex-direction:column;align-items:center;gap:4px}
.dv-tile img{width:100%;aspect-ratio:320 / 496;display:block;object-fit:cover;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft);box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.05),0 6px 14px rgba(var(--theme-overlay-rgb),.06)}
.dv-tile.rev img{transform:rotate(180deg)}
.dv-tile .dv-tile-fb{width:100%;aspect-ratio:320 / 496;height:auto}
.dv-tile b{max-width:100%;overflow:hidden;color:var(--theme-text-strong);font-size:11.5px;line-height:1.35;font-weight:700;text-align:center;text-overflow:ellipsis;white-space:nowrap}
.dv-tile-no{display:inline-flex;align-items:center;justify-content:center;min-width:15px;height:15px;margin-right:4px;border-radius:50%;background:var(--theme-soft);color:var(--theme-muted);font-size:9px;font-style:normal;vertical-align:1px}
.dv-tile small{color:var(--theme-muted);font-size:10px}
.dv-lines{display:flex;flex-direction:column;gap:14px}
.dv-line{display:flex;flex-direction:column;gap:6px;padding-top:12px;border-top:1px solid var(--theme-border-soft)}
.dv-line:first-child{padding-top:0;border-top:0}
.dv-lh{display:flex;align-items:baseline;flex-wrap:wrap;gap:7px}
.dv-lh b{padding:2px 7px;border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font-size:9px;font-weight:700;letter-spacing:.04em}
.dv-lh i{color:var(--theme-text-strong);font-size:12.5px;font-style:normal;font-weight:700}
.dv-lh em{margin-left:auto;color:var(--theme-muted);font-size:10px;font-style:normal;font-variant-numeric:tabular-nums}
.dv-p{display:flex;align-items:flex-start;gap:9px;padding:1px 0}
.dv-k{flex:none;width:58px;padding-top:2px;color:var(--theme-muted);font-size:10px;letter-spacing:.04em}
.dv-v{flex:1;min-width:0;color:var(--theme-text);font-size:12px;line-height:1.65}
.dv-tail{margin-top:14px}
.dv-tail>b{display:block;margin-bottom:5px;color:var(--theme-muted);font-size:10px;font-weight:700;letter-spacing:.08em}
.dv-tail p{margin:0;color:var(--theme-text);font-size:12px;line-height:1.7}
.dv-tail.strong{padding:10px 12px;border:1px solid var(--theme-border-soft);border-radius:13px;background:var(--theme-soft)}
.dv-tail.strong>b{color:var(--theme-text-strong)}
.dv-acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid var(--theme-border-soft)}
.dv-act{min-height:38px;padding:0 14px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-surface);color:var(--theme-text-strong);font:inherit;font-size:11.5px;cursor:pointer}
.dv-act:active{opacity:.65}
.dv-act.dv-del{margin-left:auto;border-color:transparent;background:transparent;color:var(--theme-muted);padding:0 4px}
.dv-log{padding:18px 2px 0}
.dv-log-head{display:flex;align-items:baseline;gap:8px;margin:2px 2px 10px}
.dv-log-head b{color:var(--theme-muted);font-size:11px;font-weight:700;letter-spacing:.16em}
.dv-log-head span{margin-left:auto;color:var(--theme-muted);font-size:10px;font-variant-numeric:tabular-nums}
.dv-fold{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:10px 2px;border:0;background:transparent;color:var(--theme-muted);font:inherit;text-align:left;cursor:pointer}
.dv-fold b{color:var(--theme-muted);font-size:11px;font-weight:700;letter-spacing:.16em}
.dv-fold span{margin-left:auto;color:var(--theme-muted);font-size:10px;font-variant-numeric:tabular-nums}
.dv-fold i{flex:none;width:7px;height:7px;border-right:1.5px solid var(--theme-muted);border-bottom:1.5px solid var(--theme-muted);transform:rotate(-45deg);opacity:.55;transition:transform .18s ease}
.dv-fold.open i{transform:rotate(45deg)}
.dv-empty{margin-top:4px;padding:30px 16px;border:1px dashed var(--theme-border-soft);border-radius:16px;color:var(--theme-muted);font-size:12px;line-height:1.6;text-align:center}
.dv-item{border:1px solid var(--theme-border-soft);border-radius:16px;background:var(--theme-surface);box-shadow:0 4px 14px rgba(var(--theme-overlay-rgb),.035);margin-bottom:10px}
.dv-row{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:6px;width:100%;padding:13px 15px 12px;border:0;background:transparent;color:var(--theme-text);text-align:left;font:inherit;cursor:pointer}
.dv-row::after{content:'';position:absolute;right:16px;top:18px;width:7px;height:7px;border-right:1.5px solid var(--theme-muted);border-bottom:1.5px solid var(--theme-muted);transform:rotate(-45deg);opacity:.55}
.dv-l1{display:flex;flex-wrap:wrap;align-items:center;gap:8px;row-gap:4px;width:100%;padding-right:22px}
.dv-when{flex:none;color:var(--theme-muted);font-size:10.5px;letter-spacing:.03em;font-variant-numeric:tabular-nums}
.dv-sp{flex:none;padding:3px 9px;border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font-size:10.5px;font-weight:600;letter-spacing:.04em;white-space:nowrap}
.dv-by{flex:none;padding:3px 9px;border-radius:999px;background:var(--theme-pale);color:var(--theme-primary);font-size:10.5px;font-weight:700;white-space:nowrap}
.dv-tone{flex:none;padding:3px 9px;border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font-size:10.5px;white-space:nowrap}
.dv-q{width:100%;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;color:var(--theme-text-strong);font-size:13.5px;line-height:1.5;letter-spacing:.01em}
.dv-q.none{color:var(--theme-muted)}
.dv-thumbs{display:flex;align-items:center;gap:5px;width:100%;overflow:hidden;padding-top:2px}
.dv-thumbs img{flex:none;width:32px;height:50px;object-fit:cover;display:block;border:1px solid var(--theme-border-soft);border-radius:6px;background:var(--theme-soft)}
.dv-thumbs img.rev{transform:rotate(180deg)}
.dv-thumbs-more{flex:none;color:var(--theme-muted);font-size:10.5px;font-style:normal;font-variant-numeric:tabular-nums}
.dv-names{width:100%;overflow:hidden;color:var(--theme-muted);font-size:10.5px;letter-spacing:.04em;text-overflow:ellipsis;white-space:nowrap}

.tarot-dex-layer{position:fixed;inset:0;z-index:390;display:flex;justify-content:center;background:rgba(8,10,14,.36);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.tarot-dex-layer.is-phone .tarot-dex{width:min(430px,100vw);box-shadow:0 0 54px rgba(0,0,0,.2)}
.tarot-dex{width:min(760px,100%);height:100%;display:flex;flex-direction:column;overflow-y:auto;background:var(--theme-bg);color:var(--theme-text);padding-bottom:30px}
.dx-head{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 16px 0}
.dx-brand{min-width:0}
.dx-brand h2{margin:0;color:var(--theme-text-strong);font-size:26px;line-height:1.08;font-weight:800;letter-spacing:.04em}
.dx-en{display:block;margin:0 0 7px;color:var(--theme-muted);font-size:9px;letter-spacing:.2em;font-weight:600;text-transform:uppercase}
.dx-sub{display:flex;align-items:baseline;gap:10px;margin-top:7px}
.dx-nums{color:var(--theme-muted);font-size:10.5px;letter-spacing:.04em;font-variant-numeric:tabular-nums}
.dx-close{flex:none;width:36px;height:36px;display:grid;place-items:center;padding:0;border:0;border-radius:50%;background:var(--theme-soft);color:var(--theme-text-strong);font-size:22px;line-height:1;cursor:pointer}
.dx-tools{flex:none;display:flex;flex-direction:column;gap:9px;padding:14px 16px 0}
.dx-decks{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dx-deck{min-width:0;min-height:44px;display:flex;align-items:baseline;justify-content:center;gap:7px;padding:8px 6px;border:1px solid var(--theme-border-soft);border-radius:13px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;cursor:pointer}
.dx-deck b{color:var(--theme-muted);font-size:13px;font-weight:700;letter-spacing:.1em}
.dx-deck small{color:var(--theme-muted);font-size:10.5px;font-variant-numeric:tabular-nums}
.dx-deck.on{border-color:var(--theme-border);background:var(--theme-surface);box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.05),0 4px 10px rgba(var(--theme-overlay-rgb),.05)}
.dx-deck.on b{color:var(--theme-text-strong)}
.dx-groups{display:flex;gap:7px;overflow-x:auto;padding:1px 1px 2px;scrollbar-width:none}
.dx-groups::-webkit-scrollbar{display:none}
.dx-group{flex:none;min-height:42px;display:inline-flex;align-items:center;padding:0 13px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:11.5px;letter-spacing:.04em;cursor:pointer}
.dx-group.on{border-color:var(--theme-border);background:var(--theme-surface);color:var(--theme-text-strong);font-weight:700;box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.05)}
.dx-group i{margin-left:5px;color:var(--theme-muted);font-size:10px;font-style:normal;font-variant-numeric:tabular-nums}
.dx-search{width:100%;height:44px;box-sizing:border-box;padding:0 14px;border:1px solid var(--theme-border-soft);border-radius:13px;outline:none;background:var(--theme-surface);color:var(--theme-text-strong);font:inherit;font-size:13px}
.dx-search::placeholder{color:var(--theme-muted)}
.dx-search:focus{border-color:var(--theme-primary)}
.dx-grid{flex:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 10px;padding:16px 16px 0}
.dx-item{min-width:0;display:flex;flex-direction:column;align-items:center;gap:5px;padding:0;border:0;background:transparent;font:inherit;text-align:center;cursor:pointer}
.dx-art{display:block;width:100%;aspect-ratio:320 / 496;overflow:hidden;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft);box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.06),0 5px 12px rgba(var(--theme-overlay-rgb),.05);position:relative}
.dx-art img{width:100%;height:100%;display:block;object-fit:cover}
.dx-art-fb{display:grid;place-items:center;width:100%;height:100%;color:var(--theme-muted);font-size:10px;font-style:normal;line-height:1.4;text-align:center;padding:5px;box-sizing:border-box}
.dx-item:active .dx-art{transform:scale(.97)}
.dx-item b{max-width:100%;overflow:hidden;color:var(--theme-text-strong);font-size:11.5px;line-height:1.25;font-weight:700;letter-spacing:.04em;text-overflow:ellipsis;white-space:nowrap}
.dx-item small{max-width:100%;overflow:hidden;color:var(--theme-muted);font-size:10px;line-height:1.2;text-overflow:ellipsis;white-space:nowrap}
.dx-empty{margin:28px 16px 0;padding:30px 16px;border:1px dashed var(--theme-border-soft);border-radius:16px;color:var(--theme-muted);font-size:12px;line-height:1.6;text-align:center}
.dx-detail{display:flex;flex-direction:column;padding:4px 16px 0}
.dx-hero{display:flex;flex-direction:column;align-items:center;gap:9px;padding:12px 0 16px}
.dx-hero-art{width:min(62%,230px);aspect-ratio:320 / 496;overflow:hidden;border:1px solid var(--theme-border-soft);border-radius:14px;background:var(--theme-soft);box-shadow:0 2px 4px rgba(var(--theme-overlay-rgb),.06),0 10px 24px rgba(var(--theme-overlay-rgb),.08);position:relative;display:grid;place-items:center}
.dx-hero-art img{width:100%;height:100%;display:block;object-fit:cover}
.dx-hero h3{margin:0;color:var(--theme-text-strong);font-size:23px;line-height:1.15;font-weight:800;letter-spacing:.06em;text-align:center}
.dx-hero-en{color:var(--theme-muted);font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;text-align:center}
.dx-tags{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
.dx-tag{padding:3px 10px;border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font-size:10px;font-style:normal;letter-spacing:.04em;white-space:nowrap}
.dx-sheet{display:flex;flex-direction:column;padding:2px 14px;border:1px solid var(--theme-border-soft);border-radius:17px;background:var(--theme-surface);box-shadow:0 5px 16px rgba(var(--theme-overlay-rgb),.035)}
.dx-sec{padding:10px 0;border-bottom:1px solid var(--theme-border-soft)}
.dx-sec:last-child{border-bottom:0}
.dx-sec b{display:block;margin-bottom:4px;color:var(--theme-muted);font-size:10px;font-weight:600;letter-spacing:.12em}
.dx-sec p{margin:0;color:var(--theme-text);font-size:12.5px;line-height:1.68}
.dx-face-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:12px}
.dx-upload,.dx-ghost{min-height:36px;padding:0 12px;display:inline-flex;align-items:center;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-primary);font:inherit;font-size:10.5px;font-weight:700;cursor:pointer}
.dx-upload input{display:none}
.dx-ghost{color:var(--theme-muted);font-weight:600}
.dx-nav{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}
.dx-step{min-height:46px;display:flex;align-items:center;gap:7px;min-width:0;padding:0 13px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-surface);color:var(--theme-text-strong);font:inherit;font-size:12px;letter-spacing:.04em;box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.04);cursor:pointer}
.dx-step span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dx-step.next{justify-content:flex-end}
.dx-step[disabled]{opacity:.35;pointer-events:none}
.dx-step i{flex:none;color:var(--theme-muted);font-size:12px;font-style:normal}
.dx-back{width:100%;min-height:46px;margin-top:8px;border:1px solid var(--theme-primary);border-radius:999px;background:var(--theme-primary);color:var(--theme-inverse);font:inherit;font-size:12.5px;letter-spacing:.18em;font-weight:700;cursor:pointer}
@media(max-width:560px){
  .dv-brand h2,.dx-brand h2{font-size:23px}
  .dv-cards{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 6px}
  .dv-cards.n2{grid-template-columns:repeat(2,minmax(0,1fr))}
  .dv-cards.n1 .dv-tile{width:min(64%,200px)}
  .dv-table{gap:10px 5px}
  .dx-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 8px}
  .dx-hero h3{font-size:21px;letter-spacing:.04em}
  .dv-pick,.dv-result{padding:12px}
}
@media(prefers-reduced-motion:reduce){
  .dv-stack.is-shuffling i{animation:none}
}
</style>
