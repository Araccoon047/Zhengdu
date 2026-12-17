<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { chatState, contactDisplayName } from '../chat'
import { musicState } from '../music-player'
import { CALL_BAD_OUTCOMES, callOutcomeLabel, normalizeCallOutcome } from '../call-log'

const DIVINATION_KEY = 'zhengdu_divination_history_v1'
const TAB_KEY = 'zhengdu_stats_tab_v1'
const TABS = [
  { id: 'overview', label: '概览' },
  { id: 'hours', label: '时段' },
  { id: 'cards', label: '字卡' },
  { id: 'calls', label: '通话' },
  { id: 'divination', label: '占卜' },
  { id: 'music', label: '听歌' },
  { id: 'timeline', label: '时光线' },
]
const MESSAGE_TYPES = [
  { key: 'text', label: '文字' },
  { key: 'image', label: '表情包 / 图片' },
  { key: 'card', label: '卡片 / 功能消息' },
  { key: 'call', label: '通话' },
  { key: 'recall', label: '撤回' },
]
const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六']

function readTab() {
  try {
    const saved = localStorage.getItem(TAB_KEY)
    return TABS.some((tab) => tab.id === saved) ? saved : 'overview'
  } catch {
    return 'overview'
  }
}

const activeTab = ref(readTab())
const activeScope = ref('all')
const cardSide = ref('partner')
const callKindFilter = ref('all')
const callOpenMap = ref({})
const callExprOpenMap = ref({})
const divinationHistory = ref([])
const selectedDate = ref('')
const datePickerOpen = ref(false)
const calendarMonth = ref(monthKeyOf(new Date()))

const contacts = computed(() => chatState.contacts || [])
const groups = computed(() => chatState.groups || [])
const conversations = computed(() => [
  ...contacts.value.map((item) => ({
    id: item.id,
    kind: 'contact',
    name: contactDisplayName(item),
    avatar: item.avatar || item.note?.slice(0, 1) || 'T',
    avatarImage: item.avatarImage || '',
    color: item.color || 'var(--theme-primary)',
    messages: item.messages || [],
  })),
  ...groups.value.map((item) => ({
    id: item.id,
    kind: 'group',
    name: item.name || '群聊',
    avatar: item.avatar || '群',
    avatarImage: item.avatarImage || '',
    color: item.color || 'var(--theme-primary)',
    messages: item.messages || [],
  })),
])
const scopeOptions = computed(() => [
  { id: 'all', label: '全部' },
  ...contacts.value.map((contact) => ({ id: contact.id, label: contactDisplayName(contact) })),
  ...groups.value.map((group) => ({ id: group.id, label: `群 · ${group.name || '群聊'}` })),
])
const scopedConversations = computed(() => {
  if (activeScope.value === 'all') return conversations.value
  return conversations.value.filter((conversation) => conversation.id === activeScope.value)
})
const scopedEntries = computed(() => scopedConversations.value.flatMap((conversation) =>
  (conversation.messages || []).map((message) => ({ message, conversation }))
))

function pad2(value) { return String(value).padStart(2, '0') }
function monthKeyOf(date) {
  const d = date instanceof Date ? date : new Date(date)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`
}
function localDayKey(ts) {
  const value = Number(ts)
  if (!Number.isFinite(value) || value <= 0) return ''
  const d = new Date(value)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
function messageTimestamp(message) {
  const value = Number(message?.createdAt)
  return Number.isFinite(value) && value > 0 ? value : 0
}
function recordTimestamp(record) {
  const direct = Number(record?.createdAt ?? record?.ts ?? record?.startAt ?? 0)
  if (Number.isFinite(direct) && direct > 0) return direct
  if (record?.date) {
    const text = String(record.date).replace(/\//g, '-')
    const parsed = new Date(`${text}T${String(record.time || '00:00:00')}`).getTime()
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}
function dayKeyOfRecord(record) {
  const ts = recordTimestamp(record)
  if (ts) return localDayKey(ts)
  const raw = String(record?.date || '').replace(/\//g, '-')
  const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  return match ? `${match[1]}-${pad2(match[2])}-${pad2(match[3])}` : ''
}
function dayKeyOfMessage(message) {
  const ts = messageTimestamp(message)
  if (ts) return localDayKey(ts)
  return dayKeyOfRecord(message)
}
function recordDayLabel(key) {
  const parts = String(key || '').split('-').map(Number)
  if (parts.length !== 3 || parts.some((value) => !Number.isFinite(value))) return key || ''
  return `${parts[0]}年${parts[1]}月${parts[2]}日`
}
function calendarMonthLabel(key) {
  const [year, month] = String(key || '').split('-').map(Number)
  if (!year || !month) return ''
  return `${year}年 ${month}月`
}
function formatDateTime(ts, time = '') {
  if (Number.isFinite(Number(ts)) && Number(ts) > 0) {
    const date = new Date(Number(ts))
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  }
  return String(time || '—')
}
function recordTime(ts, time = '') {
  if (Number.isFinite(Number(ts)) && Number(ts) > 0) {
    const date = new Date(Number(ts))
    return `${date.getMonth() + 1}/${date.getDate()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  }
  return String(time || '—')
}
function callTimeLabel(call) {
  if (Number.isFinite(Number(call?.createdAt)) && Number(call.createdAt) > 0) {
    const date = new Date(Number(call.createdAt))
    return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  }
  return String(call?.time || '—')
}
function formatTimelineDate(ts) {
  const date = new Date(Number(ts) || Date.now())
  return `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}`
}
function formatDurationMs(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000))
  const hour = Math.floor(total / 3600)
  const minute = Math.floor((total % 3600) / 60)
  const second = total % 60
  return hour ? `${hour}:${pad2(minute)}:${pad2(second)}` : `${minute}:${pad2(second)}`
}
function barHeight(count, max) {
  if (!count) return '0%'
  return `${Math.max(4, Math.round((count / Math.max(1, max)) * 100))}%`
}
function classifyMessage(message) {
  if (!message) return 'card'
  if (message.recalled) return 'recall'
  if (message.type === 'call') return 'call'
  if (['sticker', 'photo', 'image'].includes(message.type) || message.src) return 'image'
  if (!message.type || message.type === 'text') return 'text'
  return 'card'
}
function isPlainTextMessage(message) {
  return Boolean(message) && !message.recalled && (!message.type || message.type === 'text')
}
function messageHour(message) {
  const ts = messageTimestamp(message)
  if (ts) return new Date(ts).getHours()
  const match = String(message?.time || '').match(/^(\d{1,2}):/)
  return match ? Number(match[1]) : -1
}
function callKindText(kind) { return kind === 'video' ? '视频通话' : '语音通话' }
function legacyCallOutcome(text) {
  if (/拒绝/.test(text)) return 'reject'
  if (/取消/.test(text)) return 'cancel'
  if (/忙线/.test(text)) return 'busy'
  if (/未接/.test(text)) return 'miss'
  if (/异常结束/.test(text)) return 'drop'
  return 'answer'
}
function legacyCallDurationMs(text) {
  const match = String(text || '').match(/(\d+):(\d{2})/)
  return match ? (Number(match[1]) * 60 + Number(match[2])) * 1000 : 0
}
function normalizeMood(raw) {
  if (!raw || typeof raw !== 'object') return null
  const emoji = String(raw.emoji || '')
  const label = String(raw.label || '')
  const say = String(raw.say || '')
  const words = String(raw.words || [label, say].filter(Boolean).join(' · '))
  if (!emoji && !label && !words) return null
  return {
    key: String(raw.key || ''),
    emoji,
    label,
    say,
    words,
    status: String(raw.status || ''),
    ts: Number(raw.ts) || 0,
  }
}
function normalizeGreet(raw) {
  return (Array.isArray(raw) ? raw : [])
    .map((item) => ({
      name: String(item?.name || ''),
      text: String(item?.text || '').trim(),
      tts: String(item?.tts || ''),
    }))
    .filter((item) => item.text)
}
function normalizeCallMessages(raw) {
  return (Array.isArray(raw) ? raw : [])
    .map((item) => ({
      id: item?.id || '',
      from: item?.from === 'me' ? 'me' : item?.from === 'system' ? 'system' : 'other',
      text: item?.recalled ? '（撤回了一条消息）' : String(item?.text || ''),
      time: String(item?.time || ''),
      ts: Number(item?.ts || item?.createdAt) || 0,
    }))
    .filter((item) => item.text)
}
function groupCallExpressions(raw) {
  const runs = []
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item) continue
    const emoji = String(item.emoji || '')
    const words = String(item.words || '')
    if (!emoji && !words) continue
    const kind = item.kind === 'emo' ? 'emo' : 'expr'
    const last = runs[runs.length - 1]
    if (last && last.emoji === emoji && last.words === words && last.kind === kind) {
      last.n += 1
      continue
    }
    runs.push({ emoji, words, kind, n: 1, ts: Number(item.ts) || 0 })
  }
  return runs
}
function normalizeCallRecord(message, conversation, meta) {
  const text = String(message?.text || '').trim()
  const mode = meta?.mode === 'video' || text.startsWith('视频') ? 'video' : 'voice'
  const fallbackOutcome = legacyCallOutcome(text)
  const outcome = meta?.outcome ? normalizeCallOutcome(meta.outcome) : fallbackOutcome
  const durationMs = Number(meta?.durationMs) > 0 ? Number(meta.durationMs) : legacyCallDurationMs(text)
  const startAt = Number(meta?.startAt) || messageTimestamp(message)
  const endAt = Number(meta?.endAt) || messageTimestamp(message)
  const mood = normalizeMood(meta?.mood)
  const greet = normalizeGreet(meta?.greet)
  const msgs = normalizeCallMessages(meta?.msgs)
  let exprs = Array.isArray(meta?.exprs) ? meta.exprs : []
  if (!mood && exprs.length) {
    const first = exprs.find((item) => item && item.kind === 'emo') || exprs[0]
    if (first) exprs = [{ ...first, kind: 'emo', moodKey: first.moodKey || first.words || first.emoji }]
  }
  const exprRuns = groupCallExpressions(exprs)
  return {
    id: String(meta?.id || message?.id || `${conversation.id}-${startAt}-${text}`),
    conversation,
    contactName: conversation.name,
    kind: mode,
    outcome,
    bad: CALL_BAD_OUTCOMES.has(outcome),
    durationMs,
    durationSeconds: Math.round(durationMs / 1000),
    createdAt: startAt || endAt,
    endedAt: endAt,
    time: message?.time || '',
    incoming: Boolean(meta?.incoming),
    text,
    mood,
    greet,
    msgs,
    exprs,
    exprRuns,
  }
}
function divinationModeLabel(record) { return record?.mode === 'tarot' ? '塔罗牌' : '雷诺曼' }
function divinationCardText(card) {
  if (!card) return ''
  return `${card.name || '未知牌'}${card.rev ? '（逆）' : ''}`
}
function loadDivinationHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(DIVINATION_KEY) || '[]')
    divinationHistory.value = Array.isArray(saved) ? saved.filter((item) => item && typeof item === 'object') : []
  } catch {
    divinationHistory.value = []
  }
}
function onStorage(event) {
  if (event.key === DIVINATION_KEY) loadDivinationHistory()
}
function setTab(id) {
  if (!TABS.some((tab) => tab.id === id)) return
  activeTab.value = id
  try { localStorage.setItem(TAB_KEY, id) } catch {}
}
function setScope(id) { activeScope.value = id }

