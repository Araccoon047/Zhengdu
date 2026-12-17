/**
 * 引用核心逻辑移植自言序字卡（作者 @言序，GitHub: yanxu233/jinzhierchuanyanzika）。
 * 原作者已开源并允许单独移植功能；此处仅适配本项目的消息字段。
 */

function imageSourceOf(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return ''
  return /^(data:image\/|https?:\/\/).+/i.test(text) ? text : ''
}

export function quoteByOf(message) {
  if (!message) return ''
  if (message.from === 'me') return 'me'
  return String(message.senderId || message.sender || '')
}

export function quoteRealWords(message) {
  const text = String(message?.text || '').trim()
  return text && text !== '[表情包]' && !imageSourceOf(text) ? text : ''
}

export function quoteBodyOf(message) {
  if (!message) return ''
  const words = quoteRealWords(message)
  if (words) return words
  if (message.type === 'voice') return '[语音]'
  if (message.type === 'photo') return message.text || '[图片]'
  if (message.type === 'sticker') return '[表情包]'
  if (message.type === 'transfer') return '[转账]'
  if (message.type === 'redpacket') return '[红包]'
  if (message.type === 'location') return '[位置]'
  if (message.type === 'file') return '[文件]'
  if (message.type === 'gift') return '[礼物]'
  if (message.type === 'call') return '[通话]'
  return String(message.text || '').trim()
}

export function quoteImageIdOf(message) {
  return message?.type === 'sticker' || message?.type === 'photo' ? String(message.id || '') : ''
}

export function buildQuoteFields(message) {
  if (!message) return null
  return {
    quote: quoteBodyOf(message),
    quoteBy: quoteByOf(message),
    quoteImgId: quoteImageIdOf(message),
    quoteId: String(message.id || ''),
  }
}

export function findLatestQuoteTarget(messages) {
  const list = Array.isArray(messages) ? messages : []
  const nonQuoteable = new Set(['call', 'songPush', 'listenInvite'])
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const message = list[index]
    if (!message || message.from !== 'me' || message.recalled) continue
    if (nonQuoteable.has(message.type)) continue
    return message
  }
  return null
}