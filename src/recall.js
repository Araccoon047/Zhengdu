/**
 * 撤回核心逻辑移植自言序字卡（作者 @言序，GitHub: yanxu233/jinzhierchuanyanzika）。
 * 原作者已开源并允许单独移植功能；此处仅适配本项目的 Vue / localStorage 数据结构。
 */

const RC_SEG_HARD = '。！？；\n!?;'

export function rcCardSegs(text) {
  const str = String(text == null ? '' : text).trim()
  if (!str) return []
  const isWord = (ch) => /[\u4e00-\u9fffA-Za-z0-9]/.test(ch)
  const out = []
  let cur = ''
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i]
    if (RC_SEG_HARD.indexOf(ch) >= 0) {
      cur += ch
      if (cur.trim()) out.push(cur.trim())
      cur = ''
      continue
    }
    if (ch === ' ' || ch === '，' || ch === ',') {
      const seg = cur.trim()
      const nextStart = str.slice(i + 1).trimStart()[0] || ''
      const segEnd = seg[seg.length - 1] || ''
      const canSplit = seg.length >= 2 && isWord(segEnd) && isWord(nextStart)
      if (canSplit) {
        if (seg) out.push(seg)
        cur = ''
      } else {
        cur += ch
      }
      continue
    }
    cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  const filtered = []
  out.forEach((segment) => {
    if (segment.length <= 1 && filtered.length) filtered[filtered.length - 1] += ' ' + segment
    else filtered.push(segment)
  })
  if (filtered.length < 2 && str.trim()) return [str.trim()]
  return filtered
}

export function isRecallableType(message) {
  if (!message) return false
  if (message.type === 'sticker' || message.type === 'photo' || message.type === 'media') return true
  return !message.type || message.type === 'text'
}

export function isRecallableMessage(message) {
  return Boolean(message && message.from === 'other' && !message.recalled && isRecallableType(message))
}

/**
 * 言序字卡的撤回判定顺序：
 * 1. 多字卡先随机撤回 1~3 张；
 * 2. 同一次连发的多条消息可整批全部撤回；
 * 3. 其余情况整条撤回。
 */
export function applyRecallState(conversation, message, options = {}) {
  if (!conversation || !isRecallableMessage(message)) return null
  const messages = Array.isArray(conversation.messages) ? conversation.messages : []
  const batch = message.sendBatchId
    ? messages.filter((item) => item.sendBatchId === message.sendBatchId && isRecallableMessage(item))
    : [message]
  const segments = !message.src && (!message.type || message.type === 'text')
    ? rcCardSegs(message.text)
    : []

  // 同一次连发超过两条：强制整批全部撤回。
  if (batch.length > 2) {
    batch.forEach((item) => {
      item.recalled = true
      item.read = true
    })
    return { mode: 'batch-full', messages: batch }
  }

  if (segments.length > 1 && Math.random() < 0.5) {
    const gone = Array.isArray(message.cardRetracted) ? message.cardRetracted : []
    const remain = []
    for (let i = 0; i < segments.length; i += 1) {
      if (gone.indexOf(i) < 0) remain.push(i)
    }
    if (remain.length) {
      const count = Math.min(remain.length, 1 + Math.floor(Math.random() * Math.min(remain.length, 3)))
      const picked = []
      for (let i = 0; i < count; i += 1) {
        picked.push(remain.splice(Math.floor(Math.random() * remain.length), 1)[0])
      }
      message.cardSegments = segments
      message.cardRetracted = gone.concat(picked)
      return { mode: 'partial', message, segments: picked }
    }
  }

  if (options.allowBatchFull !== false && batch.length > 1 && Math.random() < 0.5) {
    batch.forEach((item) => {
      item.recalled = true
      item.read = true
    })
    return { mode: 'batch-full', messages: batch }
  }

  message.recalled = true
  message.read = true
  return { mode: 'full', message }
}