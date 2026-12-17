import { reactive } from 'vue'
import { settings } from './settings'

export const MEMORIALS_KEY = 'zhengdu_memorials_v1'
export const MEMORIAL_REL_LABELS = { love: '恋爱纪念日', family: '亲情纪念日', friend: '友情纪念日' }
export const MEMORIAL_REL_VERBS = { love: '在一起', family: '相识', friend: '相识' }

const DAY_MS = 86400000

export function padMemorialNumber(value) {
  return value < 10 ? '0' + value : String(value)
}

export function normalizeMemorialDate(value) {
  const raw = String(value == null ? '' : value).trim()
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw)
  if (!match) match = /^(\d{4})(\d{2})(\d{2})$/.exec(raw)
  if (!match) match = /^(\d{4})[./](\d{1,2})[./](\d{1,2})$/.exec(raw)
  if (!match) return ''
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1900 || year > 2999 || month < 1 || month > 12 || day < 1 || day > 31) return ''
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return ''
  return `${year}-${padMemorialNumber(month)}-${padMemorialNumber(day)}`
}

export function parseMemorialDate(value) {
  const normalized = normalizeMemorialDate(value)
  if (!normalized) return null
  const [year, month, day] = normalized.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function memorialDayStart(value) {
  const date = value instanceof Date ? value : new Date(value)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function memorialTodayString(date = new Date()) {
  const day = memorialDayStart(date)
  return `${day.getFullYear()}-${padMemorialNumber(day.getMonth() + 1)}-${padMemorialNumber(day.getDate())}`
}

function normalizeExtra(item, index = 0) {
  if (!item || typeof item.name !== 'string') return null
  const name = item.name.trim().slice(0, 24)
  const date = normalizeMemorialDate(item.date)
  if (!name || !date) return null
  return {
    id: String(item.id || `memorial-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`),
    name,
    date,
    type: item.type === 'count' ? 'count' : 'ann',
  }
}

function loadExtras() {
  try {
    const raw = JSON.parse(localStorage.getItem(MEMORIALS_KEY) || '[]')
    return Array.isArray(raw) ? raw.map(normalizeExtra).filter(Boolean) : []
  } catch {
    return []
  }
}

export const memorialState = reactive({
  extras: loadExtras(),
})

export function saveMemorialExtras() {
  try {
    localStorage.setItem(MEMORIALS_KEY, JSON.stringify(memorialState.extras))
  } catch {}
}

export function addExtraMemorial({ name, date, type = 'auto', now = new Date() } = {}) {
  const cleanName = String(name || '').trim().slice(0, 24)
  const cleanDate = normalizeMemorialDate(date)
  if (!cleanName || !cleanDate) return null
  let kind = type === 'ann' || type === 'count' ? type : 'auto'
  if (kind === 'auto') {
    const target = parseMemorialDate(cleanDate)
    const today = memorialDayStart(now)
    kind = target && target.getTime() > today.getTime() ? 'count' : 'ann'
  }
  const item = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    date: cleanDate,
    type: kind,
  }
  memorialState.extras.push(item)
  saveMemorialExtras()
  return item
}

export function removeExtraMemorial(idOrIndex) {
  const index = typeof idOrIndex === 'number'
    ? idOrIndex
    : memorialState.extras.findIndex((item) => String(item.id) === String(idOrIndex))
  if (index < 0 || index >= memorialState.extras.length) return false
  memorialState.extras.splice(index, 1)
  saveMemorialExtras()
  return true
}

export function updateExtraMemorial(id, patch = {}) {
  const item = memorialState.extras.find((entry) => String(entry.id) === String(id))
  if (!item) return null
  const nextName = patch.name === undefined ? item.name : String(patch.name).trim().slice(0, 24)
  const nextDate = patch.date === undefined ? item.date : normalizeMemorialDate(patch.date)
  if (!nextName || !nextDate) return null
  item.name = nextName
  item.date = nextDate
  if (patch.type === 'ann' || patch.type === 'count') item.type = patch.type
  saveMemorialExtras()
  return item
}

export function getMainMemorial(settingsValue = settings) {
  const type = ['love', 'family', 'friend'].includes(settingsValue?.anniversaryType)
    ? settingsValue.anniversaryType
    : 'love'
  const date = normalizeMemorialDate(settingsValue?.anniversaryDate)
  const fallbackName = MEMORIAL_REL_LABELS[type] || '纪念日'
  const title = String(settingsValue?.anniversaryTitle || '').trim()
  return {
    id: 'main',
    isMain: true,
    name: title || fallbackName,
    title: title || fallbackName,
    label: fallbackName,
    date,
    mode: settingsValue?.anniversaryMode === 'until' ? 'until' : 'since',
    kind: 'anniversary',
    type,
    role: String(settingsValue?.anniversaryRole || '').trim(),
  }
}

export function getExtraMemorials() {
  return memorialState.extras.map((item) => {
    const date = normalizeMemorialDate(item.date)
    return {
      id: String(item.id),
      isMain: false,
      name: item.name,
      title: item.name,
      label: item.name,
      date,
      mode: item.type === 'count' ? 'until' : 'since',
      kind: item.type === 'count' ? 'count' : 'anniversary',
      type: item.type === 'count' ? 'count' : 'ann',
    }
  })
}

export function getAllMemorials(settingsValue = settings) {
  return [getMainMemorial(settingsValue), ...getExtraMemorials()]
}

export function getMemorialById(id = '', settingsValue = settings) {
  const list = getAllMemorials(settingsValue)
  const key = String(id || 'main')
  return list.find((item) => String(item.id) === key) || list[0]
}

export function nextMemorialOccurrence(recordOrDate, now = new Date()) {
  const date = recordOrDate instanceof Date ? recordOrDate : parseMemorialDate(recordOrDate?.date || recordOrDate)
  if (!date) return null
  const today = memorialDayStart(now)
  const occurrence = new Date(today.getFullYear(), date.getMonth(), date.getDate())
  if (occurrence.getTime() < today.getTime()) occurrence.setFullYear(occurrence.getFullYear() + 1)
  const days = Math.ceil((occurrence.getTime() - today.getTime()) / DAY_MS)
  return {
    date: occurrence,
    days,
    label: `${occurrence.getMonth() + 1} 月 ${occurrence.getDate()} 日`,
  }
}

export function memorialStats(record, now = new Date()) {
  const date = record instanceof Date ? record : parseMemorialDate(record?.date)
  const normalizedDate = date ? `${date.getFullYear()}-${padMemorialNumber(date.getMonth() + 1)}-${padMemorialNumber(date.getDate())}` : ''
  const empty = {
    days: null,
    prefix: '',
    unit: '天',
    dateText: '',
    month: '',
    monthNum: '',
    dateObj: null,
    isCountdown: false,
    diff: null,
  }
  if (!date) return empty
  const today = memorialDayStart(now)
  const target = memorialDayStart(date)
  const base = {
    unit: '天',
    dateText: normalizedDate.replaceAll('-', '/'),
    month: normalizedDate.slice(0, 7),
    monthNum: normalizedDate.slice(5, 7),
    dateObj: date,
  }

  if (record && !record.isMain && record.kind === 'count') {
    const diff = Math.round((target.getTime() - today.getTime()) / DAY_MS)
    return {
      ...base,
      days: Math.abs(diff),
      prefix: diff > 0 ? '还有' : diff === 0 ? '就是今天' : '已经过去',
      diff,
      isCountdown: true,
    }
  }

  if (record?.mode === 'until') {
    const occurrence = nextMemorialOccurrence(date, now)
    return {
      ...base,
      days: occurrence?.days ?? 0,
      prefix: '还有',
      diff: occurrence?.days ?? 0,
      isCountdown: true,
    }
  }

  const diff = Math.max(0, Math.round((today.getTime() - target.getTime()) / DAY_MS))
  return {
    ...base,
    days: diff,
    prefix: '已',
    diff,
    isCountdown: false,
  }
}
