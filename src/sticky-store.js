import { computed, reactive, watch } from 'vue'

// 便签 App 的数据源。主页上的「日常便条」小组件直接读这里的最近几张便签。
const STORAGE_KEY = 'zhengdu_sticky_notes_v1'

export const STICKY_PAPERS = [
  { id: 'cream', color: '#fffdf5' },
  { id: 'rose', color: '#fdf1ef' },
  { id: 'sage', color: '#f1f5ef' },
  { id: 'sky', color: '#eff4f9' },
  { id: 'lilac', color: '#f5f0f8' },
]

function noteId() {
  return `note-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function normalizeNote(raw) {
  if (!raw || typeof raw !== 'object') return null
  const text = String(raw.text || '').trim()
  if (!text) return null
  return {
    id: String(raw.id || noteId()),
    text,
    tag: String(raw.tag || 'daily').slice(0, 12),
    color: STICKY_PAPERS.some((paper) => paper.color === raw.color) ? raw.color : STICKY_PAPERS[0].color,
    pinned: Boolean(raw.pinned),
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || Date.now(),
  }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    const notes = Array.isArray(saved?.notes) ? saved.notes.map(normalizeNote).filter(Boolean) : []
    return { notes }
  } catch {
    return { notes: [] }
  }
}

export const stickyState = reactive(load())

export const sortedStickyNotes = computed(() => [...stickyState.notes].sort((a, b) => {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
  return b.updatedAt - a.updatedAt
}))

export const latestStickyNotes = computed(() => sortedStickyNotes.value.filter((note) => String(note.text || '').trim()))

export function addStickyNote(patch = {}) {
  const now = Date.now()
  const note = normalizeNote({ ...patch, createdAt: now, updatedAt: now })
  if (!note) return null
  stickyState.notes.unshift(note)
  return note
}

export function updateStickyNote(id, patch = {}) {
  const note = stickyState.notes.find((item) => item.id === id)
  if (!note) return null
  const next = normalizeNote({ ...note, ...patch, id: note.id, createdAt: note.createdAt, updatedAt: Date.now() })
  if (!next) return null
  Object.assign(note, next)
  return note
}

export function removeStickyNote(id) {
  const index = stickyState.notes.findIndex((item) => item.id === id)
  if (index < 0) return false
  stickyState.notes.splice(index, 1)
  return true
}

export function toggleStickyPin(id) {
  const note = stickyState.notes.find((item) => item.id === id)
  if (!note) return false
  note.pinned = !note.pinned
  note.updatedAt = Date.now()
  return note.pinned
}

watch(stickyState, () => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(stickyState)) } catch {}
}, { deep: true })