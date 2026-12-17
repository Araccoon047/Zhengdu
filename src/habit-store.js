import { reactive, watch } from 'vue'

// 打卡墙：每天打开应用自动记一次“上线”，没上线的那天就空着。
// 同一天里频繁刷新不会把热力值刷满，30 分钟内只记一次。
const STORAGE_KEY = 'zhengdu_habit_checkins_v1'
const HISTORY_KEY = 'zhengdu_habit_history_v1'
const VISIT_GAP = 30 * 60 * 1000

function pad(value) {
  return String(value).padStart(2, '0')
}

export function habitDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return {
      days: saved && typeof saved.days === 'object' && !Array.isArray(saved.days) ? saved.days : {},
      lastVisitAt: Number(saved.lastVisitAt) || 0,
    }
  } catch {
    return { days: {}, lastVisitAt: 0 }
  }
}

export const habitState = reactive(load())
function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}')
    return {
      manual: saved && typeof saved.manual === 'object' && !Array.isArray(saved.manual) ? saved.manual : {},
      estimate: saved && typeof saved.estimate === 'object' && !Array.isArray(saved.estimate) ? saved.estimate : {},
      sources: saved && typeof saved.sources === 'object' && !Array.isArray(saved.sources) ? saved.sources : {},
      scannedAt: Number(saved?.scannedAt) || 0,
    }
  } catch {
    return { manual: {}, estimate: {}, sources: {}, scannedAt: 0 }
  }
}

export const habitHistoryState = reactive(loadHistory())

const HISTORY_TIME_KEYS = new Set([
  'createdat', 'updatedat', 'timestamp', 'sentat', 'receivedat', 'publishedat',
  'created', 'updated', 'time', 'at', 'ts', 'lastvisit', 'lastvisitat',
  'date', 'start', 'end', 'day',
])

function timestampToDay(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    let stamp = value
    if (stamp > 1e9 && stamp < 1e11) stamp *= 1000
    if (stamp < 946684800000 || stamp > 4102444800000) return ''
    return habitDateKey(new Date(stamp))
  }
  if (typeof value === 'string') {
    const text = value.trim()
    const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (dateOnly) return `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`
    const stamp = Date.parse(text)
    if (!Number.isNaN(stamp)) {
      if (stamp < 946684800000 || stamp > 4102444800000) return ''
      return habitDateKey(new Date(stamp))
    }
  }
  return ''
}

function collectHistoryDays(value, days, visited, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return
  if (typeof value === 'number' || typeof value === 'string') return
  if (typeof value !== 'object') return
  if (visited.has(value)) return
  visited.add(value)
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 5000)) collectHistoryDays(item, days, visited, depth + 1)
    return
  }
  for (const [key, child] of Object.entries(value)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z]/g, '')
    if (HISTORY_TIME_KEYS.has(normalizedKey)) {
      const day = timestampToDay(child)
      if (day) days.add(day)
    }
    if (child && typeof child === 'object') collectHistoryDays(child, days, visited, depth + 1)
  }
}

export function scanHabitHistory(force = false) {
  if (!force && habitHistoryState.scannedAt) return habitHistoryState.estimate
  if (typeof localStorage === 'undefined') return {}
  const estimate = {}
  const sourceMap = {}
  let inspected = 0
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index)
    if (!key || key === STORAGE_KEY || key === HISTORY_KEY || key === 'zhengdu_custom_settings_v1') continue
    if (!key.startsWith('zhengdu_')) continue
    inspected += 1
    try {
      const raw = localStorage.getItem(key)
      if (!raw || raw.length > 4_000_000) continue
      const parsed = JSON.parse(raw)
      const days = new Set()
      collectHistoryDays(parsed, days, new Set())
      const source = key.replace(/^zhengdu_/, '').replace(/_v\d+$/, '').replaceAll('_', ' ')
      for (const day of days) {
        estimate[day] = (Number(estimate[day]) || 0) + 1
        if (!sourceMap[day]) sourceMap[day] = []
        if (!sourceMap[day].includes(source)) sourceMap[day].push(source)
      }
    } catch {
      /* 非 JSON 数据跳过 */
    }
  }
  habitHistoryState.estimate = estimate
  habitHistoryState.sources = sourceMap
  habitHistoryState.scannedAt = Date.now()
  habitHistoryState.scannedKeys = inspected
  return estimate
}

export function setHabitManualDay(day, level) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return false
  const value = Math.max(0, Math.min(4, Math.floor(Number(level) || 0)))
  habitHistoryState.manual[day] = value
  return true
}

export function clearHabitManualRange(start, end) {
  if (!start || !end) return 0
  let cursor = start
  let removed = 0
  let guard = 0
  while (cursor <= end && guard < 3700) {
    if (Object.prototype.hasOwnProperty.call(habitHistoryState.manual, cursor)) {
      delete habitHistoryState.manual[cursor]
      removed += 1
    }
    cursor = habitDateKey(new Date(new Date(`${cursor}T00:00:00`).getTime() + 86400000))
    guard += 1
  }
  return removed
}

export function setHabitManualRange(start, end, level) {
  if (!start || !end || start > end) return 0
  let cursor = start
  let changed = 0
  let guard = 0
  while (cursor <= end && guard < 3700) {
    setHabitManualDay(cursor, level)
    changed += 1
    cursor = habitDateKey(new Date(new Date(`${cursor}T00:00:00`).getTime() + 86400000))
    guard += 1
  }
  return changed
}

export function recordHabitVisit() {
  const now = Date.now()
  if (now - Number(habitState.lastVisitAt || 0) < VISIT_GAP) return false
  const key = habitDateKey()
  habitState.days[key] = (Number(habitState.days[key]) || 0) + 1
  habitState.lastVisitAt = now
  return true
}

export function habitLevelOf(count) {
  const value = Number(count) || 0
  if (value <= 0) return 0
  if (value >= 4) return 4
  return value
}

watch(habitState, () => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(habitState)) } catch {}
}, { deep: true })

watch(habitHistoryState, () => {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(habitHistoryState)) } catch {}
}, { deep: true })