const visibleEntries = computed(() => {
  if (!selectedDate.value) return scopedEntries.value
  return scopedEntries.value.filter(({ message }) => dayKeyOfMessage(message) === selectedDate.value)
})
const totalMessages = computed(() => visibleEntries.value.length)
const allMessageDays = computed(() => {
  const days = new Set()
  for (const { message } of scopedEntries.value) {
    const key = dayKeyOfMessage(message)
    if (key) days.add(key)
  }
  return days
})
const messageDays = computed(() => {
  const days = new Set()
  for (const { message } of visibleEntries.value) {
    const key = dayKeyOfMessage(message)
    if (key) days.add(key)
  }
  return days
})
const streakDays = computed(() => {
  const numbers = [...messageDays.value]
    .map((key) => new Date(`${key}T00:00:00`).getTime())
    .filter((value) => Number.isFinite(value))
    .map((value) => Math.round(value / 86400000))
    .sort((a, b) => a - b)
  let best = 0
  let run = 0
  let previous = null
  for (const value of numbers) {
    run = previous !== null && value === previous + 1 ? run + 1 : 1
    if (run > best) best = run
    previous = value
  }
  return best
})
const firstMessageRecord = computed(() => {
  let best = null
  for (const entry of visibleEntries.value) {
    const ts = messageTimestamp(entry.message)
    if (ts && (!best || ts < best.ts)) best = { ...entry, ts }
  }
  return best
})
const lastMessageRecord = computed(() => {
  let best = null
  for (const entry of visibleEntries.value) {
    const ts = messageTimestamp(entry.message)
    if (ts && (!best || ts > best.ts)) best = { ...entry, ts }
  }
  return best
})
const messageStats = computed(() => {
  let mine = 0
  let partner = 0
  let system = 0
  const typeCounts = { text: 0, image: 0, card: 0, call: 0, recall: 0 }
  for (const { message } of visibleEntries.value) {
    if (message.from === 'system') system += 1
    else if (message.from === 'me') mine += 1
    else partner += 1
    typeCounts[classifyMessage(message)] += 1
  }
  const maxType = Math.max(1, ...Object.values(typeCounts))
  const typeBars = MESSAGE_TYPES.map((item) => ({
    ...item,
    count: typeCounts[item.key] || 0,
    width: Math.round((typeCounts[item.key] || 0) / maxType * 100),
    pct: totalMessages.value ? Math.round((typeCounts[item.key] || 0) / totalMessages.value * 100) : 0,
  }))
  return {
    total: totalMessages.value,
    mine,
    partner,
    system,
    days: messageDays.value.size,
    streak: streakDays.value,
    avg: messageDays.value.size ? (totalMessages.value / messageDays.value.size).toFixed(1) : '0',
    first: firstMessageRecord.value ? formatDateTime(firstMessageRecord.value.ts) : '—',
    last: lastMessageRecord.value ? formatDateTime(lastMessageRecord.value.ts) : '—',
    typeCounts,
    typeBars,
  }
})
const accompanyText = computed(() => {
  if (selectedDate.value) return `只看 ${recordDayLabel(selectedDate.value)} 的记录。`
  if (!totalMessages.value) return '还没有聊天记录，去和 TA 聊聊天吧。'
  const first = [...allMessageDays.value].sort()[0]
  const days = first ? Math.max(0, Math.floor((Date.now() - new Date(`${first}T00:00:00`).getTime()) / 86400000)) : 0
  return `从第一条消息（${messageStats.value.first}）收录的 ${days} 天前起，一直聊到了现在。`
})
const hourCounts = computed(() => {
  const counts = Array(24).fill(0)
  for (const { message } of visibleEntries.value) {
    const hour = messageHour(message)
    if (hour >= 0 && hour <= 23) counts[hour] += 1
  }
  return counts
})
const hourMax = computed(() => Math.max(1, ...hourCounts.value))
const peakHour = computed(() => {
  let index = 0
  hourCounts.value.forEach((count, hour) => { if (count > hourCounts.value[index]) index = hour })
  return hourCounts.value[index] ? index : -1
})
const weekDays = computed(() => {
  const today = new Date()
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const counts = new Map()
  for (const { message } of visibleEntries.value) {
    const key = dayKeyOfMessage(message)
    if (key) counts.set(key, (counts.get(key) || 0) + 1)
  }
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(base)
    date.setDate(base.getDate() - (6 - index))
    const key = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    return { key, label: `${date.getMonth() + 1}/${date.getDate()}`, count: counts.get(key) || 0 }
  })
})
const weekMax = computed(() => Math.max(1, ...weekDays.value.map((day) => day.count)))
const peakWeekDay = computed(() => {
  let best = weekDays.value[0] || { label: '—', count: 0 }
  for (const day of weekDays.value) if (day.count > best.count) best = day
  return best
})
const hourPeakText = computed(() => peakHour.value < 0
  ? '还没有足够的小时数据。'
  : `最热闹的是 ${peakHour.value} 点 · 说了 ${hourCounts.value[peakHour.value]} 句。`)
