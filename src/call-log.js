const WORLD_SENSE_KEY = 'zhengdu_world_sense_v1'

export const CALL_OUTCOME_LABELS = {
  answer: '接通',
  reject: '已拒绝',
  miss: '未接',
  busy: '忙线',
  cancel: '已取消',
  drop: '异常结束',
}

export const CALL_BAD_OUTCOMES = new Set(['reject', 'miss', 'busy', 'cancel', 'drop'])

const CALL_MOOD_META = {
  joy: { label: '雀跃', emoji: '😊' },
  soft: { label: '柔软', emoji: '🥰' },
  calm: { label: '平静', emoji: '🙂' },
  low: { label: '低落', emoji: '😔' },
  irritable: { label: '烦躁', emoji: '😤' },
  hot: { label: '燥热', emoji: '🥵' },
  ache: { label: '不舒服', emoji: '😣' },
  flustered: { label: '心慌', emoji: '😰' },
  wronged: { label: '委屈', emoji: '🥺' },
  tired: { label: '累', emoji: '😪' },
  sleepy: { label: '困', emoji: '😴' },
  numb: { label: '没劲', emoji: '😐' },
  mute: { label: '不想说话', emoji: '😶' },
  away: { label: '走神', emoji: '💭' },
  miss: { label: '想念', emoji: '💗' },
  blank: { label: '淡淡的', emoji: '😶' },
}

export function normalizeCallOutcome(value) {
  const key = String(value || '').toLowerCase()
  if (['answer', 'completed', 'connect', 'connected'].includes(key)) return 'answer'
  if (['declined', 'reject', 'rejected', 'refused'].includes(key)) return 'reject'
  if (['cancel', 'cancelled', 'canceled'].includes(key)) return 'cancel'
  if (['miss', 'missed', 'noanswer'].includes(key)) return 'miss'
  if (key === 'busy') return 'busy'
  if (key === 'drop') return 'drop'
  return 'answer'
}

export function createCallLog({ cid = '', mode = 'voice', incoming = false, startedAt = Date.now(), id = '' } = {}) {
  const at = Number(startedAt) || Date.now()
  return {
    id: id || `call-${at}-${Math.random().toString(36).slice(2, 7)}`,
    cid: String(cid || ''),
    mode: mode === 'video' ? 'video' : 'voice',
    outcome: '',
    startAt: at,
    connAt: 0,
    incoming: Boolean(incoming),
    endAt: 0,
    durationMs: 0,
    open: true,
    greet: [],
    exprs: [],
    msgs: [],
    mood: null,
  }
}

export function readCallMood(cid = '') {
  let entry = null
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = JSON.parse(localStorage.getItem(WORLD_SENSE_KEY) || '{}')
      entry = saved && saved.by && typeof saved.by === 'object' ? saved.by[cid] : null
    }
  } catch {
    entry = null
  }
  const key = entry && CALL_MOOD_META[entry.mo] ? entry.mo : 'calm'
  const second = entry && entry.mo2 && entry.mo2 !== key && CALL_MOOD_META[entry.mo2] ? entry.mo2 : ''
  const meta = CALL_MOOD_META[key]
  const label = meta.label + (second ? ` · ${CALL_MOOD_META[second].label}` : '')
  const say = String(entry?.moSay || '').trim()
  const status = String(entry?.status || '').trim()
  return {
    key,
    emoji: meta.emoji,
    label,
    say,
    words: say ? `${label} · ${say}` : label,
    status,
    ts: Date.now(),
  }
}

function greetingCardsOf(contact) {
  const cards = Array.isArray(contact?.cards) ? contact.cards : []
  return cards
    .filter((card) => card && card.off !== true)
    .map((card) => (typeof card === 'string' ? card : String(card.text || '')).trim())
    .filter(Boolean)
}

export function attachCallConnected(log, contact = null, { now = Date.now(), incoming = false } = {}) {
  if (!log || typeof log !== 'object') return log
  const at = Number(now) || Date.now()
  log.open = true
  log.incoming = Boolean(incoming)
  log.connAt = at
  const mood = readCallMood(log.cid)
  mood.ts = at
  log.mood = mood
  if (!Array.isArray(log.exprs)) log.exprs = []
  if (log.mood && !log.exprs.some((item) => item && item.kind === 'emo' && item.moodKey === log.mood.key)) {
    log.exprs.push({
      emoji: log.mood.emoji,
      words: log.mood.words,
      kind: 'emo',
      ts: at,
      moodKey: log.mood.key,
    })
  }
  if (log.mode === 'voice' && !log.greet.length) {
    const pool = greetingCardsOf(contact)
    if (pool.length) {
      const copy = [...pool]
      const picks = []
      const count = Math.min(2, copy.length)
      while (picks.length < count) {
        const index = Math.floor(Math.random() * copy.length)
        picks.push(copy.splice(index, 1)[0])
      }
      log.greet = picks.map((text) => ({ name: String(contact?.name || ''), text, tts: '' }))
    }
  }
  return log
}

export function finalizeCallLog(log, outcome, durationMs = 0, { endedAt = Date.now() } = {}) {
  if (!log || typeof log !== 'object') return null
  const normalized = normalizeCallOutcome(outcome)
  log.outcome = normalized
  log.open = false
  log.endAt = Number(endedAt) || Date.now()
  log.durationMs = normalized === 'answer' ? Math.max(0, Math.round(Number(durationMs) || 0)) : 0
  return log
}

export function snapshotCallLog(log) {
  if (!log || typeof log !== 'object') return null
  try { return JSON.parse(JSON.stringify(log)) } catch { return { ...log } }
}

export function callOutcomeLabel(outcome) {
  return CALL_OUTCOME_LABELS[normalizeCallOutcome(outcome)] || '已记录'
}