const weekPeakText = computed(() => peakWeekDay.value.count
  ? `这七天里 ${peakWeekDay.value.label} 说得最多 · ${peakWeekDay.value.count} 条。`
  : '这七天还没有消息。')
const messageFrequency = computed(() => {
  const counts = new Map()
  for (const { message } of visibleEntries.value) {
    if (!isPlainTextMessage(message)) continue
    const isMine = message.from === 'me'
    if (cardSide.value === 'me' ? !isMine : isMine) continue
    const text = String(message.text || '').trim()
    if (!text) continue
    counts.set(text, (counts.get(text) || 0) + 1)
  }
  const all = [...counts.entries()]
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'zh-CN'))
  return { items: all.slice(0, 50), totalKinds: all.length, max: all[0]?.count || 1 }
})
const allCallRecords = computed(() => {
  const records = []
  for (const conversation of scopedConversations.value) {
    const seen = new Set()
    for (const message of conversation.messages || []) {
      if (message.type !== 'call') continue
      const meta = message.call && typeof message.call === 'object' ? message.call : null
      const text = String(message.text || '').trim()
      if (!text && !meta) continue
      const dedupe = meta?.id
        ? `id:${meta.id}`
        : `legacy:${message.createdAt || ''}|${message.time || ''}|${text}`
      if (seen.has(dedupe)) continue
      seen.add(dedupe)
      records.push(normalizeCallRecord(message, conversation, meta))
    }
  }
  return records.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
})
const callKindRecords = computed(() => {
  if (callKindFilter.value === 'all') return allCallRecords.value
  return allCallRecords.value.filter((call) => call.kind === callKindFilter.value)
})
const visibleCalls = computed(() => {
  if (!selectedDate.value) return callKindRecords.value
  return callKindRecords.value.filter((call) => localDayKey(call.createdAt) === selectedDate.value)
})
const callFilterOptions = computed(() => {
  const source = selectedDate.value
    ? allCallRecords.value.filter((call) => localDayKey(call.createdAt) === selectedDate.value)
    : allCallRecords.value
  return [
    { id: 'all', label: '全部', count: source.length },
    { id: 'voice', label: '语音', count: source.filter((call) => call.kind === 'voice').length },
    { id: 'video', label: '视频', count: source.filter((call) => call.kind === 'video').length },
  ]
})
const callStats = computed(() => {
  const counts = { answer: 0, reject: 0, cancel: 0, busy: 0, miss: 0, drop: 0 }
  let durationMs = 0
  let video = 0
  let voice = 0
  for (const call of visibleCalls.value) {
    counts[call.outcome] = (counts[call.outcome] || 0) + 1
    durationMs += Number(call.durationMs) || 0
    if (call.kind === 'video') video += 1
    else voice += 1
  }
  return {
    total: visibleCalls.value.length,
    answered: counts.answer,
    unconnected: visibleCalls.value.length - counts.answer,
    durationText: formatDurationMs(durationMs),
    counts,
    video,
    voice,
  }
})
const firstVisibleCallId = computed(() => visibleCalls.value[0]?.id || '')
function isCallOpen(call) {
  const value = callOpenMap.value[call.id]
  return value === undefined ? call.id === firstVisibleCallId.value : Boolean(value)
}
function toggleCall(call) {
  const next = !isCallOpen(call)
  callOpenMap.value = { ...callOpenMap.value, [call.id]: next }
}
function isCallExprOpen(call) { return Boolean(callExprOpenMap.value[call.id]) }
function toggleCallExpressions(call) {
  callExprOpenMap.value = { ...callExprOpenMap.value, [call.id]: !isCallExprOpen(call) }
}
function callOutcomeText(outcome) { return callOutcomeLabel(outcome) }
function exprTime(ts) {
  if (!ts) return ''
  const d = new Date(Number(ts))
  return Number.isFinite(d.getTime()) ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}` : ''
}

const scopedDivinations = computed(() => {
  const list = [...divinationHistory.value].sort((a, b) => Number(b.createdAt || b.id || 0) - Number(a.createdAt || a.id || 0))
  if (activeScope.value === 'all') return list
  return list.filter((record) => record.targetId === activeScope.value)
})
const visibleDivinations = computed(() => {
  if (!selectedDate.value) return scopedDivinations.value
  return scopedDivinations.value.filter((record) => dayKeyOfRecord(record) === selectedDate.value)
})
const divinationStats = computed(() => ({
  total: visibleDivinations.value.length,
  tarot: visibleDivinations.value.filter((record) => record.mode === 'tarot').length,
  lenormand: visibleDivinations.value.filter((record) => record.mode !== 'tarot').length,
  byTa: visibleDivinations.value.filter((record) => record.by === 'ta').length,
}))

const allMusicRecords = computed(() => {
  const listened = (musicState.myHistory || []).map((item) => ({
    ...item,
    id: item.id || `listen-${item.ts || ''}-${item.trackId || ''}`,
    kind: item.kind || '最近听过',
    trackName: item.trackName || item.name || '未知歌曲',
    artist: item.artist || '',
    ts: Number(item.ts) || 0,
  }))
  const together = (musicState.history || []).map((item) => ({
    ...item,
    id: item.id || `together-${item.ts || ''}-${item.trackId || ''}`,
    kind: item.triggerType || '一起听',
    trackName: item.trackName || item.name || '未知歌曲',
    artist: item.artist || '',
    ts: Number(item.ts) || 0,
  }))
  return [...listened, ...together].filter((item) => item.ts).sort((a, b) => b.ts - a.ts)
})
const visibleMusicRecords = computed(() => {
  if (!selectedDate.value) return allMusicRecords.value
  return allMusicRecords.value.filter((item) => localDayKey(item.ts) === selectedDate.value)
})
const musicStats = computed(() => ({
  favorites: musicState.favorites?.length || 0,
  listenedCount: new Set(visibleMusicRecords.value.map((item) => item.trackId).filter(Boolean)).size,
  togetherCount: visibleMusicRecords.value.filter((item) => item.kind !== '最近听过').length,
  recent: visibleMusicRecords.value.slice(0, 50),
}))

const availableDaySet = computed(() => {
  let source = []
  if (activeTab.value === 'calls') source = callKindRecords.value.map((call) => ({ createdAt: call.createdAt }))
  else if (activeTab.value === 'divination') source = scopedDivinations.value
  else if (activeTab.value === 'music') source = allMusicRecords.value
  else source = scopedEntries.value.map(({ message }) => message)
  const days = new Set()
  for (const item of source) {
    const key = activeTab.value === 'calls'
      ? localDayKey(item.createdAt)
      : activeTab.value === 'music'
        ? localDayKey(item.ts)
        : dayKeyOfRecord(item)
    if (key) days.add(key)
  }
  return days
})
const calendarDays = computed(() => {
  const [year, month] = calendarMonth.value.split('-').map(Number)
  if (!year || !month) return []
  const firstWeekday = new Date(year, month - 1, 1).getDay()
  const total = new Date(year, month, 0).getDate()
  const cells = []
  for (let i = 0; i < firstWeekday; i += 1) cells.push({ blank: true, key: `lead-${i}` })
  for (let day = 1; day <= total; day += 1) {
    const key = `${year}-${pad2(month)}-${pad2(day)}`
    cells.push({
      blank: false,
      key,
      day,
      hasRecords: availableDaySet.value.has(key),
      selected: selectedDate.value === key,
    })
  }
  while (cells.length % 7) cells.push({ blank: true, key: `tail-${cells.length}` })
  return cells
})
const activeTabRecordSummary = computed(() => {
  const prefix = selectedDate.value ? `${recordDayLabel(selectedDate.value)} · ` : ''
  if (activeTab.value === 'calls') return `${prefix}${visibleCalls.value.length} 通通话`
  if (activeTab.value === 'divination') return `${prefix}${visibleDivinations.value.length} 次占卜`
  if (activeTab.value === 'music') return `${prefix}${visibleMusicRecords.value.length} 条听歌记录`
  return `${prefix}${visibleEntries.value.length} 条消息`
})
function openDatePicker() {
  if (selectedDate.value) {
    calendarMonth.value = selectedDate.value.slice(0, 7)
  } else {
    const latest = [...availableDaySet.value].sort().at(-1)
    calendarMonth.value = (latest || monthKeyOf(new Date())).slice(0, 7)
  }
  datePickerOpen.value = true
}
function stepCalendarMonth(delta) {
  const [year, month] = calendarMonth.value.split('-').map(Number)
  const next = new Date(year, month - 1 + delta, 1)
  calendarMonth.value = monthKeyOf(next)
}
function selectCalendarDay(day) {
  if (!day || day.blank || !day.hasRecords) return
  selectedDate.value = day.key
  datePickerOpen.value = false
}
function clearDateFilter() {
  selectedDate.value = ''
  datePickerOpen.value = false
}
function closeDatePickerOnEscape(event) {
  if (event.key === 'Escape' && datePickerOpen.value) datePickerOpen.value = false
}

const timelineItems = computed(() => {
  const items = []
  const ordered = visibleEntries.value
    .filter(({ message }) => messageTimestamp(message))
    .sort((a, b) => messageTimestamp(a.message) - messageTimestamp(b.message))
  if (ordered[0]) {
    items.push({ ts: messageTimestamp(ordered[0].message), label: '第一次对话', detail: formatDateTime(messageTimestamp(ordered[0].message)) })
  }
  for (const milestone of [100, 500, 1000, 2000, 5000]) {
    if (ordered.length >= milestone) {
      items.push({ ts: messageTimestamp(ordered[milestone - 1].message), label: `第 ${milestone} 条消息`, detail: `已经说过 ${milestone} 句话` })
    }
  }
  const earliestCall = [...visibleCalls.value].filter((call) => call.createdAt).sort((a, b) => a.createdAt - b.createdAt)[0]
  if (earliestCall) {
    items.push({ ts: earliestCall.createdAt, label: '第一次通话', detail: `${earliestCall.contactName} · ${callKindText(earliestCall.kind)}` })
  }
  const earliestDivination = [...visibleDivinations.value]
    .map((record) => ({ ...record, ts: recordTimestamp(record) }))
    .filter((record) => record.ts)
    .sort((a, b) => a.ts - b.ts)[0]
  if (earliestDivination) {
    items.push({ ts: earliestDivination.ts, label: '第一次占卜', detail: `${divinationModeLabel(earliestDivination)} · ${earliestDivination.cards?.length || 0} 张` })
  }
  if (activeScope.value === 'all') {
    const earliestSong = [...visibleMusicRecords.value]
      .filter((item) => item.ts)
      .sort((a, b) => a.ts - b.ts)[0]
    if (earliestSong) items.push({ ts: earliestSong.ts, label: '第一次听歌', detail: earliestSong.trackName || '音乐' })
  }
  return items.sort((a, b) => a.ts - b.ts)
})
const timelineDays = computed(() => {
  const first = [...allMessageDays.value].sort()[0]
  return first ? Math.max(1, Math.floor((Date.now() - new Date(`${first}T00:00:00`).getTime()) / 86400000) + 1) : 0
})
const reachedMilestones = computed(() => [100, 500, 1000, 2000, 5000].filter((value) => visibleEntries.value.length >= value))

watch(scopeOptions, (options) => {
  if (activeScope.value !== 'all' && !options.some((option) => option.id === activeScope.value)) {
    activeScope.value = 'all'
  }
})
onMounted(() => {
  loadDivinationHistory()
  window.addEventListener('storage', onStorage)
  window.addEventListener('keydown', closeDatePickerOnEscape)
})
onUnmounted(() => {
  window.removeEventListener('storage', onStorage)
  window.removeEventListener('keydown', closeDatePickerOnEscape)
})
</script>
<template>
  <section class="stats">
    <header class="stats-head">
      <span class="stats-en">STATS · 记录这一路</span>
      <h2>消息统计</h2>
      <p>消息、时段、字卡、通话、占卜与听歌，都收在这一页。</p>
    </header>

    <template v-if="activeTab !== 'music'">
      <div class="stats-scope" aria-label="统计范围">
        <button
          v-for="scope in scopeOptions"
          :key="scope.id"
          type="button"
          class="scope-chip"
          :class="{ on: activeScope === scope.id }"
          @click="setScope(scope.id)"
        >{{ scope.label }}</button>
      </div>
      <div class="stats-grid">
        <div class="stats-tile"><b>{{ messageStats.total }}</b><span>消息条数</span></div>
        <div class="stats-tile"><b>{{ messageStats.days }}</b><span>聊天天数</span></div>
        <div class="stats-tile"><b>{{ messageStats.streak }}</b><span>连续天数</span></div>
      </div>
    </template>

    <nav class="stats-tabs" aria-label="统计分类">
      <button
        v-for="tab in TABS"
        :key="tab.id"
        type="button"
        class="stats-tab"
        :class="{ active: activeTab === tab.id }"
        @click="setTab(tab.id)"
      >{{ tab.label }}</button>
    </nav>

    <div class="stats-date-bar">
      <button type="button" class="stats-date-btn" @click="openDatePicker">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="15" rx="2.5"/><path d="M7.5 3.5v4M16.5 3.5v4M3.5 10h17"/></svg>
        <span>{{ selectedDate ? recordDayLabel(selectedDate) : '按日期查找' }}</span>
      </button>
      <span class="stats-date-summary">{{ activeTabRecordSummary }}</span>
      <button v-if="selectedDate" type="button" class="stats-date-clear" @click="clearDateFilter">清除</button>
    </div>

    <div class="stats-panel">
      <template v-if="activeTab === 'overview'">
        <section class="stats-sec">
          <div class="stats-accompany">{{ accompanyText }}</div>
          <div class="stats-hour-label">说得多少</div>
          <div class="stats-lines">
            <div><span>我发送</span><b>{{ messageStats.mine }} 条</b></div>
            <div><span>对方发送</span><b>{{ messageStats.partner }} 条</b></div>
            <div><span>系统消息</span><b>{{ messageStats.system }} 条</b></div>
            <div><span>平均每天</span><b>{{ messageStats.avg }} 条</b></div>
            <div><span>最早互动</span><b>{{ messageStats.first }}</b></div>
            <div><span>最近互动</span><b>{{ messageStats.last }}</b></div>
          </div>
          <div class="stats-hour-label">说是哪种消息</div>
          <div class="stats-bars">
            <div v-for="item in messageStats.typeBars" :key="item.key" class="stats-bar-row">
              <span class="stats-bar-label">{{ item.label }}</span>
              <span class="stats-bar-track"><i :style="{ width: item.width + '%' }"></i></span>
              <b>{{ item.count }}<em>{{ item.pct }}%</em></b>
            </div>
          </div>
          <p class="stats-note">共 {{ messageStats.total }} 条消息：含 {{ messageStats.typeCounts.image }} 张表情包/图片、{{ messageStats.typeCounts.recall }} 条撤回、{{ messageStats.typeCounts.call }} 条通话记录、{{ messageStats.typeCounts.card }} 条卡片/功能消息。</p>
        </section>
      </template>

      <template v-else-if="activeTab === 'hours'">
        <section class="stats-sec">
          <div class="stats-hour-label">一天里哪几个钟头说得最多</div>
          <div class="stats-hours">
            <span v-for="(count, hour) in hourCounts" :key="hour" class="stats-hour" :class="{ hi: count > 0 && hour === peakHour }">
              <i :style="{ height: barHeight(count, hourMax) }"></i>
            </span>
          </div>
          <div class="stats-hours-x"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>
          <p class="stats-note">{{ hourPeakText }}</p>

          <div class="stats-hour-label">近 7 天每天条数</div>
          <div class="stats-hours sm">
            <span v-for="day in weekDays" :key="day.key" class="stats-hour" :class="{ hi: day.count > 0 && day.count === weekMax }">
              <i :style="{ height: barHeight(day.count, weekMax) }"></i>
            </span>
          </div>
          <div class="stats-hours-x">
            <span v-for="day in weekDays" :key="day.key">{{ day.label }}</span>
          </div>
          <p class="stats-note">{{ weekPeakText }}</p>
        </section>
      </template>

      <template v-else-if="activeTab === 'cards'">
        <section class="stats-sec">
          <div class="stats-switch">
            <button type="button" class="stats-switch-btn" :class="{ on: cardSide === 'partner' }" @click="cardSide = 'partner'">联系人</button>
            <button type="button" class="stats-switch-btn" :class="{ on: cardSide === 'me' }" @click="cardSide = 'me'">我的</button>
          </div>
          <div class="stats-hour-label">{{ cardSide === 'me' ? '我最常发送的内容' : '联系人最常发送的内容' }}</div>
          <div v-if="messageFrequency.items.length" class="stats-rank">
            <div v-for="(item, index) in messageFrequency.items" :key="item.text" class="stats-rank-row">
              <span class="rank-no" :class="{ top: index < 3 }">{{ index + 1 }}</span>
              <span class="stats-rank-main">
                <span class="stats-rank-text">{{ item.text }}</span>
                <span class="stats-bar-track"><i :style="{ width: Math.round((item.count / messageFrequency.max) * 100) + '%' }"></i></span>
              </span>
              <b class="stats-rank-count">{{ item.count }} 次</b>
            </div>
          </div>
          <p v-else class="stats-note">还没有可以统计的文字内容。</p>
          <p v-if="messageFrequency.totalKinds > messageFrequency.items.length" class="stats-note">仅显示前 {{ messageFrequency.items.length }} 条，共 {{ messageFrequency.totalKinds }} 种。</p>
        </section>
      </template>

      <template v-else-if="activeTab === 'calls'">
        <section class="stats-sec">
          <div class="stats-grid">
            <div class="stats-tile"><b>{{ callStats.total }}</b><span>总通话</span></div>
            <div class="stats-tile"><b>{{ callStats.answered }}</b><span>已接通</span></div>
            <div class="stats-tile"><b>{{ callStats.durationText }}</b><span>累计时长</span></div>
          </div>
          <p class="stats-note">未接通 {{ callStats.unconnected }} 通。接通 {{ callStats.counts.answer }} 通、未接 {{ callStats.counts.miss }} 通、忙线 {{ callStats.counts.busy }} 通、拒绝 {{ callStats.counts.reject }} 通、取消 {{ callStats.counts.cancel }} 通。其中视频 {{ callStats.video }} 通、语音 {{ callStats.voice }} 通。</p>
          <div class="call-log-top">
            <div class="stats-switch call-kind-switch">
              <button
                v-for="option in callFilterOptions"
                :key="option.id"
                type="button"
                class="stats-switch-btn"
                :class="{ on: callKindFilter === option.id }"
                @click="callKindFilter = option.id"
              >{{ option.label }}<template v-if="option.count"> {{ option.count }}</template></button>
            </div>
          </div>
          <div v-if="visibleCalls.length" class="call-log-list">
            <article
              v-for="call in visibleCalls"
              :key="call.id"
              class="cl-rec"
              :class="{ 'is-open': isCallOpen(call), 'is-bad': call.bad }"
            >
              <button type="button" class="cl-rhead" :aria-expanded="isCallOpen(call)" @click="toggleCall(call)">
                <span class="cl-rav" :style="{ background: call.conversation.color }">
                  <img v-if="call.conversation.avatarImage" :src="call.conversation.avatarImage" alt="" />
                  <template v-else>{{ call.conversation.avatar }}</template>
                </span>
                <span class="cl-rmain">
                  <span class="cl-rname">
                    {{ call.contactName }}
                    <span class="cl-mode" :class="{ video: call.kind === 'video' }">{{ callKindText(call.kind) }}</span>
                  </span>
                  <span class="cl-rsub">
                    {{ callTimeLabel(call) }}
                    <span class="cl-out" :class="{ bad: call.bad }"> · {{ callOutcomeText(call.outcome) }}</span>
                    <template v-if="call.durationMs"> · {{ formatDurationMs(call.durationMs) }}</template>
                  </span>
                </span>
                <span class="cl-ar" aria-hidden="true">
                  <svg viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 1.5 6.5 7l-5 5.5"/></svg>
                </span>
              </button>

              <div v-if="isCallOpen(call)" class="cl-body">
                <div class="clg-tx">
                  <div v-if="call.mood" class="cl-mood">
                    <span class="cl-mood-face" aria-hidden="true">{{ call.mood.emoji }}</span>
                    <div class="cl-mood-copy">
                      <b>接通时 TA 的心情</b>
                      <p>{{ call.mood.label }}<template v-if="call.mood.say"> · {{ call.mood.say }}</template></p>
                      <small v-if="call.mood.status">{{ call.mood.status }}</small>
                    </div>
                  </div>

                  <div v-if="call.greet.length" class="cl-greet">
                    <div class="cl-gh">接通语音</div>
                    <div v-for="(item, index) in call.greet" :key="index" class="cl-grow">
                      <span class="cl-who">TA</span>
                      <div class="cl-bub">{{ item.text }}</div>
                    </div>
                  </div>

                  <div v-if="call.msgs.length" class="cl-msg-list">
                    <div v-for="item in call.msgs" :key="item.id || (item.ts + item.text)" class="cl-row" :class="item.from">
                      <span class="cl-who">{{ item.from === 'me' ? '我' : item.from === 'system' ? '·' : 'TA' }}</span>
                      <div class="cl-bub">{{ item.text }}</div>
                      <span v-if="item.time" class="cl-at">{{ item.time }}</span>
                    </div>
                  </div>

                  <div v-if="call.exprRuns.length" class="cl-exs" :class="{ 'is-open': isCallExprOpen(call) }">
                    <button type="button" class="cl-exh" :aria-expanded="isCallExprOpen(call)" @click="toggleCallExpressions(call)">
                      <span class="cl-exh-t">这一通的表情 · {{ call.exprs.length }}</span>
                      <span class="cl-exh-ar" aria-hidden="true">
                        <svg viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 1.5 6.5 7l-5 5.5"/></svg>
                      </span>
                    </button>
                    <div v-if="isCallExprOpen(call)" class="cl-exb">
                      <div v-for="(item, index) in call.exprRuns" :key="index" class="cl-exrow" :class="{ 'is-emo': item.kind === 'emo' }">
                        <span class="cl-exface" aria-hidden="true">{{ item.emoji }}</span>
                        <span v-if="item.kind === 'emo'" class="cl-extag">情绪</span>
                        <span class="cl-exwords">{{ item.words }}</span>
                        <span v-if="item.n > 1" class="cl-exn">×{{ item.n }}</span>
                        <span v-if="exprTime(item.ts)" class="cl-exat">{{ exprTime(item.ts) }}</span>
                      </div>
                    </div>
                  </div>

                  <div v-if="!call.mood && !call.greet.length && !call.msgs.length && !call.exprs.length" class="cl-row sys">
                    <span class="cl-who">·</span>
                    <div class="cl-bub">这一通没有留下内容</div>
                  </div>
                </div>
              </div>
            </article>
          </div>
          <p v-else class="stats-note">{{ selectedDate ? '这一天没有符合条件的通话记录。' : (activeScope === 'all' ? '还没有通话记录。' : '这位还没有通话记录。') }}</p>
        </section>
      </template>
      <template v-else-if="activeTab === 'divination'">
        <section class="stats-sec">
          <div class="stats-grid">
            <div class="stats-tile"><b>{{ divinationStats.total }}</b><span>占卜次数</span></div>
            <div class="stats-tile"><b>{{ divinationStats.tarot }}</b><span>塔罗牌</span></div>
            <div class="stats-tile"><b>{{ divinationStats.lenormand }}</b><span>雷诺曼</span></div>
          </div>
          <p class="stats-note">其中由 TA 抽的 {{ divinationStats.byTa }} 次。</p>
          <div class="stats-hour-label">占卜记录</div>
          <div v-if="visibleDivinations.length" class="divination-list">
            <article v-for="record in visibleDivinations" :key="record.id || record.createdAt" class="divination-row">
              <header>
                <strong>{{ divinationModeLabel(record) }} · {{ record.cards?.length || 0 }} 张</strong>
                <span v-if="record.by === 'ta'">TA 抽的</span>
                <time>{{ recordTime(recordTimestamp(record)) }}</time>
              </header>
              <p v-if="record.question" class="divination-question">问：{{ record.question }}</p>
              <div class="divination-cards">
                <span v-for="(card, index) in record.cards || []" :key="index">{{ divinationCardText(card) }}</span>
              </div>
              <p v-if="record.summary" class="divination-summary">{{ record.summary }}</p>
            </article>
          </div>
          <p v-else class="stats-note">{{ selectedDate ? '这一天没有占卜记录。' : '还没有占卜记录。' }}</p>
        </section>
      </template>

      <template v-else-if="activeTab === 'music'">
        <section class="stats-sec">
          <div class="stats-grid">
            <div class="stats-tile"><b>{{ musicStats.favorites }}</b><span>收藏歌曲</span></div>
            <div class="stats-tile"><b>{{ musicStats.listenedCount }}</b><span>听过的曲目</span></div>
            <div class="stats-tile"><b>{{ musicStats.togetherCount }}</b><span>一起听记录</span></div>
          </div>
          <div class="stats-hour-label">最近的歌</div>
          <div v-if="musicStats.recent.length" class="record-list">
            <article v-for="item in musicStats.recent" :key="item.id || (item.ts + item.trackName)" class="record-row song-row">
              <span class="record-icon">♪</span>
              <div class="record-main">
                <strong>{{ item.trackName || item.name || '未知歌曲' }} <em>{{ item.artist || '' }}</em></strong>
                <small>{{ item.kind }}</small>
              </div>
              <time>{{ recordTime(item.ts) }}</time>
            </article>
          </div>
          <p v-else class="stats-note">{{ selectedDate ? '这一天没有听歌记录。' : '还没有听歌记录。' }}</p>
        </section>
      </template>

      <template v-else>
        <section class="stats-sec">
          <div class="timeline-head">相伴第 <b>{{ timelineDays }}</b> 天 · 说过 <b>{{ messageStats.total }}</b> 句<span v-if="reachedMilestones.length"> · 已跨过 {{ reachedMilestones.join('/') }} 句</span></div>
          <div v-if="timelineItems.length" class="stats-timeline">
            <div v-for="item in timelineItems" :key="item.ts + item.label" class="timeline-item">
              <span class="timeline-dot"></span>
              <div class="timeline-main">
                <time>{{ formatTimelineDate(item.ts) }}</time>
                <strong>{{ item.label }}</strong>
                <p v-if="item.detail">{{ item.detail }}</p>
              </div>
            </div>
          </div>
          <p v-else class="stats-note">时间线会随着你们的记录慢慢长出来。</p>
        </section>
      </template>
    </div>

    <teleport to="body">
      <div v-if="datePickerOpen" class="stats-cal-layer" @click.self="datePickerOpen = false">
        <div class="stats-cal-sheet" role="dialog" aria-modal="true" aria-label="按日期查找记录">
          <div class="stats-cal-head">
            <div>
              <span>DATE LOOKUP</span>
              <strong>查找哪一天</strong>
            </div>
            <button type="button" class="stats-cal-close" aria-label="关闭日期查找" @click="datePickerOpen = false">×</button>
          </div>
          <div class="stats-cal-month">
            <button type="button" aria-label="上个月" @click="stepCalendarMonth(-1)">‹</button>
            <strong>{{ calendarMonthLabel(calendarMonth) }}</strong>
            <button type="button" aria-label="下个月" @click="stepCalendarMonth(1)">›</button>
          </div>
          <div class="stats-cal-week">
            <span v-for="label in WEEK_LABELS" :key="label">{{ label }}</span>
          </div>
          <div class="stats-cal-grid">
            <template v-for="item in calendarDays" :key="item.key">
              <span v-if="item.blank" class="stats-cal-blank" aria-hidden="true"></span>
              <button
                v-else
                type="button"
                class="stats-cal-day"
                :class="{ available: item.hasRecords, selected: item.selected }"
                :disabled="!item.hasRecords"
                @click="selectCalendarDay(item)"
              >{{ item.day }}</button>
            </template>
          </div>
          <p class="stats-cal-hint">灰色日期没有当前分类的记录，不能选择；黑色日期可以点开查看。</p>
          <button type="button" class="stats-cal-all" @click="clearDateFilter">查看全部日期</button>
        </div>
      </div>
    </teleport>
  </section>
</template>
<style scoped>
.stats{max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:10px;padding-bottom:20px}
.stats-head{padding:2px 4px 0}
.stats-en{display:block;color:var(--theme-muted);font-size:9px;letter-spacing:.24em;font-weight:600}
.stats-head h2{margin:4px 0;color:var(--theme-text-strong);font-size:27px;line-height:1.05;font-weight:800;letter-spacing:.04em}
.stats-head p{margin:0;color:var(--theme-muted);font-size:10px;line-height:1.5}
.stats-scope{display:flex;gap:6px;overflow-x:auto;margin:0 -4px;padding:2px 4px 4px;scrollbar-width:none}
.stats-scope::-webkit-scrollbar{display:none}
.scope-chip{flex:none;min-height:34px;padding:0 13px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:11px;font-weight:600;white-space:nowrap;cursor:pointer}
.scope-chip.on{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.stats-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
.stats-tile{padding:17px 8px;text-align:center;border:1px solid var(--theme-border-soft);border-radius:17px;background:var(--theme-surface);box-shadow:0 4px 14px rgba(var(--theme-overlay-rgb),.04)}
.stats-tile b{display:block;color:var(--theme-text-strong);font-size:23px;line-height:1.2;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.stats-tile span{display:block;margin-top:4px;color:var(--theme-muted);font-size:10px;line-height:1.3}
.stats-tabs{display:flex;gap:6px;overflow-x:auto;padding:7px 1px 6px;scrollbar-width:none}
.stats-tabs::-webkit-scrollbar{display:none}
.stats-tab{flex:none;min-height:34px;padding:0 14px;border:0;border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:11px;letter-spacing:.04em;white-space:nowrap;cursor:pointer;transition:background .15s,color .15s}
.stats-tab.active{background:var(--theme-primary);color:var(--theme-inverse);font-weight:700}
.stats-date-bar{display:flex;align-items:center;gap:8px;min-height:40px;padding:0 2px}
.stats-date-btn{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 13px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-surface);color:var(--theme-text-strong);font:inherit;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap}
.stats-date-btn svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.stats-date-summary{flex:1;min-width:0;overflow:hidden;color:var(--theme-muted);font-size:10px;text-overflow:ellipsis;white-space:nowrap}
.stats-date-clear{flex:none;min-height:30px;padding:0 10px;border:0;background:transparent;color:var(--theme-primary);font:inherit;font-size:10px;font-weight:700;cursor:pointer}
.stats-panel{min-width:0}
.stats-sec{padding:16px;border:1px solid var(--theme-border-soft);border-radius:18px;background:var(--theme-surface);box-shadow:0 4px 14px rgba(var(--theme-overlay-rgb),.04)}
.stats-accompany{padding:0 0 12px;border-bottom:1px solid var(--theme-border-soft);color:var(--theme-muted);font-size:11px;line-height:1.7;text-align:center}
.stats-hour-label{margin:16px 0 8px;color:var(--theme-muted);font-size:9px;line-height:1.4;letter-spacing:.18em;font-weight:800}
.stats-hour-label:first-child{margin-top:0}
.stats-lines{display:flex;flex-direction:column}
.stats-lines>div{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--theme-border-soft);font-size:11px}
.stats-lines>div:last-child{border-bottom:0}
.stats-lines span{flex:none;color:var(--theme-muted)}
.stats-lines b{color:var(--theme-text-strong);font-weight:600;text-align:right;font-variant-numeric:tabular-nums}
.stats-bars{display:flex;flex-direction:column;gap:9px}
.stats-bar-row{display:flex;align-items:center;gap:8px}
.stats-bar-label{flex:none;width:92px;color:var(--theme-text);font-size:10px}
.stats-bar-track{flex:1;height:6px;border-radius:999px;background:var(--theme-soft);overflow:hidden}
.stats-bar-track i{display:block;height:100%;border-radius:inherit;background:var(--theme-primary);transition:width .25s ease}
.stats-bar-row b{flex:none;min-width:46px;text-align:right;color:var(--theme-text-strong);font-size:10px;font-weight:600;font-variant-numeric:tabular-nums}
.stats-bar-row b em{margin-left:2px;color:var(--theme-muted);font-style:normal;font-weight:400}
.stats-note{margin:11px 0 0;color:var(--theme-muted);font-size:10px;line-height:1.65}
.stats-hours{display:flex;align-items:flex-end;gap:3px;height:92px;padding-top:6px}
.stats-hours.sm{height:62px}
.stats-hour{flex:1;min-width:0;height:100%;display:flex;align-items:flex-end}
.stats-hour i{display:block;width:100%;min-height:2px;border-radius:3px 3px 0 0;background:var(--theme-border-soft);transition:height .25s ease}
.stats-hour.hi i{background:var(--theme-primary)}
.stats-hours-x{display:flex;justify-content:space-between;gap:4px;margin-top:7px;color:var(--theme-muted);font-size:9px;font-variant-numeric:tabular-nums}
.stats-hours-x span{flex:1;min-width:0;text-align:center}
.stats-switch{display:inline-flex;gap:2px;padding:3px;border-radius:999px;background:var(--theme-soft);margin-bottom:12px}
.stats-switch-btn{border:0;border-radius:999px;padding:6px 14px;background:transparent;color:var(--theme-muted);font:inherit;font-size:10px;font-weight:700;cursor:pointer}
.stats-switch-btn.on{border:1px solid var(--theme-border);background:var(--theme-surface);color:var(--theme-text-strong);box-shadow:0 1px 2px rgba(var(--theme-overlay-rgb),.06)}
.stats-rank{display:flex;flex-direction:column;gap:10px}
.stats-rank-row{display:flex;align-items:center;gap:8px}
.rank-no{flex:none;width:22px;height:22px;display:grid;place-items:center;border-radius:7px;background:var(--theme-soft);color:var(--theme-muted);font-size:9px;font-weight:800}
.rank-no.top{background:var(--theme-pale);color:var(--theme-primary)}
.stats-rank-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.stats-rank-text{overflow:hidden;color:var(--theme-text);font-size:10.5px;line-height:1.35;text-overflow:ellipsis;white-space:nowrap}
.stats-rank-count{flex:none;min-width:42px;text-align:right;color:var(--theme-primary);font-size:10px;font-weight:700}
.call-log-top{display:flex;align-items:center;justify-content:flex-start;margin:14px 0 2px}
.call-kind-switch{margin:0}
.call-log-list{border-top:1px solid var(--theme-border-soft);margin-top:4px}
.cl-rec{border-bottom:1px solid var(--theme-border-soft);padding:0}
.cl-rhead{display:flex;align-items:center;gap:11px;width:100%;padding:13px 2px;border:0;background:transparent;color:var(--theme-text);text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}
.cl-rhead:active{opacity:.72}
.cl-rav{flex:none;width:34px;height:34px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:var(--theme-soft);color:var(--theme-inverse);font-size:12px;font-weight:700}
.cl-rav img{width:100%;height:100%;object-fit:cover;display:block}
.cl-rmain{flex:1;min-width:0}
.cl-rname{display:block;font-size:13.5px;font-weight:700;letter-spacing:.2px;line-height:1.45;color:var(--theme-text-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cl-mode{display:inline-block;margin-left:6px;padding:0 6px;border-radius:99px;border:1px solid var(--theme-border-soft);font-size:9px;font-weight:600;letter-spacing:.3px;line-height:1.55;color:var(--theme-muted);vertical-align:1px}
.cl-mode.video{color:var(--theme-text-strong);border-color:var(--theme-border)}
.cl-rsub{display:block;font-size:10.5px;color:var(--theme-muted);margin-top:2px;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.cl-out{color:color-mix(in srgb,var(--theme-text-strong) 68%,transparent)}
.cl-out.bad{color:#e5484d;font-weight:700}
.cl-ar{flex:none;width:10px;height:18px;display:grid;place-items:center;color:var(--theme-muted);transition:transform .18s ease}
.cl-ar svg{width:8px;height:14px}
.cl-rec.is-open .cl-ar{transform:rotate(90deg)}
.cl-body{padding:2px 2px 15px}
.clg-tx{display:flex;flex-direction:column;gap:10px;padding-left:13px;border-left:1px solid var(--theme-border-soft)}
.cl-mood{display:flex;align-items:flex-start;gap:10px;padding:10px 11px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft)}
.cl-mood-face{flex:none;width:29px;height:29px;display:grid;place-items:center;font-size:18px;line-height:1}
.cl-mood-copy{min-width:0;display:flex;flex-direction:column;gap:2px}
.cl-mood-copy b{color:var(--theme-muted);font-size:9px;font-weight:700;letter-spacing:.08em}
.cl-mood-copy p{margin:0;color:var(--theme-text-strong);font-size:12px;line-height:1.5}
.cl-mood-copy small{color:var(--theme-muted);font-size:9.5px;line-height:1.45}
.cl-greet{border-top:1px dashed var(--theme-border-soft);padding:9px 0 0;margin-top:2px}
.cl-gh{font-size:10.5px;letter-spacing:.06em;color:var(--theme-muted);margin-bottom:6px}
.cl-grow,.cl-row{display:flex;align-items:flex-start;gap:9px}
.cl-grow + .cl-grow,.cl-row + .cl-row{margin-top:7px}
.cl-who{flex:none;width:26px;padding-top:1px;font-size:10px;letter-spacing:.04em;color:var(--theme-muted);text-align:right}
.cl-row.me .cl-who{color:var(--theme-text-strong)}
.cl-bub{flex:1;min-width:0;font-size:12.5px;line-height:1.65;color:var(--theme-text);word-break:break-word;white-space:pre-wrap}
.cl-row.sys .cl-bub{color:var(--theme-muted);font-size:11px}
.cl-at{flex:none;padding-top:3px;font-size:9.5px;color:var(--theme-muted);font-variant-numeric:tabular-nums}
.cl-msg-list{border-top:1px dashed var(--theme-border-soft);padding-top:9px}
.cl-exs{border-top:1px dashed var(--theme-border-soft);padding:9px 0 0;margin-top:2px}
.cl-exh{display:flex;align-items:center;gap:7px;width:100%;min-height:34px;padding:0;border:0;background:transparent;color:var(--theme-muted);font:inherit;font-size:10.5px;letter-spacing:.06em;text-align:left;cursor:pointer}
.cl-exh-t{flex:1;min-width:0}
.cl-exh-ar{flex:none;width:8px;height:14px;display:grid;place-items:center;color:var(--theme-muted);transition:transform .18s ease}
.cl-exh-ar svg{width:8px;height:14px}
.cl-exs.is-open .cl-exh-ar{transform:rotate(90deg)}
.cl-exb{padding-top:6px}
.cl-exrow{display:flex;align-items:baseline;gap:8px}
.cl-exrow + .cl-exrow{margin-top:6px}
.cl-exface{flex:none;width:18px;font-size:13px;line-height:1.5;text-align:center}
.cl-extag{flex:none;padding:0 5px;border-radius:5px;border:1px solid var(--theme-border-soft);font-size:9px;line-height:1.6;color:var(--theme-muted)}
.cl-exwords{flex:1;min-width:0;font-size:12px;line-height:1.6;color:var(--theme-text)}
.cl-exn{flex:none;font-size:10px;color:var(--theme-muted);font-variant-numeric:tabular-nums}
.cl-exat{flex:none;font-size:9.5px;color:var(--theme-muted);font-variant-numeric:tabular-nums}
.record-list,.divination-list{display:flex;flex-direction:column;gap:8px}
.record-row{display:flex;align-items:center;gap:9px;padding:9px 0;border-top:1px solid var(--theme-border-soft)}
.record-row:first-child{border-top:0;padding-top:0}
.record-icon{flex:none;width:32px;height:32px;display:grid;place-items:center;border-radius:50%;background:var(--theme-soft);color:var(--theme-primary);font-size:16px}
.record-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.record-main strong{overflow:hidden;color:var(--theme-text-strong);font-size:11px;text-overflow:ellipsis;white-space:nowrap}
.record-main strong em{margin-left:3px;color:var(--theme-muted);font-style:normal;font-size:9px;font-weight:500}
.record-main small{color:var(--theme-muted);font-size:9px;line-height:1.4}
.record-row time{flex:none;color:var(--theme-muted);font-size:9px;font-variant-numeric:tabular-nums;white-space:nowrap}
.divination-row{padding:11px 0;border-top:1px solid var(--theme-border-soft)}
.divination-row:first-child{border-top:0;padding-top:0}
.divination-row header{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.divination-row header strong{color:var(--theme-text-strong);font-size:11px}
.divination-row header span{padding:2px 7px;border-radius:999px;background:var(--theme-soft);color:var(--theme-primary);font-size:8.5px;font-weight:700}
.divination-row header time{margin-left:auto;color:var(--theme-muted);font-size:9px}
.divination-question{margin:5px 0 0;color:var(--theme-muted);font-size:10px;line-height:1.5}
.divination-cards{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
.divination-cards span{padding:4px 8px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-text);font-size:9px}
.divination-summary{margin:7px 0 0;color:var(--theme-text);font-size:10px;line-height:1.65}
.timeline-head{padding-bottom:12px;border-bottom:1px solid var(--theme-border-soft);color:var(--theme-muted);font-size:11px;line-height:1.8;text-align:center}
.timeline-head b{color:var(--theme-text-strong);font-size:20px;font-weight:300;vertical-align:middle}
.stats-timeline{position:relative;display:flex;flex-direction:column;gap:16px;margin-top:15px;padding-left:17px}
.stats-timeline::before{content:'';position:absolute;top:5px;bottom:5px;left:4px;width:1px;background:var(--theme-border-soft)}
.timeline-item{position:relative;display:flex;gap:10px}
.timeline-dot{position:absolute;left:-17px;top:5px;width:9px;height:9px;border:2px solid var(--theme-primary);border-radius:50%;background:var(--theme-surface)}
.timeline-main{display:flex;flex-direction:column;gap:2px;min-width:0}
.timeline-main time{color:var(--theme-muted);font-size:9px;font-variant-numeric:tabular-nums}
.timeline-main strong{color:var(--theme-text-strong);font-size:11px}
.timeline-main p{margin:0;color:var(--theme-muted);font-size:9.5px;line-height:1.5}
.stats-cal-layer{position:fixed;inset:0;z-index:420;display:grid;place-items:center;padding:18px;background:rgba(8,10,14,.42);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.stats-cal-sheet{width:min(390px,calc(100vw - 28px));padding:18px;border:1px solid var(--theme-border-soft);border-radius:22px;background:var(--theme-surface);box-shadow:0 20px 56px rgba(0,0,0,.24);color:var(--theme-text)}
.stats-cal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.stats-cal-head>div{display:flex;flex-direction:column;gap:3px}
.stats-cal-head span{color:var(--theme-muted);font-size:8px;letter-spacing:.2em;font-weight:700}
.stats-cal-head strong{color:var(--theme-text-strong);font-size:17px;font-weight:700}
.stats-cal-close{width:32px;height:32px;display:grid;place-items:center;padding:0;border:0;border-radius:50%;background:var(--theme-soft);color:var(--theme-text-strong);font-size:20px;line-height:1;cursor:pointer}
.stats-cal-month{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:16px 0 10px}
.stats-cal-month strong{color:var(--theme-text-strong);font-size:14px;font-variant-numeric:tabular-nums}
.stats-cal-month button{width:34px;height:34px;padding:0;border:0;border-radius:50%;background:var(--theme-soft);color:var(--theme-text-strong);font-size:22px;line-height:1;cursor:pointer}
.stats-cal-week,.stats-cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}
.stats-cal-week span{height:26px;display:grid;place-items:center;color:var(--theme-muted);font-size:10px}
.stats-cal-grid{gap:3px}
.stats-cal-blank{height:38px}
.stats-cal-day{height:38px;padding:0;border:1px solid transparent;border-radius:50%;background:transparent;color:#aeb4bf!important;font:inherit;font-size:12px;font-variant-numeric:tabular-nums;opacity:.58;cursor:not-allowed}
.stats-cal-day.available{color:#111!important;opacity:1;cursor:pointer}
html[data-site-theme="dark"] .stats-cal-day.available{color:#f4f5f7!important}
.stats-cal-day.selected{border-color:#111;background:#111;color:#fff!important;font-weight:700}
.stats-cal-day.available:hover:not(.selected){background:var(--theme-soft)}
.stats-cal-hint{margin:14px 2px 0;color:var(--theme-muted);font-size:10px;line-height:1.6}
.stats-cal-all{width:100%;min-height:40px;margin-top:12px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-text-strong);font:inherit;font-size:11px;font-weight:700;cursor:pointer}
@media(max-width:560px){
  .stats-head h2{font-size:23px}
  .stats-sec{padding:13px}
  .stats-tile{padding:14px 6px}
  .stats-tile b{font-size:19px}
  .stats-bar-label{width:78px}
  .stats-hours{height:72px}
  .stats-hours.sm{height:52px}
  .stats-hours-x{font-size:8px}
  .cl-rmain{min-width:0}
}
</style>
